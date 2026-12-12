import { describe, it, expect } from 'vitest'
import { firstTabId } from '../racklist/schema.js'

const def = (o = {}) => ({ item: { key: 'things' }, classes: [], ...o })

describe('the tab a page opens on', () => {
  it('is the items tab unless something leads', () => {
    expect(firstTabId(def())).toBe('all')
    expect(firstTabId(def({ item: { key: 'things', tabId: 'things' } }))).toBe('things')
    expect(firstTabId(def({ calendar: { start: 'start' } }))).toBe('all')
  })
  it('is the calendar when it leads (activities)', () => {
    expect(firstTabId(def({ calendar: { start: 'start', lead: true } }))).toBe('calendar')
  })
  it('is a leading class or a leading tab of the service before the calendar', () => {
    expect(firstTabId(def({ calendar: { lead: true } }), [{ id: 'mine', lead: true }])).toBe('mine')
    expect(firstTabId(def({ calendar: { lead: true }, classes: [{ k: 'tasks', lead: true }] }), [{ id: 'mine', lead: true }])).toBe('cls:tasks')
    expect(firstTabId(def({ classes: [{ k: 'hidden', lead: true, tab: false }] }))).toBe('all')
  })
})
