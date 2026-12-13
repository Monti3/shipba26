import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultFilterConfig } from "./config.ts";
import { CropWindow } from "./cropWindow.ts";
import { GestureDetector } from "./gestureDetector.ts";
import { HandTracker } from "./handTracker.ts";
import { OneEuroFilter } from "./oneEuro.ts";
import type { GestureEvent, Point, RawHand } from "./types.ts";

const ASPECT = 4 / 3;
const PALM = 0.2;

type Pose = { x?: number; y?: number; pinch: number; fingers: string; size?: number };

/** `fingers` lists index..pinky, "|" extended and "." curled. x, y is the middle knuckle. */
function hand({ x = 0.5, y = 0.5, pinch, fingers, size = 1 }: Pose): RawHand {
  const k = PALM * size;
  const at = (dx: number, dy: number): Point => ({ x: x + (dx * k) / ASPECT, y: y + dy * k, z: 0 });
  const digits = [-0.3, 0, 0.25, 0.45].map((dx, i) =>
    (fingers[i] === "|" ? [0, -0.45, -0.7, -0.9] : [0, -0.35, -0.15, 0.05]).map((dy) => at(dx, dy)),
  );
  const thumbTip = at(-0.3 - pinch, fingers[0] === "|" ? -0.9 : 0.05);
  const thumb = [at(0, 1), at(-0.3, 0.8), at(-0.5, 0.5), at(-0.6, 0.3), thumbTip];
  return { side: "Right", points: thumb.concat(...digits) };
}

const POINT = { pinch: 0.7, fingers: "|..." };
const CLOSED = { pinch: 0.28, fingers: "|..." };
const PALM_OPEN = { pinch: 1.2, fingers: "||||" };

type Step = { ms: number; from: Pose[]; to?: Pose[] };

/** Plays keyframes at 30 FPS with some jitter, through the tracker and the detector. */
function play(steps: Step[], noise = 0.002) {
  const events: GestureEvent[] = [];
  let t = 1000;
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const tracker = new HandTracker();
  const detector = new GestureDetector((e) => events.push(e));
  for (const { ms, from, to = from } of steps) {
    for (let e = 0; e < ms; e += 33) {
      const mix = (a: number, b: number) => a + ((b - a) * e) / ms;
      const hands = from.map((a, i) => {
        const b = to[i];
        const h = hand({
          ...a,
          x: mix(a.x ?? 0.5, b.x ?? 0.5),
          y: mix(a.y ?? 0.5, b.y ?? 0.5),
          pinch: mix(a.pinch, b.pinch),
        });
        for (const p of h.points) {
          p.x += random() * noise;
          p.y += random() * noise;
        }
        return h;
      });
      detector.update(tracker.update(hands, t), t, ASPECT);
      t += 33;
    }
  }
  return events;
}

/** Event names without the per-frame ones. */
const names = (events: GestureEvent[]) =>
  events
    .filter((e) => e.type !== "point" && !(e.type === "zoom" && e.phase === "change"))
    .map((e) => (e.type === "zoom" ? `zoom:${e.phase}` : e.type));
const lastScale = (events: GestureEvent[]) =>
  events.reduce((acc, e) => (e.type === "zoom" ? e.scale : acc), 1);

test("one euro reduces jitter at rest and follows fast movement", () => {
  const filter = new OneEuroFilter(defaultFilterConfig);
  let raw = 0;
  let out = 0;
  let seed = 1;
  for (let i = 0; i < 300; i++) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647 - 0.5) * 0.006;
    const y = filter.filter(0.5 + noise, i * 33);
    if (i > 30) {
      raw += noise ** 2;
      out += (y - 0.5) ** 2;
    }
  }
  const left = Math.sqrt(out / raw);
  console.log(`jitter left after smoothing: ${(left * 100).toFixed(0)}%`);
  assert.ok(left < 0.5);
  let y = 0;
  for (let i = 0; i < 15; i++) y = filter.filter(0.5 + i * 0.03, 9900 + i * 33);
  console.log(`lag at 0.9 screens/s: ${(0.92 - y).toFixed(3)} screens`);
  assert.ok(0.92 - y < 0.06);
});

