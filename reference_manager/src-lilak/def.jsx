/**
 * reference manager — the declaration. The table, the tabs, the editors, the
 * listing and the settings are the kit's <RackService>; what is here is what
 * makes it about PAPERS. The parts that are about papers rather than lists
 * live in paper.js, and the widgets no other list needs in widgets.jsx.
 *
 * The document is unchanged from before the move: references (with authors as
 * rows, cites as rows, pdf as a path), journals and authors as records,
 * settings.pdfRoots. The tab and column keys are the old ones, so a stored
 * view and dragged widths carry over.
 */
import './strings.js'
import {
  firstAuthor, jShort, refLabel, mainTag, tagsOf, abbrevName, bibOrder, handleFor,
  TOKENS, PRESETS, KINDS, kindOf, usedBy, place, partsOf,
  authorRows, autRec, spellings,
} from './paper.js'
import { citedBy, papersOf, authorStats, NameWith } from './widgets.jsx'
import { tr } from 'lilak-ui/i18n.jsx'
import { tagKey, named } from 'racklist'

/** A field the record shows: one its type uses, one already holding
 *  something (a type changed under a filled field keeps it in sight), or any
 *  once 'more fields' is ticked — a part's authors and journal are its
 *  parent's, out of the way but there to open. */
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? !!v.id : String(v ?? '').trim() !== '')
const shows = (k) => (r) => usedBy(r.type).includes(k) || filled(r[k]) || !!r.more
const TYPE_OPTIONS = KINDS.map((g) => ({ group: tr(`rm_kind_${g.k}`), options: Object.keys(g.types).map((t) => [t, t]) }))

/** Every paper wearing one of `gone` wears `to` instead — once — and its main
 *  tag follows. A key is filed under the main tag, so one left naming a tag
 *  that has gone would quietly move to whichever tag happens to be first.
 *  `to` empty takes the tag off. */
function foldTag(r, gone, to) {
  // A tag is the same tag in any case: every spelling of one goes.
  const drop = { has: (t) => gone.some((g) => tagKey(g) === tagKey(t)) }
  if (!(r.tags || []).some((t) => drop.has(t))) return r
  const next = []
  for (const t of r.tags) {
    const v = drop.has(t) ? to : t
    if (v && !next.includes(v)) next.push(v)
  }
  const main = r.mainTag && drop.has(r.mainTag) ? (to || '') : r.mainTag
  return { ...r, tags: next, ...(main === r.mainTag ? {} : { mainTag: main }) }
}

/** An author's every spelling links the rows that use it: the other names are
 *  spellings too, not decoration. */
function linkSpellings(a, doc) {
  const spellings = [a.name, a.fullName, a.bibName, ...(a.aliases || [])]
    .map((x) => String(x || '').trim()).filter(Boolean)
  const link = (rows) => (rows || []).map((x) => (!x.ref && spellings.includes(x.name) ? { ...x, ref: a.id } : x))
  return { references: (doc.references || []).map((r) => ({ ...r, authors: link(r.authors) })) }
}

// Where an author stands, counted once per document for all 1,971 of them.
const roleCol = (k, label) => ({
  k, label, type: 'rolecount', role: k, col: { w: 58, min: 40, num: true },
  get: (a, ctx) => authorStats(ctx.doc).get(a.id)?.[k] || 0,
})

