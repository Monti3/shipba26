import { defaultFilterConfig, defaultGestureConfig, type FilterConfig } from "./config.ts";
import { OneEuroFilter } from "./oneEuro.ts";
import type { RawHand, TrackedHand } from "./types.ts";

type Track = { id: number; x: number; y: number; seen: number; filters: OneEuroFilter[] };

/** Generous, because a fast hand can cross half the image while it is not detected. */
const MAX_JUMP = 0.6;
/** Palm length in the image at which the filter was tuned. */
const NEAR_PALM = 0.2;

/** MediaPipe sometimes detects a fast hand twice: same side, almost on top of each other. */
function isDuplicate(a: RawHand, b: RawHand): boolean {
  if (a.side !== b.side) return false;
  const palm = Math.hypot(a.points[0].x - a.points[9].x, a.points[0].y - a.points[9].y);
  const total = a.points.reduce(
    (sum, p, i) => sum + Math.hypot(p.x - b.points[i].x, p.y - b.points[i].y),
    0,
  );
  return total / a.points.length < 0.8 * palm;
}

/**
 * Gives each hand a stable id and smooths its landmarks. MediaPipe can reorder hands
 * or label both with the same side, so hands are matched by wrist position.
 */
export class HandTracker {
  private tracks: Track[] = [];
  private nextId = 1;
  private config: FilterConfig;

  constructor(config: FilterConfig = defaultFilterConfig) {
    this.config = config;
  }

  update(detected: RawHand[], t: number, smooth = true): TrackedHand[] {
    const hands = detected.filter((h, i) => !detected.slice(0, i).some((k) => isDuplicate(k, h)));
    this.tracks = this.tracks.filter((k) => t - k.seen <= defaultGestureConfig.lostMs);

    const pairs = hands
      .flatMap((hand, h) =>
        this.tracks.map((track) => ({
          h,
          track,
          d: Math.hypot(hand.points[0].x - track.x, hand.points[0].y - track.y),
        })),
      )
      .filter((p) => p.d < MAX_JUMP)
      .sort((a, b) => a.d - b.d);
    const matched = new Map<number, Track>();
    const used = new Set<Track>();
    for (const { h, track } of pairs) {
      if (matched.has(h) || used.has(track)) continue;
      matched.set(h, track);
      used.add(track);
    }

    return hands.map((hand, h) => {
      let track = matched.get(h);
      if (!track) {
        track = {
          id: this.nextId++,
          x: 0,
          y: 0,
          seen: t,
          filters: Array.from({ length: 63 }, () => new OneEuroFilter(this.config)),
        };
        this.tracks.push(track);
      }
      track.x = hand.points[0].x;
      track.y = hand.points[0].y;
      track.seen = t;
      const { filters } = track;
      const [wrist, knuckle] = [hand.points[0], hand.points[9]];
      const palm = Math.hypot(wrist.x - knuckle.x, wrist.y - knuckle.y);
      const gain = Math.min(5, Math.max(1, NEAR_PALM / palm));
      // Always feed the filters, so toggling `smooth` does not cause a jump.
      const smoothed = hand.points.map((p, i) => ({
        x: filters[i * 3].filter(p.x, t, gain),
        y: filters[i * 3 + 1].filter(p.y, t, gain),
        z: filters[i * 3 + 2].filter(p.z, t, gain),
      }));
      return { id: track.id, side: hand.side, points: smooth ? smoothed : hand.points };
    });
  }
}
