import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useCmdKeys } from '../racklist/cmdkeys.js'

// The status bar's "Command mode · service" follows the portal's lilak:cmd message.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const say = (data, origin = window.location.origin) =>
  act(() => { window.dispatchEvent(new MessageEvent('message', { data, origin })) })

describe('service command mode', () => {
  it('is on while the portal says so, off when it says off, deaf to other origins', async () => {
    let on = null
    const Probe = () => { on = useCmdKeys(); return null }
    const root = createRoot(document.createElement('div'))
    await act(() => root.render(<Probe />))
    expect(on).toBe(false)
    await say({ type: 'lilak:cmd', on: true })
    expect(on).toBe(true)
    await say({ type: 'lilak:cmd', on: false }, 'https://elsewhere.example')
    expect(on).toBe(true)
    await say({ type: 'lilak:cmd', on: false })
    expect(on).toBe(false)
    await act(() => root.unmount())
  })
})
