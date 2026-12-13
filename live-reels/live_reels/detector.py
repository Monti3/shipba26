from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Optional

import httpx

from .config import PipelineConfig
from .models import ClipDecision
from .transcript import TranscriptWindow

logger = logging.getLogger("live_reels.detector")

SYSTEM_PROMPT = """Sos un editor en tiempo real para reels verticales 9:16 (TikTok/Reels/Shorts).
Recibís los últimos ~90 segundos del transcript de una charla o explicación en vivo con timestamps [inicio - fin].
Decidí si ACABA de completarse un segmento coherente de 10 a 30 segundos que sirva como reel.

Criterios:
- Explicación clara, definición técnica, consejo útil, hook fuerte, dato interesante, anécdota o cierre claro.
- No cortes a mitad de una frase inconclusa.
- Duración entre 10 y 30 segundos.
- Devolvé clip=true siempre que haya una idea útil o explicativa completa (puntaje >= 6).

Respondé SOLO con JSON válido con este esquema exacto:
{
  "clip": true/false,
  "inicio": 12.4,
  "fin": 28.9,
  "titulo_hook": "Máximo 6 palabras de alto impacto",
  "palabras_clave": ["palabra1", "palabra2", "palabra3"],
  "puntaje": 8.0,
  "emoji": "🔥",
  "razon": "motivo breve"
}"""

HOOK_PATTERNS = [
    (re.compile(r"\b(\d+%|\d+\s*(mil|millones|segundos|veces|años|x))\b", re.I), 2.2, "🤯"),
    (re.compile(r"\b(secreto|error|mentira|nadie|nunca|imposible|verdad|trampa|clave|regla)\b", re.I), 2.0, "🔥"),
    (re.compile(r"\b(problema|soluci[oó]n|peligro|futuro|gratis|r[aá]pido|muerto|revoluci[oó]n)\b", re.I), 1.5, "⚡"),
    (re.compile(r"\b(imaginen|escuchen|atenci[oó]n|ojo|dato|plot twist|spoiler|en vivo)\b", re.I), 1.8, "👀"),
    (re.compile(r"\?"), 1.3, "🤔"),
    (re.compile(r"!"), 1.2, "🚀"),
]

STOPWORDS_ES = {
    "para", "como", "pero", "porque", "cuando", "donde", "este", "esta", "esto", "estos",
    "estas", "unos", "unas", "sobre", "entre", "desde", "hasta", "tiene", "tienen", "hacer",
    "hace", "todo", "toda", "todos", "todas", "solo", "muy", "más", "mas", "algo", "nada",
    "siempre", "también", "tambien", "entonces", "bueno", "ahora", "aquí", "aqui", "acá",
    "aca", "vamos", "estamos", "están", "estan", "puede", "pueden", "quiero", "decir",
}


