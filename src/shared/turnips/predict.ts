/**
 * Turnip price prediction — full phase enumeration.
 *
 * Ported from mikebryant/ac-nh-turnip-prices (predictions.js), which itself
 * is based on Ninji's reverse-engineering of the ACNH stalk-market RNG.
 *
 * The prices array we work with internally is 14 entries long, matching the
 * game's representation: [Sun AM, Sun PM, Mon AM, Mon PM, ..., Sat PM]. The
 * first two entries are the Sunday buy price (duplicated) and the rest are
 * the 12 sell slots. Our DB schema stores buyPrice + 12 sellPrices separately;
 * `predict()` does the conversion.
 *
 * The two callers:
 *   - Save imports: pattern is known exactly. `predict()` constrains the
 *     enumeration to that pattern only and returns tight per-slot ranges.
 *   - Manual entry: pattern is null. All four patterns are weighted by
 *     `previousPattern` (or the steady-state prior) and observed prices
 *     filter incompatible phase combinations.
 */

import { TRANSITION_MATRIX, type PatternIndex } from './patterns'

export interface SlotPrediction {
  /** Minimum bell price reachable in this slot. */
  min: number
  /** Maximum bell price reachable in this slot. */
  max: number
  /** Actually-observed price, if known. When set, min === max === actual. */
  actual: number | null
}

export interface PatternPossibility {
  pattern: PatternIndex
  /** 12-slot prediction (Mon AM..Sat PM). */
  slots: SlotPrediction[]
  /** Posterior probability of this exact phase combo, normalized over all
   *  surviving possibilities (sums to 1 across `WeekPrediction.possibilities`). */
  probability: number
  /** Highest single-slot price reachable under this combo. */
  weekMax: number
  /** Highest *guaranteed* min price across remaining unobserved slots — i.e.
   *  the worst-case best price you can still lock in by waiting. */
  weekGuaranteedMin: number
}

export interface WeekPrediction {
  /** Aggregated min/max per slot across all surviving possibilities. */
  slots: SlotPrediction[]
  /** Per-pattern total posterior probability (sums to ~1). */
  patternWeights: Record<PatternIndex, number>
  /** Best (highest-max) remaining unobserved slot, or null. */
  bestSlotIndex: number | null
  bestSlotMax: number
  /** Maximum single-slot price reachable across all possibilities. */
  weekMax: number
  /** Highest guaranteed-min across all possibilities (best you can lock in). */
  weekGuaranteedMin: number
  /** All surviving phase-combo possibilities, sorted by descending probability. */
  possibilities: PatternPossibility[]
}

// ─────────────────────────────────────────────────────────────────────────────
// Utility math (Kahan-Babuska summation, range ops, PDF class)
// ─────────────────────────────────────────────────────────────────────────────

const RATE_MULTIPLIER = 10000

function rangeLength(r: [number, number]): number {
  return r[1] - r[0]
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi)
}

function rangeIntersect(a: [number, number], b: [number, number]): [number, number] | null {
  if (a[0] > b[1] || a[1] < b[0]) return null
  return [Math.max(a[0], b[0]), Math.min(a[1], b[1])]
}

function rangeIntersectLength(a: [number, number], b: [number, number]): number {
  const i = rangeIntersect(a, b)
  return i ? rangeLength(i) : 0
}

function floatSum(input: number[]): number {
  let sum = 0
  let c = 0
  for (let i = 0; i < input.length; i++) {
    const cur = input[i]!
    const t = sum + cur
    if (Math.abs(sum) >= Math.abs(cur)) c += sum - t + cur
    else c += cur - t + sum
    sum = t
  }
  return sum + c
}

function prefixFloatSum(input: number[]): [number, number][] {
  const out: [number, number][] = [[0, 0]]
  let sum = 0
  let c = 0
  for (let i = 0; i < input.length; i++) {
    const cur = input[i]!
    const t = sum + cur
    if (Math.abs(sum) >= Math.abs(cur)) c += sum - t + cur
    else c += cur - t + sum
    sum = t
    out.push([sum, c])
  }
  return out
}

