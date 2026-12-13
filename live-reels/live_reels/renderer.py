from __future__ import annotations

import asyncio
import logging
import subprocess
import time
from pathlib import Path
from typing import Optional

from .config import PipelineConfig
from .luts import build_lut_filter_chain

logger = logging.getLogger("live_reels.renderer")


def detect_best_encoder(requested: str = "auto") -> str:
    if requested and requested != "auto":
        return requested
    try:
        out = subprocess.check_output(
            ["ffmpeg", "-hide_banner", "-encoders"],
            stderr=subprocess.DEVNULL,
            text=True,
        )
    except Exception:
        return "libx264"

    # Prioridad: NVIDIA NVENC -> Apple VideoToolbox -> libx264 veryfast
    if "h264_nvenc" in out:
        return "h264_nvenc"
    if "h264_videotoolbox" in out:
        return "h264_videotoolbox"
    return "libx264"


def _escape_filter_path(path: Path) -> str:
    s = str(path.resolve())
    return s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def _detect_speaker_x_ratio(video_path: Path) -> float:
    """
    Face tracking opcional con MediaPipe (si está instalado): estima la coordenada X
    normalizada [0.0..1.0] del rostro del orador en un frame representativo.
    Si no está instalado o no detecta rostro, devuelve 0.5 (centrado).
    """
    try:
        import cv2  # type: ignore
        import mediapipe as mp  # type: ignore

        cap = cv2.VideoCapture(str(video_path))
        ok, frame = cap.read()
        cap.release()
        if not ok or frame is None:
            return 0.5
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        with mp.solutions.face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.5) as fd:
            res = fd.process(rgb)
            if res.detections:
                bbox = res.detections[0].location_data.relative_bounding_box
                cx = bbox.xmin + bbox.width / 2.0
                return max(0.2, min(0.8, float(cx)))
    except Exception:
        pass
    return 0.5


