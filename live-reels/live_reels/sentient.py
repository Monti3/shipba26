from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from typing import Optional

import httpx

from .detector import STOPWORDS_ES
from .models import ClipDecision, TranscriptSegment

logger = logging.getLogger("live_reels.sentient")

# Conectores de cambio o cierre de tópico en español
TOPIC_PIVOT_RE = re.compile(
    r"\b(ahora\s+(?:vamos|pasemos|veamos|hablemos|les\s+cuento)|otro\s+(?:tema|punto)|"
    r"por\s+otro\s+lado|cambiando\s+de\s+tema|en\s+resumen|en\s+conclusi[oó]n|"
    r"para\s+cerrar|el\s+segundo\s+punto|el\s+siguiente\s+paso|pasando\s+a|"
    r"y\s+eso\s+es\s+todo|as[ií]\s+funciona|b[aá]sicamente\s+eso)\b",
    re.IGNORECASE,
)

# Frases de prueba o ruido inicial que conviene saltear al arrancar un reel
INTRO_NOISE_RE = re.compile(
    r"^(hola|bueno|probando|test|uno dos|eh+|em+|mm+|a ver|qué es su nombre|qué es tu nombre)\b",
    re.IGNORECASE,
)

SENTIENT_LLM_PROMPT = """Sos un director editorial en tiempo real (Modo Sentient) para reels educativos/virales de 30 a 75 segundos.
Recibís el transcript acumulado del tópico actual con timestamps [inicio - fin] y la frase que acaba de decir el orador.

Decidí si el tópico actual YA ESTÁ COMPLETO Y COHERENTE (tiene inicio claro + desarrollo + cierre, o el orador acaba de girar a otro tema).
No cortes mientras el orador sigue explicando la misma idea.

Respondé SOLO JSON válido:
{
  "cerrar_topico": true/false,
  "inicio": 2.4,
  "fin": 38.2,
  "topico": "Nombre corto del tópico (2-4 palabras)",
  "titulo_hook": "Título gancho claro de 4-6 palabras",
  "palabras_clave": ["palabra1", "palabra2", "palabra3"],
  "razon": "motivo breve"
}"""


def _content_tokens(text: str) -> list[str]:
    toks = re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]{3,}", text.lower())
    return [t for t in toks if t not in STOPWORDS_ES and len(t) >= 4]


@dataclass
class SentientState:
    enabled: bool = False
    min_topic_s: float = 30.0
    max_topic_s: float = 65.0
    current_topic_label: str = "Esperando voz..."
    current_topic_keywords: list[str] = field(default_factory=list)
    topic_start_s: float = 0.0
    topic_duration_s: float = 0.0
    status: str = "Apagado"
    reels_triggered: int = 0
    recent_lines: list[str] = field(default_factory=list)
    brain_mode: str = "heurístico"

    def to_dict(self) -> dict:
        return {
            "enabled": self.enabled,
            "min_topic_s": self.min_topic_s,
            "max_topic_s": self.max_topic_s,
            "topic_label": self.current_topic_label,
            "topic_keywords": self.current_topic_keywords,
            "topic_start_s": round(self.topic_start_s, 1),
            "topic_duration_s": round(self.topic_duration_s, 1),
            "status": self.status,
            "reels_triggered": self.reels_triggered,
            "recent_lines": self.recent_lines[-6:],
            "brain_mode": self.brain_mode,
        }


