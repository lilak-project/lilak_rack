import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// The service's colour comes in rack.css's steps (--rk-b10 … --rk-b60, --rl-name), and red and the chosen blue
// are one variable each (RACK.md, 색). What a state, a kind or a mark on a page says keeps its own colours.
const ROOT = join(__dirname, '..', '..')
const OWN = /^\s*--(rk|rb|rl)-|--rb-dir|\.nt-print-bar|--(s|key):/     // where a colour is defined; paper; states; the keycap
const BAD = /color-mix\([^;]*var\(--(rk-brand|rk-b|tone)\b[^;]*?\)+ \d+%|#(b91c1c|dc2626|ef4444|e5484d|1d4ed8|2563eb|fee2e2)\b|--rk-(accent|danger|cite-t), /i

function sheets(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (/^(node_modules|dist|data_viewer|scope|\..*)$/.test(e.name)) continue
    if (e.isDirectory()) sheets(join(dir, e.name), out)
    else if (e.name.endsWith('.css') && /\/(racklist|src-lilak)(\/|$)/.test(dir)) out.push(join(dir, e.name))
  }
  return out
}

it('no rule mixes the service\'s colour itself, or brings a red or a blue of its own', () => {
  const bad = []
  for (const f of ['lilak_rack', 'lilak_pipeline', 'lilak_log', 'lilak_analysis'].map((d) => join(ROOT, d)).filter(existsSync).flatMap((d) => sheets(d))) {
    const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const rule of text.split('}')) {
      if (/\.nt-print-bar/.test(rule)) continue
      for (const l of rule.split(/[{;]/)) if (BAD.test(l) && !OWN.test(l)) bad.push(`${f.slice(ROOT.length + 1)}: ${l.trim()}`)
    }
  }
  expect(bad).toEqual([])
})
