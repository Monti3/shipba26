#!/usr/bin/env python3
from __future__ import annotations

import argparse
import asyncio
import logging
import os
import sys
from pathlib import Path

import uvicorn

# Cargar .env local si existe (sin sobreescribir variables ya definidas en el entorno)
_env_file = Path(__file__).resolve().parent / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        _s = _line.strip()
        if not _s or _s.startswith("#") or "=" not in _s:
            continue
        _k, _v = _s.split("=", 1)
        os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

from live_reels.config import PipelineConfig
from live_reels.live_ingest import WebSocketVideoBuffer
from live_reels.pipeline import LiveReelsPipeline
from live_reels.transcript import (
    replay_transcript_file,
    stream_transcript_websocket,
    tail_transcript_file,
)
from live_reels.video_buffer import VideoBuffer
from live_reels.web import create_web_app

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("live_reels.main")


async def _keyboard_manual_trigger(pipeline: LiveReelsPipeline, stop_event: asyncio.Event) -> None:
    """Permite escribir 'c' + Enter en consola para disparar un clip manual de los últimos 20 s."""
    if not sys.stdin or not sys.stdin.isatty():
        return
    logger.info("Atajo manual activo: escribí 'c' + Enter en cualquier momento para clipear los últimos 20 s.")
    loop = asyncio.get_running_loop()
    while not stop_event.is_set():
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        if line.strip().lower() in ("c", "clip", ""):
            pipeline.trigger_manual_clip()


