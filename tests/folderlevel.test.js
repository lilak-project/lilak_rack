import { describe, expect, it } from 'vitest'
import { folderLevel } from '../racklist/files.jsx'

// A record's folder is listed a level at a time, as the kit's folder list draws it (#38).
const files = [
  { path: 'a.pdf', size: 1, mtime: 10 },
  { path: 'figs/one.png', size: 2, mtime: 20 },
  { path: 'figs/old/two.png', size: 3, mtime: 30 },
  { path: 'data/x.csv', size: 4, mtime: 5 },
]

describe('a folder, a level at a time', () => {
  it('shows its folders and its own files at the top, nothing to go up to', () => {
    const at = folderLevel(files)
    expect(at.up).toBe(null)
    expect(at.dirs.map((d) => d.name)).toEqual(['data', 'figs'])
    expect(at.files.map((f) => f.name)).toEqual(['a.pdf'])
  })
  it('goes into a folder, with the way back up', () => {
    const at = folderLevel(files, 'figs')
    expect([at.up, at.dirs.map((d) => d.name), at.files.map((f) => f.path)]).toEqual(['', ['old'], ['figs/one.png']])
    expect(folderLevel(files, 'figs/old').up).toBe('figs')
  })
  it('dates a folder by the newest file in it', () => {
    expect(folderLevel(files).dirs.find((d) => d.name === 'figs').mtime).toBe(30)
  })
})
