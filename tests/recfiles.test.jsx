// @vitest-environment jsdom
// Paperwork: more than ten files open in an editor tab, whose changes reach the record.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
vi.mock('lilak-ui/components/Select.jsx', () => ({ default: () => null }))
import { Folder, RecFiles } from '../paperwork/src-lilak/files.jsx'
import { Photos } from '../paperwork/src-lilak/parts.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const rec = (n) => ({ id: 'r1', kind: 'purchase', goods: 'cup', docs: Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `a${i}.zip` })) })
const draw = async (node) => {
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  await act(async () => root.render(node))
  return { box, off: () => act(async () => root.unmount()) }
}
const press = (el) => act(async () => el.click())
const takeOutFirst = async (box) => { await press(box.querySelector('.rl-browse-f')); await press(box.querySelector('.rl-fl-view .rl-danger')) }

it('ten files are listed in the form, of eleven the first ten and a button to the tab', async () => {
  const openEdit = vi.fn()
  const few = await draw(<Folder value={[]} onChange={() => {}} ctx={{ openEdit }} rec={rec(10)} patch={() => {}} />)
  expect(few.box.querySelectorAll('.rl-browse-f')).toHaveLength(10)
  const many = await draw(<Folder value={[]} onChange={() => {}} ctx={{ openEdit }} rec={rec(11)} patch={() => {}} />)
  expect(many.box.querySelectorAll('.rl-browse-f')).toHaveLength(10)
  await press(many.box.querySelector('.rp-more'))
  expect(openEdit.mock.calls[0][0]).toMatchObject({ kind: 'files', who: 'r1' })
  await few.off(); await many.off()
})

it('a file taken out in the tab: through the open form, else saved straight', async () => {
  const commit = vi.fn(), patch = vi.fn(), r = rec(11)
  const api = { doc: { reports: [r, { id: 'other' }] }, commit, setNote: () => {} }
  const tab = await draw(<RecFiles tab={{ who: 'r1' }} api={api} />)
  await takeOutFirst(tab.box)
  const [mine, other] = commit.mock.calls[0][0].reports
  expect(mine.docs.map((f) => f.id)).toEqual(r.docs.slice(1).map((f) => f.id))
  expect(other).toEqual({ id: 'other' })
  const form = await draw(<Folder value={r.docs} onChange={() => {}} ctx={{ openEdit() {} }} rec={{ ...r, memo: 'typed' }} patch={patch} />)
  await takeOutFirst(tab.box)
  expect(commit).toHaveBeenCalledTimes(1)
  expect(patch.mock.calls[0][0].docs).toHaveLength(10)
  await form.off(); await tab.off()
})

it('of eleven photos ten are drawn, the rest after a press', async () => {
  const eleven = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `p${i}.jpg` }))
  const { box, off } = await draw(<Photos value={eleven} onChange={() => {}} ctx={{}} />)
  expect(box.querySelectorAll('figure')).toHaveLength(10)
  await press(box.querySelector('.rp-more'))
  expect(box.querySelectorAll('figure')).toHaveLength(11)
  await off()
})
