// node src-lilak/board.check.mjs — the board's arrangements.
import assert from 'node:assert/strict'
import { needOf, columns, tree, latest } from './board.js'

const t = (m) => new Date(Date.UTC(2026, 10, 29, 0, m)).toISOString()
const rows = [
  { id: 'a', app: 'local_a', state: 'waiting', asks: 'A or B?', since: t(30), at: t(30) },
  { id: 'b', app: 'local_b', parent: 'local_a', state: 'waiting', cat: 'blocked', needs: 'pick', since: t(10), at: t(10) },
  { id: 'c', app: 'local_c', parent: 'local_a', state: 'waiting', review: 'look', at: t(20) },
  { id: 'd', app: 'local_d', parent: 'local_b', state: 'working', at: t(40) },
  { id: 'e', state: 'auto', asks: 'scheduled?', at: t(50) },
  { id: 'f', state: 'permission', since: t(5), at: t(5), seen: true },
]
assert.equal(needOf(rows[4]), 'auto')            // a scheduled run asks nobody
assert.equal(needOf(rows[5]), 'decide')
const [[k1, dec], [k2, chk], [, work], [, rest]] = columns(rows, 'decide')
assert.deepEqual([k1, k2], ['decide', 'check'])
assert.deepEqual(dec.map((r) => r.id), ['b', 'a', 'f'])   // longest waiting first, seen last
assert.deepEqual(chk.map((r) => r.id), ['c'])
assert.deepEqual(work.map((r) => r.id), ['d'])
assert.deepEqual(rest.map((r) => r.id), ['e'])
assert.equal(columns(rows, 'check')[0][0], 'check')
const { pos, lines } = tree(rows)
assert.equal(pos.get('a').col, 0); assert.equal(pos.get('b').col, 1); assert.equal(pos.get('d').col, 2)
assert.ok(lines.some(([p, c]) => p === 'b' && c === 'd'))
assert.equal(pos.size, rows.length)
assert.equal(latest(rows).id, 'a')                // unseen alerts only: a (30) is newer than b (10); f is seen
assert.equal(latest([rows[3]]).id, 'd')
console.log('ok')