test("pointing moves the cursor and nothing else", () => {
  const events = play([{ ms: 1500, from: [{ ...POINT, x: 0.3 }], to: [{ ...POINT, x: 0.7 }] }]);
  const xs = events.flatMap((e) => (e.type === "point" ? [e.x] : []));
  assert.ok(xs.length > 40);
  assert.ok(xs.at(-1)! > xs[0] + 0.4);
  assert.deepEqual(names(events), []);
});

test("a pinch selects once and never zooms, however long it is held", () => {
  for (const held of [130, 2000]) {
    const events = play([
      { ms: 600, from: [POINT] },
      { ms: 130, from: [POINT], to: [CLOSED] },
      { ms: held, from: [CLOSED] },
      { ms: 130, from: [CLOSED], to: [POINT] },
      { ms: 600, from: [POINT] },
    ]);
    assert.deepEqual(names(events), ["select"], `held ${held} ms`);
  }
});

test("a pinch that opens into a palm triggers viewAll only if the palm is held", () => {
  const ok = { pinch: 0.28, fingers: "||||" };
  const opening = (held: number) =>
    play([
      { ms: 600, from: [POINT] },
      { ms: 300, from: [ok] },
      { ms: 150, from: [ok], to: [PALM_OPEN] },
      { ms: held, from: [PALM_OPEN] },
    ]);
  assert.deepEqual(names(opening(500)), ["select"]);
  assert.deepEqual(names(opening(3000)), ["select", "viewAll"]);
});

const pair = (gap: number, pose: Pose = POINT) => [
  { ...pose, x: 0.5 - gap / 2 },
  { ...pose, x: 0.5 + gap / 2 },
];

test("two index fingers zoom in when separating and out when approaching", () => {
  for (const [from, to] of [[0.3, 0.6], [0.7, 0.35]]) {
    const events = play([
      { ms: 400, from: pair(from) },
      { ms: 700, from: pair(from), to: pair(to) },
      { ms: 300, from: pair(to) },
      // Folding the fingers to finish must not change the scale.
      { ms: 500, from: pair(to, { pinch: 0.7, fingers: "...." }) },
    ]);
    assert.deepEqual(names(events), ["zoom:start", "zoom:end"]);
    const scale = lastScale(events);
    assert.ok(Math.abs(scale - to / from) < 0.1, `scale ${scale}, expected ${to / from}`);
  }
});

test("the cursor stays still while zooming", () => {
  const events = play([{ ms: 600, from: pair(0.3) }, { ms: 600, from: pair(0.3), to: pair(0.6) }]);
  assert.ok(!events.some((e) => e.type === "point"));
});

test("losing a hand while zooming ends the zoom", () => {
  const events = play([
    { ms: 400, from: pair(0.3) },
    { ms: 300, from: pair(0.3), to: pair(0.5) },
    { ms: 600, from: [{ ...POINT, x: 0.25 }] },
  ]);
  assert.deepEqual(names(events), ["zoom:start", "zoom:end"]);
});

test("open palm fires once per hold, at any distance from the camera", () => {
  for (const size of [0.4, 1, 1.6]) {
    const palm = { ...PALM_OPEN, size };
    const fist = { pinch: 0.6, fingers: "....", size };
    const steps = [
      { ms: 1500, from: [palm] },
      { ms: 500, from: [fist] },
      { ms: 800, from: [palm] },
    ];
    assert.deepEqual(names(play(steps, 0.001)), ["viewAll", "viewAll"], `size ${size}`);
  }
});

test("two hands coming together compare, and the leftover palm is ignored", () => {
  const palm = (x: number) => ({ ...PALM_OPEN, x });
  const events = play([
    { ms: 800, from: [palm(0.15), palm(0.85)] },
    { ms: 600, from: [palm(0.15), palm(0.85)], to: [palm(0.4), palm(0.6)] },
    { ms: 300, from: [palm(0.4), palm(0.6)] },
    { ms: 1500, from: [palm(0.4)] },
  ]);
  assert.deepEqual(names(events), ["compare"]);
});

test("two still hands do nothing", () => {
  const palm = (x: number) => ({ ...PALM_OPEN, x });
  assert.deepEqual(names(play([{ ms: 2000, from: [palm(0.4), palm(0.6)] }])), []);
});

