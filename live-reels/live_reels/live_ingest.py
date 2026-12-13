from __future__ import annotations

import asyncio
import logging
import shutil
import time
from pathlib import Path
from typing import Optional

from .video_buffer import VideoBuffer

logger = logging.getLogger("live_reels.live_ingest")


class WebSocketVideoBuffer(VideoBuffer):
    """
    Recibe stream de cámara + micrófono desde el navegador (MediaRecorder WebM/MP4 por WebSocket)
    y lo escribe en tiempo real a un buffer circular HLS/TS de segmentos de 2 s sin reencodear al cortar.
    """

    def __init__(
        self,
        buffer_dir: Path,
        segment_duration_s: int = 2,
        buffer_window_s: int = 120,
    ) -> None:
        super().__init__(
            buffer_dir=buffer_dir,
            segment_duration_s=segment_duration_s,
            buffer_window_s=buffer_window_s,
            local_source_file=None,
        )
        self._running = False
        self._bytes_received = 0
        self._started_at: Optional[float] = None

    @property
    def is_running(self) -> bool:
        return self._running and self._proc is not None and self._proc.returncode is None

    @property
    def elapsed_s(self) -> float:
        if not self._started_at:
            return 0.0
        return max(0.0, time.monotonic() - self._started_at)

    def get_buffered_range(self) -> tuple[float, float]:
        """Devuelve (inicio_disponible_s, fin_disponible_s) según los segmentos HLS ya escritos."""
        segs = self._parse_playlist()
        if not segs:
            return 0.0, 0.0
        return segs[0].start_s, segs[-1].end_s

    async def start_pipe_ingest(self) -> None:
        await self.stop()
        if self.buffer_dir.exists():
            shutil.rmtree(self.buffer_dir)
        self.buffer_dir.mkdir(parents=True, exist_ok=True)

        list_size = max(15, self.buffer_window_s // max(1, self.segment_duration_s))
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "warning",
            "-y",
            "-fflags",
            "+genpts+nobuffer",
            "-i",
            "pipe:0",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "zerolatency",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-g",
            str(self.segment_duration_s * 30),
            "-keyint_min",
            str(self.segment_duration_s * 30),
            "-sc_threshold",
            "0",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "44100",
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

        self._proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
        self._use_hls_segments = True
        self._running = True
        self._bytes_received = 0
        self._started_at = time.monotonic()
        logger.info("Ingesta WebSocket → HLS iniciada en %s", self.buffer_dir)

    async def feed_chunk(self, data: bytes) -> None:
        if not self.is_running or not self._proc or not self._proc.stdin:
            return
        try:
            self._proc.stdin.write(data)
            await self._proc.stdin.drain()
            self._bytes_received += len(data)
        except (BrokenPipeError, ConnectionResetError):
            self._running = False

    async def stop(self) -> None:
        self._running = False
        if self._proc and self._proc.stdin:
            try:
                self._proc.stdin.close()
            except Exception:
                pass
        await super().stop()
