from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncIterator, Callable, Optional

from .config import PipelineConfig
from .detector import MomentDetector
from .jumpcut import build_jumpcut_plan
from .models import ClipDecision, LatencyMetrics, ReelMetadata
from .renderer import ReelRenderer
from .stt import LocalWhisperSTT
from .subtitles import generate_karaoke_ass
from .transcript import TranscriptWindow, maybe_align_with_whisperx
from .video_buffer import VideoBuffer

logger = logging.getLogger("live_reels.pipeline")


def _slugify(text: str, max_len: int = 36) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm).strip("_").lower()
    return (slug[:max_len].strip("_")) or "reel"


class LiveReelsPipeline:
    """
    Orquesta ingesta de video + ventana de transcript + detección de momentos +
    corte sin reencodeo + subtítulos karaoke .ass + render 9:16 + guardado en ./reels/.
    """

    def __init__(
        self,
        config: PipelineConfig,
        video_buffer: VideoBuffer,
        on_reel_ready: Optional[Callable[[ReelMetadata], None]] = None,
    ) -> None:
        self.config = config
        self.video_buffer = video_buffer
        self.window = TranscriptWindow(
            window_s=config.transcript_window_s,
            offset_s=config.transcript_offset_s,
        )
        self.detector = MomentDetector(config)
        self.renderer = ReelRenderer(config)
        self.stt = LocalWhisperSTT()
        self.on_reel_ready = on_reel_ready

        self.config.output_dir.mkdir(parents=True, exist_ok=True)
        self.last_clipped_end_s: float = 0.0
        self.reels: list[ReelMetadata] = []
        self._render_tasks: set[asyncio.Task] = set()
        self._render_sem = asyncio.Semaphore(2)
        self._clip_lock = asyncio.Lock()

    async def process_transcript_stream(self, stream: AsyncIterator[dict]) -> None:
        async for item in stream:
            seg = self.window.add_segment(
                start=float(item.get("start", self.window.latest_time_s)),
                end=float(item.get("end", self.window.latest_time_s + 2.0)),
                text=str(item.get("text", "")),
                words=item.get("words"),
            )
            logger.debug("Frase recibida [%.2f-%.2f]: %s", seg.start, seg.end, seg.text)

            # Evaluar momento al cierre de cada frase
            t_phrase_done = time.perf_counter()
            decision, detect_ms = await self.detector.evaluate(self.window, self.last_clipped_end_s)
            if decision:
                self._schedule_clip(decision, detect_ms, t_phrase_done)

    def trigger_manual_clip(
        self,
        duration_s: Optional[float] = None,
        smart_extend: bool = True,
        max_extend_s: float = 22.0,
    ) -> Optional[asyncio.Task]:
        """
        Disparo manual instantáneo.
        Si `smart_extend=True`, lee hasta `max_extend_s` del buffer circular HLS y usa
        las pausas / inicios de oración del transcript para extender el inicio hacia atrás
        hasta el comienzo natural de la idea (evitando cortar a mitad de frase).
        """
        dur = float(duration_s or self.config.manual_clip_s)
        t_start = time.perf_counter()

        # Si el buffer expone rango HLS en vivo (WebSocketVideoBuffer), usar los segundos reales grabados
        if hasattr(self.video_buffer, "get_buffered_range"):
            buf_start, buf_end = self.video_buffer.get_buffered_range()
            if buf_end - buf_start >= 1.8:
                lookback = max(dur, max_extend_s) if smart_extend else dur
                clip_end = buf_end
                clip_start = max(buf_start, buf_end - lookback)
                segs = self.window.get_segments_in_range(clip_start - 0.5, clip_end + 0.5)
                words = self.window.get_words_in_range(clip_start, clip_end)
                transcript_text = " ".join(s.text for s in segs).strip()
                keywords = self.detector._extract_keywords(transcript_text) if transcript_text else []
                hook = (
                    self.detector._make_hook_title(segs[0].text, keywords)
                    if segs
                    else f"EN VIVO · {int(round(clip_end - clip_start))}S"
                )
                decision = ClipDecision(
                    clip=True,
                    inicio=round(clip_start, 3),
                    fin=round(clip_end, 3),
                    titulo_hook=hook,
                    palabras_clave=keywords,
                    puntaje=10.0,
                    emoji="🎬",
                    razon=f"Disparo manual ({'auto-extensión' if smart_extend else f'{dur:.0f}s'})",
                    source="manual",
                )
                task = asyncio.create_task(
                    self._produce_reel(
                        decision,
                        words,
                        transcript_text,
                        detect_ms=0.0,
                        t_origin=t_start,
                        smart_extend_min_s=dur if smart_extend else None,
                        force_clean_stt=(self.config.stt_provider != "local"),
                    )
                )
                self._render_tasks.add(task)
                task.add_done_callback(self._render_tasks.discard)
                return task

        if not self.window.segments:
            logger.warning("Disparo manual ignorado: todavía no hay video ni transcript suficiente.")
            return None
        decision = self.detector.build_manual_clip(self.window, duration_s=dur)
        return self._schedule_clip(decision, detect_ms=0.0, t_origin=t_start)

    async def ingest_live_segment(
        self,
        start: float,
        end: float,
        text: str,
        words: Optional[list] = None,
        auto_detect: bool = True,
    ) -> Optional[asyncio.Task]:
        """Recibe una frase en vivo desde el micrófono/WebSocket y evalúa si amerita reel automático."""
        if not text or not text.strip():
            return None
        self.window.add_segment(start=start, end=end, text=text.strip(), words=words)
        if not auto_detect:
            return None
        t_phrase_done = time.perf_counter()
        decision, detect_ms = await self.detector.evaluate(self.window, self.last_clipped_end_s)
        if decision:
            # Si hay buffer en vivo, acotar al rango disponible en disco
            if hasattr(self.video_buffer, "get_buffered_range"):
                buf_start, buf_end = self.video_buffer.get_buffered_range()
                if buf_end - buf_start < 4.0:
                    return None
                decision.inicio = max(buf_start, decision.inicio)
                decision.fin = min(buf_end, decision.fin)
                if decision.fin - decision.inicio < 6.0:
                    return None
            return self._schedule_clip(decision, detect_ms, t_phrase_done)
        return None

    def reset_live_session(self) -> None:
        self.window = TranscriptWindow(
            window_s=self.config.transcript_window_s,
            offset_s=self.config.transcript_offset_s,
        )
        self.last_clipped_end_s = 0.0

    def _schedule_clip(
        self,
        decision: ClipDecision,
        detect_ms: float,
        t_origin: float,
    ) -> asyncio.Task:
        # Ajustar bordes a límites limpios de frase/palabra (nunca corta a mitad de palabra ni de idea)
        snapped_start, snapped_end, segs = self.window.snap_boundaries(
            decision.inicio,
            decision.fin,
            min_s=self.config.min_clip_s if decision.source == "auto" else 6.0,
            max_s=self.config.max_clip_s,
            pad_start_s=self.config.pad_start_s,
            pad_end_s=self.config.pad_end_s,
        )
        decision.inicio = snapped_start
        decision.fin = snapped_end
        if decision.source == "auto":
            self.last_clipped_end_s = max(self.last_clipped_end_s, snapped_end)

        words = self.window.get_words_in_range(snapped_start, snapped_end)
        transcript_text = " ".join(s.text for s in segs)

        task = asyncio.create_task(
            self._produce_reel(decision, words, transcript_text, detect_ms, t_origin)
        )
        self._render_tasks.add(task)
        task.add_done_callback(self._render_tasks.discard)
        return task

    async def wait_pending_renders(self) -> None:
        if self._render_tasks:
            await asyncio.gather(*list(self._render_tasks), return_exceptions=True)

    @staticmethod
    def _refine_smart_window(
        words: list,
        window_start_s: float,
        window_end_s: float,
        min_dur_s: float,
    ) -> tuple[float, float, list]:
        """
        Dada una ventana amplia del buffer (ej. 22 s) y sus palabras con timestamps,
        encuentra el inicio natural de oración/pausa más coherente que garantice al menos
        `min_dur_s` segundos (sin arrancar a mitad de idea) y cierra limpio tras la última palabra.
        """
        if len(words) < 3:
            return window_start_s, window_end_s, words

        # Fin natural: última palabra + 0.30 s de aire (sin pasarse del video grabado)
        natural_end = min(window_end_s, words[-1].end + 0.30)
        target_start = max(window_start_s, natural_end - min_dur_s)

        # Buscar puntos limpios de inicio: primera palabra, palabra tras signo .!? o pausa >= 0.38 s
        candidate_indices = [0]
        for idx in range(1, len(words)):
            prev_w = words[idx - 1]
            cur_w = words[idx]
            gap = cur_w.start - prev_w.end
            if re.search(r"[.!?]$", prev_w.word.strip()) or gap >= 0.38:
                candidate_indices.append(idx)

        # Elegir el inicio de oración más cercano hacia atrás (<= target_start + 1.5s) para dar contexto completo
        chosen_idx = 0
        for idx in candidate_indices:
            w_start = words[idx].start
            # Si todavía queda al menos min_dur_s (o casi) desde este inicio de frase, avanzar hasta el más cercano
            if natural_end - w_start >= max(8.0, min_dur_s - 1.2):
                chosen_idx = idx
            else:
                break

        natural_start = max(window_start_s, words[chosen_idx].start - 0.22)
        trimmed_words = words[chosen_idx:]
        return round(natural_start, 3), round(natural_end, 3), trimmed_words

    async def _produce_reel(
        self,
        decision: ClipDecision,
        words: list,
        transcript_text: str,
        detect_ms: float,
        t_origin: float,
        smart_extend_min_s: Optional[float] = None,
        force_clean_stt: bool = False,
    ) -> Optional[ReelMetadata]:
        async with self._render_sem:
            ts_tag = datetime.now().strftime("%Y%m%d_%H%M%S")
            slug = _slugify(decision.titulo_hook)
            base_name = f"{ts_tag}_{slug}"
            # Evitar colisión si se disparan 2 reels en el mismo segundo
            out_mp4 = self.config.output_dir / f"{base_name}.mp4"
            counter = 1
            while out_mp4.exists():
                base_name = f"{ts_tag}_{slug}_{counter}"
                out_mp4 = self.config.output_dir / f"{base_name}.mp4"
                counter += 1

            out_json = self.config.output_dir / f"{base_name}.json"
            tmp_dir = self.config.output_dir / ".tmp"
            tmp_dir.mkdir(parents=True, exist_ok=True)
            raw_clip = tmp_dir / f"{base_name}_raw.ts"
            ass_file = tmp_dir / f"{base_name}.ass"

            duration_s = max(1.0, round(decision.fin - decision.inicio, 3))
            metrics = LatencyMetrics(detect_ms=detect_ms)

            try:
                # 1. Corte rápido desde el buffer circular sin reencodear
                t_cut0 = time.perf_counter()
                raw_clip, inner_offset_s = await self.video_buffer.extract_clip(
                    decision.inicio, decision.fin, raw_clip
                )
                metrics.cut_ms = (time.perf_counter() - t_cut0) * 1000.0

                # 2. Transcripción / alineación palabra por palabra (pasada única limpia sobre el clip completo)
                if force_clean_stt or not words:
                    try:
                        stt_words, stt_text, stt_ms = await self.stt.transcribe_clip(
                            raw_clip_path=raw_clip,
                            clip_start_s=decision.inicio,
                            inner_offset_s=inner_offset_s,
                            duration_s=duration_s,
                            provider=self.config.stt_provider,
                            api_key=self.config.stt_api_key,
                            vocab_prompt=self.config.stt_vocab_prompt,
                        )
                        metrics.align_ms = stt_ms
                        if stt_words:
                            words = stt_words
                            transcript_text = stt_text
                    except Exception as exc:
                        logger.warning("STT local falló: %s", exc)
                elif self.config.use_whisperx_fallback and not words:
                    t_al0 = time.perf_counter()
                    aligned = await maybe_align_with_whisperx(raw_clip, decision.inicio, transcript_text)
                    metrics.align_ms = (time.perf_counter() - t_al0) * 1000.0
                    if aligned:
                        words = aligned

                # 2b. Extensión inteligente de idea: ajustar inicio/fin exactos sobre el clip crudo
                if smart_extend_min_s and words:
                    new_start, new_end, trimmed_words = self._refine_smart_window(
                        words=words,
                        window_start_s=decision.inicio,
                        window_end_s=decision.fin,
                        min_dur_s=smart_extend_min_s,
                    )
                    shift_s = max(0.0, new_start - decision.inicio)
                    inner_offset_s += shift_s
                    decision.inicio = new_start
                    decision.fin = new_end
                    duration_s = max(1.5, round(new_end - new_start, 3))
                    words = trimmed_words
                    transcript_text = " ".join(w.word for w in words).strip()

                # 2c. Jump-cuts automáticos: sacar silencios largos, muletillas y tartamudeos
                keep_segments = None
                if self.config.remove_silences and words:
                    jc = build_jumpcut_plan(
                        words=words,
                        clip_start_s=decision.inicio,
                        clip_duration_s=duration_s,
                    )
                    if jc.cuts_count > 0 or jc.removed_s >= 0.35:
                        keep_segments = jc.keep_segments
                        words = jc.remapped_words
                        duration_s = jc.new_duration_s
                        transcript_text = " ".join(w.word for w in words).strip()
                        logger.info(
                            "Jump-cut aplicado: %d cortes, -%.2fs de silencios/muletillas eliminados → %.1fs",
                            jc.cuts_count,
                            jc.removed_s,
                            duration_s,
                        )

                if transcript_text:
                    decision.palabras_clave = self.detector._extract_keywords(transcript_text)
                    if decision.titulo_hook.startswith("EN VIVO"):
                        decision.titulo_hook = self.detector._make_hook_title(
                            transcript_text, decision.palabras_clave
                        )

                # 3. Generar subtítulos karaoke .ass + render 1080x1920 9:16
                generate_karaoke_ass(
                    words=words,
                    clip_start_s=decision.inicio,
                    clip_duration_s=duration_s,
                    titulo_hook=decision.titulo_hook,
                    palabras_clave=decision.palabras_clave,
                    emoji=decision.emoji,
                    dest_path=ass_file,
                    font_name=self.config.font_name,
                )
                metrics.render_ms = await self.renderer.render(
                    raw_clip_path=raw_clip,
                    inner_offset_s=inner_offset_s,
                    duration_s=duration_s,
                    ass_path=ass_file,
                    output_mp4_path=out_mp4,
                    keep_segments=keep_segments,
                )
                metrics.total_ms = (time.perf_counter() - t_origin) * 1000.0

                meta = ReelMetadata(
                    id=base_name,
                    filename=out_mp4.name,
                    video_path=str(out_mp4),
                    json_path=str(out_json),
                    created_at=datetime.now(timezone.utc).isoformat(),
                    source=decision.source,
                    inicio=decision.inicio,
                    fin=decision.fin,
                    duracion_s=duration_s,
                    titulo_hook=decision.titulo_hook,
                    palabras_clave=decision.palabras_clave,
                    puntaje=decision.puntaje,
                    emoji=decision.emoji,
                    encoder=self.renderer.encoder,
                    transcript_text=transcript_text,
                    latencia=metrics,
                )
                out_json.write_text(json.dumps(meta.to_dict(), indent=2, ensure_ascii=False), encoding="utf-8")
                self.reels.insert(0, meta)

                status_tag = "OK <5s" if metrics.total_ms < 5000 else "LENTO >5s"
                logger.info(
                    "REEL LISTO [%s] %s (%.1fs | score=%.1f) → detección=%.0fms | corte=%.0fms | render=%.0fms | TOTAL=%.0fms",
                    status_tag,
                    out_mp4.name,
                    duration_s,
                    decision.puntaje,
                    metrics.detect_ms,
                    metrics.cut_ms,
                    metrics.render_ms,
                    metrics.total_ms,
                )
                if self.on_reel_ready:
                    self.on_reel_ready(meta)
                return meta
            except Exception as exc:
                logger.exception("Error produciendo reel %s: %s", base_name, exc)
                return None
            finally:
                raw_clip.unlink(missing_ok=True)
                ass_file.unlink(missing_ok=True)

    async def close(self) -> None:
        await self.wait_pending_renders()
        await self.detector.close()
        await self.video_buffer.stop()