/** Piecewise-uniform PDF over an integer range. Used to track the rate during
 *  decreasing phases, where each step subtracts a uniform random decay. */
class PDF {
  valueStart: number
  valueEnd: number
  prob: number[]

  constructor(a: number, b: number, uniform = true) {
    this.valueStart = Math.floor(a)
    this.valueEnd = Math.ceil(b)
    const range: [number, number] = [a, b]
    const total = rangeLength(range)
    this.prob = new Array(this.valueEnd - this.valueStart)
    if (uniform) {
      for (let i = 0; i < this.prob.length; i++) {
        this.prob[i] = rangeIntersectLength(this.rangeOf(i), range) / total
      }
    }
  }

  private rangeOf(idx: number): [number, number] {
    return [this.valueStart + idx, this.valueStart + idx + 1]
  }

  minValue(): number {
    return this.valueStart
  }

  maxValue(): number {
    return this.valueEnd
  }

  normalize(): number {
    const total = floatSum(this.prob)
    for (let i = 0; i < this.prob.length; i++) this.prob[i]! /= total
    return total
  }

  /** Restrict the distribution to `range`, returning the prior probability mass
   *  that fell within it (used as a likelihood factor). */
  rangeLimit(range: [number, number]): number {
    let [start, end] = range
    start = Math.max(start, this.minValue())
    end = Math.min(end, this.maxValue())
    if (start >= end) {
      this.valueStart = this.valueEnd = 0
      this.prob = []
      return 0
    }
    start = Math.floor(start)
    end = Math.ceil(end)
    const startIdx = start - this.valueStart
    const endIdx = end - this.valueStart
    for (let i = startIdx; i < endIdx; i++) {
      this.prob[i]! *= rangeIntersectLength(this.rangeOf(i), range)
    }
    this.prob = this.prob.slice(startIdx, endIdx)
    this.valueStart = start
    this.valueEnd = end
    return this.normalize()
  }