class ReelRenderer:
    """
    Renderiza clips verticales 1080x1920 9:16 con subtítulos .ass quemados,
    crop centrado (o face tracking opcional) y zoom suave 1.0→1.1 en picos de energía.
    """

    def __init__(self, config: PipelineConfig) -> None:
        self.config = config
        self.encoder = detect_best_encoder(config.video_encoder)
        logger.info("Renderer listo (encoder=%s, %dx%d)", self.encoder, config.width, config.height)

    def _build_video_filter(
        self,
        ass_path: Path,
        duration_s: float,
        speaker_x_ratio: float = 0.5,
    ) -> str:
        w, h = self.config.width, self.config.height
        ass_escaped = _escape_filter_path(ass_path)

        # 1. Crop vertical 9:16 con encuadre configurable:
        #    - "portrait" (por defecto): recorta ~20% del techo y acerca sutilmente para dejar ojos en tercio superior
        #    - "closeup": plano más cerrado en el orador
        #    - "centered": crop 9:16 centrado clásico
        framing = (self.config.framing_preset or "portrait").strip().lower()
        if framing == "portrait":
            scale_factor = 0.86  # recorta 14% extra de alto/ancho -> elimina techo sobrante
            y_bias = 0.82        # empuja la ventana hacia abajo (cabeza en tercio superior)
        elif framing == "closeup":
            scale_factor = 0.74
            y_bias = 0.78
        else:
            scale_factor = 1.0
            y_bias = 0.50

        base_crop_w = f"trunc(min(iw\\,ih*9/16)*{scale_factor:.2f}/2)*2"
        base_crop_h = f"trunc(min(ih\\,iw*16/9)*{scale_factor:.2f}/2)*2"
        base_crop_x = f"max(0\\,min(iw-ow\\,iw*{speaker_x_ratio:.3f}-ow/2))"
        base_crop_y = f"max(0\\,min(ih-oh\\,(ih-oh)*{y_bias:.2f}))"
        base_crop = f"crop=w='{base_crop_w}':h='{base_crop_h}':x='{base_crop_x}':y='{base_crop_y}'"

        # 2. Limpieza + LUT 3D en resolución nativa (7x más rápido) → Zoom 1.0->1.1 → Subtítulos ASS puros
        lut_filters = build_lut_filter_chain(self.config.lut_preset, self.config.luts_dir)
        if self.config.enable_zoom and duration_s >= 4.0:
            peak1 = min(2.0, duration_s * 0.2)
            peak2 = max(peak1 + 2.5, duration_s * 0.78)
            zoom_expr = (
                f"(1+0.08*exp(-pow((t-{peak1:.2f})/1.5\\,2))+0.10*exp(-pow((t-{peak2:.2f})/1.7\\,2)))"
            )
            vf_parts = [
                base_crop,
                *lut_filters,
                f"scale=w='trunc({w}*{zoom_expr}/2)*2':h='trunc({h}*{zoom_expr}/2)*2':eval=frame:flags=fast_bilinear",
                f"crop={w}:{h}:(iw-{w})/2:(ih-{h})/2",
                f"ass='{ass_escaped}'",
            ]
        else:
            vf_parts = [
                base_crop,
                *lut_filters,
                f"scale={w}:{h}:flags=fast_bilinear",
                f"ass='{ass_escaped}'",
            ]
        return ",".join(vf_parts)

    def _encoder_args(self) -> list[str]:
        if self.encoder == "h264_nvenc":
            return ["-c:v", "h264_nvenc", "-preset", "p3", "-rc", "vbr", "-cq", "23", "-b:v", "0"]
        if self.encoder == "h264_videotoolbox":
            return ["-c:v", "h264_videotoolbox", "-q:v", "65", "-realtime", "1"]
        return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-tune", "fastdecode"]

    async def render(
        self,
        raw_clip_path: Path,
        inner_offset_s: float,
        duration_s: float,
        ass_path: Path,
        output_mp4_path: Path,
        keep_segments: Optional[list[tuple[float, float]]] = None,
    ) -> float:
        t0 = time.perf_counter()
        output_mp4_path.parent.mkdir(parents=True, exist_ok=True)

        speaker_x = 0.5
        if self.config.enable_face_tracking:
            speaker_x = await asyncio.to_thread(_detect_speaker_x_ratio, raw_clip_path)

        vf = self._build_video_filter(ass_path, duration_s, speaker_x_ratio=speaker_x)
        base_seek = max(0.0, inner_offset_s)

        use_jumpcuts = bool(
            keep_segments
            and (len(keep_segments) > 1 or (len(keep_segments) == 1 and keep_segments[0][0] > 0.15))
        )

        if use_jumpcuts and keep_segments:
            # Una sola pasada con filter_complex: trim+atrim → concat → crop+LUT+zoom+ASS
            fc_parts: list[str] = []
            concat_inputs: list[str] = []
            for idx, (seg_s, seg_e) in enumerate(keep_segments):
                fc_parts.append(f"[0:v]trim=start={seg_s:.3f}:end={seg_e:.3f},setpts=PTS-STARTPTS[v{idx}]")
                fc_parts.append(f"[0:a]atrim=start={seg_s:.3f}:end={seg_e:.3f},asetpts=PTS-STARTPTS[a{idx}]")
                concat_inputs.append(f"[v{idx}][a{idx}]")
            n_segs = len(keep_segments)
            fc_parts.append(f"{''.join(concat_inputs)}concat=n={n_segs}:v=1:a=1[vcat][acat]")
            fc_parts.append(f"[vcat]{vf}[vout]")
            filter_complex = ";".join(fc_parts)

            cmd = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-ss",
                f"{base_seek:.3f}",
                "-i",
                str(raw_clip_path),
                "-filter_complex",
                filter_complex,
                "-map",
                "[vout]",
                "-map",
                "[acat]",
                "-r",
                str(self.config.fps),
                "-pix_fmt",
                "yuv420p",
                *self._encoder_args(),
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                str(output_mp4_path),
            ]
        else:
            cmd = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-ss",
                f"{base_seek:.3f}",
                "-i",
                str(raw_clip_path),
                "-t",
                f"{duration_s:.3f}",
                "-vf",
                vf,
                "-r",
                str(self.config.fps),
                "-pix_fmt",
                "yuv420p",
                *self._encoder_args(),
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                str(output_mp4_path),
            ]

        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0:
            err_msg = stderr.decode(errors="ignore").strip()
            # Si falló hardware encoder, reintentar automáticamente con libx264 veryfast
            if self.encoder != "libx264":
                logger.warning("Encoder %s falló (%s). Reintentando con libx264 veryfast.", self.encoder, err_msg)
                self.encoder = "libx264"
                return await self.render(
                    raw_clip_path, inner_offset_s, duration_s, ass_path, output_mp4_path, keep_segments=keep_segments
                )
            raise RuntimeError(f"Error renderizando reel: {err_msg}")

        return (time.perf_counter() - t0) * 1000.0
