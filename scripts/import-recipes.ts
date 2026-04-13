import { readSheet, makeId, parsePrice, imageKey, generateSQL, type ImportedItem } from './import-utils'

const rows = readSheet('Recipes')
const items: ImportedItem[] = []

for (const row of rows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('recipe', internalId, name)

  // Parse materials (up to 6)
  const materials: { item: string; count: number }[] = []
  for (let i = 1; i <= 6; i++) {
    const mat = row[`Material ${i}`]
    const count = row[`#${i}`]
    if (mat && mat !== 'NA') {
      materials.push({ item: String(mat), count: Number(count) || 1 })
    }
  }

  items.push({
    id,
    category: 'recipe',
    name,
    image: imageKey(
      row['DIY Icon Filename'],
      // DIYRecipeIcon is the recipe category's default so we pass undefined
      // for DIY recipes and let the URL builder prepend it at render time.
      // Cooking recipes live under a different subdir and need an explicit
      // override that's stored in the DB as a qualified path.
      (row['Category'] === 'Savory' || row['Category'] === 'Sweet') ? 'CookingIcon' : undefined,
    ),
    data: {
      internalId: internalId ?? null,
      serialId: row['Serial ID'] ?? null,
      craftedItemInternalId: row['Crafted Item Internal ID'] ?? null,
      materials,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      source_notes: row['Source Notes'] ?? null,
      recipe_category: row['Category'] ?? null,
      recipes_to_unlock: row['Recipes to Unlock'] ?? null,
      season_event: row['Season/Event'] !== 'NA' ? row['Season/Event'] : null,
      card_color: row['Card Color'] ?? null,
      diy_icon_filename: row['DIY Icon Filename'] ?? null,
    },
  })
}

console.log(`-- Recipes: ${items.length}`)
console.log(generateSQL(items))
