// Several of a class's records edited at once (service.jsx `pick`): a many-valued field whose type has a
// short form ('' = every one) gains or loses one value on each, and keeps what else each had.
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { RackBulkEditor } from '../racklist/bulk.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

let put
const all = ['a', 'b']
const type = {
  empty: () => [], items: (v) => (v === '' ? all : v), text: (v) => [].concat(v).join(),
  tidy: (v, _f, doc) => (doc && all.every((k) => v.includes(k)) ? '' : v),
  Edit: ({ value, onChange }) => { put = onChange; return <i className="val">{JSON.stringify(value)}</i> },
}
const def = { unit: ' columns', classes: [], item: { key: 'columns', noun: 'column', label: (r) => r.name, fields: [{ k: 'on', label: 'on', type, bulk: true }] } }

async function edit(values, click) {
  const doc = { columns: values.map((on, i) => ({ id: `${i}`, name: `c${i}`, on })) }
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  let out = null
  await act(async () => root.render(<RackBulkEditor def={def} doc={doc} ids={values.slice(0, 2).map((_, i) => `${i}`)} onSave={(p) => { out = p.columns; return true }} />))
  const val = box.querySelector('.val').textContent
  await act(async () => click(box))
  await act(async () => [...box.querySelectorAll('button')].find((b) => !b.disabled && /^(save|저장)$/i.test(b.title)).click())
  await act(async () => root.unmount())
  return [val, out.map((r) => r.on)]
}

it('adds to each, takes off each, and leaves the one not picked', async () => {
  expect(await edit([['a'], '', ['a']], () => put(''))).toEqual(['["a"]', ['', '', ['a']]])
  expect(await edit([['a'], '', ['a']], () => put([]))).toEqual(['["a"]', [[], ['b'], ['a']]])
  expect(await edit([['a'], ['b'], ''], () => put(['b']))).toEqual(['[]', ['', ['b'], '']])
})

it('opens every one of them, each in its own tab', async () => {
  const doc = { columns: [0, 1, 2].map((i) => ({ id: `${i}`, name: `c${i}`, on: [] })) }, opened = []
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  await act(async () => root.render(<RackBulkEditor def={def} doc={doc} ids={['0', '2']} ctx={{ openItem: (id) => opened.push(id) }} onSave={() => true} />))
  await act(async () => [...box.querySelectorAll('button')].find((b) => /open all|모두 열기/i.test(b.textContent)).click())
  await act(async () => root.unmount())
  expect(opened).toEqual(['0', '2'])
})
