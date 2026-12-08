import { describe, it, expect } from 'vitest'
import { programOf, programRows } from '../activities/src-lilak/program.jsx'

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
})
