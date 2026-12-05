/** `?lang=en` on the print page: the language its words are drawn in. The
 *  slides PDF is printed by a Chrome with a fresh profile, which has no saved
 *  choice, so the person asking for it sends theirs along. Imported FIRST in
 *  main.jsx: the kit reads the choice once, as it loads. */
const lang = new URLSearchParams(window.location.search).get('lang')
if (lang && /^[a-z]{2,3}$/.test(lang)) {
  try { localStorage.setItem('lilak-ui-lang', lang) } catch { /* a private window */ }
  document.documentElement.lang = lang
}
