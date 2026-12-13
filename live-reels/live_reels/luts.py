from __future__ import annotations

import math
from pathlib import Path
from typing import Callable

DEFAULT_LUTS_DIR = Path(__file__).resolve().parent.parent / "luts"


def _clamp(v: float) -> float:
    return max(0.0, min(1.0, v))


def _s_curve(x: float, strength: float = 0.25) -> float:
    # Curva S suave para contraste fílmico sin empastar negros ni quemar blancos
    s = 0.5 - 0.5 * math.cos(math.pi * x)
    return _clamp(x * (1.0 - strength) + s * strength)


def _write_cube_lut(path: Path, title: str, transform: Callable[[float, float, float], tuple[float, float, float]], size: int = 17) -> None:
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        f'TITLE "{title}"',
        f"LUT_3D_SIZE {size}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    # Formato estándar .cube: R cambia más rápido, luego G, luego B
    for bi in range(size):
        b = bi / (size - 1)
        for gi in range(size):
            g = gi / (size - 1)
            for ri in range(size):
                r = ri / (size - 1)
                nr, ng, nb = transform(r, g, b)
                lines.append(f"{_clamp(nr):.5f} {_clamp(ng):.5f} {_clamp(nb):.5f}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _cine_teal_transform(r: float, g: float, b: float) -> tuple[float, float, float]:
    # Sombras frías sutiles (teal) + piel/luces cálidas + contraste cinematográfico limpio
    luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    rc = _s_curve(r, 0.28)
    gc = _s_curve(g, 0.24)
    bc = _s_curve(b, 0.26)
    shadow_w = max(0.0, 1.0 - luma * 1.8)
    hi_w = max(0.0, (luma - 0.35) * 1.3)
    nr = rc - 0.03 * shadow_w + 0.04 * hi_w
    ng = gc + 0.015 * shadow_w + 0.015 * hi_w
    nb = bc + 0.045 * shadow_w - 0.025 * hi_w
    # Ligero boost de saturación controlada
    nl = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb
    sat = 1.12
    return (
        nl + (nr - nl) * sat,
        nl + (ng - nl) * sat,
        nl + (nb - nl) * sat,
    )


def _punchy_viral_transform(r: float, g: float, b: float) -> tuple[float, float, float]:
    # Look limpio estilo Reels/Creator: sombras levantadas, colores vivos y blanco puro
    rc = _s_curve(r, 0.32)
    gc = _s_curve(g, 0.30)
    bc = _s_curve(b, 0.30)
    # Levantar negros muy oscuros suavemente (+0.02) para evitar imagen apagada
    nr = rc * 0.98 + 0.02
    ng = gc * 0.98 + 0.02
    nb = bc * 0.98 + 0.025
    nl = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb
    sat = 1.18
    return (
        nl + (nr - nl) * sat,
        nl + (ng - nl) * sat,
        nl + (nb - nl) * sat,
    )


def ensure_builtin_luts(luts_dir: Path = DEFAULT_LUTS_DIR) -> None:
    luts_dir.mkdir(parents=True, exist_ok=True)
    _write_cube_lut(luts_dir / "cine_teal.cube", "LiveReels Cine Teal", _cine_teal_transform)
    _write_cube_lut(luts_dir / "punchy.cube", "LiveReels Viral Punchy", _punchy_viral_transform)


def list_available_luts(luts_dir: Path = DEFAULT_LUTS_DIR) -> list[dict[str, str]]:
    ensure_builtin_luts(luts_dir)
    items = [
        {"id": "clean", "label": "✨ Limpio Broadcast (Denoise + Nitidez)"},
        {"id": "cine_teal", "label": "🎬 Cine Teal & Orange (LUT .cube)"},
        {"id": "punchy", "label": "⚡ Viral Punchy (LUT .cube)"},
        {"id": "natural", "label": "📷 Original (Sin LUT)"},
    ]
    builtin_files = {"cine_teal.cube", "punchy.cube"}
    for p in sorted(luts_dir.glob("*.cube")):
        if p.name in builtin_files:
            continue
        items.append({"id": f"custom:{p.name}", "label": f"🎨 LUT propio: {p.stem}"})
    return items


def _escape_filter_path(path: Path) -> str:
    s = str(path.resolve())
    return s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def build_lut_filter_chain(lut_id: str, luts_dir: Path = DEFAULT_LUTS_DIR) -> list[str]:
    """
    Devuelve la lista de filtros FFmpeg de limpieza + LUT 3D para aplicar
    ANTES del quemado de subtítulos ASS (así el texto mantiene colores puros y nítidos).
    """
    ensure_builtin_luts(luts_dir)
    preset = (lut_id or "clean").strip()

    if preset == "natural":
        return []

    # Limpieza ligera de ruido de cámara web + nitidez sutil
    cleanup = ["hqdn3d=1.2:1.2:3.0:3.0", "unsharp=3:3:0.45:3:3:0.0"]

    if preset == "clean":
        return [
            "hqdn3d=1.2:1.2:3.0:3.0",
            "eq=contrast=1.06:brightness=0.02:saturation=1.10:gamma=1.02",
            "unsharp=3:3:0.50:3:3:0.0",
        ]

    if preset == "cine_teal":
        cube = luts_dir / "cine_teal.cube"
        return [
            "hqdn3d=1.0:1.0:2.5:2.5",
            f"lut3d='{_escape_filter_path(cube)}'",
            "unsharp=3:3:0.40:3:3:0.0",
        ]

    if preset == "punchy":
        cube = luts_dir / "punchy.cube"
        return [
            "hqdn3d=1.0:1.0:2.5:2.5",
            f"lut3d='{_escape_filter_path(cube)}'",
            "unsharp=3:3:0.50:3:3:0.0",
        ]

    if preset.startswith("custom:"):
        fname = Path(preset.split(":", 1)[1]).name
        cube = luts_dir / fname
        if cube.exists():
            return [
                *cleanup[:1],
                f"lut3d='{_escape_filter_path(cube)}'",
                *cleanup[1:],
            ]

    return []
