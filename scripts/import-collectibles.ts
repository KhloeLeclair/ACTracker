import { readSheet, makeId, dedupByInternalId, parsePrice, imageKey, generateSQL, type ImportedItem } from './import-utils'

// ── Music (K.K. Songs) ──
const musicRows = readSheet('Music')
const songs: ImportedItem[] = []

for (const row of musicRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue
  // Skip non-collectible entries (Hazure tracks have no sell price)
  if (row['Sell'] === 'NA') continue

  const internalId = row['Internal ID']
  const id = makeId('song', internalId, name)

  songs.push({
    id,
    category: 'song',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      source_notes: row['Source Notes'] ?? null,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      catalog: row['Catalog'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

// ── Gyroids ──
const gyroidRows = readSheet('Gyroids')
const gyroids = dedupByInternalId(
  gyroidRows as Record<string, unknown>[],
  'gyroid',
  (row) => ({
    sell_price: parsePrice(row['Sell']),
    sound_type: row['Sound Type'] ?? null,
    source: row['Source'] ?? null,
    size: row['Size'] ?? null,
    hha_base: row['HHA Base Points'] ?? null,
    catalog: row['Catalog'] ?? null,
  }),
  (row) => {
    const variation = row['Variation']
    if (!variation || variation === 'NA') return null
    return {
      variantId: row['Variant ID'] ?? null,
      variation: variation,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
    }
  }
)

// ── Reactions ──
const reactionRows = readSheet('Reactions')
const reactions: ImportedItem[] = []

for (const row of reactionRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('reaction', internalId, name)

  reactions.push({
    id,
    category: 'reaction',
    name,
    image: imageKey(row['Icon Filename']),
    data: {
      internalId: internalId ?? null,
      number: row['#'] ?? null,
      source: row['Source'] ?? null,
      source_notes: row['Source Notes'] ?? null,
      season_event: row['Season/Event'] !== 'NA' ? row['Season/Event'] : null,
      filename: row['Icon Filename'] ?? null,
    },
  })
}

console.log(`-- Collectibles: ${songs.length} songs, ${gyroids.length} gyroids, ${reactions.length} reactions`)
console.log(generateSQL([...songs, ...gyroids, ...reactions]))
