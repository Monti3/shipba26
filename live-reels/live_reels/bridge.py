from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from fastapi import WebSocket

from .models import TranscriptSegment

logger = logging.getLogger("live_reels.bridge")


def segment_to_lg26(seg: TranscriptSegment, session_id: str = "live-reels") -> dict[str, Any]:
    """
    Convierte un TranscriptSegment interno al contrato exacto LG-26 (`SegmentoSchema`)
    definido en `shipba26/src/lib/segmento.ts` para el motor de diapositivas de Monti.
    """
    text = seg.text.strip()
    if text and text[-1] not in ".?!…":
        text = f"{text}."
    words = [
        {
            "w": w.word,
            "startMs": int(round(w.start * 1000)),
            "endMs": int(round(w.end * 1000)),
        }
        for w in seg.words
    ]
    return {
        "id": f"lr-{seg.id}",
        "sessionId": session_id,
        "startMs": int(round(seg.start * 1000)),
        "endMs": int(round(seg.end * 1000)),
        "text": text,
        "words": words,
        "final": True,
    }


class TranscriptBroadcaster:
    """
    Hub pub/sub en tiempo real para compartir la transcripción en vivo con el motor
    de diapositivas (Next.js / Monti) por WebSocket (/ws/transcript), SSE (/api/transcript/stream)
    y REST (/api/transcript).
    """

    def __init__(self, session_id: str = "live-reels", max_history: int = 300) -> None:
        self.session_id = session_id
        self.max_history = max_history
        self._history: list[dict[str, Any]] = []
        self._ws_clients: set[WebSocket] = set()
        self._sse_queues: set[asyncio.Queue[dict[str, Any]]] = set()

    def reset(self, session_id: str | None = None) -> None:
        if session_id:
            self.session_id = session_id
        self._history.clear()

    def get_snapshot(self, since_ms: int = 0) -> dict[str, Any]:
        segs = [s for s in self._history if s["endMs"] > since_ms]
        return {
            "fuente": f"live-reels:{self.session_id}",
            "sessionId": self.session_id,
            "segmentos": segs,
        }

    async def publish_segment(self, seg: TranscriptSegment) -> dict[str, Any]:
        payload = segment_to_lg26(seg, session_id=self.session_id)
        self._history.append(payload)
        if len(self._history) > self.max_history:
            self._history = self._history[-self.max_history :]

        # Fan-out a clientes WebSocket
        dead_ws: list[WebSocket] = []
        msg_str = json.dumps(payload, ensure_ascii=False)
        for ws in list(self._ws_clients):
            try:
                await ws.send_text(msg_str)
            except Exception:
                dead_ws.append(ws)
        for ws in dead_ws:
            self._ws_clients.discard(ws)

        # Fan-out a clientes SSE
        for q in list(self._sse_queues):
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                pass
        return payload

    def add_ws(self, ws: WebSocket) -> None:
        self._ws_clients.add(ws)

    def remove_ws(self, ws: WebSocket) -> None:
        self._ws_clients.discard(ws)

    def subscribe_sse(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=128)
        self._sse_queues.add(q)
        return q

    def unsubscribe_sse(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._sse_queues.discard(q)