class SentientTopicTracker:
    """
    Rastrea el tópico actual con inteligencia semántica (LLM rápido si hay API key
    de Groq/Gemini/OpenAI + análisis local de arco narrativo, deriva temática y pausas).
    """

    def __init__(self, min_topic_s: float = 30.0, max_topic_s: float = 65.0) -> None:
        self.state = SentientState(enabled=False, min_topic_s=min_topic_s, max_topic_s=max_topic_s)
        self._topic_segments: list[TranscriptSegment] = []
        self._last_speech_end_s: float = 0.0
        self._last_browser_seg_wall: float = 0.0
        self._http = httpx.AsyncClient(timeout=4.0)
        self._llm_provider = self._detect_llm()
        self.state.brain_mode = self._llm_provider if self._llm_provider != "none" else "semántico local"

    @staticmethod
    def _detect_llm() -> str:
        if os.getenv("GROQ_API_KEY"):
            return "groq"
        if os.getenv("GEMINI_API_KEY"):
            return "gemini"
        if os.getenv("OPENAI_API_KEY"):
            return "openai"
        return "none"

    def reset(self) -> None:
        enabled = self.state.enabled
        min_s = self.state.min_topic_s
        max_s = self.state.max_topic_s
        brain = self.state.brain_mode
        self.state = SentientState(
            enabled=enabled,
            min_topic_s=min_s,
            max_topic_s=max_s,
            status="Escuchando..." if enabled else "Apagado",
            brain_mode=brain,
        )
        self._topic_segments = []
        self._last_speech_end_s = 0.0
        self._last_browser_seg_wall = 0.0

    def configure(
        self,
        enabled: Optional[bool] = None,
        min_topic_s: Optional[float] = None,
        max_topic_s: Optional[float] = None,
    ) -> None:
        if enabled is not None:
            self.state.enabled = enabled
            self.state.status = "Escuchando tópico..." if enabled else "Apagado"
        if min_topic_s is not None and min_topic_s >= 15.0:
            self.state.min_topic_s = float(min_topic_s)
        if max_topic_s is not None and max_topic_s >= self.state.min_topic_s + 10.0:
            self.state.max_topic_s = float(max_topic_s)

    def has_recent_browser_transcript(self, within_s: float = 8.0) -> bool:
        return (time.monotonic() - self._last_browser_seg_wall) <= within_s

    def _clean_leading_noise(self, segs: list[TranscriptSegment]) -> list[TranscriptSegment]:
        out = list(segs)
        while len(out) > 1 and INTRO_NOISE_RE.search(out[0].text.strip()) and len(out[0].text.split()) <= 7:
            out.pop(0)
        return out

    def _update_topic_summary(self) -> None:
        clean = self._clean_leading_noise(self._topic_segments)
        if not clean:
            self.state.current_topic_label = "Esperando voz..."
            self.state.current_topic_keywords = []
            self.state.topic_duration_s = 0.0
            return
        full_text = " ".join(s.text for s in clean)
        counts = Counter(_content_tokens(full_text))
        top_kws = [w for w, _ in counts.most_common(4)]
        self.state.current_topic_keywords = top_kws
        self.state.current_topic_label = " · ".join(w.capitalize() for w in top_kws[:3]) or "Desarrollando tema..."
        self.state.topic_start_s = clean[0].start
        self.state.topic_duration_s = max(0.0, clean[-1].end - clean[0].start)

    async def _evaluate_with_llm(self, segs: list[TranscriptSegment]) -> Optional[dict]:
        if self._llm_provider == "none":
            return None
        lines = "\n".join(f"[{s.start:6.2f}s - {s.end:6.2f}s] {s.text}" for s in segs)
        user_msg = (
            f"Duración mínima deseada: {self.state.min_topic_s:.0f}s. Máxima: {self.state.max_topic_s:.0f}s.\n"
            f"Transcript del tópico actual:\n{lines}"
        )
        try:
            if self._llm_provider == "groq":
                resp = await self._http.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {os.getenv('GROQ_API_KEY', '')}"},
                    json={
                        "model": "llama-3.1-8b-instant",
                        "temperature": 0.15,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": SENTIENT_LLM_PROMPT},
                            {"role": "user", "content": user_msg},
                        ],
                    },
                )
                resp.raise_for_status()
                return json.loads(resp.json()["choices"][0]["message"]["content"])
            if self._llm_provider == "gemini":
                key = os.getenv("GEMINI_API_KEY", "").strip()
                payload = {
                    "systemInstruction": {"parts": [{"text": SENTIENT_LLM_PROMPT}]},
                    "contents": [{"role": "user", "parts": [{"text": user_msg}]}],
                    "generationConfig": {
                        "temperature": 0.15,
                        "responseMimeType": "application/json",
                        "thinkingConfig": {"thinkingBudget": 0},
                    },
                }
                url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={key}"
                resp = await self._http.post(url, json=payload)
                resp.raise_for_status()
                return json.loads(resp.json()["candidates"][0]["content"]["parts"][0]["text"])
            if self._llm_provider == "openai":
                resp = await self._http.post(
                    "https://api.openai.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {os.getenv('OPENAI_API_KEY', '')}"},
                    json={
                        "model": "gpt-4o-mini",
                        "temperature": 0.15,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": SENTIENT_LLM_PROMPT},
                            {"role": "user", "content": user_msg},
                        ],
                    },
                )
                resp.raise_for_status()
                return json.loads(resp.json()["choices"][0]["message"]["content"])
        except Exception as exc:
            logger.debug("Sentient LLM fallback a modo local: %s", exc)
        return None

    async def feed_segment_async(
        self,
        seg: TranscriptSegment,
        current_buffer_end_s: float,
        from_browser: bool = False,
    ) -> Optional[ClipDecision]:
        if from_browser:
            self._last_browser_seg_wall = time.monotonic()

        # Evaluación síncrona rápida primero
        decision = self.feed_segment(seg, current_buffer_end_s=current_buffer_end_s)
        if decision:
            return decision

        # Si ya superamos min_topic_s y hay LLM disponible, preguntar semánticamente si la idea cerró
        clean = self._clean_leading_noise(self._topic_segments)
        if self.state.enabled and clean and (clean[-1].end - clean[0].start) >= self.state.min_topic_s:
            llm_res = await self._evaluate_with_llm(clean)
            if llm_res:
                if llm_res.get("topico"):
                    self.state.current_topic_label = str(llm_res["topico"]).strip()
                if llm_res.get("cerrar_topico"):
                    s_t = max(clean[0].start, float(llm_res.get("inicio", clean[0].start)))
                    e_t = min(clean[-1].end, float(llm_res.get("fin", clean[-1].end)))
                    if e_t - s_t >= max(15.0, self.state.min_topic_s - 5.0):
                        dec = ClipDecision(
                            clip=True,
                            inicio=max(0.0, round(s_t - 0.25, 3)),
                            fin=round(e_t + 0.30, 3),
                            titulo_hook=str(llm_res.get("titulo_hook", self.state.current_topic_label)).upper()[:52],
                            palabras_clave=[str(k) for k in llm_res.get("palabras_clave", [])][:5],
                            puntaje=9.6,
                            emoji="🧠",
                            razon=str(llm_res.get("razon", "Tópico cerrado por Sentient LLM")),
                            source="sentient",
                        )
                        self._topic_segments = []
                        self._update_topic_summary()
                        self.state.reels_triggered += 1
                        self.state.status = f"⚡ Tópico cerrado ({dec.fin - dec.inicio:.0f}s) → generando reel!"
                        return dec
        return None

    def feed_segment(self, seg: TranscriptSegment, current_buffer_end_s: float) -> Optional[ClipDecision]:
        if not seg.text.strip():
            return None

        self.state.recent_lines.append(seg.text.strip())
        if len(self.state.recent_lines) > 12:
            self.state.recent_lines = self.state.recent_lines[-12:]

        if not self.state.enabled:
            self._last_speech_end_s = max(self._last_speech_end_s, seg.end)
            return None

        prev_gap = (seg.start - self._last_speech_end_s) if self._topic_segments else 0.0
        self._last_speech_end_s = max(self._last_speech_end_s, seg.end)

        if not self._topic_segments:
            self._topic_segments.append(seg)
            self._update_topic_summary()
            self.state.status = f"Acumulando tópico ({self.state.topic_duration_s:.0f}s / {self.state.min_topic_s:.0f}s mín)"
            return None

        clean_prev = self._clean_leading_noise(self._topic_segments)
        dur_before_new = (clean_prev[-1].end - clean_prev[0].start) if clean_prev else 0.0

        # Si ya superamos min_topic_s, evaluar cambio de tópico o cierre limpio
        if dur_before_new >= self.state.min_topic_s:
            old_tokens = set(_content_tokens(" ".join(s.text for s in clean_prev)))
            new_tokens = set(_content_tokens(seg.text))
            overlap = len(old_tokens & new_tokens) / max(1, len(new_tokens)) if new_tokens else 0.0
            has_pivot_phrase = bool(TOPIC_PIVOT_RE.search(seg.text))
            long_pause = prev_gap >= 1.6

            if has_pivot_phrase or long_pause or (len(new_tokens) >= 4 and overlap < 0.08):
                decision = self._build_decision(
                    clean_prev,
                    razon="Cambio de tópico detectado" if not long_pause else "Pausa natural de cierre de tópico",
                )
                self._topic_segments = [seg]
                self._update_topic_summary()
                self.state.reels_triggered += 1
                self.state.status = f"⚡ Tópico cerrado ({decision.fin - decision.inicio:.0f}s) → generando reel!"
                return decision

        self._topic_segments.append(seg)
        self._update_topic_summary()

        clean_now = self._clean_leading_noise(self._topic_segments)
        current_dur = (clean_now[-1].end - clean_now[0].start) if clean_now else 0.0
        if current_dur >= self.state.max_topic_s:
            decision = self._build_decision(clean_now, razon=f"Tópico completo ({current_dur:.0f}s)")
            self._topic_segments = []
            self._update_topic_summary()
            self.state.reels_triggered += 1
            self.state.status = f"⚡ Reel largo ({decision.fin - decision.inicio:.0f}s) disparado!"
            return decision

        if self.state.topic_duration_s < self.state.min_topic_s:
            self.state.status = f"Escuchando ({self.state.topic_duration_s:.0f}s / {self.state.min_topic_s:.0f}s mín)"
        else:
            self.state.status = f"Listo ({self.state.topic_duration_s:.0f}s) · esperando cierre de idea..."
        return None

    def check_silence_closure(self, current_buffer_end_s: float) -> Optional[ClipDecision]:
        if not self.state.enabled or not self._topic_segments:
            return None
        clean = self._clean_leading_noise(self._topic_segments)
        if not clean:
            return None
        dur = clean[-1].end - clean[0].start
        silence_s = current_buffer_end_s - clean[-1].end
        if dur >= self.state.min_topic_s and silence_s >= 2.2:
            decision = self._build_decision(clean, razon="Cierre de tópico por silencio natural")
            self._topic_segments = []
            self._update_topic_summary()
            self.state.reels_triggered += 1
            self.state.status = f"⚡ Tópico cerrado ({decision.fin - decision.inicio:.0f}s) → generando reel!"
            return decision
        return None

    def _build_decision(self, segs: list[TranscriptSegment], razon: str) -> ClipDecision:
        clean = self._clean_leading_noise(segs) or segs
        full_text = " ".join(s.text for s in clean).strip()
        counts = Counter(_content_tokens(full_text))
        kws = [w for w, _ in counts.most_common(5)]
        # Armar hook más limpio: preferir las palabras clave dominantes del tópico si la primera frase es floja
        first_clean = re.sub(r"[^\w\sáéíóúüñÁÉÍÓÚÜÑ¿?¡!%]", "", clean[0].text).strip()
        first_words = first_clean.split()
        if len(first_words) >= 4 and not INTRO_NOISE_RE.search(first_clean):
            hook = " ".join(first_words[:6]).upper()
        elif kws:
            hook = f"CÓMO FUNCIONA: {' '.join(kws[:3]).upper()}"
        else:
            hook = "TÓPICO EN VIVO"
        return ClipDecision(
            clip=True,
            inicio=max(0.0, round(clean[0].start - 0.25, 3)),
            fin=round(clean[-1].end + 0.30, 3),
            titulo_hook=hook,
            palabras_clave=kws,
            puntaje=9.5,
            emoji="🧠",
            razon=razon,
            source="sentient",
        )


