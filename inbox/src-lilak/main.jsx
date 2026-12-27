import './strings.js'
import { useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackService } from 'racklist'
import 'racklist/rack.css'
import def from './def.jsx'
import { Held, useHeld } from './held.jsx'
import { OpenWaiting } from './inbox.jsx'

// The whole service is its declaration (def.jsx; the buttons in inbox.jsx), and, while a Google sync
// waits for a manager, a tab for it (held.jsx).
function Inbox() {
  const [held, read] = useHeld()
  const slots = useMemo(() => ({
    commands: (api) => <OpenWaiting api={api} />,
    tabs: held.length ? [{ id: 'gcal', label: `${tr('ib_gcal')} ${held.length}`, render: (api) => <Held items={held} read={read} say={api.setNote} /> }] : undefined,
  }), [held, read])
  return <RackService def={def} slots={slots} />
}
createRoot(document.getElementById('root')).render(<Inbox />)
