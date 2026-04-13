/**
 * AC:NH Save File Import
 *
 * Uses tsacnhsaves library for decryption and parsing,
 * then maps to our database items.
 */

import {
  loadHorizonSave,
  getKnownRecipes,
  getLearnedReactions,
  getDonatedItemIds,
  getCataloguedItems,
  type HorizonSaveData,
  type PlayerData,
} from 'tsacnhsaves'
import { readPattern, serializePattern } from '@/lib/pattern-renderer'

export { type HorizonSaveData, type PlayerData }

export interface IslandMetadata {
  name: string
  hemisphere: 'north' | 'south'
  nativeFruit: string | null
  weatherSeed: number
  flagPattern: string | null // serialized PatternData for client-side rendering
}

export interface TurnipImport {
  /** ISO date (YYYY-MM-DD) of the Sunday starting the week the save was on. */
  weekStart: string
  /** Daisy Mae's Sunday buy price, or null if no buy this week. */
  buyPrice: number | null
  /** Length-12 sell prices, Mon AM..Sat PM. Null = slot not yet observed. */
  sellPrices: (number | null)[]
  /** Current pattern from the save (always known when a save is present). */
  pattern: 0 | 1 | 2 | 3
}

export interface ImportResult {
  save: HorizonSaveData
  player: PlayerData
  island: IslandMetadata
  villagerCount: number
  museumCount: number
  recipeCount: number
  reactionCount: number
  achievementCount: number
  catalogCount: number
  turnips: TurnipImport
}

const FRUIT_NAMES: Record<number, string> = {
  2213: 'apple',
  2214: 'orange',
  2285: 'pear',
  2286: 'peach',
  2287: 'cherry',
  2288: 'coconut',
}

// ── File reading ──

/** Recursively read files from a dropped directory */
async function readDirectoryEntries(entry: FileSystemDirectoryEntry): Promise<Map<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    const reader = entry.createReader()
    const allFiles: Promise<Map<string, Uint8Array>>[] = []

    function readBatch() {
      reader.readEntries(async (entries) => {
        if (entries.length === 0) {
          const maps = await Promise.all(allFiles)
          const merged = new Map<string, Uint8Array>()
          for (const m of maps) for (const [k, v] of m) merged.set(k, v)
          resolve(merged)
          return
        }

        for (const e of entries) {
          if (e.isFile) {
            allFiles.push(
              new Promise<Map<string, Uint8Array>>((res, rej) => {
                (e as FileSystemFileEntry).file(
                  async (f) => {
                    const buf = new Uint8Array(await f.arrayBuffer())
                    const path = e.fullPath.replace(/^\//, '')
                    res(new Map([[path, buf]]))
                  },
                  rej
                )
              })
            )
          } else if (e.isDirectory) {
            allFiles.push(readDirectoryEntries(e as FileSystemDirectoryEntry))
          }
        }
        readBatch()
      }, reject)
    }
    readBatch()
  })
}

/** Collect files from drag-and-drop as a Map for tsacnhsaves */
export async function collectFilesFromDrop(dataTransfer: DataTransfer): Promise<Map<string, Uint8Array>> {
  const fileMap = new Map<string, Uint8Array>()

  const items = dataTransfer.items
  for (let i = 0; i < items.length; i++) {
    const entry = items[i].webkitGetAsEntry?.()
    if (!entry) continue

    if (entry.isDirectory) {
      const dirFiles = await readDirectoryEntries(entry as FileSystemDirectoryEntry)
      for (const [k, v] of dirFiles) fileMap.set(k, v)
    } else if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject)
      })
      const buf = new Uint8Array(await file.arrayBuffer())
      fileMap.set(entry.fullPath.replace(/^\//, ''), buf)
    }
  }

  return normalizeFileMap(fileMap)
}

/** Collect files from folder picker input */
export async function collectFilesFromInput(fileList: FileList): Promise<Map<string, Uint8Array>> {
  const fileMap = new Map<string, Uint8Array>()
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i]
    const path = file.webkitRelativePath || file.name
    const buf = new Uint8Array(await file.arrayBuffer())
    fileMap.set(path, buf)
  }
  return normalizeFileMap(fileMap)
}

