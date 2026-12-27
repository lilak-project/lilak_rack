import { describe, it, expect } from 'vitest'
import { tripDoc, hasTripDoc, sameTripDoc } from '../activities/src-lilak/tripdocs.jsx'

const pac = { id: 'a1', name: 'RIKEN PAC', start: '2026-12-08', end: '2026-12-10', tripStart: '2026-12-07', tripEnd: '2026-12-11', tripKind: '국외' }

describe("an activity's trip document in Reports", () => {
  it('starts with its kind and the link back only: paperwork fills the rest from the activity', () => {
    expect(tripDoc(pac)).toEqual({ kind: 'trip', activity: { svc: 'activities', proj: expect.any(String), id: 'a1' } })
  })
  it('knows the record this activity already has, one from before too, but no purchase', () => {
    const activity = { svc: 'activities', proj: 'activities', id: 'a1' }
    for (const kind of ['trip', 'trip_plan', 'trip_report']) expect(sameTripDoc(pac)({ kind, activity })).toBe(true)
    expect(sameTripDoc(pac)({ kind: 'purchase', activity })).toBe(false)
    expect(sameTripDoc({ id: 'a2' })({ kind: 'trip', activity })).toBe(false)
    expect(sameTripDoc(pac)({ kind: 'trip' })).toBe(false)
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
