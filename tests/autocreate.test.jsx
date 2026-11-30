import { describe, expect, it, vi } from 'vitest'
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
})
