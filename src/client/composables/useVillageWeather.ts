import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import {
  forecastDay, forecastRange, getMeteorsForNight, getCurrentGameDate,
  Hemisphere, Weather,
  type DayForecast, type MeteorMinute,
} from '@shared/weather'
import type { Village } from '@shared/types'

// Module-level memo caches for the pure weather functions. Keyed by
// `seed|hemi|y|m|d`, these survive across all useVillageWeather callers on the
// page and across unmount/remount — cheap enough to keep unbounded since the
// set of (seed, day) pairs a user views in one session is tiny.
const dayCache = new Map<string, DayForecast>()
const rangeCache = new Map<string, DayForecast[]>()
const meteorCache = new Map<string, MeteorMinute[]>()

function dayKey(seed: number, hemi: Hemisphere, y: number, m: number, d: number) {
  return `${seed}|${hemi}|${y}|${m}|${d}`
}

function memoForecastDay(seed: number, hemi: Hemisphere, y: number, m: number, d: number): DayForecast {
  const k = dayKey(seed, hemi, y, m, d)
  let v = dayCache.get(k)
  if (!v) { v = forecastDay(seed, hemi, y, m, d); dayCache.set(k, v) }
  return v
}

function memoForecastRange(seed: number, hemi: Hemisphere, y: number, m: number, d: number, len: number): DayForecast[] {
  const k = `${dayKey(seed, hemi, y, m, d)}|${len}`
  let v = rangeCache.get(k)
  if (!v) { v = forecastRange(seed, hemi, y, m, d, len); rangeCache.set(k, v) }
  return v
}

function memoMeteors(seed: number, hemi: Hemisphere, y: number, m: number, d: number): MeteorMinute[] {
  const k = dayKey(seed, hemi, y, m, d)
  let v = meteorCache.get(k)
  if (!v) { v = getMeteorsForNight(seed, hemi, y, m, d); meteorCache.set(k, v) }
  return v
}

/**
 * Shared reactive weather state for a single village. Tracks the current
 * game date (with automatic 5 AM rollover), the selected day, a 7-day
 * forecast window, and — when viewing today with an active meteor shower —
 * a per-second "next star" countdown.
 *
 * Used by both the full WeatherDisplay on the village page and the compact
 * WeatherSummary rows on the dashboard. Guards all interval timers so they
 * start only when needed and stop on unmount.
 */
