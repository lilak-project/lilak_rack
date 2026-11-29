/**
 * 세션 — the Claude sessions on this Mac, one record each.
 *
 * Records are written by the sessions themselves, never by hand here:
 *   - Claude Code hooks (hook/claude_report.py) report the state on every
 *     start, prompt, stop, notification and end — POST /api/report;
 *   - a session may add what it is doing (project, phase, doing, asks, review)
 *     the same way.
 * So no +new, no clone. The order puts what waits for the user first.
 */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'

const STATE = {
  permission: { label: tr('ag_st_permission'), rank: 0, tone: 'var(--rk-bad, #b42318)' },
  waiting: { label: tr('ag_st_waiting'), rank: 1, tone: 'var(--rk-warn, #b54708)' },
  working: { label: tr('ag_st_working'), rank: 3, tone: 'var(--rk-accent, #1d4ed8)' },
  idle: { label: tr('ag_st_idle'), rank: 4, tone: 'var(--rk-dim, #667085)' },
  ended: { label: tr('ag_st_ended'), rank: 5, tone: 'var(--rk-dim, #667085)' },
  auto: { label: tr('ag_st_auto'), rank: 6, tone: 'var(--rk-dim, #667085)' },
}
const REVIEW_DAY = 24 * 3600 * 1000
const IDLE_MIN = 120          // waiting this long with nothing asked → idle (folds down)

// What the row says it is, now: a stored 'waiting' that has gone quiet reads as idle,
// unless it asked something or wants a check.
export function stateOf(r, now = Date.now()) {
  const s = r.state || 'idle'
  if (s === 'waiting' && !r.asks && !r.review && r.at && now - Date.parse(r.at) > IDLE_MIN * 60000) return 'idle'
  return s
}
// What waits for the user comes first, longest waiting first; seen things sink.
const rank = (r) => {
  const s = stateOf(r)
  if (s === 'permission') return 0
  if (r.asks && !r.seen) return 1
  // A result nobody looked at for a day is old news: it sinks with the rest.
  if (r.review && !r.seen) return Date.now() - Date.parse(r.since || r.at || 0) < REVIEW_DAY ? 2 : 4
  if (s === 'working') return 3
  return { waiting: 4, idle: 5, ended: 6, auto: 7 }[s] ?? 8
}
const ago = (iso) => {
  if (!iso) return ''
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 1 ? tr('ag_now') : m < 60 ? tr('ag_min', m) : m < 1440 ? tr('ag_hour', Math.round(m / 60)) : tr('ag_day', Math.round(m / 1440))
}

export default {
  name: 'agents', title: tr('ag_title'), unit: tr('ag_unit'), key: 'a',
  item: {
    key: 'sessions', noun: tr('ag_noun'), label: (r) => r.title || r.sid || tr('ag_noun'),
    clone: false,
    canAdd: () => false,
    order: { k: 'turn', dir: 1 },
    tie: () => (a, b) => (rank(a) <= 2 && rank(b) <= 2
      ? String(a.since || a.at || '').localeCompare(String(b.since || b.at || ''))
      : String(b.at || '').localeCompare(String(a.at || ''))),
    fields: [
      { k: 'turn', label: tr('ag_f_turn'), get: (r) => rank(r), col: { w: 0, min: 0, drop: 99999 }, search: false },
      { k: 'title', label: tr('ag_f_title'), type: 'text', edit: false, col: { w: 200, min: 120 }, tone: 'ink' },
      { k: 'state', label: tr('ag_f_state'), type: 'text', edit: false, col: { w: 84, min: 70 },
        sort: (v, ctx) => STATE[v]?.rank ?? 9,
        cell: (r) => {
          const s = stateOf(r)
          return <span style={{ color: STATE[s]?.tone, fontWeight: s === 'permission' ? 600 : 400 }}>{STATE[s]?.label || s}</span>
        } },
      { k: 'project', label: tr('ag_f_project'), type: 'text', col: { w: 110, min: 70, drop: 1400 }, tone: 'dim' },
      { k: 'phase', label: tr('ag_f_phase'), type: 'text', col: { w: 80, min: 60, drop: 1400 }, tone: 'dim' },
      { k: 'doing', label: tr('ag_f_doing'), type: 'text', col: { w: 200, min: 80, drop: 1300 } },
      { k: 'asks', label: tr('ag_f_asks'), type: 'longtext', edit: false, col: { w: 360, min: 120, label: tr('ag_f_what') },
        // One column for what the user has to do here: answer the question, else look at the result.
        cell: (r) => (r.asks ? r.asks.split('\n')[0]
          : r.review ? <span style={{ color: 'var(--rk-dim, #667085)' }}>{tr('ag_review_mark')} {r.review.split('\n')[0]}</span> : '') },
      { k: 'options', label: tr('ag_f_options'), type: 'text', edit: false },
      { k: 'review', label: tr('ag_f_review'), type: 'longtext', edit: false },
      { k: 'since', label: tr('ag_f_since'), type: 'text', edit: false, col: { w: 64, min: 50, drop: 1000 }, tone: 'dim',
        sort: (v) => Date.parse(v || 0) || 0, cell: (r) => ((r.asks || r.review) && !r.seen ? ago(r.since) : '') },
      { k: 'seen', label: tr('ag_f_seen'), type: 'check', col: { w: 40, min: 36 }, hint: tr('ag_f_seen_hint') },
      { k: 'link', label: tr('ag_f_link'), type: 'text', edit: false, col: { w: 52, min: 44 },
        cell: (r) => (r.link ? <a href={r.link} onClick={(e) => e.stopPropagation()}>{tr('ag_open')}</a> : '') },
      { k: 'reply', label: tr('ag_f_reply'), type: 'longtext', rows: 4, hint: tr('ag_f_reply_hint') },
      { k: 'sentAt', label: tr('ag_f_sent'), type: 'text', edit: false, cell: (r) => (r.sentAt ? ago(r.sentAt) : '') },
      { k: 'at', label: tr('ag_f_at'), type: 'text', edit: false, col: { w: 56, min: 44 }, tone: 'dim',
        sort: (v) => -(Date.parse(v || 0) || 0), cell: (r) => ago(r.at) },
      { k: 'last', label: tr('ag_f_last'), type: 'text', edit: false, col: { w: 220, min: 80, drop: 1200 }, tone: 'dim' },
      { k: 'cwd', label: tr('ag_f_cwd'), type: 'text', edit: false, mono: true },
      { k: 'branch', label: tr('ag_f_branch'), type: 'text', edit: false, mono: true },
      { k: 'sid', label: tr('ag_f_sid'), type: 'text', edit: false, mono: true },
      { k: 'tags', label: tr('ag_f_tags'), type: 'tags', col: { w: 120, min: 60, drop: 1300 }, tone: 'dim' },
      { k: 'note', label: tr('ag_f_note'), type: 'longtext' },
    ],
  },
  classes: [
    { k: 'tags', label: tr('ag_f_tags'), field: 'tags' },
  ],
  listing: { presets: [[tr('ag_preset'), '{title} — {doing}', '⏎']] },
}
