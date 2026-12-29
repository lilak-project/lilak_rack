import { describe, expect, it } from 'vitest'
import { colId, moveCol, placeCols } from '../racklist/hooks.js'
import { itemColumns } from '../racklist/schema.js'
import { fixedTabs } from '../racklist/schema.js'

const c = (k, more) => ({ k, ...more })
const cols = [c('chk', { fix: true }), c('num', { fix: true }), c('a'), c('b'), c('s0', { id: 'task1' }), c('d'), c('act', { fix: true })]
const at = (order, list = cols) => placeCols(list, order).map(colId).join(' ')
const shown = ['a', 'b', 'task1', 'd']

describe('a column dragged by its label', () => {
  it('stands as declared until one is moved', () => {
    expect(placeCols(cols, undefined)).toBe(cols)
  })
  it('goes before another or to the end; the fixed ones keep their ends', () => {
    expect(at(moveCol(undefined, shown, 'task1', 'a'))).toBe('chk num task1 a b d act')
    expect(at(moveCol(undefined, shown, 'a', null))).toBe('chk num b task1 d a act')
    expect(at(moveCol(undefined, shown, 'b', 'b'))).toBe('chk num a b task1 d act')
  })
  it('a new column follows the one declared before it; one taken away is skipped', () => {
    const order = moveCol(undefined, shown, 'd', 'a')                 // d a b task1
    const more = [...cols.slice(0, 5), c('s1', { id: 'task2' }), ...cols.slice(5)]
    expect(at(order, more)).toBe('chk num d a b task1 task2 act')
    expect(at(order, cols.filter((x) => x.k !== 'b'))).toBe('chk num d a task1 act')
  })
  it('keeps the place of a column another tab shows', () => {
    const order = moveCol(['x', 'a', 'b'], ['a', 'b'], 'b', 'a')
    expect(order).toEqual(['x', 'b', 'a'])
  })
})

describe('item.tabs as a function of the document', () => {
  const def = { item: { key: 'runs', tabId: 'runs', tabs: (doc) => doc?.s?.map((id) => ({ id, label: id })) }, classes: [] }
  it('gives the tabs the document names, else the one tab', () => {
    expect(fixedTabs(def, { s: ['p', 'q'] }).map((t) => t.id)).toEqual(['p', 'q'])
    expect(fixedTabs(def, null).map((t) => t.id)).toEqual(['runs'])
  })
})

it("a column's width may be worked out from the document, and its class reaches the table", () => {
  const w = ({ doc }) => doc.n
  const c = itemColumns({ item: { fields: [{ k: 'a', label: 'a', col: { w, cls: 'mine' } }] } }).at(-1)
  expect(c.w({ doc: { n: 68 } })).toBe(68)
  expect(c.cls).toBe('mine')
})
