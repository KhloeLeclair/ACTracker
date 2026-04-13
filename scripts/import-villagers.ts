import { readSheet, makeId, imageKey, generateSQL, type ImportedItem } from './import-utils'

const rows = readSheet('Villagers')
const items: ImportedItem[] = []

for (const row of rows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  // Villagers don't have Internal ID in the same way, use Unique Entry ID or name
  const uniqueId = row['Unique Entry ID']
  const id = makeId('villager', uniqueId, name)

  const birthday = String(row['Birthday'] ?? '')
  const [birthMonth, birthDay] = birthday.includes('/') ? birthday.split('/').map(Number) : [null, null]

  items.push({
    id,
    category: 'villager',
    name,
    image: imageKey(row['Filename']),
    data: {
      uniqueEntryId: uniqueId ?? null,
      species: row['Species'] ?? null,
      gender: row['Gender'] ?? null,
      personality: row['Personality'] ?? null,
      subtype: row['Subtype'] ?? null,
      hobby: row['Hobby'] ?? null,
      birthday_month: birthMonth,
      birthday_day: birthDay,
      catchphrase: row['Catchphrase'] ?? null,
      favorite_song: row['Favorite Song'] ?? null,
      favorite_saying: row['Favorite Saying'] ?? null,
      style1: row['Style 1'] ?? null,
      style2: row['Style 2'] ?? null,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      filename: row['Filename'] ?? null,
      name_color: row['Name Color'] ?? null,
      bubble_color: row['Bubble Color'] ?? null,
    },
  })
}

console.log(`-- Villagers: ${items.length}`)
console.log(generateSQL(items))
