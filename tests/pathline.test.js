import { describe, expect, it } from 'vitest'
import { pathPart } from '../racklist/pathline.jsx'

// A record address pasted in a chat is one link: what ends a link is %-written, Hangul stays.
describe('record address', () => {
  it('writes out spaces and the like, keeps Hangul, and decodes back to the id', () => {
    const id = '2026-12-02-프로젝트 에이전트 가이드라인 — job-set에서 노트와 잡을 다루는 법?'
    const part = pathPart(id)
    expect(part).toBe('2026-12-02-프로젝트%20에이전트%20가이드라인%20—%20job-set에서%20노트와%20잡을%20다루는%20법%3F')
    expect(part).not.toMatch(/\s/)
    expect(decodeURIComponent(part)).toBe(id)
    for (const c of ['"', "'", '<', '>', '#', '%', '`', '[', ']', '|', '\t']) expect(decodeURIComponent(pathPart(`a${c}b`))).toBe(`a${c}b`)
    expect(pathPart('plain-id_1.md')).toBe('plain-id_1.md')
    // a file's id keeps to one part of the path (MCP splits on /)
    expect(pathPart('nptool_runner:jungwoo/atomx_12C/a.mac')).toBe('nptool_runner:jungwoo%2Fatomx_12C%2Fa.mac')
  })
})
