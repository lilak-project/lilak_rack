/**
 * data viewer — the .root files opened here, one record each (where, a name, tags, a note).
 * Opening one (menu: 파일 열기, or a row's 열기) draws it in a tab of its own: RootView.jsx.
 */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'

export default {
  name: 'data_viewer', title: tr('rv_title'), unit: tr('rv_unit'), key: 'rv',
  item: {
    key: 'files', allLabel: tr('rv_all'), noun: tr('rv_noun'), label: 'name',
    fields: [
      { k: 'name', label: tr('rv_f_name'), type: 'text', col: 200, required: true },
      { k: 'path', label: tr('rv_f_path'), type: 'text', col: 380, mono: true, tone: 'dim' },
      { k: 'opened', label: tr('rv_f_opened'), type: 'date', col: 96 },
      { k: 'tags', label: tr('rv_f_tags'), type: 'tags', col: 140 },
      { k: 'note', label: tr('rv_f_note'), type: 'longtext' },
    ],
  },
  classes: [
    { k: 'tags', label: tr('rv_f_tags'), field: 'tags' },
  ],
  listing: { presets: [[tr('rv_preset'), '{name} {path}', '⏎']] },
}