export default {
  name: 'reference_manager', title: tr("rm_title"), unit: tr("rm_unit"), key: 'rm',
  item: {
    key: 'references', noun: tr("rm_paper"), allLabel: tr('rm_tab_references'), tabId: 'total',
    label: refLabel,
    order: { k: 'citeKey', dir: 1 },
    findHint: tr("rm_find_hint"),
    // A half-typed line is not data, and a main tag that is not one of the
    // paper's tags is not its main tag.
    fill: (r) => ({
      ...r,
      mainTag: tagsOf(r).includes(r.mainTag) ? r.mainTag : '',
      // One spelling per place, so the same place is recognised as the same.
      ...(r.locator ? { locator: place(r.locator) } : {}),
    }),
    // A part is a place inside something: without the something it is nothing.
    check: (r) => (r.type === 'part' && !r.parent?.id ? tr("rm_need_parent")
      : String(r.citeKey || '').trim() || String(r.title || '').trim() ? '' : tr("rm_need_key_or_title")),
    // The table reads type · key · who · when · where · what; the form reads
    // the way a citation is written down.
    // The fields the record's type uses, lit in its bundle's colour.
    applies: (r) => ({ color: kindOf(r.type).color, fields: usedBy(r.type) }),
    columns: ['type', 'citeKey', 'parent', 'a1', 'year', 'jl', 'title', 'tags', 'pdf', 'parts', 'cites', 'by'],
    fields: [
      { k: 'paste', label: tr("rm_paste"), type: 'paste', store: false, search: false,
        when: (r, { draft }) => draft },
      { k: 'type', label: tr("rm_type"), type: 'select', bar: true, options: TYPE_OPTIONS, default: 'paper', required: true, bulk: true,
        col: { w: 64, min: 40, drop: 1180, label: 'type' }, tone: 'dim',
        // Its bundle's colour beside it, so a page or a mail stands out among papers.
        cell: (r) => <><i style={{ display: 'inline-block', width: 7, height: 7, marginRight: 4, background: kindOf(r.type).color }} />{r.type || 'paper'}</> },
      { k: 'citeKey', label: 'cite key', type: 'citekey', col: { w: 150, min: 80, label: 'key' } },
      { k: 'title', label: tr("rm_title_field"), type: 'longtext', rows: 2, col: { w: 260, min: 120, label: 'title' }, tone: 'ink' },
      // A part points into another reference and says where. Everything
      // bibliographic stays on that one — a part repeats none of it.
      { k: 'parent', label: tr("rm_parent"), type: 'ref', col: { w: 150, min: 70, drop: 1400, label: 'in' },
        tone: 'dim', when: shows('parent'), hint: tr("rm_parent_hint") },
      { k: 'locator', label: tr("rm_locator"), type: 'text', width: 180, placeholder: 'Figure 3',
        when: shows('locator'), hint: tr("rm_locator_hint") },
      // A term: what the name means, in a line, and where it is done here.
      { k: 'summary', label: tr("rm_summary"), type: 'longtext', rows: 2, when: shows('summary') },
      { k: 'impl', label: tr("rm_impl"), type: 'text', placeholder: 'FRESCO iter=1', when: shows('impl'),
        hint: tr("rm_impl_hint") },
      { k: 'authors', label: tr("rm_authors"), type: 'authors', of: 'authors', when: shows('authors') },
      { k: 'abstract', label: tr("rm_abstract"), type: 'longtext', rows: 6, when: shows('abstract') },
      // Worked out from the parts, so they cannot drift from what is stored.
      { k: 'a1', label: 'first author', get: (r, ctx) => firstAuthor(ctx.doc, r),
        person: (r, ctx) => { const a = authorRows(r)[0], rec = autRec(ctx.doc, a); return rec ? spellings(rec) : a?.name },
        col: { w: 134, min: 70 }, tone: 'dim', search: false },
      { k: 'jl', label: 'journal', get: (r, ctx) => jShort(ctx.doc, r), col: { w: 86, min: 40 }, tone: 'dim' },
      // A mail, and a file someone sent: who, to whom, when, and the header's
      // Message-ID — the one thing that stops the same mail going in twice.
      { k: 'from', label: tr("rm_from"), type: 'text', when: shows('from') },
      { k: 'to', label: tr("rm_to"), type: 'text', when: shows('to') },
      { k: 'msgId', label: 'Message-ID', type: 'text', mono: true, when: shows('msgId') },
      // A proposal under review: which one. Its record holds the rest.
      { k: 'about', label: tr("rm_about"), type: 'ref', tone: 'dim', when: shows('about') },
      { k: 'inst', label: tr("rm_institution"), type: 'class', placeholder: 'RIKEN', when: shows('inst') },
      { k: 'pac', label: 'PAC', type: 'text', mono: true, width: 90, placeholder: '27', when: shows('pac'),
        hint: tr("rm_pac_hint") },
      { k: 'number', label: tr("rm_number"), type: 'text', mono: true, width: 160, when: shows('number') },
      { k: 'date', label: tr("rm_date"), type: 'date', when: shows('date') },
      // A web page as it was read, and a database value as it was looked up.
      { k: 'fetch', label: tr("rm_page"), type: 'webfetch', store: false, search: false, when: shows('fetch') },
      { k: 'fetched', label: tr("rm_fetched"), type: 'date', group: tr("rm_fetched"), when: shows('fetched') },
      { k: 'fetchedTime', label: tr("rm_fetched"), type: 'time', group: tr("rm_fetched"), when: shows('fetchedTime') },
      { k: 'keyInfo', label: tr("rm_key_info"), type: 'longtext', rows: 3, when: shows('keyInfo'), hint: tr("rm_key_info_hint") },
      { k: 'images', label: tr("rm_images"), type: 'webimages', search: false, when: shows('images'), hint: tr("rm_images_hint") },
      { k: 'hash', label: tr("rm_hash"), type: 'text', mono: true, when: shows('hash'), hint: tr("rm_hash_hint") },
      { k: 'db', label: tr("rm_db"), type: 'text', width: 140, placeholder: 'AME2020', when: shows('db') },
      { k: 'query', label: tr("rm_query"), type: 'text', mono: true, placeholder: '12C mass excess', when: shows('query') },
      { k: 'value', label: tr("rm_value"), type: 'text', mono: true, placeholder: '0 ± 0 keV', when: shows('value') },
      { k: 'version', label: tr("rm_version"), type: 'text', mono: true, width: 160, when: shows('version') },
      { k: 'publisher', label: tr("rm_publisher"), type: 'text', when: shows('publisher') },
      { k: 'edition', label: tr("rm_edition"), type: 'text', width: 110, when: shows('edition') },
      { k: 'isbn', label: 'ISBN', type: 'text', mono: true, width: 160, when: shows('isbn') },
      // The chip wears the short name: 'Nuclear Instruments and Methods in
      // Physics Research Section A: …' wrapped onto three lines in the editor.
      { k: 'journal', label: tr("rm_journal"), type: 'class', of: 'journals', show: 'shortName', when: shows('journal') },
      { k: 'volume', label: tr("rm_volume"), type: 'text', width: 80, placeholder: 'volume', when: shows('volume') },
      { k: 'pages', label: tr("rm_pages"), type: 'text', width: 110, placeholder: 'pages', when: shows('pages') },
      { k: 'year', label: tr("rm_year"), type: 'text', width: 70, placeholder: 'year',
        col: { w: 46, min: 38, num: true, label: 'year' }, sort: (v) => Number(v) || null, when: shows('year') },
      { k: 'doi', label: 'doi', type: 'text', mono: true, href: (v) => `https://doi.org/${v}`, when: shows('doi') },
      { k: 'url', label: 'url', type: 'url' },
      // Tags are what one most often sets on many papers at once (선택 편집).
      { k: 'tags', label: tr("rm_tags"), type: 'maintags', bulk: true, col: { w: 180, min: 60, drop: 1320, label: 'tags' },
        tone: 'dim', fold: foldTag,
        hint: tr("rm_tags_hint"),
        // Merging tags moves a key when it was filed under one of them.
        moved: (users, names, to) => users.filter((r) => mainTag(r) !== to && names.includes(mainTag(r)))
          .map((r) => r.citeKey).filter(Boolean),
        movedWhy: tr("rm_main_tag_moves") },
      { k: 'cites', label: tr("rm_cites"), type: 'cites', search: false,
        col: { w: 44, min: 34, num: true, drop: 860, label: 'cites' },
        when: (r, { draft }) => !draft && r.type !== 'part' },
      { k: 'by', label: tr("rm_cited_by"), type: 'citedby', search: false,
        get: (r, ctx) => (citedBy(ctx.doc).get(r.id) || []).length,
        col: { w: 44, min: 34, num: true, drop: 860, label: 'cited by' }, when: (r, { draft }) => !draft },
      // A part has no file of its own: it is a place in the parent's.
      // The file: a paper's pdf, a mail's attachment, a page's figure.
      { k: 'pdf', label: tr("rm_file"), type: 'file', roots: 'pdfRoots', find: 'citeKey', search: false,
        col: { w: 38, min: 30, num: true, label: 'pdf' }, when: shows('pdf') },
      { k: 'parts', label: tr("rm_parts"), type: 'parts', search: false,
        get: (r, ctx) => partsOf(ctx.doc, r.id).length,
        col: { w: 44, min: 34, num: true, drop: 1000, label: 'parts' },
        when: (r, { draft }) => !draft },
      { k: 'links', label: tr("rm_links"), type: 'list', link: true, placeholder: 'https://…' },
      { k: 'note', label: tr("rm_note"), type: 'longtext', rows: 2 },
      // Where a paper was presented: the activities (in Activities) that list
      // it. Theirs is the only copy of the link; each opens there.
      { k: 'talks', label: tr("rm_talks"), type: 'backlinks', search: false,
        from: { svc: 'activities', item: 'activities', field: 'papers', label: 'name' } },
      { k: 'more', label: tr("rm_more"), type: 'check', store: false, search: false, hint: tr("rm_more_hint") },
    ],
  },
  classSort: { k: 'name', dir: 1 },
  classes: [
    { k: 'authors', label: tr('rm_tab_authors'), keyBy: 'id', countLabel: 'papers',
      rowLabel: (a) => a.tag || a.name,
      fill: (a) => ({ ...a, name: String(a.name || '').trim(), tag: String(a.tag || '').trim() || handleFor(a.name),
        aliases: (a.aliases || []).map((x) => String(x).trim()).filter(Boolean) }),
      check: (a, doc, prev) => ((doc.authors || []).some((x) => x.tag === a.tag && x !== prev) ? tr("rm_handle_taken") : ''),
      // Saving a person links every row spelled one of their ways; deleting
      // one leaves their name on the papers as text.
      onSave: (a, prev, doc) => linkSpellings(a, doc),
      onDelete: (a, doc) => ({
        references: (doc.references || []).map((r) => ({
          ...r, authors: (r.authors || []).map((x) => (x.ref === a.id ? { ...x, ref: '', name: x.name || a.name } : x)),
        })),
      }),
      deleteWarn: (a, doc) => tr("rm_author_delete_warn", papersOf(doc, a.id).length),
      fields: [
        { k: 'name', label: tr("rm_short_name"), type: 'text', required: true, placeholder: 'W. G. Lynch', width: 240,
          hint: tr("rm_short_name_hint"),
          col: { w: 200, min: 80, label: 'name' }, cell: (a) => named(a.fullName || a.name, spellings(a)) },
        { k: 'fullName', label: tr("rm_full_name"), type: 'text',
          edit: (p) => <NameWith {...p} placeholder="William G Lynch"
            buttons={[[tr("rm_to_short_name"), tr("rm_short_from_full"), (r) => ({ name: abbrevName(r.fullName) })]]} /> },
        { k: 'bibName', label: tr("rm_bib_name"), type: 'text', hint: tr("rm_bib_name_hint"),
          edit: (p) => <NameWith {...p} mono placeholder="Lynch, W. G." buttons={[
            [tr("rm_to_short_name"), tr("rm_short_from_bib"), (r) => ({ name: abbrevName(r.bibName) })],
            [tr("rm_from_name"), tr("rm_bib_from_name"), (r) => ({ bibName: bibOrder(r.fullName || r.name) }),
              (r) => String(r.name || r.fullName || '').trim()],
          ]} /> },
        { k: 'tag', label: 'handle', type: 'text', mono: true, width: 150,
          col: { w: 130, min: 60 }, hint: tr("rm_handle_hint") },
        roleCol('first', '1st'), roleCol('second', '2nd'), roleCol('corr', 'corr.'), roleCol('other', tr("rm_role_other")),
        { k: 'aliases', label: tr("rm_aliases"), type: 'list', placeholder: 'W.G. Lynch',
          hint: tr("rm_aliases_hint") },
        { k: 'email', label: 'email', type: 'email' },
        { k: 'orcid', label: 'orcid', type: 'text', mono: true },
        { k: 'note', label: tr("rm_note"), type: 'longtext', rows: 2 },
        { k: 'papers', label: tr("rm_paper"), type: 'authorpapers', get: () => null, when: (a, { draft }) => !draft },
      ] },
    { k: 'journals', label: tr('rm_tab_journals'), countLabel: 'papers',
      fill: (j) => ({ ...j, name: String(j.name || '').trim(), shortName: String(j.shortName || j.name || '').trim() }),
      check: (j, doc, prev) => ((doc.journals || []).some((x) => x.name === j.name && x !== prev) ? tr("rm_journal_taken") : ''),
      deleteWarn: () => tr("rm_journal_delete_warn"),
      fields: [
        { k: 'name', label: tr("rm_name"), type: 'text', required: true, placeholder: 'The Astrophysical Journal',
          col: { w: 200, min: 80, label: 'name' } },
        { k: 'shortName', label: tr("rm_journal_short"), type: 'text', width: 120, placeholder: 'ApJ', hint: tr("rm_journal_short_hint") },
        { k: 'abbrev', label: tr("rm_journal_abbrev"), type: 'text', width: 240, placeholder: 'Astrophys. J.', hint: tr("rm_used_in_citations"),
          col: { w: 320, min: 90, label: 'full name' } },
        { k: 'publisher', label: tr("rm_publisher"), type: 'text', width: 240 },
        { k: 'issn', label: 'issn', type: 'text', mono: true, width: 140 },
        { k: 'url', label: 'url', type: 'url' },
      ] },
    { k: 'tags', label: tr('rm_tab_tags'), field: 'tags', countLabel: 'papers' },
  ],
  listing: { tokens: (doc) => TOKENS(doc), presets: PRESETS },
}
