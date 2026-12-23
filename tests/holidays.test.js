import { describe, it, expect } from 'vitest'
import { countryOf } from '../racklist/zone.js'
import { holidayNames, daysOff } from '../racklist/calendar.jsx'

describe('the calendar\'s public holidays', () => {
  it('a zone stands for one of four countries, or for none', () => {
    expect(countryOf('Asia/Seoul')).toBe('KR')
    expect(countryOf('Asia/Tokyo')).toBe('JP')
    expect(countryOf('Asia/Shanghai')).toBe('CN')
    expect(countryOf('America/Chicago')).toBe('US')      // 텍사스
    expect(countryOf('America/Detroit')).toBe('US')      // 미시간
    expect(countryOf('Europe/Paris')).toBe('')
    expect(countryOf('America/Toronto')).toBe('')        // America/, and not the United States
    expect(countryOf(undefined)).toBe('')
  })
  it('names by day, both names where two fall on one day', () => {
    expect(holidayNames([{ day: '2026-10-09', name: '한글날' }, { day: '2026-05-05', name: '어린이날' }, { day: '2026-05-05', name: '부처님오신날' }]))
      .toEqual({ '2026-10-09': '한글날', '2026-05-05': '어린이날 · 부처님오신날' })
    expect(holidayNames(null)).toEqual({})
    expect(holidayNames([{ day: '', name: 'x' }, { day: '2026-01-01' }])).toEqual({})
  })
  it('a day off of one\'s own: its days are named, orange where no public holiday is, and it stays drawn', () => {
    const off = { r: { kind: '휴일' }, s: '2026-12-24', e: '2026-12-26', label: '연말 휴무' }
    const talk = { r: { kind: '세미나' }, s: '2026-12-24', e: '2026-12-24', label: 'talk' }
    const feed = { r: { name: 'x' }, ext: {}, s: '2026-12-24', e: '2026-12-24' }
    const isOff = (r) => r.kind === '휴일'
    const got = daysOff([off, talk, feed], isOff, { '2026-12-25': '기독탄신일' }, true)
    expect(got.events).toEqual([off, talk, feed])
    expect(got.holidays).toEqual({ '2026-12-24': '연말 휴무', '2026-12-25': '기독탄신일 · 연말 휴무', '2026-12-26': '연말 휴무' })
    expect([...got.ownDays]).toEqual(['2026-12-24', '2026-12-26'])
    // 휴일 off in the legend: no mark, the bar stays.
    const hid = daysOff([off, talk], isOff, {}, false)
    expect(hid.events).toEqual([off, talk])
    expect(hid.holidays).toEqual({})
    // Its group off: no bar, the mark stays.
    const grp = daysOff([off, talk], isOff, {}, true, (ev) => ev !== off)
    expect(grp.events).toEqual([talk])
    expect([...grp.ownDays]).toEqual(['2026-12-24', '2026-12-25', '2026-12-26'])
  })
})
