import type { FilterConfig } from "./config.ts";

const alpha = (cutoff: number, dt: number) => {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
};

/** One Euro filter (Casiez et al., 2012) for a single value. */
export class OneEuroFilter {
  private config: FilterConfig;
  private x = 0;
  private dx = 0;
  private t: number | null = null;

  constructor(config: FilterConfig) {
    this.config = config;
  }

  /** `gain` multiplies the speed, for values whose movements are small for being far away. */
  filter(value: number, tMs: number, gain = 1): number {
    if (this.t === null) {
      this.t = tMs;
      return (this.x = value);
    }
    const dt = (tMs - this.t) / 1000;
    if (dt <= 0) return this.x;
    this.t = tMs;
    const { minCutoff, beta, dCutoff } = this.config;
    this.dx += alpha(dCutoff, dt) * ((value - this.x) / dt - this.dx);
    this.x += alpha(minCutoff + beta * gain * Math.abs(this.dx), dt) * (value - this.x);
    return this.x;
  }
}