class MomentDetector:
    """
    Detector de momentos virales con soporte para LLM rápido (< 1.5 s: Gemini, Groq, OpenAI)
    y fallback heurístico local instantáneo (< 2 ms) cuando no hay API key o hay timeout.
    """

    def __init__(self, config: PipelineConfig) -> None:
        self.config = config
        self.provider = self._resolve_provider(config.llm_provider)
        self._client = httpx.AsyncClient(timeout=config.llm_timeout_s)
        logger.info("Detector de momentos inicializado (proveedor=%s)", self.provider)

    @staticmethod
    def _resolve_provider(requested: str) -> str:
        req = (requested or "auto").lower()
        if req != "auto":
            return req
        if os.getenv("GROQ_API_KEY"):
            return "groq"
        if os.getenv("GEMINI_API_KEY"):
            return "gemini"
        if os.getenv("OPENAI_API_KEY"):
            return "openai"
        return "heuristic"

    async def close(self) -> None:
        await self._client.aclose()

    async def evaluate(
        self,
        window: TranscriptWindow,
        last_clipped_end_s: float,
    ) -> tuple[Optional[ClipDecision], float]:
        t0 = time.perf_counter()
        if not window.segments:
            return None, 0.0

        # Evitar evaluar si aún no acumulamos al menos min_clip_s nuevos desde el último clip
        fresh_start = max(window.segments[0].start, last_clipped_end_s + self.config.min_gap_between_clips_s)
        if (window.latest_time_s - fresh_start) < self.config.min_clip_s:
            return None, (time.perf_counter() - t0) * 1000.0

        decision: Optional[ClipDecision] = None
        if self.provider in ("gemini", "groq", "openai"):
            try:
                decision = await self._call_llm(window, fresh_start)
            except Exception as exc:
                logger.warning("LLM (%s) falló o excedió timeout (%.1fs): %s → fallback heurístico", self.provider, self.config.llm_timeout_s, exc)
                decision = self._evaluate_heuristic(window, fresh_start)
        else:
            decision = self._evaluate_heuristic(window, fresh_start)

        detect_ms = (time.perf_counter() - t0) * 1000.0
        if decision:
            logger.info(
                "Detector (%s, %.0fms): clip=%s score=%.1f [%.1f-%.1f] (%s)",
                self.provider,
                detect_ms,
                decision.clip,
                decision.puntaje,
                decision.inicio,
                decision.fin,
                decision.razon[:80],
            )
        if not decision or not decision.clip or decision.puntaje < self.config.min_score:
            return None, detect_ms

        # Validar duración y evitar solapamientos
        if decision.inicio < last_clipped_end_s:
            decision.inicio = last_clipped_end_s
        if (decision.fin - decision.inicio) < self.config.min_clip_s:
            return None, detect_ms
        return decision, detect_ms

    async def _call_llm(self, window: TranscriptWindow, fresh_start: float) -> Optional[ClipDecision]:
        transcript_block = window.format_for_llm(since_s=max(0.0, fresh_start - 2.0))
        if not transcript_block.strip():
            return None

        user_prompt = (
            f"Tiempo actual de la charla: {window.latest_time_s:.2f}s.\n"
            f"No elijas nada anterior a {fresh_start:.2f}s.\n"
            f"Transcript reciente:\n{transcript_block}"
        )

        if self.provider == "gemini":
            api_key = os.getenv("GEMINI_API_KEY", "").strip()
            model = self.config.llm_model or "gemini-2.5-flash"
            payload = {
                "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": 0.2,
                    "responseMimeType": "application/json",
                    "thinkingConfig": {"thinkingBudget": 0},
                },
            }
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
            resp = await self._client.post(url, json=payload)
            resp.raise_for_status()
            text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            return self._parse_decision_json(text)

        if self.provider == "groq":
            api_key = os.getenv("GROQ_API_KEY", "")
            model = self.config.llm_model or "llama-3.1-8b-instant"
            resp = await self._client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()
            text = resp.json()["choices"][0]["message"]["content"]
            return self._parse_decision_json(text)

        if self.provider == "openai":
            api_key = os.getenv("OPENAI_API_KEY", "")
            model = self.config.llm_model or "gpt-4o-mini"
            resp = await self._client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()
            text = resp.json()["choices"][0]["message"]["content"]
            return self._parse_decision_json(text)

        return None

    @staticmethod
    def _parse_decision_json(raw_text: str) -> Optional[ClipDecision]:
        cleaned = raw_text.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.S)
        data = json.loads(cleaned)
        if not isinstance(data, dict):
            return None
        return ClipDecision(
            clip=bool(data.get("clip", False)),
            inicio=float(data.get("inicio", 0.0)),
            fin=float(data.get("fin", 0.0)),
            titulo_hook=str(data.get("titulo_hook", "Momento clave")).strip()[:60],
            palabras_clave=[str(k).strip() for k in data.get("palabras_clave", []) if str(k).strip()][:6],
            puntaje=float(data.get("puntaje", 0.0)),
            emoji=str(data.get("emoji", "🔥")).strip() or "🔥",
            razon=str(data.get("razon", "")).strip(),
            source="auto",
        )

    def _evaluate_heuristic(
        self,
        window: TranscriptWindow,
        fresh_start: float,
    ) -> Optional[ClipDecision]:
        """
        Detector rápido local sin API key: evalúa candidatos cerrados en la última frase
        buscando hooks fuertes, datos, preguntas, contrastes y cierre claro.
        """
        eligible = [s for s in window.segments if s.start >= fresh_start - 0.5]
        if len(eligible) < 2:
            return None

        last_seg = eligible[-1]
        # Exigir cierre claro en la última frase
        if not re.search(r"[.!?]$", last_seg.text.strip()):
            return None

        best_score = 0.0
        best_slice = None
        best_emoji = "🔥"

        # Probar ventanas terminando en la frase recién cerrada (12 a 28 s)
        for i in range(len(eligible) - 1, -1, -1):
            sub = eligible[i:]
            dur = sub[-1].end - sub[0].start
            if dur < self.config.min_clip_s:
                continue
            if dur > self.config.max_clip_s:
                break

            combined = " ".join(s.text for s in sub)
            first_text = sub[0].text
            last_text = sub[-1].text

            score = 4.2
            emoji = "🔥"
            # Bonus por hook en los primeros 2 s (primera frase)
            if "?" in first_text or "!" in first_text or re.search(r"\b(nunca|nadie|secreto|error|dato|por qu[eé])\b", first_text, re.I):
                score += 1.9

            for pat, weight, em in HOOK_PATTERNS:
                matches = pat.findall(combined)
                if matches:
                    score += min(weight * 1.4, weight * len(matches))
                    emoji = em

            # Bonus por cierre contundente
            if last_text.endswith("!") or re.search(r"\b(as[ií]|punto|simple|gratis|hoy|realidad|exactamente)\b", last_text, re.I):
                score += 1.0

            # Duración ideal 14-24 s
            if 13.0 <= dur <= 25.0:
                score += 0.6

            if score > best_score:
                best_score = min(10.0, round(score, 1))
                best_slice = sub
                best_emoji = emoji

        if not best_slice or best_score < self.config.min_score:
            return None

        combined = " ".join(s.text for s in best_slice)
        keywords = self._extract_keywords(combined)
        hook = self._make_hook_title(best_slice[0].text, keywords)
        return ClipDecision(
            clip=True,
            inicio=best_slice[0].start,
            fin=best_slice[-1].end,
            titulo_hook=hook,
            palabras_clave=keywords,
            puntaje=best_score,
            emoji=best_emoji,
            razon="Hook fuerte + cierre autocontenido (detector heurístico)",
            source="auto",
        )

    @staticmethod
    def _extract_keywords(text: str) -> list[str]:
        tokens = re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9%]+", text)
        scored: list[tuple[int, str]] = []
        seen: set[str] = set()
        for tok in tokens:
            low = tok.lower()
            if low in seen or low in STOPWORDS_ES or len(low) < 4:
                if not re.match(r"^\d+%?$", tok):
                    continue
            seen.add(low)
            pts = len(tok) + (6 if re.search(r"\d", tok) else 0)
            scored.append((pts, tok))
        scored.sort(reverse=True)
        return [w for _, w in scored[:5]]

    @staticmethod
    def _make_hook_title(first_sentence: str, keywords: list[str]) -> str:
        clean = re.sub(r"[^\w\sáéíóúüñÁÉÍÓÚÜÑ¿?¡!%]", "", first_sentence).strip()
        words = clean.split()
        if len(words) <= 6:
            return clean.upper()
        # Tomar primeras 5-6 palabras con fuerza
        short = " ".join(words[:6]).rstrip(",;:")
        return short.upper()

    def build_manual_clip(self, window: TranscriptWindow, duration_s: float = 20.0) -> ClipDecision:
        now_s = window.latest_time_s
        raw_start = max(0.0, now_s - duration_s)
        snapped_start, snapped_end, segs = window.snap_boundaries(
            raw_start,
            now_s,
            min_s=max(6.0, min(self.config.min_clip_s, duration_s)),
            max_s=max(self.config.max_clip_s, duration_s + 4.0),
            pad_start_s=self.config.pad_start_s,
            pad_end_s=self.config.pad_end_s,
        )
        combined = " ".join(s.text for s in segs)
        keywords = self._extract_keywords(combined)
        first = segs[0].text if segs else "CLIP EN VIVO"
        return ClipDecision(
            clip=True,
            inicio=snapped_start,
            fin=snapped_end,
            titulo_hook=self._make_hook_title(first, keywords),
            palabras_clave=keywords,
            puntaje=10.0,
            emoji="🎬",
            razon="Disparo manual en vivo",
            source="manual",
        )
