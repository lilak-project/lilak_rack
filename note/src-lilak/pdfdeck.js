/** `![[talk.pdf|slides]]` — a PDF shown a page at a time, as slides.
 *
 *  Plain DOM, so the live editor's widget (livemd.js) and the reading view
 *  (reading.jsx) draw the same thing. pdf.js is loaded the first time a deck
 *  is shown: a note without one never pays for it. Only a PDF: a pptx or odp
 *  is kept as a file until someone saves it as a PDF (note plan). */
import { tr } from 'lilak-ui/i18n.jsx'
import './strings.js'

let lib
const pdfjs = () => (lib ||= Promise.all([
  import('pdfjs-dist'),
  import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
]).then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m }))

export function pdfDeck(src) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
  const box = el('div', 'nt-pdeck')
  box.tabIndex = 0
  const stage = el('div', 'nt-pdeck-stage')
  const canvas = el('canvas')
  stage.append(canvas)
  const bar = el('div', 'nt-pdeck-bar')
  const btn = (text, title, on) => {
    const b = el('button', 'rl-btn nt-sym', text)
    b.type = 'button'
    b.title = title
    b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); on() })
    return b
  }
  const prev = btn('‹', tr('nt_deck_prev'), () => go(page - 1))
  const next = btn('›', tr('nt_deck_next'), () => go(page + 1))
  const at = el('span', 'nt-pdeck-at', '…')
  const full = btn('⛶', tr('nt_deck_full'), () => (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.()))
  const open = el('a', 'nt-pdeck-open', 'PDF')
  open.href = src
  open.target = '_blank'
  open.rel = 'noreferrer'
  bar.append(prev, at, next, full, open)
  box.append(stage, bar)

  let doc = null, page = 1, task = null, gone = false
  const draw = async () => {
    if (!doc || gone) return
    const p = await doc.getPage(page)
    const base = p.getViewport({ scale: 1 })
    const inFull = document.fullscreenElement === box
    const w = stage.clientWidth || 640
    // In the note a page is never taller than most of the window: a portrait page would be scrolled through.
    const pane = box.closest('.cm-scroller, .nt-read')
    const h = inFull ? stage.clientHeight : (pane ? pane.clientHeight - 80 : window.innerHeight * 0.75)
    const scale = Math.min(w / base.width, h / base.height)
    const dpr = window.devicePixelRatio || 1
    const vp = p.getViewport({ scale: scale * dpr })
    task?.cancel()
    canvas.width = vp.width
    canvas.height = vp.height
    canvas.style.width = `${vp.width / dpr}px`
    canvas.style.height = 'auto'      // with max-width: 100% it keeps its shape however narrow
    task = p.render({ canvasContext: canvas.getContext('2d'), viewport: vp })
    await task.promise.catch(() => {})
  }
  const go = (n) => {
    if (!doc) return
    page = Math.min(doc.numPages, Math.max(1, n))
    at.textContent = `${page} / ${doc.numPages}`
    prev.disabled = page <= 1
    next.disabled = page >= doc.numPages
    draw()
  }
  box.addEventListener('keydown', (e) => {
    const k = e.key
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && document.fullscreenElement === box)) { e.preventDefault(); go(page + 1) }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(page - 1) }
  })
  box.addEventListener('fullscreenchange', () => { box.focus(); draw() })
  let width = 0
  const ro = new ResizeObserver(() => {
    if (!box.isConnected) { gone = true; ro.disconnect(); doc?.destroy(); return }
    if (stage.clientWidth !== width) { width = stage.clientWidth; draw() }
  })
  ro.observe(stage)

  pdfjs().then((m) => m.getDocument({ url: src, withCredentials: true }).promise)
    .then((d) => { doc = d; go(1) })
    .catch(() => { at.textContent = tr('nt_deck_failed') })
  return box
}
