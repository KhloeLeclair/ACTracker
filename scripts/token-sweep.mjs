#!/usr/bin/env node
/**
 * One-off CSS token sweep. Replaces hardcoded rem literals inside <style>
 * blocks of Vue SFCs and plain .css files with var(--token) references,
 * following the scale defined in theme.css.
 *
 * Run with: `node scripts/token-sweep.mjs`
 * Delete after use.
 */

import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('../src/client', import.meta.url)))

// ── Mappings ───────────────────────────────────────────────────────────────

/** Values that appear in padding / margin / gap / inset / top / right / etc. */
const spacingMap = new Map([
  ['0.2rem',  'var(--space-1)'],
  ['0.25rem', 'var(--space-1)'],
  ['0.3rem',  'var(--space-1)'],
  ['0.35rem', 'var(--space-2)'],
  ['0.4rem',  'var(--space-2)'],
  ['0.45rem', 'var(--space-2)'],
  ['0.5rem',  'var(--space-3)'],
  ['0.55rem', 'var(--space-3)'],
  ['0.6rem',  'var(--space-4)'],
  ['0.65rem', 'var(--space-4)'],
  ['0.7rem',  'var(--space-5)'],
  ['0.75rem', 'var(--space-5)'],
  ['0.85rem', 'var(--space-5)'],
  ['0.9rem',  'var(--space-6)'],
  ['1rem',    'var(--space-6)'],
  ['1.25rem', 'var(--space-7)'],
  ['1.5rem',  'var(--space-8)'],
  ['1.75rem', 'var(--space-8)'],
  ['2rem',    'var(--space-9)'],
  ['3rem',    'var(--space-10)'],
])

/** font-size values — tighter scale, less aggressive flattening. */
const fontSizeMap = new Map([
  ['0.6rem',  'var(--text-2xs)'],
  ['0.65rem', 'var(--text-2xs)'],
  ['0.7rem',  'var(--text-xs)'],
  ['0.75rem', 'var(--text-xs)'],
  ['0.8rem',  'var(--text-sm)'],
  ['0.85rem', 'var(--text-base)'],
  ['0.9rem',  'var(--text-md)'],
  ['0.95rem', 'var(--text-md)'],
  ['1rem',    'var(--text-lg)'],
  ['1.1rem',  'var(--text-xl)'],
  ['1.2rem',  'var(--text-2xl)'],
  ['1.3rem',  'var(--text-2xl)'],
  ['2rem',    'var(--text-3xl)'],
])

const fontWeightMap = new Map([
  ['600', 'var(--weight-normal)'],
  ['700', 'var(--weight-medium)'],
  ['800', 'var(--weight-bold)'],
  ['900', 'var(--weight-heavy)'],
])

/** Blob radius literals — replaced with custom-property references. */
const blobRadiusMap = new Map([
  ['0.5rem 0.6rem 0.55rem 0.65rem / 0.6rem 0.5rem 0.65rem 0.55rem', 'var(--radius-blob-xs)'],
  ['0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem',         'var(--radius-blob-subtle)'],
  ['1rem 1.2rem 1.1rem 1.3rem / 1.2rem 1rem 1.3rem 1.1rem',         'var(--radius-blob-md)'],
  ['1.2rem 1.5rem 1.3rem 1.6rem / 1.5rem 1.1rem 1.6rem 1.3rem',     'var(--radius-blob-wide)'],
])

// ── Rewriters ──────────────────────────────────────────────────────────────

/** Properties that take a spacing scale value (potentially in shorthand). */
const SPACING_PROPS = [
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'gap', 'row-gap', 'column-gap', 'inset',
].join('|')

const SPACING_RE = new RegExp(`(^|[\\s{;])(${SPACING_PROPS}):\\s*([^;]+?);`, 'g')

function rewriteSpacing(css) {
  return css.replace(SPACING_RE, (match, lead, prop, val) => {
    // val may be shorthand: "0.4rem 0.6rem 0.5rem 1rem" or include auto/calc
    const parts = val.trim().split(/(\s+)/) // keep whitespace
    const next = parts.map((p) => spacingMap.get(p) ?? p).join('')
    return `${lead}${prop}: ${next};`
  })
}

function rewriteFontSize(css) {
  return css.replace(/(^|[\s{;])font-size:\s*([^;]+?);/g, (match, lead, val) => {
    const trimmed = val.trim()
    const mapped = fontSizeMap.get(trimmed)
    return mapped ? `${lead}font-size: ${mapped};` : match
  })
}

function rewriteFontWeight(css) {
  return css.replace(/(^|[\s{;])font-weight:\s*([^;]+?);/g, (match, lead, val) => {
    const trimmed = val.trim()
    const mapped = fontWeightMap.get(trimmed)
    return mapped ? `${lead}font-weight: ${mapped};` : match
  })
}

function rewriteBlobRadius(css) {
  let out = css
  for (const [literal, token] of blobRadiusMap) {
    // Match inside a border-radius declaration (preserve the property context)
    const re = new RegExp(`border-radius:\\s*${literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*;`, 'g')
    out = out.replace(re, `border-radius: ${token};`)
  }
  return out
}

function rewriteCss(css) {
  let out = css
  out = rewriteSpacing(out)
  out = rewriteFontSize(out)
  out = rewriteFontWeight(out)
  out = rewriteBlobRadius(out)
  return out
}

// ── File walking ───────────────────────────────────────────────────────────

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      out.push(...walk(full))
    } else if (['.vue', '.css'].includes(extname(full))) {
      out.push(full)
    }
  }
  return out
}

function processFile(path) {
  const original = readFileSync(path, 'utf8')
  let updated

  if (path.endsWith('.vue')) {
    // Rewrite only inside <style ...>...</style> blocks.
    updated = original.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g, (m, open, body, close) => {
      return open + rewriteCss(body) + close
    })
  } else {
    // Plain .css — skip theme.css (the token source).
    if (path.endsWith('theme.css')) return { path, changed: false }
    updated = rewriteCss(original)
  }

  if (updated !== original) {
    writeFileSync(path, updated, 'utf8')
    return { path, changed: true }
  }
  return { path, changed: false }
}

// ── Run ────────────────────────────────────────────────────────────────────

const files = walk(ROOT)
let changedCount = 0
for (const f of files) {
  const { changed } = processFile(f)
  if (changed) {
    changedCount++
    console.log('  ✎', f.slice(ROOT.length + 1).replace(/\\/g, '/'))
  }
}
console.log(`\nRewrote ${changedCount} files out of ${files.length}.`)
