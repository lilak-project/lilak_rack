import { expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
const { partAt } = await import('../paperwork/src-lilak/parts.jsx')
it('the part being read is the last whose heading reached the top; a heading not drawn is passed over', () => {
  expect(partAt([['a', 100], ['b', 400], ['c', 900]], 100)).toBe('a')
  expect(partAt([['a', -300], ['b', 100], ['c', 500]], 100)).toBe('b')
  expect(partAt([['a', 300], ['b', undefined], ['c', 900]], 100)).toBe('a')
})
