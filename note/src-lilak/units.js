/** A note's text in the units a review picks it by (issue #6, stage 2):
 *  a word, a sentence, a paragraph — the same cuts the server makes
 *  (backend/review.py): a sentence ends at . ! ? 。 and a space, or at the end
 *  of its line; a paragraph is a run of lines with no blank one between.
 *  Offsets are the text's own, as CodeMirror counts them. */

const SENT = /(?<=[.!?。])\s+/g

/** Every sentence of `text`: [from, to], top to bottom. */
export function sentences(text) {
  const out = []
  let at = 0
  for (const line of text.split('\n')) {
    let s = 0
    const cut = (e) => {
      const piece = line.slice(s, e)
      const lead = piece.length - piece.trimStart().length
      if (piece.trim()) out.push([at + s + lead, at + s + piece.trimEnd().length])
    }
    for (const m of line.matchAll(SENT)) { cut(m.index); s = m.index + m[0].length }
    cut(line.length)
    at += line.length + 1
  }
  return out
}

/** The unit at `pos`: [from, to], or null on nothing (a blank line, a space). */
export function unitAt(text, pos, level) {
  if (level === 'doc') return [0, text.length]
  if (level === 'sentence') return sentences(text).find(([a, b]) => pos >= a && pos <= b) || null
  if (level === 'paragraph') {
    const lines = text.split('\n')
    let at = 0, n = 0
    for (; n < lines.length && at + lines[n].length < pos; n += 1) at += lines[n].length + 1
    if (!lines[n]?.trim()) return null
    let a = n, b = n
    while (a > 0 && lines[a - 1].trim()) a -= 1
    while (b < lines.length - 1 && lines[b + 1].trim()) b += 1
    const start = lines.slice(0, a).reduce((s, l) => s + l.length + 1, 0)
    const end = lines.slice(0, b + 1).reduce((s, l) => s + l.length + 1, 0) - 1
    return [start, end]
  }
  // a word: the run of letters (any script), digits and joiners round `pos`
  const word = /[\p{L}\p{N}_'’-]/u
  let a = pos, b = pos
  while (a > 0 && word.test(text[a - 1])) a -= 1
  while (b < text.length && word.test(text[b])) b += 1
  return b > a ? [a, b] : null
}

/** One unit added to what is picked, if it joins on (nothing but space
 *  between); otherwise it is picked alone. → [from, to] */
export function pickMore(text, sel, unit) {
  if (!sel || sel[0] === sel[1]) return unit
  const [a, b] = sel, [c, d] = unit
  const between = c >= b ? text.slice(b, c) : d <= a ? text.slice(d, a) : ''
  return /^\s*$/.test(between) ? [Math.min(a, c), Math.max(b, d)] : unit
}
