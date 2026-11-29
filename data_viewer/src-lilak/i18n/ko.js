export default {
  rv_title: 'data viewer', rv_all: '파일', rv_unit: '개', rv_noun: '파일', rv_preset: '기본',
  rv_f_name: '이름', rv_f_path: '경로', rv_f_opened: '처음 연 날', rv_f_tags: '태그', rv_f_note: '메모',
  rv_open: '파일 열기', rv_open_title: 'ROOT 파일 고르기', rv_pick: '열기', rv_open_n: (n) => `열기 ${n}`,
  rv_pad_big: '이 패드만 크게', rv_pad_back: '모든 패드로', rv_dv_empty: '그릴 drawing이 없습니다.',
  rv_opening: '파일을 여는 중…', rv_reading: '읽는 중…', rv_empty: '이 파일에는 키가 없습니다.',
  rv_failed: (e) => `읽지 못했습니다: ${e}`, rv_draw: '그리기',
  rv_expr_ph: '식 (fX, fX:fY, Hit.fX)', rv_cut_ph: '조건 (fX>0)', rv_not_root: (p) => `.root 파일이 아닙니다: ${p}`,
}
