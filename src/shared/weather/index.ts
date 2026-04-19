/**
 * ACNH weather prediction for ACTracker.
 *
 * Credit: the underlying algorithm is the work of Ash "Ninji" Wolf, originally
 * implemented in Rust as MeteoNook (https://github.com/Treeki/MeteoNook,
 * GPL-3.0). This TypeScript port covers only rain prediction, meteor showers,
 * and rainbows — the parts of the algorithm confirmed to still match the
 * game's current behavior. Fog, post-2.0 cloud patterns, wind, and the
 * brute-force seed search are intentionally not implemented.
 *
 * Usage:
 *
 *   import { forecastDay, getMeteorsForNight, Hemisphere } from '@shared/weather'
 *
 *   const day = forecastDay(village.weatherSeed, Hemisphere.Northern, 2026, 4, 15)
 *   if (day.hasRain) console.log('rain hours:', day.rainHours)
 *   if (day.canHaveMeteors) {
 *     const stars = getMeteorsForNight(village.weatherSeed, Hemisphere.Northern, 2026, 4, 15)
 *   }
 */

export {
	getCurrentGameDate,
	getMonthLength,
	getNextDay,
	getSpWeatherLevel,
	isSpecialDay,
} from "./calendar";
export {
	canHaveMeteors,
	findNextDay,
	findNextHeavyShower,
	findNextMeteorShower,
	findNextRain,
	findNextRainbow,
	forecastDay,
	forecastRange,
	getMeteorShowerType,
	getPattern,
	getPatternKind,
	getRainbowInfo,
	getRainHours,
	getWeatherAtHour,
	isRaining,
} from "./forecast";
export { getMeteorsForNight, getTotalMeteorsForNight } from "./meteors";
export * from "./types";
