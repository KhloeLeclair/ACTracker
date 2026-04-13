import { readFileSync, writeFileSync } from 'fs'
import * as XLSX from 'xlsx'

const wb = XLSX.read(readFileSync('Data.xlsx'))
const rows = XLSX.utils.sheet_to_json(wb.Sheets['Seasons and Events']) as Record<string, unknown>[]

interface EventEntry {
  name: string
  displayName: string
  type: string
  dates: Record<string, { nh: string | null; sh: string | null }>
  sortDate: string | null
  dateVariesByYear: boolean
  startTime: string | null
  endTime: string | null
}

const events: EventEntry[] = []

for (const row of rows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  // Collect year-specific dates
  const dates: Record<string, { nh: string | null; sh: string | null }> = {}
  for (const key of Object.keys(row)) {
    const match = key.match(/^(\d{4}) (NH|SH)$/)
    if (match) {
      const year = match[1]
      const hem = match[2].toLowerCase() as 'nh' | 'sh'
      if (!dates[year]) dates[year] = { nh: null, sh: null }
      const val = row[key]
      dates[year][hem] = val && val !== 'NA' ? String(val) : null
    }
  }

  events.push({
    name,
    displayName: String(row['Display Name'] ?? name),
    type: String(row['Type'] ?? ''),
    dates,
    sortDate: row['Sort Date'] ? String(row['Sort Date']) : null,
    dateVariesByYear: row['Date Varies by Year'] === 'Yes',
    startTime: row['Start Time'] && row['Start Time'] !== 'NA' ? String(row['Start Time']) : null,
    endTime: row['End Time'] && row['End Time'] !== 'NA' ? String(row['End Time']) : null,
  })
}

writeFileSync('src/client/lib/events-data.json', JSON.stringify(events, null, 2))
console.log(`Exported ${events.length} events`)
