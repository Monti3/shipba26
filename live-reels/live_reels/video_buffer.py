from __future__ import annotations

import asyncio
import logging
import shutil
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

logger = logging.getLogger("live_reels.video_buffer")


@dataclass
class HlsSegment:
    path: Path
    start_s: float
    duration_s: float

    @property
    def end_s(self) -> float:
        return self.start_s + self.duration_s


class VideoBuffer:
    """
    Maneja el buffer circular de video (segmentos HLS/TS de 2 s) para entrada en vivo
    (RTMP, cámara local o archivo que crece) y corte rápido sin reencodear la entrada.
    En modo prueba también puede trabajar directamente sobre un archivo local.
    """

    def __init__(
        self,
        buffer_dir: Path,
        segment_duration_s: int = 2,
        buffer_window_s: int = 120,
        local_source_file: Optional[Path] = None,
    ) -> None:
        self.buffer_dir = Path(buffer_dir)
        self.segment_duration_s = segment_duration_s
        self.buffer_window_s = buffer_window_s
        self.local_source_file = Path(local_source_file) if local_source_file else None
        self.playlist_path = self.buffer_dir / "stream.m3u8"
        self._proc: Optional[asyncio.subprocess.Process] = None
        self._stream_start_monotonic: Optional[float] = None
        self._use_hls_segments: bool = False

    async def prepare_local_hls_buffer(self) -> None:
        """
        En modo prueba: segmenta el archivo local en chunks TS de 2 s sin reencodear (-c copy)
        para ejercitar el mismo mecanismo de corte por segmentos HLS que en producción.
        """
        if not self.local_source_file or not self.local_source_file.exists():
            raise FileNotFoundError(f"Video local no encontrado: {self.local_source_file}")

        if self.buffer_dir.exists():
            shutil.rmtree(self.buffer_dir)
        self.buffer_dir.mkdir(parents=True, exist_ok=True)

        t0 = time.perf_counter()
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(self.local_source_file),
            "-c",
            "copy",
            "-f",
            "hls",
            "-hls_time",
            str(self.segment_duration_s),
            "-hls_list_size",
            "0",
            "-hls_segment_filename",
            str(self.buffer_dir / "seg_%05d.ts"),
            str(self.playlist_path),
        ]
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0:
            logger.warning(
                "No se pudo pre-segmentar HLS sin reencodear (%s). Usando corte directo desde archivo.",
                stderr.decode(errors="ignore").strip(),
            )
            self._use_hls_segments = False
            return

        self._use_hls_segments = True
        elapsed_ms = (time.perf_counter() - t0) * 1000
        logger.info("Buffer HLS local listo en %.0f ms (%s)", elapsed_ms, self.buffer_dir)

    async def start_live_ingest(
        self,
        source: str,
        input_format: Optional[str] = None,
        reencode_input: bool = False,
    ) -> None:
        """
        Inicia ingesta continua en vivo (RTMP, cámara avfoundation/v4l2, o archivo creciendo)
        hacia un buffer circular de los últimos `buffer_window_s` segundos en segmentos TS de 2 s.
        """
        if self.buffer_dir.exists():
            shutil.rmtree(self.buffer_dir)
        self.buffer_dir.mkdir(parents=True, exist_ok=True)

        list_size = max(10, self.buffer_window_s // max(1, self.segment_duration_s))
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "warning", "-y"]
        if input_format:
            cmd += ["-f", input_format]
        if source.startswith(("rtmp://", "rtsp://", "http://", "https://")):
            cmd += ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "2"]
        cmd += ["-i", source]

        if reencode_input:
            # Necesario solo si la entrada es cámara raw (no H.264)
            cmd += [
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-tune",
                "zerolatency",
                "-g",
                str(self.segment_duration_s * 30),
                "-c:a",
                "aac",
                "-b:a",
                "128k",
            ]
        else:
            cmd += ["-c", "copy"]

        cmd += [
            "-f",
            "hls",
            "-hls_time",
            str(self.segment_duration_s),
            "-hls_list_size",
            str(list_size),
            "-hls_flags",
            "delete_segments+append_list+omit_endlist",
            "-hls_segment_filename",
            str(self.buffer_dir / "seg_%06d.ts"),
            str(self.playlist_path),
        ]

        self._stream_start_monotonic = time.monotonic()
        self._use_hls_segments = True
        self._proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE
        )
        logger.info("Ingesta en vivo iniciada (%s) → buffer circular %ss", source, self.buffer_window_s)

    async def stop(self) -> None:
        if self._proc and self._proc.returncode is None:
            self._proc.terminate()
            try:
                await asyncio.wait_for(self._proc.wait(), timeout=3.0)
            except asyncio.TimeoutError:
                self._proc.kill()

    def _parse_playlist(self) -> list[HlsSegment]:
        if not self.playlist_path.exists():
            return []
        lines = self.playlist_path.read_text(encoding="utf-8", errors="ignore").splitlines()
        media_seq = 0
        for line in lines:
            if line.startswith("#EXT-X-MEDIA-SEQUENCE:"):
                try:
                    media_seq = int(line.split(":", 1)[1].strip())
                except ValueError:
                    media_seq = 0
                break

        segments: list[HlsSegment] = []
        cursor_s = float(media_seq * self.segment_duration_s)
        pending_dur: Optional[float] = None
        for line in lines:
            s = line.strip()
            if s.startswith("#EXTINF:"):
                try:
                    pending_dur = float(s.split(":", 1)[1].split(",", 1)[0])
                except ValueError:
                    pending_dur = float(self.segment_duration_s)
            elif s and not s.startswith("#") and pending_dur is not None:
                seg_path = self.buffer_dir / s
                if seg_path.exists():
                    segments.append(HlsSegment(path=seg_path, start_s=cursor_s, duration_s=pending_dur))
                cursor_s += pending_dur
                pending_dur = None
        return segments

    async def extract_clip(self, start_s: float, end_s: float, dest_path: Path) -> tuple[Path, float]:
        """
        Corta el tramo [start_s, end_s] del buffer sin reencodear la entrada (-c copy).
        Devuelve (ruta_clip_crudo, offset_interno_inicio_s).
        """
        start_s = max(0.0, start_s)
        duration_s = max(1.0, end_s - start_s)
        dest_path.parent.mkdir(parents=True, exist_ok=True)

        if self._use_hls_segments:
            segments = self._parse_playlist()
            selected = [
                seg for seg in segments if seg.end_s >= (start_s - 0.5) and seg.start_s <= (end_s + 0.5)
            ]
            if selected:
                concat_file = dest_path.with_suffix(".concat.txt")
                concat_lines = [f"file '{seg.path.resolve()}'" for seg in selected]
                concat_file.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")

                inner_offset = max(0.0, start_s - selected[0].start_s)
                cmd = [
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(concat_file),
                    "-c",
                    "copy",
                    str(dest_path),
                ]
                proc = await asyncio.create_subprocess_exec(
                    *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
                )
                _, stderr = await proc.communicate()
                concat_file.unlink(missing_ok=True)
                if proc.returncode == 0 and dest_path.exists():
                    return dest_path, inner_offset
                logger.warning("Fallback a corte directo por error en concat HLS: %s", stderr.decode(errors="ignore"))

        # Fallback directo sobre archivo local (sin reencodear)
        if not self.local_source_file or not self.local_source_file.exists():
            raise RuntimeError("No hay segmentos HLS ni archivo de video disponible para cortar.")

        pre_roll = max(0.0, start_s - 1.5)
        inner_offset = start_s - pre_roll
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{pre_roll:.3f}",
            "-i",
            str(self.local_source_file),
            "-t",
            f"{duration_s + inner_offset + 1.0:.3f}",
            "-c",
            "copy",
            str(dest_path),
        ]
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"Error cortando clip base: {stderr.decode(errors='ignore')}")
        return dest_path, inner_offset
