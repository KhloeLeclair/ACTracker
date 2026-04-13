/** Parse a time string like "8 AM – 5 PM" or "4 PM – 9 AM" into hour ranges (0-23) */
export function parseTimeRange(timeStr: string): { start: number; end: number }[] | null {
  if (!timeStr || timeStr === 'NA') return null
  if (timeStr === 'All day') return [{ start: 0, end: 24 }]

  const ranges: { start: number; end: number }[] = []

  // Some entries have multiple ranges separated by "&" or ";"
  const parts = timeStr.split(/\s*[;&]\s*/)

  for (const part of parts) {
    const match = part.match(/(\d{1,2})\s*(AM|PM)\s*[–-]\s*(\d{1,2})\s*(AM|PM)/i)
    if (!match) continue

    let startHour = parseInt(match[1], 10)
    const startPeriod = match[2].toUpperCase()
    let endHour = parseInt(match[3], 10)
    const endPeriod = match[4].toUpperCase()

    // Convert to 24h
    if (startPeriod === 'AM' && startHour === 12) startHour = 0
    else if (startPeriod === 'PM' && startHour !== 12) startHour += 12

    if (endPeriod === 'AM' && endHour === 12) endHour = 0
    else if (endPeriod === 'PM' && endHour !== 12) endHour += 12

    ranges.push({ start: startHour, end: endHour })
  }

  return ranges.length > 0 ? ranges : null
}

/** Check if the current time falls within any of the given ranges */
export function isAvailableAtHour(ranges: { start: number; end: number }[] | null, hour: number): boolean {
  if (!ranges) return false
  for (const { start, end } of ranges) {
    if (start <= end) {
      // Normal range (e.g. 8-17)
      if (hour >= start && hour < end) return true
    } else {
      // Wrapping range (e.g. 16-9 means 4PM to 9AM)
      if (hour >= start || hour < end) return true
    }
  }
  return false
}

/** Check if available right now */
export function isAvailableNow(ranges: { start: number; end: number }[] | null): boolean {
  if (!ranges) return false
  return isAvailableAtHour(ranges, new Date().getHours())
}

/** Format a time range for display as a short label */
export function formatTimeShort(timeStr: string): string {
  if (timeStr === 'All day') return 'All day'
  // Already in a readable format, just return it
  return timeStr
}

/** Generate the 24 hour slots for a timeline bar */
export function getTimelineSlots(ranges: { start: number; end: number }[] | null): boolean[] {
  const slots = new Array(24).fill(false)
  if (!ranges) return slots
  for (let h = 0; h < 24; h++) {
    slots[h] = isAvailableAtHour(ranges, h)
  }
  return slots
}
