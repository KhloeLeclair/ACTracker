/**
 * Seed script — populates the items table with representative fake data.
 * Run via: wrangler d1 execute actracker-db --local --file=src/server/db/seed.sql
 *
 * This file generates the SQL. To create the seed file, run:
 *   npx tsx src/server/db/seed.ts > src/server/db/seed.sql
 */

interface SeedItem {
  id: string
  category: string
  name: string
  image: string | null
  data: Record<string, unknown> | null
}

const items: SeedItem[] = []

function add(category: string, entries: Array<{ id: string; name: string; data?: Record<string, unknown> }>) {
  for (const e of entries) {
    items.push({
      id: e.id,
      category,
      name: e.name,
      image: null,
      data: e.data ?? null,
    })
  }
}

// ── Villagers (sample of 20) ──
add('villager', [
  { id: 'raymond', name: 'Raymond', data: { species: 'Cat', personality: 'Smug' } },
  { id: 'marshal', name: 'Marshal', data: { species: 'Squirrel', personality: 'Smug' } },
  { id: 'ankha', name: 'Ankha', data: { species: 'Cat', personality: 'Snooty' } },
  { id: 'bob', name: 'Bob', data: { species: 'Cat', personality: 'Lazy' } },
  { id: 'merengue', name: 'Merengue', data: { species: 'Rhino', personality: 'Normal' } },
  { id: 'fauna', name: 'Fauna', data: { species: 'Deer', personality: 'Normal' } },
  { id: 'sherb', name: 'Sherb', data: { species: 'Goat', personality: 'Lazy' } },
  { id: 'judy', name: 'Judy', data: { species: 'Bear cub', personality: 'Snooty' } },
  { id: 'dom', name: 'Dom', data: { species: 'Sheep', personality: 'Jock' } },
  { id: 'audie', name: 'Audie', data: { species: 'Wolf', personality: 'Peppy' } },
  { id: 'zucker', name: 'Zucker', data: { species: 'Octopus', personality: 'Lazy' } },
  { id: 'coco', name: 'Coco', data: { species: 'Rabbit', personality: 'Normal' } },
  { id: 'molly', name: 'Molly', data: { species: 'Duck', personality: 'Normal' } },
  { id: 'stitches', name: 'Stitches', data: { species: 'Bear cub', personality: 'Lazy' } },
  { id: 'marina', name: 'Marina', data: { species: 'Octopus', personality: 'Normal' } },
  { id: 'ketchup', name: 'Ketchup', data: { species: 'Duck', personality: 'Peppy' } },
  { id: 'lucky', name: 'Lucky', data: { species: 'Dog', personality: 'Lazy' } },
  { id: 'diana', name: 'Diana', data: { species: 'Deer', personality: 'Snooty' } },
  { id: 'roald', name: 'Roald', data: { species: 'Penguin', personality: 'Jock' } },
  { id: 'tangy', name: 'Tangy', data: { species: 'Cat', personality: 'Peppy' } },
])

// ── Bugs (sample of 15) ──
add('bug', [
  { id: 'common-butterfly', name: 'Common Butterfly', data: { number: 1, location: 'Flying', rarity: 'Common', sell_price: 160, north_months: [1,2,3,4,5,6,9,10,11,12] } },
  { id: 'yellow-butterfly', name: 'Yellow Butterfly', data: { number: 2, location: 'Flying', rarity: 'Common', sell_price: 160, north_months: [3,4,5,6,9,10] } },
  { id: 'tiger-butterfly', name: 'Tiger Butterfly', data: { number: 3, location: 'Flying', rarity: 'Uncommon', sell_price: 240, north_months: [3,4,5,6,7,8,9] } },
  { id: 'peacock-butterfly', name: 'Peacock Butterfly', data: { number: 4, location: 'Flying by hybrid flowers', rarity: 'Uncommon', sell_price: 2500, north_months: [3,4,5,6] } },
  { id: 'monarch-butterfly', name: 'Monarch Butterfly', data: { number: 5, location: 'Flying', rarity: 'Common', sell_price: 140, north_months: [9,10,11] } },
  { id: 'emperor-butterfly', name: 'Emperor Butterfly', data: { number: 6, location: 'Flying', rarity: 'Uncommon', sell_price: 4000, north_months: [1,2,3,6,7,8,9,12] } },
  { id: 'agrias-butterfly', name: 'Agrias Butterfly', data: { number: 7, location: 'Flying', rarity: 'Uncommon', sell_price: 3000, north_months: [4,5,6,7,8,9] } },
  { id: 'ladybug', name: 'Ladybug', data: { number: 11, location: 'On flowers', rarity: 'Common', sell_price: 200, north_months: [3,4,5,6,10] } },
  { id: 'mantis', name: 'Mantis', data: { number: 15, location: 'On flowers', rarity: 'Common', sell_price: 430, north_months: [3,4,5,6,7,8,9,10,11] } },
  { id: 'orchid-mantis', name: 'Orchid Mantis', data: { number: 16, location: 'On white flowers', rarity: 'Uncommon', sell_price: 2400, north_months: [3,4,5,6,7,8,9,10,11] } },
  { id: 'honeybee', name: 'Honeybee', data: { number: 17, location: 'On flowers', rarity: 'Common', sell_price: 200, north_months: [3,4,5,6,7] } },
  { id: 'atlas-moth', name: 'Atlas Moth', data: { number: 30, location: 'On trees', rarity: 'Uncommon', sell_price: 3000, north_months: [4,5,6,7,8,9] } },
  { id: 'firefly', name: 'Firefly', data: { number: 32, location: 'Flying', rarity: 'Common', sell_price: 300, north_months: [6] } },
  { id: 'scorpion', name: 'Scorpion', data: { number: 79, location: 'On ground', rarity: 'Rare', sell_price: 8000, north_months: [5,6,7,8,9,10] } },
  { id: 'tarantula', name: 'Tarantula', data: { number: 80, location: 'On ground', rarity: 'Rare', sell_price: 8000, north_months: [1,2,3,4,11,12] } },
])

