from __future__ import annotations

import re
from dataclasses import dataclass

from .models import WordTimestamp

# Muletillas / fillers comunes en español hablado
FILLER_REGEX = re.compile(
    r"^(e+h+|e+m+|m+m+|a+h+|u+m+|u+h+|o+h+|este\.{2,}|eh\.{1,})$",
    re.IGNORECASE,
)


@dataclass
class JumpCutPlan:
    # Segmentos relativos al inicio del clip [0..duration_s] que se conservan
    keep_segments: list[tuple[float, float]]
    # Palabras remapeadas a la nueva línea de tiempo (relativas a clip_start_s)
    remapped_words: list[WordTimestamp]
    new_duration_s: float
    removed_s: float
    cuts_count: int


def _norm(word: str) -> str:
    return re.sub(r"[^\wáéíóúüñÁÉÍÓÚÜÑ]", "", word).lower()


def _is_filler(word: str) -> bool:
    clean = _norm(word)
    if not clean:
        return True
    return bool(FILLER_REGEX.match(clean))


def build_jumpcut_plan(
    words: list[WordTimestamp],
    clip_start_s: float,
    clip_duration_s: float,
    max_silence_s: float = 0.42,
    pad_before_s: float = 0.06,
    pad_after_s: float = 0.08,
) -> JumpCutPlan:
    """
    Analiza las palabras del clip para:
    1. Eliminar muletillas ("eh", "em", "mmm", "ah", "um").
    2. Eliminar tartamudeos / palabras repetidas seguidas ("el el", "para para").
    3. Recortar silencios > `max_silence_s` dejando un respiro natural (~0.12 s).
    4. Remapear todos los timestamps de palabras a la nueva línea de tiempo sin desfase.
    """
    if not words or clip_duration_s <= 2.0:
        return JumpCutPlan(
            keep_segments=[(0.0, clip_duration_s)],
            remapped_words=words,
            new_duration_s=clip_duration_s,
            removed_s=0.0,
            cuts_count=0,
        )

    # 1. Convertir a tiempos relativos [0..clip_duration_s] y filtrar fillers + tartamudeos
    rel: list[WordTimestamp] = []
    for w in words:
        ws = max(0.0, w.start - clip_start_s)
        we = min(clip_duration_s, max(ws + 0.05, w.end - clip_start_s))
        if we <= 0.0 or ws >= clip_duration_s:
            continue
        rel.append(WordTimestamp(word=w.word, start=ws, end=we))

    if len(rel) < 2:
        return JumpCutPlan(
            keep_segments=[(0.0, clip_duration_s)],
            remapped_words=words,
            new_duration_s=clip_duration_s,
            removed_s=0.0,
            cuts_count=0,
        )

    kept_words: list[WordTimestamp] = []
    removed_words_count = 0
    for idx, w in enumerate(rel):
        if _is_filler(w.word):
            removed_words_count += 1
            continue
        # Detectar tartamudeo: misma palabra repetida inmediatamente después (gap < 0.7 s)
        if idx + 1 < len(rel):
            nxt = rel[idx + 1]
            cur_norm = _norm(w.word)
            nxt_norm = _norm(nxt.word)
            if cur_norm and cur_norm == nxt_norm and (nxt.start - w.end) < 0.7:
                removed_words_count += 1
                continue
        kept_words.append(w)

    if not kept_words:
        return JumpCutPlan(
            keep_segments=[(0.0, clip_duration_s)],
            remapped_words=words,
            new_duration_s=clip_duration_s,
            removed_s=0.0,
            cuts_count=0,
        )

    # 2. Construir intervalos de video/audio a conservar agrupando palabras cercanas
    raw_intervals: list[tuple[float, float, list[WordTimestamp]]] = []
    for w in kept_words:
        seg_s = max(0.0, w.start - pad_before_s)
        seg_e = min(clip_duration_s, w.end + pad_after_s)
        if not raw_intervals:
            raw_intervals.append((seg_s, seg_e, [w]))
            continue
        prev_s, prev_e, prev_ws = raw_intervals[-1]
        gap = w.start - prev_ws[-1].end
        # Si no hubo una palabra borrada en el medio y el silencio es corto, mantener continuo
        was_contiguous = (seg_s <= prev_e + (max_silence_s - pad_before_s - pad_after_s))
        # Si hubo palabra borrada entre prev_ws[-1] y w, forzar corte aunque el gap sea chico
        orig_prev_idx = rel.index(prev_ws[-1])
        orig_cur_idx = rel.index(w)
        dropped_between = (orig_cur_idx - orig_prev_idx) > 1

        if was_contiguous and not dropped_between and gap <= max_silence_s:
            raw_intervals[-1] = (prev_s, max(prev_e, seg_e), prev_ws + [w])
        else:
            # Evitar superposición con el segmento previo
            if seg_s < prev_e:
                seg_s = min(w.start, prev_e)
            if seg_e > seg_s + 0.05:
                raw_intervals.append((seg_s, seg_e, [w]))

    # Limitar cantidad máxima de segmentos para mantener ffmpeg ultrarrápido (<= 16 cortes)
    if len(raw_intervals) > 16:
        # Fusionar los gaps más pequeños hasta quedar en <= 16
        while len(raw_intervals) > 16:
            best_i = min(
                range(len(raw_intervals) - 1),
                key=lambda i: raw_intervals[i + 1][0] - raw_intervals[i][1],
            )
            a_s, _, a_ws = raw_intervals[best_i]
            _, b_e, b_ws = raw_intervals[best_i + 1]
            raw_intervals[best_i : best_i + 2] = [(a_s, b_e, a_ws + b_ws)]

    # 3. Remapear timestamps de palabras a la nueva línea de tiempo compacta
    keep_segments: list[tuple[float, float]] = []
    remapped_words: list[WordTimestamp] = []
    cursor = 0.0

    for seg_s, seg_e, seg_words in raw_intervals:
        seg_dur = max(0.08, seg_e - seg_s)
        keep_segments.append((round(seg_s, 3), round(seg_e, 3)))
        for w in seg_words:
            new_ws = cursor + max(0.0, w.start - seg_s)
            new_we = cursor + min(seg_dur, max(0.05, w.end - seg_s))
            remapped_words.append(
                WordTimestamp(
                    word=w.word,
                    start=round(clip_start_s + new_ws, 3),
                    end=round(clip_start_s + max(new_ws + 0.05, new_we), 3),
                )
            )
        cursor += seg_dur

    new_dur = round(cursor, 3)
    removed_s = max(0.0, round(clip_duration_s - new_dur, 2))

    # Si casi no se recortó nada (< 0.35 s y 0 palabras borradas), devolver el clip intacto sin jump-cuts
    if removed_s < 0.35 and removed_words_count == 0 and len(keep_segments) <= 1:
        return JumpCutPlan(
            keep_segments=[(0.0, clip_duration_s)],
            remapped_words=words,
            new_duration_s=clip_duration_s,
            removed_s=0.0,
            cuts_count=0,
        )

    return JumpCutPlan(
        keep_segments=keep_segments,
        remapped_words=remapped_words,
        new_duration_s=max(1.0, new_dur),
        removed_s=removed_s,
        cuts_count=max(0, len(keep_segments) - 1) + removed_words_count,
    )
