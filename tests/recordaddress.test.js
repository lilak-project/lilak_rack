import { afterEach, describe, expect, it, vi } from 'vitest'

// A record's address is a real link: the page opened at it opens that record,
// and the address says which portal (and build) it came from.
const load = async (path, base = '/pp/note/note', service = {}) => {
  vi.resetModules()
  window.__PORTAL_BASE__ = base
  window.__PORTAL_SERVICE__ = service
  window.history.replaceState(null, '', path)
  return import('../racklist/portal.js')
}

afterEach(() => { delete window.__PORTAL_BASE__; delete window.__PORTAL_SERVICE__ })

describe('a page opened at a record address', () => {
  it('asks for that record and goes back to the list address', async () => {
    const { takeOpenRequest } = await load('/pp/note/note/notes/2026-11-19-Untitled-2?v=be78c94')
    expect(takeOpenRequest()).toBe('rec:notes:2026-11-19-Untitled-2')
    expect(window.location.pathname + window.location.search).toBe('/pp/note/note/')
  })
  it('keeps the other asks as they were', async () => {
    const { takeOpenRequest } = await load('/pp/note/note/?bare=1#open=abc')
    expect(takeOpenRequest()).toBe('abc')
    expect(window.location.search).toBe('?bare=1')
  })
  it('the list page itself asks nothing', async () => {
    const { takeOpenRequest } = await load('/pp/note/note/')
    expect(takeOpenRequest()).toBe('')
  })
})

describe('the address', () => {
  it('names the portal by its host when opened as localhost, with its version', async () => {
    await load('/pp/note/note/', '/pp/note/note', { host: 'kiki.local', version: 'be78c94' })
    const { recordPath } = await import('../racklist/pathline.jsx')
    expect(recordPath('notes', 'x')).toBe(`${window.location.protocol}//kiki.local${window.location.port ? `:${window.location.port}` : ''}/pp/note/note/notes/x?v=be78c94`)
  })
})
