import { describe, it, expect } from 'vitest'
import { hourOf, clockOf, talkOf, hoursFor, packColumns, laneBars, levelOf, movesOf, shifted } from '../racklist/timeline.jsx'

const clock = { start: 'startTime', end: 'endTime', mark: 'talkTime' }
const ev = (o) => ({ s: '2026-11-30', e: '2026-11-30', r: {}, ...o })

describe('the timeline clock', () => {
  it('reads a time of day as hours', () => {
    expect(hourOf('10:30')).toBe(10.5)
    expect(hourOf('9:00')).toBe(9)
    expect(hourOf('')).toBe(null)
    expect(hourOf('24:00')).toBe(24)
  })
  it('puts a record on the clock only with a start time, on one day, and not another calendar\'s', () => {
    expect(clockOf(ev({ r: { startTime: '10:00', endTime: '11:30' } }), clock)).toEqual({ start: 10, end: 11.5 })
    expect(clockOf(ev({ r: { startTime: '23:30' } }), clock)).toEqual({ start: 23.5, end: 24 })     // no end: an hour, to midnight
    expect(clockOf(ev({ r: { startTime: '14:00', endTime: '13:00' } }), clock)).toEqual({ start: 14, end: 15 })
    expect(clockOf(ev({ r: {} }), clock)).toBe(null)
    expect(clockOf(ev({ e: '2026-12-01', r: { startTime: '10:00' } }), clock)).toBe(null)      // over days: a bar
    expect(clockOf(ev({ ext: {}, r: { startTime: '10:00' } }), clock)).toBe(null)
  })
  it('shows 08–18, opened to midnight on the side something reaches', () => {
    expect(hoursFor([])).toEqual([8, 18])
    expect(hoursFor([{ start: 9, end: 17 }])).toEqual([8, 18])
    expect(hoursFor([{ start: 7, end: 9 }])).toEqual([0, 18])
    expect(hoursFor([{ start: 17, end: 19 }])).toEqual([8, 24])
    expect(hoursFor([{ start: 2, end: 3 }, { start: 20, end: 21 }])).toEqual([0, 24])
  })
  it('puts overlapping blocks side by side, and lone ones full width', () => {
    const out = packColumns([{ start: 9, end: 11 }, { start: 10, end: 12 }, { start: 13, end: 14 }, { start: 9.5, end: 10 }])
    // 9:30–10 ends as 10–12 begins: they share a column, so two are enough.
    expect(out.map((b) => [b.col, b.cols])).toEqual([[0, 2], [1, 2], [0, 1], [1, 2]])
  })
  it('lays the bars with no time in lanes, a day free again for the next', () => {
    const out = laneBars([{ a: 0, b: 2 }, { a: 1, b: 1 }, { a: 3, b: 3 }, { a: 0, b: 0 }])
    expect(out.map((x) => x.lane)).toEqual([0, 1, 0, 1])
  })
  it('puts a talk with a time on the clock, half an hour long', () => {
    expect(talkOf(ev({ mk: '2026-11-30', r: { talkTime: '14:00' } }), clock)).toEqual({ start: 14, end: 14.5 })
    expect(talkOf(ev({ mk: '2026-11-30', r: {} }), clock)).toBe(null)
    expect(talkOf(ev({ r: { talkTime: '14:00' } }), clock)).toBe(null)          // no talk day
  })
  it('paints a bar\'s days as the month does: trip, own days, talk', () => {
    const e = { s: '2026-12-02', e: '2026-12-03', ts: '2026-12-01', te: '2026-12-04', mk: '2026-12-03', sb: '' }
    expect(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => levelOf(e, d))).toEqual([1, 2, 3, 1, 0])
  })
})

describe('moving on the timeline', () => {
  const cal = { start: 'start', end: 'end', mark: 'talkDate', submit: 'submitDate', outline: { start: 'tripStart', end: 'tripEnd' }, clock }
  const r = { start: '2026-12-02', end: '2026-12-03', talkDate: '2026-12-03', tripStart: '2026-12-01', tripEnd: '', submitDate: '2026-10-01',
    startTime: '10:00', endTime: '11:30', talkTime: '15:00' }
  it('moves a block\'s days and its times, not the talk\'s time or the day it was handed in', () => {
    expect(shifted(r, movesOf(cal, 'clock'), 2, 90)).toEqual({ start: '2026-12-04', end: '2026-12-05', talkDate: '2026-12-05', tripStart: '2026-12-03', startTime: '11:30', endTime: '13:00' })
  })
  it('moves a bar by days only, and a talk on its own', () => {
    expect(shifted(r, movesOf(cal, 'main'), -1, 0)).toEqual({ start: '2026-12-01', end: '2026-12-02', talkDate: '2026-12-02', tripStart: '2026-11-30' })
    expect(shifted(r, movesOf(cal, 'talk'), 1, -30)).toEqual({ talkDate: '2026-12-04', talkTime: '14:30' })
  })
  it('keeps the times within the day', () => {
    expect(shifted(r, movesOf(cal, 'clock'), 0, 15 * 60)).toEqual({ startTime: '22:29', endTime: '23:59' })
    expect(shifted(r, movesOf(cal, 'clock'), 0, -12 * 60)).toEqual({ startTime: '00:00', endTime: '01:30' })
    expect(shifted(r, movesOf(cal, 'clock'), 0, 0)).toEqual({})
  })
})
