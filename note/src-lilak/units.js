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

/** Every paragraph of `text` (a run of lines with no blank one between):
 *  [from, to], top to bottom. */
export function paragraphs(text) {
  const out = []
  let at = 0, start = -1, end = 0
  for (const line of text.split('\n')) {
    if (line.trim()) { if (start < 0) start = at; end = at + line.length }
    else if (start >= 0) { out.push([start, end]); start = -1 }
    at += line.length + 1
  }
  if (start >= 0) out.push([start, end])
  return out
}

/** The unit at `pos`: [from, to], or null on nothing (a blank line, a space). */
export function unitAt(text, pos, level) {
  if (level === 'doc') return [0, text.length]
  if (level === 'sentence') return sentences(text).find(([a, b]) => pos >= a && pos <= b) || null
  if (level === 'paragraph') return paragraphs(text).find(([a, b]) => pos >= a && pos <= b) || null
  // a word: the run of letters (any script), digits and joiners round `pos`
  const word = /[\p{L}\p{N}_'’-]/u
  let a = pos, b = pos
  while (a > 0 && word.test(text[a - 1])) a -= 1
  while (b < text.length && word.test(text[b])) b += 1
  return b > a ? [a, b] : null
}
