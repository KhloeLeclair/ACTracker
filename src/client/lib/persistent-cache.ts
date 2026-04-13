// Tiny localStorage wrapper for caching API responses that rarely change.
// Stores a single JSON blob per key with a version/expiry envelope; on read,
// returns null if the entry is missing, stale, or from a different version.

const PREFIX = 'actracker-cache:'

interface Envelope<T> {
  v: number
  exp: number // epoch ms; 0 = no expiry
  data: T
}

export function readCache<T>(key: string, version: number): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const env = JSON.parse(raw) as Envelope<T>
    if (env.v !== version) return null
    if (env.exp > 0 && Date.now() > env.exp) return null
    return env.data
  } catch {
    return null
  }
}

export function writeCache<T>(key: string, version: number, data: T, ttlMs = 0): void {
  try {
    const env: Envelope<T> = {
      v: version,
      exp: ttlMs > 0 ? Date.now() + ttlMs : 0,
      data,
    }
    localStorage.setItem(PREFIX + key, JSON.stringify(env))
  } catch {
    // Quota exceeded or storage unavailable — cache is best-effort.
  }
}

export function clearCache(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // ignore
  }
}
