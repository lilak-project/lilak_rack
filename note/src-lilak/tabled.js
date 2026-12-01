/** A markdown table as rows of cells, and back — what the drawn table's own
 *  editing (livemd.js `Table`) is made of. Nothing here knows the editor.
 *
 *  Row 0 is the heading; the row of dashes is not a row (it is kept as it was
 *  written, `:---:` and all). Every row is written with as many cells as the
 *  heading has. A `\|` is a pipe in a cell, not a wall. */

const walls = (text) => {
  const at = []
  for (let i = 0; i < text.length; i += 1) if (text[i] === '|' && text[i - 1] !== '\\') at.push(i)
  return at
}

export const cellsOf = (line) => {
  const t = line.trim()
  const parts = []
  let from = 0
  for (const i of walls(t)) { parts.push(t.slice(from, i)); from = i + 1 }
  parts.push(t.slice(from))
  if (t.startsWith('|')) parts.shift()
  if (parts.length && !parts[parts.length - 1].trim()) parts.pop()
  return parts.map((p) => p.trim())
}

/** A table that can be edited cell by cell: every line of it a row that
 *  starts with its pipe. One in a quote (`> | a |`) or a list item is left to be
 *  edited as the text it is — its rows begin with something that is not a cell. */
export const editableTable = (text) => String(text).split('\n').every((l) => /^ {0,3}\|/.test(l))

export function readTable(text) {
  const lines = String(text).split('\n')
  const rows = lines.map(cellsOf)
  const cols = Math.max(1, rows[0].length)
  // Each row keeps the cells it has — more than the heading's too: a cell the
  // heading has no column for is still the note's text, and writing the table
  // back must not drop it. A row short of the heading's is filled.
  const fit = (r, fill) => [...r, ...Array.from({ length: Math.max(0, cols - r.length) }, () => fill)]
  return {
    lead: /^\s*/.exec(lines[0])[0],
    rule: fit(rows[1] || [], '---'),
    rows: [fit(rows[0], ''), ...rows.slice(2).map((r) => fit(r, ''))],
  }
}

export function writeTable({ lead, rule, rows }) {
  const line = (cells) => `${lead}| ${cells.map((c) => c || ' ').join(' | ')} |`
  return [line(rows[0]), line(rule), ...rows.slice(1).map(line)].join('\n')
}

/** What was typed into a cell, as a cell: one line, its pipes escaped. */
export const cellText = (typed) => String(typed).replace(/\s*\n\s*/g, ' ').replace(/\\?\|/g, '\\|').trim()
/** A cell as it is typed: `\|` is shown as the pipe it is. */
export const cellTyped = (cell) => String(cell).replace(/\\\|/g, '|')

const edit = (text, fn) => { const t = readTable(text); fn(t); return writeTable(t) }

export const setCell = (text, r, c, typed) => edit(text, (t) => { if (t.rows[r]) t.rows[r][c] = cellText(typed) })
/** A new empty row under row `r` (`above`: over it — never over the heading). */
export const addRow = (text, r, above = false) => edit(text, (t) => {
  t.rows.splice(Math.max(1, above ? r : r + 1), 0, t.rule.map(() => ''))
})
/** Row `r` gone; the heading stays. */
export const delRow = (text, r) => edit(text, (t) => { if (r > 0) t.rows.splice(r, 1) })
/** A new empty column right of column `c` (`left`: left of it). */
export const addCol = (text, c, left = false) => edit(text, (t) => {
  const at = left ? c : c + 1
  t.rule.splice(at, 0, '---')
  for (const r of t.rows) if (r.length >= at) r.splice(at, 0, '')
})
/** Column `c` gone; the last one stays. */
export const delCol = (text, c) => edit(text, (t) => {
  if (t.rule.length < 2) return
  t.rule.splice(c, 1)
  for (const r of t.rows) if (r.length > c) r.splice(c, 1)
})

/** The cell to open when the table that starts on line `first` is next drawn:
 *  set by whoever changes the table's text and wants typing to go on in it. */
export const nextCell = { at: null }
