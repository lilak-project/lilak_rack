import './strings.js'
import { Children, createContext, useContext } from 'react'
// The same renderer elog writes its logs with: GFM (so `- [ ]` is a checkbox)
// and one newline means one line break, because a note is typed, not typeset.
import { flowSvg } from './diagram.js'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { remarkSoftBreaks } from 'lilak-ui/log/Markdown.jsx'
import { tr } from 'lilak-ui/i18n.jsx'
import { TAG_RE, PROJ_RE, AUTH_RE, JOB_RE, jobOf, URGENT_RE, FIGURE_RE, embedSpec, figureOf, isAudio, isPicture, isProject, isAuthor, authorOf, authorShow, overdue, plainRules, replaceOutsideCode, dropComments, dollarMath, highlightSpans, withArrows, parseBoard } from './marks.js'
import { fileSrc, openJob } from './api.js'
import { meClass } from 'racklist/me.jsx'

/** The body, rendered — with `#태그` drawn as a tag and `» 2026-12-24` as the
 *  calendar label the editor draws, rather than left as the text they are in
 *  the file. react-markdown hands text through as strings, so both are picked
 *  out of those on the way to the page. `box` is the todo's checkbox, if this
 *  is a todo: a checked one has no day to be late for, and only an open one is
 *  urgent. */
const CHIP_RE = new RegExp(`${TAG_RE.source}|(»|📅|✓|✅)\\s*(\\d{4}-\\d{1,2}-\\d{1,2})|${PROJ_RE.source}|${AUTH_RE.source}|(?<!!)\\[\\[([^\\]]+)\\]\\]|${URGENT_RE.source}|${JOB_RE.source}`, 'g')

function tagify(children, box) {
  const done = !!box?.properties.checked
  return Children.map(children, (child) => {
    if (typeof child !== 'string') return child
    const out = []
    let last = 0
    for (const m of child.matchAll(CHIP_RE)) {
      // A tag (lead + #name), a date (mark + day), a project (lead + +name) or
      // a person (lead + @name) — one project_manager or authors has;
      // any other `+word` or `@word` stays text. A name two people answer to
      // is nobody in particular, so it stays text too (isAuthor).
      const tag = m[2] !== undefined, proj = m[6] !== undefined, auth = m[8] !== undefined
      const wiki = m[9] !== undefined, urgent = m[10] !== undefined
      if (urgent && (!box || done)) continue
      if (proj && !isProject(m[6])) continue
      if (auth && !isAuthor(m[8])) continue
      const job = m[12] !== undefined && jobOf(m[12])
      if (m[12] !== undefined && !job) continue
      const at = m.index + (tag ? m[1].length : proj ? m[5].length : auth ? m[7].length : urgent ? m[10].length : job ? m[11].length : 0)
      if (at > last) out.push(child.slice(last, at))
      out.push(job ? <JobTicket key={at} short={m[12]} name={job.name} /> : tag ? <span className="nt-tag" key={at}>{m[2]}</span>
        : proj ? <span className="nt-proj" key={at}>{m[6]}</span>
          : auth ? <span className={`nt-auth${authorOf(m[8])?.shared ? ' shared' : ''}${meClass(authorOf(m[8]))}`} key={at}>{authorShow(m[8])}</span>
            : wiki ? <span className="nt-cm-wiki" key={at} data-note={m[9].split('|')[0].trim()}>{m[9].split('|').pop().trim()}</span>
              : urgent ? <span className="nt-urgent" key={at}>!!</span>
                : <span className={'»📅'.includes(m[3]) ? `nt-due-in${!done && overdue(m[4]) ? ' nt-due-late' : ''}` : 'nt-done-in'} key={at}>{m[4]}</span>)
      last = at + (job ? 8 : tag ? 1 + m[2].length : proj ? 1 + m[6].length : auth ? 1 + m[8].length : urgent ? 2 : m[0].length)
    }
    out.push(child.slice(last))
    return out
  })
}
/** A job as jobboard draws it: its recipe, then its short id on the cut. */
const JobTicket = ({ short, name }) => (
  <span className="nt-ticket" title={`::${short}`} role="link" tabIndex={0}
    onClick={() => openJob(jobOf(short))} onKeyDown={(e) => { if (e.key === 'Enter') openJob(jobOf(short)) }}><span className="nt-ticket-in">
    {name && <span className="nt-ticket-name">{name}</span>}<span className="nt-ticket-id">{short}</span>
  </span></span>
)
const tagged = (Tag) => function Tagged({ node, children, ...rest }) {
  return <Tag {...rest}>{tagify(children, node?.children.find((c) => c.tagName === 'input'))}</Tag>
}
/** `![alt|400](…)` — the width rides in the alt text, as it does in the
 *  editor and in Obsidian. */
