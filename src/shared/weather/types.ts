/**
 * Type definitions for ACNH weather prediction.
 *
 * The underlying algorithm comes from Ash "Ninji" Wolf's MeteoNook
 * (https://github.com/Treeki/MeteoNook, GPL-3.0). This module is a
 * TypeScript reimplementation of just the parts we need (rain, meteor
 * showers, rainbows) for ACTracker. Fog and post-2.0 cloud-type details
 * are deliberately out of scope — they're known to be broken in the
 * original algorithm after the 2.0 / 3.0 game updates.
 */

/** Weather states as stored in the per-hour PATTERNS lookup table. */
export enum Weather {
  Clear = 0,       // fully clear sky (stars visible at night)
  Sunny = 1,       // mostly clear with a few clouds
  Cloudy = 2,      // overcast, no rain
  RainClouds = 3,  // transitioning, darkening sky — not actually raining yet
  Rain = 4,        // light rain
  HeavyRain = 5,   // heavy rain (affects spawn tables in-game)
}

export enum Hemisphere {
  Northern = 0,
  Southern = 1,
}

/** ACNH classifies each day into one of 34 pattern templates. Each pattern
 *  defines the hourly weather sequence and wind pattern for the whole day. */
export enum Pattern {
  Fine00 = 0,
  Fine01 = 1,
  Fine02 = 2,
  Fine03 = 3,
  Fine04 = 4,
  Fine05 = 5,
  Fine06 = 6,
  Cloud00 = 7,
  Cloud01 = 8,
  Cloud02 = 9,
  Rain00 = 10,
  Rain01 = 11,
  Rain02 = 12,
  Rain03 = 13,
  Rain04 = 14,
  Rain05 = 15,
  FineCloud00 = 16,
  FineCloud01 = 17,
  FineCloud02 = 18,
  CloudFine00 = 19,
  CloudFine01 = 20,
  CloudFine02 = 21,
  FineRain00 = 22,
  FineRain01 = 23,
  FineRain02 = 24,
  FineRain03 = 25,
  CloudRain00 = 26,
  CloudRain01 = 27,
  CloudRain02 = 28,
  RainCloud00 = 29,
  RainCloud01 = 30,
  RainCloud02 = 31,
  Commun00 = 32,
  EventDay00 = 33,
}

export enum PatternKind {
  Fine = 0,
  Cloud = 1,
  Rain = 2,
  FineCloud = 3,
  CloudFine = 4,
  FineRain = 5,
  CloudRain = 6,
  RainCloud = 7,
  Commun = 8,
  EventDay = 9,
}

export enum SpecialDay {
  None = 0,
  Easter = 1,
  FishCon = 2,
  InsectCon = 3,
  Countdown = 4,
  Fireworks = 5,
}

/** Which "special weather" effect (if any) can occur on this calendar day. */
export enum SpWeatherLevel {
  None = 0,
  Rainbow = 1,
  Aurora = 2,
}

/** Type of meteor shower, determined by the day's pattern. */
export type MeteorShowerType = 'heavy' | 'light'

/** A single minute-window of meteor activity. The game spawns a meteor
 *  during specific seconds of a minute while a shower is active. */
export interface MeteorMinute {
  hour: number          // 0-23, in real-world day (hour rolls over at 24/0)
  minute: number        // 0-59
  starCount: number     // total stars in this minute
  seconds: number[]     // seconds within the minute when stars appear (0-59)
}

export interface RainbowInfo {
  count: 1 | 2          // single or double rainbow
  hour: number          // real-world hour at which the rainbow appears (0-23)
}

/** A complete daily forecast for one in-game day. */
export interface DayForecast {
  year: number
  month: number         // 1-12
  day: number           // 1-31
  hemisphere: Hemisphere
  pattern: Pattern
  patternKind: PatternKind
  specialDay: SpecialDay
  /** Weather for each in-game hour of the 24-hour day (index 0-23). */
  hourlyWeather: Weather[]
  /** Hours (0-23) where it is actively raining (Rain or HeavyRain). */
  rainHours: number[]
  /** True if it rains at any point during the day. */
  hasRain: boolean
  /** True if the day's pattern allows a meteor shower (light or heavy). */
  canHaveMeteors: boolean
  meteorShowerType?: MeteorShowerType
  /** Rainbow info if the day will produce one. */
  rainbow?: RainbowInfo
}
