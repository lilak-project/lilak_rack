import { describe, expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { defineRack } from '../racklist/schema.js'
import { RackItemEditor } from '../racklist/editor.jsx'

// item.autoCreate: no 등록 button; a draft makes itself once something is typed, once.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const type = (el, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('autoCreate', () => {
  it('creates the draft by itself after typing, with no create button', async () => {
    vi.useFakeTimers()
    const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', autoCreate: true, tags: false,
      fields: [{ k: 'title', label: 'title', type: 'text' }] } })
    const onSave = vi.fn(async () => true)
    const onCreated = vi.fn()
    const box = document.createElement('div')
    const root = createRoot(box)
    await act(() => root.render(<RackItemEditor def={def} doc={{ items: [] }} rec={null} onSave={onSave} onCreated={onCreated} />))
    expect([...box.querySelectorAll('button')].some((b) => b.textContent === 'create' || b.classList.contains('rl-go'))).toBe(false)
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(onSave).not.toHaveBeenCalled()          // nothing typed: nothing made
    await act(() => type(box.querySelector('input'), 'Trip'))
    await act(async () => { vi.advanceTimersByTime(900) })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onCreated).toHaveBeenCalledTimes(1)
    const [r, stay] = onCreated.mock.calls[0]
    expect(r.title).toBe('Trip')
    expect(stay).toBe(true)
    await act(() => root.render(<RackItemEditor def={def} doc={{ items: [r] }} rec={r} onSave={onSave} onCreated={onCreated} />))
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(onCreated).toHaveBeenCalledTimes(1)     // the record now: not made twice
    await act(() => root.unmount())
    vi.useRealTimers()
  })

  // The three a review found (2026-11-30): revert, typing while it is made, closing while it is made.
  const setup = (onSave) => {
    let held = null, settle = null
    const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', autoCreate: true, tags: false,
      fields: [{ k: 'title', label: 'title', type: 'text' }],
      tool: (f, h) => { held = h; return { on: false, onPress: () => {} } } } })
    const onCreated = vi.fn()
    const box = document.createElement('div')
    const root = createRoot(box)
    const draw = (doc, rec) => act(() => root.render(<RackItemEditor def={def} doc={doc} rec={rec} onSave={onSave}
      onCreated={onCreated} onCancel={() => {}} guard={(fn) => { if (fn) settle = fn }} />))
    return { box, root, draw, onCreated, held: () => held, settle: () => settle() }
  }

  it('revert after it made itself keeps the record: its id and birth stay', async () => {
    vi.useFakeTimers()
    const onSave = vi.fn(async () => true)
    const t = setup(onSave)
    await t.draw({ items: [] }, null)
    await act(() => type(t.box.querySelector('input'), 'Trip'))
    await act(async () => { vi.advanceTimersByTime(900) })
    const [r] = t.onCreated.mock.calls[0]
    await t.draw({ items: [r] }, r)
    await act(() => t.held().onRevert())
    await act(async () => { vi.advanceTimersByTime(900) })
    const last = onSave.mock.calls.at(-1)[0].items
    expect(last).toHaveLength(1)
    expect(last[0].id).toBe(r.id)
    expect(last[0].createdAt).toBe(r.createdAt)
    expect(last[0].title).toBe('')
    await act(() => t.root.unmount())
    vi.useRealTimers()
  })

  it('typing while it is being made saves onto it, never a second record', async () => {
    vi.useFakeTimers()
    let done
    const onSave = vi.fn(() => new Promise((res) => { done = res }))
    const t = setup(onSave)
    await t.draw({ items: [] }, null)
    await act(() => type(t.box.querySelector('input'), 'Tri'))
    await act(async () => { vi.advanceTimersByTime(900) })          // the making starts and waits
    await act(() => type(t.box.querySelector('input'), 'Trip to GANIL'))
    await act(async () => { vi.advanceTimersByTime(900) })          // a second ask: it waits for the first
    expect(onSave).toHaveBeenCalledTimes(1)
    await act(async () => { done(true) })
    expect(t.onCreated).toHaveBeenCalledTimes(1)
    const [r] = t.onCreated.mock.calls[0]
    onSave.mockImplementation(async () => true)
    await t.draw({ items: [r] }, r)
    await act(async () => { vi.advanceTimersByTime(900) })
    const last = onSave.mock.calls.at(-1)[0].items
    expect(last.map((x) => [x.id, x.title])).toEqual([[r.id, 'Trip to GANIL']])
    expect(t.onCreated).toHaveBeenCalledTimes(1)
    await act(() => t.root.unmount())
    vi.useRealTimers()
  })

  it('closing while it is being made waits, and a failed making keeps the tab', async () => {
    let done
    const onSave = vi.fn(() => new Promise((res) => { done = res }))
    const t = setup(onSave)
    await t.draw({ items: [] }, null)
    await act(() => type(t.box.querySelector('input'), 'Trip'))
    let closed
    await act(async () => { t.settle().then((v) => { closed = v }) })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(closed).toBe(undefined)                                   // still waiting
    await act(async () => { done(false) })
    expect(closed).toBe(false)                                       // not saved: the tab stays
    // a save that throws does not leave it stuck: the next try makes it
    onSave.mockImplementationOnce(async () => { throw new Error('net') })
    await act(async () => { await t.settle().catch(() => {}) })
    onSave.mockImplementation(async () => true)
    await act(async () => { closed = await t.settle() })
    expect(closed).toBe(true)
    expect(t.onCreated).toHaveBeenCalledTimes(1)
    await act(() => t.root.unmount())
  })
})
