import { readSheet, dedupByInternalId, parsePrice, generateSQL, type ImportedItem } from './import-utils'

const furnitureSheets = [
  { sheet: 'Housewares', subcategory: 'housewares' },
  { sheet: 'Miscellaneous', subcategory: 'miscellaneous' },
  { sheet: 'Wall-mounted', subcategory: 'wall-mounted' },
  { sheet: 'Ceiling Decor', subcategory: 'ceiling' },
  { sheet: 'Interior Structures', subcategory: 'interior-structure' },
]

const allItems: ImportedItem[] = []

for (const { sheet, subcategory } of furnitureSheets) {
  const rows = readSheet(sheet)
  const items = dedupByInternalId(
    rows as Record<string, unknown>[],
    'furniture',
    (row) => ({
      subcategory,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      size: row['Size'] ?? null,
      source: row['Source'] ?? null,
      source_notes: row['Source Notes'] ?? null,
      is_diy: row['DIY'] === 'Yes',
      is_customizable: row['Body Customize'] === 'Yes' || row['Pattern Customize'] === 'Yes',
      hha_base: row['HHA Base Points'] ?? null,
      tag: row['Tag'] ?? null,
      is_outdoor: row['Outdoor'] === 'Yes',
      catalog: row['Catalog'] ?? null,
      season_event: row['Season/Event'] !== 'NA' ? row['Season/Event'] : null,
      filename: row['Filename'] ?? null,
    }),
    (row) => {
      const variation = row['Variation']
      if (!variation || variation === 'NA') return null
      return {
        variantId: row['Variant ID'] ?? null,
        variation: variation,
        pattern: row['Pattern'] !== 'NA' ? row['Pattern'] : null,
        color1: row['Color 1'] ?? null,
        color2: row['Color 2'] ?? null,
      }
    }
  )
  allItems.push(...items)
}

console.log(`-- Furniture: ${allItems.length} items`)
console.log(generateSQL(allItems))
