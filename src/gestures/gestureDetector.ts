import { defaultGestureConfig, type GestureConfig } from "./config.ts";
import type { GestureEvent, HandDebug, Point, Side, TrackedHand } from "./types.ts";

type Mode = "idle" | "pinch" | "zoom";

type HandState = {
  id: number;
  side: Side;
  seen: number;
  mode: Mode;
  fingers: boolean[];
  pinching: boolean;
  pinch: number;
  palm: number;
  wrist: Point;
  /** Last time the hand was moving too fast to trust the fingers. */
  fastAt: number;
  /** Since when each reading (pinch, then the fingers) disagrees with the current pose. */
  pending: (number | null)[];
  knuckle: Point;
  /** Recent positions, used for the select position. */
  /** Slow average of `palm`, and the area of the image that maps to the whole screen. */
  reachPalm: number;
  area: { x: number; y: number; size: number };
  cursor: { t: number; x: number; y: number; shown: boolean }[];
};

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const HISTORY_MS = 1000;

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: Point) => Math.hypot(a.x, a.y, a.z);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function straightness(p: Point[], mcp: number): number {
  const a = sub(p[mcp + 1], p[mcp]);
  const b = sub(p[mcp + 3], p[mcp + 1]);
  return (a.x * b.x + a.y * b.y + a.z * b.z) / (len(a) * len(b) || 1);
}

export class GestureDetector {
  private emit: (event: GestureEvent) => void;
  private cfg: GestureConfig;
  private states = new Map<number, HandState>();
  private pointerId: number | null = null;
  private lastCursor = { x: 0.5, y: 0.5 };
  private palmSince: number | null = null;
  private noPalmSince: number | null = null;
  /** The palm has to be released before it can fire (again). */
  private palmBlocked = false;
  private lastPinch = -Infinity;
  private lastTwoHands = -Infinity;
  private lastCompare = -Infinity;
  /** When both index fingers went up, and when they were last seen up. */
  private zoomPose: { since: number; seen: number } | null = null;
  private zoom: { ref: number; scale: number } | null = null;
  private gaps: { t: number; gap: number }[] = [];

  constructor(emit: (event: GestureEvent) => void, config: Partial<GestureConfig> = {}) {
    this.emit = emit;
    this.cfg = { ...defaultGestureConfig, ...config };
  }

  /** `aspect` is the video's width / height. */
  update(hands: TrackedHand[], t: number, aspect: number): HandDebug[] {
    for (const s of this.states.values()) {
      if (t - s.seen > this.cfg.lostMs) this.drop(s);
    }
    const visible = hands.map((hand) => this.measure(hand, t, aspect));

    const busy = this.updateZoom(visible, t) || this.updateCompare(visible, t);
    for (const s of visible) this.updatePinch(s, t, busy);
    this.updatePointer(visible, busy);
    this.updatePalm(visible, t);

    return visible.map(({ id, mode, pinch, fingers }) => ({ id, mode, pinch, fingers }));
  }

  /** Call when the camera stops, so an ongoing zoom gets its "end". */
  reset() {
    for (const s of this.states.values()) this.drop(s);
    this.endZoom();
    this.gaps = [];
    this.palmSince = null;
  }

  private drop(s: HandState) {
    this.states.delete(s.id);
    if (this.pointerId === s.id) this.pointerId = null;
  }

