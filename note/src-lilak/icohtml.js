import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Ico } from 'racklist/iconbutton.jsx'

/** rack's Ico as HTML, for what the editor (CodeMirror) draws by hand. */
export const icoHtml = (name, props) => renderToStaticMarkup(createElement(Ico, { name, ...props }))