test("a fast sweep with misread and missing frames keeps the cursor and never selects", () => {
  const events: GestureEvent[] = [];
  const tracker = new HandTracker();
  const detector = new GestureDetector((e) => events.push(e));
  const ids = new Set<number>();
  let seen = 0;
  for (let i = 0; i < 40; i++) {
    const x = 0.2 + 0.6 * Math.min(1, Math.max(0, (i - 15) / 8));
    // Blur: the first moving frames read as a pinched fist, then the hand is lost.
    const blurred = i >= 16 && i <= 18;
    const lost = i === 19 || i === 20;
    const hands = lost ? [] : [hand({ ...(blurred ? { pinch: 0.1, fingers: "...." } : POINT), x })];
    const tracked = tracker.update(hands, 1000 + i * 33);
    detector.update(tracked, 1000 + i * 33, ASPECT);
    for (const h of tracked) ids.add(h.id);
    if (!lost) seen++;
  }
  assert.deepEqual(names(events), []);
  assert.equal(ids.size, 1);
  assert.ok(events.length >= seen - 2, `${events.length} points in ${seen} frames`);
});

test("a hand detected twice counts as one, two real hands do not", () => {
  const right = hand({ ...POINT, x: 0.5 });
  const twin = hand({ ...POINT, x: 0.54 });
  const other = hand({ ...POINT, x: 0.75 });
  assert.equal(new HandTracker().update([right, twin], 0).length, 1);
  assert.equal(new HandTracker().update([right, other], 0).length, 2);
});

test("select lands on the last visible cursor, even if the hand shifts while pinching", () => {
  const closing = { pinch: 0.7, fingers: "...." };
  const closed = { pinch: 0.28, fingers: "....", x: 0.54 };
  const events = play([
    { ms: 600, from: [POINT] },
    { ms: 250, from: [closing], to: [closed] },
    { ms: 500, from: [closed] },
  ]);
  const select = events.find((e) => e.type === "select")!;
  const points = events.flatMap((e) => (e.type === "point" ? [e.x] : []));
  assert.ok(Math.abs(select.x - points[10]) < 0.02, `${select.x} vs ${points[10]}`);
});

/** Feeds the crop window only with the hands that are inside it and look big enough. */
function follow(poses: Pose[], frames: number, window = new CropWindow()) {
  let found: RawHand[] = [];
  for (let i = 0; i < frames; i++) {
    const { x, y, size } = window.current;
    const inside = (v: number, start: number) => v > start && v < start + size;
    found = poses
      .filter((p) => (PALM * p.size!) / size > 0.05)
      .map(hand)
      .filter((h) => h.points.every((p) => inside(p.x, x) && inside(p.y, y)));
    window.update(found, ASPECT);
  }
  return { window, found };
}

test("a far hand is found by scanning, anywhere in the frame, and then followed closely", () => {
  for (const x of [0.15, 0.5, 0.85]) {
    for (const y of [0.2, 0.5, 0.8]) {
      const { window, found } = follow([{ ...POINT, x, y, size: 0.15 }], 60);
      assert.equal(found.length, 1, `hand at ${x}, ${y}`);
      assert.ok(window.current.size < 0.7);
    }
  }
});

test("both hands of a far person fit in the crop", () => {
  const { found } = follow(
    [{ ...POINT, x: 0.4, size: 0.15 }, { ...POINT, x: 0.55, size: 0.15 }],
    60,
  );
  assert.equal(found.length, 2);
});

test("a near hand uses the whole frame", () => {
  assert.equal(follow([{ ...POINT, size: 1 }], 30).window.current.size, 1);
});

test("from afar, the same hand movement still crosses the screen", () => {
  const steps = (size: number, travel: number) => [
    { ms: 500, from: [{ ...POINT, size, x: 0.5 }] },
    { ms: 900, from: [{ ...POINT, size, x: 0.5 }], to: [{ ...POINT, size, x: 0.5 + travel }] },
    { ms: 900, from: [{ ...POINT, size, x: 0.5 + travel }], to: [{ ...POINT, size, x: 0.5 - travel }] },
  ];
  const xs = play(steps(0.2, 0.11), 0.0003).flatMap((e) => (e.type === "point" ? [e.x] : []));
  assert.ok(Math.max(...xs) > 0.95 && Math.min(...xs) < 0.05, `${Math.min(...xs)}..${Math.max(...xs)}`);
});
