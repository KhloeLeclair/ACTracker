import { readSheet, makeId, generateSQL, type ImportedItem } from './import-utils'

const rows = readSheet('Achievements')
const items: ImportedItem[] = []

for (const row of rows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('achievement', internalId, name)

  const numTiers = parseInt(String(row['Num of Tiers'] ?? '0'), 10) || 0

  // Parse tier requirements and rewards
  const tiers: { requirement: unknown; reward: unknown; modifier: unknown; noun: unknown }[] = []
  for (let i = 1; i <= 6; i++) {
    const req = row[`Tier ${i}`]
    if (req === undefined || req === 'NA') break
    tiers.push({
      requirement: req,
      reward: row[`Tier ${i} Reward`] ?? null,
      modifier: row[`Tier ${i} Modifier`] ?? null,
      noun: row[`Tier ${i} Noun`] ?? null,
    })
  }

  items.push({
    id,
    category: 'achievement',
    name,
    image: null,
    data: {
      internalId: internalId ?? null,
      internalName: row['Internal Name'] ?? null,
      internalCategory: row['Internal Category'] ?? null,
      number: row['#'] ?? null,
      description: row['Achievement Description'] ?? null,
      criteria: row['Achievement Criteria'] ?? null,
      num_tiers: numTiers,
      tiers,
      sequential: row['Sequential'] === 'Yes',
    },
  })
}

console.log(`-- Achievements: ${items.length}`)
console.log(generateSQL(items))
