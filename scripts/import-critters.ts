import { readSheet, makeId, parsePrice, parseAvailability, imageKey, generateSQL, type ImportedItem } from './import-utils'

function importCritterSheet(sheetName: string, category: string): ImportedItem[] {
  const rows = readSheet(sheetName)
  const items: ImportedItem[] = []

  for (const row of rows) {
    const name = String(row['Name'] ?? '')
    if (!name) continue

    const internalId = row['Internal ID']
    const id = makeId(category, internalId, name)

    const north = parseAvailability(row as Record<string, unknown>, 'NH')
    const south = parseAvailability(row as Record<string, unknown>, 'SH')

    const data: Record<string, unknown> = {
      internalId: internalId ?? null,
      number: row['#'] ?? null,
      sell_price: parsePrice(row['Sell']),
      location: row['Where/How'] ?? null,
      north_months: north.months,
      north_times: north.timesByMonth,
      south_months: south.months,
      south_times: south.timesByMonth,
      spawn_rates: row['Spawn Rates'] ?? null,
      total_catches_to_unlock: row['Total Catches to Unlock'] ?? null,
      icon_filename: row['Icon Filename'] ?? null,
      critterpedia_filename: row['Critterpedia Filename'] ?? null,
      furniture_filename: row['Furniture Filename'] ?? null,
    }

    // Category-specific fields
    if (category === 'fish') {
      data.shadow = row['Shadow'] ?? null
      data.catch_difficulty = row['Catch Difficulty'] ?? null
      data.vision = row['Vision'] ?? null
    } else if (category === 'sea_creature') {
      data.shadow = row['Shadow'] ?? null
      data.movement_speed = row['Movement Speed'] ?? null
    } else if (category === 'bug') {
      data.weather = row['Weather'] ?? null
    }

    items.push({ id, category, name, image: imageKey(row['Icon Filename']), data })
  }

  return items
}

const bugs = importCritterSheet('Insects', 'bug')
const fish = importCritterSheet('Fish', 'fish')
const seaCreatures = importCritterSheet('Sea Creatures', 'sea_creature')

const all = [...bugs, ...fish, ...seaCreatures]

console.log(`-- Critters: ${bugs.length} bugs, ${fish.length} fish, ${seaCreatures.length} sea creatures`)
console.log(generateSQL(all))
