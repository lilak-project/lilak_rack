// The notes beside this one in its flow, read before the step: shown at once unless the list knows a newer one.
import { beforeEach, expect, it, vi } from 'vitest'
import { readAhead, readNote, takeAhead } from '../note/src-lilak/ahead.js'
import { picSizes } from '../note/src-lilak/marks.js'
import { fileSrc } from '../note/src-lilak/api.js'

beforeEach(() => {
  globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 'a', version: '1', body: 'x', px: { 'p 1.png': [40, 30] } }) }))
})
it('is taken once, only at the version the list has, and read again only when that moved on', async () => {
  await readAhead('a', '1')
  await readAhead('a', '1')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(takeAhead('a', '1').body).toBe('x')
  expect(takeAhead('a', '1')).toBe(null)
  await readAhead('a', '1')
  expect(takeAhead('a', '2')).toBe(null)
})
it('brings the size of each picture', async () => {
  await readNote('a')
  expect(picSizes.get(fileSrc('p 1.png', 'a'))).toEqual([40, 30])
})