/** Normalize file paths for tsacnhsaves — it expects paths like "main.dat", "Villager0/personal.dat" */
function normalizeFileMap(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  const normalized = new Map<string, Uint8Array>()

  for (const [rawPath, data] of files) {
    // Strip leading directory (the save folder name)
    const parts = rawPath.replace(/\\/g, '/').split('/')
    // Find where the known files start
    const mainIdx = parts.findIndex(p => p.toLowerCase() === 'main.dat')
    const villagerIdx = parts.findIndex(p => /^villager\d$/i.test(p))

    let normalizedPath: string
    if (mainIdx >= 0) {
      normalizedPath = parts.slice(mainIdx).join('/')
    } else if (villagerIdx >= 0) {
      normalizedPath = parts.slice(villagerIdx).join('/')
    } else {
      // Keep the last 1-2 segments
      normalizedPath = parts.slice(-1).join('/')
    }

    normalized.set(normalizedPath, data)
  }

  return normalized
}

/**
 * Load and parse a save file using tsacnhsaves.
 * Returns the full save data + the first player's extracted collections.
 */
export async function importSaveFiles(files: Map<string, Uint8Array>): Promise<ImportResult> {
  const save = await loadHorizonSave(files)

  if (save.players.length === 0) {
    throw new Error('No player data found in save')
  }

  const player = save.players[0]
  const mainData = save.main.data
  const mainView = new DataView(mainData.buffer, mainData.byteOffset, mainData.byteLength)
  const offsets = save.mainOffsets

  // Read island metadata
  const fruitId = mainView.getUint16(offsets.specialtyFruit, true)
  const weatherSeed = mainView.getUint32(offsets.weatherArea + 4, true)

  // Read island flag pattern
  let flagPattern: string | null = null
  try {
    const pattern = readPattern(mainData, offsets.patternFlag)
    flagPattern = serializePattern(pattern)
  } catch {
    // Flag reading failed — non-critical
  }

  const island: IslandMetadata = {
    name: player.townName,
    hemisphere: save.hemisphere === 0 ? 'north' : 'south',
    nativeFruit: FRUIT_NAMES[fruitId] ?? null,
    weatherSeed,
    flagPattern,
  }

  // Turnip data — the save's lastSaved timestamp tells us which stalk-market
  // week these prices belong to. Sunday rollover: weekStart = Sunday of the
  // game week. Game uses 5AM rollover, but for week boundaries Sunday is
  // Sunday regardless of hour. We intentionally honor the save's clock, not
  // the user's, so old saves slot into the right historical week.
  const lastSavedDate = new Date(
    save.lastSaved.year,
    save.lastSaved.month - 1,
    save.lastSaved.day,
    save.lastSaved.hour,
    save.lastSaved.minute,
    save.lastSaved.second,
  )
  const sunday = new Date(lastSavedDate)
  sunday.setHours(0, 0, 0, 0)
  sunday.setDate(sunday.getDate() - sunday.getDay())
  const ws = `${sunday.getFullYear()}-${String(sunday.getMonth() + 1).padStart(2, '0')}-${String(sunday.getDate()).padStart(2, '0')}`

  // The struct stores 14 prices (Sun AM..Sat PM); slot 0,1 are Sunday and
  // duplicate the buy price. We map slots 2..13 to our 12-slot Mon..Sat array,
  // converting 0 to null (game uses 0 for "no transaction yet"/closed shop).
  const sp = save.turnips.sellPrices
  const rawSlots = [
    sp.mondayAM, sp.mondayPM,
    sp.tuesdayAM, sp.tuesdayPM,
    sp.wednesdayAM, sp.wednesdayPM,
    sp.thursdayAM, sp.thursdayPM,
    sp.fridayAM, sp.fridayPM,
    sp.saturdayAM, sp.saturdayPM,
  ]
  const sellPrices = rawSlots.map((p) => (p > 0 && p < 1000 ? p : null))
  const buy = save.turnips.buyPrice
  const turnipImport: TurnipImport = {
    weekStart: ws,
    buyPrice: buy > 0 && buy < 1000 ? buy : null,
    sellPrices,
    pattern: save.turnips.pattern as 0 | 1 | 2 | 3,
  }

  return {
    save,
    player,
    island,
    turnips: turnipImport,
    villagerCount: save.villagers.filter(v => v.species !== 35).length,
    museumCount: getDonatedItemIds(save.museum).size,
    recipeCount: getKnownRecipes(player.recipes, player.personalOffsets.maxRecipeID).size,
    reactionCount: getLearnedReactions(player.reactions).size,
    achievementCount: player.achievements.filter(a => a.count > 0).length,
    catalogCount: getCataloguedItems(
      player.personal.data,
      player.personalOffsets.itemCollectBit,
      15000
    ).size,
  }
}
