import '../strings.js'
import { useState } from 'react'
import { RackField, IconButton, BoxActs, BoxGap, BoxSec } from 'racklist'
import { press } from 'racklist'
import { RATIOS } from '../slides.jsx'
import { tr } from 'lilak-ui/i18n.jsx'

/** 서식 — the marks markdown is made of, put round what is selected.
 *
 *  Not a toolbar: a button you must open a column to reach is slower than the
 *  key, so the key is in the editor (⌘B — SourceArea; ⌘I opens a chat room) and this is where
 *  you find out they exist. What it is really for is the line work — a list, a
 *  quote, a table — which no key spells.
 */
/** `- `, `1. `, `> `, `- [ ] `, `## ` — what a line already wears, and how
 *  long that is. A heading counts: otherwise pressing `##` twice wrote
 *  `## ## `, which is not a heading at all. */
const LEAD = /^([ \t]*)(?:([-*+]|\d{1,9}[.)])[ \t]+(\[[ xX]\][ \t]+)?|(>[ \t]?)|(#{1,6}[ \t]+))?/

/** `mark` put at the head of the line, over whatever it already wears: the
 *  SAME mark comes off (press twice to undo), a different one takes its place
 *  (`#` then `##` is a level-2 heading, not a `#` with nothing). Indentation
 *  stays either way, so a nested item nests still. */
export const leading = (text, mark) => {
  if (!text.trim()) return text          // a blank line is not a list item
  const m = LEAD.exec(text)
  const had = text.slice(m[1].length, m[0].length)
  return m[1] + (had === mark ? '' : mark) + text.slice(m[0].length)
}

/** A line with the room in front of it taken off.
 *
 *  Tabs go with the spaces: a line indented with one looks exactly like a line
 *  indented with the other, and "take the space off the front" said of a line
 *  that turns out to hold a tab is not an answer anybody wants twice.
 *
 *  A line of nothing BUT space becomes empty, which is what it looked like. */
export const unindent = (text) => text.replace(/^[ \t]+/, '')

/** `x` cells across and `y` rows of them, with the ruling under the first —
 *  which is the heading, so `y` counts the rows UNDER it, the way a person
 *  counting a table's rows does. */
export const table = (x, y) => {
  const row = `|${' |'.repeat(x)}`
  return [row, `|${' --- |'.repeat(x)}`, ...Array(Math.max(1, y)).fill(row), ''].join('\n')
}

function Body({ edit, slide, numbered }) {
  // Pressed twice, the mark comes off: the line is read before it is written.
  const line = (mark) => edit.lines((text) => leading(text, mark))
  const mark = (icon, title, m) => <IconButton icon={icon} title={`${title} — ${tr("nt_fmt_again")}`} {...press(() => line(m))} />
  return (<>
    {/* Round what is selected (the keys are in the editor; the titles say them), then a heading. */}
    <BoxActs>
      <IconButton icon="text-b" title={tr("nt_fmt_bold_hint")} {...press(() => edit.wrap('**'))} />
      <IconButton icon="text-italic" title={tr("nt_fmt_italic_hint")} {...press(() => edit.wrap('*'))} />
      <IconButton icon="text-strikethrough" title={tr("nt_fmt_strike")} {...press(() => edit.wrap('~~'))} />
      <IconButton icon="code" title={tr("nt_fmt_code")} {...press(() => edit.wrap('`'))} />
      <IconButton icon="link" title={tr("nt_fmt_link")} {...press(() => edit.wrap('[', '](url)'))} />
      <BoxGap />
      {['one', 'two', 'three'].map((w, i) => (
        <IconButton key={w} icon={`text-h-${w}`} title={tr("nt_fmt_head_hint", i + 1)} {...press(() => line(`${'#'.repeat(i + 1)} `))} />
      ))}
    </BoxActs>
    {/* Over the lines the selection touches, on and off; taking the space off is not a mark. */}
    <BoxActs>
      {mark('list-bullets', tr("nt_fmt_list"), '- ')}
      {mark('list-numbers', tr("nt_fmt_num"), '1. ')}
      {mark('list-checks', tr("nt_fmt_todo"), '- [ ] ')}
      {mark('quotes', tr("nt_fmt_quote"), '> ')}
      <BoxGap />
      <IconButton icon="text-outdent" title={`${tr("nt_fmt_dedent")} — ${tr("nt_fmt_dedent_hint")}`} {...press(() => edit.lines(unindent))} />
    </BoxActs>

    <BoxSec id="note-look" label={tr("nt_sec_doc")}>
      <div className="rl-rec">
        <RackField label={tr("nt_fmt_headnum")}>
          <label className="nt-check" title={tr("nt_fmt_head_num_hint")}>
            <input type="checkbox" checked={!!numbered.on} onChange={() => numbered.set(!numbered.on)} />1, 1.1, 1.1.1</label>
        </RackField>
        {slide ? (
          <RackField label={tr("nt_fmt_ratio")}>
            <span className="rl-seg">
              {RATIOS.map(([k, label]) => {
                const on = (slide.ratio || RATIOS[0][0]) === k
                return <button key={k} type="button" className={`rl-btn${on ? ' on' : ''}`} aria-pressed={on}
                  {...press(() => slide.setRatio(k))}>{label}</button>
              })}
            </span>
          </RackField>
        ) : null}
      </div>
    </BoxSec>
    <TableSec make={(x, y) => edit.put(table(x, y))} />
  </>)
}

/** Say how many across and how many down, then make it. A form, so Enter
 *  makes it too. LaTeX's tab has the same one. */
export function TableSec({ make }) {
  const [x, setX] = useState(3)
  const [y, setY] = useState(2)
  const num = (v, set, max, label) => (
    <input className="rl-in nt-num" type="number" min="1" max={max} value={v} aria-label={label} title={label}
      onChange={(e) => set(Math.max(1, Math.min(max, Number(e.target.value) || 1)))} />
  )
  return (
    <BoxSec id="note-table" label={tr("nt_fmt_table")}>
      <div className="rl-rec">
        <RackField label={tr("nt_fmt_cells")}>
          <form className="nt-tbl" onSubmit={(e) => { e.preventDefault(); make(x, y) }}>
            {num(x, setX, 12, tr("nt_fmt_cols"))}×{num(y, setY, 40, tr("nt_fmt_rows"))}
            <button type="submit" className="rl-btn" title={tr("nt_fmt_table_hint", x, y)}>{tr("nt_file_put_do")}</button>
          </form>
        </RackField>
      </div>
    </BoxSec>
  )
}

export default {
  id: 'format',
  label: 'nt_tool_format',
  modes: ['md'],
  Body,
}
