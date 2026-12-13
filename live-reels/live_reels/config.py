from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class PipelineConfig:
    # Rutas de salida y trabajo
    output_dir: Path = field(default_factory=lambda: Path("./reels"))
    buffer_dir: Path = field(default_factory=lambda: Path("./.buffer_hls"))

    # Buffer circular de video (180 s en segmentos TS de 2 s para soportar tópicos largos 30-90 s)
    segment_duration_s: int = 2
    buffer_window_s: int = 180

    # Ventana deslizante de transcript (180 s) y sincronización
    transcript_window_s: float = 180.0
    transcript_offset_s: float = 0.0  # positivo si el transcript llega adelantado vs video

    # Reglas de clipping
    min_clip_s: float = 10.0
    max_clip_s: float = 30.0
    manual_clip_s: float = 20.0
    min_score: float = 6.0
    min_gap_between_clips_s: float = 6.0
    pad_start_s: float = 0.20
    pad_end_s: float = 0.25

    # Detector LLM (auto-detecta GEMINI_API_KEY, GROQ_API_KEY, OPENAI_API_KEY o usa heurístico)
    llm_provider: str = field(default_factory=lambda: os.getenv("REELS_LLM_PROVIDER", "auto"))
    llm_model: str = field(default_factory=lambda: os.getenv("REELS_LLM_MODEL", ""))
    llm_timeout_s: float = 1.8

    # Render 9:16
    width: int = 1080
    height: int = 1920
    fps: int = 30
    video_encoder: str = field(default_factory=lambda: os.getenv("REELS_VIDEO_ENCODER", "auto"))
    lut_preset: str = field(default_factory=lambda: os.getenv("REELS_LUT", "clean"))
    framing_preset: str = field(default_factory=lambda: os.getenv("REELS_FRAMING", "portrait"))
    luts_dir: Path = field(default_factory=lambda: Path(__file__).resolve().parent.parent / "luts")
    enable_zoom: bool = True
    remove_silences: bool = True
    enable_face_tracking: bool = False
    use_whisperx_fallback: bool = False
    font_name: str = field(default_factory=lambda: os.getenv("REELS_FONT", "Helvetica Neue"))

    # STT (Subtítulos)
    stt_provider: str = field(default_factory=lambda: os.getenv("REELS_STT_PROVIDER", "local"))
    stt_api_key: str = field(
        default_factory=lambda: os.getenv("ELEVENLABS_API_KEY") or os.getenv("GROQ_API_KEY") or ""
    )
    stt_vocab_prompt: str = field(default_factory=lambda: os.getenv("REELS_VOCAB_PROMPT", ""))

    # Galería Web FastAPI
    web_host: str = "0.0.0.0"
    web_port: int = 8080

    # Modo prueba
    playback_speed: float = 1.0  # >1 acelera la simulación de tiempo real (ej. 10x para probar 10 min en 1 min)
