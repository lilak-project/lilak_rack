import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { readTable, writeTable, cellsOf, setCell, addRow, delRow, addCol, delCol, cellTyped, nextCell, editableTable } from '../note/src-lilak/tabled.js'
import { tableInput } from '../note/src-lilak/liveedit.js'

const T = '| a | b |\n| --- | :---: |\n| 1 | 2 |\n| 3 | 4 |'

describe('a table as rows of cells', () => {
  it('reads and writes back what it read', () => {
    expect(writeTable(readTable(T))).toBe(T)
    expect(readTable(T).rows).toEqual([['a', 'b'], ['1', '2'], ['3', '4']])
    expect(readTable(T).rule).toEqual(['---', ':---:'])
  })
  it('keeps a pipe written in a cell, and a row short of cells is filled', () => {
    expect(cellsOf('| x \\| y | `z` |')).toEqual(['x \\| y', '`z`'])
    expect(writeTable(readTable('| a | b |\n| --- | --- |\n| 1 |'))).toBe('| a | b |\n| --- | --- |\n| 1 |   |')
    expect(writeTable(readTable('  | a |\n  | --- |\n  | 1 |'))).toBe('  | a |\n  | --- |\n  | 1 |')
  })
  it('writes a cell as one line with its pipes escaped', () => {
    expect(setCell(T, 1, 1, 'x|y\nz')).toBe('| a | b |\n| --- | :---: |\n| 1 | x\\|y z |\n| 3 | 4 |')
    expect(setCell(T, 0, 0, 'head')).toBe('| head | b |\n| --- | :---: |\n| 1 | 2 |\n| 3 | 4 |')
    expect(cellTyped('x\\|y')).toBe('x|y')
    expect(setCell(T, 1, 1, cellTyped('x\\|y'))).toContain('| 1 | x\\|y |')
  })
  it('adds and takes away rows — the heading stays the first', () => {
    expect(addRow(T, 1)).toBe('| a | b |\n| --- | :---: |\n| 1 | 2 |\n|   |   |\n| 3 | 4 |')
    expect(addRow(T, 1, true)).toBe('| a | b |\n| --- | :---: |\n|   |   |\n| 1 | 2 |\n| 3 | 4 |')
    expect(addRow(T, 0)).toBe('| a | b |\n| --- | :---: |\n|   |   |\n| 1 | 2 |\n| 3 | 4 |')
    expect(addRow(T, 0, true)).toBe(addRow(T, 0))
    expect(delRow(T, 2)).toBe('| a | b |\n| --- | :---: |\n| 1 | 2 |')
    expect(delRow(T, 0)).toBe(T)
  })
  it('adds and takes away columns — the last one stays', () => {
    expect(addCol(T, 0)).toBe('| a |   | b |\n| --- | --- | :---: |\n| 1 |   | 2 |\n| 3 |   | 4 |')
    expect(addCol(T, 0, true)).toBe('|   | a | b |\n| --- | --- | :---: |\n|   | 1 | 2 |\n|   | 3 | 4 |')
    expect(delCol(T, 0)).toBe('| b |\n| :---: |\n| 2 |\n| 4 |')
    expect(delCol(delCol(T, 0), 0)).toBe(delCol(T, 0))
  })
})

describe('a table written back keeps what it did not change', () => {
  it('keeps the cells a row has past the heading, through every change', () => {
    const X = '| a | b |\n| --- | --- |\n| 1 | 2 | EXTRA | MORE |'
    expect(setCell(X, 0, 0, 'h')).toBe('| h | b |\n| --- | --- |\n| 1 | 2 | EXTRA | MORE |')
    expect(setCell(X, 1, 0, 'one')).toContain('| one | 2 | EXTRA | MORE |')
    expect(addRow(X, 1)).toContain('| 1 | 2 | EXTRA | MORE |')
    expect(addCol(X, 0)).toContain('| 1 |   | 2 | EXTRA | MORE |')
    expect(delCol(X, 1)).toContain('| 1 | EXTRA | MORE |')
  })
  it('edits cell by cell only a table whose rows start with their pipe', () => {
    expect(editableTable('| a | b |\n| --- | --- |\n| 1 | 2 |')).toBe(true)
    expect(editableTable('  | a |\n  | --- |')).toBe(true)
    expect(editableTable('> | a | b |\n> | --- | --- |\n> | 1 | 2 |')).toBe(false)
    expect(editableTable('- | a | b |\n  | --- | --- |')).toBe(false)
    expect(editableTable('    | a |\n    | --- |')).toBe(false)
  })
})

describe('`||` and a space', () => {
  const view = (doc, cls) => {
    const el = document.createElement('div')
    el.className = cls
    document.body.appendChild(el)
    return new EditorView({ state: EditorState.create({ doc, extensions: [tableInput, markdown({ base: markdownLanguage })] }), parent: el })
  }
  const space = (v, at) => v.state.facet(EditorView.inputHandler).some((h) => h(v, at, at, ' '))
  it('where tables are drawn, leaves the caret after the table and asks for its first cell', () => {
    const v = view('|||', 'nt-raw nt-live')
    nextCell.at = null
    expect(space(v, 3)).toBe(true)
    expect(v.state.doc.toString()).toBe('|   |   |   |\n| --- | --- | --- |\n|   |   |   |\n')
    expect(v.state.selection.main.head).toBe(v.state.doc.length)
    expect(nextCell.at).toEqual({ first: 1, r: 0, c: 0 })
    nextCell.at = null
    v.destroy()
  })
  it('in 원문 puts the caret in the first cell, as before', () => {
    const v = view('||', 'nt-raw')
    expect(space(v, 2)).toBe(true)
    expect(v.state.doc.toString()).toBe('|   |   |\n| --- | --- |\n|   |   |')
    expect(v.state.selection.main.head).toBe(2)
    expect(nextCell.at).toBe(null)
    v.destroy()
  })
})