function Img({ node, alt, title, ...rest }) {
  const [text, w] = embedSpec(alt || '')
  // What it is goes by the address, because the alt of `![설명](a.png)` is words.
  // An embed that is not a picture — a pdf, a sheet, a document — is handed
  // over as a file rather than drawn as a broken image.
  if (isAudio(rest.src)) return <audio className="nt-audio" controls preload="none" src={rest.src} />
  if (!isPicture(rest.src)) {
    return <a className="nt-file" href={rest.src} target="_blank" rel="noreferrer">{text}</a>
  }
  const img = <img alt={text} {...rest} style={w ? { width: `${w}px` } : undefined} />
  // A title is the one thing markdown lets a picture carry: the slides' caption.
  // On a slide its number stands ABOVE it, one line tall: the line the editor's chip is on.
  return title ? <span className="nt-fig-wrap">{img}<span className="nt-fig-cap"><span>{title}</span></span></span> : img
}
/** A link out of the note opens a tab of its own: this page is inside the
 *  portal's frame, and a site that refuses to be framed would otherwise just
 *  not arrive. */
function Link({ node, ...rest }) {
  if (rest.href === HIGHLIGHT) return <mark className="nt-hl">{tagify(rest.children)}</mark>
  return <a {...rest} target="_blank" rel="noreferrer" />
}
const HIGHLIGHT = '#nt-highlight'
/** A ```slide block (marks.js parseBoard): its boxes where they were put, in
 *  the slide's own points. The type is sized off the board's width (cqw), so
 *  the slide reads the same at any size; words run on past a box's foot as
 *  they do in Google's. `files`: a picture's address (the editor's own). */
export function Board({ size, src, files, line }) {
  const note = useContext(NoteFiles)
  const at = files || ((x) => fileSrc(x, note))
  const b = parseBoard(size, src)
  const pc = (v, of) => `${(v / of) * 100}%`
  return (
    <div className="nt-board" data-line={line} style={{ '--bw': b.w, aspectRatio: `${b.w} / ${b.h}` }}>
      {b.boxes.map((x, i) => {
        const place = { left: pc(x.x, b.w), top: pc(x.y, b.h), width: pc(x.w, b.w), height: pc(x.h, b.h) }
        if (x.pic) {
          const [l, t, r, d] = x.crop || [0, 0, 0, 0]
          const cw = 100 - l - r || 100, ch = 100 - t - d || 100
          return (
            <div key={i} className="nt-board-pic" style={place}>
              <img src={at(x.pic)} alt="" draggable={false}
                style={{ width: `${10000 / cw}%`, height: `${10000 / ch}%`, left: `${(-l * 100) / cw}%`, top: `${(-t * 100) / ch}%` }} />
            </div>
          )
        }
        return (
          <div key={i} className={`nt-board-box${x.anchor ? ` nt-board-${x.anchor}` : ''}`} style={{ ...place, '--fs': x.size, textAlign: x.align || undefined }}>
            <div><Rendered files={at}>{x.md}</Rendered></div>
          </div>
        )
      })}
    </div>
  )
}

/** A ```flow block is a diagram (diagram.js), drawn where the code would be. */
function Pre({ node, children, ...rest }) {
  const code = node?.children?.find((c) => c.tagName === 'code')
  if (code?.properties?.className?.includes('language-slide')) {
    const text = (code.children || []).map((c) => c.value || '').join('')
    return <Board size={code.data?.meta} src={text} line={rest['data-line']} />
  }
  if (code?.properties?.className?.includes('language-flow')) {
    const text = (code.children || []).map((c) => c.value || '').join('')
    return <div className="nt-flow-box" data-line={rest['data-line']} dangerouslySetInnerHTML={{ __html: flowSvg(text) }} />
  }
  return <pre {...rest}>{children}</pre>
}
const RENDER = {
  p: tagged('p'), li: tagged('li'), td: tagged('td'), blockquote: tagged('blockquote'),
  h1: tagged('h1'), h2: tagged('h2'), h3: tagged('h3'), h4: tagged('h4'), h5: tagged('h5'), h6: tagged('h6'),
  img: Img, a: Link, pre: Pre,
}
/** `==말==` written as a link to nowhere (Link, above), because a link is the
 *  inline thing markdown already reads the insides of: `==**굵게**==` stays
 *  bold. Same line, so `data-line` still holds. */
function highlighted(text) {
  let out = '', last = 0
  for (const [a, b] of highlightSpans(text)) {
    out += `${text.slice(last, a)}[${text.slice(a + 2, b - 2).replace(/[[\]]/g, '\\$&')}](${HIGHLIGHT})`
    last = b
  }
  return out + text.slice(last)
}
/** `$$x$$` in a line is what the parser calls inline, and a display formula
 *  everywhere else in this app. The dollars are gone by here; the source span
 *  still says how many there were. */
