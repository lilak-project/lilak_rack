// Editor audit — paste into the page console (or run through a browser tool) on
// a note open in MD or 슬라이드, after clicking once into the editor.
//
//   audit()        every line: does putting the caret on it change its height,
//                  any other line's, or where its text ends? (things that change
//                  size when the caret arrives)
//   behaviours()   the Enter / typing cases that have regressed before, each
//                  as pass / fail with the numbers
//   clicks()       down the whole note: a click on line n's words puts the caret on
//                  line n (posAtCoords and the drawn line agree — 2026-12-17: every $$
//                  block put the height map 30px behind, and a click landed lines below)
//
// Both leave the note's text as they found it (behaviours() undoes its edits).
// The pane must be tall enough to hold the whole note: lines outside the
// viewport are estimated by the editor, not measured.
(() => {
  const view = () => {
    const c = document.querySelector('.nt-raw .cm-content') || document.querySelector('.cm-content')
    return c.cmView?.view || c.cmTile?.view
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  // A slide's heights follow a moment after the caret (the deck is measured, then drawn).
  const settle = async (v) => { v.requestMeasure(); await wait(document.querySelector('.nt-raw.nt-slide') ? 380 : 120); v.requestMeasure(); await wait(60) }
  // Each line's height as it is drawn.
  const tops = (v) => {
    const d = v.state.doc, out = []
    for (let n = 1; n <= d.lines; n += 1) {
      const at = v.domAtPos(d.line(n).from).node
      const el = (at.nodeType === 3 ? at.parentElement : at).closest?.('.cm-line')
      if (el) { const r = el.getBoundingClientRect(); out.push([r.top, r.height]) }
      else out.push([0, 0])          // inside a drawn block (a table, a formula): the caret does not go there
    }
    out.push([v.contentDOM.getBoundingClientRect().height, 0])
    return out
  }
  const endX = (v, n) => { const c = v.coordsAtPos(v.state.doc.line(n).to); return c ? Math.round(c.left) : null }
  const put = async (v, pos) => { v.dispatch({ selection: { anchor: pos } }); await settle(v) }

  window.audit = async () => {
    const v = view(), d = v.state.doc
    if (!v.hasFocus) return 'click into the editor first'
    // The caret rests on the last line with words: an empty last line is drawn
    // only while the caret is on it, which would read as a change everywhere.
    let last = d.lines
    while (last > 1 && !d.line(last).text.trim()) last -= 1
    const rest = d.line(last).from
    await put(v, rest)
    await wait(700)          // blocks (tables, formulas) are drawn a moment after a note is put in
    const base = tops(v), baseX = []
    for (let n = 1; n <= d.lines; n += 1) baseX.push(endX(v, n))
    const found = []
    for (let n = 1; n < last; n += 1) {
      const line = d.line(n)
      await put(v, line.from)
      const head = v.state.selection.main.head
      const now = tops(v)
      const own = Math.round(now[n - 1][1] - base[n - 1][1])
      const all = Math.round(now[d.lines][0] - base[d.lines][0])
      const x = endX(v, n), dx = x != null && baseX[n - 1] != null ? x - baseX[n - 1] : 0
      const others = []
      for (let k = 1; k <= d.lines; k += 1) {
        const dh = Math.round(now[k - 1][1] - base[k - 1][1])
        if (k !== n && dh) others.push(`${k}:${dh > 0 ? '+' : ''}${dh}`)
      }
      if (own || all || dx || others.length || head !== line.from) {
        found.push({ line: n, text: line.text.slice(0, 40), own, total: all, endX: dx, others: others.join(' '), moved: head !== line.from ? d.lineAt(head).number : undefined })
      }
    }
    await put(v, rest)
    return { mode: document.querySelector('.nt-raw.nt-slide') ? 'slide' : 'md', lines: d.lines, changes: found }
  }

  // 슬라이드 only: is each block as far down the slide in the editor as in the
  // show? (the show's own measuring page is in the document, off screen) —
  // for a handful of notes that put every kind of block beside an empty line.
  window.matchShow = async (docs) => {
    const v = view()
    if (!document.querySelector('.nt-raw.nt-slide')) return 'slide mode only'
    const before = v.state.doc.toString(), out = []
    const cases = docs || [
      '# A\n\n- a\n- b\n\npara\n\nEND',
      '# A\n\n- a\n\n- b\n\nEND',
      '# A\n\npara\n\n- a\n- b\n\n\n- c\n\nEND',
      '# A\n\n- a\n\n### h\n\n- b\n\nEND',
      '# A\n\n> q\n\npara\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nEND',
      '# A\n\npara\n\n```\ncode\n```\n\n- a\n\nEND',
      '# A\n\n$$\nx^2\n$$\n\n- a\n\nEND',
      '# A\n\n- a\n  - b\n\n  - c\n\nEND',
      '# A\n\n1. a\n2. b\n\n- [ ] c\n\nEND',
    ]
    for (const text of cases) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, selection: { anchor: text.length } })
      await settle(v); await wait(700)
      const k = parseFloat(v.dom.parentElement?.style.getPropertyValue('--nt-k')) || 1
      const d = v.state.doc
      // by the top of each innermost block that is not a heading (a heading's
      // margin is inside its line here and outside it there), from the first
      const rows = [...document.querySelectorAll('.nt-deck-flow [data-line]')].map((el) => {
        const n = Number(el.dataset.line)
        if (!n || n > d.lines || el.querySelector('[data-line]') || /^H\d$/.test(el.tagName)) return null
        const at = v.domAtPos(d.line(n).from).node
        const line = (at.nodeType === 3 ? at.parentElement : at).closest?.('.cm-line, .nt-cm-tablebox')
        return line ? { n, ed: line.getBoundingClientRect().top / k, show: el.getBoundingClientRect().top } : null
      }).filter(Boolean)
      const off = rows.map((r) => `${r.n}:${Math.round((r.ed - rows[0].ed) - (r.show - rows[0].show))}`)
      // judged by the last block (END): one in between may differ by its own padding (an item's, a ``` row's)
      out.push({ text: JSON.stringify(text), pass: rows.length > 1 && Math.abs((rows.at(-1).ed - rows[0].ed) - (rows.at(-1).show - rows[0].show)) < 4, off: off.join(' ') })
    }
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: before }, selection: { anchor: 0 } })
    return out
  }

  window.behaviours = async () => {
    const v = view()
    if (!v.hasFocus) return 'click into the editor first'
    const slide = !!document.querySelector('.nt-raw.nt-slide')
    const before = v.state.doc.toString()
    const out = []
    const set = async (text, at) => {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, selection: { anchor: at ?? 0 } })
      await settle(v); await wait(350)
    }
    const key = async (k) => { v.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await settle(v) }
    const type = async (t) => { v.dispatch(v.state.replaceSelection(t)); await settle(v) }
    const endOf = (s) => { const d = v.state.doc; for (let n = 1; n <= d.lines; n += 1) if (d.line(n).text.includes(s)) return d.line(n).to; return 0 }
    const y = (s) => { const d = v.state.doc; for (let n = 1; n <= d.lines; n += 1) if (d.line(n).text.includes(s)) return Math.round(v.lineBlockAt(d.line(n).from).top); return null }
    const caretY = () => Math.round(v.lineBlockAt(v.state.selection.main.head).top)
    const ok = (name, pass, detail) => out.push({ name, pass: !!pass, detail })

    // 1. Enter at the end of an item of a list whose first two items are spaced: one line
    await set('# A\n\n- a\n\n- b\n- c\n- d\n\nEND', 0); await put(v, endOf('- c'))
    await key('Enter')
    ok('list Enter adds one line', v.state.doc.toString() === '# A\n\n- a\n\n- b\n- c\n- \n- d\n\nEND', JSON.stringify(v.state.doc.toString()))

    // 2. the new empty item has room for the caret
    const c = v.coordsAtPos(v.state.selection.main.head)
    ok('empty item holds the caret', c && c.bottom - c.top > 8, c ? `${Math.round(c.bottom - c.top)}px` : 'no coords')

    // 3. a long word in an item starts on the marker's line
    await set('- /data/RB230064/common/spiritroot/Hokusai/SpiRITROOT_curtis/SpiRITROOT/buildSubmit/config.sh/and/more/and/more/and/more/and/more/and/more/and/more/and/more/x\n\nEND', 0)
    { const l = v.contentDOM.querySelector('.cm-line.nt-cm-li'); const t = [...l.childNodes].find((x) => x.nodeType === 3)
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 1)
      const off = r.getBoundingClientRect().top - l.getBoundingClientRect().top
      ok('long word starts on the bullet line', off < 12 && l.getBoundingClientRect().height > 40, `first letter ${Math.round(off)}px down, line ${Math.round(l.getBoundingClientRect().height)}px`) }

    // 4. a chip is as long with the caret on its line as off it
    await set('text `chip one` after\n\nEND', 0)
    { const w = () => Math.round(v.contentDOM.querySelector('.nt-code').getBoundingClientRect().width * 10) / 10
      await put(v, v.state.doc.length); const off = w(); await put(v, 3); const on = w()
      ok('chip length same with caret on/off', off === on, `${off} / ${on}`) }

    if (slide) {
      // 5. typing the first letter on an empty line moves nothing
      await set('# A\n\npara one\n\n\npara two\n\nEND', 0); await put(v, v.state.doc.line(5).from)
      { const a = [y('para one'), caretY(), y('para two')]; await type('x'); const b = [y('para one'), caretY(), y('xpara') ?? y('para two')]
        ok('first letter on an empty line moves nothing', a[0] === b[0] && a[1] === b[1], `${a} → ${b}`) }

      // 6. a run of empty lines between lists: the caret on any of them changes nothing
      await set('# A\n\n- a\n\n\n\n- b\n\nEND', 0)
      { await put(v, v.state.doc.length); const base = y('- b'); const got = []
        for (const n of [4, 5, 6]) { await put(v, v.state.doc.line(n).from); got.push(y('- b')) }
        ok('caret in a run of empty lines between lists', got.every((g) => g === base), `base ${base}, caret on each: ${got}`) }

      // 7. …and between paragraphs, beside a heading, beside a fence
      for (const [name, text, lines] of [
        ['empty lines between paragraphs', '# A\n\npara one\n\n\npara two\n\nEND', [4, 5]],
        ['empty line before a heading', '# A\n\npara one\n\n### h\n\npara two\n\nEND', [4, 6]],
        ['empty lines round a fence', '# A\n\npara one\n\n```\ncode\n```\n\npara two\n\nEND', [4, 5, 6, 7, 8]],
      ]) {
        await set(text, 0); await put(v, v.state.doc.length); const base = y('END'); const got = []
        for (const n of lines) { await put(v, v.state.doc.line(n).from); got.push(y('END')) }
        ok(name, got.every((g) => g === base), `base ${base}, caret on each: ${got}`)
      }

      // 8. Enter on the empty line at the foot of a slide adds a line each time
      await set('# A\n\n- a\n- \n\n# B\n\nEND', 0); await put(v, v.state.doc.line(5).from)
      { const ys = [caretY()]; for (let i = 0; i < 3; i += 1) { await key('Enter'); await wait(120); ys.push(caretY()) }
        ok('Enter at the foot of a slide adds lines', ys[2] - ys[1] > 15 && ys[3] - ys[2] > 15, `caret y ${ys}`) }

      // 9. Enter on and on does not grow the slide for ever: the caret passes to a new one
      await set('# A\n\npara one\n\nEND', 0); await put(v, endOf('para one'))
      { const cuts = () => v.contentDOM.querySelectorAll('.nt-deck-cut').length; const c0 = cuts()
        for (let i = 0; i < 40; i += 1) { await key('Enter') } await wait(900)
        ok('many Enters open a new slide', cuts() > c0, `cuts ${c0} → ${cuts()}`) }
    }
    // last (it takes the focus into the table and back): a table's cell opened for
    // typing moves nothing, and the caret walks past a drawn table, not into it
    await set('text\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nEND', 0)
    { const box = v.contentDOM.querySelector('.nt-cm-tablebox'), h0 = box.getBoundingClientRect().height, y0 = y('END')
      box.querySelector('td').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); await wait(120)
      const input = box.querySelector('.nt-tbl-in'), h1 = box.getBoundingClientRect().height, y1 = y('END')
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(60); v.focus()
      ok('opening a table cell moves nothing', input && h0 === h1 && y0 === y1, `cell box ${!!input}, table ${h0}→${h1}, END ${y0}→${y1}`)
      await put(v, 0); for (let i = 0; i < 2; i += 1) await key('ArrowDown')
      const n = v.state.doc.lineAt(v.state.selection.main.head).number
      ok('the caret walks past a drawn table', n > 5 && !v.contentDOM.querySelector('.nt-cm-row'), `two ↓ from line 1 → line ${n} (the table is lines 3–5)`) }
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: before }, selection: { anchor: 0 } })
    return { mode: slide ? 'slide' : 'md', results: out, failed: out.filter((r) => !r.pass).map((r) => r.name) }
  }

  window.clicks = async () => {
    const v = view(), d = v.state.doc, bad = []
    let tried = 0
    for (let n = 1; n <= d.lines; n += 1) {
      const ln = d.line(n)
      if (!ln.text.trim()) continue
      v.dispatch({ effects: EditorView_scrollIntoView(v, ln.from) })
      await settle(v)
      v.measure?.()                       // a hidden tab gets no animation frames: measure now
      const at = v.domAtPos(ln.from).node
      const el = (at.nodeType === 3 ? at.parentElement : at).closest?.('.cm-line')
      if (!el || !el.getBoundingClientRect().height) continue          // inside a drawn block: not a line to click
      const r = el.getBoundingClientRect()
      // its first row and, for a line that wraps, its last row too
      for (const y of r.height > 40 ? [r.top + 8, r.bottom - 8] : [r.top + Math.min(8, r.height / 2)]) {
        const pos = v.posAtCoords({ x: r.left + Math.min(40, r.width / 2), y })
        tried += 1
        if (pos == null || d.lineAt(pos).number !== n) bad.push([n, pos == null ? null : d.lineAt(pos).number, Math.round(y - r.top)])
      }
    }
    return { lines: d.lines, tried, wrong: bad.length, first: bad.slice(0, 10) }
  }
  // the view's own scrollIntoView effect, found on the instance (the page's CodeMirror, not a copy)
  const EditorView_scrollIntoView = (v, pos) => v.constructor.scrollIntoView(pos, { y: 'center' })
})()
