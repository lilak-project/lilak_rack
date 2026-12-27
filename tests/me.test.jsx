// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const ME = { proj: 'authors', id: 'p1', names: ['홍길동', 'Gil Dong Hong', 'G. D. Hong'], emails: ['gd@example.org'] }
const store = new Map()
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() })
let kept, root
beforeEach(() => {
  vi.resetModules(); localStorage.clear(); kept = { me: ME }
  globalThis.fetch = vi.fn(async (url, o) => {
    if (o?.method === 'PUT' && kept.takes !== false) kept = { ...JSON.parse(o.body) }
    return { ok: true, status: 200, json: async () => ({ prefs: kept.takes === false ? {} : kept }) }
  })
})
afterEach(() => { act(() => root?.unmount()); root = null })
const draw = async (el) => {
  const box = document.createElement('div')
  root = createRoot(box)
  await act(async () => { root.render(el) })
  return box
}

it('a link is me by its record, a name by the whole of it, an address by itself', async () => {
  localStorage.setItem('lilak.me', JSON.stringify(ME))
  const { isMe } = await import('../racklist/me.jsx')
  expect(isMe({ id: 'p1', label: 'anything' })).toBe(true)
  expect(isMe({ id: 'p2', label: '홍길동' })).toBe(false)             // another person of the same name
  expect(isMe({ label: '홍길동' })).toBe(true)
  for (const w of ['홍길동', '홍 길동', 'gil dong hong', 'G.D. Hong', 'GD@example.org']) expect(isMe(w), w).toBe(true)
  for (const w of ['', null, undefined, '길동', '홍길동전', 'Hong', 'gd@example.com', {}]) expect(isMe(w), String(w)).toBe(false)
  expect(isMe(['Someone', 'Gil Dong Hong'])).toBe(true)
})

it('nobody chosen: nothing is me', async () => {
  const { isMe } = await import('../racklist/me.jsx')
  expect(isMe('홍길동')).toBe(false)
  expect(isMe({ id: undefined, label: '' })).toBe(false)
})

it('the account is asked, and what is drawn follows it', async () => {
  const { useMe, Who } = await import('../racklist/me.jsx')
  const Page = () => { useMe(); return <Who>홍길동</Who> }
  const box = await draw(<Page />)
  expect(box.querySelector('.rl-me')?.textContent).toBe('홍길동')
  expect(JSON.parse(localStorage.getItem('lilak.me')).id).toBe('p1')
})

it('chosen and undone; a portal that does not keep it says so', async () => {
  kept = {}
  const { setMe, isMe } = await import('../racklist/me.jsx')
  await setMe(ME)
  expect(isMe('홍길동')).toBe(true)
  await setMe(null)
  expect(isMe('홍길동')).toBe(false)
  expect(localStorage.getItem('lilak.me')).toBe(null)
  kept = { takes: false }
  await expect(setMe(ME)).rejects.toThrow()
  expect(isMe('홍길동')).toBe(false)
})

it('a person column marks mine: the text itself, or who the record says it is', async () => {
  localStorage.setItem('lilak.me', JSON.stringify(ME))
  const { typeOf } = await import('../racklist/types.jsx')
  const T = typeOf({ type: 'text' })
  const cell = async (v, field, rec) => { act(() => root?.unmount()); return (await draw(<>{T.cell(v, { field, rec })}</>)) }
  expect((await cell('홍길동', { person: true })).querySelector('.rl-me')).toBeTruthy()
  expect(T.cell('임꺽정', { field: { person: true } })).toBe('임꺽정')       // bare words: the list's search lights them
  expect((await cell('홍길동', {})).querySelector('.rl-me')).toBe(null)
  expect((await cell('홍길동', { person: (r) => ({ id: r.id }) }, { id: 'p2' })).querySelector('.rl-me')).toBe(null)
  const R = typeOf({ type: 'ref' }), ctx = { field: { type: 'ref', to: 'people' }, def: {}, doc: {} }
  expect(R.cell({ id: 'p1', label: 'Gil' }, ctx).props.className).toBe('rl-me')
  expect(R.cell({ id: 'p2', label: '홍길동' }, ctx)).toBe('홍길동')
  expect(R.cell(null, ctx)).toBe('·')
  expect((await cell('', { person: true })).textContent).toBe('·')
})
