// @vitest-environment jsdom
// The kit's folder of files: tree, sorted list, find, kinds, the file shown (racklist/filelist.jsx).
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
vi.mock('lilak-ui/components/Select.jsx', () => ({ default: ({ children, value, onChange }) => <select value={value} onChange={onChange}>{children}</select> }))
import { RackFileBrowser, foldersOf } from '../racklist/filelist.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const files = [
  { path: 'z.pdf', size: 5, mtime: 10 }, { path: 'b.zip', size: 9, mtime: 20 },
  { path: 'figs/one.png', size: 2, mtime: 20 }, { path: 'figs/old/two.png', size: 3, mtime: 30 }, { path: 'data/x.csv', size: 4, mtime: 5 },
]
let box, root
const $ = (s) => [...box.querySelectorAll(s)]
const names = () => $('button.rl-file > :first-child').map((e) => e.textContent.trim())
const press = (el) => act(async () => el.click())
const key = (el, k) => act(async () => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
beforeEach(async () => {
  box = document.body.appendChild(document.createElement('div')); root = createRoot(box)
  await act(async () => root.render(<RackFileBrowser files={files} view={(f) => (/zip$/.test(f.path) ? '' : 'about:blank')} get={() => '#'}
    kinds={{ order: ['pic', 'doc'], of: (f) => (/png$/.test(f.path) ? 'pic' : 'doc'), name: (k) => k }} tools={(f, shut) => <button className="tool" onClick={shut}>{f.path}</button>} />))
})
afterEach(() => act(async () => { root.unmount(); box.remove() }))

it('folders come after the one they are in', () => {
  expect(foldersOf([{ path: 'a b/c/x' }, { path: 'a/z/x' }, { path: 'a/x' }])).toEqual(['a', 'a/z', 'a b', 'a b/c'])
})
it('sorts by the label pressed, folders first', async () => {
  expect(names()).toEqual(['data', 'figs', 'b.zip', 'z.pdf'])
  await press($('.rl-file-head > *')[2])      // size, the biggest first
  expect(names()).toEqual(['figs', 'data', 'b.zip', 'z.pdf'])
  await press($('.rl-file-head > *')[2])
  expect(names()).toEqual(['data', 'figs', 'z.pdf', 'b.zip'])
})
it('goes in and back, the tree with it', async () => {
  expect($('.rl-fl-dir').map((e) => e.textContent)).toHaveLength(3)      // the top, data, figs: old is folded
  await press($('.rl-fl-dir')[2])
  expect(names()).toEqual(['..', 'old', 'one.png'])
  expect($('.rl-fl-dir')).toHaveLength(4)
  await key($('button.rl-file')[2], 'Backspace')
  expect(names()[0]).toBe('data')
  await press($('.rl-fl-bar .rl-to')[0])      // back
  expect(names()[0]).toBe('..')
})
it('finds by kind over every folder', async () => {
  await act(async () => { const s = $('select')[0]; s.value = 'pic'; s.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(names()).toEqual(['figs/old/two.png', 'figs/one.png'])
})
it('opens a PDF pressed in a window of its own, not one come to by the arrows', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue({})
  await key($('button.rl-browse-f')[1], 'ArrowUp')
  await press($('button.rl-browse-f')[0])                  // the zip: on, so the arrows show
  await key($('button.rl-browse-f')[0], 'ArrowDown')
  expect(open).not.toHaveBeenCalled()
  await press($('button.rl-browse-f')[1])
  expect(open).toHaveBeenCalledTimes(1)
  expect($('.rl-fl-view iframe')).toHaveLength(0)
  expect($('.tool')).toHaveLength(1)                       // its bar stays
  open.mockRestore()
})
it('shows the file pressed, the arrows go on, and its tool shuts it', async () => {
  await press($('button.rl-browse-f')[0])
  expect($('.rl-fl-view')).toHaveLength(1)
  expect($('.rl-fl-view iframe')).toHaveLength(0)      // a zip is only downloaded
  await key($('button.rl-browse-f')[0], 'ArrowDown')
  expect($('.tool')[0].textContent).toBe('z.pdf')
  expect($('.rl-file.on')).toHaveLength(1)
  await press($('.tool')[0])
  expect($('.rl-fl-view')).toHaveLength(0)
})