  private measure(hand: TrackedHand, t: number, aspect: number): HandState {
    const { cfg } = this;
    // MediaPipe's x and z are relative to the image width, and y to its height.
    const p = hand.points.map(({ x, y, z }) => ({ x: x * aspect, y, z: z * aspect }));
    let s = this.states.get(hand.id);
    if (!s) {
      s = {
        id: hand.id,
        side: hand.side,
        seen: t,
        mode: "idle",
        fingers: [false, false, false, false],
        pinching: false,
        pinch: 0,
        palm: 0,
        wrist: p[WRIST],
        fastAt: -Infinity,
        pending: [null, null, null, null, null],
        knuckle: p[INDEX_MCP],
        reachPalm: 0,
        area: { x: 0, y: 0, size: 0 },
        cursor: [],
      };
      this.states.set(hand.id, s);
    }
    const elapsed = t - s.seen;
    const travel = Math.hypot(p[WRIST].x - s.wrist.x, p[WRIST].y - s.wrist.y);
    s.seen = t;
    s.side = hand.side;
    s.wrist = p[WRIST];
    s.knuckle = p[INDEX_MCP];
    s.palm = len(sub(p[MIDDLE_MCP], p[WRIST])) || 1e-6;
    if (elapsed > 0 && travel / s.palm / (elapsed / 1000) > cfg.fastSpeed) s.fastAt = t;
    // In 2D, because the model's depth is too noisy to tell whether the fingertips touch.
    s.pinch = Math.hypot(p[THUMB_TIP].x - p[INDEX_TIP].x, p[THUMB_TIP].y - p[INDEX_TIP].y) / s.palm;
    const { pending } = s;
    if (t - s.fastAt > cfg.settleMs) {
      const confirm = (i: number, current: boolean, next: boolean) => {
        if (next === current) pending[i] = null;
        else pending[i] ??= t;
        const since = pending[i];
        if (since === null || t - since < cfg.confirmMs) return current;
        pending[i] = null;
        return next;
      };
      s.pinching = confirm(0, s.pinching, s.pinch < (s.pinching ? cfg.pinchOpen : cfg.pinchClose));
      s.fingers = s.fingers.map((on, i) =>
        confirm(i + 1, on, straightness(p, 5 + i * 4) > (on ? cfg.fingerCurled : cfg.fingerExtended)),
      );
    } else {
      pending.fill(null);
    }

    const tip = hand.points[INDEX_TIP];
    this.updateArea(s, tip, elapsed, aspect);
    s.cursor = s.cursor.filter((k) => t - k.t <= HISTORY_MS);
    s.cursor.push({
      t,
      shown: false,
      x: clamp01((tip.x - s.area.x) / s.area.size),
      y: clamp01((tip.y - s.area.y) / s.area.size),
    });
    return s;
  }

  private updateArea(s: HandState, tip: Point, elapsed: number, aspect: number) {
    const { cursorMargin, reachPalms } = this.cfg;
    const isNew = s.reachPalm === 0;
    s.reachPalm = isNew ? s.palm : s.reachPalm + (s.palm - s.reachPalm) * (1 - Math.exp(-elapsed / 1000));

    const max = 1 - 2 * cursorMargin;
    const size = Math.min(max, (reachPalms * s.reachPalm) / aspect);
    const place = (start: number, v: number, cursor: number) => {
      // Near the camera the area is fixed.
      if (size === max) return cursorMargin;
      // A new hand takes the cursor from where it was, like lifting and dropping a mouse.
      let next = isNew ? v - cursor * size : start + (s.area.size - size) * cursor;
      if (this.isPointPose(s)) next = Math.min(v, Math.max(v - size, next));
      return Math.min(1 - size, Math.max(0, next));
    };
    const at = isNew ? this.lastCursor : s.cursor.at(-1)!;
    s.area = { x: place(s.area.x, tip.x, at.x), y: place(s.area.y, tip.y, at.y), size };
  }

  private updatePinch(s: HandState, t: number, busy: boolean) {
    const started = s.pinching && s.mode !== "pinch";
    // A pinch that closes during another gesture is marked as seen, so it never selects.
    s.mode = s.pinching ? "pinch" : this.zoom ? "zoom" : "idle";
    if (s.pinching) this.lastPinch = t;
    if (!started || busy) return;
    // Prefer where the user last saw the cursor: it stops once the fingers leave the pointing pose.
    const before = s.cursor.filter((k) => t - k.t >= this.cfg.selectLookbackMs);
    const { x, y } = before.filter((k) => k.shown).at(-1) ?? before.at(-1) ?? s.cursor[0];
    this.emit({ type: "select", hand: s.side, x, y });
  }

