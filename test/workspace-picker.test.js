import test, { afterEach, beforeEach, describe } from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, createMount, fakeKey, loadClient, queryByClass, textOf } from './helpers/client-harness.mjs'

const client = loadClient()
const {
  WorkspacePicker,
  filterWorkspaceList,
  pickerReduce,
  withWorkspaceLabels,
  workspaceDisplayName,
} = client.__test

// The workspace list the user reported as hard to scan in a native dropdown.
const WORKSPACES = [
  { id: 'w-eda-plugin', title: 'EDAplugin', path: 'D:/EDAplugin' },
  { id: 'w-dsh-play', title: 'dsh-play', path: 'D:/dsh-play' },
  { id: 'w-eda-1225', title: 'EDA-12.25', path: 'D:/EDA-12.25' },
  { id: 'w-modeltask', title: 'modelTask', path: 'D:/modelTask' },
  { id: 'w-stm', title: 'STM', path: 'D:/STM' },
  { id: 'w-dsh-1213', title: 'dsh-12.13', path: 'D:/dsh-12.13' },
  { id: 'w-mech', title: '机械设计', path: 'D:/机械设计' },
  { id: 'w-faq', title: 'FAQ', path: 'D:/FAQ' },
]
const labels = list => list.map(workspaceDisplayName)
const contextFor = (value, items = WORKSPACES) => {
  const selected = items.find(item => item.id === value) || null
  return { items, selectedLabel: selected ? workspaceDisplayName(selected) : '', selectedId: value || '' }
}

