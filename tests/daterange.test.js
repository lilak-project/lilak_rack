import { describe, expect, it } from 'vitest'
import { passesFilter, rangeValue } from '../racklist/sort.js'

// A range of dates is one filter value (#36): either end open, ORed with the days picked.
const S = { start: (r) => r.start }
const ok = (start, sel) => passesFilter({ start }, sel, S)

describe('a date range in the filter', () => {
  it('keeps the days inside it, ends included', () => {
    const sel = { start: [rangeValue('2026-03-01', '2026-03-31')] }
    expect([ok('2026-03-01', sel), ok('2026-03-31', sel), ok('2026-03-15T10:00', sel)]).toEqual([true, true, true])
    expect([ok('2026-02-28', sel), ok('2026-04-01', sel), ok('', sel)]).toEqual([false, false, false])
  })
  it('may be open at either end, and leaves out what it covers when excluded', () => {
    expect(ok('2030-01-01', { start: [rangeValue('2026-01-01', '')] })).toBe(true)
    expect(ok('2020-01-01', { start: [rangeValue('', '2025-12-31')] })).toBe(true)
    expect(ok('2026-05-02', { 'start!': [rangeValue('2026-05-01', '2026-05-31')] })).toBe(false)
  })
  it('a month as its end takes the whole month', () => {
    expect(ok('2026-03-31', { start: [rangeValue('2026-03', '2026-03')] })).toBe(true)
  })
  it('ORs with a day picked beside it', () => {
    const sel = { start: [rangeValue('2026-03-01', '2026-03-02'), '2026-07-04'] }
    expect([ok('2026-07-04', sel), ok('2026-03-02', sel), ok('2026-05-05', sel)]).toEqual([true, true, false])
  })
})
