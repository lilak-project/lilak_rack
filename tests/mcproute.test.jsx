import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { McpRoute, routeLine } from '../racklist/mcproute.jsx'

// The line a person hands an agent: which MCP connection reaches this project.
globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('MCP route', () => {
  it('names the connection, or the token when no client has used it', () => {
    expect(routeLine({ client: 'lilak-jobboard', token: 't1' }, 'note', 'notes-job')).toBe('MCP: lilak-jobboard › note/notes-job')
    expect(routeLine({ client: '', token: 'agents' }, 'note', '')).toBe('MCP: agents › note')
  })
  it('shows the best fit, folds the rest, and says so when none reaches', async () => {
    const answers = {
      'svc=note&proj=a': { routes: [{ client: 'lilak-manage', token: 'm', write: true }, { client: 'lilak-tag', token: 't', write: false }] },
      'svc=note&proj=b': { routes: [] },
    }
    globalThis.fetch = vi.fn(async (url) => ({ ok: true, json: async () => answers[url.split('?')[1]] }))
    const box = document.createElement('div')
    const root = createRoot(box)
    await act(async () => root.render(<McpRoute svc="note" proj="a" field={false} />))
    expect(box.querySelector('input').value).toBe('MCP: lilak-manage › note/a')
    expect(box.querySelector('details').textContent).toContain('MCP: lilak-tag › note/a')
    await act(async () => root.render(<McpRoute svc="note" proj="b" field={false} />))
    expect(box.querySelector('input')).toBe(null)
    expect(box.textContent.length).toBeGreaterThan(0)
    await act(() => root.unmount())
  })
})