// ── Fish (sample of 15) ──
add('fish', [
  { id: 'bitterling', name: 'Bitterling', data: { number: 1, location: 'River', shadow_size: 'Tiny', sell_price: 900, north_months: [1,2,3,11,12] } },
  { id: 'pale-chub', name: 'Pale Chub', data: { number: 2, location: 'River', shadow_size: 'Tiny', sell_price: 200, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'crucian-carp', name: 'Crucian Carp', data: { number: 3, location: 'River', shadow_size: 'Small', sell_price: 160, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'koi', name: 'Koi', data: { number: 6, location: 'Pond', shadow_size: 'Medium', sell_price: 4000, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'goldfish', name: 'Goldfish', data: { number: 7, location: 'Pond', shadow_size: 'Tiny', sell_price: 1300, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'coelacanth', name: 'Coelacanth', data: { number: 80, location: 'Sea (rain)', shadow_size: 'Largest', sell_price: 15000, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'oarfish', name: 'Oarfish', data: { number: 76, location: 'Sea', shadow_size: 'Largest', sell_price: 9000, north_months: [1,2,3,4,5,12] } },
  { id: 'great-white-shark', name: 'Great White Shark', data: { number: 72, location: 'Sea', shadow_size: 'Largest (fin)', sell_price: 15000, north_months: [6,7,8,9] } },
  { id: 'whale-shark', name: 'Whale Shark', data: { number: 73, location: 'Sea', shadow_size: 'Largest (fin)', sell_price: 13000, north_months: [6,7,8,9] } },
  { id: 'sea-bass', name: 'Sea Bass', data: { number: 56, location: 'Sea', shadow_size: 'Large', sell_price: 400, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'red-snapper', name: 'Red Snapper', data: { number: 57, location: 'Sea', shadow_size: 'Large', sell_price: 3000, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'squid', name: 'Squid', data: { number: 62, location: 'Sea', shadow_size: 'Medium', sell_price: 500, north_months: [1,2,3,4,5,6,7,8,12] } },
  { id: 'surgeonfish', name: 'Surgeonfish', data: { number: 60, location: 'Sea', shadow_size: 'Small', sell_price: 1000, north_months: [4,5,6,7,8,9] } },
  { id: 'clownfish', name: 'Clownfish', data: { number: 59, location: 'Sea', shadow_size: 'Tiny', sell_price: 650, north_months: [4,5,6,7,8,9] } },
  { id: 'stringfish', name: 'Stringfish', data: { number: 18, location: 'River (clifftop)', shadow_size: 'Largest', sell_price: 15000, north_months: [1,2,3,12] } },
])

// ── Sea Creatures (sample of 10) ──
add('sea_creature', [
  { id: 'seaweed', name: 'Seaweed', data: { number: 1, shadow_size: 'Large', sell_price: 600, north_months: [1,2,3,4,5,6,7,10,11,12] } },
  { id: 'sea-grapes', name: 'Sea Grapes', data: { number: 2, shadow_size: 'Small', sell_price: 900, north_months: [6,7,8,9] } },
  { id: 'sea-cucumber', name: 'Sea Cucumber', data: { number: 3, shadow_size: 'Medium', sell_price: 500, north_months: [1,2,3,4,11,12] } },
  { id: 'sea-pig', name: 'Sea Pig', data: { number: 4, shadow_size: 'Small', sell_price: 10000, north_months: [1,2,11,12] } },
  { id: 'sea-star', name: 'Sea Star', data: { number: 5, shadow_size: 'Small', sell_price: 500, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'pearl-oyster', name: 'Pearl Oyster', data: { number: 10, shadow_size: 'Small', sell_price: 2800, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'scallop', name: 'Scallop', data: { number: 11, shadow_size: 'Medium', sell_price: 1200, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'octopus', name: 'Octopus', data: { number: 30, shadow_size: 'Medium', sell_price: 1200, north_months: [1,2,3,4,5,6,7,8,9,10,11,12] } },
  { id: 'giant-isopod', name: 'Giant Isopod', data: { number: 33, shadow_size: 'Medium', sell_price: 12000, north_months: [7,8,9,10] } },
  { id: 'vampire-squid', name: 'Vampire Squid', data: { number: 38, shadow_size: 'Large', sell_price: 10000, north_months: [5,6,7,8] } },
])

// ── Fossils (sample of 15) ──
add('fossil', [
  { id: 'amber', name: 'Amber', data: { group: null, sell_price: 1200 } },
  { id: 'ammonite', name: 'Ammonite', data: { group: null, sell_price: 1100 } },
  { id: 'trilobite', name: 'Trilobite', data: { group: null, sell_price: 1300 } },
  { id: 'anomalocaris', name: 'Anomalocaris', data: { group: null, sell_price: 1500 } },
  { id: 't-rex-skull', name: 'T. Rex Skull', data: { group: 'T. Rex', sell_price: 6000 } },
  { id: 't-rex-torso', name: 'T. Rex Torso', data: { group: 'T. Rex', sell_price: 5500 } },
  { id: 't-rex-tail', name: 'T. Rex Tail', data: { group: 'T. Rex', sell_price: 5000 } },
  { id: 'stego-skull', name: 'Stego Skull', data: { group: 'Stegosaurus', sell_price: 5000 } },
  { id: 'stego-torso', name: 'Stego Torso', data: { group: 'Stegosaurus', sell_price: 4500 } },
  { id: 'stego-tail', name: 'Stego Tail', data: { group: 'Stegosaurus', sell_price: 4000 } },
  { id: 'ptera-body', name: 'Ptera Body', data: { group: 'Pteranodon', sell_price: 4000 } },
  { id: 'ptera-left-wing', name: 'Ptera Left Wing', data: { group: 'Pteranodon', sell_price: 4500 } },
  { id: 'ptera-right-wing', name: 'Ptera Right Wing', data: { group: 'Pteranodon', sell_price: 4500 } },
  { id: 'dimetrodon-skull', name: 'Dimetrodon Skull', data: { group: 'Dimetrodon', sell_price: 5500 } },
  { id: 'dimetrodon-torso', name: 'Dimetrodon Torso', data: { group: 'Dimetrodon', sell_price: 5000 } },
])

// ── Art (sample of 10) ──
add('art', [
  { id: 'academic-painting', name: 'Academic Painting', data: { art_type: 'painting', has_fake: true, real_name: 'Vitruvian Man' } },
  { id: 'amazing-painting', name: 'Amazing Painting', data: { art_type: 'painting', has_fake: true, real_name: 'The Night Watch' } },
  { id: 'basic-painting', name: 'Basic Painting', data: { art_type: 'painting', has_fake: false, real_name: "Boy's Day" } },
  { id: 'calm-painting', name: 'Calm Painting', data: { art_type: 'painting', has_fake: true, real_name: 'A Sunday Afternoon' } },
  { id: 'common-painting', name: 'Common Painting', data: { art_type: 'painting', has_fake: true, real_name: 'The Gleaners' } },
  { id: 'beautiful-statue', name: 'Beautiful Statue', data: { art_type: 'sculpture', has_fake: true, real_name: 'Venus de Milo' } },
  { id: 'familiar-statue', name: 'Familiar Statue', data: { art_type: 'sculpture', has_fake: true, real_name: 'The Thinker' } },
  { id: 'gallant-statue', name: 'Gallant Statue', data: { art_type: 'sculpture', has_fake: true, real_name: 'David' } },
  { id: 'great-statue', name: 'Great Statue', data: { art_type: 'sculpture', has_fake: false, real_name: 'Kamehameha I' } },
  { id: 'rock-head-statue', name: 'Rock-Head Statue', data: { art_type: 'sculpture', has_fake: true, real_name: 'Olmec Head' } },
])

// ── K.K. Songs (sample of 15) ──
add('song', [
  { id: 'kk-bubblegum', name: 'Bubblegum K.K.' },
  { id: 'kk-cafe', name: 'K.K. Café' },
  { id: 'kk-cruisin', name: "Cruisin'" },
  { id: 'kk-disco', name: 'K.K. Disco' },
  { id: 'kk-folk', name: 'K.K. Folk' },
  { id: 'kk-house', name: 'K.K. House' },
  { id: 'kk-jazz', name: 'K.K. Jazz' },
  { id: 'kk-love-song', name: 'K.K. Love Song' },
  { id: 'kk-metal', name: 'K.K. Metal' },
  { id: 'kk-reggae', name: 'K.K. Reggae' },
  { id: 'kk-rider', name: 'Go K.K. Rider!' },
  { id: 'kk-rock', name: 'K.K. Rock' },
  { id: 'kk-steppe', name: 'K.K. Steppe' },
  { id: 'kk-technopop', name: 'K.K. Technopop' },
  { id: 'stale-cupcakes', name: 'Stale Cupcakes' },
])

// ── DIY Recipes (sample of 15) ──
add('recipe', [
  { id: 'wooden-table', name: 'Wooden Table', data: { materials: [{ item: 'Wood', count: 15 }] } },
  { id: 'ironwood-dresser', name: 'Ironwood Dresser', data: { materials: [{ item: 'Wood', count: 7 }, { item: 'Iron Nugget', count: 4 }] } },
  { id: 'iron-garden-bench', name: 'Iron Garden Bench', data: { materials: [{ item: 'Iron Nugget', count: 8 }] } },
  { id: 'golden-watering-can', name: 'Golden Watering Can', data: { materials: [{ item: 'Watering Can', count: 1 }, { item: 'Gold Nugget', count: 1 }] } },
  { id: 'cherry-blossom-pochette', name: 'Cherry-Blossom Pochette', data: { materials: [{ item: 'Cherry-Blossom Petal', count: 6 }] } },
  { id: 'nova-light', name: 'Nova Light', data: { materials: [{ item: 'Star Fragment', count: 5 }] } },
  { id: 'crescent-moon-chair', name: 'Crescent-Moon Chair', data: { materials: [{ item: 'Star Fragment', count: 7 }, { item: 'Large Star Fragment', count: 1 }] } },
  { id: 'log-bench', name: 'Log Bench', data: { materials: [{ item: 'Hardwood', count: 5 }] } },
  { id: 'shell-fountain', name: 'Shell Fountain', data: { materials: [{ item: 'Giant Clam', count: 5 }, { item: 'Stone', count: 3 }] } },
  { id: 'bamboo-speaker', name: 'Bamboo Speaker', data: { materials: [{ item: 'Bamboo Piece', count: 3 }, { item: 'Iron Nugget', count: 1 }] } },
  { id: 'stone-lion-dog', name: 'Stone Lion-Dog', data: { materials: [{ item: 'Stone', count: 24 }] } },
  { id: 'tiny-library', name: 'Tiny Library', data: { materials: [{ item: 'Book', count: 3 }, { item: 'Wood', count: 5 }] } },
  { id: 'western-style-stone', name: 'Western-Style Stone', data: { materials: [{ item: 'Stone', count: 30 }] } },
  { id: 'cutting-board', name: 'Cutting Board', data: { materials: [{ item: 'Hardwood', count: 2 }, { item: 'Iron Nugget', count: 1 }] } },
  { id: 'garden-wagon', name: 'Garden Wagon', data: { materials: [{ item: 'White Hyacinths', count: 3 }, { item: 'Red Cosmos', count: 3 }, { item: 'Yellow Roses', count: 3 }, { item: 'Wood', count: 8 }, { item: 'Iron Nugget', count: 2 }] } },
])

// ── Gyroids (sample of 10) ──
add('gyroid', [
  { id: 'arfoid', name: 'Arfoid', data: { sound: 'drum' } },
  { id: 'bendoid', name: 'Bendoid', data: { sound: 'melody' } },
  { id: 'bloopoid', name: 'Bloopoid', data: { sound: 'melody' } },
  { id: 'boioingoid', name: 'Boioingoid', data: { sound: 'hi-hat' } },
  { id: 'brewstoid', name: 'Brewstoid', data: { sound: 'snare' } },
  { id: 'bubbloid', name: 'Bubbloid', data: { sound: 'melody' } },
  { id: 'clatteroid', name: 'Clatteroid', data: { sound: 'crash' } },
  { id: 'crumploid', name: 'Crumploid', data: { sound: 'kick' } },
  { id: 'flutteroid', name: 'Flutteroid', data: { sound: 'melody' } },
  { id: 'jingloid', name: 'Jingloid', data: { sound: 'melody' } },
])

// ── Reactions (sample of 10) ──
add('reaction', [
  { id: 'happiness', name: 'Happiness', data: { source: 'Default' } },
  { id: 'laughter', name: 'Laughter', data: { source: 'Peppy villager' } },
  { id: 'sadness', name: 'Sadness', data: { source: 'Default' } },
  { id: 'surprise', name: 'Surprise', data: { source: 'Default' } },
  { id: 'love', name: 'Love', data: { source: 'Normal villager' } },
  { id: 'glee', name: 'Glee', data: { source: 'Peppy villager' } },
  { id: 'sleepy', name: 'Sleepy', data: { source: 'Lazy villager' } },
  { id: 'aggravation', name: 'Aggravation', data: { source: 'Cranky villager' } },
  { id: 'mistaken', name: 'Mistaken', data: { source: 'Snooty villager' } },
  { id: 'flourish', name: 'Flourish', data: { source: 'Smug villager' } },
])

// ── Furniture (sample of 10) ──
add('furniture', [
  { id: 'ironwood-kitchenette', name: 'Ironwood Kitchenette', data: { buy_price: null, sell_price: 7200 } },
  { id: 'antique-bed', name: 'Antique Bed', data: { buy_price: 33000, sell_price: 8250 } },
  { id: 'imperial-bed', name: 'Imperial Bed', data: { buy_price: 24000, sell_price: 6000 } },
  { id: 'rattan-armchair', name: 'Rattan Armchair', data: { buy_price: 3100, sell_price: 775 } },
  { id: 'simple-panel', name: 'Simple Panel', data: { buy_price: 810, sell_price: 202 } },
  { id: 'grand-piano', name: 'Grand Piano', data: { buy_price: 260000, sell_price: 65000 } },
  { id: 'lucky-cat', name: 'Lucky Cat', data: { buy_price: null, sell_price: 1500 } },
  { id: 'soft-serve-lamp', name: 'Soft-Serve Lamp', data: { buy_price: 3000, sell_price: 750 } },
  { id: 'nova-light-item', name: 'Nova Light', data: { buy_price: null, sell_price: 4750 } },
  { id: 'moon', name: 'Moon', data: { buy_price: null, sell_price: 12500 } },
])

// ── Flowers (sample of 10) ──
add('flower', [
  { id: 'red-rose', name: 'Red Rose', data: { species: 'Rose', color: 'Red', is_hybrid: false } },
  { id: 'white-rose', name: 'White Rose', data: { species: 'Rose', color: 'White', is_hybrid: false } },
  { id: 'yellow-rose', name: 'Yellow Rose', data: { species: 'Rose', color: 'Yellow', is_hybrid: false } },
  { id: 'blue-rose', name: 'Blue Rose', data: { species: 'Rose', color: 'Blue', is_hybrid: true } },
  { id: 'gold-rose', name: 'Gold Rose', data: { species: 'Rose', color: 'Gold', is_hybrid: true } },
  { id: 'red-tulip', name: 'Red Tulip', data: { species: 'Tulip', color: 'Red', is_hybrid: false } },
  { id: 'purple-tulip', name: 'Purple Tulip', data: { species: 'Tulip', color: 'Purple', is_hybrid: true } },
  { id: 'green-mum', name: 'Green Mum', data: { species: 'Mum', color: 'Green', is_hybrid: true } },
  { id: 'purple-hyacinth', name: 'Purple Hyacinth', data: { species: 'Hyacinth', color: 'Purple', is_hybrid: true } },
  { id: 'lily-of-the-valley', name: 'Lily of the Valley', data: { species: 'Lily of the Valley', color: 'White', is_hybrid: false } },
])

// ── Generate SQL ──
function escapeSQL(val: unknown): string {
  if (val === null || val === undefined) return 'NULL'
  if (typeof val === 'number') return String(val)
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'`
  return `'${String(val).replace(/'/g, "''")}'`
}

console.log('-- ACTracker seed data')
console.log('-- Generated by src/server/db/seed.ts')
console.log('')
console.log('DELETE FROM items;')
console.log('')

for (const item of items) {
  console.log(`INSERT INTO items (id, category, name, image, data) VALUES (${escapeSQL(item.id)}, ${escapeSQL(item.category)}, ${escapeSQL(item.name)}, ${escapeSQL(item.image)}, ${escapeSQL(item.data)});`)
}

console.log('')
console.log(`-- Total: ${items.length} items`)
