import { readSheet, makeId, parsePrice, imageKey, generateSQL, type ImportedItem } from './import-utils'

// ── Fossils ──
const fossilRows = readSheet('Fossils')
const fossils: ImportedItem[] = []

for (const row of fossilRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('fossil', internalId, name)

  fossils.push({
    id,
    category: 'fossil',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      sell_price: parsePrice(row['Sell']),
      fossil_group: row['Fossil Group'] ?? null,
      museum_room: row['Museum'] ?? null,
      size: row['Size'] ?? null,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

// ── Art ──
// Dedup by name — genuine and fake versions share the same name but different Internal IDs.
// We keep the genuine version's ID and mark has_fake if a fake row exists.
const artRows = readSheet('Artwork')
const artMap = new Map<string, ImportedItem>()

for (const row of artRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const genuine = row['Genuine']
  const nameKey = name.toLowerCase()

  // Only create the item from the genuine row
  if (genuine === 'No') {
    // Mark has_fake on the existing genuine entry
    const existing = artMap.get(nameKey)
    if (existing) existing.data.has_fake = true
    continue
  }

  const id = makeId('art', internalId, name)

  if (!artMap.has(nameKey)) {
    artMap.set(nameKey, {
      id,
      category: 'art',
      name,
      image: imageKey(row['Filename']),
      data: {
        internalId: internalId ?? null,
        art_type: row['Category'] === 'Wall-mounted' ? 'painting' : 'sculpture',
        buy_price: parsePrice(row['Buy']),
        sell_price: parsePrice(row['Sell']),
        real_title: row['Real Artwork Title'] ?? null,
        artist: row['Artist'] ?? null,
        has_fake: false,
        size: row['Size'] ?? null,
        tag: row['Tag'] ?? null,
        hha_base: row['HHA Base Points'] ?? null,
        filename: row['Filename'] ?? null,
      },
    })
  }

  // If this row is the fake version, mark has_fake
  if (genuine === 'No') {
    artMap.get(id)!.data.has_fake = true
  }
}

const art = [...artMap.values()]

console.log(`-- Museum: ${fossils.length} fossils, ${art.length} art pieces`)
console.log(generateSQL([...fossils, ...art]))
