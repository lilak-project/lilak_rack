import { describe, it, expect, vi } from 'vitest'
import { hourOf, clockOf, talkOf, hoursFor, hourFor, scaleFor, litOf, litDays, packColumns, laneBars, levelOf, movesOf, shifted, stretched, nowIn, whenOf, lastOnly } from '../racklist/timeline.jsx'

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
  it('makes an hour tall enough for the shortest block to hold a line', () => {
    expect(hourFor([], 18)).toBe(0)
    expect(hourFor([{ start: 9, end: 10 }], 18)).toBe(18)
    expect(hourFor([{ start: 9, end: 10 }, { start: 9.75, end: 9.75 + 1 / 3 }], 18)).toBeCloseTo(54)     // a talk of 20 minutes
    expect(hourFor([{ start: 9, end: 9 + 1 / 6 }], 18)).toBeCloseTo(108)                            // a welcome of ten minutes
    expect(hourFor([{ start: 9, end: 9.05 }], 18)).toBeCloseTo(108)                                 // never more than six lines to the hour
  })
  it('does not let a few short blocks make every other one two lines tall', () => {
    const b = (start, mins) => ({ start, end: start + mins / 60 })
    // A PAC morning: a welcome of ten minutes, then talks of twenty.
    const day = [b(9, 10), b(9 + 10 / 60, 20), b(9.5, 20), b(10, 20), b(10.5, 20), b(11, 20), b(11.5, 20), b(13, 20), b(13.5, 20), b(14, 20)]
    const s = scaleFor([day], 0, 18)
    expect(s.hour).toBeCloseTo(54)                  // the twenty minutes hold a line; the ten are drawn a line tall
    expect(s.minDur).toBeCloseTo(1 / 3)
    // Not where the short ones are no few: half and half stays at the first height.
    expect(scaleFor([[b(9, 10), b(9.5, 10), b(10, 20), b(10.5, 20)]], 0, 18)).toEqual({ hour: 108, minDur: 0 })
    // Nor where a day would need three columns for it: 9:00, 9:05 and 9:10 all a line tall run into one another.
    const crowd = [b(9, 5), b(9 + 5 / 60, 5), b(9 + 10 / 60, 5), ...Array.from({ length: 13 }, (_, i) => b(10 + i / 2, 20))]
    expect(scaleFor([crowd], 0, 18).minDur).toBe(0)
    // The hour is never lower than the screen gives it anyway; all the same length changes nothing.
    expect(scaleFor([[b(9, 60), b(10, 60)]], 46, 18)).toEqual({ hour: 46, minDur: 0 })
    expect(scaleFor([], 46, 18)).toEqual({ hour: 46, minDur: 0 })
  })
  it('lights the days and hours between two presses, whichever came first', () => {
    expect(litOf({ i: 5, h: 14 }, { i: 3, h: 10 })).toEqual({ d0: 3, d1: 5, h0: 10, h1: 14 })
    expect(litOf({ i: 2, h: 9 }, { i: 2, h: 9 })).toEqual({ d0: 2, d1: 2, h0: 9, h1: 9 })
    // In the band under the clock: whole days, no hours.
    expect(litDays({ i: 5, h: 14 }, { i: 3, h: 10 })).toEqual({ d0: 3, d1: 5, all: true })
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
  it('says where a block stands to now: over, on, or still to come', () => {
    const now = { day: '2026-12-08', hour: 11.25 }
    expect(whenOf('2026-12-08', 10.75, 11.083, now)).toBe('past')
    expect(whenOf('2026-12-08', 11.083, 11.417, now)).toBe('now')
    expect(whenOf('2026-12-08', 11.25, 11.5, now)).toBe('now')            // begins this minute
    expect(whenOf('2026-12-08', 11.417, 11.75, now)).toBe('')
    expect(whenOf('2026-12-07', 20, 21, now)).toBe('past')
    expect(whenOf('2026-12-09', 9, 10, now)).toBe('')
    expect(whenOf('2026-12-08', 9, 10, {})).toBe('')
  })
  it('reads now as a clock in the zone does', () => {
    const at = new Date('2026-11-29T16:30:00Z')
    expect(nowIn('Asia/Seoul', at)).toEqual({ day: '2026-11-30', hour: 1.5 })
    expect(nowIn('America/Chicago', at)).toEqual({ day: '2026-11-29', hour: 10.5 })
    // A zone the browser does not know: its own clock, not an error that takes the screen down.
    expect(nowIn('Mars/Olympus_Mons', at)).toEqual(nowIn('', at))
  })
})

describe('a width still changing', () => {
  it('is followed once, when it has stopped (the sidebar sliding open is a new width every frame)', () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const later = lastOnly(run, 120)
    for (let i = 0; i < 20; i++) { later(i); vi.advanceTimersByTime(16) }      // twenty frames
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(120)
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith(19)
    later(); later.stop(); vi.advanceTimersByTime(500)
    expect(run).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
