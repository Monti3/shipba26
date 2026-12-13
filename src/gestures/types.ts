export type Point = { x: number; y: number; z: number };

export type Side = "Left" | "Right";

/** Landmarks are normalized to 0..1 and already mirrored, so x grows to the user's right. */
export type RawHand = { side: Side; points: Point[] };

export type TrackedHand = RawHand & { id: number };

export type GestureEvent =
  /** Cursor position, 0..1 over the target area. Emitted every frame while pointing. */
  | { type: "point"; hand: Side; x: number; y: number }
  /** Emitted once, when the pinch closes. */
  | { type: "select"; hand: Side; x: number; y: number }
  /** `scale` is relative to the start of this zoom (1 = unchanged). */
  | { type: "zoom"; phase: "start" | "change" | "end"; scale: number }
  | { type: "viewAll"; hand: Side }
  | { type: "compare" };

export type HandDebug = { id: number; mode: string; pinch: number; fingers: boolean[] };
