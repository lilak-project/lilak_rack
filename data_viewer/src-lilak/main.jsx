import './strings.js'
import { createRoot } from 'react-dom/client'
import { RackService, openBrowse } from 'racklist'
import { newId } from 'racklist/portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import 'racklist/rack.css'
import def from './def.js'
import RootView from './RootView.jsx'

const base = (p) => String(p).split('/').pop()

/** A file drawn in a tab of its own; a file not listed yet is listed first (once). */
async function openFile(api, path) {
  if (!/\.root$/i.test(path)) { api.setNote(tr('rv_not_root', path)); return }
  const files = api.doc?.files || []
  if (!files.some((f) => f.path === path)) {
    await api.commit({ files: [...files, { id: newId(), name: base(path), path, opened: new Date().toLocaleDateString('sv'), tags: [] }] })
  }
  api.openTab({ id: `root:${path}`, kind: 'view', view: 'root', label: base(path), path })
}

const views = { root: (tab) => <RootView key={tab.path} path={tab.path} /> }

const commands = (api) => (
  <button type="button" className="rl-btn" onClick={(e) => openBrowse(api, {
    title: tr('rv_open_title'), want: 'file', pickLabel: tr('rv_pick'), from: e.currentTarget, onPick: (p) => openFile(api, p),
  })}>{tr('rv_open')}</button>
)

const pick = (api) => {
  const got = (api.doc?.files || []).filter((f) => api.picked?.has(f.id))
  return (
    <button type="button" className="rl-btn" disabled={!got.length} onClick={() => got.forEach((f) => openFile(api, f.path))}>
      {tr('rv_open_n', got.length)}</button>
  )
}

// ?file=<absolute path>: that file's viewer and nothing else — what another service frames
// (lilak_flow's run log and Output card): openEdit({ kind: 'frame', src: `/pp/data_viewer/<proj>/?file=…` }).
const FILE = new URLSearchParams(window.location.search).get('file')

createRoot(document.getElementById('root')).render(FILE
  ? <div className="rl" style={{ height: '100vh' }}><RootView path={FILE} /></div>
  : <RackService def={def} slots={{ views, commands, pick }} />)
