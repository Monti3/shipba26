/** Distances are in palm lengths (wrist to middle knuckle), times in ms. */
export const defaultGestureConfig = {
  /** Finger straightness (cosine at the middle joint), with hysteresis. */
  fingerExtended: 0.6,
  fingerCurled: 0.4,

  /** Thumb tip to index tip distance that closes / opens a pinch. Touching reads as ~0.3. */
  pinchClose: 0.33,
  pinchOpen: 0.45,

  /**
   * Above this wrist speed (palms per second) the image is blurred and the fingers are misread,
   * so the last pose is kept until the hand has been slower for `settleMs`.
   */
  fastSpeed: 5,
  settleMs: 100,
  /** A finger or pinch change must last this long, so a single misread frame is ignored. */
  confirmMs: 30,

  /** Both index fingers must be up this long before the zoom starts. */
  zoomHoldMs: 150,

  palmHoldMs: 400,
  /** Extra wait after a pinch, because releasing one often leaves the hand open for a moment. */
  palmAfterPinchMs: 400,
  /** Min thumb-index distance for an open palm. */
  palmSpread: 0.5,

  compareWindowMs: 1200,
  /** How much the hands must approach, and how close they must end up. */
  compareTravel: 1.5,
  compareGap: 2.8,
  compareCooldownMs: 1200,

  /** Camera border ignored by the cursor, so the screen edges are reachable. */
  cursorMargin: 0.15,
  /**
   * Hand travel that crosses the screen, in palms (~9 cm each). From afar this is smaller than
   * the camera view, so the area the cursor covers shrinks and moves along with the hand.
   */
  reachPalms: 7,
  /** The cursor drifts while the fingers close: select where it was this long before. */
  selectLookbackMs: 150,

  /** A hand missing for less than this keeps its state. */
  lostMs: 250,
};

export type GestureConfig = typeof defaultGestureConfig;

export const defaultFilterConfig = {
  /** Lower = steadier at rest, but laggier. */
  minCutoff: 1,
  /** Higher = less lag when moving fast. */
  beta: 15,
  dCutoff: 3,
};

export type FilterConfig = typeof defaultFilterConfig;
