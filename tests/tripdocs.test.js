import { describe, it, expect } from 'vitest'
import { tripDoc, hasTripDoc, sameTripDoc } from '../activities/src-lilak/tripdocs.jsx'

const pac = { id: 'a1', name: 'RIKEN PAC', start: '2026-12-08', end: '2026-12-10', tripStart: '2026-12-07', tripEnd: '2026-12-11', tripKind: '국외' }

describe("an activity's trip document in Reports", () => {
  it('starts with its kind and the link back only: Reports fills the rest from the activity', () => {
    expect(tripDoc(pac, 'trip_plan')).toEqual({ kind: 'trip_plan', activity: { svc: 'activities', proj: expect.any(String), id: 'a1' } })
  })
  it('knows the document this activity already has, by kind', () => {
    const plan = { kind: 'trip_plan', activity: { svc: 'activities', proj: 'activities', id: 'a1' } }
    expect(sameTripDoc(pac, 'trip_plan')(plan)).toBe(true)
    expect(sameTripDoc(pac, 'trip_report')(plan)).toBe(false)
    expect(sameTripDoc({ id: 'a2' }, 'trip_plan')(plan)).toBe(false)
    expect(sameTripDoc(pac, 'trip_plan')({ kind: 'trip_plan' })).toBe(false)
  })
  it('is offered for a saved activity with a trip abroad only', () => {
    expect(hasTripDoc(pac)).toBe(true)
    expect(hasTripDoc({ ...pac, id: '' })).toBe(false)                    // not saved yet: nothing to tie it to
    expect(hasTripDoc({ ...pac, tripKind: '국내' })).toBe(false)
    expect(hasTripDoc({ ...pac, online: true })).toBe(false)
    expect(hasTripDoc({ ...pac, role: 'absence' })).toBe(false)
    expect(hasTripDoc({ ...pac, parent: { id: 'p' } })).toBe(false)       // a talk inside an event
  })
})
