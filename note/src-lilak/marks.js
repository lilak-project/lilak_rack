/** What a note writes in its own text, and nothing about how it is drawn.
 *
 *  A vault's notations: a tag, an embed, the day a todo is due and the day it
 *  was done. They live in the body as characters — that is the whole design —
 *  so the editor, the preview, the print page and the todo list all read them
 *  from here rather than each keeping its own idea of the spelling.
 */

import { nameKey, nameText } from 'racklist'

/** `#태그` — Obsidian's spelling, and markdown keeps it apart from a heading
 *  (`# ` has a space after the hash). */
export const TAG_RE = /(^|[\s(])#(?![0-9]+(?![^\s#.,;:!?()[\]{}'"]))([^\s#.,;:!?()[\]{}'"]+)/g

/** Where a LaTeX document keeps its tags: one COMMENT line holding nothing but
 *  them (`% #a #b`). A bare `#태그` cannot stand in a .tex — `#` is TeX's macro
 *  parameter character and errors where it lands — and a comment is ignored by
 *  LaTeX while the tag rule above still reads it. */
export const TAG_COMMENT = /^%[ \t]*(?:#[^\s#]+[ \t]*)+$/

/** `+프로젝트` — a project (project_manager's), by the tag's rule. */
export const PROJ_RE = /(^|[\s(])\+(?![0-9]+(?![^\s#+.,;:!?()[\]{}'"]))([^\s#+.,;:!?()[\]{}'"]+)/g

/** `@이정우`, `@JungWooLee` — a person (authors's), by the same rule
 *  with `@` for the sign. The character in FRONT is what makes it a mention,
 *  which is also what keeps an address out of it: the `@` of kim@jinr.ru has
 *  a letter before it, so it is an address and not a mention of kim. */
export const AUTH_RE = /(^|[\s(])@(?![0-9]+(?![^\s#+@.,;:!?()[\]{}'"]))([^\s#+@.,;:!?()[\]{}'"]+)/g

// ── code is not prose ─────────────────────────────────────────────────────
const FENCE = /^[ \t]*(`{3,}|~{3,})/
// A code span is a RUN of backticks closed by the same run: ``#x`` is one too.
const INLINE = /(`+)[^\n]*?\1/g
const blank = (s) => s.replace(/[^\n]/g, ' ')

/** The text with its CODE blanked out — the same length, character for
 *  character, so a position found in the answer is a position in the text.
 *
 *  A ```fence is not a sentence: `#include` is not a tag, `+x` is not a
 *  project, `» 2026-01-01` in an example is not a due date. Everything that
 *  reads the body for this app's notations reads it through here. An inline
 *  `` `#x` `` goes too — it is code for the same reason, said on one line.
 *  A fence nobody closed runs to the end of the note, which is markdown's
 *  own rule.
 */
export const outsideCode = (text) => {
  let open = ''
  return String(text || '').split('\n').map((line) => {
    const m = FENCE.exec(line)
    if (open) {
      if (m && m[1][0] === open[0] && m[1].length >= open.length) open = ''
      return blank(line)
    }
    if (m) { open = m[1]; return blank(line) }
    return line.replace(INLINE, blank)
  }).join('\n')
}

/** `rule` applied where the body is prose, the code left exactly as it is.
 *  The match comes from the blanked text, which is the same text everywhere a
 *  match can happen — so what it says and where it sits are the real ones. */
export const replaceOutsideCode = (text, rule, repl) => {
  const src = String(text || '')
  let out = ''
  let last = 0
  for (const m of outsideCode(src).matchAll(rule)) {
    out += src.slice(last, m.index) + repl(...m)
    last = m.index + m[0].length
  }
  return out + src.slice(last)
}

// ── what a note writes that is not the note ───────────────────────────────
/** `%% 주석 %%`, over one line or several: for whoever is editing, and for no
 *  page. A stray pair hides what is between them, which is Obsidian's rule too. */
const COMMENT_RE = /%%[\s\S]*?%%/g
/** [[from, to]] of each comment, outside code. */
export const commentSpans = (text) => [...outsideCode(text).matchAll(COMMENT_RE)].map((m) => [m.index, m.index + m[0].length])
/** The text with its comments blanked, position for position. */
export const blankComments = (text) => replaceOutsideCode(text, COMMENT_RE, (c) => blank(c))
/** The text without them, line for line, as a renderer should read it: blanks
 *  at the front of a line would turn the rest of it into a code block. */
export const dropComments = (text) => replaceOutsideCode(text, COMMENT_RE, (c) => c.replace(/[^\n]/g, ''))

/** `$x^2$` and `$$…$$` on one line. No space just inside the dollars, which is
 *  what keeps "$5 and $10" out of it — what is between those two ends with a
 *  space. Money is the only thing a lone `$` is for. */
export const MATH = /(\$\$?)(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\1(?!\$)|\\\((.+?)\\\)|\\\[(.+?)\\\]/g
/** LaTeX's own spellings, `\(x\)` and `\[x\]` (one line or several), as the
 *  dollars a markdown renderer reads. The file keeps what was written. */
export const dollarMath = (text) => replaceOutsideCode(text, /\\\(([^\n]+?)\\\)|\\\[([\s\S]+?)\\\]/g,
  (all, a, b) => (a != null ? `$${a.trim()}$` : `$$${b}$$`))
/** `==형광==`: on one line, nothing but `=` and words touching its marks, so
 *  `a == b` and a `=====` underline stay what they are. */
const HIGHLIGHT_RE = /(?<!=)==(?![=\s])[^\n]*?(?<![=\s])==(?!=)/g
// Where `==` is somebody else's: a formula, and an address (`?t=abc==`).
const NOT_PROSE = /\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+/g
/** [[from, to]] of each highlight, marks included. */
export const highlightSpans = (text) => [...prose(text).matchAll(HIGHLIGHT_RE)].map((m) => [m.index, m.index + m[0].length])
/** Where the words are: the same length, everything else blanked. */
const prose = (text) => outsideCode(blankComments(text)).replace(MATH, blank).replace(NOT_PROSE, blank)

/** `->` read as an arrow. Paint, like the marks: the file keeps the two
 *  characters. Not `-->` or `<->`, and not a `[[file name]]`, which has to
 *  stay the name it is. */
const ARROW_RE = /(?<![-<])->(?!>)/g
export const arrowSpans = (text) => [...prose(text).replace(/\[\[[^\]\n]*\]\]/g, blank).matchAll(ARROW_RE)].map((m) => m.index)
export const withArrows = (text) => arrowSpans(text).reduceRight((s, a) => `${s.slice(0, a)}→${s.slice(a + 2)}`, text)

/** A line without what has a column of its own — its tags and the people it
 *  names. A list of a hundred todos reads better when the sentence is the
 *  sentence, and the note keeps every word either way: this is what a table
 *  shows, never what is saved. A `@word` naming nobody has no column to go to,
 *  so it stays in the sentence. */
export const untagged = (text) => replaceOutsideCode(
  replaceOutsideCode(text, TAG_RE, (m, lead) => lead),
  AUTH_RE, (m, lead, name) => (isAuthor(name) ? lead : m))
  .replace(/\s{2,}/g, ' ')
  .trim()

/** `![[name.png]]` — Obsidian's embed, which is not markdown. */
export const EMBED_RE = /!\[\[([^\]\n]+)\]\]/g

/** Either way a note writes a picture: `![[a.png|400]]`, or markdown's own
 *  `![설명|400](a.png)`. */
/*  Never across a line: `![[` typed above a later `]]` is an embed not yet
 *  closed, not one picture three lines long. */
export const FIGURE_RE = /!\[\[([^\]\n]+)\]\]|!\[([^\]\n]*)\]\(([^)\s]+)\)/g
const ONE_FIGURE = new RegExp(`^(?:${FIGURE_RE.source})$`)
/** Every picture's own size, once seen anywhere on this page (the editor, or
 *  the slides' off-screen page, which loads them all at once). A picture the
 *  editor draws again — it drops what scrolls far away — is given its size
 *  before it loads, so it does not stand 0px tall for a moment and move
 *  everything round it while the note is being scrolled. url → [w, h]. */
export const picSizes = new Map()
export const notePicSize = (img) => {
  if (img?.naturalWidth && img.naturalHeight) picSizes.set(img.getAttribute('src'), [img.naturalWidth, img.naturalHeight])
}

/** A line holding pictures and nothing else: one, or several side by side. */
const FIGURES_ONLY = new RegExp(`^(?:(?:${FIGURE_RE.source})[ \\t]*)+$`)
export const figureLine = (t) => FIGURES_ONLY.test(t.trim())

/** The day a todo is due, and the day it was done. `»` and `✓` are what this
 *  app writes; `📅` and `✅` (Obsidian Tasks) are still read, because the
 *  notes that came from a vault are full of them. */
export const DUE_RE = /(?:»|📅)\s*(\d{4}-\d{1,2}-\d{1,2})/g
export const DONE_RE = /(?:✓|✅)\s*(\d{4}-\d{1,2}-\d{1,2})/g
/** `!!`, a word of its own on a todo's line: it is urgent. */
export const URGENT_RE = /(^|\s)!!(?=\s|$)/g
/** A due day (as written, `2026-1-5` too) that has gone by. */
/*  Today is the day HERE: `toISOString` is UTC's, and in Korea that was still
 *  yesterday until nine in the morning. */
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const overdue = (day) => day.replace(/-(\d)(?!\d)/g, '-0$1') < today()

/** A to-do's line with its box ticked or cleared — and dated, the way the
 *  to-do list does it (main.py `_todo_line`): `✓ day` goes on at the end when
 *  it is ticked, and comes off with the tick. A due date stays where it is. */
export const tickLine = (line, done, day = today()) => {
  const m = /^(\s*[-*+]\s+\[)([ xX])(\].*)$/.exec(line)
  if (!m) return line
  const rest = m[3].replace(/\s*(?:✓|✅)\s*\d{4}-\d{1,2}-\d{1,2}/g, '').replace(/\s+$/, '')
  return `${m[1]}${done ? 'x' : ' '}${rest}${done ? ` ✓ ${day}` : ''}`
}

/** A name a browser can draw. Anything else — a pdf, a sheet, a document — is
 *  a file you open, not a picture to put on the page. */
export const isImage = (name) =>
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i.test(String(name || ''))

/** An address that says what it is: a picture by its name, or a link with no
 *  file name at all (`https://…/img`), which a browser can only try to draw.
 *  A name of ours with no extension is a file to open. */
export const isPicture = (src) => {
  const path = String(src || '').split(/[?#]/)[0]
  return isImage(path) || (/^https?:/i.test(path) && !/\.[a-z0-9]{1,5}$/i.test(path))
}

/** `talk.pdf|slides` → `talk.pdf` (a PDF shown as slides, pdfdeck.js); anything else → null. */
export const deckOf = (spec) => {
  const m = String(spec || '').match(/^(.+\.pdf)\s*\|\s*slides\s*$/i)
  return m ? m[1].trim() : null
}

/** The markup of one picture, read: what it names, how wide it asks to be, and
 *  the same markup at another width (`sized(0)` drops it). */
export function figureOf(markup) {
  const [, spec, alt, src] = ONE_FIGURE.exec(markup) || []
  const [text, w] = embedSpec(spec ?? alt)
  const name = spec ? (deckOf(spec) || text) : src
  const width = (px) => (px ? `|${Math.round(px)}` : '')
  return {
    name, w,
    picture: spec ? isImage(name) : isPicture(name),
    url: (fileSrc) => {
      if (spec) return fileSrc(name)
      if (/^([a-z][\w+.-]*:|\/)/i.test(src)) return src
      try { return fileSrc(decodeURI(src)) } catch { return fileSrc(src) }
    },
    sized: (px) => (spec ? `![[${name}${width(px)}]]` : `![${text}${width(px)}](${src})`),
  }
}

/** A sound a page can play: a recording (tools/record.jsx) or any other. */
export const isAudio = (src) => /\.(webm|m4a|mp3|ogg|wav|aac)$/i.test(String(src || '').split(/[?#]/)[0])

/** The pictures a note embeds, in order, numbered from the top: `그림 1`,
 *  `그림 2` … — `{ at, line, name, spec, n }`, `at` where the markup starts,
 *  `line` the (1-based) line it is on. Files that are not pictures (a pdf, a
 *  .tex) are embeds too, but not figures, and get no number. */
/** A note cut into slides. `blocks` are what the renderer drew, top to bottom:
 *  { line, top, bottom, rule, h1, tags }. Slide 1 is the title slide, and none
 *  of the body: the title and what the deck's own fields say (subtitle,
 *  presenter, date — slides.jsx Cover), always `{ from: 0, to: -1 }`. The body
 *  starts on slide 2, past any lines at the top that are just the note's tags.
 *  A slide ends at a `---` (`rule`, on neither side), before a `#` heading, or
 *  before a block that would run past `room` — one too tall for any slide is
 *  left alone at the top of its own, to be cut.
 *  → [{ from, to, spare }], source lines, 1-based and inclusive, and how much of
 *  `room` the slide left empty. */
export function cutPages(blocks, room) {
  const pages = []
  let page = null, top = 0
  for (const b of blocks) {
    if (b.tags && !pages.length) continue
    if (!pages.length) pages.push({ from: 0, to: -1, spare: 0 })
    if (b.rule) {
      if (page) page.to = b.line - 1
      page = null
    } else {
      if (!page || b.h1 || b.bottom - top > room) {
        if (page) page.to = b.line - 1
        page = { from: b.line, to: Infinity, spare: 0 }
        top = b.top
        pages.push(page)
      }
      page.spare = Math.max(0, room - (b.bottom - top))
    }
  }
  return pages
}

/** The lines that are nothing but `---`, code blocks aside. On a slide each is
 *  the line between two slides, even straight under a line of text. */
export function ruleLines(body) {
  let fenced = false
  const out = []
  String(body || '').split('\n').forEach((l, i) => {
    if (/^ {0,3}(```|~~~)/.test(l)) fenced = !fenced
    else if (!fenced && /^[ \t]*-{3,}[ \t]*$/.test(l)) out.push(i + 1)       // indented too: a `---` under a list item still ends the slide
  })
  return out
}

/** The note as the renderer should read it: `***` says what `---` says and,
 *  unlike it, cannot turn the line above into a heading. The lines stay put. */
export function plainRules(body) {
  const rules = new Set(ruleLines(body))
  return String(body || '').split('\n').map((l, i) => (rules.has(i + 1) ? '***' : l)).join('\n')
}

/** line → `1`, `1.2`, `1.2.3`: the numbers `#`, `##`, `###` come to, counted
 *  through the note. A note that opens on `##` has no first number to show. */
export function headingNumbers(body) {
  const at = [0, 0, 0]
  const out = new Map()
  outsideCode(String(body || '')).split('\n').forEach((l, i) => {
    const m = /^ {0,3}(#{1,3})[ \t]+\S/.exec(l)
    if (!m) return
    const depth = m[1].length
    at[depth - 1] += 1
    at.fill(0, depth)
    out.set(i + 1, at.slice(at.findIndex(Boolean), depth).join('.'))
  })
  return out
}

/** The body with those numbers written into its headings, for whatever renders
 *  it: only there, the file does not get them. The lines stay where they are. */
export function numberHeadings(body) {
  const nos = headingNumbers(body)
  return String(body || '').split('\n')
    .map((l, i) => (nos.has(i + 1) ? l.replace(/^ {0,3}#{1,3}[ \t]+/, (h) => `${h}${nos.get(i + 1)}\u2002 `) : l))
    .join('\n')
}

/** A picture line leaving note `id` (copied, cut): `![[a.png]]` becomes
 *  `![[id/a.png]]`, so pasted into another note it still finds the file in
 *  `id`'s folder. Coming back into `id` itself it is shortened again
 *  (`homeFiles`). A name with a `/` already says where it is. */
export const ownFiles = (text, id) => (id ? String(text).replace(/!\[\[([^\]\n|/]+)(?=[\]|])/g, (_, n) => `![[${id}/${n}`) : text)
export const homeFiles = (text, id) => (id ? String(text).split(`![[${id}/`).join('![[') : text)

/** The text of each of those slides. */
/** A line of nothing but tags, which is about the note and not in it. */
export const tagLine = (t) => !!t?.trim() && !t.replace(TAG_RE, '$1').trim()

/** The ``` blocks: [[line it opens on, line it closes on]], 1-based. One nobody
 *  closed closes past the end of the note. */
export function fenceLines(lines) {
  const out = []
  let open = '', from = 0
  lines.forEach((l, i) => {
    const m = FENCE.exec(l)
    if (open) {
      if (m && m[1][0] === open[0] && m[1].length >= open.length) { out.push([from, i + 1]); open = '' }
    } else if (m) { open = m[1]; from = i + 1 }
  })
  if (open) out.push([from, lines.length + 1])
  return out
}

/** The `$$` blocks written over several lines: the same pairs. Unclosed is not
 *  one: the renderer's rule would take the rest of the note, and that is a
 *  formula still being typed. */
export function mathFences(body) {
  const out = []
  let from = 0
  outsideCode(body).split('\n').forEach((l, i) => {
    // `$$ … $$`, or LaTeX's `\[ … \]`.
    const m = /^ {0,3}(\$\$|\\\[|\\\])\s*$/.exec(l)
    if (!m) return
    if (from) { if (m[1] !== '\\[') { out.push([from, i + 1]); from = 0 } } else if (m[1] !== '\\]') from = i + 1
  })
  return out
}

/** A line of plain words: not a list, quote, heading, table, picture, fence,
 *  formula, html or indented code — what a line of space can be joined to
 *  without changing what either side is. */
const plainLine = (t) => !!t.trim() && !/^( {4}|\t)/.test(t)
  && !/^\s{0,3}([-*+](\s|$)|\d{1,9}[.)](\s|$)|>|#{1,6}(\s|$)|\||!\[|\$\$|\\\[|```|~~~|<|=+\s*$|[-*_](\s*[-*_]){2,}\s*$)/.test(t)
  && !/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(t)
/** The block of lines `i` (0-based) is in, walking `step` (-1 up, 1 down) to an
 *  empty line, a heading or a ```: those are blocks of their own, the `&nbsp;` beside
 *  it joins the paragraph on its other side or stands alone, a line either way. */
const blockPlain = (lines, i, step) => {
  for (let k = i; k >= 0 && k < lines.length && lines[k].trim(); k += step) {
    if (/^\s{0,3}(#{1,6}(\s|$)|```|~~~)/.test(lines[k])) return true
    if (!plainLine(lines[k])) return false
  }
  return true
}
/** On a slide, an empty line is a line of space, as tall as it looks while it
 *  is typed on: markdown would fold a run of them into one gap, so the renderer
 *  is handed `&nbsp;` there (`keepBlanks`) and the editor draws them a line
 *  tall (`blankHeights`). Between two paragraphs of plain words every one of
 *  them is — the paragraphs become one, its lines a line apart — and beside a
 *  heading or a ``` block too. Next to anything else (a list, a quote, a table…) the first stays the empty line
 *  that ends it, a small gap. Only between two lines of the slide: not after a
 *  `---` or the tags that open a note, not before a `---`, not at the end, not
 *  in a ``` block. 1-based. */
export function extraBlanks(lines) {
  const rules = new Set(ruleLines(lines.join('\n')))
  const fences = fenceLines(lines)
  const out = new Set()
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() || !lines[i - 1].trim()) continue
    let j = i
    while (j < lines.length && !lines[j].trim()) j += 1
    const before = lines[i - 1]
    // A run at the very end of the note is space too — Enter after Enter at the
    // end makes lines, and a slide of them is a slide — all but the last line,
    // which is only the file's closing newline.
    const tail = j >= lines.length
    if (!rules.has(i) && (tail || !rules.has(j + 1)) && !tagLine(before)
      && !fences.some(([a, b]) => i + 1 > a && i + 1 < b)) {
      const all = blockPlain(lines, i - 1, -1) && (tail || blockPlain(lines, j, 1))
      for (let k = all ? i : i + 1; k < (tail ? lines.length - 1 : j); k += 1) out.add(k + 1)
    }
    i = j
  }
  return out
}
export const keepBlanks = (text) => {
  const lines = String(text || '').split('\n')
  const extra = extraBlanks(lines)
  return lines.map((l, i) => (extra.has(i + 1) ? '&nbsp;' : l)).join('\n')
}

/** The lines of a slide that take less room than a line, because the renderer
 *  sees none there. An empty line is the gap between two paragraphs ('gap'), or
 *  nothing ('none') beside a heading, which brings its own margin, after another
 *  empty line, and at the end of a slide. A ``` is nothing, or the margin between
 *  the block and a line written straight against it. The tags that open a note
 *  (`cover`: the title slide knows to pass them) are nothing.
 *  The caret's own empty line is left out, it has to be there to type on, or
 *  'idle', drawn only while typing, where it would be nothing; so are
 *  those tags the caret is among. */
export function blankHeights(lines, caret, starts, cover = false) {
  // On an empty line, the lines round it are drawn as they will be once it has
  // words in it — so the first letter typed moves nothing — and the line itself
  // as an empty line the caret is on.
  // Not on a line of space that is already a line (`&nbsp;`, and not at the
  // foot of a slide, where it is nothing): it is drawn as one either way, and a
  // word typed there would split the run and shrink the rest of it — drawn
  // ahead, a line vanished as the caret came onto it. At the foot it is still
  // drawn ahead: each Enter there has to add a line.
  const plain = heightsOf(lines, caret, starts, cover)
  // The foot of a slide (2027-01-01): the caret's empty line is laid over the
  // slide's empty rest (`here`, no room), so arriving there moves nothing — the
  // lines above it keep their heights; only the empty lines between the words
  // and it are drawn as typed-on, so each Enter still adds a line.
  if (plain.get(caret) === 'idle') {
    let k = caret - 1
    while (k >= 1 && !lines[k - 1].trim() && !starts.has(k + 1)) k -= 1
    if (k >= 1 && lines[k - 1].trim() && !starts.has(k + 1)) {
      const typed = lines.slice()
      typed[caret - 1] = 'x'
      const ahead = heightsOf(typed, caret, starts, cover)
      for (let j = k + 1; j < caret; j += 1) { if (ahead.has(j)) plain.set(j, ahead.get(j)); else plain.delete(j) }
      plain.set(caret, 'here')
      return plain
    }
  }
  if ((extraBlanks(lines).has(caret) && !plain.has(caret)) || plain.get(caret) === 'line') return plain
  if (caret >= 1 && caret <= lines.length && !lines[caret - 1].trim()) {
    const typed = lines.slice()
    typed[caret - 1] = 'x'
    const out = heightsOf(typed, caret, starts, cover)
    const own = plain.get(caret)
    if (own) out.set(caret, own)
    else out.delete(caret)
    return out
  }
  return plain
}
function heightsOf(lines, caret, starts, cover) {
  const rules = new Set(ruleLines(lines.join('\n')))
  const head = (t) => /^#{1,6}[ \t]/.test(t)
  const out = new Map()
  const fences = fenceLines(lines)
  const extra = extraBlanks(lines)
  lines.forEach((t, i) => {
    const n = i + 1
    if (t.trim() || fences.some(([a, b]) => n > a && n < b)) return
    const prev = i ? lines[i - 1].trim() : ''
    let m = n + 1
    while (m <= lines.length && !lines[m - 1].trim()) m += 1
    // The end of the note is an end only past the last line of space the show
    // is given there (extraBlanks): the lines before it are lines.
    let shownAfter = false
    if (m > lines.length) for (let k = n; k <= lines.length && !shownAfter; k += 1) shownAfter = extra.has(k)
    const end = (m > lines.length && !shownAfter) || starts.has(m) || rules.has(m)
    // A line of space between paragraphs is a line — but not at the foot of a
    // slide, where the text after it is the next slide's and the show draws nothing.
    if (extra.has(n) && !end) return
    // An empty line that ends a list, a quote, a table… is a line too — the
    // show is handed the room for it (reading.jsx rehypeBlanks) — and it is one
    // with the caret on it or not. Only the top and the foot of a slide are
    // nothing, and there the caret's own line is drawn while it is typed on.
    if (prev && !end) out.set(n, 'line')
    else out.set(n, n === caret ? 'idle' : 'none')
  })
  // A ``` is a thin row (note.css nt-cm-fence) whether or not the caret is in
  // the block: going in to type must not make the block any taller.
  for (const [a, b] of fences) {
    const prev = lines[a - 2]?.trim()
    // A line of space beside it is a paragraph: its .5em is there too.
    out.set(a, (prev && !head(prev)) || extra.has(a - 1) ? 'gap' : 'none')
    if (b > lines.length) continue
    const next = lines[b]?.trim() || extra.has(b + 1)
    out.set(b, next && !starts.has(b + 1) && !rules.has(b + 1) ? 'gap' : 'none')
  }
  if (cover && tagLine(lines[0])) {
    let end = 1
    while (end < lines.length && (tagLine(lines[end]) || !lines[end].trim())) end += 1
    for (let n = 1; n <= end; n += 1) out.set(n, caret <= end ? 'idle' : 'none')
  }
  return out
}
export function pageTexts(body, pages) {
  const lines = String(body || '').split('\n')
  return pages.map((p) => outdent(lines.slice(p.from - 1, p.to)).join('\n'))
}
/** A slide that starts inside a list, on an item of a list within a list: its
 *  lines as far to the left as that first item. Indented four spaces with
 *  nothing above, it was a block of code. */
function outdent(lines) {
  const ind = /^[ \t]+(?=(?:[-*+]|\d+[.)])[ \t])/.exec(lines[0] || '')?.[0].length || 0
  return ind ? lines.map((l) => l.replace(new RegExp(`^[ \\t]{0,${ind}}`), '')) : lines
}

export function figureList(body) {
  const text = String(body || '')
  const out = []
  let line = 1, seen = 0
  for (const m of outsideCode(blankComments(text)).matchAll(FIGURE_RE)) {
    const { name, picture } = figureOf(m[0])
    if (!picture) continue
    for (let i = seen; i < m.index; i += 1) if (text.charCodeAt(i) === 10) line += 1
    seen = m.index
    out.push({ at: m.index, line, name, spec: m[1] ?? m[2], markup: m[0], n: out.length + 1 })
  }
  return out
}

/** `name|400` — Obsidian's way of saying how wide this one picture should be.
 *  Everything else is left to the stylesheet, which keeps a picture inside the
 *  pane and under two thirds of the screen. */
export function embedSpec(spec) {
  const text = String(spec || '')
  const bar = text.lastIndexOf('|')
  if (bar < 0) return [text, null]
  const w = parseInt(text.slice(bar + 1), 10)
  return Number.isFinite(w) && w > 0 ? [text.slice(0, bar).trim(), w] : [text, null]
}

/** The names `#` and `+` offer under the caret.
 *
 *  Tags are this list's and every service's that shares them (the rack
 *  services: racklist tags.js); projects are project_manager's. Both
 *  are the page's to hand over (setTagChoices / setProjChoices), in the order
 *  it gives them — most worn first — and the spelling already in use wins
 *  whatever the case.
 */
let CHOICES = []
let PROJECTS = []
export const setTagChoices = (names) => { CHOICES = names || [] }
let KNOWN = new Set()
/** A project as text: its name with the spaces (and what else a word cannot
 *  hold) run into `_` — "STARK + CRIB" is written `+STARK_CRIB`. */
export const projText = (name) => String(name).trim().replace(/[\s#+.,;:!?()[\]{}'"_]+/g, '_').replace(/^_|_$/g, '')
const projKey = (t) => projText(t).toLowerCase()
/** Only project_manager makes a project: a `+word` naming none is just text. */
export const isProject = (word) => KNOWN.has(projKey(word))
const heard = new Set()
/** Told when the projects change (they arrive after the editor is drawn). */
export const onProjChoices = (fn) => { heard.add(fn); return () => heard.delete(fn) }
export const setProjChoices = (names) => {
  PROJECTS = names || []
  KNOWN = new Set(PROJECTS.map(projKey))
  heard.forEach((fn) => fn())
}

// ── `::219c0f` — a job (jobboard's), by the last six hex of its id ─────────
// Not the tag rule: an id can be all digits (`::220405`), and `::` sits in
// C++ names (`TH1::Fill`) and slices (`a[::2]`), which the space in front and
// the six hex after keep out. Only a job jobboard has is one.
export const JOB_RE = /(^|[\s(])::([0-9a-f]{6})(?![0-9A-Za-z])/g
let JOBS = new Map()
const jobsHeard = new Set()
export const onJobChoices = (fn) => { jobsHeard.add(fn); return () => jobsHeard.delete(fn) }
/** [{ id, name, title, at }] — the short id is the end of the id, as jobboard's ticket shows it. */
export const setJobChoices = (list) => {
  JOBS = new Map((list || []).map((j) => [String(j.id).split('-').pop().slice(-6), j]))
  jobsHeard.forEach((fn) => fn())
}
export const jobOf = (short) => JOBS.get(short) || null
/** What `::ihm` offers: jobs whose recipe, title or short id has it, latest first. */
export const jobsFor = (q) => {
  const k = String(q).toLowerCase()
  return [...JOBS].filter(([short, j]) => [short, j.name, j.title].some((x) => String(x || '').toLowerCase().includes(k)))
    .sort(([, a], [, b]) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, 8).map(([short, j]) => ({ short, ...j }))
}

// ── who `@` offers ────────────────────────────────────────────────────────
// A person is offered by BOTH their names and shown with the other one and
// their address, so two people of one name are still told apart on the menu.
// What goes in the text is the spelling that matched what was typed: type 이
// and a Korean name goes in, type J and the English one does.
let PEOPLE = []
const peopleHeard = new Set()
export const onAuthorChoices = (fn) => { peopleHeard.add(fn); return () => peopleHeard.delete(fn) }
export const setAuthorChoices = (list) => { PEOPLE = list || []; peopleHeard.forEach((fn) => fn()) }
/** Everyone a `@word` names — none, one, or the two who share a name. */
export const authorsNamedHere = (word) => {
  const k = nameKey(word)
  return k ? PEOPLE.filter((x) => x.keys.includes(k)) : []
}
/** The ONE person a `@word` names, or null. A name two people answer to names
 *  neither: it stays text until a nick tells them apart. */
export const authorOf = (word) => {
  const hit = authorsNamedHere(word)
  return hit.length === 1 ? hit[0] : null
}
/** Only authors makes a person: a `@word` naming none is just text. */
export const isAuthor = (word) => !!authorOf(word)
/** The name a `@word` is shown by: the spelling it was written from, spaces
 *  and all — `@JungWooLee` reads "Jung Woo Lee". '' for a word naming nobody. */
export const authorShow = (word) => {
  const x = authorOf(word)
  if (!x) return ''
  const k = nameKey(word)
  return [x.kor, x.eng, x.nick].find((n) => n && nameKey(n) === k) || x.kor || x.eng
}
/** [{ text, show, other, email }] — `text` is written, `show` is the name it
 *  is written from, `other` the name in the other script. */
export const authorsFor = (q) => {
  const k = String(q).normalize('NFC').toLowerCase()
  // A syllable still being composed matches nobody on its way: 다여 is 다영
  // not yet finished, 당 is 다 with the ㅇ of 영 still on it. So the people
  // for what is already there stay offered until the syllable is done.
  const rows = authorRows(k)
  return rows.length || !/[\u3131-\u318e\uac00-\ud7a3]$/.test(k) ? rows : authorRows(k.slice(0, -1))
}
const authorRows = (k) => {
  const rows = []
  for (const x of PEOPLE) {
    // Their own spellings, Korean first; with nothing typed, just the one.
    const names = (k ? [x.kor, x.eng, x.nick] : [x.kor || x.eng]).filter(Boolean)
    for (const n of names) {
      const key = nameKey(n)
      const rank = key.startsWith(k) ? 0 : key.includes(k) ? 1 : -1
      if (rank < 0) continue
      const other = [x.kor, x.eng, x.nick].filter((m) => m && m !== n)[0] || ''
      rows.push({ rank, text: nameText(n), show: n, other, email: x.email })
      break                       // one row per person, not one per spelling
    }
  }
  return rows.sort((a, b) => a.rank - b.rank || a.show.localeCompare(b.show, 'ko')).slice(0, 8)
}

const lower = (t) => String(t).toLowerCase()
const offer = (names, q) => {
  const k = lower(q)
  const starts = names.filter((t) => lower(t).startsWith(k))
  const inside = k ? names.filter((t) => !lower(t).startsWith(k) && lower(t).includes(k)) : []
  // A name typed whole in its own spelling needs nothing offered.
  return [...starts, ...inside].filter((t) => t !== q).slice(0, 8)
}
/** One level of the tags: `#` offers `agent/`, `#agent/` offers what is in it. */
const level = (names, q) => {
  const k = lower(q)
  const at = k.lastIndexOf('/') + 1
  const out = names.filter((t) => lower(t).startsWith(k.slice(0, at))).map((t) => {
    const i = t.indexOf('/', at)
    return i < 0 ? t : t.slice(0, i + 1)
  })
  return out.filter((t, i) => out.findIndex((x) => lower(x) === lower(t)) === i)
}
// A word in the middle of a tag still finds it (`#rack` offers `agent/rack`).
export const choicesFor = (q) => [...new Set([...offer(level(CHOICES, q), q),
  ...(q ? CHOICES.filter((t) => !lower(t).startsWith(lower(q)) && lower(t).includes(lower(q))) : [])])].filter((t) => t !== q).slice(0, 8)

/** The cite keys `\cite{` offers. Two lists in one: the note's own `.bib`
 *  (what will actually resolve when it compiles) and reference_manager's
 *  library (what can be cited once it is added to the bib). Each carries its
 *  title, so a key that is six letters of someone's name is still readable in
 *  the menu. */
let CITES = []
export const setCiteChoices = (list) => { CITES = list || [] }
/** Only the keys the note's own bib defines — a `\cite{}` of anything else
 *  comes out of the PDF as a `?`. Empty when the note has no bib at all,
 *  which is also how "nothing to check" is said. */
export const bibKeys = () => new Set(CITES.filter((c) => c.bib).map((c) => c.key))
export const citesFor = (q) => {
  const k = lower(q)
  const hit = (c) => lower(c.key).startsWith(k) || lower(c.title || '').includes(k)
  // The bib's own keys first: those are the ones that compile.
  return CITES.filter(hit).sort((a, b) => (b.bib ? 1 : 0) - (a.bib ? 1 : 0)).slice(0, 12)
}
export const projectsFor = (q) => offer(PROJECTS, q)

/** A ```slide block (2026-12-30): one slide whose boxes keep their places —
 *  what a Google 슬라이드 brought in becomes (backend/pptx_board.py).
 *
 *      ```slide 720x405
 *      [box 66 0 182 23 18 center]     x y w h, then the type size (pt), center|right, middle|bottom
 *      CsI(Tl)+MPPC                     the box's words: markdown
 *      [box 73 30 127 134 crop=11,35,36,24]
 *      ![[gs-2-1.png]]                  a picture: cut by crop=left,top,right,bottom (% of it)
 *      ```
 *
 *  `size` is the fence's words after `slide` (`720x405`); the slide is that
 *  many points across and down, every box in the same points. */
export function parseBoard(size, src) {
  const m = /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/.exec(String(size || ''))
  const w = m ? +m[1] : 960, h = m ? +m[2] : 540
  const boxes = []
  for (const line of String(src || '').split('\n')) {
    const b = /^\s*\[box\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)([^\]]*)\]\s*$/.exec(line)
    if (!b) {
      if (boxes.length) boxes[boxes.length - 1].lines.push(line)
      continue
    }
    const box = { x: +b[1], y: +b[2], w: +b[3], h: +b[4], size: 18, align: '', anchor: '', crop: null, lines: [] }
    for (const o of b[5].trim().split(/\s+/).filter(Boolean)) {
      if (/^\d+(\.\d+)?$/.test(o)) box.size = +o
      else if (o === 'center' || o === 'right') box.align = o
      else if (o === 'middle' || o === 'bottom') box.anchor = o
      else if (o.startsWith('crop=')) {
        const c = o.slice(5).split(',').map(Number)
        if (c.length === 4 && c.every((v) => Number.isFinite(v))) box.crop = c
      }
    }
    boxes.push(box)
  }
  return {
    w, h,
    boxes: boxes.map(({ lines, ...b }) => {
      const md = lines.join('\n').replace(/^\n+|\s+$/g, '')
      const pic = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(md)
      return { ...b, md, pic: pic ? pic[1].trim() : null }
    }),
  }
}
