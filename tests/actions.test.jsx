import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
// An icon is its name.
vi.mock('lilak-ui/icons.jsx', async () => {
  const { createElement } = await import('react')
  return { default: ({ name }) => createElement('svg', { id: name }) }
})
import { RackActions, LinkButton } from '../racklist/actions.jsx'

// An editor's head (#29, #39).
const head = (props) => renderToStaticMarkup(<RackActions onClose={() => {}} {...props} />)

describe('the record head', () => {
  it('shows a floppy while the record is about to save, × otherwise', () => {
    expect(head({ pending: true })).toMatch(/rl-pending[^>]*><svg id="save"/)
    expect(head({ pending: false })).toMatch(/<svg id="close"/)
  })
  it('asks nothing more than delete until it is pressed', () => {
    expect(head({ onDelete: () => {} })).toMatch(/<svg id="trash"/)
    expect(head({ onDelete: () => {} })).not.toMatch(/rl-warn/)
  })
  it('right of the gap: tool, then the way out (cancel or close), then delete; revert is in the toolbox', () => {
    // what stands in the bar, in order: icons by name, words as they are
    const order = (html) => html.replace(/<svg id="([^"]*)"><\/svg>/g, ' $1 ').replace(/<span class="rl-sp"><\/span>/, ' | ').replace(/<[^>]*>/g, ' ').trim().split(/\s+/)
    const told = head({ onClose: undefined, onSave: () => {}, onCancel: () => {}, onRevert: () => {}, onDelete: () => {} })
    // leaving that keeps nothing is not the × of close
    expect(order(told)).toEqual(['save', '|', 'wrench', 'file-discard', 'trash'])
    // clone stands between tool and the way out; a draft has none
    const all = head({ onRevert: () => {}, onDelete: () => {}, onClone: () => {}, extra: <b>own</b> })
    expect(order(all)).toEqual(['own', '|', 'wrench', 'copy', 'close', 'trash'])
    // in one group, so they wrap together; each named by its title
    expect(order(all.slice(all.indexOf('<span class="rl-acts-end"')))).toEqual(['wrench', 'copy', 'close', 'trash'])
    expect(all.slice(all.indexOf('rl-acts-end')).match(/aria-label="[^"]+"/g)).toHaveLength(4)
    // an editor's own toolbox: its tool button, lit while open
    expect(head({ onClose: () => {}, tool: { on: true, onPress: () => {} } })).toMatch(/rl-btn rl-to on"[^>]*><svg id="wrench"/)
    // nothing to put in a toolbox: no tool button
    expect(head({ onClose: () => {} })).not.toMatch(/wrench/)
    const draft = head({ draft: true, onCancel: () => {} })
    expect(draft.indexOf('rl-sp')).toBeLessThan(draft.indexOf('id="close"'))
    expect(head({ draft: true, onCreate: () => {}, onCancel: () => {} })).toMatch(/<svg id="check-fat".*<svg id="trash-simple"/)
  })
  it('the way to another service: its icon, named by its title, a + only while a press makes the thing', () => {
    const b = (make) => renderToStaticMarkup(<LinkButton icon="pencil-line" make={make} title="note" />)
    expect(b(true)).toMatch(/aria-label="note".*<svg.*<i aria-hidden="true">\+<\/i>/)
    expect(b(false)).not.toMatch(/\+/)
  })
})