async def run_pipeline(args: argparse.Namespace) -> None:
    cfg = PipelineConfig(
        output_dir=Path(args.output_dir),
        buffer_dir=Path(args.buffer_dir),
        transcript_offset_s=args.offset,
        llm_provider=args.llm_provider,
        llm_model=args.llm_model,
        video_encoder=args.encoder,
        enable_zoom=not args.no_zoom,
        enable_face_tracking=args.face_tracking,
        use_whisperx_fallback=args.whisperx,
        web_host=args.host,
        web_port=args.port,
        playback_speed=args.speed,
    )

    live_ws_buffer = None
    if args.mode == "studio":
        live_ws_buffer = WebSocketVideoBuffer(
            buffer_dir=cfg.buffer_dir,
            segment_duration_s=cfg.segment_duration_s,
            buffer_window_s=cfg.buffer_window_s,
        )
        pipeline = LiveReelsPipeline(cfg, live_ws_buffer)
        asyncio.create_task(pipeline.stt.preload())
        app = create_web_app(cfg.output_dir, pipeline=pipeline, live_buffer=live_ws_buffer)
        uv_cfg = uvicorn.Config(app, host=cfg.web_host, port=cfg.web_port, log_level="info")
        server = uvicorn.Server(uv_cfg)
        logger.info("Estudio en Vivo (Cámara + Micrófono + Tecla R) listo en http://127.0.0.1:%d", cfg.web_port)
        try:
            await server.serve()
        finally:
            await pipeline.close()
        return

    if args.mode == "test":
        video_path = Path(args.video)
        transcript_path = Path(args.transcript)
        vbuf = VideoBuffer(
            buffer_dir=cfg.buffer_dir,
            segment_duration_s=cfg.segment_duration_s,
            buffer_window_s=cfg.buffer_window_s,
            local_source_file=video_path,
        )
        await vbuf.prepare_local_hls_buffer()
        stream = replay_transcript_file(transcript_path, playback_speed=cfg.playback_speed)
    else:
        vbuf = VideoBuffer(
            buffer_dir=cfg.buffer_dir,
            segment_duration_s=cfg.segment_duration_s,
            buffer_window_s=cfg.buffer_window_s,
            local_source_file=Path(args.video) if args.video else None,
        )
        if args.video_source:
            await vbuf.start_live_ingest(
                source=args.video_source,
                input_format=args.input_format,
                reencode_input=args.reencode_input,
            )
        if args.transcript_ws:
            stream = stream_transcript_websocket(args.transcript_ws)
        elif args.transcript:
            stream = tail_transcript_file(Path(args.transcript))
        else:
            raise SystemExit("En modo live debés pasar --transcript-ws ws://... o --transcript archivo.jsonl")

    pipeline = LiveReelsPipeline(cfg, vbuf)
    stop_event = asyncio.Event()

    web_task = None
    if not args.no_web:
        app = create_web_app(cfg.output_dir, pipeline=pipeline)
        uv_cfg = uvicorn.Config(app, host=cfg.web_host, port=cfg.web_port, log_level="warning")
        server = uvicorn.Server(uv_cfg)
        web_task = asyncio.create_task(server.serve())
        logger.info("Galería web disponible en http://localhost:%d", cfg.web_port)

    kb_task = asyncio.create_task(_keyboard_manual_trigger(pipeline, stop_event))

    try:
        await pipeline.process_transcript_stream(stream)
        await pipeline.wait_pending_renders()
        logger.info(
            "Pipeline finalizado: %d reels generados en %s",
            len(pipeline.reels),
            cfg.output_dir.resolve(),
        )
        if args.keep_web_open and web_task:
            logger.info("Galería web abierta en http://localhost:%d (Ctrl+C para salir)", cfg.web_port)
            await web_task
    finally:
        stop_event.set()
        kb_task.cancel()
        if web_task and not web_task.done():
            web_task.cancel()
        await pipeline.close()


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Generador de reels 9:16 en vivo (< 5 s latencia)")
    p.add_argument("--mode", choices=["studio", "test", "live"], default="studio", help="studio (cámara/mic web), test (archivos) o live (RTMP/WS)")
    p.add_argument("--video", default="./sample_data/charla_10min.mp4", help="Video local (modo test o fallback)")
    p.add_argument("--transcript", default="./sample_data/charla_10min.json", help="Transcript JSON/JSONL/SRT")
    p.add_argument("--video-source", default="", help="Entrada en vivo: rtmp://..., cámara avfoundation/v4l2 o archivo")
    p.add_argument("--input-format", default=None, help="Formato ffmpeg de entrada (ej: avfoundation, v4l2)")
    p.add_argument("--reencode-input", action="store_true", help="Reencodear entrada raw de cámara al buffer HLS")
    p.add_argument("--transcript-ws", default="", help="WebSocket en vivo de transcript (ws://...)")
    p.add_argument("--output-dir", default="./reels", help="Carpeta de salida de reels MP4 + JSON")
    p.add_argument("--buffer-dir", default="./.buffer_hls", help="Carpeta del buffer circular HLS/TS")
    p.add_argument("--offset", type=float, default=0.0, help="Offset fijo transcript↔video en segundos")
    p.add_argument("--llm-provider", default="auto", choices=["auto", "gemini", "groq", "openai", "heuristic"])
    p.add_argument("--llm-model", default="", help="Modelo LLM opcional")
    p.add_argument("--encoder", default="auto", help="Encoder: auto, h264_nvenc, h264_videotoolbox, libx264")
    p.add_argument("--no-zoom", action="store_true", help="Desactivar zoom suave 1.0→1.1")
    p.add_argument("--face-tracking", action="store_true", help="Activar face tracking opcional con MediaPipe")
    p.add_argument("--whisperx", action="store_true", help="Activar forced alignment con whisperX si faltan timestamps")
    p.add_argument("--speed", type=float, default=1.0, help="Velocidad de simulación en modo test (ej: 30 = 30x)")
    p.add_argument("--host", default="0.0.0.0")
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--no-web", action="store_true", help="No levantar servidor web FastAPI")
    p.add_argument("--keep-web-open", action="store_true", help="Mantener galería abierta al terminar modo test")
    return p.parse_args()


if __name__ == "__main__":
    try:
        asyncio.run(run_pipeline(parse_args()))
    except KeyboardInterrupt:
        pass
