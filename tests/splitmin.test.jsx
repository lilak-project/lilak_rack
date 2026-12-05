import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useRackList, SPLIT_MIN } from '../racklist/list.js'

// The list stays beside an open editor from splitMin up: 760 for every service, a
// service's own def.splitMin when it says otherwise.
globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function listShown(splitMin) {
  let L = null
  const Probe = () => { L = useRackList({ key: `t${splitMin}`, fixed: [{ id: 'all' }], splitMin }); return null }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  await act(async () => L.panes.open({ id: 'item:1', kind: 'item', who: '1', label: 'one' }))
  const shown = L.showList
  await act(() => root.unmount())
  return shown
}

describe('list beside an editor', () => {
  it('needs 760 px by default, and what a service says otherwise', async () => {
    window.innerWidth = 900
    expect(SPLIT_MIN).toBe(760)
    expect(await listShown(SPLIT_MIN)).toBe(true)      // side by side at 900
    expect(await listShown(1180)).toBe(false)          // a service that wants more: the editor takes the width
    window.innerWidth = 700
    expect(await listShown(SPLIT_MIN)).toBe(false)
  })
})
