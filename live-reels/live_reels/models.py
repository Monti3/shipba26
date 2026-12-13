from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class WordTimestamp:
    word: str
    start: float
    end: float


@dataclass
class TranscriptSegment:
    id: int
    start: float
    end: float
    text: str
    words: list[WordTimestamp] = field(default_factory=list)


@dataclass
class ClipDecision:
    clip: bool
    inicio: float
    fin: float
    titulo_hook: str
    palabras_clave: list[str] = field(default_factory=list)
    puntaje: float = 0.0
    emoji: str = "🔥"
    razon: str = ""
    source: str = "auto"  # "auto" | "manual"


@dataclass
class LatencyMetrics:
    detect_ms: float = 0.0
    align_ms: float = 0.0
    cut_ms: float = 0.0
    render_ms: float = 0.0
    total_ms: float = 0.0

    def to_dict(self) -> dict[str, float]:
        return {
            "deteccion_ms": round(self.detect_ms, 1),
            "alineacion_ms": round(self.align_ms, 1),
            "corte_ms": round(self.cut_ms, 1),
            "render_ms": round(self.render_ms, 1),
            "total_ms": round(self.total_ms, 1),
        }


@dataclass
class ReelMetadata:
    id: str
    filename: str
    video_path: str
    json_path: str
    created_at: str
    source: str
    inicio: float
    fin: float
    duracion_s: float
    titulo_hook: str
    palabras_clave: list[str]
    puntaje: float
    emoji: str
    encoder: str
    transcript_text: str
    latencia: LatencyMetrics

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["latencia"] = self.latencia.to_dict()
        return d
