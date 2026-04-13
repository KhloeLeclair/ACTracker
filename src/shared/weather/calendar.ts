/**
 * Calendar utilities: special day detection, snow/rainbow/aurora seasons,
 * date arithmetic. Ported from MeteoNook's src/lib.rs calendar helpers.
 *
 * Special days matter because they force a specific pattern (e.g.
 * Easter/Countdown always use EventDay00) and suppress normal weather
 * randomness. For our use case we only need to know whether a given day
 * is "special" at all — we don't render event flavor separately.
 */

import { Hemisphere, SpecialDay, SpWeatherLevel } from './types'

/** Resolve the current in-game "day" from a real-world timestamp. ACNH rolls
 *  the day over at 5 AM local time, so any real-world time before 5 AM still
 *  belongs to the previous calendar date's game day. Uses the host's local
 *  timezone by default — callers that need a specific TZ should construct
 *  the date themselves. */
export function getCurrentGameDate(now: Date = new Date()): { year: number; month: number; day: number } {
  let year = now.getFullYear()
  let month = now.getMonth() + 1
  let day = now.getDate()
  if (now.getHours() < 5) {
    const yesterday = new Date(year, month - 1, day - 1)
    year = yesterday.getFullYear()
    month = yesterday.getMonth() + 1
    day = yesterday.getDate()
  }
  return { year, month, day }
}
import {
  EASTER_DAYS, EASTER_MONTHS, AUGUST_SUNDAYS,
  FISH_CON_JAN, FISH_CON_APR, FISH_CON_JUL, FISH_CON_OCT,
  INSECT_CON_JUN_N, INSECT_CON_JUL_N, INSECT_CON_AUG_N, INSECT_CON_SEP_N,
  INSECT_CON_JAN_S, INSECT_CON_FEB_S, INSECT_CON_NOV_S, INSECT_CON_DEC_S,
} from './data'

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Return the number of days in a given month. Leap years handled. */
export function getMonthLength(year: number, month: number): number {
  if (month === 2 && (year & 3) === 0) return 29
  return MONTH_LENGTHS[month - 1]
}

/** Advance the date by one day, wrapping months and years correctly. */
export function getNextDay(year: number, month: number, day: number): { year: number; month: number; day: number } {
  day += 1
  if (day > getMonthLength(year, month)) {
    month += 1
    day = 1
    if (month > 12) { month = 1; year += 1 }
  }
  return { year, month, day }
}

/** For late-night (0-4am) events, the game attributes them to the previous
 *  in-game day. This helper normalises a (y,m,d,h) tuple onto the correct
 *  date for seed computations. */
export function normaliseLateYmd(year: number, month: number, day: number, hour: number): { year: number; month: number; day: number } {
  if (hour < 5) return getNextDay(year, month, day)
  return { year, month, day }
}

/** Check if a real hour falls into the in-game "linear" hour range used for
 *  stars (19-23, 0-4 of next day). Returns -1 if not in range, or 0..8. */
export function toLinearHour(hour: number): number {
  if (hour >= 19) return hour - 19
  if (hour < 5) return hour + 5
  return -1
}

/** Inverse of toLinearHour — given a linear index 0..8, return the real hour. */
export function fromLinearHour(linearHour: number): number {
  if (linearHour < 5) return 19 + linearHour
  return linearHour - 5
}

/** Detect whether a given date is a special event day that forces a
 *  particular pattern. Only the 2000-2060 range is supported (matches the
 *  shipped lookup tables). */
export function isSpecialDay(hemi: Hemisphere, year: number, month: number, day: number): SpecialDay {
  if (year >= 2000 && year <= 2060) {
    const idx = year - 2000

    // Easter (only 2020 in the original data set — these tables predate the
    // Festivale/other event additions that PanchamBro's fork covers)
    if (year === 2020 && month === EASTER_MONTHS[idx] && day === EASTER_DAYS[idx]) {
      return SpecialDay.Easter
    }

    // Fishing tournaments
    if (month === 1 && day === FISH_CON_JAN[idx]) return SpecialDay.FishCon
    if (month === 4 && day === FISH_CON_APR[idx]) return SpecialDay.FishCon
    if (month === 7 && day === FISH_CON_JUL[idx]) return SpecialDay.FishCon
    if (month === 10 && day === FISH_CON_OCT[idx]) return SpecialDay.FishCon

    // Bug-off — hemisphere-specific
    if (hemi === Hemisphere.Northern) {
      if (month === 6 && day === INSECT_CON_JUN_N[idx]) return SpecialDay.InsectCon
      if (month === 7 && day === INSECT_CON_JUL_N[idx]) return SpecialDay.InsectCon
      if (month === 8 && day === INSECT_CON_AUG_N[idx]) return SpecialDay.InsectCon
      if (month === 9 && day === INSECT_CON_SEP_N[idx]) return SpecialDay.InsectCon
    } else {
      if (month === 1 && day === INSECT_CON_JAN_S[idx]) return SpecialDay.InsectCon
      if (month === 2 && day === INSECT_CON_FEB_S[idx]) return SpecialDay.InsectCon
      if (month === 11 && day === INSECT_CON_NOV_S[idx]) return SpecialDay.InsectCon
      if (month === 12 && day === INSECT_CON_DEC_S[idx]) return SpecialDay.InsectCon
    }

    // Fireworks shows on Sundays in August
    if (month === 8 && (((day - 1) % 7) + 1) === AUGUST_SUNDAYS[idx]) {
      return SpecialDay.Fireworks
    }
  }

  // New Year's Eve countdown — always special
  if (month === 12 && day === 31) return SpecialDay.Countdown

  return SpecialDay.None
}

/** Which "special weather" (rainbow or aurora) is possible on this date.
 *  Seasons are fixed by date, independent of the weather seed. */
export function getSpWeatherLevel(hemi: Hemisphere, month: number, day: number): SpWeatherLevel {
  if (hemi === Hemisphere.Northern) {
    // Aurora season: mid-Dec through late Feb
    if (month === 12 && day >= 11) return SpWeatherLevel.Aurora
    if (month === 1) return SpWeatherLevel.Aurora
    if (month === 2 && day <= 24) return SpWeatherLevel.Aurora
    // Rainbow season: late Feb through late Nov
    if (month === 2 && day >= 25) return SpWeatherLevel.Rainbow
    if (month >= 3 && month <= 10) return SpWeatherLevel.Rainbow
    if (month === 11 && day <= 25) return SpWeatherLevel.Rainbow
    return SpWeatherLevel.None
  } else {
    // Southern hemisphere — offset by 6 months
    if (month === 6 && day >= 11) return SpWeatherLevel.Aurora
    if (month === 7) return SpWeatherLevel.Aurora
    if (month === 8 && day <= 24) return SpWeatherLevel.Aurora
    if (month === 8 && day >= 25) return SpWeatherLevel.Rainbow
    if (month >= 9 && month <= 12) return SpWeatherLevel.Rainbow
    if (month >= 1 && month <= 4) return SpWeatherLevel.Rainbow
    if (month === 5 && day <= 25) return SpWeatherLevel.Rainbow
    return SpWeatherLevel.None
  }
}
