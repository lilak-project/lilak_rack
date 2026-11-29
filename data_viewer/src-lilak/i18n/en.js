export default {
  rv_title: 'data viewer', rv_all: 'Files', rv_unit: '', rv_noun: 'file', rv_preset: 'default',
  rv_f_name: 'Name', rv_f_path: 'Path', rv_f_opened: 'First opened', rv_f_tags: 'Tags', rv_f_note: 'Note',
  rv_open: 'Open file', rv_open_title: 'Pick a ROOT file', rv_pick: 'Open', rv_open_n: (n) => `Open ${n}`,
  rv_pad_big: 'This pad alone', rv_pad_back: 'Back to all pads', rv_dv_empty: 'No drawings to show.',
  rv_opening: 'Opening the file…', rv_reading: 'Reading…', rv_empty: 'This file has no keys.',
  rv_failed: (e) => `Could not read: ${e}`, rv_draw: 'Draw',
  rv_expr_ph: 'expression (fX, fX:fY, Hit.fX)', rv_cut_ph: 'cut (fX>0)', rv_not_root: (p) => `Not a .root file: ${p}`,
}
