/**
 * conference — one conference per portal project (nusym2027 first). Stage 1: its
 * participants. Everyone is an author (authors service); a participant record says
 * what that person is to THIS conference — their roles and whether they actually come;
 * everything they go through (registration, payment, visa, stay, travel, meals …) is a
 * task (tasks.js), so each thing is entered in one place.
 *
 * Stage 2 (tracks, sessions, slots, contributions and the assignment tab) adds items
 * beside `participants`; nothing here assumes they are absent: a speaker or a chair
 * will point at a participant by id; `unavailable` and the itinerary task's arrive and
 * depart (tasks.js travelOf) are when one cannot be given a slot.
 *
 * Who may do what (admin, LOC, program committee, viewer) and the sensitive bundle
 * (passport, birth date …) are not fields here: see the backend.
 */
import './strings.js'
import './choices.jsx'
import './TaskMarks.jsx'
import { openTasks, marksWithout } from './tasks.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { NoteEdit } from 'racklist'
import { me } from './role.js'

export const PEOPLE = { svc: 'authors', item: 'authors',
  label: (a) => [a.engFirst, a.engMiddle, a.engLast].filter(Boolean).join(' ')
    || `${a.korFamily || ''}${a.korGiven || ''}` || a.nick || '' }

export const ROLES = ['loc', 'iac', 'invited', 'chair', 'speaker', 'participant', 'contact']
export const ATTEND = ['invite', 'maybe', 'registered', 'confirmed', 'cancelled', 'absent']
const opts = (keys, prefix) => keys.map((k) => [k, tr(`${prefix}_${k}`)])
const personOf = (r) => (Array.isArray(r?.person) ? r.person[0] : r?.person)

const taskNoteTitle = (r) => (r.name ? `[Task] ${r.name}` : '')
const NOTE_FIELD = { k: 'noteLink', type: 'note', title: taskNoteTitle }
// A task's kind, and the fields that kind needs (coloured in its editor):
//   loc          what the secretariat sends or issues — notices, invitation letters, receipts,
//                certificates, requests to speakers and chairs: whom it goes to and when it is sent
//   participant  what a participant does to take part or to present — registration, the
//                abstract, travel, meals: who must do it, by when, and what they give
export const TASK_KINDS = {
  // the service's teal (#0e7490) for the participant's side, a lighter teal for the secretariat's (2026-12-07)
  loc: { color: '#67b7c9', fields: ['name', 'type', 'statuses', 'fields', 'due', 'after', 'afterStatus', 'orRequested'] },
  participant: { color: '#0e7490', fields: ['name', 'type', 'statuses', 'fields', 'due', 'roles', 'attend'] },
}

