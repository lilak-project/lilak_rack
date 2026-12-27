import '../strings.js'
import { RackField, IconButton, BoxActs, BoxGap, BoxNote, BoxSec } from 'racklist'
import { TableSec } from './format.jsx'
import { comments } from '../comments.js'
import { press } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'

/** LaTeX — what a tex note does and what it is written with: typeset it, fold
 *  its comments away, and the commands that are typed over and over, put round
 *  what is selected. The tex note's own `서식`, with the compile that used to
 *  stand in `공용`.
 *
 *  Like 서식, these are not a toolbar: they are where the spelling is found
 *  (`\textbf{…}`, the six lines a figure takes) by someone who does not type
 *  it every day. Each writes plain LaTeX; nothing here is a second syntax.
 */

/** `\section{…}` round a line's words, over whatever heading it already
 *  wears: the same one comes off (press twice to undo), another takes its
 *  place. Indentation stays. */
const HEAD = /^(\s*)\\(?:sub){0,2}section\*?\{(.*)\}\s*$/
export const heading = (text, cmd) => {
  if (!text.trim()) return text
  const m = HEAD.exec(text)
  const indent = m ? m[1] : /^\s*/.exec(text)[0]
  const words = m ? m[2] : text.trim()
  return m && text.trim().startsWith(`\\${cmd}{`) ? indent + words : `${indent}\\${cmd}{${words}}`
}

/** `% ` in front of a line, or off it. */
export const commented = (text) => (/^\s*%/.test(text) ? text.replace(/^(\s*)% ?/, '$1') : text.replace(/^(\s*)/, '$1% '))

/** The selected lines as the items of a list, in its environment. Nothing
 *  selected: one empty item to type in. */
export const listOf = (env, sel) => {
  const items = sel.split('\n').map((l) => l.trim()).filter(Boolean)
  return `\\begin{${env}}\n${(items.length ? items : ['']).map((l) => `  \\item ${l}`).join('\n')}\n\\end{${env}}\n`
}

/** What is selected, inside an environment (`quote`, `center`, `abstract`). */
export const inEnv = (env, sel) => `\\begin{${env}}\n${sel.trim() ? sel.replace(/\n+$/, '') : '  '}\n\\end{${env}}\n`

/** `x` columns and `y` rows under a heading row, ruled the plain way. */
export const tabular = (x, y) => {
  const row = `  ${Array(x).fill('').join(' & ')} \\\\`
  return [
    '\\begin{table}[htbp]', '  \\centering', `  \\begin{tabular}{${'l'.repeat(x)}}`, '    \\hline',
    `  ${row}`, '    \\hline', ...Array(Math.max(1, y)).fill(`  ${row}`), '    \\hline',
    '  \\end{tabular}', '  \\caption{}', '  \\label{tab:}', '\\end{table}', '',
  ].join('\n')
}

const FIGURE = ['\\begin{figure}[htbp]', '  \\centering', '  \\includegraphics[width=0.8\\linewidth]{}',
  '  \\caption{}', '  \\label{fig:}', '\\end{figure}', ''].join('\n')
const EQUATION = ['\\begin{equation}', '  ', '  \\label{eq:}', '\\end{equation}', ''].join('\n')
const ALIGN = ['\\begin{align}', '   &=  \\\\', '   &= ', '\\end{align}', ''].join('\n')

