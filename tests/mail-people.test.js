import { describe, it, expect } from 'vitest'
import { bookOf, emailOf, splitName, withPerson } from '../mail/src-lilak/people.js'

const doc = { affiliations: [{ id: 'i', name: 'IBS' }], authors: [
  { id: 'a', korFamily: '김', korGiven: '철수', nick: '철', emails: ['C@ibs.test', 'c@gm.test'], affiliations: [{ tag: 'i' }] },
  { id: 'b', engFirst: 'Ann', engLast: 'Lee', emails: [] }] }

describe('mail people', () => {
  it('labels every address as nickname (affiliation), and keeps the nickname out of headers', () => {
    expect(bookOf(doc).get('c@gm.test')).toMatchObject({ label: '철 (IBS)', name: '김철수' })
    expect(emailOf('"x" <C@IBS.test>')).toBe('c@ibs.test')
    expect(bookOf(doc).get('c@gm.test').nth).toBe(2)      // which of the person's addresses
    const own = { affiliations: doc.affiliations, authors: [{ ...doc.authors[0], emailNicks: { 'c@gm.test': '집' } }] }
    expect(bookOf(own).get('c@gm.test')).toMatchObject({ label: '집 (IBS)', nth: 0, name: '김철수' })
  })
  it('splits names', () => {
    expect(splitName('김 철수')).toEqual({ korFamily: '김', korGiven: '철수' })
    expect(splitName('Lee, Ann B')).toMatchObject({ engFirst: 'Ann', engMiddle: 'B', engLast: 'Lee' })
  })
  it('adds the address to the one person of that name, else makes one, and loses nobody', () => {
    const had = withPerson(doc, { email: 'a@x.test', name: 'Ann Lee', nick: '', affil: 'ibs' })
    expect(had.authors).toHaveLength(2)
    expect(had.authors[1]).toMatchObject({ id: 'b', emails: ['a@x.test'], repEmail: 'a@x.test', affiliations: [{ tag: 'i', current: true }] })
    expect(had.affiliations).toHaveLength(1)
    const made = withPerson(doc, { email: 'n@x.test', name: '박영희', nick: '', affil: 'UST' })
    expect(made.authors).toHaveLength(3)
    expect(made.affiliations).toHaveLength(2)
    const team = withPerson(doc, { email: 't@x.test', name: 'atomx team', nick: '', affil: '', kind: 'shared' })
    expect(team.authors[2]).toMatchObject({ kind: 'shared', nick: 'atomx team' })
    expect(bookOf(team).get('t@x.test')).toMatchObject({ label: 'atomx team', shared: true, name: '' })
  })
})