class SentientLiveWatcher:
    """
    Bucle Sentient en segundo plano:
    - Si el navegador ya está enviando transcript limpio (SpeechRecognition), NO pisa con
      chunks de 4 s (solo vigila silencios de cierre).
    - Si el navegador no envía transcript, transcribe tramos nuevos cada ~5 s para rastrear
      el tópico, y al disparar el reel final SIEMPRE ejecuta una pasada única limpia de STT
      sobre el clip completo para evitar palabras partidas o incoherentes.
    """

    def __init__(self, pipeline, live_buffer, broadcaster=None) -> None:
        self.pipeline = pipeline
        self.live_buffer = live_buffer
        self.broadcaster = broadcaster
        self.tracker = SentientTopicTracker(min_topic_s=30.0, max_topic_s=65.0)
        self._task: Optional[asyncio.Task] = None
        self._last_transcribed_s: float = 0.0
        self._seg_counter: int = 10000

    def start(self) -> None:
        if self._task and not self._task.done():
            return
        self._last_transcribed_s = 0.0
        self.tracker.reset()
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self._task = None

    async def on_browser_segment(self, seg: TranscriptSegment) -> None:
        """Alimenta Sentient directamente con el transcript limpio del navegador."""
        if not self.tracker.state.enabled:
            return
        _, buf_end = self.live_buffer.get_buffered_range()
        decision = await self.tracker.feed_segment_async(seg, current_buffer_end_s=buf_end, from_browser=True)
        if decision:
            self._dispatch_sentient_decision(decision, used_browser_transcript=True)

    async def _loop(self) -> None:
        tmp_dir = self.pipeline.config.output_dir / ".tmp"
        tmp_dir.mkdir(parents=True, exist_ok=True)
        chunk_file = tmp_dir / "sentient_chunk.ts"

        while True:
            try:
                await asyncio.sleep(4.0)
                if not self.live_buffer.is_running or not self.tracker.state.enabled:
                    continue

                buf_start, buf_end = self.live_buffer.get_buffered_range()
                if buf_end - buf_start < 4.5:
                    continue

                # Si el navegador está mandando transcript limpio, no duplicar con Whisper cada 4 s
                if self.tracker.has_recent_browser_transcript(within_s=10.0):
                    decision = self.tracker.check_silence_closure(buf_end)
                    if decision:
                        self._dispatch_sentient_decision(decision, used_browser_transcript=True)
                    continue

                if self._last_transcribed_s < buf_start:
                    self._last_transcribed_s = buf_start

                new_dur = buf_end - self._last_transcribed_s
                if new_dur < 4.5:
                    decision = self.tracker.check_silence_closure(buf_end)
                    if decision:
                        self._dispatch_sentient_decision(decision, used_browser_transcript=False)
                    continue

                # Transcribir tramo de monitoreo (solo para detectar tópico; el reel final hará pasada única limpia)
                slice_start = max(self._last_transcribed_s, buf_end - 8.0)
                slice_end = buf_end
                raw_path, inner_off = await self.live_buffer.extract_clip(slice_start, slice_end, chunk_file)
                words, text, _ = await self.pipeline.stt.transcribe_clip(
                    raw_clip_path=raw_path,
                    clip_start_s=slice_start,
                    inner_offset_s=inner_off,
                    duration_s=max(1.0, slice_end - slice_start),
                    provider="local",
                    vocab_prompt=self.pipeline.config.stt_vocab_prompt,
                )
                self._last_transcribed_s = slice_end
                chunk_file.unlink(missing_ok=True)

                if words and text.strip():
                    self._seg_counter += 1
                    seg = TranscriptSegment(
                        id=self._seg_counter,
                        start=words[0].start,
                        end=words[-1].end,
                        text=text.strip(),
                        words=words,
                    )
                    if self.broadcaster:
                        await self.broadcaster.publish_segment(seg)
                    decision = await self.tracker.feed_segment_async(seg, current_buffer_end_s=buf_end, from_browser=False)
                    if decision:
                        self._dispatch_sentient_decision(decision, used_browser_transcript=False)
                else:
                    decision = self.tracker.check_silence_closure(buf_end)
                    if decision:
                        self._dispatch_sentient_decision(decision, used_browser_transcript=False)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.warning("Error en bucle Sentient: %s", exc)
                await asyncio.sleep(2.0)

    def _dispatch_sentient_decision(self, decision: ClipDecision, used_browser_transcript: bool) -> None:
        buf_start, buf_end = self.live_buffer.get_buffered_range()
        decision.inicio = max(buf_start, decision.inicio)
        decision.fin = min(buf_end, decision.fin)
        if decision.fin - decision.inicio < 12.0:
            return
        # Si vino del monitoreo por chunks de 4s, forzar pasada ÚNICA limpia de STT sobre el clip completo
        # (usando ElevenLabs Scribe / Groq si está configurado, o Whisper con contexto entero sin cortes!)
        words = self.pipeline.window.get_words_in_range(decision.inicio, decision.fin) if used_browser_transcript else []
        segs = self.pipeline.window.get_segments_in_range(decision.inicio, decision.fin) if used_browser_transcript else []
        transcript_text = " ".join(s.text for s in segs).strip()
        task = asyncio.create_task(
            self.pipeline._produce_reel(
                decision=decision,
                words=words,
                transcript_text=transcript_text,
                detect_ms=0.0,
                t_origin=time.perf_counter(),
                force_clean_stt=(not used_browser_transcript) or (self.pipeline.config.stt_provider != "local"),
            )
        )
        self.pipeline._render_tasks.add(task)
        task.add_done_callback(self.pipeline._render_tasks.discard)