function Body({ note, edit, go, fold, tex }) {
  const wrap = (before, after = '}') => () => edit.wrap(before, after)
  const word = (name, title, go2) => <button key={name} type="button" className="rl-btn" title={title} {...press(go2)}>{name}</button>
  const cmd = (name) => word(name, `\\${name}{…}`, wrap(`\\${name}{`))
  const n = comments(note.body).length
  return (<>
    {/* Typeset it, and read what came out: a tab of this app's own beside the text (solo — one
        note inside another service — has no strip to open one in), or a browser tab. */}
    <BoxActs note={tex.pdfAt ? tex.madeAt : tr("nt_tex_nopdf")}>
      <button type="button" className="rl-btn nt-go" disabled={tex.busy || tex.asPdf}
        title={tex.asPdf ? tr("nt_tex_fresh") : undefined} {...press(tex.compile)}>
        {tex.busy ? tr("nt_tex_running") : tr("nt_tex_compile")}</button>
      {tex.pdfAt && tex.rtab ? <IconButton icon="square-half" title={tr("nt_tex_rtab_hint")} {...press(tex.rtab)} /> : null}
      {tex.pdfAt ? <IconButton icon="arrow-square-out" title={tr("nt_tex_btab_hint")} {...press(tex.btab)} /> : null}
    </BoxActs>
    {/* Whether what came out is still this text, and what stopped it. */}
    {tex.pdfAt && !tex.asPdf ? <BoxNote>{tr("nt_tex_stale")}</BoxNote> : null}
    {tex.errs?.map((e, i) => (
      <BoxNote key={i} bad>
        {e.line ? <button type="button" className="rl-btn" title={tr("nt_pin_go", e.line)} {...press(() => go(e.line))}>{e.line}</button> : null}
        <span className="rl-mono">{e.text}</span>
      </BoxNote>
    ))}

    {/* Round what is selected; pressed again, off it comes (wrapSel). */}
    <BoxActs>
      <IconButton icon="text-b" title={`${tr("nt_fmt_bold")} \\textbf{…}`} {...press(wrap('\\textbf{'))} />
      <IconButton icon="text-italic" title={`${tr("nt_fmt_italic")} \\textit{…}`} {...press(wrap('\\textit{'))} />
      <IconButton icon="text-underline" title={`${tr("nt_ltx_under")} \\underline{…}`} {...press(wrap('\\underline{'))} />
      <IconButton icon="code" title={`${tr("nt_fmt_code")} \\texttt{…}`} {...press(wrap('\\texttt{'))} />
      <BoxGap />
      {['section', 'subsection', 'subsubsection'].map((c, i) => (
        <IconButton key={c} icon={`text-h-${['one', 'two', 'three'][i]}`} title={`\\${c}{…} — ${tr("nt_fmt_again")}`}
          {...press(() => edit.lines((t) => heading(t, c)))} />
      ))}
    </BoxActs>
    {/* Over the lines the selection touches. */}
    <BoxActs>
      <IconButton icon="list-bullets" title={`${tr("nt_fmt_list")} itemize`} {...press(() => edit.swap((s) => listOf('itemize', s)))} />
      <IconButton icon="list-numbers" title={`${tr("nt_fmt_num")} enumerate`} {...press(() => edit.swap((s) => listOf('enumerate', s)))} />
      <IconButton icon="quotes" title={`${tr("nt_fmt_quote")} quote`} {...press(() => edit.swap((s) => inEnv('quote', s)))} />
      <IconButton icon="text-align-center" title={`${tr("nt_ltx_center")} center`} {...press(() => edit.swap((s) => inEnv('center', s)))} />
      <BoxGap />
      <IconButton icon="percent" title={tr("nt_ltx_comment_hint")} {...press(() => edit.lines(commented))} />
      <IconButton icon={fold.on ? 'eye-slash' : 'eye'} className={fold.on ? 'on' : ''} aria-pressed={fold.on}
        title={`${tr("nt_cmt_fold")} (${tr("nt_cmt_n", n)}) — ${tr("nt_cmt_hint")}`} {...press(() => fold.set(!fold.on))} />
    </BoxActs>

    {/* What is written by its own name. What points at what: the keys themselves are in 목차
        (labels) and 참고문헌 (cite keys); these write the command round a name. */}
    <BoxSec id="note-ltx" label={tr("nt_sec_cmds")}>
      <div className="rl-rec">
        <RackField label={tr("nt_fmt_text")}>{cmd('emph')}{cmd('footnote')}{cmd('url')}</RackField>
        <RackField label={tr("nt_ltx_math")}>
          {word('$x$', '$…$', wrap('$', '$'))}
          {word('\\[ \\]', '\\[ … \\]', wrap('\\[\n  ', '\n\\]'))}
          {word('equation', 'equation', () => edit.put(EQUATION))}
          {word('align', 'align', () => edit.put(ALIGN))}
        </RackField>
        <RackField label={tr("nt_ltx_refs")}>{['label', 'ref', 'eqref', 'cite'].map(cmd)}</RackField>
        <RackField label={tr("nt_ltx_figure")}>
          {word('figure', tr("nt_ltx_figure_hint"), () => edit.put(FIGURE))}
          {word('includegraphics', '\\includegraphics[width=…]{…}', wrap('\\includegraphics[width=0.8\\linewidth]{'))}
        </RackField>
      </div>
    </BoxSec>
    <TableSec make={(x, y) => edit.put(tabular(x, y))} />
  </>)
}

export default {
  id: 'latex',
  label: 'nt_tool_latex',
  modes: ['tex'],
  // A compile that stopped: the dot the 공용 tab used to wear for it.
  badge: ({ tex }) => (tex?.errs?.length ? 'dot' : null),
  Body,
}
