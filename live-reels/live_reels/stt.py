from __future__ import annotations

import asyncio
import logging
import os
import time
import wave
from pathlib import Path
from typing import Optional

import httpx
import numpy as np

from .models import WordTimestamp

logger = logging.getLogger("live_reels.stt")

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent.parent / "models"


class LocalWhisperSTT:
    """
    Transcriptor multi-motor con timestamps exactos palabra por palabra:
    - elevenlabs: ElevenLabs Scribe v1 (máxima precisión en español + jerga técnica)
    - groq: Groq Whisper Large v3 Turbo (~400 ms, muy coherente)
    - local: faster-whisper local (100% offline, soporta vocabulario/contexto initial_prompt)
    Si un motor cloud falla o no tiene API key, cae automáticamente a Whisper local.
    """

    def __init__(
        self,
        model_size: str = "base",
        model_dir: Path = DEFAULT_MODEL_DIR,
        language: str = "es",
    ) -> None:
        self.model_size = model_size
        self.model_dir = Path(model_dir)
        self.language = language
        self._model = None
        self._load_lock = asyncio.Lock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _load_sync(self) -> None:
        if self._model is not None:
            return
        from faster_whisper import WhisperModel

        t0 = time.perf_counter()
        self.model_dir.mkdir(parents=True, exist_ok=True)
        try:
            self._model = WhisperModel(
                self.model_size,
                device="cpu",
                compute_type="int8",
                download_root=str(self.model_dir),
                local_files_only=True,
            )
        except Exception:
            self._model = WhisperModel(
                self.model_size,
                device="cpu",
                compute_type="int8",
                download_root=str(self.model_dir),
            )
        logger.info("Whisper local (%s) cargado en %.0f ms", self.model_size, (time.perf_counter() - t0) * 1000.0)

    async def preload(self) -> None:
        async with self._load_lock:
            if self._model is None:
                await asyncio.to_thread(self._load_sync)

    async def _extract_wav(
        self,
        raw_clip_path: Path,
        inner_offset_s: float,
        duration_s: float,
    ) -> Optional[Path]:
        wav_path = raw_clip_path.with_suffix(".16k.wav")
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{max(0.0, inner_offset_s):.3f}",
            "-i",
            str(raw_clip_path),
            "-t",
            f"{duration_s:.3f}",
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            str(wav_path),
        ]
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0 or not wav_path.exists():
            logger.warning("No se pudo extraer audio para STT: %s", stderr.decode(errors="ignore").strip())
            return None
        return wav_path

    async def _transcribe_elevenlabs(
        self,
        wav_path: Path,
        clip_start_s: float,
        api_key: str,
    ) -> tuple[list[WordTimestamp], str]:
        async with httpx.AsyncClient(timeout=8.0) as client:
            with wav_path.open("rb") as fh:
                resp = await client.post(
                    "https://api.elevenlabs.io/v1/speech-to-text",
                    headers={"xi-api-key": api_key.strip()},
                    data={
                        "model_id": "scribe_v1",
                        "language_code": "spa",
                        "timestamps_granularity": "word",
                        "tag_audio_events": "false",
                    },
                    files={"file": ("clip.wav", fh, "audio/wav")},
                )
            resp.raise_for_status()
            payload = resp.json()

        words: list[WordTimestamp] = []
        for item in payload.get("words", []):
            if item.get("type") not in (None, "word"):
                continue
            w_txt = str(item.get("text", "")).strip()
            if not w_txt:
                continue
            ws = max(0.0, float(item.get("start", 0.0)))
            we = max(ws + 0.05, float(item.get("end", ws + 0.2)))
            words.append(
                WordTimestamp(
                    word=w_txt,
                    start=round(clip_start_s + ws, 3),
                    end=round(clip_start_s + we, 3),
                )
            )
        text = str(payload.get("text", "")).strip() or " ".join(w.word for w in words)
        return words, text

    async def _transcribe_groq(
        self,
        wav_path: Path,
        clip_start_s: float,
        api_key: str,
        vocab_prompt: str = "",
    ) -> tuple[list[WordTimestamp], str]:
        async with httpx.AsyncClient(timeout=6.0) as client:
            data = [
                ("model", "whisper-large-v3-turbo"),
                ("language", "es"),
                ("response_format", "verbose_json"),
                ("timestamp_granularities[]", "word"),
            ]
            if vocab_prompt.strip():
                data.append(("prompt", vocab_prompt.strip()))
            with wav_path.open("rb") as fh:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key.strip()}"},
                    data=data,
                    files={"file": ("clip.wav", fh, "audio/wav")},
                )
            resp.raise_for_status()
            payload = resp.json()

        words: list[WordTimestamp] = []
        for item in payload.get("words", []):
            w_txt = str(item.get("word", "")).strip()
            if not w_txt:
                continue
            ws = max(0.0, float(item.get("start", 0.0)))
            we = max(ws + 0.05, float(item.get("end", ws + 0.2)))
            words.append(
                WordTimestamp(
                    word=w_txt,
                    start=round(clip_start_s + ws, 3),
                    end=round(clip_start_s + we, 3),
                )
            )
        text = str(payload.get("text", "")).strip() or " ".join(w.word for w in words)
        return words, text

    async def _transcribe_local(
        self,
        wav_path: Path,
        clip_start_s: float,
        vocab_prompt: str = "",
    ) -> tuple[list[WordTimestamp], str]:
        await self.preload()

        def _run() -> tuple[list[WordTimestamp], str]:
            with wave.open(str(wav_path), "rb") as wf:
                raw_pcm = wf.readframes(wf.getnframes())
            audio_np = np.frombuffer(raw_pcm, dtype=np.int16).astype(np.float32) / 32768.0
            if audio_np.size == 0:
                return [], ""
            prompt = (
                f"Transcripción en español claro y técnico. Vocabulario: {vocab_prompt.strip()}."
                if vocab_prompt.strip()
                else "Transcripción en español natural y claro."
            )
            segments, _ = self._model.transcribe(
                audio_np,
                language=self.language,
                beam_size=2,
                best_of=2,
                word_timestamps=True,
                vad_filter=False,
                condition_on_previous_text=True,
                initial_prompt=prompt,
            )
            words: list[WordTimestamp] = []
            parts: list[str] = []
            for seg in segments:
                txt = (seg.text or "").strip()
                if txt:
                    parts.append(txt)
                if seg.words:
                    for w in seg.words:
                        w_txt = (w.word or "").strip()
                        if not w_txt:
                            continue
                        ws = max(0.0, float(w.start))
                        we = max(ws + 0.06, float(w.end))
                        words.append(
                            WordTimestamp(
                                word=w_txt,
                                start=round(clip_start_s + ws, 3),
                                end=round(clip_start_s + we, 3),
                            )
                        )
            return words, " ".join(parts).strip()

        return await asyncio.to_thread(_run)

    async def transcribe_clip(
        self,
        raw_clip_path: Path,
        clip_start_s: float,
        inner_offset_s: float,
        duration_s: float,
        provider: str = "local",
        api_key: str = "",
        vocab_prompt: str = "",
    ) -> tuple[list[WordTimestamp], str, float]:
        t0 = time.perf_counter()
        wav_path = await self._extract_wav(raw_clip_path, inner_offset_s, duration_s)
        if not wav_path:
            return [], "", (time.perf_counter() - t0) * 1000.0

        prov = (provider or "local").strip().lower()
        key = (api_key or "").strip()

        try:
            if prov == "elevenlabs":
                effective_key = key or os.getenv("ELEVENLABS_API_KEY", "")
                if effective_key:
                    try:
                        words, text = await self._transcribe_elevenlabs(wav_path, clip_start_s, effective_key)
                        elapsed_ms = (time.perf_counter() - t0) * 1000.0
                        logger.info("ElevenLabs Scribe listo en %.0f ms (%d palabras): %s", elapsed_ms, len(words), text[:80])
                        return words, text, elapsed_ms
                    except Exception as exc:
                        logger.warning("ElevenLabs Scribe falló (%s) → fallback a Whisper local", exc)

            if prov == "groq":
                effective_key = key or os.getenv("GROQ_API_KEY", "")
                if effective_key:
                    try:
                        words, text = await self._transcribe_groq(wav_path, clip_start_s, effective_key, vocab_prompt)
                        elapsed_ms = (time.perf_counter() - t0) * 1000.0
                        logger.info("Groq Whisper v3 Turbo listo en %.0f ms (%d palabras): %s", elapsed_ms, len(words), text[:80])
                        return words, text, elapsed_ms
                    except Exception as exc:
                        logger.warning("Groq Whisper falló (%s) → fallback a Whisper local", exc)

            words, text = await self._transcribe_local(wav_path, clip_start_s, vocab_prompt)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            logger.info("Whisper local listo en %.0f ms (%d palabras): %s", elapsed_ms, len(words), text[:80])
            return words, text, elapsed_ms
        finally:
            wav_path.unlink(missing_ok=True)
