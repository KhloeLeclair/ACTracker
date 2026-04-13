import { readSheet, makeId, parsePrice, imageKey, generateSQL, type ImportedItem } from './import-utils'

// ── Wallpaper ──
const wallpaperRows = readSheet('Wallpaper')
const wallpapers: ImportedItem[] = []

for (const row of wallpaperRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('wallpaper', internalId, name)

  wallpapers.push({
    id,
    category: 'wallpaper',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      is_diy: row['DIY'] === 'Yes',
      vfx: row['VFX'] === 'Yes',
      vfx_type: row['VFX Type'] !== 'NA' ? row['VFX Type'] : null,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      catalog: row['Catalog'] ?? null,
      window_type: row['Window Type'] ?? null,
      curtain_type: row['Curtain Type'] ?? null,
      ceiling_type: row['Ceiling Type'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

// ── Floors ──
const floorRows = readSheet('Floors')
const floors: ImportedItem[] = []

for (const row of floorRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('flooring', internalId, name)

  floors.push({
    id,
    category: 'flooring',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      is_diy: row['DIY'] === 'Yes',
      vfx: row['VFX'] === 'Yes',
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      catalog: row['Catalog'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

// ── Rugs ──
const rugRows = readSheet('Rugs')
const rugs: ImportedItem[] = []

for (const row of rugRows) {
  const name = String(row['Name'] ?? '')
  if (!name) continue

  const internalId = row['Internal ID']
  const id = makeId('rug', internalId, name)

  rugs.push({
    id,
    category: 'rug',
    name,
    image: imageKey(row['Filename']),
    data: {
      internalId: internalId ?? null,
      buy_price: parsePrice(row['Buy']),
      sell_price: parsePrice(row['Sell']),
      source: row['Source'] ?? null,
      is_diy: row['DIY'] === 'Yes',
      size: row['Size'] ?? null,
      size_category: row['Size Category'] ?? null,
      color1: row['Color 1'] ?? null,
      color2: row['Color 2'] ?? null,
      catalog: row['Catalog'] ?? null,
      filename: row['Filename'] ?? null,
    },
  })
}

console.log(`-- Interior: ${wallpapers.length} wallpapers, ${floors.length} floors, ${rugs.length} rugs`)
console.log(generateSQL([...wallpapers, ...floors, ...rugs]))