export default {
  name: 'conference', title: tr('cf_title'), unit: tr('cf_unit'), key: 'cf',
  item: {
    key: 'participants', noun: tr('cf_noun'), allLabel: tr('cf_tab_all'),
    label: (r) => personOf(r)?.label || personOf(r)?.name || tr('cf_noun'),
    order: { k: 'person', dir: 1 },
    // An admin opens the participant's sensitive bundle beside the record (Secure.jsx, backend secure.py).
    buttons: (r, _set, ctx) => (me.role === 'admin' && r.id && ctx.openEdit ? (
      <button type="button" className="rl-btn" title={tr('cf_s_open_hint')}
        onClick={() => ctx.openEdit({ id: `secure:${r.id}`, kind: 'secure', who: r.id, label: `${tr('cf_s_tab')} · ${personOf(r)?.label || ''}` })}>
        {tr('cf_s_tab')}</button>) : null),
    // The table's column sets (racklist item.columnSets), switched in the menu.
    columnSets: [
      { id: 'base', label: tr('cf_set_base'), columns: ['person', 'roles', 'attend', 'online', 'open'] },
      { id: 'more', label: tr('cf_set_more'), columns: ['person', 'support', 'files', 'tags'] },
    ],
    fields: [
      { k: 'person', label: tr('cf_person'), type: 'ref', to: PEOPLE, names: true, required: true, col: 200 },
      { k: 'roles', label: tr('cf_roles'), type: 'choices', options: opts(ROLES, 'cf_role'), col: 160 },
      { k: 'attend', label: tr('cf_attend'), type: 'select', options: opts(ATTEND, 'cf_at'), default: 'invite', col: 80 },
      { k: 'online', label: tr('cf_online'), type: 'check', col: 52 },
      // how many of the tasks that concern this person are not done yet (tasks.js)
      { k: 'open', label: tr('cf_open'), get: (r, ctx) => openTasks(ctx.doc, r).length || '', edit: false, col: { w: 52, min: 40 } },
      // every task's status for this person, changed here (TaskMarks.jsx; stored as marks, not in this record)
      { k: 'progress', label: tr('cf_progress'), type: 'taskmarks', store: false },
      // when this person cannot be given a talk or a chair (stage 2 reads it)
      { k: 'unavailable', label: tr('cf_unavailable'), type: 'rows', fields: [
        { k: 'day', label: tr('cf_day'), type: 'date' }, { k: 'from', label: tr('cf_from'), type: 'time' },
        { k: 'to', label: tr('cf_to'), type: 'time' }, { k: 'why', label: tr('cf_why'), type: 'text' }] },
      { k: 'support', label: tr('cf_support'), type: 'text' },
      // files: invitation letter, slides … (the portal keeps them; rackstore mount_uploads)
      { k: 'files', label: tr('cf_files'), type: 'uploads', col: { w: 44, min: 36 } },
      { k: 'tags', label: tr('cf_tags'), type: 'tags', col: 120 },
      { k: 'note', label: tr('cf_note'), type: 'longtext' },
    ],
  },
  classes: [
    { k: 'tags', label: tr('cf_tags'), field: 'tags' },
    // The steps each participant goes through, made on screen: their statuses (which count as
    // done), the extra fields a step asks for, a due date; `program` lets the programme
    // committee mark it (the abstract); `roles` narrows whom it concerns.
    { k: 'tasks', label: tr('cf_tasks'), noun: tr('cf_task'), countLabel: tr('cf_tasks'), lead: true,   // the first tab
      onDelete: (rec, doc) => ({ marks: marksWithout(doc, rec.id) }),
      // the fields a task of this kind needs: their titles coloured (as an activity's kind does)
      applies: (r) => TASK_KINDS[r.type] || null,
      // the note's shortcut on the bar, as an activity's (노트 만들기 / 노트 열기)
      actions: (r, setR, ctx) => (r.id ? <NoteEdit bare field={NOTE_FIELD} value={r.noteLink} rec={r}
        ctx={{ ...ctx, field: NOTE_FIELD }} onChange={(v) => setR((st) => ({ ...st, noteLink: v }))} /> : null),
      fields: [
        { k: 'name', label: tr('cf_t_name'), type: 'text', required: true, col: { w: 180, min: 80 } },
        { k: 'type', label: tr('cf_t_kind'), type: 'select', selectWidth: 140, options: opts(Object.keys(TASK_KINDS), 'cf_kind'), col: { w: 104, min: 60 } },
        // `done`: this status counts as finished — the person drops out of 미완 and stands under 끝남
        { k: 'statuses', label: tr('cf_t_statuses'), type: 'rows', fields: [
          { k: 'key', label: tr('cf_t_key'), type: 'text', width: 90 }, { k: 'label', label: tr('cf_t_label'), type: 'text' },
          { k: 'done', label: tr('cf_t_done'), type: 'check', hint: tr('cf_t_done') },
          { k: 'makes', label: tr('cf_t_makes'), type: 'select', selectWidth: 84, options: [['oral', 'oral'], ['poster', 'poster']] }] },
        { k: 'fields', label: tr('cf_t_fields'), type: 'rows', fields: [
          { k: 'k', label: tr('cf_t_key'), type: 'text', width: 90 }, { k: 'label', label: tr('cf_t_label'), type: 'text' },
          { k: 'type', label: tr('cf_t_type'), type: 'select', selectWidth: 96, options: opts(['date', 'dates', 'text', 'number', 'check', 'select', 'file'], 'cf_ft') },
          { k: 'options', label: tr('cf_t_options'), type: 'text', placeholder: 'A, B, C' }] },
        { k: 'due', label: tr('cf_t_due'), type: 'date', col: 92 },
        { k: 'order', label: tr('cf_t_order'), type: 'number', col: 52 },
        { k: 'program', label: tr('cf_t_program'), type: 'check', hint: tr('cf_t_program_hint'), col: 52 },
        { k: 'roles', label: tr('cf_t_roles'), type: 'choices', options: opts(ROLES, 'cf_role'), col: 140 },
        { k: 'attend', label: tr('cf_t_attend'), type: 'choices', options: opts(ATTEND, 'cf_at') },
        { k: 'after', label: tr('cf_t_after'), type: 'taskref' },
        { k: 'afterStatus', label: tr('cf_t_after_status'), type: 'text', placeholder: 'need, asked' },
        { k: 'orRequested', label: tr('cf_t_or_requested'), type: 'check', hint: tr('cf_t_or_requested_hint') },
        { k: 'note', label: tr('cf_note'), type: 'longtext' },
        // a note of its own in note (the way an activity has one): made or opened from the bar too
        { k: 'noteLink', label: tr('cf_t_note'), type: 'note', clone: false, title: taskNoteTitle },
      ] },
    // participant × task: one record a pair (tasks.js); no tab of its own — shown on the
    // participant (처리) and on the progress tab
    { k: 'marks', label: 'marks', tab: false, fields: [
      { k: 'participant', label: 'participant', type: 'text' }, { k: 'task', label: 'task', type: 'text' },
      { k: 'status', label: 'status', type: 'text' }] },
  ],
}
