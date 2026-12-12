/** A PDF note's pages (front matter `pdf: talk.pdf`): each page is a slide,
 *  after the slides the note's own text makes (slides.jsx). The slide is the
 *  PDF's own shape (`ratio: 1280x720`, from its first page); a page of another
 *  shape is fitted inside it.
 *
 *  pdf.js is loaded the first time a PDF note is shown: a note without one
 *  never pays for it. Only a PDF: a pptx or odp is kept as a file until someone
 *  saves it as a PDF (the portal's tidy counts them). */
let lib
const pdfjs = () => (lib ||= Promise.all([
  import('pdfjs-dist'),
  import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
]).then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m }))

// ponytail: a document stays loaded for the page's life; drop on close if many big PDFs are opened.
const docs = new Map()
export const pdfDoc = (src) => {
  if (!docs.has(src)) {
    const p = pdfjs().then((m) => m.getDocument({ url: src, withCredentials: true }).promise)
    p.catch(() => docs.delete(src))
    docs.set(src, p)
  }
  return docs.get(src)
}

/** `1280x720`: the first page's size in points, as the note's `ratio` is written. */
export async function pdfRatio(src) {
  const v = (await (await pdfDoc(src)).getPage(1)).getViewport({ scale: 1 })
  return `${Math.round(v.width)}x${Math.round(v.height)}`
}

/** The front matter's `pdf:`, as an address. */
export const pdfOf = (fields) => String(fields?.pdf || '').trim()

// Drawn 2000 px wide (twice the slide's 1000): sharp on a retina screen and on paper.
const PX = 2000

/** Page `k` (1-based) of the PDF at `src`, drawn into a box the caller sizes
 *  (note.css .nt-pdf-page). Drawn when it comes near the screen, or at once
 *  with `eager` (paper: everything must be there before the print). Resolves
 *  `ready` when drawn. */
export function pdfPage(src, k, eager = false) {
  const box = document.createElement('div')
  box.className = 'nt-pdf-page'
  const canvas = document.createElement('canvas')
  box.append(canvas)
  let started = false
  box.ready = new Promise((done) => {
    const draw = async () => {
      if (started) return
      started = true
      try {
        const p = await (await pdfDoc(src)).getPage(k)
        const v1 = p.getViewport({ scale: 1 })
        const vp = p.getViewport({ scale: PX / v1.width })
        canvas.width = vp.width
        canvas.height = vp.height
        await p.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
      } catch { box.classList.add('nt-pdf-failed') }
      done()
    }
    if (eager || typeof IntersectionObserver === 'undefined') { draw(); return }
    const io = new IntersectionObserver((seen) => {
      if (seen.some((e) => e.isIntersecting)) { io.disconnect(); draw() }
    }, { rootMargin: '1500px 0px' })
    io.observe(box)
  })
  return box
}
