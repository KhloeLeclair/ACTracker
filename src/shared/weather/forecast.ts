/**
 * Daily weather forecasting: pattern selection, hourly weather, rainbows.
 * Ported from MeteoNook's src/lib.rs.
 */

import {
  Weather, Hemisphere, Pattern, PatternKind,
  SpWeatherLevel, SpecialDay,
  type DayForecast, type RainbowInfo,
} from './types'
import { WeatherRng, computeSeedYmd } from './prng'
import { PATTERNS, RATE_LOOKUP_N, RATE_LOOKUP_S, RATE_MAPS } from './data'
import { isSpecialDay, getSpWeatherLevel, getNextDay } from './calendar'

/** Map a Pattern value to its umbrella PatternKind. Used for rainbow /
 *  event-day logic that doesn't care about the specific 00/01/02 variant. */
export function getPatternKind(pattern: Pattern): PatternKind {
  if (pattern <= Pattern.Fine06) return PatternKind.Fine
  if (pattern <= Pattern.Cloud02) return PatternKind.Cloud
  if (pattern <= Pattern.Rain05) return PatternKind.Rain
  if (pattern <= Pattern.FineCloud02) return PatternKind.FineCloud
  if (pattern <= Pattern.CloudFine02) return PatternKind.CloudFine
  if (pattern <= Pattern.FineRain03) return PatternKind.FineRain
  if (pattern <= Pattern.CloudRain02) return PatternKind.CloudRain
  if (pattern <= Pattern.RainCloud02) return PatternKind.RainCloud
  if (pattern === Pattern.Commun00) return PatternKind.Commun
  return PatternKind.EventDay
}

/** The pattern that a (seed, date) combination will produce. Special days
 *  are forced to EventDay00; otherwise the day's month+hemisphere selects
 *  a rate-set, and two RNG rolls produce a pattern index into that set. */
export function getPattern(
  hemi: Hemisphere,
  seed: number,
  year: number,
  month: number,
  day: number,
): Pattern {
  if (isSpecialDay(hemi, year, month, day) !== SpecialDay.None) {
    return Pattern.EventDay00
  }

  const mixedSeed = computeSeedYmd(seed, 0x2000000, 0x200000, 0x10000, year, month, day)
  const rng = new WeatherRng(mixedSeed)
  rng.roll()
  rng.roll()

  const lookup = hemi === Hemisphere.Northern ? RATE_LOOKUP_N : RATE_LOOKUP_S
  const rateSet = lookup[month - 1][day - 1]
  const idx = rng.rollMax(100)
  return RATE_MAPS[rateSet][idx] as Pattern
}

/** Look up the weather state at a specific in-game hour under a pattern. */
export function getWeatherAtHour(hour: number, pattern: Pattern): Weather {
  return PATTERNS[pattern][hour] as Weather
}

/** True if the given Weather value represents active rainfall (not just
 *  rain clouds, which are a pre-rain transition state). Matches the game's
 *  internal "is it raining" check used for fish spawning, etc. */
export function isRaining(weather: Weather): boolean {
  return weather === Weather.Rain || weather === Weather.HeavyRain
}

/** Return every hour (0-23) during which it's actively raining. */
export function getRainHours(pattern: Pattern): number[] {
  const hours: number[] = []
  for (let h = 0; h < 24; h++) {
    if (isRaining(getWeatherAtHour(h, pattern))) hours.push(h)
  }
  return hours
}

/** A pattern allows meteor showers if it's one of the four "shooting-star"
 *  Fine variants. Fine00 is a heavy shower; Fine02/04/06 are light showers. */
export function canHaveMeteors(pattern: Pattern): boolean {
  return pattern === Pattern.Fine00
    || pattern === Pattern.Fine02
    || pattern === Pattern.Fine04
    || pattern === Pattern.Fine06
}

export function getMeteorShowerType(pattern: Pattern): 'heavy' | 'light' | null {
  if (pattern === Pattern.Fine00) return 'heavy'
  if (pattern === Pattern.Fine02 || pattern === Pattern.Fine04 || pattern === Pattern.Fine06) return 'light'
  return null
}

/** If a rainbow will appear on this day, return its count and hour.
 *  Rainbows occur after a rain-to-clear transition on CloudFine or FineRain
 *  pattern days, during rainbow season. */
