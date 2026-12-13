"use client";

import { useCallback, useRef, useState } from "react";
import { HandCamera } from "@/gestures/HandCamera";
import type { GestureEvent } from "@/gestures/types";

const W = 640;
const H = 480;
const INITIAL = { x: W / 2, y: H / 2, w: 160, h: 100 };
type Rect = typeof INITIAL;

const box = (r: Rect, color: string): React.CSSProperties => ({
  position: "absolute",
  left: r.x - r.w / 2,
  top: r.y - r.h / 2,
  width: r.w,
  height: r.h,
  background: color,
});

export default function GesturesPage() {
  const [smooth, setSmooth] = useState(true);
  const [rect, setRect] = useState(INITIAL);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [grabbed, setGrabbed] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  // Events can arrive several times per render, so the logic works on this ref.
  const live = useRef({
    rect: INITIAL,
    grab: null as { dx: number; dy: number } | null,
    zoomFrom: INITIAL,
  });

  const onGesture = useCallback((event: GestureEvent) => {
    const s = live.current;
    const addLog = (line: string) =>
      setLog((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 12));
    const move = (next: Rect) => {
      s.rect = next;
      setRect(next);
    };
    const grab = (value: typeof s.grab) => {
      s.grab = value;
      setGrabbed(value !== null);
    };

    switch (event.type) {
      case "point": {
        const x = event.x * W;
        const y = event.y * H;
        setCursor({ x, y });
        if (s.grab) move({ ...s.rect, x: x + s.grab.dx, y: y + s.grab.dy });
        break;
      }
      case "select": {
        const dx = s.rect.x - event.x * W;
        const dy = s.rect.y - event.y * H;
        const inside = Math.abs(dx) <= s.rect.w / 2 && Math.abs(dy) <= s.rect.h / 2;
        addLog(`select ${s.grab ? "(suelta)" : inside ? "(agarra)" : "(afuera)"}`);
        grab(!s.grab && inside ? { dx, dy } : null);
        setComparing(false);
        break;
      }
      case "zoom": {
        if (event.phase === "start") {
          s.zoomFrom = s.rect;
          // Otherwise the hand left up after the zoom would drag the rectangle.
          grab(null);
        }
        const k = Math.min(W / s.zoomFrom.w, Math.max(20 / s.zoomFrom.w, event.scale));
        move({ ...s.rect, w: s.zoomFrom.w * k, h: s.zoomFrom.h * k });
        if (event.phase !== "change") addLog(`zoom ${event.phase} x${event.scale.toFixed(2)}`);
        break;
      }
      case "viewAll":
        addLog("viewAll");
        grab(null);
        move(INITIAL);
        setComparing(false);
        break;
      case "compare":
        addLog("compare");
        grab(null);
        setComparing(true);
        break;
    }
  }, []);

  return (
    <main style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: 16 }}>
      <div>
        <HandCamera onGesture={onGesture} smooth={smooth} />
        <label>
          <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} />{" "}
          Suavizar
        </label>
        <pre>{log.join("\n")}</pre>
      </div>
      <div
        style={{
          position: "relative",
          width: W,
          height: H,
          border: "1px solid gray",
          overflow: "hidden",
        }}
      >
        {comparing ? (
          <>
            <div style={box({ ...INITIAL, x: W / 4 }, "gray")}>original</div>
            <div style={box({ ...rect, x: (W * 3) / 4, y: H / 2 }, "steelblue")}>actual</div>
          </>
        ) : (
          <div id="rect" style={box(rect, grabbed ? "orange" : "steelblue")} />
        )}
        {cursor && (
          <div style={{ ...box({ ...cursor, w: 16, h: 16 }, "red"), borderRadius: "50%" }} />
        )}
      </div>
    </main>
  );
}
