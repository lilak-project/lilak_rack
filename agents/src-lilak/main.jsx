import './strings.js'
import { createRoot } from 'react-dom/client'
import 'racklist/theme.js'
import 'racklist/rack.css'
import Board from './Board.jsx'

// The sessions as a board, one card each (Board.jsx) — not a rack list.
createRoot(document.getElementById('root')).render(<Board />)
