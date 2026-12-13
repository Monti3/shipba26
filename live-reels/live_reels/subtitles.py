from __future__ import annotations

import re
import textwrap
from pathlib import Path

from .models import WordTimestamp


def _fmt_ass_time(seconds: float) -> str:
    s = max(0.0, float(seconds))
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    sec = s % 60
    return f"{h}:{m:02d}:{sec:05.2f}"


def _escape_ass(text: str) -> str:
    return (
        text.replace("\\", r"\\")
        .replace("{", r"\{")
        .replace("}", r"\}")
        .replace("\n", r"\N")
    )


def _clean_display_word(word: str) -> str:
    w = re.sub(r"\s+", " ", word).strip()
    w = w.strip(".,;:")
    return w


def _normalize_word(word: str) -> str:
    return re.sub(r"[^\wáéíóúüñÁÉÍÓÚÜÑ%]", "", word).lower()


def _group_words_into_chunks(
    words: list[WordTimestamp],
    min_words: int = 2,
    max_words: int = 3,
    max_chars: int = 18,
) -> list[list[WordTimestamp]]:
    """
    Agrupa en pantallas limpias de 2–3 palabras (máx 18 caracteres) para que
    nunca desborde en 2 líneas desprolijas y sea ultra-legible en vertical 9:16.
    """
    if not words:
        return []
    chunks: list[list[WordTimestamp]] = []
    current: list[WordTimestamp] = []

    for idx, w in enumerate(words):
        current.append(w)
        char_len = sum(len(_clean_display_word(x.word)) for x in current) + max(0, len(current) - 1)
        ends_sentence = bool(re.search(r"[.!?]$", w.word))
        ends_clause = bool(re.search(r"[,;:]$", w.word))
        next_gap = (words[idx + 1].start - w.end) if idx + 1 < len(words) else 0.0

        should_break = (
            len(current) >= max_words
            or char_len >= max_chars
            or ends_sentence
            or (ends_clause and len(current) >= min_words)
            or (next_gap >= 0.35 and len(current) >= min_words)
        )
        if should_break:
            chunks.append(current)
            current = []

    if current:
        if len(current) == 1 and chunks and len(chunks[-1]) < max_words + 1:
            chunks[-1].extend(current)
        else:
            chunks.append(current)
    return chunks


def generate_karaoke_ass(
    words: list[WordTimestamp],
    clip_start_s: float,
    clip_duration_s: float,
    titulo_hook: str,
    palabras_clave: list[str],
    emoji: str,
    dest_path: Path,
    font_name: str = "Helvetica Neue",
) -> Path:
    """
    Genera archivo .ass 1080x1920 ultra-limpio y sin solapamientos:
    - Ubicado en el tercio inferior (MarginV=220) para no tapar la cara del orador.
    - 2–3 palabras por pantalla; garantiza estrictamente que 2 bloques NUNCA se solapen.
    - Palabra actual en amarillo oro (&H0000E5FF&) con pop sutil; palabras clave en verde menta.
    - Título hook arriba en caja oscura translúcida los primeros 2.2 s (sin emojis rotos □).
    """
    kw_set = {_normalize_word(k) for k in palabras_clave if k.strip()}

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Karaoke,{font_name},74,&H00FFFFFF&,&H0000E5FF&,&H00000000&,&H90000000&,-1,0,0,0,100,100,0.5,0,1,6,2,2,80,80,220,1
Style: Hook,{font_name},50,&H00FFFFFF&,&H0000E5FF&,&HAA000000&,&HAA000000&,-1,0,0,0,100,100,0.5,0,3,14,0,8,90,90,150,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: list[str] = []

    # 1. Título hook arriba los primeros 2.2 s con ajuste limpio a 2 líneas
    if titulo_hook.strip():
        hook_end = min(2.3, max(1.4, clip_duration_s * 0.25))
        wrapped = "\n".join(textwrap.wrap(titulo_hook.strip().upper(), width=24)[:2])
        hook_txt = _escape_ass(wrapped)
        events.append(
            f"Dialogue: 2,{_fmt_ass_time(0.05)},{_fmt_ass_time(hook_end)},Hook,,0,0,0,,"
            f"{{\\fad(120,180)}}{hook_txt}"
        )

    # 2. Subtítulos palabra por palabra estrictamente no solapados
    rel_words = [
        WordTimestamp(
            word=w.word,
            start=max(0.0, w.start - clip_start_s),
            end=min(clip_duration_s, max(0.05, w.end - clip_start_s)),
        )
        for w in words
        if _clean_display_word(w.word)
        and (w.end - clip_start_s) > 0.0
        and (w.start - clip_start_s) < clip_duration_s
    ]

    # Garantizar orden monótono estricto para evitar superposiciones
    rel_words.sort(key=lambda w: (w.start, w.end))
    for i in range(len(rel_words) - 1):
        if rel_words[i].end > rel_words[i + 1].start:
            rel_words[i].end = max(rel_words[i].start + 0.04, rel_words[i + 1].start - 0.005)

    chunks = _group_words_into_chunks(rel_words)
    for c_idx, chunk in enumerate(chunks):
        next_chunk_start = chunks[c_idx + 1][0].start if c_idx + 1 < len(chunks) else clip_duration_s
        for active_idx, active_w in enumerate(chunk):
            ev_start = active_w.start
            if active_idx + 1 < len(chunk):
                ev_end = min(next_chunk_start - 0.01, max(active_w.end, chunk[active_idx + 1].start))
            else:
                # Nunca superar el inicio del siguiente bloque (evita que se apilen 2 líneas)
                ev_end = min(clip_duration_s, next_chunk_start - 0.015, active_w.end + 0.06)
            if ev_end <= ev_start:
                ev_end = min(next_chunk_start - 0.005, ev_start + 0.05)
            if ev_end <= ev_start:
                continue

            rendered_tokens: list[str] = []
            for j, tok in enumerate(chunk):
                display = _clean_display_word(tok.word).upper()
                if not display:
                    continue
                clean_tok = _escape_ass(display)
                is_kw = _normalize_word(tok.word) in kw_set
                if j == active_idx:
                    if is_kw:
                        rendered_tokens.append(f"{{\\c&H0066FF88&\\fscx112\\fscy112}}{clean_tok}{{\\r}}")
                    else:
                        rendered_tokens.append(f"{{\\c&H0000E5FF&\\fscx107\\fscy107}}{clean_tok}{{\\r}}")
                else:
                    if is_kw:
                        rendered_tokens.append(f"{{\\c&H00FFE880&\\fscx103\\fscy103}}{clean_tok}{{\\r}}")
                    else:
                        rendered_tokens.append(clean_tok)

            line_text = " ".join(rendered_tokens)
            events.append(
                f"Dialogue: 1,{_fmt_ass_time(ev_start)},{_fmt_ass_time(ev_end)},Karaoke,,0,0,0,,{line_text}"
            )

    dest_path.parent.mkdir(parents=True, exist_ok=True)
    dest_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return dest_path
