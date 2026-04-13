import { readFileSync } from 'fs'
import * as XLSX from 'xlsx'

export interface ImportedItem {
  id: string
  category: string
  name: string
  /** Path-only image key (e.g. "MenuIcon/Ins10"). The CDN base and file
   *  extension are appended at render time via `itemImageUrl()` in
   *  src/shared/item-image.ts. */
  image: string | null
  data: Record<string, unknown>
}

let _workbook: XLSX.WorkBook | null = null

export function getWorkbook(): XLSX.WorkBook {
  if (!_workbook) {
    const buf = readFileSync('Data.xlsx')
    _workbook = XLSX.read(buf)
  }
  return _workbook
}

export function readSheet(name: string): Record<string, unknown>[] {
  const wb = getWorkbook()
  const sheet = wb.Sheets[name]
  if (!sheet) throw new Error(`Sheet "${name}" not found. Available: ${wb.SheetNames.join(', ')}`)
  return XLSX.utils.sheet_to_json(sheet)
}

/** Build a path-only image key from a filename, optionally prefixed with a
 *  non-default subdirectory. Callers should pass `undefined` (or omit the
 *  second arg) for items whose subdir matches their category's default in
 *  `src/shared/item-image.ts`'s CATEGORY_SUBDIR map — the URL builder will
 *  prepend the subdir at render time. Pass a `subdir` only when overriding
 *  the category default (e.g. cooking recipes under CookingIcon). */
export function imageKey(filename: unknown, subdir?: string): string | null {
  if (!filename || filename === 'NA' || filename === '') return null
  return subdir ? `${subdir}/${filename}` : String(filename)
}

/** Create a stable slug ID from a name */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Create a unique ID combining category and internal ID or name */
export function makeId(category: string, internalId: unknown, name: string): string {
  if (internalId !== undefined && internalId !== null && internalId !== '' && internalId !== 'NA') {
    return `${category}-${internalId}`
  }
  return `${category}-${slugify(name)}`
}

/** Escape a value for SQL insertion */
export function escapeSQL(val: unknown): string {
  if (val === null || val === undefined) return 'NULL'
  if (typeof val === 'number') return String(val)
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'`
  return `'${String(val).replace(/'/g, "''")}'`
}

/** Generate INSERT SQL for a batch of items */
export function generateSQL(items: ImportedItem[]): string {
  const lines: string[] = []
  for (const item of items) {
    lines.push(
      `INSERT OR REPLACE INTO items (id, category, name, image, data) VALUES (${escapeSQL(item.id)}, ${escapeSQL(item.category)}, ${escapeSQL(item.name)}, ${escapeSQL(item.image)}, ${escapeSQL(item.data)});`
    )
  }
  return lines.join('\n')
}

/** Parse a price value that might be "NFS", "NA", a number, or empty */
export function parsePrice(val: unknown): number | null {
  if (val === undefined || val === null || val === '' || val === 'NA' || val === 'NFS' || val === 'NaN') return null
  const n = typeof val === 'number' ? val : parseInt(String(val), 10)
  return isNaN(n) ? null : n
}

/**
 * Parse critter monthly availability columns.
 * Columns like "NH Jan", "NH Feb"... contain time strings like "8 AM – 5 PM" or "NA".
 * Returns { months: number[], timesByMonth: Record<number, string> }
 */
export function parseAvailability(row: Record<string, unknown>, prefix: 'NH' | 'SH'): {
  months: number[]
  timesByMonth: Record<number, string>
} {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const months: number[] = []
  const timesByMonth: Record<number, string> = {}

  for (let i = 0; i < monthNames.length; i++) {
    const key = `${prefix} ${monthNames[i]}`
    const val = row[key]
    if (val && val !== 'NA') {
      months.push(i + 1)
      timesByMonth[i + 1] = String(val)
    }
  }

  return { months, timesByMonth }
}

/**
 * Dedup rows by Internal ID, collecting variations.
 * Returns one entry per unique Internal ID with variations array in data.
 */
export function dedupByInternalId(
  rows: Record<string, unknown>[],
  category: string,
  buildData: (row: Record<string, unknown>) => Record<string, unknown>,
  buildVariation?: (row: Record<string, unknown>) => Record<string, unknown> | null,
  filenameKey: string = 'Filename',
  // `undefined` means "store a bare filename"; the URL builder prepends the
  // category's default subdir at render time. Pass a string only when the
  // items need a non-default subdir (none of the current callers do).
  imageSubdir?: string,
): ImportedItem[] {
  const map = new Map<string, ImportedItem>()

  for (const row of rows) {
    const name = String(row['Name'] ?? '')
    if (!name) continue

    const internalId = row['Internal ID']
    const id = makeId(category, internalId, name)

    if (!map.has(id)) {
      const data = buildData(row)
      if (internalId !== undefined && internalId !== 'NA') data.internalId = internalId
      map.set(id, {
        id,
        category,
        name,
        image: imageKey(row[filenameKey], imageSubdir),
        data,
      })
    }

    // Add variation if applicable
    if (buildVariation) {
      const variation = buildVariation(row)
      if (variation) {
        const item = map.get(id)!
        if (!item.data.variations) item.data.variations = []
        ;(item.data.variations as Record<string, unknown>[]).push(variation)
      }
    }
  }

  return [...map.values()]
}
