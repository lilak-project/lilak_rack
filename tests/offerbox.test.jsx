import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { typeOf } from '../racklist/types.jsx'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))

// The tags field's own list under its box: typing narrows it, a press or ↓ Enter puts the tag on, a new word is still free.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })))
const Edit = typeOf({ type: 'tags' }).Edit
const field = { k: 'tags', label: 'tags', type: 'tags' }
const ctx = { def: { item: { key: 'items' }, classes: [] }, doc: { items: [{ tags: ['STARK', 'TPC', 'worn'] }] } }

describe('the tags box', () => {
  it('offers, narrows, picks, and still takes a new word', async () => {
    const box = document.createElement('div'); document.body.append(box)
    const onChange = vi.fn()
    await act(() => createRoot(box).render(<Edit value={['worn']} onChange={onChange} field={field} ctx={ctx} />))
    const input = box.querySelector('input')
    const offers = () => [...box.querySelectorAll('.lk-list > [role=option]')].map((d) => d.textContent)
    const type = (v) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const key = (k) => act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
    expect(offers()).toEqual([])
    await act(() => input.focus())
    expect(offers()).toEqual(['STARK', 'TPC'])
    await type('tp')
    expect(offers()).toEqual(['TPC'])
    await act(() => box.querySelector('.lk-list > [role=option]').click())
    expect(onChange).toHaveBeenLastCalledWith(['worn', 'TPC'])
    expect(offers()).toEqual([])
    await key('ArrowDown'); await key('Enter')
    expect(onChange).toHaveBeenLastCalledWith(['worn', 'STARK'])
    await type('brand new'); await key('Enter')
    expect(onChange).toHaveBeenLastCalledWith(['worn', 'brand new'])
  })
})
