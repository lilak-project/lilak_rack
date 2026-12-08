import { describe, it, expect } from 'vitest'
import { hhmm } from '../racklist/types.jsx'

describe('a time field', () => {
  it('keeps what is a time of day, as HH:MM', () => {
    expect(hhmm('9')).toBe('09:00')
    expect(hhmm('9:05')).toBe('09:05')
    expect(hhmm('930')).toBe('09:30')
    expect(hhmm('13.10')).toBe('13:10')
    expect(hhmm('')).toBe('')
  })
  it('keeps nothing of what is not one', () => {
    expect(hhmm(':')).toBe('')
    expect(hhmm('soon')).toBe('')
    expect(hhmm('25:00')).toBe('')
    expect(hhmm('12:75')).toBe('')
  })
})
