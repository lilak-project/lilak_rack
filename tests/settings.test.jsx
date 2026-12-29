import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { RackSwitch, ServiceInfo, SettingCard } from '../racklist/settings.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('a switch says what it becomes, once; typed changes light the floppy; the info card counts', async () => {
  const set = vi.fn(), save = vi.fn()
  const box = document.createElement('div')
  const root = createRoot(box)
  const card = (dirty) => <SettingCard icon="info" title="t" dirty={dirty} onSave={save}><RackSwitch value onChange={set} label="x" /></SettingCard>
  const floppy = () => [...box.querySelectorAll('.rl-card-band button')].at(-1)
  await act(async () => root.render(card(false)))
  const [on, off] = box.querySelectorAll('.rl-switch button')
  await act(async () => { on.click(); off.click(); floppy().click() })
  expect(set.mock.calls).toEqual([[false]])      // pressing what it already is does nothing
  expect(save).not.toHaveBeenCalled()
  expect(floppy().textContent).toMatch(/^(save|저장)$/i)      // a word, not a bare icon
  await act(async () => root.render(card(true)))
  await act(async () => floppy().click())
  expect(save).toHaveBeenCalledTimes(1)

  // a service with no files, no stored classes and no version still has its card
  const def = { item: { key: 'notes', noun: 'note', fields: [{ k: 'pdf', type: 'file', label: 'PDF' }] }, classes: [{ k: 'g', label: 'G', stored: true }, { k: 'n', label: 'N' }] }
  await act(async () => root.render(<ServiceInfo def={def} doc={{ notes: [{ pdf: { path: '/a' } }, {}] }} />))
  const text = box.querySelector('.rl-mono').textContent
  expect(text).toContain('note 2 · G 0 · ')
  expect(text).not.toContain('version')
  await act(() => root.unmount())
})
