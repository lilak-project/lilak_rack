import './strings.js'
import KitIcon from 'lilak-ui/icons.jsx'
import { tr } from 'lilak-ui/i18n.jsx'
import { IC } from './iconsize.js'
import { IconButton } from './iconbutton.jsx'
import { RackField } from './fields.jsx'
import { McpRoute } from './mcproute.jsx'

/** What every service's settings are made of (rack.css, "the settings page"):
 *
 *    <SettingCard icon="users" title="…" dirty={…} onSave={…}>      one card per subject
 *      <RackField label="…">… <span className="rl-hint">…</span></RackField>
 *    </SettingCard>
 *
 *  Saving is one rule: a switch or a choice is saved as it is pressed; what is typed waits for the
 *  save button on the card's band. `tools`: the card's other buttons. `free`: what is no name and value, under
 *  them. `said`: how the last thing went. */
export function SettingCard({ icon, title, dirty = false, onSave, onRevert, tools, said, free, children }) {
  const note = dirty ? tr('rk_unsaved_changes') : said
  return (
    <section className="rl-card">
      <header className="rl-card-band">
        <KitIcon name={icon} size={IC} /><b>{title}</b>
        <span className="rl-sp" />
        {note && <span className="rl-hint" role="status">{note}</span>}
        {tools}
        {onRevert && dirty && <IconButton icon="arrow-counter-clockwise" title={tr('rk_revert')} onClick={onRevert} />}
        {onSave && <button type="button" className={`rl-btn rl-big${dirty ? ' rl-go' : ''}`} disabled={!dirty} onClick={onSave}><KitIcon name="save" size={IC} />{tr('rk_save')}</button>}
      </header>
      {children && <div className="rl-rec">{children}</div>}
      {free && <div className="rl-card-free">{free}</div>}
    </section>
  )
}

/** On or off, the one there is in settings. */
export function RackSwitch({ value, onChange, label, disabled }) {
  return (
    <span className="rl-switch" role="group" aria-label={label}>
      {[true, false].map((v) => (
        <button key={String(v)} type="button" className={`rl-btn${!!value === v ? ' on' : ''}`} aria-pressed={!!value === v} disabled={disabled}
          onClick={() => { if (!!value !== v) onChange(v) }}>{tr(v ? 'rk_on' : 'rk_off')}</button>
      ))}
    </span>
  )
}

/** The last card of every service: how an agent reaches this project, and what is in it. */
export function ServiceInfo({ def, doc }) {
  const items = doc[def.item.key] || []
  const files = def.item.fields.filter((f) => f.type === 'file')
  const counts = [
    `${def.item.noun} ${items.length}`,
    ...(def.classes || []).filter((c) => c.stored).map((c) => `${c.label} ${(doc[c.k] || []).length}`),
    ...files.map((f) => tr('rk_x_linked_n', f.label, items.filter((r) => r[f.k]?.path || r[f.k]?.name).length)),
    ...(!(doc.version < 1e9) ? [] : [`version ${doc.version}`]),      // note counts in milliseconds: no number to read
  ]
  return (
    <SettingCard icon="info" title={tr('rk_set_info')}>
      <McpRoute />
      <RackField label={tr('rk_documents')}><span className="rl-mono">{counts.join(' · ')}</span></RackField>
    </SettingCard>
  )
}
