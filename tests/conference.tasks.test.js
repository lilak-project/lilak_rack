import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { markId, markOf, withMark, byStatus, openTasks, fromAuthors, appliesTo, canRequest, marksWithout, travelOf } from '../conference/src-lilak/tasks.js'
import { optionsOf } from '../conference/src-lilak/TaskMarks.jsx'

// conference Tasks: one mark per participant and task; no mark is the first status.
const visa = { id: 'v', name: 'visa', statuses: [{ key: 'no', done: true }, { key: 'need' }, { key: 'asked' }, { key: 'granted', done: true }] }
const abs = { id: 'a', name: 'abstract', roles: ['speaker'], statuses: [{ key: 'none' }, { key: 'sent' }, { key: 'oral', done: true, makes: 'oral' }] }
const doc = { tasks: [visa, abs], marks: [], participants: [{ id: 'p1', roles: ['speaker'] }, { id: 'p2', roles: [] }] }

describe('conference tasks', () => {
  it('reads the first status when nothing is marked, and writes one record per pair', () => {
    expect(markOf(doc, 'p1', visa).status).toBe('no')
    const marks = withMark(doc, 'p1', visa, { status: 'asked', values: { letter: '2027-07-01' } }, 't1', 'kim')
    expect(marks).toEqual([{ id: 'p1:v', participant: 'p1', task: 'v', status: 'asked', values: { letter: '2027-07-01' }, updatedAt: 't1', by: 'kim' }])
    const again = withMark({ ...doc, marks }, 'p1', visa, { status: 'granted' }, 't2')
    expect(again).toHaveLength(1)
    expect(again[0]).toMatchObject({ id: markId('p1', 'v'), status: 'granted', values: { letter: '2027-07-01' } })
  })
  it('groups the people a task concerns by status, and counts what is open', () => {
    const d = { ...doc, marks: withMark(doc, 'p1', abs, { status: 'sent' }) }
    expect(byStatus(d, abs).map((g) => [g.key, g.people.map((p) => p.id)])).toEqual([['none', []], ['sent', ['p1']], ['oral', []]])
    expect(appliesTo(abs, d.participants[1])).toBe(false)
    expect(openTasks(d, d.participants[0]).map((t) => t.id)).toEqual(['a'])   // visa 'no' counts as done
    expect(openTasks(d, d.participants[1]).map((t) => t.id)).toEqual([])
    expect(marksWithout(d, 'a')).toEqual([])
  })
  it('narrows a task by attendance and by another task reached (visa need → invitation letter)', () => {
    const letter = { id: 'l', name: 'letter', attend: ['registered', 'confirmed'], after: 'v', afterStatus: 'need, asked' }
    const d = { tasks: [visa, letter], marks: [], participants: [{ id: 'p1', attend: 'confirmed' }, { id: 'p2', attend: 'invite' }] }
    expect(appliesTo(letter, d.participants[0], d)).toBe(false)            // visa still 'no'
    const d2 = { ...d, marks: withMark(d, 'p1', visa, { status: 'need' }) }
    expect(appliesTo(letter, d2.participants[0], d2)).toBe(true)
    expect(appliesTo(letter, { ...d2.participants[1] }, d2)).toBe(false)   // not coming yet
  })
  it('the default tasks are whole: ids fixed and unique, statuses with a done one, conditions that point at real tasks and statuses', () => {
    const list = JSON.parse(readFileSync('conference/backend/default_tasks.json', 'utf8'))   // vitest runs in lilak_rack/
    expect(list).toHaveLength(25)
    expect(new Set(list.map((t) => t.id)).size).toBe(25)
    const types = ['date', 'dates', 'text', 'number', 'check', 'select', 'file']
    for (const t of list) {
      expect(['loc', 'participant'], `${t.id} kind`).toContain(t.type)
      expect(t.statuses.some((x) => x.done), t.id).toBe(true)
      expect(new Set(t.statuses.map((x) => x.key)).size, t.id).toBe(t.statuses.length)
      for (const f of t.fields) expect(types, `${t.id}.${f.k}`).toContain(f.type)
      if (t.after) {
        const before = list.find((x) => x.id === t.after)
        expect(before, t.id).toBeTruthy()
        for (const k of t.afterStatus.split(',').map((x) => x.trim())) expect(before.statuses.map((x) => x.key), `${t.id} after ${k}`).toContain(k)
      }
    }
    // no sensitive field among them, and no file where a receipt would go
    const keys = list.flatMap((t) => t.fields.map((f) => `${t.id}.${f.k}`)).join(' ')
    expect(keys).not.toMatch(/passport|card|account|birth/i)
    expect(list.find((t) => t.id === 'payment').fields.some((f) => f.type === 'file')).toBe(false)
    // the abstract's twelve tracks, one with a comma of its own, read as twelve
    const track = list.find((t) => t.id === 'abstract').fields.find((f) => f.k === 'track')
    expect(optionsOf(track)).toHaveLength(12)
    expect(optionsOf(track)).toContain('New facilities, instrumentation and detectors')
    expect(optionsOf({ options: 'KRW, USD, EUR' })).toEqual(['KRW', 'USD', 'EUR'])
    // arrival and departure live in the itinerary task now
    const d = { tasks: list, marks: [], participants: [{ id: 'p1', attend: 'confirmed' }] }
    const marks = withMark(d, 'p1', list.find((t) => t.id === 'itinerary'), { values: { arrive: '2027-09-26', depart: '2027-10-01' } })
    expect(travelOf({ ...d, marks }, 'p1')).toEqual({ arrive: '2027-09-26', depart: '2027-10-01' })
  })
  it('a letter concerns whoever needs a visa, or whoever asked for one without a visa', () => {
    const letter = { id: 'l', name: 'letter', after: 'v', afterStatus: 'need', orRequested: true,
      statuses: [{ key: 'no', done: true }, { key: 'asked' }, { key: 'sent', done: true }] }
    const d = { tasks: [visa, letter], marks: [], participants: [{ id: 'p1' }] }
    const p = d.participants[0]
    expect(appliesTo(letter, p, d)).toBe(false)
    expect(canRequest(letter, p, d)).toBe(true)                      // shown, to be asked for
    const asked = { ...d, marks: withMark(d, 'p1', letter, { status: 'asked' }) }
    expect(appliesTo(letter, p, asked)).toBe(true)                   // asked: theirs, and open
    expect(openTasks(asked, p).map((t) => t.id)).toEqual(['l'])
    expect(canRequest(letter, p, asked)).toBe(false)
    const needs = { ...d, marks: withMark(d, 'p1', visa, { status: 'need' }) }
    expect(appliesTo(letter, p, needs)).toBe(true)                   // a visa needed: theirs
  })
  it('brings in only the authors not yet participants', () => {
    const d = { participants: [{ id: 'p1', person: { svc: 'authors', id: 'au1' } }] }
    let n = 0
    const made = fromAuthors(d, [{ id: 'au1', engFirst: 'A' }, { id: 'au2', engFirst: 'B' }], 'nusym2027', (a) => a.engFirst, () => `new${++n}`)
    expect(made.map((p) => [p.id, p.person.id, p.person.proj, p.person.label, p.attend])).toEqual([['new1', 'au2', 'nusym2027', 'B', 'invite']])
  })
})
