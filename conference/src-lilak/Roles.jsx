/**
 * Settings tab: who has which role in this conference (backend roles.py). An admin's;
 * the server refuses anyone else's change. Everyone not listed reads only.
 */
import './strings.js'
import { useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { RackField, SettingCard, IconButton, RackX } from 'racklist'

export const ROLES = ['admin', 'loc', 'program', 'viewer']

export default function Roles({ api }) {
  const saved = api.doc?.settings?.roles || {}
  const [rows, setRows] = useState(() => Object.entries(saved).map(([who, role]) => ({ who, role })))
  const tidy = Object.fromEntries(rows.filter((r) => r.who.trim()).map((r) => [r.who.trim(), r.role]))
  const dirty = JSON.stringify(tidy) !== JSON.stringify(saved)
  const put = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const save = () => api.commit({ settings: { ...(api.doc?.settings || {}), roles: tidy } }, tr('cf_roles_saved'))
  return (
    <SettingCard icon="users" title={tr('cf_roles_title')} dirty={dirty} onSave={save}
      tools={<IconButton icon="plus" title={tr('cf_roles_add')} onClick={() => setRows([...rows, { who: '', role: 'loc' }])} />}>
      <RackField label={tr('cf_roles_people')}>
        <div className="rl-rows">
          {rows.map((r, i) => (
            <div key={i} className="rl-rrow">
              <input className="rl-in" value={r.who} placeholder={tr('cf_roles_who')} onChange={(e) => put(i, 'who', e.target.value)} />
              <Select className="rl-in" value={r.role} onChange={(e) => put(i, 'role', e.target.value)}>
                {ROLES.map((x) => <option key={x} value={x}>{tr(`cf_r_${x}`)}</option>)}
              </Select>
              <RackX title={tr('rk_delete_row')} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
            </div>
          ))}
          <span className="rl-hint">{tr('cf_roles_hint')}</span>
        </div>
      </RackField>
    </SettingCard>
  )
}