const isMath = (n, cls) => n.tagName === 'code' && n.properties?.className?.includes(cls)
const rehypeDisplay = () => (tree) => {
  const walk = (n) => {
    if (isMath(n, 'math-inline') && n.position && n.position.end.offset - n.position.start.offset >= n.children[0].value.length + 4) {
      n.properties.className = ['language-math', 'math-display']
    }
    n.children?.forEach(walk)
  }
  walk(tree)
}
/** Pictures written on the line straight under a list item are, to markdown,
 *  more of that item's words (a "lazy" line): they sat inside the item, a step
 *  in and narrower — two side by side no longer fitted, and wrapped, and the
 *  slide grew past its page. The editor draws them as a row of their own under
 *  the list, at the left edge. So does this: such a line is taken out of the
 *  item into a paragraph of its own after the list (the list goes on after it
 *  if it had more items). Positions are kept, so `data-line` still holds. */
const rehypeLoosePictures = () => (tree) => {
  const isPic = (n) => n.type === 'element' && n.tagName === 'img'
  const blank = (n) => n.type === 'text' && !n.value.trim()
  const walk = (parent) => {
    const kids = parent.children || []
    for (let i = 0; i < kids.length; i += 1) {
      const list = kids[i]
      if (list.type !== 'element' || !['ul', 'ol'].includes(list.tagName)) { if (kids[i].children) walk(kids[i]); continue }
      const items = list.children.filter((c) => c.type === 'element' && c.tagName === 'li')
      for (let k = 0; k < items.length; k += 1) {
        const li = items[k]
        const host = li.children.filter((c) => c.type === 'element').length === 1 && li.children.find((c) => c.tagName === 'p') || li
        const ch = host.children || []
        // from the end: pictures (and the spaces between them), then the break before them
        let at = ch.length
        while (at > 0 && (isPic(ch[at - 1]) || blank(ch[at - 1]))) at -= 1
        const pics = ch.slice(at)
        const brk = ch[at - 1]
        const firstPic = pics.find(isPic)
        if (!firstPic || at < 2 || !brk || !(brk.tagName === 'br' || (brk.type === 'text' && /\n\s*$/.test(brk.value)))) continue
        if (!firstPic.position || !li.position || firstPic.position.start.line <= li.position.start.line) continue
        host.children = ch.slice(0, brk.tagName === 'br' ? at - 1 : at)
        if (brk.type === 'text') brk.value = brk.value.replace(/\n\s*$/, '')
        const para = { type: 'element', tagName: 'p', properties: {}, children: pics,
          position: { start: firstPic.position.start, end: pics[pics.length - 1].position?.end || firstPic.position.end } }
        const rest = items.slice(k + 1)
        const out = [para]
        if (rest.length) {
          list.children = list.children.slice(0, list.children.indexOf(li) + 1)
          const start = list.tagName === 'ol' ? Number(list.properties?.start || 1) + k + 1 : undefined
          out.push({ ...list, properties: { ...list.properties, ...(start ? { start } : {}) }, children: rest,
            position: { start: rest[0].position?.start, end: list.position?.end } })
        }
        kids.splice(i + 1, 0, ...out)
        break
      }
    }
  }
  walk(tree)
}

/** On a slide each line as written — a list item's words, each line of a
 *  paragraph — is a box of its own (`.nt-ln`), with a little room above and
 *  below it: the lines a long one wraps into stand closer together than two
 *  lines of the file do. The editor gives each of its lines the same room. A
 *  paragraph of pictures or a formula is left as it is (the editor draws those
 *  as blocks). */
const rehypeLineBoxes = () => (tree) => {
  const block = (n) => n.type === 'element' && ['ul', 'ol', 'p', 'div', 'pre', 'blockquote', 'table'].includes(n.tagName)
  const special = (n) => n.type === 'element' && (n.tagName === 'img'
    || (n.tagName === 'code' && n.properties?.className?.includes('math-display'))
    || (n.children || []).some(special))
  const box = (kids) => ({ type: 'element', tagName: 'span', properties: { className: ['nt-ln'] }, children: kids })
  const wrap = (host) => {
    const kids = host.children || []
    const lead = []
    let i = 0
    for (; i < kids.length && !block(kids[i]); i += 1) lead.push(kids[i])
    // (a line of space is `&nbsp;`, which trim() would take for nothing)
    if (!lead.some((n) => n.type === 'element' || /[^ \t\r\n]/.test(n.value || ''))) return
    if (lead.some(special)) return
    const lines = [[]]
    for (const n of lead) {
      if (n.type === 'element' && n.tagName === 'br') lines.push([])
      else lines[lines.length - 1].push(n)
    }
    // each box says its line (rehypeLines reads `position`), so a check can find it
    const first = host.position?.start.line
    host.children = [...lines.map((l, k) => ({ ...box(l), ...(first ? { position: { start: { line: first + k }, end: { line: first + k } } } : {}) })), ...kids.slice(i)]
  }
  const walk = (n) => {
    if (n.type === 'element' && (n.tagName === 'p' || n.tagName === 'li')) wrap(n)
    for (const c of n.children || []) if (c.type === 'element' && c.tagName !== 'span') walk(c)
  }
  walk(tree)
}

