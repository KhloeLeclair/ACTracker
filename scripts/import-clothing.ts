import { readSheet, dedupByInternalId, parsePrice, generateSQL, type ImportedItem } from './import-utils'

const clothingSheets = [
  { sheet: 'Tops', subcategory: 'tops' },
  { sheet: 'Bottoms', subcategory: 'bottoms' },
  { sheet: 'Dress-Up', subcategory: 'dress-up' },
  { sheet: 'Headwear', subcategory: 'headwear' },
  { sheet: 'Accessories', subcategory: 'accessories' },
  { sheet: 'Socks', subcategory: 'socks' },
  { sheet: 'Shoes', subcategory: 'shoes' },
  { sheet: 'Bags', subcategory: 'bags' },
  { sheet: 'Umbrellas', subcategory: 'umbrellas' },
  { sheet: 'Clothing Other', subcategory: 'other' },
]

const allItems: ImportedItem[] = []

for (const { sheet, subcategory } of clothingSheets) {
  const rows = readSheet(sheet)
  const items = dedupByInternalId(
    rows as Record<string, unknown>[],
    'clothing',
    (row) => ({
      subcategory,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      is_diy: row['DIY'] === 'Yes',
      style1: row['Style 1'] ?? null,
      style2: row['Style 2'] ?? null,
      label_themes: row['Label Themes'] ?? null,
      gender: row['Gender'] ?? null,
      seasonal_availability: row['Seasonal Availability'] ?? null,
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
        color1: row['Color 1'] ?? null,
        color2: row['Color 2'] ?? null,
      }
    }
  )
  allItems.push(...items)
}

console.log(`-- Clothing: ${allItems.length} items`)
console.log(generateSQL(allItems))
