import './strings.js'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackService } from 'racklist'
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'
import 'racklist/rack.css'
import def from './def.jsx'
import Roles from './Roles.jsx'
import Secure from './Secure.jsx'
import Progress from './Progress.jsx'
import { importAuthors } from './importAuthors.js'
import './conference.css'
import { me } from './role.js'

// The service is its declaration, shown as this person's role here allows (backend
// roles.py): a viewer reads only; an admin also sets the roles in the settings tab.
function Conference() {
  const [role, setRole] = useState(null)
  useEffect(() => {
    fetch(`${PORTAL_BASE}/api/role`, { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { role: 'viewer' }))
      .then((j) => { me.role = j.role || 'viewer'; setRole(me.role) }).catch(() => setRole('viewer'))
  }, [])
  if (!role) return null
  const writes = role === 'admin' || role === 'loc'
  return <RackService def={def} slots={{
    // the programme committee changes only programme tasks' statuses (on the progress tab), not records
    locked: !writes,
    tabs: [{ id: 'progress', label: tr('cf_progress_tab'), render: (api) => <Progress api={api} canMove={(t) => writes || (role === 'program' && !!t.program)} /> }],
    commands: writes ? (api) => (
      <button type="button" className="rl-btn" title={tr('cf_import_hint')} onClick={() => importAuthors(api)}>{tr('cf_import')}</button>
    ) : undefined,
    settings: role === 'admin' ? (api) => <Roles api={api} /> : undefined,
    // the sensitive bundle, beside the record (an admin's; the server refuses anyone else)
    editors: role === 'admin' ? { secure: (tab, api) => <Secure tab={tab} api={api} /> } : undefined,
  }} />
}

createRoot(document.getElementById('root')).render(<Conference />)
