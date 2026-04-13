/**
 * The xorshift128 variant used by ACNH for weather generation.
 * Ported from MeteoNook's Rust `Random` struct (src/lib.rs).
 *
 * State is held in a Uint32Array of length 4 — this gives us native
 * 32-bit wraparound semantics for all stores without needing `| 0`
 * coercion on every line.
 *
 * The xorshift sequence itself is:
 *   n = a ^ (a << 11)
 *   a = b; b = c; c = d
 *   d = n ^ (n >>> 8) ^ d ^ (d >>> 19)
 *
 * Seeding:
 *   mult = 0x6c078965
 *   a = (seed ^ (seed >> 30)) * mult + 1
 *   b = (a    ^ (a    >> 30)) * mult + 2
 *   ...
 */

export class WeatherRng {
  /** Register state [a, b, c, d], each interpreted as u32. */
  readonly state = new Uint32Array(4)

  constructor(seed?: number) {
    if (seed !== undefined) this.init(seed)
  }

  /** Construct from an explicit state tuple. Used for the few ACNH
   *  RNG flows that skip the normal `init()` and set registers directly. */
  static withState(a: number, b: number, c: number, d: number): WeatherRng {
    const r = new WeatherRng()
    r.state[0] = a
    r.state[1] = b
    r.state[2] = c
    r.state[3] = d
    return r
  }

  init(seed: number): void {
    const mult = 0x6c078965
    // `Math.imul` is 32-bit wrapping multiply.
    let s = seed >>> 0
    const a = (Math.imul((s ^ (s >>> 30)) >>> 0, mult) + 1) >>> 0
    const b = (Math.imul((a ^ (a >>> 30)) >>> 0, mult) + 2) >>> 0
    const c = (Math.imul((b ^ (b >>> 30)) >>> 0, mult) + 3) >>> 0
    const d = (Math.imul((c ^ (c >>> 30)) >>> 0, mult) + 4) >>> 0
    this.state[0] = a
    this.state[1] = b
    this.state[2] = c
    this.state[3] = d
  }

  /** Produce the next u32 and advance state. */
  roll(): number {
    const s = this.state
    const n = (s[0] ^ (s[0] << 11)) >>> 0
    s[0] = s[1]
    s[1] = s[2]
    s[2] = s[3]
    s[3] = (n ^ (n >>> 8) ^ s[3] ^ (s[3] >>> 19)) >>> 0
    return s[3]
  }

  /** Produce a uniformly-distributed integer in [0, limit).
   *  Mirrors MeteoNook's mul-hi approach: `(roll() * limit) >> 32`.
   *  For the small limits we use (≤100), exact math fits easily. */
  rollMax(limit: number): number {
    const r = this.roll() >>> 0
    // Split r into two 16-bit halves; limit is small so products fit in 53 bits
    const loProd = (r & 0xffff) * limit
    const hiProd = (r >>> 16) * limit
    return ((hiProd + (loProd >>> 16)) / 0x10000) | 0
  }
}

/** Compute the y/m/d mixing seed that ACNH uses as the PRNG seed input
 *  for many per-day rolls. Bit 0x80000000 is forced high — without it
 *  the seed can collide with hour-based seeds, and upstream code relies
 *  on this distinction. */
export function computeSeedYmd(
  base: number,
  yearMult: number,
  monthMult: number,
  dayMult: number,
  year: number,
  month: number,
  day: number,
): number {
  const y = Math.imul(yearMult, year)
  const m = Math.imul(monthMult, month)
  const d = Math.imul(dayMult, day)
  return (((base | 0x80000000) + y + m + d) >>> 0)
}

/** Like computeSeedYmd but adds an hour mixin. */
export function computeSeedYmdh(
  base: number,
  yearMult: number,
  monthMult: number,
  dayMult: number,
  hourMult: number,
  year: number,
  month: number,
  day: number,
  hour: number,
): number {
  const s = computeSeedYmd(base, yearMult, monthMult, dayMult, year, month, day)
  return ((s + Math.imul(hourMult, hour)) >>> 0)
}
