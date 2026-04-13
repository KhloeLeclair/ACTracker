/**
 * AC:NH pattern renderer — extracts and renders design patterns from save data.
 * Uses xBR scaling for smooth pixel art upscaling matching the game's style.
 */

import { xbr4x } from 'xbr-js'

const OFFSET_PALETTE = 0x78
const OFFSET_PIXELS = 0xA5

export interface PatternData {
  palette: [number, number, number][] // 15 RGB colors
  pixels: number[][] // 32x32 matrix of palette indices (0-14, 15=transparent)
}

/** Extract a pattern from raw save bytes at the given offset */
export function readPattern(data: Uint8Array, offset: number): PatternData {
  const palette: [number, number, number][] = []
  for (let i = 0; i < 15; i++) {
    const r = data[offset + OFFSET_PALETTE + i * 3]
    const g = data[offset + OFFSET_PALETTE + i * 3 + 1]
    const b = data[offset + OFFSET_PALETTE + i * 3 + 2]
    palette.push([r, g, b])
  }

  const pixels: number[][] = []
  for (let y = 0; y < 32; y++) {
    const row: number[] = []
    for (let x = 0; x < 32; x += 2) {
      const byte = data[offset + OFFSET_PIXELS + (y * 32 + x) / 2]
      row.push(byte & 0x0F)
      row.push((byte >> 4) & 0x0F)
    }
    pixels.push(row)
  }

  return { palette, pixels }
}

/** Build a 1:1 RGBA ImageData from a pattern. Transparent pixels (15) get white background. */
function buildImageData(pattern: PatternData): ImageData {
  const img = new ImageData(32, 32)
  const d = img.data

  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = pattern.pixels[y][x]
      const off = (y * 32 + x) * 4
      if (idx === 15) {
        // White background for transparent pixels
        d[off] = 255
        d[off + 1] = 255
        d[off + 2] = 255
        d[off + 3] = 255
      } else {
        const [r, g, b] = pattern.palette[idx] ?? [0, 0, 0]
        d[off] = r
        d[off + 1] = g
        d[off + 2] = b
        d[off + 3] = 255
      }
    }
  }
  return img
}

/** Render a pattern to a data URL using xBR4x scaling */
export function patternToDataUrl(pattern: PatternData): string {
  const img = buildImageData(pattern)

  // xBR 4x upscale (32x32 → 128x128)
  const src = new Uint32Array(img.data.buffer)
  const scaled = xbr4x(src, 32, 32)
  const scaledImg = new ImageData(128, 128)
  new Uint8Array(scaledImg.data.buffer).set(new Uint8Array(scaled.buffer))

  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.putImageData(scaledImg, 0, 0)
  return canvas.toDataURL('image/png')
}

/** Serialize pattern data to a compact JSON-safe format for storage */
export function serializePattern(pattern: PatternData): string {
  return JSON.stringify({
    p: pattern.palette,
    x: pattern.pixels.map(row => row.map(v => v.toString(16)).join('')),
  })
}

/** Deserialize pattern data from storage */
export function deserializePattern(json: string): PatternData {
  const data = JSON.parse(json)
  return {
    palette: data.p,
    pixels: data.x.map((row: string) =>
      Array.from(row, c => parseInt(c, 16))
    ),
  }
}
