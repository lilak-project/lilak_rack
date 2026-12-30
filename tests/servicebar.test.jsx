import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// The whole page drawn once: a name used before it is made leaves every service blank, and nothing else here draws it.
it('a service draws; its title bar has the menu and the tabs, the rest is in the menu', async () => {
  const kept = new Map()
  vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) })
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const { RackService } = await import('../racklist/service.jsx')
  const def = { name: 'x', title: 'X', key: 'x', source: { load: async () => ({ version: 1, things: [{ id: 'a', name: 'first' }] }), save: async () => ({}) },
    item: { key: 'things', noun: 'thing', allLabel: 'all', label: 'name', columns: ['name'], fields: [{ k: 'name', label: 'Name', col: 100 }] } }
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  await act(async () => { root.render(<RackService def={def} />) })
  await act(async () => { await new Promise((r) => { setTimeout(r, 50) }) })
  const bar = box.querySelector('.rl-bar')
  expect([...bar.children].map((x) => x.classList[0])).toEqual(['rl-bar-lead', 'rl-tabs'])
  const rail = [...box.querySelectorAll('.rl-rail .rl-btn')].map((b) => b.textContent)
  for (const re of [/^(Reload|새로고침)$/i, /^(Reopen|다시 열기) \(0\)$/, /^(All tabs|모든 탭)$/i]) expect(rail.some((t) => re.test(t)), String(re)).toBe(true)
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})