describe('workspace picker pure logic', () => {
  test('workspace display name prefers title, then path, then a readable unnamed fallback', () => {
    assert.equal(workspaceDisplayName({ id: 'a', title: 'Title', path: 'P' }), 'Title')
    assert.equal(workspaceDisplayName({ id: 'a', title: '', path: 'P' }), 'P')
    assert.equal(workspaceDisplayName({ id: 'a' }), '未命名工作区')
    assert.equal(workspaceDisplayName(null), '')
    assert.equal(workspaceDisplayName({ id: 'a', title: 0 }), '未命名工作区')
    assert.equal(workspaceDisplayName({ id: 'a' }, 'Unnamed workspace'), 'Unnamed workspace')
    assert.equal(workspaceDisplayName({ id: 'a', label: 'Named by label' }), 'Named by label')
  })

  test('unnamed workspaces never show their id and are numbered when there are several', () => {
    const uuidA = '4f91f8c4-3faf-4914-956a-b31b27884587'
    const uuidB = 'b28d7bcb-032e-4ef0-a0d3-7a06330024b3'
    const labeled = withWorkspaceLabels([
      { id: uuidA },
      { id: 'named', title: 'Named', path: 'D:/named' },
      { id: uuidB, path: '' },
    ], 'Unnamed workspace')
    assert.deepEqual(labeled.map(item => item.label), ['Unnamed workspace #1', 'Named', 'Unnamed workspace #2'])
    assert.ok(labeled.every(item => !item.label.includes('4f91f8c4') && !item.label.includes('b28d7bcb')))
    assert.equal(workspaceDisplayName(labeled[0]), 'Unnamed workspace #1')

    const single = withWorkspaceLabels([{ id: uuidA }], '未命名工作区')
    assert.equal(single[0].label, '未命名工作区')
    const pathOnly = withWorkspaceLabels([{ id: uuidA, path: 'D:/work/a' }, { id: uuidB, path: 'D:/work/b' }], '未命名工作区')
    assert.deepEqual(pathOnly.map(item => item.label), ['D:/work/a', 'D:/work/b'])
    assert.deepEqual(withWorkspaceLabels(null, 'x'), [])
  })

  test('filter matches title, path and id without case sensitivity, and returns everything for a blank query', () => {
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, 'dsh')), ['dsh-play', 'dsh-12.13'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, '  EDA ')), ['EDAplugin', 'EDA-12.25'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, '机械')), ['机械设计'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, 'modeltask')), ['modelTask'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, 'D:/STM')), ['STM'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, 'w-faq')), ['FAQ'])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, 'zzz')), [])
    assert.deepEqual(labels(filterWorkspaceList(WORKSPACES, '12.25')), ['EDA-12.25'])

    for (const query of ['', '   ', null, undefined]) {
      const all = filterWorkspaceList(WORKSPACES, query)
      assert.equal(all.length, WORKSPACES.length)
      assert.notEqual(all, WORKSPACES, 'must return a fresh array')
      all.pop()
      assert.equal(WORKSPACES.length, 8, 'must not mutate the source list')
    }
    assert.deepEqual(filterWorkspaceList(null, 'dsh'), [])
    assert.deepEqual(filterWorkspaceList(undefined, ''), [])
    assert.deepEqual(filterWorkspaceList([{ id: 'only' }], 'ONLY'), [{ id: 'only' }])
    assert.deepEqual(filterWorkspaceList([null, { id: 'ok', title: 'Okay' }, { id: 'x' }], 'ok'), [{ id: 'ok', title: 'Okay' }])
  })

  test('opening the picker resets the query and highlights the selected workspace', () => {
    const context = contextFor('w-dsh-play')
    const opened = pickerReduce(null, { type: 'focus' }, context)
    assert.deepEqual(opened, { open: true, query: '', active: 1 })
    // Focusing again while open keeps the typed text untouched.
    const typed = pickerReduce(opened, { type: 'type', query: 'eda' }, context)
    assert.deepEqual(pickerReduce(typed, { type: 'focus' }, context), typed)
    // Toggling closed then open starts over from the full list.
    const closed = pickerReduce(typed, { type: 'toggle' }, context)
    assert.deepEqual(closed, { open: false, query: 'dsh-play', active: -1 })
    assert.deepEqual(pickerReduce(closed, { type: 'toggle' }, context), { open: true, query: '', active: 1 })
    // Opening with no selection leaves nothing highlighted.
    assert.deepEqual(pickerReduce(null, { type: 'open' }, contextFor('', [])), { open: true, query: '', active: -1 })
  })

  test('typing filters and moves the highlight to the first match or to none', () => {
    const context = contextFor('w-dsh-play')
    let state = pickerReduce(null, { type: 'focus' }, context)
    state = pickerReduce(state, { type: 'type', query: 'DSH' }, context)
    assert.deepEqual(state, { open: true, query: 'DSH', active: 0 })
    state = pickerReduce(state, { type: 'type', query: 'zzz' }, context)
    assert.deepEqual(state, { open: true, query: 'zzz', active: -1 })
    assert.equal(pickerReduce(state, { type: 'move', delta: 1 }, context).active, -1)
    // Enter without any match stays open and selects nothing.
    const noMatch = pickerReduce(state, { type: 'enter' }, context)
    assert.equal(noMatch.open, true)
    assert.equal(noMatch.selectId, undefined)
    // Typing opens the picker even when it was closed.
    const typedFromClosed = pickerReduce(pickerReduce(null, { type: 'focus' }, context), { type: 'type', query: 'dsh' }, { ...context })
    assert.equal(typedFromClosed.open, true)
    assert.equal(typedFromClosed.query, 'dsh')
  })

  test('arrow navigation wraps in both directions and skips over empty results', () => {
    const context = contextFor('w-dsh-play')
    let state = pickerReduce(null, { type: 'focus' }, context)
    state = pickerReduce(state, { type: 'type', query: 'dsh' }, context)
    assert.equal(state.active, 0)
    assert.equal(pickerReduce(state, { type: 'move', delta: 1 }, context).active, 1)
    assert.equal(pickerReduce(state, { type: 'move', delta: -1 }, context).active, 1)
    assert.equal(pickerReduce(pickerReduce(state, { type: 'move', delta: -1 }, context), { type: 'move', delta: 1 }, context).active, 0)
    state = pickerReduce(state, { type: 'type', query: 'eda' }, context)
    assert.equal(pickerReduce(pickerReduce(state, { type: 'move', delta: -1 }, context), { type: 'move', delta: 1 }, context).active, 0)

    const unselected = contextFor('')
    assert.equal(pickerReduce(null, { type: 'move', delta: 1 }, unselected).active, 0)
    assert.equal(pickerReduce(null, { type: 'move', delta: -1 }, unselected).active, WORKSPACES.length - 1)
    const empty = pickerReduce(pickerReduce(null, { type: 'type', query: 'zzz' }, unselected), { type: 'move', delta: 1 }, unselected)
    assert.deepEqual(empty, { open: true, query: 'zzz', active: -1 })
  })

  test('Enter and select emit the chosen id, while Escape and blur only close', () => {
    const context = contextFor('w-dsh-play')
    let state = pickerReduce(null, { type: 'focus' }, context)
    // Enter from a closed state only opens.
    assert.deepEqual(pickerReduce(null, { type: 'enter' }, context), { open: true, query: '', active: 1 })
    // Enter picks the active option.
    state = pickerReduce(state, { type: 'type', query: 'eda' }, context)
    state = pickerReduce(state, { type: 'move', delta: 1 }, context)
    assert.deepEqual(pickerReduce(state, { type: 'enter' }, context), { open: false, query: 'EDA-12.25', active: -1, selectId: 'w-eda-1225' })
    // Stale active index falls back to the first remaining option.
    assert.equal(pickerReduce({ open: true, query: 'dsh', active: 5 }, { type: 'enter' }, context).selectId, 'w-dsh-play')
    // Mouse selection.
    assert.deepEqual(pickerReduce(state, { type: 'select', id: 'w-mech' }, context), { open: false, query: '机械设计', active: -1, selectId: 'w-mech' })
    assert.deepEqual(pickerReduce(state, { type: 'select', id: 'missing' }, context), state)
    // Escape and blur close without selecting.
    assert.deepEqual(pickerReduce(state, { type: 'escape' }, context), { open: false, query: 'dsh-play', active: -1 })
    assert.deepEqual(pickerReduce(state, { type: 'blur' }, context), { open: false, query: 'dsh-play', active: -1 })
    // Closing an already closed picker is a no-op, as are unknown actions.
    const closed = pickerReduce(state, { type: 'escape' }, context)
    assert.deepEqual(pickerReduce(closed, { type: 'escape' }, context), closed)
    assert.deepEqual(pickerReduce(closed, { type: 'blur' }, context), closed)
    assert.deepEqual(pickerReduce(closed, { type: 'noop' }, context), closed)
  })
})