export function getRainbowInfo(
  hemi: Hemisphere,
  seed: number,
  year: number,
  month: number,
  day: number,
  pattern: Pattern,
): RainbowInfo | null {
  if (getSpWeatherLevel(hemi, month, day) !== SpWeatherLevel.Rainbow) return null

  const kind = getPatternKind(pattern)
  if (kind !== PatternKind.CloudFine && kind !== PatternKind.FineRain) return null

  const mixedSeed = computeSeedYmd(seed, 0x1000000, 0x40000, 0x1000, year, month, day)
  const rng = new WeatherRng(mixedSeed)
  rng.roll()
  rng.roll()
  const rainbowCount = (rng.roll() & 1) === 0 ? 1 : 2

  // Find the first hour 7..17 where it transitions from Rain to Clear/Sunny.
  for (let h = 7; h <= 17; h++) {
    const a = PATTERNS[pattern][h] as Weather
    const b = PATTERNS[pattern][h + 1] as Weather
    const aIsRain = a === Weather.Rain || a === Weather.HeavyRain
    const bIsClear = b === Weather.Clear || b === Weather.Sunny
    if (aIsRain && bIsClear) {
      return { count: rainbowCount as 1 | 2, hour: h + 1 }
    }
  }
  return null
}

/** Produce forecasts for a consecutive range of days starting at the given
 *  date. Useful for multi-day strips and event scans. */
export function forecastRange(
  seed: number,
  hemi: Hemisphere,
  year: number,
  month: number,
  day: number,
  count: number,
): DayForecast[] {
  const out: DayForecast[] = []
  let cur = { year, month, day }
  for (let i = 0; i < count; i++) {
    out.push(forecastDay(seed, hemi, cur.year, cur.month, cur.day))
    cur = getNextDay(cur.year, cur.month, cur.day)
  }
  return out
}

/** Scan forward from a starting date until `predicate` matches. Returns the
 *  matched date + full forecast, or null if no match within `maxDays`. Each
 *  day costs ~50 PRNG ops so scanning a month is effectively free. */
export function findNextDay(
  seed: number,
  hemi: Hemisphere,
  year: number,
  month: number,
  day: number,
  predicate: (f: DayForecast) => boolean,
  maxDays = 30,
): { year: number; month: number; day: number; forecast: DayForecast } | null {
  let cur = { year, month, day }
  for (let i = 0; i < maxDays; i++) {
    const f = forecastDay(seed, hemi, cur.year, cur.month, cur.day)
    if (predicate(f)) return { ...cur, forecast: f }
    cur = getNextDay(cur.year, cur.month, cur.day)
  }
  return null
}

/** Convenience: next day with any rain. */
export function findNextRain(seed: number, hemi: Hemisphere, year: number, month: number, day: number, maxDays = 30) {
  return findNextDay(seed, hemi, year, month, day, f => f.hasRain, maxDays)
}

/** Convenience: next day with a heavy meteor shower (Fine00 pattern). */
export function findNextHeavyShower(seed: number, hemi: Hemisphere, year: number, month: number, day: number, maxDays = 30) {
  return findNextDay(seed, hemi, year, month, day, f => f.meteorShowerType === 'heavy', maxDays)
}

/** Convenience: next day with any meteor shower (light or heavy). */
export function findNextMeteorShower(seed: number, hemi: Hemisphere, year: number, month: number, day: number, maxDays = 30) {
  return findNextDay(seed, hemi, year, month, day, f => f.canHaveMeteors, maxDays)
}

/** Convenience: next day with a rainbow. */
export function findNextRainbow(seed: number, hemi: Hemisphere, year: number, month: number, day: number, maxDays = 30) {
  return findNextDay(seed, hemi, year, month, day, f => !!f.rainbow, maxDays)
}

/** Top-level: produce a complete daily forecast for a given (seed, hemisphere, date). */
export function forecastDay(
  seed: number,
  hemi: Hemisphere,
  year: number,
  month: number,
  day: number,
): DayForecast {
  const pattern = getPattern(hemi, seed, year, month, day)
  const patternKind = getPatternKind(pattern)
  const specialDay = isSpecialDay(hemi, year, month, day)
  const hourlyWeather: Weather[] = []
  for (let h = 0; h < 24; h++) hourlyWeather.push(getWeatherAtHour(h, pattern))
  const rainHours = getRainHours(pattern)
  const rainbow = getRainbowInfo(hemi, seed, year, month, day, pattern)
  const meteorType = getMeteorShowerType(pattern)

  return {
    year, month, day,
    hemisphere: hemi,
    pattern,
    patternKind,
    specialDay,
    hourlyWeather,
    rainHours,
    hasRain: rainHours.length > 0,
    canHaveMeteors: canHaveMeteors(pattern),
    meteorShowerType: meteorType ?? undefined,
    rainbow: rainbow ?? undefined,
  }
}
