import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFlow, layoutFlow, flowSvg } from '../note/src-lilak/diagram.js'
import { Rendered } from '../note/src-lilak/reading.jsx'

describe('a ```flow block', () => {
  it('reads boxes and arrows, the same name the same box', () => {
    const f = readFlow('raw -> reco -> DST\nreco -(QA)-> plots\n# a comment\nalone')
    expect(f.nodes.map((n) => n.name)).toEqual(['raw', 'reco', 'DST', 'plots', 'alone'])
    expect(f.edges).toEqual([
      { from: 0, to: 1, label: '' }, { from: 1, to: 2, label: '' }, { from: 1, to: 3, label: 'QA' },
    ])
    expect(f.down).toBe(false)
    expect(readFlow('down\na -> b').down).toBe(true)
    expect(readFlow('원본 데이터 -> 재구성').nodes.map((n) => n.name)).toEqual(['원본 데이터', '재구성'])
  })
  it('colours a box by a word or a hex in braces, said once', () => {
    const f = readFlow('raw {blue} -> reco {#ff8800}\nreco -> out {nonsense}\n{red}')
    expect(f.nodes).toEqual([
      { name: 'raw', colour: '#2563eb' }, { name: 'reco', colour: '#ff8800' }, { name: 'out' }, { name: '{red}' },
    ])
    expect(f.edges).toHaveLength(2)
    expect(flowSvg('a {green} -> b')).toContain('style="stroke:#16a34a;fill:color-mix(in srgb, #16a34a 16%')
  })
  it('reads a long line at once, and a word that is no colour as none', () => {
    const line = `a${' '.repeat(5000)}{${' '.repeat(5000)}x`
    const t0 = performance.now()
    readFlow(line)
    readFlow(`a${' '.repeat(5000)}{x}${' '.repeat(5000)}-> b`)
    expect(performance.now() - t0).toBeLessThan(200)
    for (const w of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(readFlow(`a {${w}}`).nodes[0]).toEqual({ name: 'a' })
    }
  })
  it('puts each box one step after what points at it, and a loop does not run away', () => {
    const { box } = layoutFlow(readFlow('a -> b -> c\na -> c'))
    expect(box[0].x).toBeLessThan(box[1].x)
    expect(box[1].x).toBeLessThan(box[2].x)
    const loop = layoutFlow(readFlow('a -> b -> a'))
    expect(loop.box.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))).toBe(true)
    const down = layoutFlow(readFlow('down\na -> b'))
    expect(down.box[0].y).toBeLessThan(down.box[1].y)
  })
  it('pushes a box along until no arrow into it leans more than 45° off the flow', () => {
    const lean = (text) => {
      const f = readFlow(text), { box } = layoutFlow(f)
      return Math.max(...f.edges.map((e) => {
        const a = box[e.from], b = box[e.to]
        return f.down
          ? Math.abs((b.x + b.w / 2) - (a.x + a.w / 2)) / (b.y - (a.y + a.h))
          : Math.abs((b.y + b.h / 2) - (a.y + a.h / 2)) / (b.x - (a.x + a.w))
      }))
    }
    // one box fanning out to six: the outer ones are far across
    expect(lean('a -> b1\na -> b2\na -> b3\na -> b4\na -> b5\na -> b6')).toBeLessThanOrEqual(1.0001)
    expect(lean('down\na -> 긴 이름의 상자 하나\na -> 긴 이름의 상자 둘\na -> 긴 이름의 상자 셋')).toBeLessThanOrEqual(1.0001)
    // and a plain chain is no longer than it was: nothing leans, nothing is pushed
    const { box } = layoutFlow(readFlow('a -> b'))
    expect(box[1].x - (box[0].x + box[0].w)).toBeCloseTo(3.4)
  })
  it('is drawn as an SVG measured in em, its words escaped', () => {
    const svg = flowSvg('a<b -(x & y)-> c')
    expect(svg).toMatch(/^<svg class="nt-flow"/)
    expect(svg).toMatch(/style="width:[\d.]+em;height:[\d.]+em/)
    expect(svg).toContain('a&lt;b')
    expect(svg).toContain('x &amp; y')
    expect(svg.match(/<rect /g)).toHaveLength(2)
    expect(svg.match(/<line /g)).toHaveLength(1)
    expect(flowSvg('')).toBe('')
  })
  it('stands in a note where the code would, and other code is still code', () => {
    const html = renderToStaticMarkup(createElement(Rendered, null, 'x\n\n```flow\na -> b\n```\n\n```sh\nls\n```'))
    expect(html).toContain('<div class="nt-flow-box"')
    expect(html).toContain('<svg class="nt-flow"')
    expect(html).toContain('<pre')
    expect(html).not.toContain('language-flow')
  })
})
