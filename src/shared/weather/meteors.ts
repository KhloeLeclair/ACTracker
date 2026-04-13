/**
 * Meteor shower / shooting star prediction.
 * Ported from MeteoNook's query_stars_internal and related helpers.
 *
 * Stars appear during the in-game "night" window (19:00-23:59 and 00:00-04:59
 * of the next day, mapped onto a 0-8 linear hour index). Each minute of the
 * night has a chance to spawn stars based on the day's pattern; if it does,
 * the PRNG selects which specific seconds within that minute get a star.
 */

import { Pattern, type MeteorMinute, Hemisphere } from './types'
import { WeatherRng, computeSeedYmdh } from './prng'
import { normaliseLateYmd, fromLinearHour } from './calendar'
import { getPattern, canHaveMeteors, getMeteorShowerType } from './forecast'

interface StarMinute {
  starCount: number
  /** 60-bit bitset of which seconds (0-59) have a star, stored as BigInt. */
  starField: bigint
}

/** Core helper: given the seed for an hour and a minute within it, return
 *  the per-second star pattern for that minute, or null if no stars spawn. */
function queryStarsInternal(hourSeedBase: number, minute: number, pattern: Pattern): StarMinute | null {
  const seed = ((hourSeedBase + minute * 0x100) >>> 0)
  const rng = new WeatherRng(seed)

  let starCount: number
  if (pattern === Pattern.Fine00) {
    // Heavy shower: 50% chance this minute produces stars, then 50/50 for 5 vs 8 stars
    if (rng.rollMax(100) >= 50) return null
    starCount = rng.rollMax(100) < 50 ? 8 : 5
  } else if (
    pattern === Pattern.Fine02 ||
    pattern === Pattern.Fine04 ||
    pattern === Pattern.Fine06
  ) {
    // Light shower: alternating chance based on minute parity
    const chance = (minute & 1) === 0 ? 2 : 4
    if (rng.rollMax(60) >= chance) return null
    starCount = 5
  } else {
    return null
  }

  // Distribute `starCount` stars across 60 seconds, skipping duplicates.
  let starField = 0n
  let remaining = starCount
  while (remaining > 0) {
    const bit = rng.rollMax(60)
    const mask = 1n << BigInt(bit)
    if ((starField & mask) === 0n) {
      starField |= mask
      remaining -= 1
    }
  }
  return { starCount, starField }
}

/** Convert a star-field bitmask into a sorted list of second indices. */
function fieldToSeconds(field: bigint): number[] {
  const out: number[] = []
  for (let s = 0; s < 60; s++) {
    if ((field & (1n << BigInt(s))) !== 0n) out.push(s)
  }
  return out
}

/** Compute the star-base seed for a given (linearHour) on the target date.
 *  Matches MeteoNook's `compute_seed_ymdh` call in `query_stars`. */
function getStarHourSeed(seed: number, year: number, month: number, day: number, hour: number): number {
  // normaliseLateYmd shifts the date forward for early-morning hours so the
  // seed is tied to the in-game day the stars "belong to."
  const nd = normaliseLateYmd(year, month, day, hour)
  return computeSeedYmdh(seed, 0x20000, 0x2000, 0x100, 0x10000, nd.year, nd.month, nd.day, hour)
}

/**
 * For a single in-game day (the one that begins at 5 AM local on the given
 * real-world date), return every minute during the night with star activity.
 *
 * Returns an empty array if the day's pattern doesn't allow shooting stars.
 * Hours returned are real wall-clock hours (e.g. 19..23 and 0..4 of the
 * next day), so a consumer rendering a timeline can just pass them through.
 */
export function getMeteorsForNight(
  seed: number,
  hemi: Hemisphere,
  year: number,
  month: number,
  day: number,
): MeteorMinute[] {
  const pattern = getPattern(hemi, seed, year, month, day)
  if (!canHaveMeteors(pattern)) return []

  const out: MeteorMinute[] = []
  // Linear hours 0..8 cover 19:00 through 03:59 (next real-world day).
  for (let linear = 0; linear < 9; linear++) {
    const realHour = fromLinearHour(linear)
    const hourSeed = getStarHourSeed(seed, year, month, day, realHour)
    for (let minute = 0; minute < 60; minute++) {
      const result = queryStarsInternal(hourSeed, minute, pattern)
      if (!result) continue
      out.push({
        hour: realHour,
        minute,
        starCount: result.starCount,
        seconds: fieldToSeconds(result.starField),
      })
    }
  }
  return out
}

/** Convenience: total star count across the whole night, useful for
 *  "X meteors tonight" summary text. */
export function getTotalMeteorsForNight(
  seed: number,
  hemi: Hemisphere,
  year: number,
  month: number,
  day: number,
): number {
  const minutes = getMeteorsForNight(seed, hemi, year, month, day)
  let total = 0
  for (const m of minutes) total += m.starCount
  return total
}

export { getMeteorShowerType }
