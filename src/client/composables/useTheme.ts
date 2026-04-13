import { computed, watchEffect } from 'vue'
import { usePreferredDark, useLocalStorage } from '@vueuse/core'
import { getSeason as getCurrentSeason } from '@shared/constants'
import type { Season } from '@shared/types'

export type ThemeMode = 'system' | 'light' | 'dark'
export type SeasonPreference = 'auto' | Season

const userPreference = useLocalStorage<ThemeMode>('actracker-theme', 'system')
const systemPrefersDark = usePreferredDark()

const resolvedDark = computed(() => {
  if (userPreference.value === 'system') return systemPrefersDark.value
  return userPreference.value === 'dark'
})

// Sync the data-theme attribute on <html> whenever the resolved theme changes
watchEffect(() => {
  const theme = resolvedDark.value ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', theme)
})

// ── Season preference ──

const seasonPreference = useLocalStorage<SeasonPreference>('actracker-season', 'auto')

const resolvedSeason = computed<Season>(() => {
  if (seasonPreference.value === 'auto') return getCurrentSeason()
  return seasonPreference.value
})

// Sync the season-* class on <html> whenever the resolved season changes
watchEffect(() => {
  const el = document.documentElement
  el.classList.remove('season-spring', 'season-summer', 'season-autumn', 'season-winter')
  el.classList.add(`season-${resolvedSeason.value}`)
})

export function useTheme() {
  function setTheme(mode: ThemeMode) {
    userPreference.value = mode
  }

  function toggle() {
    if (userPreference.value === 'system') {
      // If system, flip to the opposite of current resolved
      userPreference.value = resolvedDark.value ? 'light' : 'dark'
    } else if (userPreference.value === 'dark') {
      userPreference.value = 'light'
    } else {
      userPreference.value = 'dark'
    }
  }

  function resetToSystem() {
    userPreference.value = 'system'
  }

  function setSeason(pref: SeasonPreference) {
    seasonPreference.value = pref
  }

  return {
    mode: userPreference,
    isDark: resolvedDark,
    setTheme,
    toggle,
    resetToSystem,
    seasonPreference,
    resolvedSeason,
    setSeason,
  }
}