export function useVillageWeather(village: () => Village) {
  // Minute tick: drives hour-boundary reactivity + 5 AM game day rollover.
  // Second tick: only runs while we need a meteor countdown — started by a
  // watcher below and cleared automatically when the shower ends or the user
  // navigates away from today.
  const minuteTick = ref(0)
  const secondTick = ref(0)
  let minuteInterval: ReturnType<typeof setInterval> | null = null
  let secondInterval: ReturnType<typeof setInterval> | null = null

  onMounted(() => {
    minuteInterval = setInterval(() => { minuteTick.value++ }, 60_000)
  })
  onUnmounted(() => {
    if (minuteInterval) clearInterval(minuteInterval)
    if (secondInterval) clearInterval(secondInterval)
  })

  const hemisphere = computed(() =>
    village().hemisphere === 'north' ? Hemisphere.Northern : Hemisphere.Southern,
  )
  const hasSeed = computed(() => village().weatherSeed != null)

  // Stable reference: only updates when y/m/d actually changes. Without this,
  // every minute tick produces a new object and invalidates every downstream
  // forecast computed — 1440 recomputes/day for idle users.
  const todayRef = ref(getCurrentGameDate())
  watch(minuteTick, () => {
    const next = getCurrentGameDate()
    const cur = todayRef.value
    if (next.year !== cur.year || next.month !== cur.month || next.day !== cur.day) {
      todayRef.value = next
    }
  })
  const today = computed(() => todayRef.value)

  const selectedDay = ref<{ year: number; month: number; day: number }>(today.value)

  // If the game day rolls over while the user is viewing today, advance with it.
  // If they've navigated to a future day, leave their selection alone.
  watch(today, (newToday, oldToday) => {
    const wasOnToday =
      selectedDay.value.year === oldToday.year &&
      selectedDay.value.month === oldToday.month &&
      selectedDay.value.day === oldToday.day
    if (wasOnToday) selectedDay.value = newToday
  })

  // Reset to today when the village prop changes (e.g. dashboard iterating)
  watch(() => village().id, () => { selectedDay.value = today.value })

  const isSelectedToday = computed(() => {
    const s = selectedDay.value
    const t = today.value
    return s.year === t.year && s.month === t.month && s.day === t.day
  })

  const forecast = computed<DayForecast | null>(() => {
    if (!hasSeed.value) return null
    const d = selectedDay.value
    return memoForecastDay(village().weatherSeed!, hemisphere.value, d.year, d.month, d.day)
  })

  const todayForecast = computed<DayForecast | null>(() => {
    if (!hasSeed.value) return null
    const t = today.value
    return memoForecastDay(village().weatherSeed!, hemisphere.value, t.year, t.month, t.day)
  })

  const weekForecast = computed<DayForecast[]>(() => {
    if (!hasSeed.value) return []
    const t = today.value
    return memoForecastRange(village().weatherSeed!, hemisphere.value, t.year, t.month, t.day, 7)
  })

  const meteors = computed<MeteorMinute[]>(() => {
    if (!forecast.value || !forecast.value.canHaveMeteors) return []
    const d = selectedDay.value
    return memoMeteors(village().weatherSeed!, hemisphere.value, d.year, d.month, d.day)
  })

  const todayMeteors = computed<MeteorMinute[]>(() => {
    if (!todayForecast.value || !todayForecast.value.canHaveMeteors) return []
    const t = today.value
    return memoMeteors(village().weatherSeed!, hemisphere.value, t.year, t.month, t.day)
  })

  const currentHour = computed(() => {
    void minuteTick.value
    return new Date().getHours()
  })

  const currentWeather = computed<Weather | null>(() => {
    const f = todayForecast.value
    if (!f) return null
    return f.hourlyWeather[currentHour.value]
  })

  /** The headline weather for the SELECTED day. Matches `currentWeather` when
   *  viewing today; falls through to the selected day's noon weather when
   *  viewing a future day — a reasonable representative slot, and avoids the
   *  confusing case where a rainy day displays as "Sunny" because that's what
   *  it happens to be right now on today's forecast. */
  const displayWeather = computed<Weather | null>(() => {
    if (!forecast.value) return null
    if (isSelectedToday.value) return forecast.value.hourlyWeather[currentHour.value]
    return forecast.value.hourlyWeather[12]
  })

  // ── Meteor countdown ──

  const countdownActive = computed(() =>
    isSelectedToday.value && forecast.value?.canHaveMeteors && meteors.value.length > 0,
  )

  watch(countdownActive, (active) => {
    if (active) {
      if (!secondInterval) secondInterval = setInterval(() => { secondTick.value++ }, 1000)
    } else {
      if (secondInterval) { clearInterval(secondInterval); secondInterval = null }
    }
  }, { immediate: true })

  /** Next absolute star timestamp, or null if no more tonight. */
  const nextStarDate = computed<Date | null>(() => {
    if (!countdownActive.value) return null
    void secondTick.value
    const now = new Date()
    const linearSec = (h: number, m: number, s: number) =>
      (((h - 5 + 24) % 24) * 3600) + (m * 60) + s
    const nowLin = linearSec(now.getHours(), now.getMinutes(), now.getSeconds())
    for (const mm of meteors.value) {
      for (const sec of mm.seconds) {
        const starLin = linearSec(mm.hour, mm.minute, sec)
        if (starLin > nowLin) {
          const t = today.value
          const base = new Date(t.year, t.month - 1, t.day, 5, 0, 0, 0)
          const offsetMs = (starLin - linearSec(5, 0, 0)) * 1000
          return new Date(base.getTime() + offsetMs)
        }
      }
    }
    return null
  })

  const countdownText = computed<string | null>(() => {
    const d = nextStarDate.value
    if (!d) return null
    const diffMs = d.getTime() - Date.now()
    if (diffMs <= 0) return '00:00'
    const totalSec = Math.floor(diffMs / 1000)
    const mm = Math.floor(totalSec / 60)
    const ss = totalSec % 60
    if (mm >= 60) {
      const hh = Math.floor(mm / 60)
      const rem = mm % 60
      return `${hh}h ${String(rem).padStart(2, '0')}m`
    }
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  })

  function selectDay(d: { year: number; month: number; day: number }) {
    selectedDay.value = d
  }

  return {
    hasSeed,
    today,
    selectedDay,
    isSelectedToday,
    forecast,
    todayForecast,
    weekForecast,
    meteors,
    todayMeteors,
    currentHour,
    currentWeather,
    displayWeather,
    countdownText,
    selectDay,
  }
}
