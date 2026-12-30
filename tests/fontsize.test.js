import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// A rack service's text sizes are rack.css's variables and nothing else (RACK.md, 글자 크기).
// em follows a note's own text, pt is paper, and a drawing (svg) has its own units.
const ROOT = join(__dirname, '..', '..')
const DIRS = ['lilak_rack', 'lilak_pipeline', 'lilak_log', 'lilak_analysis']
const DRAWN = /\.rl-zmap-city text|\.nt-flow\b|\.nt-board/    // a ```slide board is drawn in its own points (note marks.js parseBoard)
const RACK = /data_viewer|scope/    // not rack services

function sheets(dir, ext = '.css', out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (/^(node_modules|dist|\..*)$/.test(e.name) || RACK.test(e.name)) continue
    if (e.isDirectory()) sheets(join(dir, e.name), ext, out)
    else if (e.name.endsWith(ext) && /\/(racklist|src-lilak)(\/|$)/.test(dir)) out.push(join(dir, e.name))
  }
  return out
}

it('every font size is one of rack.css\'s variables', () => {
  const bad = []
  for (const f of DIRS.map((d) => join(ROOT, d)).filter(existsSync).flatMap((d) => sheets(d))) {
    const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const [, sel, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const [, v] of body.matchAll(/(?:font-size|(?<![-\w])font):\s*([^;]+)/g)) {
        if (DRAWN.test(sel) || /inherit|\dpt|var\(--(rk-fs|rk-cal|nt-deck-fs)/.test(v) || /^[\d.]+em$/.test(v.trim())) continue
        bad.push(`${f.slice(ROOT.length + 1)}: ${sel.trim()} { ${v.trim()} }`)
      }
    }
  }
  expect(bad).toEqual([])
})

it('every icon size is one of racklist/iconsize.js', () => {
  const bad = []
  for (const f of DIRS.map((d) => join(ROOT, d)).filter(existsSync).flatMap((d) => sheets(d, '.jsx'))) {
    for (const [tag] of readFileSync(f, 'utf8').matchAll(/<(?:Kit)?Icon\s[^<]*?size=(?:"|\{)\d[^<]*/g)) bad.push(`${f.slice(ROOT.length + 1)}: ${tag}`)
  }
  expect(bad).toEqual([])
})

it('every × is RackX, not the letter', () => {
  const bad = DIRS.map((d) => join(ROOT, d)).filter(existsSync).flatMap((d) => sheets(d, '.jsx'))
    .filter((f) => />\s*[×✕]\s*<\/(button|b)>/.test(readFileSync(f, 'utf8')))
  expect(bad).toEqual([])
})

it('a sign in a button or a caret is Ico (iconbutton.jsx), not the letter', () => {
  const sign = '[‹›↑↓←→−+✓✗★▸▾▴▶⚠✎↻↩📎⤢ⓘ⌕↗■]'
  const alone = new RegExp(`>\\s*${sign}\\s*</(button|a|span)>|[>\\s]\\{[^{}\\x60]*\\? '${sign} ?' : '(${sign} ?)?'\\}(?!<\\/i>)|>[★✓✗⚠▶] ?[A-Za-z{]|[↗→✎] ?</(button|a)>`, 'u')
  const bad = DIRS.map((d) => join(ROOT, d)).filter(existsSync).flatMap((d) => sheets(d, '.jsx'))
    .flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => alone.test(l)).map((l) => `${f.slice(ROOT.length + 1)}: ${l.trim().slice(0, 90)}`))
  expect(bad).toEqual([])
})
