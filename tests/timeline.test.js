import { describe, it, expect } from 'vitest'
import { hourOf, clockOf, talkOf, hoursFor, litOf, packColumns, laneBars, levelOf, movesOf, shifted, stretched, nowIn } from '../racklist/timeline.jsx'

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
  it('shows 09–18, opened only as far as something reaches', () => {
    expect(hoursFor([])).toEqual([9, 18])
    expect(hoursFor([{ start: 9, end: 17 }])).toEqual([9, 18])
    expect(hoursFor([{ start: 7.5, end: 9 }])).toEqual([7, 18])
    expect(hoursFor([{ start: 17, end: 19.25 }])).toEqual([9, 20])
    expect(hoursFor([{ start: 2, end: 3 }, { start: 20, end: 21 }])).toEqual([2, 21])
  })
  it('lights the days and hours between two presses, whichever came first', () => {
    expect(litOf({ i: 5, h: 14 }, { i: 3, h: 10 })).toEqual({ d0: 3, d1: 5, h0: 10, h1: 14 })
    expect(litOf({ i: 2, h: 9 }, { i: 2, h: 9 })).toEqual({ d0: 2, d1: 2, h0: 9, h1: 9 })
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
  it('moves a block\'s end by its lower edge: not before its start, an hour where there was none', () => {
    expect(stretched(r, clock, 30)).toEqual({ endTime: '12:00' })
    expect(stretched(r, clock, -600)).toEqual({ endTime: '10:15' })
    expect(stretched({ startTime: '10:00', endTime: '' }, clock, 15)).toEqual({ endTime: '11:15' })
    expect(stretched(r, clock, 0)).toEqual({})
  })
  it('never writes an end past the day, however late the record begins', () => {
    expect(stretched({ startTime: '23:50', endTime: '' }, clock, 15)).toEqual({ endTime: '23:59' })
    expect(stretched({ startTime: '23:50', endTime: '23:55' }, clock, 15)).toEqual({ endTime: '23:59' })
    expect(stretched({ startTime: '23:50', endTime: '23:59' }, clock, 60)).toEqual({})
    expect(stretched({ startTime: '23:00', endTime: '23:30' }, clock, 600)).toEqual({ endTime: '23:59' })
  })
  it('moves a block\'s start by its upper edge: not past its end, the end written down where there was none', () => {
    expect(stretched(r, clock, -60, 'begin')).toEqual({ startTime: '09:00' })
    expect(stretched(r, clock, 600, 'begin')).toEqual({ startTime: '11:15' })                 // 11:30 less a quarter
    expect(stretched({ startTime: '10:00', endTime: '' }, clock, -30, 'begin')).toEqual({ startTime: '09:30', endTime: '11:00' })
    expect(stretched({ startTime: '00:10', endTime: '01:00' }, clock, -60, 'begin')).toEqual({ startTime: '00:00' })
    expect(stretched(r, clock, 0, 'begin')).toEqual({})
  })
  it('does not pull a start back to make room: one begun at 23:50 with no end stays when dragged later', () => {
    expect(stretched({ startTime: '23:50', endTime: '' }, clock, 15, 'begin')).toEqual({})
    expect(stretched({ startTime: '23:50', endTime: '' }, clock, -15, 'begin')).toEqual({ startTime: '23:35', endTime: '23:59' })
  })
  it('leaves an end past midnight as it is when the start moves', () => {
    expect(stretched({ startTime: '23:00', endTime: '01:00' }, clock, -60, 'begin')).toEqual({ startTime: '22:00' })
    expect(stretched({ startTime: '23:00', endTime: '01:00' }, clock, 30, 'begin')).toEqual({ startTime: '23:30' })
  })
  it('reads now as a clock in the zone does', () => {
    const at = new Date('2026-11-29T16:30:00Z')
    expect(nowIn('Asia/Seoul', at)).toEqual({ day: '2026-11-30', hour: 1.5 })
    expect(nowIn('America/Chicago', at)).toEqual({ day: '2026-11-29', hour: 10.5 })
    // A zone the browser does not know: its own clock, not an error that takes the screen down.
    expect(nowIn('Mars/Olympus_Mons', at)).toEqual(nowIn('', at))
  })
})