describe('mounted workspace picker', () => {
  let documentStub

  beforeEach(() => {
    documentStub = createDocument()
    globalThis.document = documentStub
  })

  afterEach(() => {
    if (documentStub) delete globalThis.document
  })

  const mountPicker = props => {
    const calls = []
    const mount = createMount(WorkspacePicker, {
      id: 'dshm-workspace',
      items: WORKSPACES,
      value: 'w-dsh-play',
      ariaLabel: '工作区',
      toggleLabel: '展开工作区列表',
      noMatchLabel: '没有匹配的工作区',
      onChange: id => calls.push(id),
      ...props,
    })
    mount.mount()
    return { mount, calls }
  }
  const input = mount => mount.find(node => node.tag === 'input')[0]
  const options = mount => mount.find(node => node.props.role === 'option')
  const activeOption = mount => options(mount).find(node => node.props['aria-selected'] === 'true' && node.props.className.includes('is-active'))
  const listbox = mount => mount.find(node => node.props.role === 'listbox')[0]

  test('renders a collapsed combobox showing the current workspace', () => {
    const { mount } = mountPicker({})
    const field = input(mount)
    assert.equal(field.props.role, 'combobox')
    assert.equal(field.props['aria-expanded'], 'false')
    assert.equal(field.props['aria-controls'], 'dshm-workspace-list')
    assert.equal(field.props['aria-autocomplete'], 'list')
    assert.equal(field.props['aria-label'], '工作区')
    assert.equal(field.props.value, 'dsh-play')
    assert.equal(field.props.autoComplete, 'off')
    assert.equal(listbox(mount), undefined)
    assert.equal(queryByClass(mount, 'dshm-wsp-toggle')[0].props['aria-label'], '展开工作区列表')
    mount.unmount()
  })

  test('focus opens the list with every workspace and highlights the current one', () => {
    const { mount } = mountPicker({})
    let selected = 0
    mount.fire(input(mount), 'onFocus', { target: { select() { selected += 1 } } })
    assert.equal(selected, 1)
    const field = input(mount)
    assert.equal(field.props['aria-expanded'], 'true')
    assert.equal(field.props.value, '', 'the open field is cleared so typing starts a real search')
    assert.ok(listbox(mount))
    assert.deepEqual(options(mount).map(textOf), WORKSPACES.map(workspaceDisplayName).map((title, index) => title + WORKSPACES[index].path))
    assert.equal(options(mount).length, 8)
    assert.equal(options(mount)[1].props['aria-selected'], 'true')
    assert.ok(options(mount)[1].props.className.includes('is-selected'))
    assert.ok(options(mount)[1].props.className.includes('is-active'))
    assert.equal(field.props['aria-activedescendant'], 'dshm-workspace-opt-1')
    assert.equal(activeOption(mount).props.id, 'dshm-workspace-opt-1')
    mount.unmount()
  })

  test('typing filters the options and shows the empty message when nothing matches', () => {
    const { mount } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    mount.fire(input(mount), 'onChange', { target: { value: 'dsh' } })
    assert.equal(input(mount).props.value, 'dsh')
    assert.deepEqual(options(mount).map(node => textOf(node.querySelector('.dshm-wsp-option-title'))), ['dsh-play', 'dsh-12.13'])
    assert.equal(options(mount)[0].props['aria-selected'], 'true')
    assert.equal(options(mount)[0].props.id, 'dshm-workspace-opt-0')
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-0')

    mount.fire(input(mount), 'onChange', { target: { value: 'zzz' } })
    assert.deepEqual(options(mount), [])
    assert.equal(textOf(queryByClass(mount, 'dshm-wsp-empty')[0]), '没有匹配的工作区')
    assert.equal(input(mount).props['aria-activedescendant'], undefined)
    assert.equal(input(mount).props['aria-expanded'], 'true')

    mount.fire(input(mount), 'onChange', { target: { value: '机械' } })
    assert.deepEqual(options(mount).map(node => textOf(node.querySelector('.dshm-wsp-option-title'))), ['机械设计'])
    assert.equal(textOf(options(mount)[0].querySelector('.dshm-wsp-option-path')), 'D:/机械设计')
    mount.unmount()
  })

  test('arrow keys move the highlight, Enter picks it and Escape restores the closed field', () => {
    const { mount, calls } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    mount.fire(input(mount), 'onChange', { target: { value: 'eda' } })
    const down = fakeKey('ArrowDown')
    mount.fire(input(mount), 'onKeyDown', down)
    assert.equal(down.prevented, true)
    assert.equal(down.stopped, false)
    assert.equal(activeOption(mount).props.id, 'dshm-workspace-opt-1')
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-1')

    mount.fire(input(mount), 'onKeyDown', fakeKey('ArrowDown'))
    assert.equal(activeOption(mount).props.id, 'dshm-workspace-opt-0', 'ArrowDown wraps around')
    mount.fire(input(mount), 'onKeyDown', fakeKey('ArrowUp'))
    assert.equal(activeOption(mount).props.id, 'dshm-workspace-opt-1', 'ArrowUp wraps around')

    const enter = fakeKey('Enter')
    mount.fire(input(mount), 'onKeyDown', enter)
    assert.equal(enter.prevented, true)
    assert.deepEqual(calls, ['w-eda-1225'])
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(listbox(mount), undefined)
    // The parent echoes the new value back as props.value.
    mount.update({ value: 'w-eda-1225' })
    assert.equal(input(mount).props.value, 'EDA-12.25')

    mount.fire(input(mount), 'onFocus', { target: {} })
    assert.equal(input(mount).props['aria-expanded'], 'true')
    const escape = fakeKey('Escape')
    mount.fire(input(mount), 'onKeyDown', escape)
    assert.equal(escape.prevented, true)
    assert.equal(escape.stopped, true)
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(input(mount).props.value, 'EDA-12.25')
    mount.unmount()
  })

  test('Enter on the already selected workspace closes without emitting a change', () => {
    const { mount, calls } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    // Opening highlights the current workspace, so Enter without typing keeps it.
    mount.fire(input(mount), 'onKeyDown', fakeKey('Enter'))
    assert.deepEqual(calls, [])
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(input(mount).props.value, 'dsh-play')
    mount.unmount()
  })

  test('the toggle button opens and closes; mouse selection emits the id', () => {
    const { mount, calls } = mountPicker({ value: '' })
    const toggle = queryByClass(mount, 'dshm-wsp-toggle')[0]
    assert.equal(input(mount).props.value, '')
    let down = { prevented: false, preventDefault() { this.prevented = true } }
    mount.fire(toggle, 'onMouseDown', down)
    assert.equal(down.prevented, true, 'keeps focus in the field while clicking the toggle')
    mount.fire(toggle, 'onClick', {})
    assert.equal(input(mount).props['aria-expanded'], 'true')
    // Nothing is selected, so nothing is highlighted until the first arrow press.
    assert.equal(input(mount).props['aria-activedescendant'], undefined)
    mount.fire(input(mount), 'onKeyDown', fakeKey('ArrowDown'))
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-0')

    const target = options(mount)[2]
    down = { prevented: false, preventDefault() { this.prevented = true } }
    mount.fire(target, 'onMouseDown', down)
    assert.equal(down.prevented, true)
    mount.fire(target, 'onClick', {})
    assert.deepEqual(calls, ['w-eda-1225'])
    mount.update({ value: 'w-eda-1225' })
    assert.equal(input(mount).props.value, 'EDA-12.25')
    assert.equal(input(mount).props['aria-expanded'], 'false')

    // Reopening highlights the newly chosen workspace and scrolls it into view.
    const toggleAgain = queryByClass(mount, 'dshm-wsp-toggle')[0]
    mount.fire(toggleAgain, 'onClick', {})
    assert.equal(input(mount).props['aria-expanded'], 'true')
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-2')
    assert.equal(mount.scrolled.at(-1).props['data-index'], 2)
    mount.fire(toggleAgain, 'onClick', {})
    assert.equal(input(mount).props['aria-expanded'], 'false')
    mount.unmount()
  })

  test('hovering an option moves the highlight and scrolls it into view', () => {
    const { mount } = mountPicker({ value: '' })
    mount.fire(queryByClass(mount, 'dshm-wsp-toggle')[0], 'onClick', {})
    const third = options(mount)[3]
    mount.fire(third, 'onMouseEnter', {})
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-3')
    assert.ok(options(mount)[3].props.className.includes('is-active'))
    assert.equal(options(mount).filter(node => node.props.className.includes('is-active')).length, 1)
    assert.equal(mount.scrolled.at(-1).props['data-index'], 3)
    mount.unmount()
  })

  test('blur inside the picker keeps it open; blur outside and outside pointerdown close it', () => {
    const { mount } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    assert.equal(documentStub.count('pointerdown'), 1)

    mount.fire(input(mount), 'onBlur', { relatedTarget: listbox(mount) })
    assert.equal(input(mount).props['aria-expanded'], 'true', 'focus moving into the list keeps it open')
    mount.fire(input(mount), 'onBlur', { relatedTarget: {} })
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(documentStub.count('pointerdown'), 0, 'closing removes the outside-click listener')

    mount.fire(input(mount), 'onFocus', { target: {} })
    assert.equal(documentStub.count('pointerdown'), 1)
    documentStub.dispatch('pointerdown', { target: input(mount) })
    mount.flush()
    assert.equal(input(mount).props['aria-expanded'], 'true', 'pointerdown inside the picker is ignored')
    documentStub.dispatch('pointerdown', { target: {} })
    mount.flush()
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(documentStub.count('pointerdown'), 0)
    mount.unmount()
  })

  test('an external value change closes an open search and shows the new workspace', () => {
    const { mount } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    mount.fire(input(mount), 'onChange', { target: { value: 'eda' } })
    assert.equal(input(mount).props['aria-expanded'], 'true')
    mount.update({ value: 'w-mech' })
    assert.equal(input(mount).props['aria-expanded'], 'false')
    assert.equal(input(mount).props.value, '机械设计')
    assert.equal(documentStub.count('pointerdown'), 0)
    mount.fire(input(mount), 'onFocus', { target: {} })
    assert.equal(input(mount).props['aria-expanded'], 'true')
    assert.equal(input(mount).props['aria-activedescendant'], 'dshm-workspace-opt-6')
    mount.unmount()
  })

  test('a disabled picker exposes disabled controls', () => {
    const { mount } = mountPicker({ disabled: true })
    assert.equal(input(mount).props.disabled, true)
    assert.equal(queryByClass(mount, 'dshm-wsp-toggle')[0].props.disabled, true)
    mount.unmount()
  })

  test('unmounting while open removes the document listener', () => {
    const { mount } = mountPicker({})
    mount.fire(input(mount), 'onFocus', { target: {} })
    assert.equal(documentStub.count('pointerdown'), 1)
    mount.unmount()
    assert.equal(documentStub.count('pointerdown'), 0)
    assert.equal(input(mount), undefined)
  })
})