  /**
   * Both index fingers up: moving the hands apart or together scales by the same ratio.
   * Returns true while the pose is held, which mutes the other gestures.
   */
  private updateZoom(visible: HandState[], t: number): boolean {
    const posing = visible.length === 2 && visible.every((s) => !s.pinching && this.isPointPose(s));
    if (!posing) {
      // Ride out a few bad frames before ending.
      if (this.zoomPose && t - this.zoomPose.seen <= this.cfg.lostMs) return true;
      this.endZoom();
      this.zoomPose = null;
      return false;
    }
    this.lastTwoHands = t;
    this.gaps = [];
    this.zoomPose ??= { since: t, seen: t };
    this.zoomPose.seen = t;

    // Knuckles instead of fingertips, so folding the fingers to finish does not change the scale.
    const [a, b] = visible;
    const gap = Math.hypot(a.knuckle.x - b.knuckle.x, a.knuckle.y - b.knuckle.y);
    if (this.zoom) {
      this.zoom.scale = gap / this.zoom.ref;
      this.emit({ type: "zoom", phase: "change", scale: this.zoom.scale });
    } else if (t - this.zoomPose.since >= this.cfg.zoomHoldMs) {
      this.zoom = { ref: Math.max(gap, 0.05), scale: 1 };
      this.emit({ type: "zoom", phase: "start", scale: 1 });
    }
    return true;
  }

  private endZoom() {
    if (!this.zoom) return;
    const { scale } = this.zoom;
    this.zoom = null;
    this.emit({ type: "zoom", phase: "end", scale });
  }

  private blockPalm() {
    this.palmBlocked = true;
    this.noPalmSince = null;
  }

  private isPointPose(s: HandState) {
    const [index, middle, ring, pinky] = s.fingers;
    return index && !middle && !ring && !pinky;
  }

  private updatePointer(visible: HandState[], busy: boolean) {
    if (busy) return;
    // Freeze the cursor as the fingers close, before the pinch is confirmed.
    const closing = (s: HandState) => s.pinch < this.cfg.pinchOpen && s.fastAt < s.seen;
    const pointing = visible.filter(
      (s) => s.mode === "idle" && this.isPointPose(s) && !closing(s),
    );
    const s = pointing.find((k) => k.id === this.pointerId) ?? pointing[0];
    if (!s) return;
    this.pointerId = s.id;
    const sample = s.cursor.at(-1)!;
    sample.shown = true;
    const { x, y } = sample;
    this.lastCursor = { x, y };
    this.emit({ type: "point", hand: s.side, x, y });
  }

  private updatePalm(visible: HandState[], t: number) {
    const { cfg } = this;
    const open = visible.filter((s) => s.fingers.every(Boolean) && s.pinch > cfg.palmSpread);
    if (open.length === 0) {
      this.palmSince = null;
      this.noPalmSince ??= t;
      if (t - this.noPalmSince >= 250) this.palmBlocked = false;
      return;
    }
    this.noPalmSince = null;
    // Right after two hands were visible, a lone palm is usually half of a "compare".
    const alone = visible.length === 1 && t - this.lastTwoHands > 1000;
    const pinched = t - this.lastPinch < cfg.palmAfterPinchMs;
    if (this.palmBlocked || pinched || !alone || open[0].mode !== "idle") {
      this.palmSince = null;
      return;
    }
    this.palmSince ??= t;
    if (t - this.palmSince >= cfg.palmHoldMs) {
      this.blockPalm();
      this.palmSince = null;
      this.emit({ type: "viewAll", hand: open[0].side });
    }
  }

  /** Returns true while the two hands are approaching, which mutes the other gestures. */
  private updateCompare(visible: HandState[], t: number): boolean {
    const { cfg } = this;
    if (visible.length === 2) {
      this.lastTwoHands = t;
      const [a, b] = visible;
      const gap =
        Math.hypot(a.wrist.x - b.wrist.x, a.wrist.y - b.wrist.y) / ((a.palm + b.palm) / 2);
      this.gaps.push({ t, gap });
    }
    this.gaps = this.gaps.filter((k) => t - k.t <= cfg.compareWindowMs);
    if (t - this.lastCompare < cfg.compareCooldownMs) return true;
    if (visible.length !== 2) return false;

    const gap = this.gaps.at(-1)!.gap;
    const travel = Math.max(...this.gaps.map((k) => k.gap)) - gap;
    if (travel < cfg.compareTravel / 2) return false;
    this.blockPalm();
    if (travel >= cfg.compareTravel && gap <= cfg.compareGap) {
      this.lastCompare = t;
      this.gaps = [];
      this.emit({ type: "compare" });
    }
    return true;
  }
}
