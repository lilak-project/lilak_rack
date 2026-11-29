import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RackActions } from '../racklist/actions.jsx'

// An editor's head (#29, #39).
const head = (props) => renderToStaticMarkup(<RackActions onClose={() => {}} {...props} />)

describe('the record head', () => {
  it('says save while the record is about to save, close otherwise', () => {
    expect(head({ pending: true })).toMatch(/rl-pending[^>]*>save</)
    expect(head({ pending: false })).toMatch(/>close</)
  })
  it('asks nothing more than delete until it is pressed', () => {
    expect(head({ onDelete: () => {} })).toMatch(/>delete</)
    expect(head({ onDelete: () => {} })).not.toMatch(/rl-warn/)
  })
})
