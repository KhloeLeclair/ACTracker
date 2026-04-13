import { readSheet, makeId, dedupByInternalId, parsePrice, imageKey, generateSQL, type ImportedItem } from './import-utils'

// ── Photos ──
const photoRows = readSheet('Photos')
const photos = dedupByInternalId(
  photoRows as Record<string, unknown>[],
  'photo',
  (row) => ({
    sell_price: parsePrice(row['Sell']),
    source: row['Source'] ?? null,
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

// ── Posters ──
const posterRows = readSheet('Posters')
const posters: ImportedItem[] = []

for (const row of posterRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('poster', internalId, name)

  posters.push({
    id,
    category: 'poster',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      catalog: row['Catalog'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

// ── Tools/Goods ──
const toolRows = readSheet('ToolsGoods')
const tools = dedupByInternalId(
  toolRows as Record<string, unknown>[],
  'tool',
  (row) => ({
    buy_price: parsePrice(row['Buy']),
    sell_price: parsePrice(row['Sell']),
    uses: row['Uses'] ?? null,
    source: row['Source'] ?? null,
    is_diy: row['DIY'] === 'Yes',
    set: row['Set'] ?? null,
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

// ── Fencing ──
const fencingRows = readSheet('Fencing')
const fencing = dedupByInternalId(
  fencingRows as Record<string, unknown>[],
  'tool',
  (row) => ({
    subcategory: 'fencing',
    sell_price: parsePrice(row['Sell']),
    source: row['Source'] ?? null,
    is_diy: row['DIY'] === 'Yes',
    catalog: row['Catalog'] ?? null,
  }),
  (row) => {
    const variation = row['Variation']
    if (!variation || variation === 'NA') return null
    return {
      variantId: row['Variant ID'] ?? null,
      variation: variation,
    }
  }
)

console.log(`-- Misc: ${photos.length} photos, ${posters.length} posters, ${tools.length} tools, ${fencing.length} fencing`)
console.log(generateSQL([...photos, ...posters, ...tools, ...fencing]))
