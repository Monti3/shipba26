from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from pathlib import Path
from typing import AsyncIterator, Optional

from .models import TranscriptSegment, WordTimestamp

logger = logging.getLogger("live_reels.transcript")


def estimate_word_timestamps(text: str, start_s: float, end_s: float) -> list[WordTimestamp]:
    """
    Si el transcript llega sin timestamps por palabra, distribuye el tiempo del segmento
    proporcionalmente a la longitud fonética aproximada de cada palabra (< 1 ms).
    """
    raw_words = [w for w in text.strip().split() if w]
    if not raw_words:
        return []
    total_dur = max(0.2, end_s - start_s)
    weights = [max(2.0, float(len(re.sub(r"[^\wáéíóúüñÁÉÍÓÚÜÑ]", "", w))) + 1.0) for w in raw_words]
    weight_sum = sum(weights)
    cursor = start_s
    result: list[WordTimestamp] = []
    for w, wt in zip(raw_words, weights):
        w_dur = total_dur * (wt / weight_sum)
        result.append(WordTimestamp(word=w, start=round(cursor, 3), end=round(cursor + w_dur, 3)))
        cursor += w_dur
    if result:
        result[-1].end = round(end_s, 3)
    return result


async def maybe_align_with_whisperx(
    audio_or_video_path: Path,
    clip_start_s: float,
    text: str,
    language: str = "es",
) -> Optional[list[WordTimestamp]]:
    """
    Forced alignment opcional con whisperX solo sobre el clip elegido (10-30 s)
    cuando el transcript de entrada no trae timestamps por palabra.
    """
    try:
        import whisperx  # type: ignore
    except ImportError:
        return None

    def _run_align() -> list[WordTimestamp]:
        device = "cpu"
        model_a, metadata = whisperx.load_align_model(language_code=language, device=device)
        audio = whisperx.load_audio(str(audio_or_video_path))
        duration = len(audio) / 16000.0
        segments = [{"text": text, "start": 0.0, "end": duration}]
        aligned = whisperx.align(segments, model_a, metadata, audio, device, return_char_alignments=False)
        out: list[WordTimestamp] = []
        for seg in aligned.get("segments", []):
            for w in seg.get("words", []):
                if "start" in w and "end" in w:
                    out.append(
                        WordTimestamp(
                            word=w["word"],
                            start=round(clip_start_s + float(w["start"]), 3),
                            end=round(clip_start_s + float(w["end"]), 3),
                        )
                    )
        return out

    return await asyncio.to_thread(_run_align)


class TranscriptWindow:
    """
    Mantiene una ventana deslizante de los últimos ~90 s de transcript con timestamps,
    aplica el offset fijo transcript↔video y permite ajustar cortes a límites limpios
    de palabra y frase (nunca corta a mitad de palabra ni de idea).
    """

    def __init__(self, window_s: float = 90.0, offset_s: float = 0.0) -> None:
        self.window_s = window_s
        self.offset_s = offset_s
        self.segments: list[TranscriptSegment] = []
        self._next_id = 1
        self.latest_time_s: float = 0.0

    def add_segment(
        self,
        start: float,
        end: float,
        text: str,
        words: Optional[list[dict | WordTimestamp]] = None,
    ) -> TranscriptSegment:
        adj_start = max(0.0, float(start) + self.offset_s)
        adj_end = max(adj_start + 0.1, float(end) + self.offset_s)

        parsed_words: list[WordTimestamp] = []
        if words:
            for w in words:
                if isinstance(w, WordTimestamp):
                    parsed_words.append(
                        WordTimestamp(
                            word=w.word,
                            start=max(0.0, w.start + self.offset_s),
                            end=max(0.0, w.end + self.offset_s),
                        )
                    )
                elif isinstance(w, dict) and w.get("word"):
                    ws = max(0.0, float(w.get("start", start)) + self.offset_s)
                    we = max(ws + 0.05, float(w.get("end", ws + 0.2)) + self.offset_s)
                    parsed_words.append(WordTimestamp(word=str(w["word"]).strip(), start=ws, end=we))
        if not parsed_words:
            parsed_words = estimate_word_timestamps(text, adj_start, adj_end)

        seg = TranscriptSegment(
            id=self._next_id,
            start=round(adj_start, 3),
            end=round(adj_end, 3),
            text=text.strip(),
            words=parsed_words,
        )
        self._next_id += 1
        self.segments.append(seg)
        self.latest_time_s = max(self.latest_time_s, seg.end)
        self._prune()
        return seg

    def _prune(self) -> None:
        cutoff = self.latest_time_s - self.window_s
        if cutoff > 0:
            self.segments = [s for s in self.segments if s.end >= cutoff]

    def get_segments_in_range(self, start_s: float, end_s: float) -> list[TranscriptSegment]:
        return [s for s in self.segments if s.end >= start_s and s.start <= end_s]

    def get_words_in_range(self, start_s: float, end_s: float) -> list[WordTimestamp]:
        words: list[WordTimestamp] = []
        for seg in self.segments:
            if seg.end < start_s or seg.start > end_s:
                continue
            for w in seg.words:
                mid = (w.start + w.end) / 2.0
                if start_s - 0.08 <= mid <= end_s + 0.08:
                    words.append(w)
        return words

    def snap_boundaries(
        self,
        raw_start: float,
        raw_end: float,
        min_s: float = 10.0,
        max_s: float = 30.0,
        pad_start_s: float = 0.20,
        pad_end_s: float = 0.25,
    ) -> tuple[float, float, list[TranscriptSegment]]:
        """
        Ajusta inicio y fin a límites completos de frase (nunca corta a mitad de palabra ni de idea).
        """
        if not self.segments:
            return max(0.0, raw_start), max(raw_start + min_s, raw_end), []

        # Elegir segmentos que intersectan el rango pedido
        chosen = [s for s in self.segments if s.end > raw_start + 0.25 and s.start < raw_end - 0.25]
        if not chosen:
            # Si no hay intersección exacta, tomar la cola reciente hasta ~min_s..20s
            chosen = []
            for s in reversed(self.segments):
                chosen.insert(0, s)
                if chosen[-1].end - chosen[0].start >= min_s:
                    break

        # Expandir hacia atrás si queda más corto que min_s
        while chosen and (chosen[-1].end - chosen[0].start) < min_s:
            idx = self.segments.index(chosen[0])
            if idx == 0:
                break
            prev_seg = self.segments[idx - 1]
            if (chosen[-1].end - prev_seg.start) <= max_s:
                chosen.insert(0, prev_seg)
            else:
                break

        # Recortar desde el inicio por frases completas si excede max_s
        while len(chosen) > 1 and (chosen[-1].end - chosen[0].start) > max_s:
            chosen.pop(0)

        first_word_start = chosen[0].words[0].start if chosen[0].words else chosen[0].start
        last_word_end = chosen[-1].words[-1].end if chosen[-1].words else chosen[-1].end
        snapped_start = max(0.0, round(first_word_start - pad_start_s, 3))
        snapped_end = round(last_word_end + pad_end_s, 3)
        return snapped_start, snapped_end, chosen

    def format_for_llm(self, since_s: float = 0.0) -> str:
        lines = []
        for s in self.segments:
            if s.end <= since_s:
                continue
            lines.append(f"[{s.start:6.2f}s - {s.end:6.2f}s] {s.text}")
        return "\n".join(lines)