/** On a slide an empty line between two blocks is a line of space, as it is in
 *  the editor: markdown reads it only as "the list ends here" and leaves the
 *  block's own small margin. The room is put in here — a spacer between the
 *  two (an item of a list wears it as a class, a list holds nothing but
 *  items), sized in note.css so the two stand one line apart. */
const rehypeBlanks = () => (tree) => {
  const walk = (n) => {
    const kids = n.children || []
    let prev = null
    for (let i = 0; i < kids.length; i += 1) {
      const c = kids[i]
      if (c.type !== 'element' || !c.position) continue
      if (prev && c.position.start.line - prev.position.end.line >= 2) {
        if (c.tagName === 'li') (c.properties ||= {}).className = [...(c.properties.className || []), 'nt-blank-li']
        else {
          const cls = /^h[1-6]$/.test(prev.tagName) ? ['nt-blank', 'nt-blank-h'] : ['nt-blank']
          kids.splice(i, 0, { type: 'element', tagName: 'div', properties: { className: cls }, children: [] })
          i += 1
        }
      }
      prev = c
      if (['ul', 'ol', 'li', 'blockquote'].includes(c.tagName)) walk(c)
    }
  }
  walk(tree)
}
/** Each element says which line of the file it came from (`data-line`), so a
 *  slide can be cut where the renderer says the page ends (slides.jsx). A `$$`
 *  block is swapped whole for what KaTeX draws, so the line goes on a box
 *  around it. */
const rehypeLines = () => (tree) => {
  const walk = (n) => {
    if (n.type === 'element' && n.position) (n.properties ||= {}).dataLine = n.position.start.line
    n.children?.forEach((c, i) => {
      if (c.tagName === 'pre' && c.children.some((x) => isMath(x, 'math-display'))) {
        n.children[i] = { type: 'element', tagName: 'div', properties: {}, position: c.position, children: [c] }
        n.children[i].properties.dataLine = c.position.start.line
      } else {
        // A ``` block on a slide has its fences drawn as the editor draws them:
        // a thin top edge with the language, a thin foot (note.css).
        if (c.tagName === 'pre') {
          const cls = c.children.find((x) => x.tagName === 'code')?.properties?.className || []
          ;(c.properties ||= {}).dataLang = (cls.find((x) => String(x).startsWith('language-')) || '').slice(9)
        }
        walk(c)
      }
    })
  }
  walk(tree)
}
/** `figures`: draw each picture's number under it, counting on from that many
 *  (a slide is handed only its own part of the note). */
/** Which note is being drawn: its pictures are looked for in its folder. */
export const NoteFiles = createContext('')
export function Rendered({ children, lines = false, figures, files }) {
  const note = useContext(NoteFiles)
  // Maths is `$x^2$` and `$$…$$`, which KaTeX draws here and the editor leaves
  // as the text it is — the file is the same either way.
  // `![[name]]` is Obsidian's embed, not markdown — here it is turned into the
  // markdown image it means. Only on the way to the page: the file keeps its
  // own spelling.
  let n = figures
  const md = replaceOutsideCode(plainRules(highlighted(withArrows(dollarMath(dropComments(children))))), FIGURE_RE, (all, spec, alt) => {
    const f = figureOf(all)
    const cap = figures != null && f.picture ? ` "${tr('nt_fig_n', n += 1)}"` : ''
    return `![${spec ?? alt}](${f.url(files || ((x) => fileSrc(x, note)))}${cap})`
  }).replace(/\)[ \t]+(?=!\[)/g, ')')   // pictures side by side: the gap is the CSS's, as in the editor
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath, remarkSoftBreaks]}
      rehypePlugins={[rehypeDisplay, rehypeLoosePictures, ...(figures != null ? [rehypeBlanks, rehypeLineBoxes] : []), ...(lines ? [rehypeLines] : []), rehypeKatex]} components={RENDER}>
      {md}
    </ReactMarkdown>
  )
}

