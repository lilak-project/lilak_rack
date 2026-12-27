// Only a pale service colour takes a line of its own (rack.css [style*="--rk-brand-l"]).
import { expect, it } from 'vitest'
import { brandStyle } from '../racklist/portal.js'

it('a pale colour gets a line, a dark one none', () => {
  expect(brandStyle('#ffd93d')['--rk-brand-l']).toBeTruthy()
  for (const c of ['#0f766e', '#008cb4', '#c2410c']) expect(brandStyle(c)).not.toHaveProperty('--rk-brand-l')
  expect(brandStyle('')).toEqual({})
})
