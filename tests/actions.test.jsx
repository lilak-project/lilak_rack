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
  it('right of the gap: tool, then the way out (cancel or close), then delete; revert is in the toolbox', () => {
    const told = head({ onClose: undefined, onSave: () => {}, onCancel: () => {}, onRevert: () => {}, onDelete: () => {} })
    const at = (w) => told.indexOf(`>${w}<`)
    expect(at('save')).toBeLessThan(told.indexOf('rl-sp'))
    expect(told.indexOf('rl-sp')).toBeLessThan(at('tool'))
    expect(at('tool')).toBeLessThan(at('cancel'))
    expect(at('cancel')).toBeLessThan(at('delete'))
    expect(told).not.toMatch(/>revert</)
    const auto = head({ onClose: () => {}, onRevert: () => {}, onDelete: () => {} })
    const at2 = (w) => auto.indexOf(`>${w}<`)
    expect(auto.indexOf('rl-sp')).toBeLessThan(at2('tool'))
    expect(at2('tool')).toBeLessThan(at2('close'))
    expect(at2('close')).toBeLessThan(at2('delete'))
    // an editor's own toolbox: its tool button, lit while open
    expect(head({ onClose: () => {}, tool: { on: true, onPress: () => {} } })).toMatch(/rl-btn on"[^>]*>tool/)
    // nothing to put in a toolbox: no tool button
    expect(head({ onClose: () => {} })).not.toMatch(/>tool</)
    // tool, close and delete sit in one group, so they wrap together
    expect(auto).toMatch(/class="rl-acts-end"><button[^>]*>tool<\/button><button[^>]*>close<\/button><button[^>]*>delete<\/button><\/span>/)
    const draft = head({ draft: true, onCancel: () => {} })
    expect(draft.indexOf('rl-sp')).toBeLessThan(draft.indexOf('>cancel<'))
  })

})