def _parse_srt_time(ts: str) -> float:
    ts = ts.strip().replace(",", ".")
    h, m, s = ts.split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def load_transcript_file(path: Path) -> list[dict]:
    """Soporta JSON ({segments: [...]} o [...]), JSONL y SRT."""
    suffix = path.suffix.lower()
    raw = path.read_text(encoding="utf-8")
    if suffix == ".srt":
        blocks = re.split(r"\n\s*\n", raw.strip())
        out = []
        for b in blocks:
            lines = [l.strip() for l in b.splitlines() if l.strip()]
            if len(lines) >= 3 and "-->" in lines[1]:
                t0, t1 = lines[1].split("-->")
                out.append(
                    {
                        "start": _parse_srt_time(t0),
                        "end": _parse_srt_time(t1),
                        "text": " ".join(lines[2:]),
                    }
                )
        return out

    if suffix == ".jsonl":
        return [json.loads(line) for line in raw.splitlines() if line.strip()]

    data = json.loads(raw)
    if isinstance(data, dict) and "segments" in data:
        return data["segments"]
    if isinstance(data, list):
        return data
    raise ValueError(f"Formato de transcript no reconocido en {path}")


async def replay_transcript_file(
    path: Path,
    playback_speed: float = 1.0,
) -> AsyncIterator[dict]:
    """Simula tiempo real emitiendo cada frase exactamente cuando termina su timestamp."""
    items = load_transcript_file(path)
    items.sort(key=lambda x: float(x.get("end", 0.0)))
    speed = max(0.1, float(playback_speed))
    t0 = time.monotonic()
    for item in items:
        end_s = float(item.get("end", 0.0))
        target_wall = t0 + (end_s / speed)
        wait_s = target_wall - time.monotonic()
        if wait_s > 0:
            await asyncio.sleep(wait_s)
        yield item


async def tail_transcript_file(path: Path, poll_interval_s: float = 0.15) -> AsyncIterator[dict]:
    """Lee en vivo un archivo JSONL que se va escribiendo en disco."""
    while not path.exists():
        await asyncio.sleep(poll_interval_s)
    with path.open("r", encoding="utf-8") as fh:
        while True:
            line = fh.readline()
            if not line:
                await asyncio.sleep(poll_interval_s)
                continue
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                logger.warning("Línea JSONL ignorada: %s", line[:80])


async def stream_transcript_websocket(url: str) -> AsyncIterator[dict]:
    """Recibe frases en vivo vía WebSocket (formato JSON {start, end, text, words?})."""
    import websockets

    async with websockets.connect(url) as ws:
        async for message in ws:
            try:
                payload = json.loads(message)
            except json.JSONDecodeError:
                continue
            if isinstance(payload, dict) and payload.get("text"):
                if payload.get("is_final", True):
                    yield payload