  /** Convolve with the negative of a uniform [decayMin, decayMax] distribution. */
  decay(decayMin: number, decayMax: number): void {
    decayMin = Math.round(decayMin)
    decayMax = Math.round(decayMax)
    const prefix = prefixFloatSum(this.prob)
    const maxX = this.prob.length
    const maxY = decayMax - decayMin
    const newProb = new Array<number>(this.prob.length + maxY)
    for (let i = 0; i < newProb.length; i++) {
      const left = Math.max(0, i - maxY)
      const right = Math.min(maxX - 1, i)
      const nums: number[] = [
        prefix[right + 1]![0], prefix[right + 1]![1],
        -prefix[left]![0], -prefix[left]![1],
      ]
      if (left === i - maxY) nums.push(-this.prob[left]! / 2)
      if (right === i) nums.push(-this.prob[right]! / 2)
      newProb[i] = floatSum(nums) / maxY
    }
    this.prob = newProb
    this.valueStart -= decayMax
    this.valueEnd -= decayMin
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Predictor — yields phase-combo possibilities for each pattern
// ─────────────────────────────────────────────────────────────────────────────

interface InternalSlot {
  min: number
  max: number
}

interface InternalPossibility {
  patternNumber: number
  prices: InternalSlot[]
  probability: number
}

class Predictor {
  prices: number[]
  firstBuy: boolean
  previousPattern: number | null
  fudgeFactor = 0

  constructor(prices: number[], firstBuy: boolean, previousPattern: number | null) {
    this.prices = prices
    this.firstBuy = firstBuy
    this.previousPattern = previousPattern
  }

  private intceil(v: number): number {
    return Math.trunc(v + 0.99999)
  }

  private minRateFromPrice(givenPrice: number, buyPrice: number): number {
    return (RATE_MULTIPLIER * (givenPrice - 0.99999)) / buyPrice
  }

  private maxRateFromPrice(givenPrice: number, buyPrice: number): number {
    return (RATE_MULTIPLIER * (givenPrice + 0.00001)) / buyPrice
  }

  private rateRangeFromPrice(givenPrice: number, buyPrice: number): [number, number] {
    return [this.minRateFromPrice(givenPrice, buyPrice), this.maxRateFromPrice(givenPrice, buyPrice)]
  }

  private getPrice(rate: number, basePrice: number): number {
    return this.intceil((rate * basePrice) / RATE_MULTIPLIER)
  }

  private *multiplyProb(gen: Generator<InternalPossibility>, p: number): Generator<InternalPossibility> {
    for (const it of gen) yield { ...it, probability: it.probability * p }
  }

  /** Phase: each slot is uniform random in [rateMin, rateMax] independently. */
  private generateIndividual(
    given: number[],
    pred: InternalSlot[],
    start: number,
    length: number,
    rateMin: number,
    rateMax: number,
  ): number {
    rateMin *= RATE_MULTIPLIER
    rateMax *= RATE_MULTIPLIER
    const buyPrice = given[0]!
    const rateRange: [number, number] = [rateMin, rateMax]
    let prob = 1

    for (let i = start; i < start + length; i++) {
      let minPred = this.getPrice(rateMin, buyPrice)
      let maxPred = this.getPrice(rateMax, buyPrice)
      if (!isNaN(given[i]!)) {
        if (given[i]! < minPred - this.fudgeFactor || given[i]! > maxPred + this.fudgeFactor) {
          return 0
        }
        const realRange = this.rateRangeFromPrice(clamp(given[i]!, minPred, maxPred), buyPrice)
        prob *= rangeIntersectLength(rateRange, realRange) / rangeLength(rateRange)
        minPred = given[i]!
        maxPred = given[i]!
      }
      pred.push({ min: minPred, max: maxPred })
    }
    return prob
  }

  /** Phase: rate starts uniform in [startMin, startMax] then decays each step
   *  by a uniform random in [decayMin, decayMax]. */
  private generateDecreasing(
    given: number[],
    pred: InternalSlot[],
    start: number,
    length: number,
    startMin: number,
    startMax: number,
    decayMin: number,
    decayMax: number,
  ): number {
    startMin *= RATE_MULTIPLIER
    startMax *= RATE_MULTIPLIER
    decayMin *= RATE_MULTIPLIER
    decayMax *= RATE_MULTIPLIER
    const buyPrice = given[0]!
    const ratePdf = new PDF(startMin, startMax)
    let prob = 1

    for (let i = start; i < start + length; i++) {
      let minPred = this.getPrice(ratePdf.minValue(), buyPrice)
      let maxPred = this.getPrice(ratePdf.maxValue(), buyPrice)
      if (!isNaN(given[i]!)) {
        if (given[i]! < minPred - this.fudgeFactor || given[i]! > maxPred + this.fudgeFactor) return 0
        const realRange = this.rateRangeFromPrice(clamp(given[i]!, minPred, maxPred), buyPrice)
        prob *= ratePdf.rangeLimit(realRange)
        if (prob === 0) return 0
        minPred = given[i]!
        maxPred = given[i]!
      }
      pred.push({ min: minPred, max: maxPred })
      ratePdf.decay(decayMin, decayMax)
    }
    return prob
  }

  /** The 3-slot peak in patterns 1 and 3, where the middle slot is the highest
   *  and the two flanks are smaller draws bounded above by the middle. */
  private generatePeak(
    given: number[],
    pred: InternalSlot[],
    start: number,
    rateMin: number,
    rateMax: number,
  ): number {
    rateMin *= RATE_MULTIPLIER
    rateMax *= RATE_MULTIPLIER
    const buyPrice = given[0]!
    let prob = 1
    let rateRange: [number, number] = [rateMin, rateMax]

    const middle = given[start + 1]!
    if (!isNaN(middle)) {
      const minPred = this.getPrice(rateMin, buyPrice)
      const maxPred = this.getPrice(rateMax, buyPrice)
      if (middle < minPred - this.fudgeFactor || middle > maxPred + this.fudgeFactor) return 0
      const realRange = this.rateRangeFromPrice(clamp(middle, minPred, maxPred), buyPrice)
      prob *= rangeIntersectLength(rateRange, realRange) / rangeLength(rateRange)
      if (prob === 0) return 0
      rateRange = rangeIntersect(rateRange, realRange)!
    }

    const leftPrice = given[start]!
    const rightPrice = given[start + 2]!
    for (const price of [leftPrice, rightPrice]) {
      if (isNaN(price)) continue
      const minPred = this.getPrice(rateMin, buyPrice) - 1
      const maxPred = this.getPrice(rateRange[1], buyPrice) - 1
      if (price < minPred - this.fudgeFactor || price > maxPred + this.fudgeFactor) return 0
      const rate2Range = this.rateRangeFromPrice(clamp(price, minPred, maxPred) + 1, buyPrice)
      const F = (t: number, ZZ: number): number => {
        if (t <= 0) return 0
        return ZZ < t ? ZZ : t - t * (Math.log(t) - Math.log(ZZ))
      }
      const [A, B] = rateRange
      const C = rateMin
      const Z1 = A - C
      const Z2 = B - C
      const PY = (t: number): number => (F(t - C, Z2) - F(t - C, Z1)) / (Z2 - Z1)
      prob *= PY(rate2Range[1]) - PY(rate2Range[0])
      if (prob === 0) return 0
    }

    // Forward-emit predicted ranges in slot order.
    let minPred = this.getPrice(rateMin, buyPrice) - 1
    let maxPred = this.getPrice(rateMax, buyPrice) - 1
    if (!isNaN(given[start]!)) {
      minPred = given[start]!
      maxPred = given[start]!
    }
    pred.push({ min: minPred, max: maxPred })

    minPred = pred[start]!.min
    maxPred = this.getPrice(rateMax, buyPrice)
    if (!isNaN(given[start + 1]!)) {
      minPred = given[start + 1]!
      maxPred = given[start + 1]!
    }
    pred.push({ min: minPred, max: maxPred })

    minPred = this.getPrice(rateMin, buyPrice) - 1
    maxPred = pred[start + 1]!.max - 1
    if (!isNaN(given[start + 2]!)) {
      minPred = given[start + 2]!
      maxPred = given[start + 2]!
    }
    pred.push({ min: minPred, max: maxPred })

    return prob
  }

  // ── Pattern 0: high, dec, high, dec, high ─────────────────────────────
  private *generatePattern0WithLengths(
    given: number[],
    h1: number,
    d1: number,
    h2: number,
    d2: number,
    h3: number,
  ): Generator<InternalPossibility> {
    const buyPrice = given[0]!
    const pred: InternalSlot[] = [
      { min: buyPrice, max: buyPrice },
      { min: buyPrice, max: buyPrice },
    ]
    let p = 1
    p *= this.generateIndividual(given, pred, 2, h1, 0.9, 1.4)
    if (p === 0) return
    p *= this.generateDecreasing(given, pred, 2 + h1, d1, 0.6, 0.8, 0.04, 0.1)
    if (p === 0) return
    p *= this.generateIndividual(given, pred, 2 + h1 + d1, h2, 0.9, 1.4)
    if (p === 0) return
    p *= this.generateDecreasing(given, pred, 2 + h1 + d1 + h2, d2, 0.6, 0.8, 0.04, 0.1)
    if (p === 0) return
    if (2 + h1 + d1 + h2 + d2 + h3 !== 14) throw new Error("Phase lengths don't add up")
    const prevLen = 2 + h1 + d1 + h2 + d2
    p *= this.generateIndividual(given, pred, prevLen, 14 - prevLen, 0.9, 1.4)
    if (p === 0) return
    yield { patternNumber: 0, prices: pred, probability: p }
  }

  *generatePattern0(given: number[]): Generator<InternalPossibility> {
    for (let d1 = 2; d1 < 4; d1++) {
      for (let h1 = 0; h1 < 7; h1++) {
        for (let h3 = 0; h3 < 7 - h1; h3++) {
          yield* this.multiplyProb(
            this.generatePattern0WithLengths(given, h1, d1, 7 - h1 - h3, 5 - d1, h3),
            1 / (4 - 2) / 7 / (7 - h1),
          )
        }
      }
    }
  }

  // ── Pattern 1: dec, peak, low ─────────────────────────────────────────
  private *generatePattern1WithPeak(given: number[], peakStart: number): Generator<InternalPossibility> {
    const buyPrice = given[0]!
    const pred: InternalSlot[] = [
      { min: buyPrice, max: buyPrice },
      { min: buyPrice, max: buyPrice },
    ]
    let p = 1
    p *= this.generateDecreasing(given, pred, 2, peakStart - 2, 0.85, 0.9, 0.03, 0.05)
    if (p === 0) return
    const minRandoms = [0.9, 1.4, 2.0, 1.4, 0.9, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4]
    const maxRandoms = [1.4, 2.0, 6.0, 2.0, 1.4, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
    for (let i = peakStart; i < 14; i++) {
      p *= this.generateIndividual(given, pred, i, 1, minRandoms[i - peakStart]!, maxRandoms[i - peakStart]!)
      if (p === 0) return
    }
    yield { patternNumber: 1, prices: pred, probability: p }
  }

  *generatePattern1(given: number[]): Generator<InternalPossibility> {
    for (let peakStart = 3; peakStart < 10; peakStart++) {
      yield* this.multiplyProb(this.generatePattern1WithPeak(given, peakStart), 1 / (10 - 3))
    }
  }

  // ── Pattern 2: monotonically decreasing ───────────────────────────────
  *generatePattern2(given: number[]): Generator<InternalPossibility> {
    const buyPrice = given[0]!
    const pred: InternalSlot[] = [
      { min: buyPrice, max: buyPrice },
      { min: buyPrice, max: buyPrice },
    ]
    let p = 1
    p *= this.generateDecreasing(given, pred, 2, 14 - 2, 0.85, 0.9, 0.03, 0.05)
    if (p === 0) return
    yield { patternNumber: 2, prices: pred, probability: p }
  }

  // ── Pattern 3: dec, small spike, dec ──────────────────────────────────
  private *generatePattern3WithPeak(given: number[], peakStart: number): Generator<InternalPossibility> {
    const buyPrice = given[0]!
    const pred: InternalSlot[] = [
      { min: buyPrice, max: buyPrice },
      { min: buyPrice, max: buyPrice },
    ]
    let p = 1
    p *= this.generateDecreasing(given, pred, 2, peakStart - 2, 0.4, 0.9, 0.03, 0.05)
    if (p === 0) return
    p *= this.generateIndividual(given, pred, peakStart, 2, 0.9, 1.4)
    if (p === 0) return
    p *= this.generatePeak(given, pred, peakStart + 2, 1.4, 2.0)
    if (p === 0) return
    if (peakStart + 5 < 14) {
      p *= this.generateDecreasing(given, pred, peakStart + 5, 14 - (peakStart + 5), 0.4, 0.9, 0.03, 0.05)
      if (p === 0) return
    }
    yield { patternNumber: 3, prices: pred, probability: p }
  }

  *generatePattern3(given: number[]): Generator<InternalPossibility> {
    for (let peakStart = 2; peakStart < 10; peakStart++) {
      yield* this.multiplyProb(this.generatePattern3WithPeak(given, peakStart), 1 / (10 - 2))
    }
  }

  /** Steady-state prior when previous pattern is unknown; from PR #90 in the
   *  reference repo, the stationary distribution of the transition matrix. */
  private getTransitionProbability(prev: number | null): number[] {
    if (prev === null || prev === undefined || isNaN(prev) || prev < 0 || prev > 3) {
      return [4530 / 13082, 3236 / 13082, 1931 / 13082, 3385 / 13082]
    }
    return TRANSITION_MATRIX[prev]!
  }

  *generateAllPatterns(sellPrices: number[], previousPattern: number | null): Generator<InternalPossibility> {
    const fns = [
      this.generatePattern0.bind(this),
      this.generatePattern1.bind(this),
      this.generatePattern2.bind(this),
      this.generatePattern3.bind(this),
    ]
    const tp = this.getTransitionProbability(previousPattern)
    for (let i = 0; i < 4; i++) {
      yield* this.multiplyProb(fns[i]!(sellPrices), tp[i]!)
    }
  }

  *generatePossibilities(sellPrices: number[], firstBuy: boolean, prev: number | null): Generator<InternalPossibility> {
    if (firstBuy || isNaN(sellPrices[0]!)) {
      for (let buyPrice = 90; buyPrice <= 110; buyPrice++) {
        const tmp = sellPrices.slice()
        tmp[0] = tmp[1] = buyPrice
        if (firstBuy) {
          yield* this.generatePattern3(tmp)
        } else {
          yield* this.generateAllPatterns(tmp, prev)
        }
      }
    } else {
      yield* this.generateAllPatterns(sellPrices, prev)
    }
  }

  analyze(): InternalPossibility[] {
    let possibilities: InternalPossibility[] = []
    // Walk fudge factor up if we get nothing — handles slight rounding drift
    // when prices come from a save vs. user entry.
    for (let i = 0; i < 6; i++) {
      this.fudgeFactor = i
      possibilities = Array.from(this.generatePossibilities(this.prices, this.firstBuy, this.previousPattern))
      if (possibilities.length > 0) break
    }
    const total = possibilities.reduce((a, x) => a + x.probability, 0)
    if (total > 0) {
      for (const p of possibilities) p.probability /= total
    }
    return possibilities
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

const ALL_PATTERNS: PatternIndex[] = [0, 1, 2, 3]

/** Convert a 12-slot DB row + buy price into the predictor's 14-slot format,
 *  using NaN for unknown entries (the predictor distinguishes NaN from 0). */
function toGivenPrices(buyPrice: number | null, observed: (number | null)[]): number[] {
  const out: number[] = new Array(14)
  out[0] = buyPrice ?? NaN
  out[1] = buyPrice ?? NaN
  for (let i = 0; i < 12; i++) {
    const v = observed[i]
    out[i + 2] = v == null ? NaN : v
  }
  return out
}

/**
 * Predict prices for a stalk-market week.
 *
 * @param pattern         Known current pattern from save, or null.
 * @param previousPattern Known previous-week pattern, or null.
 * @param buyPrice        Sunday buy price, or null if unknown.
 * @param observed        12 sell-slot observations, Mon AM..Sat PM, null = unknown.
 */
export function predict(
  pattern: PatternIndex | null,
  previousPattern: PatternIndex | null,
  buyPrice: number | null,
  observed: (number | null)[],
): WeekPrediction {
  const given = toGivenPrices(buyPrice, observed)

  // When a current pattern is known, we encode that by zeroing out the
  // transition probabilities for every other pattern. The simplest way to do
  // that without forking the predictor is to treat `previousPattern` as a
  // synthetic value that puts all weight on `pattern`, by post-filtering.
  const predictor = new Predictor(given, false, previousPattern)
  let raw = predictor.analyze()

  if (pattern !== null) {
    raw = raw.filter((p) => p.patternNumber === pattern)
    const total = raw.reduce((a, x) => a + x.probability, 0)
    if (total > 0) for (const p of raw) p.probability /= total
  }

  // Aggregate into per-slot envelopes (Mon AM..Sat PM = indices 2..13).
  const slots: SlotPrediction[] = []
  for (let i = 0; i < 12; i++) {
    let min = Infinity
    let max = -Infinity
    for (const poss of raw) {
      const s = poss.prices[i + 2]!
      if (s.min < min) min = s.min
      if (s.max > max) max = s.max
    }
    const actual = observed[i] ?? null
    if (raw.length === 0) {
      // No surviving combos (shouldn't happen given fudge-factor walk).
      slots.push({ min: actual ?? 0, max: actual ?? 0, actual })
    } else {
      slots.push({ min: actual ?? min, max: actual ?? max, actual })
    }
  }

  // Pattern weights: total probability per pattern after filtering.
  const patternWeights: Record<PatternIndex, number> = { 0: 0, 1: 0, 2: 0, 3: 0 }
  for (const p of raw) patternWeights[p.patternNumber as PatternIndex] += p.probability

  // Best remaining slot (highest max among unobserved slots).
  let bestSlotIndex: number | null = null
  let bestSlotMax = 0
  for (let i = 0; i < 12; i++) {
    if (slots[i]!.actual !== null) continue
    if (slots[i]!.max > bestSlotMax) {
      bestSlotMax = slots[i]!.max
      bestSlotIndex = i
    }
  }

  // Build per-possibility output with weekMax/weekGuaranteedMin.
  const possibilities: PatternPossibility[] = raw.map((poss) => {
    const slotsP: SlotPrediction[] = []
    for (let i = 0; i < 12; i++) {
      const s = poss.prices[i + 2]!
      const actual = observed[i] ?? null
      slotsP.push({ min: s.min, max: s.max, actual })
    }
    // weekGuaranteedMin: highest min across remaining unobserved slots.
    let weekGuaranteedMin = 0
    let weekMax = 0
    for (let i = 0; i < 12; i++) {
      const s = slotsP[i]!
      if (s.max > weekMax) weekMax = s.max
      if (s.actual === null && s.min > weekGuaranteedMin) weekGuaranteedMin = s.min
    }
    return {
      pattern: poss.patternNumber as PatternIndex,
      slots: slotsP,
      probability: poss.probability,
      weekMax,
      weekGuaranteedMin,
    }
  })
  possibilities.sort((a, b) => b.probability - a.probability)

  let weekMax = 0
  let weekGuaranteedMin = 0
  for (const p of possibilities) {
    if (p.weekMax > weekMax) weekMax = p.weekMax
    if (p.weekGuaranteedMin > weekGuaranteedMin) weekGuaranteedMin = p.weekGuaranteedMin
  }

  return {
    slots,
    patternWeights,
    bestSlotIndex,
    bestSlotMax,
    weekMax,
    weekGuaranteedMin,
    possibilities,
  }
}

/** Slot index 0..11 → label. */
export const SLOT_LABELS = [
  'Mon AM', 'Mon PM', 'Tue AM', 'Tue PM',
  'Wed AM', 'Wed PM', 'Thu AM', 'Thu PM',
  'Fri AM', 'Fri PM', 'Sat AM', 'Sat PM',
] as const

/** ISO date of the Sunday that starts the stalk-market week containing `date`. */
export function weekStartISO(date: Date): string {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - d.getDay())
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Current sell slot 0..11 for `date`, or null on Sunday. */
export function currentSlotIndex(date: Date): number | null {
  const day = date.getDay()
  if (day === 0) return null
  const slot = (day - 1) * 2 + (date.getHours() < 12 ? 0 : 1)
  return slot >= 0 && slot < 12 ? slot : null
}

// ALL_PATTERNS exported only so callers can iterate when needed.
export { ALL_PATTERNS }
