import { describe, it, expect } from 'vitest'
import { programOf, programRows, onNow, clockNow, nextUp } from '../activities/src-lilak/program.jsx'

const pac = { id: 'p', name: 'PAC' }
const t = (id, start, startTime, session, o = {}) => ({ id, name: id, start, startTime, session, parent: { id: 'p' }, ...o })
const items = [pac, t('c', '2026-12-09', '09:00', 'ZD-2'), t('b', '2026-12-08', '10:05', 'SAMURAI-1'), t('a', '2026-12-08', '09:45', 'SAMURAI-1'),
  t('d', '2026-12-08', '10:45', 'RI RING'), t('e', '2026-12-08', '11:05', 'SAMURAI-1'), { id: 'x', name: 'elsewhere', start: '2026-12-08', parent: { id: 'q' } }]

describe('the talks inside an event', () => {
  it('are those that say they are part of it, in the order they happen', () => {
    expect(programOf(pac, items).map((r) => r.id)).toEqual(['a', 'b', 'd', 'e', 'c'])
    expect(programOf({ id: 'none' }, items)).toEqual([])
    expect(programOf({}, items)).toEqual([])
  })
  it('are listed by day, then by session — a session that sits twice is two', () => {
    const rows = programRows(programOf(pac, items))
    expect(rows.map((d) => [d.day, d.sessions.map((s) => [s.session, s.talks.map((x) => x.id)])])).toEqual([
      ['2026-12-08', [['SAMURAI-1', ['a', 'b']], ['RI RING', ['d']], ['SAMURAI-1', ['e']]]],
      ['2026-12-09', [['ZD-2', ['c']]]],
    ])
  })
  it('light the one going on now: from its start to its end, an hour with no end', () => {
    const talk = { start: '2026-12-08', startTime: '10:45', endTime: '11:05' }
    expect(onNow(talk, { day: '2026-12-08', time: '10:45' })).toBe(true)
    expect(onNow(talk, { day: '2026-12-08', time: '11:04' })).toBe(true)
    expect(onNow(talk, { day: '2026-12-08', time: '11:05' })).toBe(false)
    expect(onNow(talk, { day: '2026-12-08', time: '10:44' })).toBe(false)
    expect(onNow(talk, { day: '2026-12-09', time: '10:50' })).toBe(false)
    expect(onNow({ start: '2026-12-10', startTime: '18:00', endTime: '' }, { day: '2026-12-10', time: '18:59' })).toBe(true)
    expect(onNow({ start: '2026-12-10', startTime: '18:00' }, { day: '2026-12-10', time: '19:00' })).toBe(false)
    expect(onNow({ start: '2026-12-10' }, { day: '2026-12-10', time: '09:00' })).toBe(false)
  })
  it('mark, in a break, the one that comes next today — none while one is on or the day is over', () => {
    const day = [{ id: 'a', start: '2026-12-08', startTime: '10:05', endTime: '10:25' }, { id: 'b', start: '2026-12-08', startTime: '10:45', endTime: '11:05' },
      { id: 'c', start: '2026-12-09', startTime: '09:00', endTime: '09:20' }]
    expect(nextUp(day, { day: '2026-12-08', time: '10:30' })).toBe('b')       // the coffee break
    expect(nextUp(day, { day: '2026-12-08', time: '08:00' })).toBe('a')       // before the first
    expect(nextUp(day, { day: '2026-12-08', time: '10:50' })).toBe(null)      // b is on
    expect(nextUp(day, { day: '2026-12-08', time: '12:00' })).toBe(null)      // the day's are over
    expect(nextUp(day, { day: '2026-12-07', time: '12:00' })).toBe(null)
  })
  it('read now as a clock in the zone does', () => {
    const at = new Date('2026-12-08T01:50:00Z')
    expect(clockNow('Asia/Seoul', at)).toEqual({ day: '2026-12-08', time: '10:50' })
    expect(clockNow('Mars/Olympus', at)).toEqual(clockNow('', at))
  })
})
