import type { RawHand } from "./types.ts";

/** Part of the video to analyze. Fractions of the frame; keeps its aspect ratio. */
export type Crop = { x: number; y: number; size: number };

const FULL: Crop = { x: 0, y: 0, size: 1 };

/** Wide enough (~2.3 m) for both arms of the same person, and hands are still found. */
const CROP_PALMS = 26;
const MARGIN_PALMS = 3;
/** Closer than this to the border, the crop moves at once. */
const URGENT_PALMS = 1;
/** With one hand in view, room on both sides for the other one to show up. */
const LONE_MARGIN_PALMS = 10;
const MIN_SIZE = 0.12;
/** Crops almost as big as the frame are not worth it. */
const FULL_FROM = 0.95;
/** Per frame, relative to the crop. Faster changes look like a hand jump and break the tracking. */
const RESIZE_STEP = 0.06;
const PAN_STEP = 0.03;
/** Frames without hands before scanning: a lost hand is usually still there. */
const PATIENCE = 6;

const SCAN: Crop[] = [FULL];
for (const y of [0.25, 0, 0.5]) for (const x of [0.25, 0, 0.5]) SCAN.push({ x, y, size: 0.5 });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * MediaPipe looks for hands in a 192 px version of the image, so from about 2.5 m they are too
 * small to be found. This picks a crop in which they look big: it scans the frame by parts until
 * a hand shows up, and then follows it.
 */
export class CropWindow {
  current: Crop = FULL;
  private last: Crop | null = null;
  private missing = 0;

  /** `hands` are the ones found in `current`, in full-frame coordinates. */
  update(hands: RawHand[], aspect: number): Crop {
    if (hands.length > 0) {
      this.missing = 0;
      this.current = this.last = this.follow(hands, aspect);
      return this.current;
    }
    this.missing++;
    if (this.missing > PATIENCE) {
      // Between scanned parts, keep checking where the hand was last seen.
      const step = this.missing - PATIENCE - 1;
      const recent = this.last && step < 60 && step % 2 === 1;
      const next = this.last && step < 60 ? step / 2 : step;
      this.current = recent ? this.last! : SCAN[Math.floor(next) % SCAN.length];
    }
    return this.current;
  }

  private follow(hands: RawHand[], aspect: number): Crop {
    const palms = hands.map(({ points: p }) =>
      Math.hypot(p[0].x - p[9].x, (p[0].y - p[9].y) / aspect, p[0].z - p[9].z),
    );
    const palm = Math.max(...palms);
    const xs = hands.flatMap((h) => h.points.map((p) => p.x));
    const ys = hands.flatMap((h) => h.points.map((p) => p.y));
    const mx = (hands.length > 1 ? MARGIN_PALMS : LONE_MARGIN_PALMS) * palm;
    const my = MARGIN_PALMS * palm * aspect;
    const left = Math.min(...xs) - mx;
    const right = Math.max(...xs) + mx;
    const top = Math.min(...ys) - my;
    const bottom = Math.max(...ys) + my;

    let wanted = Math.max(CROP_PALMS * palm, right - left, bottom - top, MIN_SIZE);
    if (wanted > FULL_FROM) wanted = 1;
    const { current } = this;
    // Small size changes are ignored and big ones are gradual, so the model keeps its tracking.
    const ratio = wanted / current.size;
    const settled = ratio > 0.8 && ratio < 1.25 && wanted < 1;
    const size = settled
      ? current.size
      : clamp(wanted, current.size * (1 - RESIZE_STEP), current.size * (1 + RESIZE_STEP));

    // Keep the center while resizing, drift until there is room around the hands, and jump only
    // if they are about to leave.
    const place = (start: number, lo: number, hi: number, slack: number) => {
      const contain = (v: number, inset: number) => {
        if (hi - inset > v + size) v = hi - inset - size;
        return Math.min(v, lo + inset);
      };
      let v = start + (current.size - size) / 2;
      const step = PAN_STEP * size;
      v += clamp(contain(v, 0) - v, -step, step);
      return clamp(contain(v, slack), 0, 1 - size);
    };
    return {
      x: place(current.x, left, right, mx - URGENT_PALMS * palm),
      y: place(current.y, top, bottom, my - URGENT_PALMS * palm * aspect),
      size,
    };
  }
}
