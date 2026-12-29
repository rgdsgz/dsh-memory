window.__ModuleLoader__.load({
  id: '@rgdsgz/dsh-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState, useRef } = React

    const API_PREFIX = '/api/rgdsgz/dsh-memory'
    const MAX_IMPORT_BYTES = 32 * 1024 * 1024
    const MEMORY_TYPES = ['project', 'reference', 'feedback']
    const DEFAULT_MEMORY_CYCLE_DAYS = 14
    const DEFAULT_REVIEW_BACK = 0.25
    const MEMORY_CYCLE_OPTIONS = [7, 14, 28]
    const REVIEW_BACK_OPTIONS = [1 / 8, 1 / 4, 1 / 3]
    const DEFAULT_TIMEOUT_MS = 20000
    const normalizeReviewBack = value => {
      const numeric = Number(value)
      return REVIEW_BACK_OPTIONS.find(option => Math.abs(option - numeric) < 1e-9) ?? DEFAULT_REVIEW_BACK
    }

    const styles = {
      page: { maxWidth: 1000, width: '100%', padding: '8px 4px 32px', boxSizing: 'border-box' },
      title: { margin: '0 0 6px', fontSize: 22, fontWeight: 650 },
      subtitle: { margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, opacity: 0.86 },
      note: { margin: '0 0 8px', fontSize: 12.5, lineHeight: 1.55, opacity: 0.72 },
      warn: { margin: '8px 0', fontSize: 12.5, lineHeight: 1.5, opacity: 0.9 },
      card: { border: '1px solid rgba(128,128,128,0.32)', borderRadius: 10, padding: 16, marginTop: 16 },
      heading: { margin: '0 0 6px', fontSize: 15.5, fontWeight: 600 },
      subheading: { margin: '10px 0 4px', fontSize: 13.5, fontWeight: 600 },
      hint: { display: 'block', margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, opacity: 0.68 },
      checkRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 },
      actions: { display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' },
      button: {
        padding: '7px 12px', color: 'inherit', background: 'rgba(128,128,128,0.14)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      danger: { borderColor: 'rgba(220,76,76,0.65)' },
      notice: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, overflowWrap: 'anywhere' },
      error: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, opacity: 0.92, overflowWrap: 'anywhere' },
      row: { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' },
      field: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10, flex: '1 1 220px', minWidth: 0 },
      labelText: { fontSize: 12.5, fontWeight: 600, opacity: 0.88 },
      input: {
        padding: '7px 9px', color: 'inherit', background: 'rgba(128,128,128,0.08)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 13, boxSizing: 'border-box', width: '100%', minWidth: 0,
      },
      textarea: {
        padding: '7px 9px', color: 'inherit', background: 'rgba(128,128,128,0.08)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 13, boxSizing: 'border-box', width: '100%', minHeight: 130,
        resize: 'vertical', lineHeight: 1.5,
      },
      split: { display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start', marginTop: 6 },
      column: { flex: '1 1 300px', minWidth: 0 },
      columnWide: { flex: '1 1 360px', minWidth: 0 },
      searchForm: { display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 280px', marginTop: 10, flexWrap: 'wrap' },
      listHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 12 },
      batchBar: {
        marginTop: 8, padding: '8px 10px', border: '1px dashed rgba(128,128,128,0.4)',
        borderRadius: 8, background: 'rgba(128,128,128,0.06)',
      },
      batchButtons: { display: 'flex', flexWrap: 'wrap', gap: 6 },
      item: {
        display: 'flex', alignItems: 'flex-start', gap: 9, padding: '8px 10px',
        border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, marginTop: 8,
      },
      itemActive: { background: 'rgba(80,140,255,0.12)', borderColor: 'rgba(80,140,255,0.55)' },
      itemMain: {
        flex: 1, minWidth: 0, textAlign: 'left', color: 'inherit', background: 'transparent',
        border: 'none', padding: 0, cursor: 'pointer', font: 'inherit',
      },
      itemTitleRow: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
      itemTitle: { fontSize: 13.5, fontWeight: 600, overflowWrap: 'anywhere' },
      itemDesc: { fontSize: 12.5, lineHeight: 1.45, opacity: 0.78, marginTop: 4, overflowWrap: 'anywhere' },
      metaLine: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 11.5, opacity: 0.68, marginTop: 5 },
      badge: {
        fontSize: 11, lineHeight: 1.4, padding: '0 6px', border: '1px solid rgba(128,128,128,0.4)',
        borderRadius: 999, opacity: 0.9, whiteSpace: 'nowrap',
      },
      dashboardButtonActive: { borderColor: 'rgba(80,140,255,0.75)', background: 'rgba(80,140,255,0.18)' },
      summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginTop: 12 },
      summaryCard: { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, padding: '10px 12px', background: 'rgba(128,128,128,0.05)' },
      summaryValue: { fontSize: 22, fontWeight: 650, lineHeight: 1.2 },
      summaryLabel: { fontSize: 11.5, opacity: 0.7, marginTop: 3 },
      chart: { display: 'block', width: '100%', height: 'auto', marginTop: 10, border: '1px solid rgba(128,128,128,0.25)', borderRadius: 8, background: 'rgba(128,128,128,0.04)' },
      memRow: { borderTop: '1px solid rgba(128,128,128,0.18)', padding: '8px 0', marginTop: 2 },
      memRowHead: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
      meter: { height: 7, borderRadius: 999, background: 'rgba(128,128,128,0.22)', overflow: 'hidden', marginTop: 6 },
      meterFill: { height: '100%', borderRadius: 999 },
    }

    // Native select popups are painted by the browser outside the page surface.
    // Give both the control and its options an opaque DSH theme background so
    // inherited light text in dark mode never lands on the platform's white menu.
    const selectStyle = {
      ...styles.input,
      color: 'var(--dsw-alias-label-primary, CanvasText)',
      background: 'var(--dsw-alias-bg-layer-3, Canvas)',
    }
    const optionStyle = {
      color: 'var(--dsw-alias-label-primary, CanvasText)',
      background: 'var(--dsw-alias-bg-layer-3, Canvas)',
    }

    // Dashboard-only presentation. Everything is scoped under .dshm-dash so
    // the rest of the settings page keeps its plain, compact DSH look.
    const DASHBOARD_TYPE_COLORS = { project: '#818cf8', reference: '#34d399', feedback: '#fbbf24', other: '#94a3b8' }
    const DASH_GEOMETRY = { width: 600, height: 290, plotLeft: 58, plotRight: 588, plotTop: 30, plotBottom: 238, clusterDist: 15, kbSnap: 4.2 }
    const DASH_KNOWN_TYPES = ['project', 'reference', 'feedback']
    const DASHBOARD_TIP_MEMBERS = 5
    const DASH_CURVE_RESIDUAL = Math.exp(-5)

    function dashboardCurveWeight(position) {
      const x = Math.min(1, Math.max(0, Number(position) || 0))
      if (x <= 0) return 1
      if (x >= 1) return 0
      return Math.min(1, Math.max(0, (Math.exp(-5 * x) - DASH_CURVE_RESIDUAL) / (1 - DASH_CURVE_RESIDUAL)))
    }

    function workspaceDisplayName(item) {
      return String((item && (item.title || item.path || item.id)) || '')
    }

    function filterWorkspaceList(items, query) {
      const list = Array.isArray(items) ? items : []
      const raw = String(query === null || query === undefined ? '' : query).trim()
      if (!raw) return list.slice()
      const token = raw.toLowerCase()
      return list.filter(item => item && [item.title, item.path, item.id]
        .some(value => String(value === null || value === undefined ? '' : value).toLowerCase().includes(token)))
    }

    // A small, DOM-free state machine for the searchable workspace picker. The
    // React component only translates events into actions and renders state.
    function pickerReduce(state, action, context) {
      const items = Array.isArray(context && context.items) ? context.items : []
      const selectedLabel = String((context && context.selectedLabel) || '')
      const selectedId = String((context && context.selectedId) || '')
      const previous = state || {}
      const current = {
        open: previous.open === true,
        query: previous.open === true ? String(previous.query === null || previous.query === undefined ? '' : previous.query) : selectedLabel,
        active: previous.open === true && Number.isInteger(previous.active) ? previous.active : -1,
      }
      const opened = () => {
        const list = filterWorkspaceList(items, '')
        const index = list.findIndex(item => item.id === selectedId)
        return { open: true, query: '', active: index }
      }
      const close = selectId => {
        const next = { open: false, query: selectedLabel, active: -1 }
        if (selectId !== undefined) next.selectId = selectId
        return next
      }
      const type = action && action.type
      if (type === 'focus' || type === 'open') return current.open ? current : opened()
      if (type === 'toggle') return current.open ? close() : opened()
      if (type === 'type') {
        const query = String(action.query === null || action.query === undefined ? '' : action.query)
        const list = filterWorkspaceList(items, query)
        return { open: true, query, active: list.length > 0 ? 0 : -1 }
      }
      if (type === 'move') {
        const base = current.open ? current : opened()
        const list = filterWorkspaceList(items, base.query)
        if (list.length === 0) return { ...base, open: true, active: -1 }
        const delta = Number(action.delta) || 0
        let index = base.active
        if (!(index >= 0 && index < list.length)) index = delta > 0 ? 0 : list.length - 1
        else index = ((index + delta) % list.length + list.length) % list.length
        return { ...base, open: true, active: index }
      }
      if (type === 'enter') {
        if (!current.open) return opened()
        const list = filterWorkspaceList(items, current.query)
        if (list.length === 0) return current
        const index = current.active >= 0 && current.active < list.length ? current.active : 0
        const chosen = list[index]
        return { open: false, query: workspaceDisplayName(chosen), active: -1, selectId: chosen.id }
      }
      if (type === 'select') {
        const chosen = items.find(item => item.id === action.id)
        if (!chosen) return current
        return { open: false, query: workspaceDisplayName(chosen), active: -1, selectId: chosen.id }
      }
      if (type === 'escape' || type === 'blur') return current.open ? close() : current
      return current
    }

    function buildDashboardClusters(memories) {
      const list = Array.isArray(memories) ? memories.slice() : []
      const plotWidth = DASH_GEOMETRY.plotRight - DASH_GEOMETRY.plotLeft
      const plotHeight = DASH_GEOMETRY.plotBottom - DASH_GEOMETRY.plotTop
      list.sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0))
      const groups = []
      list.forEach(memory => {
        const x = DASH_GEOMETRY.plotLeft + (Number(memory.position) || 0) * plotWidth
        const last = groups[groups.length - 1]
        if (last && x - last.maxX <= DASH_GEOMETRY.clusterDist) {
          last.members.push(memory)
          last.maxX = x
        } else {
          groups.push({ members: [memory], maxX: x })
        }
      })
      return groups.map((group, index) => {
        const meanX = group.members.reduce((sum, memory) => (
          sum + DASH_GEOMETRY.plotLeft + (Number(memory.position) || 0) * plotWidth
        ), 0) / group.members.length
        const position = Math.min(1, Math.max(0, (meanX - DASH_GEOMETRY.plotLeft) / plotWidth))
        const weight = dashboardCurveWeight(position)
        return {
          id: `c${index}`,
          members: group.members,
          memberIds: group.members.map(memory => memory.id),
          position,
          weight,
          x: meanX,
          y: DASH_GEOMETRY.plotTop + (1 - weight) * plotHeight,
        }
      })
    }

    function dashboardMemoryTitle(memory) {
      return String((memory && memory.title) || '')
    }

    function dashboardUpdatedMs(memory) {
      const ms = Date.parse(memory && memory.updatedAt)
      return Number.isFinite(ms) ? ms : 0
    }

    function visibleDashboardMemories(memories, options) {
      const opts = options || {}
      const query = String(opts.search === null || opts.search === undefined ? '' : opts.search).trim().toLowerCase()
      const typeFilter = opts.typeFilter || 'all'
      const pinnedOnly = opts.pinnedOnly === true
      const sort = opts.sort || 'urgency'
      const byTitle = (a, b) => dashboardMemoryTitle(a).localeCompare(dashboardMemoryTitle(b), 'zh-Hans-CN')
      const pinnedLast = (a, b) => (a.pinned === true ? 1 : 0) - (b.pinned === true ? 1 : 0)
      const list = (Array.isArray(memories) ? memories : []).filter(memory => {
        if (typeFilter === 'other') {
          if (DASH_KNOWN_TYPES.includes(memory.type)) return false
        } else if (typeFilter !== 'all' && memory.type !== typeFilter) {
          return false
        }
        if (pinnedOnly && memory.pinned !== true) return false
        if (query && !dashboardMemoryTitle(memory).toLowerCase().includes(query)) return false
        return true
      })
      if (sort === 'weightDesc') {
        list.sort((a, b) => pinnedLast(b, a) || ((Number(b.weight) || 0) - (Number(a.weight) || 0)) || byTitle(a, b))
      } else if (sort === 'updated') {
        list.sort((a, b) => (dashboardUpdatedMs(b) - dashboardUpdatedMs(a)) || byTitle(a, b))
      } else if (sort === 'title') {
        list.sort(byTitle)
      } else {
        list.sort((a, b) => pinnedLast(a, b)
          || ((Number(a.weight) || 0) - (Number(b.weight) || 0))
          || ((Number(a.position) || 0) - (Number(b.position) || 0))
          || byTitle(a, b))
      }
      return list
    }

    function pruneDashboardHover(hover, ids) {
      if (!hover) return null
      const has = id => (ids instanceof Set ? ids.has(id) : Array.isArray(ids) ? ids.includes(id) : false)
      if (hover.kind === 'memory') return has(hover.id) ? hover : null
      if (hover.kind === 'cluster') {
        const remain = (hover.ids || []).filter(has)
        if (remain.length === 0) return null
        if (remain.length === 1) return { kind: 'memory', id: remain[0], source: hover.source }
        if (remain.length === (hover.ids || []).length) return hover
        return { kind: 'cluster', ids: remain, source: hover.source }
      }
      return hover
    }

    function pruneDashboardSelection(selected, ids) {
      if (!Array.isArray(selected) || selected.length === 0) return null
      const has = id => (ids instanceof Set ? ids.has(id) : Array.isArray(ids) ? ids.includes(id) : false)
      const keep = selected.filter(has)
      if (keep.length === 0) return null
      return keep.length === selected.length ? selected : keep
    }

    function toggleDashboardSelection(selected, ids) {
      const current = Array.isArray(selected) ? selected : []
      const targets = (Array.isArray(ids) ? ids : []).filter(id => id !== undefined && id !== null)
      if (targets.length === 0) return current
      const allSelected = targets.every(id => current.includes(id))
      if (allSelected) return current.filter(id => !targets.includes(id))
      return current.concat(targets.filter(id => !current.includes(id)))
    }

    function dashboardHoverSig(hover) {
      if (!hover) return ''
      if (hover.kind === 'curve') return `curve:${(Number(hover.position) || 0).toFixed(4)}`
      if (hover.kind === 'memory') return `memory:${hover.id}:${hover.source || 'chart'}`
      return `cluster:${(hover.ids || []).join('|')}:${hover.source || 'chart'}`
    }

    function dashboardClusterForHover(clusters, hover) {
      if (!hover || !Array.isArray(clusters)) return null
      const id = hover.kind === 'memory' ? hover.id : hover.kind === 'cluster' ? (hover.ids || [])[0] : null
      if (!id) return null
      return clusters.find(candidate => candidate.memberIds.includes(id)) || null
    }

    function findDashboardCluster(clusters, point, scale) {
      if (!Array.isArray(clusters) || !point) return null
      const threshold = 18 / (scale > 0 ? scale : 1)
      let best = null
      let bestDistance = Infinity
      clusters.forEach(candidate => {
        const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y)
        const radius = candidate.members.length > 1 ? threshold + 2 : threshold
        if (distance <= radius && distance < bestDistance) {
          best = candidate
          bestDistance = distance
        }
      })
      return best
    }

    function dashboardRelativeParts(thenMs, nowMs) {
      const then = Number(thenMs)
      const now = nowMs === undefined ? Date.now() : Number(nowMs)
      if (!Number.isFinite(then) || !Number.isFinite(now)) return null
      const diff = now - then
      if (diff < 60000) return { unit: 'justNow', count: 0 }
      const minutes = Math.floor(diff / 60000)
      if (minutes < 60) return { unit: 'minute', count: minutes }
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return { unit: 'hour', count: hours }
      return { unit: 'day', count: Math.floor(hours / 24) }
    }

    // Searchable workspace dropdown shared by the settings page and the
    // dashboard. The DOM-free decisions live in pickerReduce(); this component
    // only maps events to actions and renders the result.
    function WorkspacePicker(props) {
      const items = Array.isArray(props.items) ? props.items : []
      const selected = items.find(item => item.id === props.value) || null
      const selectedLabel = selected ? workspaceDisplayName(selected) : ''
      const [picker, setPicker] = useState({ open: false, query: '', active: -1 })
      const rootRef = useRef(null)
      const listRef = useRef(null)
      const context = { items, selectedLabel, selectedId: props.value === undefined || props.value === null ? '' : String(props.value) }
      const dispatch = action => setPicker(previous => pickerReduce(previous, action, context))
      const inputId = props.id || 'dshm-wsp'
      const listId = inputId + '-list'

      useEffect(() => {
        setPicker({ open: false, query: '', active: -1 })
      }, [props.value])

      useEffect(() => {
        if (picker.selectId === undefined) return
        const nextId = picker.selectId
        setPicker(previous => ({ open: previous.open, query: previous.query, active: previous.active }))
        if (nextId !== props.value && typeof props.onChange === 'function') props.onChange(nextId)
      }, [picker.selectId])

      useEffect(() => {
        if (!picker.open) return undefined
        const closeOutside = event => {
          const target = event && event.target
          if (rootRef.current && target && typeof rootRef.current.contains === 'function' && rootRef.current.contains(target)) return
          dispatch({ type: 'blur' })
        }
        document.addEventListener('pointerdown', closeOutside)
        return () => document.removeEventListener('pointerdown', closeOutside)
      }, [picker.open])

      useEffect(() => {
        if (!picker.open || picker.active < 0) return
        const node = listRef.current && typeof listRef.current.querySelector === 'function'
          ? listRef.current.querySelector('[data-index="' + picker.active + '"]')
          : null
        if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' })
      }, [picker.open, picker.active])

      const list = picker.open ? filterWorkspaceList(items, picker.query) : []

      return h('div', { ref: rootRef, className: 'dshm-wsp' + (props.className ? ' ' + props.className : '') },
        h('input', {
          id: inputId,
          type: 'text',
          className: 'dshm-wsp-input',
          value: picker.open ? picker.query : selectedLabel,
          placeholder: props.placeholder || '',
          disabled: props.disabled === true,
          autoComplete: 'off',
          spellCheck: false,
          role: 'combobox',
          'aria-label': props.ariaLabel || props.placeholder || '',
          'aria-expanded': picker.open ? 'true' : 'false',
          'aria-controls': listId,
          'aria-autocomplete': 'list',
          'aria-activedescendant': picker.open && picker.active >= 0 ? inputId + '-opt-' + picker.active : undefined,
          onFocus: event => {
            const node = event && event.target
            if (node && typeof node.select === 'function') node.select()
            dispatch({ type: 'focus' })
          },
          onBlur: event => {
            const next = event && event.relatedTarget
            if (next && rootRef.current && typeof rootRef.current.contains === 'function' && rootRef.current.contains(next)) return
            dispatch({ type: 'blur' })
          },
          onChange: event => dispatch({ type: 'type', query: event.target.value }),
          onKeyDown: event => {
            const key = event.key
            if (key === 'ArrowDown') {
              event.preventDefault()
              dispatch({ type: 'move', delta: 1 })
            } else if (key === 'ArrowUp') {
              event.preventDefault()
              dispatch({ type: 'move', delta: -1 })
            } else if (key === 'Enter') {
              if (picker.open) {
                event.preventDefault()
                dispatch({ type: 'enter' })
              }
            } else if (key === 'Escape' && picker.open) {
              event.preventDefault()
              event.stopPropagation()
              dispatch({ type: 'escape' })
            }
          },
        }),
        h('button', {
          type: 'button',
          tabIndex: -1,
          className: 'dshm-wsp-toggle',
          disabled: props.disabled === true,
          'aria-label': props.toggleLabel || props.ariaLabel || '',
          onMouseDown: event => { if (typeof event.preventDefault === 'function') event.preventDefault() },
          onClick: () => dispatch({ type: 'toggle' }),
        }, picker.open ? '▴' : '▾'),
        picker.open && h('div', { ref: listRef, className: 'dshm-wsp-list', role: 'listbox', id: listId },
          list.length === 0
            ? h('div', { className: 'dshm-wsp-empty' }, props.noMatchLabel || props.emptyLabel || '')
            : list.map((item, index) => h('div', {
                key: item.id,
                id: inputId + '-opt-' + index,
                role: 'option',
                'data-index': index,
                'aria-selected': index === picker.active ? 'true' : 'false',
                className: 'dshm-wsp-option' + (index === picker.active ? ' is-active' : '') + (item.id === props.value ? ' is-selected' : ''),
                onMouseDown: event => { if (typeof event.preventDefault === 'function') event.preventDefault() },
                onMouseEnter: () => setPicker(previous => previous.open ? { ...previous, active: index } : previous),
                onClick: () => dispatch({ type: 'select', id: item.id }),
              },
                h('span', { className: 'dshm-wsp-option-title' }, workspaceDisplayName(item)),
                item.path && h('span', { className: 'dshm-wsp-option-path' }, String(item.path)),
              )),
        ),
      )
    }

    // Shared by the workspace pickers on the settings page and the dashboard.
    // The settings page keeps DSH theme variables; the dashboard overrides the
    // colors below with its own dark palette.
    const WORKSPACE_PICKER_CSS = `
      .dshm-wsp { position: relative; min-width: 0; font: inherit; font-size: 13px; }
      .dshm-workspace-picker { max-width: 420px; }
      .dshm-wsp-input { display: block; width: 100%; padding: 7px 32px 7px 10px; border-radius: 9px; border: 1px solid rgba(128,128,128,.45); background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08)); color: var(--dsw-alias-label-primary, CanvasText); font: inherit; font-size: 13px; line-height: 1.5; outline: none; box-sizing: border-box; transition: border-color .18s ease, box-shadow .18s ease; }
      .dshm-wsp-input::placeholder { color: rgba(148,163,184,.75); }
      .dshm-wsp-input:focus { border-color: rgba(103,232,249,.8); box-shadow: 0 0 0 3px rgba(34,211,238,.13); }
      .dshm-wsp-input:disabled { opacity: .6; cursor: default; }
      .dshm-wsp-toggle { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: none; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 11px; line-height: 1; opacity: .7; cursor: pointer; }
      .dshm-wsp-toggle:hover:not(:disabled) { opacity: 1; }
      .dshm-wsp-toggle:disabled { opacity: .35; cursor: default; }
      .dshm-wsp-toggle:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 1px; }
      .dshm-wsp-list { position: absolute; z-index: 60; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px; max-height: 280px; overflow-y: auto; border-radius: 10px; border: 1px solid rgba(148,163,184,.4); background: var(--dsw-alias-bg-layer-3, Canvas); color: var(--dsw-alias-label-primary, CanvasText); box-shadow: 0 14px 34px rgba(0,0,0,.35); box-sizing: border-box; }
      .dshm-wsp-option { display: flex; flex-direction: column; gap: 1px; padding: 6px 9px; border-radius: 7px; cursor: pointer; font-size: 12.5px; line-height: 1.45; }
      .dshm-wsp-option.is-active, .dshm-wsp-option:hover { background: rgba(99,102,241,.22); }
      .dshm-wsp-option.is-selected .dshm-wsp-option-title { color: #67e8f9; font-weight: 650; }
      .dshm-wsp-option-title { overflow-wrap: anywhere; }
      .dshm-wsp-option-path { font-size: 11px; color: rgba(148,163,184,.9); overflow-wrap: anywhere; }
      .dshm-wsp-empty { padding: 10px 9px; font-size: 12px; color: rgba(148,163,184,.9); }
    `

    // Dashboard-only presentation. Everything is scoped under .dshm-dash so
    // the rest of the settings page keeps its plain, compact DSH look.
    const DASHBOARD_CSS = `
      @keyframes dshmAurora { 0%, 100% { transform: translate3d(-8%, -6%, 0) scale(1); } 50% { transform: translate3d(7%, 5%, 0) scale(1.16); } }
      @keyframes dshmFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      @keyframes dshmPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .42; transform: scale(.76); } }
      @keyframes dshmDraw { from { stroke-dashoffset: 1400; } to { stroke-dashoffset: 0; } }
      @keyframes dshmShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
      @keyframes dshmRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes dshmSpin { to { transform: rotate(360deg); } }
      .dshm-dash { position: relative; margin-top: 16px; color: inherit; font-variant-numeric: tabular-nums; }
      .dshm-dash *, .dshm-dash *::before, .dshm-dash *::after { box-sizing: border-box; }
      .dshm-dash-hero { position: relative; overflow: visible; isolation: isolate; z-index: 5; border: 1px solid rgba(129,140,248,.35); border-radius: 18px; padding: 22px 22px 18px; background: linear-gradient(135deg, rgba(76,61,180,.34), rgba(27,40,74,.72) 42%, rgba(12,74,92,.58) 100%); box-shadow: 0 18px 50px rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.10); animation: dshmRise .45s ease-out both; }
      .dshm-dash-hero-glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; }
      .dshm-dash-hero-glow::before, .dshm-dash-hero-glow::after { content: ''; position: absolute; width: 320px; height: 320px; border-radius: 999px; filter: blur(16px); pointer-events: none; opacity: .55; }
      .dshm-dash-hero-glow::before { top: -190px; left: -70px; background: radial-gradient(circle, #8b5cf6 0%, rgba(139,92,246,0) 68%); animation: dshmAurora 9s ease-in-out infinite; }
      .dshm-dash-hero-glow::after { right: -90px; bottom: -230px; background: radial-gradient(circle, #06b6d4 0%, rgba(6,182,212,0) 68%); animation: dshmAurora 11s ease-in-out -3s infinite reverse; }
      .dshm-dash-hero-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
      .dshm-dash-kicker { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: rgba(224,231,255,.72); }
      .dshm-dash-live { width: 8px; height: 8px; border-radius: 999px; background: #34d399; box-shadow: 0 0 0 4px rgba(52,211,153,.16), 0 0 16px rgba(52,211,153,.9); animation: dshmPulse 2.2s ease-in-out infinite; }
      .dshm-dash-title { margin: 8px 0 4px; font-size: 24px; line-height: 1.2; font-weight: 750; letter-spacing: -.01em; background: linear-gradient(110deg, #f5f3ff 5%, #c4b5fd 38%, #67e8f9 72%, #6ee7b7 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
      .dshm-dash-sub { margin: 0; max-width: 680px; font-size: 13px; line-height: 1.6; color: rgba(226,232,240,.72); }
      .dshm-dash-refresh { display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 999px; border: 1px solid rgba(165,180,252,.45); background: rgba(129,140,248,.16); color: #eef2ff; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
      .dshm-dash-refresh:hover:not(:disabled) { transform: translateY(-1px); border-color: rgba(103,232,249,.7); box-shadow: 0 8px 24px rgba(56,189,248,.18); }
      .dshm-dash-refresh:disabled { opacity: .62; cursor: progress; }
      .dshm-dash-refresh:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 2px; }
      .dshm-dash-refresh-icon { display: inline-block; font-size: 14px; line-height: 1; }
      .dshm-dash-refresh.is-loading .dshm-dash-refresh-icon { animation: dshmSpin .8s linear infinite; }
      .dshm-dash-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 18px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(148,163,184,.26); background: rgba(15,23,42,.28); }
      .dshm-dash-workspace-label { font-size: 12px; font-weight: 650; color: rgba(226,232,240,.82); white-space: nowrap; }
      .dshm-dash-workspace-picker { flex: 1 1 260px; width: auto; max-width: 100%; }
      .dshm-dash-workspace-picker .dshm-wsp-input { padding: 8px 32px 8px 11px; border-radius: 10px; border: 1px solid rgba(148,163,184,.42); background: #101a2e; color: #e2e8f0; font-size: 13px; }
      .dshm-dash-workspace-picker .dshm-wsp-input:focus { border-color: rgba(103,232,249,.8); box-shadow: 0 0 0 3px rgba(34,211,238,.13); }
      .dshm-dash-workspace-picker .dshm-wsp-toggle { color: #cbd5e1; }
      .dshm-dash-workspace-picker .dshm-wsp-list { background: #101a2e; border-color: rgba(148,163,184,.5); color: #e2e8f0; box-shadow: 0 18px 40px rgba(0,0,0,.45); }
      .dshm-dash-workspace-picker .dshm-wsp-option:hover, .dshm-dash-workspace-picker .dshm-wsp-option.is-active { background: rgba(34,211,238,.14); }
      .dshm-dash-workspace-picker .dshm-wsp-option.is-selected .dshm-wsp-option-title { color: #67e8f9; }
      .dshm-dash-workspace-picker .dshm-wsp-option-path { color: rgba(148,163,184,.85); }
      .dshm-dash-workspace-picker .dshm-wsp-empty { color: rgba(203,213,225,.75); }
      .dshm-dash-meta { margin-left: auto; font-size: 11.5px; line-height: 1.55; color: rgba(203,213,225,.70); text-align: right; }
      .dshm-dash-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
      .dshm-dash-stat { position: relative; overflow: hidden; border-radius: 13px; padding: 13px 14px; border: 1px solid rgba(148,163,184,.22); background: linear-gradient(145deg, rgba(99,102,241,.16), rgba(15,23,42,.30)); animation: dshmRise .5s ease-out both; transition: transform .2s ease, border-color .2s ease; }
      .dshm-dash-stat:nth-child(2) { animation-delay: .05s; }
      .dshm-dash-stat:nth-child(3) { animation-delay: .1s; }
      .dshm-dash-stat:nth-child(4) { animation-delay: .15s; }
      .dshm-dash-stat:hover { transform: translateY(-2px); border-color: rgba(165,180,252,.5); }
      .dshm-dash-stat::after { content: ''; position: absolute; right: -22px; top: -26px; width: 86px; height: 86px; border-radius: 999px; background: radial-gradient(circle, var(--dshm-accent, #7c8cff), transparent 68%); opacity: .32; pointer-events: none; }
      .dshm-dash-stat--violet { --dshm-accent: #8b5cf6; }
      .dshm-dash-stat--cyan { --dshm-accent: #22d3ee; }
      .dshm-dash-stat--emerald { --dshm-accent: #34d399; }
      .dshm-dash-stat--amber { --dshm-accent: #fbbf24; }
      .dshm-dash-stat-value { position: relative; z-index: 1; font-size: 24px; line-height: 1.15; font-weight: 760; color: #f8fafc; }
      .dshm-dash-stat-label { position: relative; z-index: 1; margin-top: 4px; font-size: 11.5px; color: rgba(203,213,225,.72); }
      .dshm-dash-grid { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(280px, .8fr); gap: 14px; margin-top: 14px; align-items: start; }
      @media (max-width: 860px) { .dshm-dash-grid { grid-template-columns: 1fr; } .dshm-dash-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .dshm-dash-panel { border-radius: 16px; border: 1px solid rgba(148,163,184,.24); background: linear-gradient(160deg, rgba(30,41,59,.52), rgba(2,6,23,.42)); box-shadow: 0 12px 34px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.05); padding: 16px; animation: dshmRise .55s ease-out both; }
      .dshm-dash-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash-panel-title { margin: 0; font-size: 14px; font-weight: 680; color: #eef2ff; }
      .dshm-dash-project { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
      .dshm-dash-project-name { font-size: 15px; font-weight: 700; color: #f1f5f9; }
      .dshm-dash-project-path { width: 100%; font-size: 11.5px; color: rgba(148,163,184,.8); overflow-wrap: anywhere; }
      .dshm-dash-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 11px; line-height: 1.6; border: 1px solid rgba(148,163,184,.3); background: rgba(148,163,184,.1); color: rgba(226,232,240,.85); white-space: nowrap; }
      .dshm-dash-chip--pinned { border-color: rgba(251,191,36,.45); background: rgba(251,191,36,.12); color: #fde68a; }
      .dshm-dash-chip--small { font-size: 10px; padding: 0 6px; }
      .dshm-dash-chart-wrap { position: relative; margin-top: 6px; }
      .dshm-dash-chart { display: block; width: 100%; height: auto; overflow: visible; cursor: crosshair; margin-top: 4px; border-radius: 12px; background: radial-gradient(circle at 18% 8%, rgba(99,102,241,.12), transparent 46%), linear-gradient(180deg, rgba(15,23,42,.18), rgba(2,6,23,.6)); user-select: none; -webkit-user-select: none; outline: none; }
      .dshm-dash-chart:focus-visible { outline: 2px solid rgba(103,232,249,.72); outline-offset: 2px; }
      .dshm-dash-curve-line { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
      .dshm-dash-curve-line.anim { stroke-dasharray: 1400; stroke-dashoffset: 0; animation: dshmDraw 1.8s cubic-bezier(.2,.8,.2,1) both; }
      .dshm-dash-dot { transition: filter .18s ease; }
      .dshm-dash-dot.anim { animation: dshmFloat 4.5s ease-in-out infinite; }
      .dshm-dash-cluster { cursor: pointer; }
      .dshm-dash-cluster.is-hover .dshm-dash-dot { filter: brightness(1.2) drop-shadow(0 0 7px var(--dshm-accent, #7c8cff)); }
      .dshm-dash-cluster.is-selected .dshm-dash-dot { filter: brightness(1.25) drop-shadow(0 0 9px var(--dshm-accent, #7c8cff)); }
      .dshm-dash-cluster-badge rect { fill: rgba(10,15,32,.94); stroke: rgba(165,180,252,.6); }
      .dshm-dash-cluster-badge text { font-size: 10px; font-weight: 700; fill: #e0e7ff; text-anchor: middle; font-family: inherit; }
      .dshm-dash-cluster.is-hover .dshm-dash-cluster-badge rect, .dshm-dash-cluster.is-selected .dshm-dash-cluster-badge rect { stroke: rgba(103,232,249,.9); }
      .dshm-dash-hover-line { stroke: rgba(165,180,252,.55); stroke-width: 1; stroke-dasharray: 3 3; pointer-events: none; }
      .dshm-dash-hover-dot { pointer-events: none; filter: drop-shadow(0 0 6px rgba(103,232,249,.9)); }
      .dshm-dash-hover-ring { fill: none; stroke: rgba(103,232,249,.85); stroke-width: 2; pointer-events: none; }
      .dshm-dash-sel-ring { fill: none; stroke: rgba(165,180,252,.95); stroke-width: 2.4; pointer-events: none; filter: drop-shadow(0 0 6px rgba(129,140,248,.9)); }
      .dshm-dash-tip { position: absolute; z-index: 4; pointer-events: none; min-width: 128px; max-width: 300px; padding: 9px 11px; border-radius: 11px; border: 1px solid rgba(165,180,252,.5); background: rgba(10,15,32,.95); box-shadow: 0 12px 32px rgba(0,0,0,.42); color: #eef2ff; font-size: 11.5px; line-height: 1.55; }
      .dshm-dash-tip--rich { min-width: 200px; padding: 10px 12px; }
      .dshm-dash-tip-title { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #f8fafc; }
      .dshm-dash-tip-title-dot { width: 6px; height: 6px; border-radius: 999px; background: #67e8f9; box-shadow: 0 0 8px rgba(103,232,249,.9); flex: 0 0 auto; }
      .dshm-dash-tip-title--small { margin-top: 8px; font-size: 11px; font-weight: 600; color: rgba(203,213,225,.75); }
      .dshm-dash-tip-row { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 11.5px; }
      .dshm-dash-tip-row-dot { width: 6px; height: 6px; border-radius: 999px; flex: 0 0 auto; box-shadow: 0 0 6px currentColor; }
      .dshm-dash-tip-row-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e2e8f0; }
      .dshm-dash-tip-row-val { flex: 0 0 auto; font-weight: 700; color: #f8fafc; }
      .dshm-dash-tip-more { margin-top: 5px; font-size: 11px; color: rgba(148,163,184,.85); }
      .dshm-dash-tip-tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 6px 0 7px; }
      .dshm-dash-tip-foot { margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(148,163,184,.18); font-size: 10.5px; color: rgba(148,163,184,.8); }
      .dshm-dash-tip-line { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; }
      .dshm-dash-tip-line + .dshm-dash-tip-line { margin-top: 2px; }
      .dshm-dash-tip-label { color: rgba(148,163,184,.82); }
      .dshm-dash-tip-value { color: #e2e8f0; font-weight: 600; }
      .dshm-dash-tip-time { color: #a5b4fc; font-weight: 600; }
      .dshm-dash-tip-weight { color: #67e8f9; font-weight: 700; }
      .dshm-dash-arrow { position: absolute; width: 0; height: 0; border: 5px solid transparent; pointer-events: none; }
      .dshm-dash-arrow--up { border-bottom-color: rgba(165,180,252,.5); }
      .dshm-dash-arrow--down { border-top-color: rgba(165,180,252,.5); }
      .dshm-dash-note { margin: 8px 0 0; font-size: 11.5px; line-height: 1.55; color: rgba(148,163,184,.86); }
      .dshm-dash-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 10px; font-size: 11.5px; color: rgba(203,213,225,.8); }
      .dshm-dash-legend-item { display: inline-flex; align-items: center; gap: 6px; }
      .dshm-dash-legend-dot { width: 8px; height: 8px; border-radius: 999px; box-shadow: 0 0 8px currentColor; }
      .dshm-dash-selbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 10px; padding: 8px 10px; border-radius: 11px; border: 1px solid rgba(129,140,248,.55); background: rgba(129,140,248,.14); font-size: 12px; color: #e0e7ff; }
      .dshm-dash-selbar-text { display: inline-flex; align-items: center; gap: 7px; min-width: 0; overflow-wrap: anywhere; }
      .dshm-dash-selbar-dot { width: 7px; height: 7px; border-radius: 999px; background: #a5b4fc; box-shadow: 0 0 8px rgba(165,180,252,.9); flex: 0 0 auto; }
      .dshm-dash-selbar-cancel { padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(165,180,252,.55); background: rgba(15,23,42,.35); color: #e0e7ff; font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
      .dshm-dash-selbar-cancel:hover { border-color: rgba(103,232,249,.75); color: #fff; }
      .dshm-dash-selbar-cancel:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 2px; }
      .dshm-dash-list-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash-list-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; }
      .dshm-dash-list-count { font-size: 11.5px; color: rgba(203,213,225,.75); }
      .dshm-dash-list-count strong { color: #f1f5f9; font-weight: 700; }
      .dshm-dash-search-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .dshm-dash-search { position: relative; flex: 1 1 160px; min-width: 0; }
      .dshm-dash-search-icon { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); font-size: 12px; opacity: .55; pointer-events: none; }
      .dshm-dash-search-input { width: 100%; padding: 7px 10px 7px 27px; border-radius: 9px; border: 1px solid rgba(148,163,184,.38); background: rgba(15,23,42,.42); color: #e2e8f0; font: inherit; font-size: 12.5px; outline: none; box-sizing: border-box; transition: border-color .18s ease, box-shadow .18s ease; }
      .dshm-dash-search-input::placeholder { color: rgba(148,163,184,.65); }
      .dshm-dash-search-input:focus { border-color: rgba(103,232,249,.75); box-shadow: 0 0 0 3px rgba(34,211,238,.12); }
      .dshm-dash-sort { width: auto; flex: 0 1 auto; max-width: 100%; }
      .dshm-dash-sort .dshm-wsp-input { padding: 7px 32px 7px 10px; border-radius: 9px; border: 1px solid rgba(148,163,184,.38); background: #0f172a; color: #e2e8f0; font-size: 12.5px; }
      .dshm-dash-sort .dshm-wsp-input:focus { border-color: rgba(103,232,249,.75); box-shadow: 0 0 0 3px rgba(34,211,238,.12); }
      .dshm-dash-sort .dshm-wsp-toggle { color: #cbd5e1; }
      .dshm-dash-sort .dshm-wsp-list { background: #0f172a; border-color: rgba(148,163,184,.45); color: #e2e8f0; }
      .dshm-dash-sort .dshm-wsp-option:hover, .dshm-dash-sort .dshm-wsp-option.is-active { background: rgba(34,211,238,.14); }
      .dshm-dash-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .dshm-dash-chipbtn { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(148,163,184,.3); background: rgba(148,163,184,.07); color: rgba(203,213,225,.82); font: inherit; font-size: 11.5px; line-height: 1.5; cursor: pointer; transition: border-color .18s ease, background .18s ease, color .18s ease; }
      .dshm-dash-chipbtn:hover { border-color: rgba(165,180,252,.55); color: #f8fafc; }
      .dshm-dash-chipbtn:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 1px; }
      .dshm-dash-chipbtn.is-active { border-color: rgba(103,232,249,.6); background: rgba(34,211,238,.16); color: #f0fdff; }
      .dshm-dash-chipbtn--pinned { margin-left: 2px; }
      .dshm-dash-chipbtn--pinned.is-active { border-color: rgba(251,191,36,.65); background: rgba(251,191,36,.16); color: #fef3c7; }
      .dshm-dash-filter-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 8px; font-size: 11.5px; color: rgba(203,213,225,.72); }
      .dshm-dash-linkbtn { padding: 0; border: none; background: transparent; color: #67e8f9; font: inherit; font-size: 11.5px; cursor: pointer; }
      .dshm-dash-linkbtn:hover { text-decoration: underline; }
      .dshm-dash-linkbtn:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 2px; border-radius: 4px; }
      .dshm-dash-memory-list { max-height: min(62vh, 560px); overflow-y: auto; padding-right: 4px; scrollbar-width: thin; scrollbar-color: rgba(148,163,184,.35) transparent; }
      .dshm-dash-memory { position: relative; overflow: hidden; margin-top: 8px; padding: 11px 12px 10px 15px; border-radius: 12px; border: 1px solid rgba(148,163,184,.2); background: linear-gradient(120deg, rgba(30,41,59,.46), rgba(15,23,42,.34)); transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease, background .2s ease; animation: dshmRise .45s ease-out both; cursor: pointer; outline: none; }
      .dshm-dash-memory::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--dshm-accent, #7c8cff); box-shadow: 0 0 16px var(--dshm-accent, #7c8cff); }
      .dshm-dash-memory:hover, .dshm-dash-memory.is-hover { transform: translateX(2px); border-color: rgba(165,180,252,.48); box-shadow: 0 8px 22px rgba(15,23,42,.24); }
      .dshm-dash-memory:focus-visible { outline: 2px solid rgba(103,232,249,.75); outline-offset: 1px; }
      .dshm-dash-memory.is-selected { border-color: rgba(103,232,249,.75); background: linear-gradient(120deg, rgba(56,189,248,.16), rgba(30,41,59,.44)); box-shadow: 0 0 0 1px rgba(103,232,249,.25), 0 10px 26px rgba(8,47,73,.34); }
      .dshm-dash-memory-title-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .dshm-dash-memory-title { flex: 1 1 auto; min-width: 0; font-size: 13.5px; font-weight: 660; color: #f1f5f9; overflow-wrap: anywhere; }
      .dshm-dash-memory-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; font-size: 11.5px; color: rgba(148,163,184,.86); }
      .dshm-dash-meter { position: relative; height: 8px; margin-top: 8px; border-radius: 999px; background: rgba(71,85,105,.45); overflow: hidden; }
      .dshm-dash-meter-fill { position: relative; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--dshm-accent, #7c8cff), #67e8f9); box-shadow: 0 0 12px var(--dshm-accent, #7c8cff); transition: width .6s ease; overflow: hidden; }
      .dshm-dash-meter-fill::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, rgba(255,255,255,.32) 50%, transparent 80%); background-size: 200% 100%; animation: dshmShimmer 2.6s linear infinite; }
      .dshm-dash-weight { font-weight: 700; color: #f8fafc; }
      .dshm-dash-empty-list { margin-top: 8px; padding: 22px 14px; text-align: center; border-radius: 12px; border: 1px dashed rgba(148,163,184,.3); color: rgba(203,213,225,.72); font-size: 12px; }
      .dshm-dash-empty { margin-top: 14px; padding: 28px 18px; text-align: center; border-radius: 16px; border: 1px dashed rgba(148,163,184,.35); background: rgba(30,41,59,.24); color: rgba(203,213,225,.78); font-size: 13px; }
      .dshm-dash-empty-icon { display: block; margin-bottom: 8px; font-size: 26px; opacity: .8; }
      .dshm-dash-loading { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 14px; padding: 26px 18px; border-radius: 16px; border: 1px dashed rgba(148,163,184,.35); background: rgba(30,41,59,.24); color: rgba(203,213,225,.78); font-size: 13px; }
      .dshm-dash-loading-spinner { display: inline-block; width: 14px; height: 14px; border-radius: 999px; border: 2px solid rgba(148,163,184,.35); border-top-color: #67e8f9; animation: dshmSpin .8s linear infinite; }
      .dshm-dash-error { margin-top: 14px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(248,113,113,.4); background: rgba(127,29,29,.25); color: #fecaca; font-size: 12.5px; line-height: 1.55; }
      @media (max-width: 560px) {
        .dshm-dash-hero { padding: 18px 14px 14px; border-radius: 15px; }
        .dshm-dash-panel { padding: 13px; border-radius: 14px; }
        .dshm-dash-toolbar { padding: 9px 10px; gap: 8px; }
        .dshm-dash-meta { margin-left: 0; text-align: left; width: 100%; }
        .dshm-dash-memory-list { max-height: none; overflow-y: visible; padding-right: 0; }
      }
      @media (prefers-reduced-motion: reduce) { .dshm-dash, .dshm-dash * { animation: none !important; transition: none !important; } }
    `

    const NS = 'dsh-memory'
    const ENTRY_ID = 'dsh-memory'

    const dictionaries = {
      en: {
        nav: 'Memory',
        title: 'Workspace memory',
        subtitle: 'A local, persistent memory shared by sessions in the same DSH workspace. It never reads other agents\' memory files.',
        localNote: 'Memory is stored on this computer under DSH_HOME/storages/dsh-memory. It is only sent to a model or API when you explicitly enable semantic search.',
        boundaryNote: 'Only sessions created after this plugin was first installed can use memory. Sessions created earlier are intentionally ignored.',
        modelHeading: 'Memory model',
        modelNote: 'Automatic summaries use the current session’s model through DSH’s own LLM service. No API key needs to be configured here; manual saves do not call a model. Semantic search is off by default and configured below.',
        autoLabel: 'Automatically summarize new conversation',
        autoHint: 'Runs after each turn using the current session model. Changes apply to the next turn.',
        retentionHeading: 'Memory cycle and review',
        retentionHint: 'Memories start decaying from the moment they are written. The selected cycle is the full forgetting horizon: weight starts at 1 and reaches 0 at the end of the cycle, when the memory is archived automatically. Reviewing a memory moves its point back along the curve by the chosen fraction of the cycle. Pinned memories are never forgotten. Archived memories are hidden from assistant tools and the automatic memory index; they stay here for you to inspect, edit, restore, export or delete.',
        retentionCycleLabel: 'Memory cycle',
        retentionCycle7: '7 days',
        retentionCycle14: '14 days (default)',
        retentionCycle28: '28 days',
        retentionReviewLabel: 'Review rollback per hit',
        retentionReviewEighth: '1/8 of the cycle',
        retentionReviewQuarter: '1/4 of the cycle (default)',
        retentionReviewThird: '1/3 of the cycle',
        retentionReviewHint: 'A successful review moves the memory back along its curve by this fraction of the selected cycle. Reviews are memory_search hits returned to the assistant, memory_read calls, and memory_save updates; automatic prompt injection and settings-page browsing do not count.',
        embeddingHeading: 'Semantic search',
        embeddingNote: 'Off by default: when disabled, search only uses local keyword matching. When enabled, choose either the model currently selected in each session (through DSH, synced live) or a custom OpenAI-compatible embeddings API. With semantic search on, the query and candidate memory excerpts are sent to the selected model or API; with it off, nothing is sent.',
        semanticEnabledLabel: 'Enable semantic search',
        semanticEnabledHint: 'Default off. Save settings to apply changes; keyword search always remains available.',
        semanticModeLabel: 'Semantic search source',
        semanticModeSession: 'Current session model (synced live)',
        semanticModeCustom: 'Custom API model and endpoint',
        semanticSessionHint: 'Every memory search uses the model currently selected in that session through DSH. If you switch models mid-session, the next search immediately uses the new model without saving settings again. The query and candidate memory excerpts are sent to that model.',
        semanticCustomHint: 'Calls an OpenAI-compatible embeddings endpoint. Only the query and memory excerpts are sent there; the API key is stored in the DSH profile and never shown again.',
        wsSessionModelEnabled: 'Semantic search is on for conversations: memory_search uses the current session model (synced live). Search on this settings page still uses keywords.',
        wsEmbeddingIncomplete: 'Semantic search is on, but the custom API is not ready: {reason}',
        embBaseUrlLabel: 'Base URL',
        embBaseUrlHint: 'For example https://api.openai.com/v1. Requests are sent to {baseUrl}/embeddings.',
        embModelLabel: 'Embedding model',
        embModelHint: 'For example text-embedding-3-small.',
        embTimeoutLabel: 'Timeout (ms)',
        embTimeoutHint: '1000–120000 ms per request.',
        embKeyLabel: 'API key',
        embKeyPlaceholderNew: 'Enter an API key (optional)',
        embKeyPlaceholderConfigured: 'A key is saved; leave blank to keep it',
        embKeyHint: 'A saved key is never shown again. It is stored in the DSH profile configuration.',
        embClearKey: 'Clear saved API key',
        save: 'Save settings',
        saved: 'Settings saved.',
        saveFailed: 'The settings were not saved.',
        loadingSettings: 'Loading settings…',
        unavailable: 'These settings are unavailable in the current profile.',
        readOnly: 'These settings are read-only in this window.',
        errTimeout: 'The semantic-search timeout must be between 1000 and 120000 ms.',
        errBaseUrl: 'The custom embedding API address must start with http:// or https://.',
        errModel: 'Enter an embedding model for the custom API.',

        memoryHeading: 'Browse workspace memories',
        memoryNote: 'Pick a workspace to browse, search, edit, archive, export and import its memories. Only workspaces known to this DSH profile and workspaces that already have memory stored locally are listed.',
        refresh: 'Refresh',
        loadingWorkspaces: 'Loading workspaces…',
        workspacesLabel: 'Workspace',
        noWorkspaces: 'No DSH workspace is available yet. Create or open a workspace first.',
        selectWorkspace: 'Select a workspace',
        wsCounts: '{active} active · {archived} archived · {pinned} pinned',
        detachedBadge: 'Not open in this profile',
        wsEmbeddingReady: 'Semantic search ready (custom API): {model}',
        wsEmbeddingDisabled: 'Semantic search is off; keyword search is used.',
        stateLabel: 'State',
        stateAll: 'All',
        stateActive: 'Active',
        stateArchived: 'Archived',
        typeLabel: 'Type',
        typeAll: 'All types',
        typeProject: 'Project',
        typeReference: 'Reference',
        typeFeedback: 'Feedback',
        searchPlaceholder: 'Search this workspace…',
        searchButton: 'Search',
        clearSearch: 'Clear',
        semanticToggle: 'Use semantic search (custom API)',
        listHeading: 'Memories ({total})',
        listLoading: 'Loading memories…',
        listEmpty: 'No memories in this workspace yet.',
        listNoResult: 'No memories match the current search and filters.',
        selectAll: 'Select all in list',
        selectedCount: '{count} selected',
        batchHint: '{count} selected — check memories in the list to act on them together.',
        batchGroupLabel: 'Batch memory actions',
        batchArchive: 'Archive selected ({count})',
        batchRestore: 'Restore selected ({count})',
        batchPin: 'Pin selected ({count})',
        batchUnpin: 'Unpin selected ({count})',
        batchExport: 'Save selected to file ({count})',
        batchDelete: 'Delete selected ({count})',
        confirmDeleteBatch: 'Delete the {count} selected memories permanently? They will disappear from assistant search and cannot be recalled again. This cannot be undone.',
        batchDeleted: 'Deleted memories: {count}. They are no longer available to assistant search.',
        batchArchived: 'Archived memories: {count}. They are hidden from assistant search; restore them here anytime.',
        batchRestored: 'Restored memories: {count}.',
        batchPinned: 'Pinned memories: {count}.',
        batchUnpinned: 'Unpinned memories: {count}.',
        batchFailed: 'Completed {ok}; {failed} failed: {reason}',
        pinnedBadge: 'Pinned',
        archivedBadge: 'Archived',
        newMemory: 'New memory',
        closeEditor: 'Close',
        detailHeadingNew: 'New memory',
        detailHeading: 'Memory details',
        titleField: 'Title',
        descriptionField: 'Description',
        descriptionHint: 'Optional; derived from the content when left blank.',
        typeField: 'Type',
        tagsField: 'Tags',
        tagsHint: 'Separate tags with commas.',
        contentField: 'Content',
        contentHint: 'Markdown is supported.',
        pinnedField: 'Pin this memory',
        pinnedHint: 'Pinned memories are never archived automatically.',
        editArchivedNote: 'This memory is archived and hidden from assistant search. Saving edits restores it to the active tier.',
        saveMemory: 'Save memory',
        saving: 'Saving…',
        working: 'Working…',
        deleteMemory: 'Delete',
        archiveMemory: 'Archive',
        restoreMemory: 'Restore',
        confirmDelete: 'Delete this memory permanently? It will disappear from assistant search and cannot be recalled again. This cannot be undone.',
        memorySaved: 'Memory saved.',
        memoryCreated: 'Memory created.',
        memoryDeleted: 'Memory deleted. It is no longer available to assistant search.',
        memoryArchived: 'Memory archived. It is now hidden from assistant search; restore it here anytime.',
        memoryRestored: 'Memory restored.',
        editorEmpty: 'Select a memory from the list, or create a new one.',
        detailLoading: 'Loading memory…',

        transferHeading: 'Copy memories to another machine',
        transferNote: 'Exports are plain JSON files containing the full text of the selected memories. Keep them private. On another machine with this plugin, open the same settings page, choose a workspace and import the file.',
        exportTitle: 'Export selected memories',
        exportPathLabel: 'Save to (file or folder path)',
        exportPathHint: 'Leave blank to use the timestamped default under DSH_HOME/storages/dsh-memory/exports. Relative paths resolve against your home folder.',
        exportPathPlaceholder: 'Default: {path}',
        exportSelected: 'Export selected ({count})',
        exporting: 'Exporting…',
        exportedNotice: 'Exported {count} memory(ies) to: {path}',
        importTitle: 'Import an export file',
        importNote: 'Conflicts (same id or same title) are skipped or overwritten as you choose. Imported active memories start at full forgetting weight; imported archived memories stay archived.',
        importFileLabel: 'Export file (.json)',
        importFileNote: 'Choose a file exported by dsh-memory. Nothing is uploaded.',
        conflictLabel: 'On conflicts',
        conflictSkip: 'Keep existing memories (skip)',
        conflictOverwrite: 'Overwrite existing memories',
        importButton: 'Import into this workspace',
        importing: 'Importing…',
        importNotice: 'Import finished: {imported} added, {updated} updated, {skipped} skipped, {archived} archived.',
        noFileSelected: 'Choose an export file first.',
        importFileReadFailed: 'The selected file could not be read.',
        errFileTooBig: 'The selected file is larger than 32 MB.',
        dashboardOpen: 'Memory dashboard',
        dashboardBack: 'Back to settings',
        dashboardTitle: 'Memory dashboard',
        dashboardSubtitle: 'Choose a workspace first, then inspect its active memories and forgetting curve. Each dot is one active memory; pinned memories stay at 100% weight. The dashboard is read-only and never counts as a review.',
        dashboardWorkspaceLabel: 'Workspace',
        dashboardWorkspaceSelect: 'Select a workspace…',
        dashboardEmptyPrompt: 'Select a workspace above to view its forgetting curve and active memories.',
        dashboardSummaryArchived: 'Archived',
        dashboardNoWorkspaces: 'No DSH workspace is available yet.',
        dashboardLive: 'Live curve',
        dashboardHoverTime: 'Time {time}',
        dashboardHoverWeight: 'Weight {percent}%',
        dashboardLoading: 'Loading dashboard…',
        dashboardRefresh: 'Refresh',
        dashboardUpdated: 'Updated {time}',
        dashboardSummaryProjects: 'Projects with memory',
        dashboardSummaryActive: 'Active memories',
        dashboardSummaryPinned: 'Pinned',
        dashboardSummaryAverage: 'Average decaying weight',
        dashboardCounts: 'Active {active} · Archived {archived} · Pinned {pinned} · Average decaying weight {avg}',
        dashboardNoProjects: 'No workspaces with memory data yet.',
        dashboardNoMemories: 'No active memories in this project.',
        dashboardCurveHeading: 'Forgetting curve',
        dashboardCurveNote: 'Weight descends from 100% at write time to 0 at the end of the cycle; each colored dot marks one memory.',
        dashboardCurveStart: 'write',
        dashboardCurveEnd: 'cycle end',
        dashboardListHeading: 'Active memories ({count})',
        dashboardPinned: 'Pinned · never forgotten',
        dashboardRemaining: '{remaining} left',
        dashboardWeight: 'Weight {percent}%',
        dashboardArchivedNote: '{count} archived memories are not plotted on the curve.',
        dashboardCycleLegend: 'Cycle {days} days · review rollback {fraction}',
        dashboardVerificationLegend: 'Temporary verification cycle {seconds} seconds · review rollback {fraction}',
        workspacePickerToggle: 'Toggle workspace list',
        pickerNoMatch: 'No matching workspaces.',
        dashboardTypeOther: 'Other',
        dashboardJustNow: 'just now',
        dashboardRelativeMinute: '{count} min ago',
        dashboardRelativeHour: '{count} h ago',
        dashboardRelativeDay: '{count} d ago',
        dashboardAutoRefresh: 'Auto refresh in {seconds}s',
        dashboardSearchPlaceholder: 'Search memory titles…',
        dashboardSortAria: 'Sort active memories',
        dashboardSortUrgency: 'Sort: soonest to expire',
        dashboardSortWeight: 'Sort: highest weight',
        dashboardSortUpdated: 'Sort: recently updated',
        dashboardSortTitle: 'Sort: title A–Z',
        dashboardFilterAll: 'All',
        dashboardFilterPinned: 'Pinned only',
        dashboardFilterInfo: 'Showing {visible} of {total}',
        dashboardFilterClear: 'Clear filters',
        dashboardNoMatch: 'No memories match the current filters.',
        dashboardSelectedOne: 'Selected “{title}”',
        dashboardSelectedMany: 'Selected {count} memories at the same position',
        dashboardSelectionHint: 'Click again, press Esc or click a blank area to clear.',
        dashboardSelectionCancel: 'Clear selection',
        dashboardClusterTitle: 'Same position · {count} memories',
        dashboardClusterFoot: 'Click to select these {count} memories together · the list highlights them',
        dashboardClusterMore: '+{count} more · click to select all and browse them in the list',
        dashboardTipWeight: 'Weight',
        dashboardTipRemaining: 'Remaining',
        dashboardTipUpdated: 'Updated',
        dashboardTipPosition: 'Time coordinate {time} · Position {percent}%',
        dashboardNeverForget: 'Pinned · never forgotten',
        dashboardPinnedShort: 'Pinned',
        dashboardCurveAria: 'Memory forgetting curve. Use Tab to focus the chart, arrow keys to move the crosshair, and Enter to select memories.',
        retentionVerificationActive: 'Temporary verification is active: the effective forgetting cycle is {seconds} seconds (configured in the plugin profile; 0 disables it).',
        dashboardLoadFailed: 'Could not load the dashboard.',
        unitDay: 'd',
        unitHour: 'h',
        unitMinute: 'm',
        unitSecond: 's',
      },
      zh: {
        nav: '记忆',
        title: '工作区记忆',
        subtitle: '同一 DSH 工作区内的会话共享的本地持久记忆。不会读取其他 agent 的记忆文件。',
        localNote: '记忆保存在这台电脑的 DSH_HOME/storages/dsh-memory 下。只有你明确开启语义检索后，相关记忆文本和搜索词才会发送给所选模型或接口。',
        boundaryNote: '只有首次安装本插件之后创建的会话才能使用记忆；更早创建的会话会被明确忽略。',
        modelHeading: '记忆模型',
        modelNote: '自动摘要通过 DSH 的模型服务使用当前会话的模型，这里不需要填写 API Key；手动保存不调用模型。语义检索默认关闭，可在下方按需开启。',
        autoLabel: '自动总结新对话',
        autoHint: '每轮对话结束后用当前会话的模型自动总结，修改在下一轮生效。',
        retentionHeading: '记忆周期与复习',
        retentionHint: '记忆从写入那一刻开始衰减。所选周期就是完整遗忘期限：权重从 1 开始，到周期结束时降为 0，记忆会自动移入归档区。复习会把该记忆在曲线上的位置往回移动所选周期的一个比例。固定记忆永不被自动遗忘。归档记忆不会提供给助手的记忆工具，也不会进入自动记忆索引；它们仍保留在设置页中，供你查看、编辑、恢复、导出或删除。',
        retentionCycleLabel: '记忆周期',
        retentionCycle7: '7 天',
        retentionCycle14: '14 天（默认）',
        retentionCycle28: '28 天',
        retentionReviewLabel: '每次复习的回拨幅度',
        retentionReviewEighth: '1/8 个周期',
        retentionReviewQuarter: '1/4 个周期（默认）',
        retentionReviewThird: '1/3 个周期',
        retentionReviewHint: '成功复习会把记忆沿曲线往回移动所选周期的一个比例。计入复习的操作是：memory_search 最终返回给助手的命中、成功 memory_read，以及 memory_save 更新；系统提示自动注入和设置页浏览搜索不计入复习。',
        embeddingHeading: '语义检索',
        embeddingNote: '默认关闭；关闭时只使用本地关键词检索。开启后可选择“当前会话模型”（通过 DSH 调用并实时同步模型切换）或“自定义 API 模型与接口”（OpenAI 兼容的 Embeddings 服务）。开启后，搜索词和候选记忆片段会发送给所选模型或接口；关闭后不会发送。',
        semanticEnabledLabel: '启用语义检索',
        semanticEnabledHint: '默认关闭。修改后需保存设置生效；关键词检索始终可用。',
        semanticModeLabel: '语义检索来源',
        semanticModeSession: '当前会话模型（实时同步）',
        semanticModeCustom: '自定义 API 模型与接口',
        semanticSessionHint: '每次记忆检索都会通过 DSH 读取该会话当前选中的模型；会话中途更换模型后，下一次搜索立即使用新模型，无需重新保存设置。搜索词和候选记忆片段会发送给该模型。',
        semanticCustomHint: '调用 OpenAI 兼容的 Embeddings 接口，只会把搜索词和记忆片段发送到该接口；API Key 保存在 DSH 配置中且不会回显。',
        wsSessionModelEnabled: '语义检索已对对话开启：memory_search 使用当前会话模型（实时同步）。本设置页的浏览搜索仍使用关键词。',
        wsEmbeddingIncomplete: '语义检索已开启，但自定义 API 尚未配置完整：{reason}',
        embBaseUrlLabel: '接口地址（Base URL）',
        embBaseUrlHint: '例如 https://api.openai.com/v1，请求会发往 {baseUrl}/embeddings。',
        embModelLabel: 'Embedding 模型',
        embModelHint: '例如 text-embedding-3-small。',
        embTimeoutLabel: '超时时间（毫秒）',
        embTimeoutHint: '每次请求 1000–120000 毫秒。',
        embKeyLabel: 'API Key',
        embKeyPlaceholderNew: '输入 API Key（可选）',
        embKeyPlaceholderConfigured: '已保存 Key，留空表示保持不变',
        embKeyHint: '已保存的 Key 不会回显，仅保存在 DSH 的配置文件中。',
        embClearKey: '清除已保存的 API Key',
        save: '保存设置',
        saved: '设置已保存。',
        saveFailed: '设置未能保存。',
        loadingSettings: '正在读取设置…',
        unavailable: '当前配置中无法使用这些设置。',
        readOnly: '当前窗口中的设置为只读。',
        errTimeout: '语义检索超时时间必须在 1000 到 120000 毫秒之间。',
        errBaseUrl: '自定义 Embedding 接口地址必须以 http:// 或 https:// 开头。',
        errModel: '请填写自定义 API 使用的 Embedding 模型。',

        memoryHeading: '浏览工作区记忆',
        memoryNote: '选择一个工作区来浏览、搜索、编辑、归档、导出和导入它的记忆。这里只显示当前 DSH 配置已知的工作区，以及本机已有记忆数据的工作区。',
        refresh: '刷新',
        loadingWorkspaces: '正在读取工作区…',
        workspacesLabel: '工作区',
        noWorkspaces: '还没有可用的 DSH 工作区，请先创建或打开一个工作区。',
        selectWorkspace: '请选择工作区',
        wsCounts: '活跃 {active} · 已归档 {archived} · 固定 {pinned}',
        detachedBadge: '当前配置未打开',
        wsEmbeddingReady: '语义检索已就绪（自定义 API）：{model}',
        wsEmbeddingDisabled: '语义检索未启用，当前使用关键词检索。',
        stateLabel: '状态',
        stateAll: '全部',
        stateActive: '活跃',
        stateArchived: '已归档',
        typeLabel: '类型',
        typeAll: '全部类型',
        typeProject: '项目',
        typeReference: '参考',
        typeFeedback: '反馈',
        searchPlaceholder: '搜索此工作区的记忆…',
        searchButton: '搜索',
        clearSearch: '清除',
        semanticToggle: '使用语义检索（自定义 API）',
        listHeading: '记忆列表（{total}）',
        listLoading: '正在读取记忆…',
        listEmpty: '这个工作区还没有记忆。',
        listNoResult: '没有符合当前搜索和筛选条件的记忆。',
        selectAll: '全选当前列表',
        selectedCount: '已选 {count} 条',
        batchHint: '已选 {count} 条——勾选列表中的记忆即可批量操作。',
        batchGroupLabel: '批量记忆操作',
        batchArchive: '归档所选（{count}）',
        batchRestore: '恢复所选（{count}）',
        batchPin: '固定所选（{count}）',
        batchUnpin: '取消固定所选（{count}）',
        batchExport: '保存所选到文件（{count}）',
        batchDelete: '删除所选（{count}）',
        confirmDeleteBatch: '确定永久删除所选的 {count} 条记忆吗？删除后助手将无法再检索或回忆它们，此操作无法撤销。',
        batchDeleted: '已删除 {count} 条记忆，助手将无法再检索或回忆它们。',
        batchArchived: '已归档 {count} 条记忆。助手已无法检索到它们；可在此处随时恢复或删除。',
        batchRestored: '已恢复 {count} 条记忆。',
        batchPinned: '已固定 {count} 条记忆。',
        batchUnpinned: '已取消固定 {count} 条记忆。',
        batchFailed: '已完成 {ok} 条，{failed} 条失败：{reason}',
        pinnedBadge: '已固定',
        archivedBadge: '已归档',
        newMemory: '新建记忆',
        closeEditor: '关闭',
        detailHeadingNew: '新建记忆',
        detailHeading: '记忆详情',
        titleField: '标题',
        descriptionField: '描述',
        descriptionHint: '可选；留空时根据正文自动生成。',
        typeField: '类型',
        tagsField: '标签',
        tagsHint: '多个标签用逗号分隔。',
        contentField: '正文',
        contentHint: '支持 Markdown。',
        pinnedField: '固定这条记忆',
        pinnedHint: '固定的记忆不会被自动归档。',
        editArchivedNote: '这条记忆已归档，不会提供给助手的记忆检索。保存修改会把它恢复到活跃区。',
        saveMemory: '保存记忆',
        saving: '正在保存…',
        working: '处理中…',
        deleteMemory: '删除',
        archiveMemory: '归档',
        restoreMemory: '恢复',
        confirmDelete: '确定永久删除这条记忆吗？删除后助手将无法再检索或回忆它，此操作无法撤销。',
        memorySaved: '记忆已保存。',
        memoryCreated: '记忆已创建。',
        memoryDeleted: '记忆已删除，助手将无法再检索或回忆它。',
        memoryArchived: '记忆已归档。助手已无法检索到它；可在此处随时恢复或删除。',
        memoryRestored: '记忆已恢复。',
        editorEmpty: '从左侧列表选择一条记忆，或新建一条。',
        detailLoading: '正在读取记忆…',

        transferHeading: '把记忆复制到另一台机器',
        transferNote: '导出文件是纯 JSON，包含所选记忆的完整正文，请妥善保管。在另一台装有本插件的机器上打开同一设置页面，选择工作区后导入该文件即可。',
        exportTitle: '导出所选记忆',
        exportPathLabel: '导出到（文件或文件夹路径）',
        exportPathHint: '留空则使用 DSH_HOME/storages/dsh-memory/exports 下带时间戳的默认路径；相对路径相对于用户主目录解析。',
        exportPathPlaceholder: '默认：{path}',
        exportSelected: '导出所选（{count}）',
        exporting: '正在导出…',
        exportedNotice: '已导出 {count} 条记忆到：{path}',
        importTitle: '导入导出文件',
        importNote: '遇到冲突（相同 ID 或相同标题）时按你的选择跳过或覆盖。导入的活跃记忆从满权重开始计时；导入的归档记忆保持归档。',
        importFileLabel: '导出文件（.json）',
        importFileNote: '选择由 dsh-memory 导出的文件，文件内容不会上传到网络。',
        conflictLabel: '冲突处理',
        conflictSkip: '保留现有记忆（跳过）',
        conflictOverwrite: '覆盖现有记忆',
        importButton: '导入到当前工作区',
        importing: '正在导入…',
        importNotice: '导入完成：新增 {imported} 条，更新 {updated} 条，跳过 {skipped} 条，归档 {archived} 条。',
        noFileSelected: '请先选择导出文件。',
        importFileReadFailed: '读取所选文件失败。',
        errFileTooBig: '所选文件超过 32 MB。',
        dashboardOpen: '记忆仪表盘',
        dashboardBack: '返回设置',
        dashboardTitle: '记忆仪表盘',
        dashboardSubtitle: '先选择一个工作区，再查看该工作区的活跃记忆与遗忘曲线。每个点代表一条活跃记忆；固定记忆始终保持 100% 权重。仪表盘只读，不会算作复习。',
        dashboardWorkspaceLabel: '工作区',
        dashboardWorkspaceSelect: '请选择工作区…',
        dashboardEmptyPrompt: '先在上方选择一个工作区，再查看它的遗忘曲线和活跃记忆。',
        dashboardSummaryArchived: '已归档',
        dashboardNoWorkspaces: '暂无可选的 DSH 工作区。',
        dashboardLive: '实时曲线',
        dashboardHoverTime: '时间坐标：{time}',
        dashboardHoverWeight: '权重坐标：{percent}%',
        dashboardLoading: '正在加载仪表盘…',
        dashboardRefresh: '刷新仪表盘',
        dashboardUpdated: '更新于 {time}',
        dashboardSummaryProjects: '有记忆的项目',
        dashboardSummaryActive: '活跃记忆',
        dashboardSummaryPinned: '固定记忆',
        dashboardSummaryAverage: '衰减记忆平均权重',
        dashboardCounts: '活跃 {active} · 已归档 {archived} · 固定 {pinned} · 衰减记忆平均权重 {avg}',
        dashboardNoProjects: '还没有包含记忆数据的工作区。',
        dashboardNoMemories: '这个项目暂无活跃记忆。',
        dashboardCurveHeading: '遗忘曲线',
        dashboardCurveNote: '权重从写入时的 100% 随周期下降到周期结束的 0%；彩色圆点代表各条记忆。',
        dashboardCurveStart: '写入',
        dashboardCurveEnd: '周期结束',
        dashboardListHeading: '活跃记忆（{count}）',
        dashboardPinned: '已固定 · 永不遗忘',
        dashboardRemaining: '剩余 {remaining}',
        dashboardWeight: '权重 {percent}%',
        dashboardArchivedNote: '已归档 {count} 条记忆，不在曲线上显示。',
        dashboardCycleLegend: '周期 {days} 天 · 每次复习回拨 {fraction} 个周期',
        dashboardVerificationLegend: '临时验证周期 {seconds} 秒 · 每次复习回拨 {fraction} 个周期',
        workspacePickerToggle: '展开工作区列表',
        pickerNoMatch: '没有匹配的工作区。',
        dashboardTypeOther: '其他',
        dashboardJustNow: '刚刚',
        dashboardRelativeMinute: '{count} 分钟前',
        dashboardRelativeHour: '{count} 小时前',
        dashboardRelativeDay: '{count} 天前',
        dashboardAutoRefresh: '自动刷新 {seconds}s',
        dashboardSearchPlaceholder: '搜索记忆标题…',
        dashboardSortAria: '活跃记忆排序',
        dashboardSortUrgency: '排序：最快到期',
        dashboardSortWeight: '排序：权重从高到低',
        dashboardSortUpdated: '排序：最近更新',
        dashboardSortTitle: '排序：标题',
        dashboardFilterAll: '全部',
        dashboardFilterPinned: '仅固定',
        dashboardFilterInfo: '显示 {visible} / {total} 条',
        dashboardFilterClear: '清除筛选',
        dashboardNoMatch: '没有符合当前筛选条件的记忆。',
        dashboardSelectedOne: '已选中「{title}」',
        dashboardSelectedMany: '已选中同一位置的 {count} 条记忆',
        dashboardSelectionHint: '再次点击、按 Esc 或点击空白处可取消选中。',
        dashboardSelectionCancel: '取消选中',
        dashboardClusterTitle: '同一位置 · {count} 条记忆',
        dashboardClusterFoot: '点击可同时选中这 {count} 条记忆 · 右侧列表同步高亮',
        dashboardClusterMore: '另有 {count} 条 · 点击可选中整组并在右侧列表查看',
        dashboardTipWeight: '权重',
        dashboardTipRemaining: '剩余',
        dashboardTipUpdated: '上次更新',
        dashboardTipPosition: '时间坐标 {time} · 位置 {percent}%',
        dashboardNeverForget: '固定 · 永不遗忘',
        dashboardPinnedShort: '固定',
        dashboardCurveAria: '记忆遗忘曲线。按 Tab 聚焦图表，方向键移动十字线，按 Enter 选中记忆。',
        retentionVerificationActive: '当前启用了临时验证：实际遗忘周期为 {seconds} 秒（在插件配置中设置；设为 0 可关闭）。',
        dashboardLoadFailed: '无法加载仪表盘。',
        unitDay: '天',
        unitHour: '小时',
        unitMinute: '分',
        unitSecond: '秒',
      },
    }

    async function requestJson(path, { method = 'GET', body } = {}) {
      const init = {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }
      let response
      try {
        response = await fetch(API_PREFIX + path, init)
      } catch (caught) {
        const error = new Error(caught?.message || 'network request failed')
        error.code = 'NETWORK_ERROR'
        throw error
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok || !data || data.ok === false) {
        const error = new Error(data?.error?.message || `HTTP ${response.status}`)
        error.code = data?.error?.code || 'HTTP_ERROR'
        error.status = response.status
        throw error
      }
      return data
    }

    function emptyDraft() {
      return { title: '', description: '', type: 'project', tags: '', content: '', pinned: false }
    }

    function draftFromMemory(memory) {
      return {
        title: memory.title || '',
        description: memory.description || '',
        type: memory.type || 'project',
        tags: Array.isArray(memory.tags) ? memory.tags.join(', ') : '',
        content: memory.content || '',
        pinned: memory.pinned === true,
      }
    }

    function parseTags(text) {
      return String(text || '')
        .split(/[,，\n]/)
        .map(tag => tag.trim())
        .filter(Boolean)
    }

    function formatTime(value) {
      const ms = Date.parse(value)
      if (!Number.isFinite(ms)) return value || ''
      return new Date(ms).toLocaleString()
    }

    function formatBytes(value) {
      if (!Number.isFinite(value)) return ''
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / (1024 * 1024)).toFixed(1)} MB`
    }

    function readFileText(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(reader.error || new Error('read failed'))
        reader.readAsText(file)
      })
    }

    // Pure interaction logic and the workspace combobox are exposed for unit
    // tests; the plugin runtime ignores this property.
    const __test = {
      DASH_GEOMETRY,
      dashboardCurveWeight,
      workspaceDisplayName,
      filterWorkspaceList,
      pickerReduce,
      buildDashboardClusters,
      dashboardMemoryTitle,
      dashboardUpdatedMs,
      visibleDashboardMemories,
      pruneDashboardHover,
      pruneDashboardSelection,
      toggleDashboardSelection,
      dashboardHoverSig,
      dashboardClusterForHover,
      findDashboardCluster,
      dashboardRelativeParts,
      WorkspacePicker,
      dictionaries,
      DASHBOARD_CSS,
      WORKSPACE_PICKER_CSS,
    }

    return {
      __test,
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY_ID)

        function tf(key, vars) {
          const template = String(t(key))
          return template.replace(/\{(\w+)\}/g, (match, name) => (
            vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match
          ))
        }

        function MemorySettings() {
          const [snapshot, setSnapshot] = useState(() => (form && typeof form.getSnapshot === 'function')
            ? (form.getSnapshot() || { status: 'unavailable' })
            : { status: 'unavailable' })
          const [settings, setSettings] = useState({
            autoSummarize: true,
            memoryCycleDays: DEFAULT_MEMORY_CYCLE_DAYS,
            reviewBackFraction: DEFAULT_REVIEW_BACK,
            semanticSearchEnabled: false,
            semanticSearchMode: 'session-model',
            embeddingProvider: 'none',
            embeddingBaseUrl: '',
            embeddingModel: '',
            embeddingTimeoutMs: DEFAULT_TIMEOUT_MS,
          })
          const [apiKey, setApiKey] = useState('')
          const [apiKeyConfigured, setApiKeyConfigured] = useState(false)
          const [clearApiKey, setClearApiKey] = useState(false)
          const [saving, setSaving] = useState(false)
          const [settingsNotice, setSettingsNotice] = useState('')
          const [settingsError, setSettingsError] = useState('')

          const [workspaces, setWorkspaces] = useState([])
          const [workspaceId, setWorkspaceId] = useState('')
          const [wsLoading, setWsLoading] = useState(true)
          const [wsError, setWsError] = useState('')
          const [apiMeta, setApiMeta] = useState({ retention: {}, embedding: null, semantic: null })
          const [view, setView] = useState('settings')
          const [dashboard, setDashboard] = useState(null)
          const [dashboardLoading, setDashboardLoading] = useState(false)
          const [dashboardError, setDashboardError] = useState('')
          const [dashboardTick, setDashboardTick] = useState(0)
          const [dashboardWorkspaceId, setDashboardWorkspaceId] = useState('')
          const [curveHover, setCurveHover] = useState(null)
          const [dashboardHover, setDashboardHoverState] = useState(null)
          const [dashSelected, setDashSelected] = useState([])
          const [dashEnter, setDashEnter] = useState(false)
          const [dashRemain, setDashRemain] = useState(15)
          const [dashSearch, setDashSearch] = useState('')
          const [dashType, setDashType] = useState('all')
          const [dashPinned, setDashPinned] = useState(false)
          const [dashSort, setDashSort] = useState('urgency')

          const [stateFilter, setStateFilter] = useState('all')
          const [typeFilter, setTypeFilter] = useState('all')
          const [queryInput, setQueryInput] = useState('')
          const [query, setQuery] = useState('')
          const [semantic, setSemantic] = useState(true)
          const [requestTick, setRequestTick] = useState(0)
          const [listMemories, setListMemories] = useState([])
          const [listInfo, setListInfo] = useState({ mode: 'list', total: 0, semantic: null, stats: null })
          const [listLoading, setListLoading] = useState(false)
          const [listLoaded, setListLoaded] = useState(false)
          const [listError, setListError] = useState('')
          const [selected, setSelected] = useState(() => new Set())

          const [detail, setDetail] = useState(null)
          const [isNew, setIsNew] = useState(false)
          const [draft, setDraft] = useState(emptyDraft)
          const [detailLoading, setDetailLoading] = useState(false)
          const [pendingDetailId, setPendingDetailId] = useState('')
          const [busyAction, setBusyAction] = useState('')

          const [exportPath, setExportPath] = useState('')
          const [importFile, setImportFile] = useState(null)
          const [importConflict, setImportConflict] = useState('skip')

          const workspaceRef = useRef(workspaceId)
          workspaceRef.current = workspaceId
          const wsLoadSeqRef = useRef(0)
          const detailRequestRef = useRef(0)
          const fileInputRef = useRef(null)
          const dashSelectedRef = useRef([])
          const dashEnterTimerRef = useRef(null)
          const dashRemainRef = useRef(15)
          const dashKbPosRef = useRef(null)
          const dashHoverRef = useRef(null)
          const dashListRef = useRef(null)
          const dashWrapRef = useRef(null)
          const dashChartRef = useRef(null)
          const dashTooltipRef = useRef(null)

          useEffect(() => {
            if (!form || typeof form.subscribe !== 'function') return undefined
            return form.subscribe(() => setSnapshot(form.getSnapshot() || { status: 'unavailable' }))
          }, [])

          useEffect(() => {
            if (snapshot.status !== 'ready' || !snapshot.value) return
            const value = snapshot.value
            const cycle = Number(value.memoryCycleDays)
            const timeout = Number(value.embeddingTimeoutMs)
            setSettings({
              autoSummarize: value.autoSummarize !== false,
              memoryCycleDays: MEMORY_CYCLE_OPTIONS.includes(cycle) ? cycle : DEFAULT_MEMORY_CYCLE_DAYS,
              reviewBackFraction: normalizeReviewBack(value.reviewBackFraction),
              semanticSearchEnabled: value.semanticSearchEnabled === true,
              semanticSearchMode: value.semanticSearchMode === 'custom-api' ? 'custom-api' : 'session-model',
              embeddingProvider: value.embeddingProvider === 'openai-compatible' ? 'openai-compatible' : 'none',
              embeddingBaseUrl: String(value.embeddingBaseUrl ?? ''),
              embeddingModel: String(value.embeddingModel ?? ''),
              embeddingTimeoutMs: Number.isFinite(timeout) && timeout >= 1000 ? Math.trunc(timeout) : DEFAULT_TIMEOUT_MS,
            })
            // Secret fields are usually redacted when read back. Only a truthy
            // value proves a key exists; clearing it is handled after a save.
            if (value.embeddingApiKey) setApiKeyConfigured(true)
            setApiKey('')
            setClearApiKey(false)
          }, [snapshot.status, snapshot.revision])

          async function loadWorkspaces(preferredId) {
            const seq = ++wsLoadSeqRef.current
            setWsLoading(true)
            setWsError('')
            try {
              const data = await requestJson('/workspaces')
              if (seq !== wsLoadSeqRef.current) return
              const list = Array.isArray(data.workspaces) ? data.workspaces : []
              setWorkspaces(list)
              setDashboardWorkspaceId(previous => (previous && list.some(item => item.id === previous) ? previous : ''))
              setApiMeta({ retention: data.retention || {}, embedding: data.embedding || null, semantic: data.semantic || null })
              setWorkspaceId(previous => {
                // Keep the user's current selection if it still exists; a
                // refresh started in another workspace must not switch back.
                if (previous && list.some(item => item.id === previous)) return previous
                const wanted = preferredId !== undefined && preferredId !== null ? preferredId : previous
                if (wanted && list.some(item => item.id === wanted)) return wanted
                return list[0]?.id || ''
              })
            } catch (caught) {
              if (seq !== wsLoadSeqRef.current) return
              setWsError(caught?.message || t('saveFailed'))
            } finally {
              if (seq === wsLoadSeqRef.current) setWsLoading(false)
            }
          }

          useEffect(() => {
            void loadWorkspaces()
          }, [])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboardWorkspaceId) {
              setDashboard(null)
              setDashboardLoading(false)
              setDashboardError('')
              return undefined
            }
            let cancelled = false
            setDashboardLoading(true)
            setDashboardError('')
            requestJson(`/dashboard?workspaceId=${encodeURIComponent(dashboardWorkspaceId)}`)
              .then(data => {
                if (cancelled) return
                setDashboard(data)
              })
              .catch(caught => {
                if (cancelled) return
                setDashboardError(caught?.message || t('dashboardLoadFailed'))
              })
              .finally(() => {
                if (!cancelled) setDashboardLoading(false)
              })
            return () => { cancelled = true }
          }, [view, dashboardTick, dashboardWorkspaceId])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboardWorkspaceId) return undefined
            const timer = window.setInterval(() => setDashboardTick(value => value + 1), 15000)
            return () => window.clearInterval(timer)
          }, [view, dashboardWorkspaceId])

          // Switching workspaces resets per-workspace UI state.
          useEffect(() => {
            detailRequestRef.current += 1
            setDetail(null)
            setIsNew(false)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
            setListMemories([])
            setListInfo({ mode: 'list', total: 0, semantic: null, stats: null })
            setListLoaded(false)
            setListLoading(false)
            setListError('')
            setSelected(new Set())
            setActionNotice('')
            setActionError('')
            setBatchNotice('')
            setBatchError('')
            setQueryInput('')
            setQuery('')
            setStateFilter('all')
            setTypeFilter('all')
            setExportPath('')
            setImportFile(null)
            setBusyAction('')
          }, [workspaceId])

          useEffect(() => {
            if (!workspaceId) {
              setListMemories([])
              setListInfo({ mode: 'list', total: 0, semantic: null, stats: null })
              setListLoading(false)
              setListLoaded(false)
              return undefined
            }
            let cancelled = false
            setListLoading(true)
            setListError('')
            const params = new URLSearchParams({ workspaceId, state: stateFilter })
            if (typeFilter !== 'all') params.set('type', typeFilter)
            if (query) {
              params.set('query', query)
              params.set('limit', '30')
              if (!semantic) params.set('semantic', '0')
            }
            requestJson(`/memories?${params.toString()}`)
              .then(data => {
                if (cancelled) return
                const memories = Array.isArray(data.memories) ? data.memories : []
                setListMemories(memories)
                setListInfo({
                  mode: data.mode || 'list',
                  total: Number.isFinite(data.total) ? data.total : memories.length,
                  semantic: data.semantic || null,
                  stats: data.stats || null,
                })
                const ids = new Set(memories.map(memory => memory.id))
                setSelected(previous => {
                  const next = new Set([...previous].filter(id => ids.has(id)))
                  return next.size === previous.size ? previous : next
                })
                setListLoaded(true)
              })
              .catch(caught => {
                if (cancelled) return
                setListError(caught?.message || t('listNoResult'))
                setListLoaded(true)
              })
              .finally(() => {
                if (!cancelled) setListLoading(false)
              })
            return () => { cancelled = true }
          }, [workspaceId, stateFilter, typeFilter, query, semantic, requestTick])

          const [actionNotice, setActionNotice] = useState('')
          const [actionError, setActionError] = useState('')
          const [batchNotice, setBatchNotice] = useState('')
          const [batchError, setBatchError] = useState('')

          function clearActionMessages() {
            setActionNotice('')
            setActionError('')
            setBatchNotice('')
            setBatchError('')
          }

          async function refreshMemoryData() {
            if (!workspaceId) return
            setRequestTick(value => value + 1)
            await loadWorkspaces(workspaceId)
          }

          const workspace = workspaces.find(item => item.id === workspaceId) || null
          const semanticMeta = apiMeta.semantic || null
          const semanticCustomReady = Boolean(semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'custom-api' && semanticMeta.configured)

          async function saveSettings() {
            if (saving) return
            setSettingsNotice('')
            setSettingsError('')
            const cycle = MEMORY_CYCLE_OPTIONS.includes(Number(settings.memoryCycleDays))
              ? Number(settings.memoryCycleDays)
              : DEFAULT_MEMORY_CYCLE_DAYS
            const reviewBack = normalizeReviewBack(settings.reviewBackFraction)
            const timeout = Number(settings.embeddingTimeoutMs)
            if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120000) {
              setSettingsError(t('errTimeout'))
              return
            }
            const baseUrl = String(settings.embeddingBaseUrl || '').trim()
            const semanticEnabled = Boolean(settings.semanticSearchEnabled)
            const semanticMode = settings.semanticSearchMode === 'custom-api' ? 'custom-api' : 'session-model'
            const customActive = semanticEnabled && semanticMode === 'custom-api'
            if (customActive && baseUrl && !/^https?:\/\//i.test(baseUrl)) {
              setSettingsError(t('errBaseUrl'))
              return
            }
            if (customActive && !String(settings.embeddingModel || '').trim()) {
              setSettingsError(t('errModel'))
              return
            }
            const provider = semanticMode === 'custom-api' || settings.embeddingProvider === 'openai-compatible'
              ? 'openai-compatible'
              : 'none'
            const changes = [
              { op: 'set', path: ['autoSummarize'], value: Boolean(settings.autoSummarize) },
              { op: 'set', path: ['memoryCycleDays'], value: cycle },
              { op: 'set', path: ['reviewBackFraction'], value: reviewBack },
              { op: 'set', path: ['semanticSearchEnabled'], value: semanticEnabled },
              { op: 'set', path: ['semanticSearchMode'], value: semanticMode },
              { op: 'set', path: ['embeddingProvider'], value: provider },
              { op: 'set', path: ['embeddingBaseUrl'], value: baseUrl },
              { op: 'set', path: ['embeddingModel'], value: String(settings.embeddingModel || '').trim() },
              { op: 'set', path: ['embeddingTimeoutMs'], value: timeout },
            ]
            const typedKey = apiKey.trim()
            const clearing = clearApiKey
            if (clearing) changes.push({ op: 'set', path: ['embeddingApiKey'], value: '' })
            else if (typedKey) changes.push({ op: 'set', path: ['embeddingApiKey'], value: typedKey })
            setSaving(true)
            try {
              const ok = await form.mutate(changes)
              if (ok) {
                setSettingsNotice(t('saved'))
                setApiKey('')
                setClearApiKey(false)
                if (clearing) setApiKeyConfigured(false)
                else if (typedKey) setApiKeyConfigured(true)
                await loadWorkspaces(workspaceId || undefined)
              } else {
                setSettingsError(t('saveFailed'))
              }
            } catch (caught) {
              setSettingsError(caught?.message || t('saveFailed'))
            } finally {
              setSaving(false)
            }
          }

          async function openMemory(id) {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            const requestId = ++detailRequestRef.current
            clearActionMessages()
            setDetailLoading(true)
            setPendingDetailId(id)
            setIsNew(false)
            try {
              const params = new URLSearchParams({ workspaceId: wsId, id })
              const data = await requestJson(`/memory?${params.toString()}`)
              if (workspaceRef.current !== wsId || requestId !== detailRequestRef.current) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setPendingDetailId('')
            } catch (caught) {
              if (workspaceRef.current === wsId && requestId === detailRequestRef.current) {
                setActionError(caught?.message || String(caught))
                setPendingDetailId('')
              }
            } finally {
              if (workspaceRef.current === wsId && requestId === detailRequestRef.current) setDetailLoading(false)
            }
          }

          function startNew() {
            detailRequestRef.current += 1
            clearActionMessages()
            setDetail(null)
            setIsNew(true)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
          }

          function closeEditor() {
            detailRequestRef.current += 1
            setDetail(null)
            setIsNew(false)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
          }

          function setDraftField(key, value) {
            setDraft(previous => ({ ...previous, [key]: value }))
          }

          async function saveMemory() {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('save')
            const wasNew = isNew
            try {
              const payload = {
                title: draft.title,
                description: draft.description,
                type: draft.type,
                tags: parseTags(draft.tags),
                content: draft.content,
                pinned: Boolean(draft.pinned),
              }
              const data = wasNew
                ? await requestJson('/memory', { method: 'POST', body: { workspaceId: wsId, ...payload } })
                : await requestJson('/memory/update', {
                  method: 'POST',
                  body: { workspaceId: wsId, id: detail.id, patch: payload },
                })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setIsNew(false)
              setActionNotice(wasNew ? t('memoryCreated') : t('memorySaved'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function deleteMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            let confirmed = false
            try {
              confirmed = window.confirm(t('confirmDelete'))
            } catch {
              confirmed = false
            }
            if (!confirmed) return
            clearActionMessages()
            setBusyAction('delete')
            const deletedId = detail.id
            try {
              await requestJson('/memory/delete', {
                method: 'POST',
                body: { workspaceId: wsId, id: deletedId, state: 'any' },
              })
              if (workspaceRef.current !== wsId) return
              setSelected(previous => {
                const next = new Set(previous)
                next.delete(deletedId)
                return next
              })
              closeEditor()
              setActionNotice(t('memoryDeleted'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function archiveMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('archive')
            try {
              const data = await requestJson('/memory/archive', {
                method: 'POST',
                body: { workspaceId: wsId, id: detail.id },
              })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setActionNotice(t('memoryArchived'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function restoreMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('restore')
            try {
              const data = await requestJson('/memory/restore', {
                method: 'POST',
                body: { workspaceId: wsId, id: detail.id },
              })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setActionNotice(t('memoryRestored'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          function toggleSelected(id) {
            setSelected(previous => {
              const next = new Set(previous)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }

          function toggleSelectAll() {
            const ids = listMemories.map(memory => memory.id)
            setSelected(previous => {
              const allSelected = ids.length > 0 && ids.every(id => previous.has(id))
              const next = new Set(previous)
              if (allSelected) for (const id of ids) next.delete(id)
              else for (const id of ids) next.add(id)
              return next
            })
          }

          function applySearch() {
            setQuery(queryInput.trim())
            setRequestTick(value => value + 1)
          }

          function clearSearch() {
            setQueryInput('')
            setQuery('')
            setRequestTick(value => value + 1)
          }

          async function exportSelected() {
            if (!workspaceId || selected.size === 0 || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('export')
            try {
              const data = await requestJson('/export', {
                method: 'POST',
                body: {
                  workspaceId: wsId,
                  ids: [...selected],
                  path: exportPath.trim() || undefined,
                },
              })
              if (workspaceRef.current !== wsId) return
              setActionNotice(tf('exportedNotice', { count: data.count, path: data.path }))
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function onImportFileChange(event) {
            const file = event.target.files && event.target.files[0]
            clearActionMessages()
            if (!file) {
              setImportFile(null)
              return
            }
            if (file.size > MAX_IMPORT_BYTES) {
              setImportFile(null)
              setActionError(t('errFileTooBig'))
              try { event.target.value = '' } catch {}
              return
            }
            try {
              const text = await readFileText(file)
              setImportFile({ name: file.name, size: file.size, text })
            } catch {
              setImportFile(null)
              setActionError(t('importFileReadFailed'))
              try { event.target.value = '' } catch {}
            }
          }

          async function importMemories() {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            if (!importFile) {
              setActionError(t('noFileSelected'))
              return
            }
            setBusyAction('import')
            try {
              const data = await requestJson('/import', {
                method: 'POST',
                body: {
                  workspaceId: wsId,
                  bundleText: importFile.text,
                  conflict: importConflict,
                },
              })
              if (workspaceRef.current !== wsId) return
              setActionNotice(tf('importNotice', {
                imported: data.imported || 0,
                updated: data.updated || 0,
                skipped: data.skipped || 0,
                archived: data.archived || 0,
              }))
              setImportFile(null)
              try { if (fileInputRef.current) fileInputRef.current.value = '' } catch {}
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function runBatch(action) {
            if (!workspaceId || selected.size === 0 || busyAction) return
            const wsId = workspaceId
            const chosen = listMemories.filter(memory => selected.has(memory.id))
            const applicable = {
              archive: memory => memory.state !== 'archived',
              restore: memory => memory.state === 'archived',
              pin: memory => memory.pinned !== true,
              unpin: memory => memory.pinned === true,
              delete: () => true,
            }[action]
            if (!applicable) return
            const ids = chosen.filter(applicable).map(memory => memory.id)
            if (ids.length === 0) return
            if (action === 'delete') {
              let confirmed = false
              try {
                confirmed = window.confirm(tf('confirmDeleteBatch', { count: ids.length }))
              } catch {
                confirmed = false
              }
              if (!confirmed) return
            }
            clearActionMessages()
            setBusyAction(`batch:${action}`)
            try {
              const data = await requestJson('/memories/batch', {
                method: 'POST',
                body: { workspaceId: wsId, action, ids },
              })
              if (workspaceRef.current !== wsId) return
              const succeeded = Array.isArray(data.succeeded) ? data.succeeded : []
              const failed = Array.isArray(data.failed) ? data.failed : []
              const doneIds = new Set(succeeded)
              if (succeeded.length > 0) {
                setSelected(previous => {
                  const next = new Set([...previous].filter(id => !doneIds.has(id)))
                  return next.size === previous.size ? previous : next
                })
                const noticeKeys = {
                  delete: 'batchDeleted',
                  archive: 'batchArchived',
                  restore: 'batchRestored',
                  pin: 'batchPinned',
                  unpin: 'batchUnpinned',
                }
                setBatchNotice(tf(noticeKeys[action], { count: succeeded.length }))
                const updated = Array.isArray(data.updated) ? data.updated : []
                const updatedById = new Map(updated.map(item => [item.id, item]))
                const currentId = detail && detail.id
                if (action === 'delete') {
                  if (currentId && doneIds.has(currentId)) closeEditor()
                } else if (currentId && updatedById.has(currentId)) {
                  const patch = updatedById.get(currentId)
                  setDetail(previous => (previous && previous.id === patch.id ? { ...previous, ...patch } : previous))
                  if (action === 'pin' || action === 'unpin') {
                    setDraft(previous => ({ ...previous, pinned: patch.pinned === true }))
                  }
                }
                await refreshMemoryData()
                if (workspaceRef.current !== wsId) return
              }
              if (failed.length > 0) {
                const first = failed[0] || {}
                const reason = first.message || first.code || ''
                setBatchError(tf('batchFailed', { ok: succeeded.length, failed: failed.length, reason }))
              }
            } catch (caught) {
              if (workspaceRef.current === wsId) setBatchError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          const s = styles
          const settingsReady = snapshot.status === 'ready'
          const settingsDisabled = saving || !settingsReady || snapshot.writable === false
          const customApiFields = settings.semanticSearchEnabled && settings.semanticSearchMode === 'custom-api'

          function typeLabel(type) {
            if (type === 'reference') return t('typeReference')
            if (type === 'feedback') return t('typeFeedback')
            return t('typeProject')
          }

          function workspaceLabel(item) {
            const name = item.title || item.path || item.id
            return item.title && item.path ? `${name} — ${item.path}` : name
          }

          function renderEditor() {
            if (!isNew && !detail) {
              return h('div', { style: s.note }, detailLoading ? t('detailLoading') : t('editorEmpty'))
            }
            const archived = !isNew && detail && detail.state === 'archived'
            const disabled = busyAction !== '' || detailLoading
            const busyLabel = key => (busyAction ? t('working') : t(key))
            return h('div', { style: s.columnWide },
              detailLoading && h('div', { style: s.note }, t('detailLoading')),
              h('div', { style: s.listHeader },
                h('h4', { style: s.subheading }, isNew ? t('detailHeadingNew') : t('detailHeading')),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  !isNew && detail && h('span', { style: { ...s.badge, ...(archived ? {} : {}) } }, typeLabel(detail.type)),
                  isNew && h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: closeEditor,
                  }, t('closeEditor')),
                ),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('titleField')),
                h('input', {
                  type: 'text',
                  value: draft.title,
                  disabled,
                  onChange: event => setDraftField('title', event.target.value),
                  style: s.input,
                }),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('descriptionField')),
                h('input', {
                  type: 'text',
                  value: draft.description,
                  disabled,
                  onChange: event => setDraftField('description', event.target.value),
                  style: s.input,
                }),
              ),
              h('div', { style: s.hint }, t('descriptionHint')),
              h('div', { style: s.row },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('typeField')),
                  h('select', {
                    value: draft.type,
                    disabled,
                    onChange: event => setDraftField('type', event.target.value),
                    style: selectStyle,
                  },
                    MEMORY_TYPES.map(type => h('option', { key: type, value: type, style: optionStyle }, typeLabel(type))),
                  ),
                ),
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('tagsField')),
                  h('input', {
                    type: 'text',
                    value: draft.tags,
                    disabled,
                    onChange: event => setDraftField('tags', event.target.value),
                    style: s.input,
                  }),
                ),
              ),
              h('div', { style: s.hint }, t('tagsHint')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('contentField')),
                h('textarea', {
                  rows: 12,
                  value: draft.content,
                  disabled,
                  onChange: event => setDraftField('content', event.target.value),
                  style: s.textarea,
                }),
              ),
              h('div', { style: s.hint }, t('contentHint')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(draft.pinned),
                  disabled,
                  onChange: event => setDraftField('pinned', event.target.checked),
                }),
                h('span', {}, t('pinnedField')),
              ),
              h('div', { style: s.hint }, t('pinnedHint')),
              archived && h('div', { style: s.warn }, t('editArchivedNote')),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                  disabled,
                  onClick: saveMemory,
                }, busyAction === 'save' ? t('saving') : t('saveMemory')),
                !isNew && detail && (archived
                  ? h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: restoreMemory,
                  }, busyLabel('restoreMemory'))
                  : h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: archiveMemory,
                  }, busyLabel('archiveMemory'))),
                !isNew && detail && h('button', {
                  type: 'button',
                  style: { ...s.button, ...s.danger, opacity: disabled ? 0.55 : 1 },
                  disabled,
                  onClick: deleteMemory,
                }, busyLabel('deleteMemory')),
              ),
            )
          }

          function renderMemoryBrowser() {
            const allSelected = listMemories.length > 0 && listMemories.every(memory => selected.has(memory.id))
            const batchDisabled = busyAction !== '' || selected.size === 0
            const selectedMemories = listMemories.filter(memory => selected.has(memory.id))
            const applicable = {
              archive: selectedMemories.filter(memory => memory.state !== 'archived'),
              restore: selectedMemories.filter(memory => memory.state === 'archived'),
              pin: selectedMemories.filter(memory => memory.pinned !== true),
              unpin: selectedMemories.filter(memory => memory.pinned === true),
            }
            const batchMessage = batchError || batchNotice
            const batchBar = workspace && (listMemories.length > 0 || batchMessage) && h('div', {
              style: s.batchBar,
              role: 'group',
              'aria-label': t('batchGroupLabel'),
            },
              listMemories.length > 0 && h('span', { style: { ...s.hint, marginTop: 0, marginBottom: 6 } }, tf('batchHint', { count: selected.size })),
              listMemories.length > 0 && h('div', { style: s.batchButtons },
                [['archive', 'batchArchive'], ['restore', 'batchRestore'], ['pin', 'batchPin'], ['unpin', 'batchUnpin']].map(([action, key]) => {
                  const count = applicable[action].length
                  const disabled = busyAction !== '' || count === 0
                  return h('button', {
                    key: action,
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: () => { void runBatch(action) },
                  }, busyAction === `batch:${action}` ? t('working') : tf(key, { count }))
                }),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: batchDisabled ? 0.55 : 1 },
                  disabled: batchDisabled,
                  onClick: exportSelected,
                }, busyAction === 'export' ? t('exporting') : tf('batchExport', { count: selected.size })),
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...s.danger, opacity: batchDisabled ? 0.55 : 1 },
                  disabled: batchDisabled,
                  onClick: () => { void runBatch('delete') },
                }, busyAction === 'batch:delete' ? t('working') : tf('batchDelete', { count: selected.size })),
              ),
              batchMessage && h('div', {
                role: batchError ? 'alert' : 'status',
                style: batchError
                  ? { ...s.error, marginTop: 8, padding: '8px 4px' }
                  : { ...s.notice, marginTop: 8, padding: '8px 4px' },
              }, batchMessage),
            )
            const listHeading = h('div', { style: s.listHeader },
              h('h4', { style: s.subheading }, tf('listHeading', { total: listLoaded ? listInfo.total : 0 })),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h('span', { style: s.hint }, listLoading && listLoaded ? `${tf('selectedCount', { count: selected.size })} · ${t('listLoading')}` : tf('selectedCount', { count: selected.size })),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: workspaceId && busyAction === '' ? 1 : 0.55 },
                  disabled: !workspaceId || busyAction !== '',
                  onClick: startNew,
                }, t('newMemory')),
              ),
            )
            let listBody
            if (!workspaceId) {
              listBody = h('div', { style: s.note }, workspaces.length === 0 ? t('noWorkspaces') : t('selectWorkspace'))
            } else if (listLoading && !listLoaded) {
              listBody = h('div', { style: s.note }, t('listLoading'))
            } else if (listError) {
              listBody = h('div', { style: s.error }, listError)
            } else if (listMemories.length === 0) {
              listBody = h('div', { style: s.note }, query ? t('listNoResult') : t('listEmpty'))
            } else {
              listBody = h('div', null,
                h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12.5 } },
                  h('input', {
                    type: 'checkbox',
                    checked: allSelected,
                    disabled: busyAction !== '',
                    ref: element => { if (element) element.indeterminate = selected.size > 0 && !allSelected },
                    onChange: toggleSelectAll,
                  }),
                  h('span', {}, t('selectAll')),
                ),
                listMemories.map(memory => {
                  const isCurrent = !isNew && Boolean(detail && detail.id === memory.id)
                  const active = pendingDetailId === memory.id || (isCurrent && pendingDetailId === '')
                  const itemStyle = active
                    ? { ...s.item, ...s.itemActive }
                    : isCurrent ? { ...s.item, opacity: 0.6 } : s.item
                  return h('div', { key: memory.id, style: itemStyle },
                    h('input', {
                      type: 'checkbox',
                      checked: selected.has(memory.id),
                      disabled: busyAction !== '',
                      'aria-label': memory.title,
                      onChange: () => toggleSelected(memory.id),
                      style: { marginTop: 2 },
                    }),
                    h('button', {
                      type: 'button',
                      style: { ...s.itemMain, opacity: busyAction !== '' ? 0.6 : 1 },
                      disabled: busyAction !== '',
                      onClick: () => openMemory(memory.id),
                    },
                      h('div', { style: s.itemTitleRow },
                        h('span', { style: s.itemTitle }, memory.title),
                        memory.pinned === true && h('span', { style: s.badge }, t('pinnedBadge')),
                        memory.state === 'archived' && h('span', { style: s.badge }, t('archivedBadge')),
                        h('span', { style: s.badge }, typeLabel(memory.type)),
                      ),
                      h('div', { style: s.itemDesc }, memory.snippet || memory.description || ''),
                      h('div', { style: s.metaLine }, formatTime(memory.updatedAt)),
                    ),
                  )
                }),
              )
            }

            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('memoryHeading')),
              h('p', { style: s.hint }, t('memoryNote')),
              wsError && h('div', { style: s.error }, wsError),
              h('div', { style: s.row },
                h('div', { style: s.field },
                  h('span', { style: s.labelText }, t('workspacesLabel')),
                  workspaces.length === 0
                    ? h('div', { style: s.hint }, wsLoading ? t('loadingWorkspaces') : t('noWorkspaces'))
                    : h(WorkspacePicker, {
                      id: 'dshm-workspace',
                      className: 'dshm-workspace-picker',
                      items: workspaces,
                      value: workspaceId,
                      disabled: wsLoading || busyAction !== '',
                      ariaLabel: t('workspacesLabel'),
                      toggleLabel: t('workspacePickerToggle'),
                      emptyLabel: t('noWorkspaces'),
                      noMatchLabel: t('pickerNoMatch'),
                      onChange: nextId => {
                        if (nextId !== workspaceId) setWorkspaceId(nextId)
                      },
                    }),
                ),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: wsLoading ? 0.55 : 1 },
                  disabled: wsLoading,
                  onClick: () => { void refreshMemoryData() },
                }, t('refresh')),
              ),
              workspace && h('div', { style: s.metaLine },
                h('span', {}, tf('wsCounts', {
                  active: workspace.activeCount,
                  archived: workspace.archivedCount,
                  pinned: workspace.pinnedCount,
                })),
                workspace.detached === true && h('span', { style: s.badge }, t('detachedBadge')),
              ),
              workspace && h('div', { style: s.hint },
                semanticCustomReady
                  ? tf('wsEmbeddingReady', { model: semanticMeta.model || semanticMeta.provider })
                  : semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'session-model'
                    ? t('wsSessionModelEnabled')
                    : semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'custom-api'
                      ? tf('wsEmbeddingIncomplete', { reason: semanticMeta.reason || t('wsEmbeddingDisabled') })
                      : t('wsEmbeddingDisabled')),
              workspace && h('div', { style: s.row },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('stateLabel')),
                  h('select', {
                    value: stateFilter,
                    disabled: busyAction !== '',
                    onChange: event => setStateFilter(event.target.value),
                    style: selectStyle,
                  },
                    h('option', { value: 'all', style: optionStyle }, t('stateAll')),
                    h('option', { value: 'active', style: optionStyle }, t('stateActive')),
                    h('option', { value: 'archived', style: optionStyle }, t('stateArchived')),
                  ),
                ),
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('typeLabel')),
                  h('select', {
                    value: typeFilter,
                    disabled: busyAction !== '',
                    onChange: event => setTypeFilter(event.target.value),
                    style: selectStyle,
                  },
                    h('option', { value: 'all', style: optionStyle }, t('typeAll')),
                    MEMORY_TYPES.map(type => h('option', { key: type, value: type, style: optionStyle }, typeLabel(type))),
                  ),
                ),
              ),
              workspace && h('form', {
                style: s.searchForm,
                onSubmit: event => { event.preventDefault(); applySearch() },
              },
                h('input', {
                  type: 'search',
                  value: queryInput,
                  placeholder: t('searchPlaceholder'),
                  disabled: busyAction !== '',
                  onChange: event => setQueryInput(event.target.value),
                  style: { ...s.input, flex: '1 1 180px', width: 'auto' },
                }),
                h('button', {
                  type: 'submit',
                  style: { ...s.button, opacity: busyAction !== '' ? 0.55 : 1 },
                  disabled: busyAction !== '',
                }, t('searchButton')),
                (query || queryInput) && h('button', {
                  type: 'button',
                  style: s.button,
                  disabled: busyAction !== '',
                  onClick: clearSearch,
                }, t('clearSearch')),
              ),
              workspace && h('label', { style: { ...s.checkRow, opacity: semanticCustomReady ? 1 : 0.6 } },
                h('input', {
                  type: 'checkbox',
                  checked: semantic && semanticCustomReady,
                  disabled: !semanticCustomReady || busyAction !== '',
                  onChange: event => setSemantic(event.target.checked),
                }),
                h('span', {}, t('semanticToggle')),
              ),
              workspace && h('div', { style: s.split },
                h('div', { style: s.column },
                  listHeading,
                  batchBar,
                  listBody,
                ),
                renderEditor(),
              ),
            )
          }

          function renderTransfer() {
            const disabled = !workspace || busyAction !== ''
            const defaultPath = workspace && workspace.defaultExportPath ? workspace.defaultExportPath : ''
            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('transferHeading')),
              h('p', { style: s.hint }, t('transferNote')),
              h('h4', { style: { ...s.subheading, marginTop: 14 } }, t('exportTitle')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('exportPathLabel')),
                h('input', {
                  type: 'text',
                  value: exportPath,
                  placeholder: defaultPath ? tf('exportPathPlaceholder', { path: defaultPath }) : '',
                  disabled,
                  onChange: event => setExportPath(event.target.value),
                  style: s.input,
                }),
              ),
              h('div', { style: s.hint }, t('exportPathHint')),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled || selected.size === 0 ? 0.55 : 1 },
                  disabled: disabled || selected.size === 0,
                  onClick: exportSelected,
                }, busyAction === 'export' ? t('exporting') : tf('exportSelected', { count: selected.size })),
              ),
              h('h4', { style: { ...s.subheading, marginTop: 20 } }, t('importTitle')),
              h('p', { style: s.hint }, t('importNote')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('importFileLabel')),
                h('input', {
                  ref: fileInputRef,
                  type: 'file',
                  accept: '.json,application/json',
                  disabled,
                  onChange: onImportFileChange,
                  style: { ...s.input, padding: 5 },
                }),
              ),
              h('div', { style: s.hint }, importFile
                ? `${importFile.name} (${formatBytes(importFile.size)})`
                : t('importFileNote')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('conflictLabel')),
                h('select', {
                  value: importConflict,
                  disabled,
                  onChange: event => setImportConflict(event.target.value),
                  style: selectStyle,
                },
                  h('option', { value: 'skip', style: optionStyle }, t('conflictSkip')),
                  h('option', { value: 'overwrite', style: optionStyle }, t('conflictOverwrite')),
                ),
              ),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled || !importFile ? 0.55 : 1 },
                  disabled: disabled || !importFile,
                  onClick: importMemories,
                }, busyAction === 'import' ? t('importing') : t('importButton')),
              ),
            )
          }

          dashSelectedRef.current = dashSelected

          useEffect(() => {
            if (view !== 'dashboard' || !dashboard || !dashEnter) return undefined
            const timer = window.setTimeout(() => setDashEnter(false), 2000)
            dashEnterTimerRef.current = timer
            return () => window.clearTimeout(timer)
          }, [view, dashboard, dashEnter])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboardWorkspaceId) return undefined
            dashRemainRef.current = 15
            setDashRemain(15)
            const timer = window.setInterval(() => {
              if (dashRemainRef.current <= 1) {
                dashRemainRef.current = 15
                setDashRemain(15)
                setDashboardTick(value => value + 1)
              } else {
                dashRemainRef.current -= 1
                setDashRemain(dashRemainRef.current)
              }
            }, 1000)
            return () => window.clearInterval(timer)
          }, [view, dashboardWorkspaceId])

          useEffect(() => {
            dashKbPosRef.current = null
            dashHoverRef.current = null
            setDashboardHoverState(null)
            setDashSelected([])
            setDashType('all')
            setDashSearch('')
            setDashPinned(false)
            if (dashListRef.current) dashListRef.current.scrollTop = 0
          }, [dashboardWorkspaceId])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboard) return
            const project = dashboard.workspaces && dashboard.workspaces[0]
            const ids = new Set((project && Array.isArray(project.memories) ? project.memories : []).map(memory => memory.id))
            const currentHover = dashHoverRef.current
            const prunedHover = pruneDashboardHover(currentHover, ids)
            if (dashboardHoverSig(prunedHover) !== dashboardHoverSig(currentHover)) {
              dashHoverRef.current = prunedHover
              setDashboardHoverState(prunedHover)
            }
            setDashSelected(previous => {
              const pruned = pruneDashboardSelection(previous, ids)
              if (pruned === null) return previous.length === 0 ? previous : []
              return pruned === previous ? previous : pruned
            })
          }, [dashboard])

          useEffect(() => {
            const wrap = dashWrapRef.current
            const svg = dashChartRef.current
            const tip = dashTooltipRef.current
            const hover = dashboardHover
            if (!wrap || !svg || !tip || !hover) return
            if (typeof wrap.getBoundingClientRect !== 'function' || typeof svg.getBoundingClientRect !== 'function' || typeof tip.getBoundingClientRect !== 'function') return
            const wrapRect = wrap.getBoundingClientRect()
            const svgRect = svg.getBoundingClientRect()
            const wrapW = wrap.clientWidth || wrapRect.width
            const wrapH = wrap.clientHeight || wrapRect.height
            const width = tip.offsetWidth || tip.getBoundingClientRect().width
            const height = tip.offsetHeight || tip.getBoundingClientRect().height
            if (!wrapW || !wrapH || !svgRect.width || !width || !height) return
            const project = dashboard && dashboard.workspaces && dashboard.workspaces[0]
            const clusters = buildDashboardClusters(project && Array.isArray(project.memories) ? project.memories : [])
            let cx
            let cy
            if (hover.kind === 'curve') {
              const position = Math.min(1, Math.max(0, Number(hover.position) || 0))
              cx = DASH_GEOMETRY.plotLeft + position * (DASH_GEOMETRY.plotRight - DASH_GEOMETRY.plotLeft)
              cy = DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(position)) * (DASH_GEOMETRY.plotBottom - DASH_GEOMETRY.plotTop)
            } else {
              const cluster = dashboardClusterForHover(clusters, hover)
              if (!cluster) return
              cx = cluster.x
              cy = cluster.y
            }
            const ax = (svgRect.left - wrapRect.left) + (cx / DASH_GEOMETRY.width) * svgRect.width
            const ay = (svgRect.top - wrapRect.top) + (cy / DASH_GEOMETRY.height) * svgRect.height
            const left = Math.min(Math.max(ax - width / 2, 6), Math.max(6, wrapW - width - 6))
            let top = ay - height - 14
            const below = top < 4
            if (below) top = ay + 16
            if (top + height > wrapH - 2) top = Math.max(4, wrapH - height - 2)
            tip.style.left = Math.round(left) + 'px'
            tip.style.top = Math.round(top) + 'px'
            const arrow = typeof tip.querySelector === 'function' ? tip.querySelector('.dshm-dash-arrow') : null
            if (arrow) {
              arrow.className = 'dshm-dash-arrow ' + (below ? 'dshm-dash-arrow--up' : 'dshm-dash-arrow--down')
              arrow.style.left = Math.round(Math.min(Math.max(ax - left - 5, 8), Math.max(8, width - 18))) + 'px'
              arrow.style.top = below ? '-10px' : 'auto'
              arrow.style.bottom = below ? 'auto' : '-10px'
            }
          }, [dashboardHover, dashboard])

          useEffect(() => {
            if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
            const allowed = '.dshm-dash-chart, .dshm-dash-tip, .dshm-dash-selbar, .dshm-dash-memory, .dshm-dash-search, .dshm-dash-chips, .dshm-dash-filter-info, .dshm-dash-refresh, .dshm-dash-toolbar, .dshm-wsp, button, a, input, select, label'
            const onPointerDown = event => {
              const target = event && event.target
              if (!target || typeof target.closest !== 'function') return
              if (target.closest(allowed)) return
              if (dashSelectedRef.current.length > 0) {
                dashSelectedRef.current = []
                setDashSelected([])
              }
              if (dashHoverRef.current && dashHoverRef.current.source !== 'keyboard') {
                dashHoverRef.current = null
                setDashboardHoverState(null)
              }
            }
            const onKeyDown = event => {
              if (event.key !== 'Escape') return
              if (dashSelectedRef.current.length > 0 || dashHoverRef.current) {
                dashKbPosRef.current = null
                dashSelectedRef.current = []
                dashHoverRef.current = null
                setDashSelected([])
                setDashboardHoverState(null)
              }
            }
            const onWindowKeyDownCapture = event => {
              if (event.key !== 'Escape') return
              if (dashSelectedRef.current.length === 0 && !dashHoverRef.current) return
              if (typeof event.preventDefault === 'function') event.preventDefault()
              if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
              if (typeof event.stopPropagation === 'function') event.stopPropagation()
              clearDashboardAll()
            }
            const onResize = () => {
              if (dashHoverRef.current) setDashboardHoverState({ ...dashHoverRef.current })
            }
            document.addEventListener('pointerdown', onPointerDown)
            document.addEventListener('keydown', onKeyDown)
            window.addEventListener('keydown', onWindowKeyDownCapture, true)
            window.addEventListener('resize', onResize)
            return () => {
              document.removeEventListener('pointerdown', onPointerDown)
              document.removeEventListener('keydown', onKeyDown)
              window.removeEventListener('keydown', onWindowKeyDownCapture, true)
              window.removeEventListener('resize', onResize)
            }
          }, [])

          const setDashboardHover = next => {
            const normalized = next && next.kind === 'cluster' && (!next.ids || next.ids.length === 0) ? null : next
            const current = dashHoverRef.current
            if (!normalized && !current) return
            if (normalized && current && normalized.source === current.source && dashboardHoverSig(normalized) === dashboardHoverSig(current)) return
            dashHoverRef.current = normalized
            setDashboardHoverState(normalized)
          }

          const setHoverFromCluster = (cluster, source) => {
            if (!cluster) return
            if (cluster.members.length === 1) setDashboardHover({ kind: 'memory', id: cluster.members[0].id, source })
            else setDashboardHover({ kind: 'cluster', ids: cluster.memberIds.slice(), source })
          }

          const clearDashSelection = () => {
            dashSelectedRef.current = []
            setDashSelected([])
          }

          const toggleDashSelection = ids => {
            const current = Array.isArray(dashSelectedRef.current) ? dashSelectedRef.current : []
            const next = toggleDashboardSelection(current, ids)
            dashSelectedRef.current = next
            setDashSelected(next)
          }

          const clearDashboardAll = () => {
            dashKbPosRef.current = null
            dashSelectedRef.current = []
            setDashSelected([])
            setDashboardHover(null)
          }

          function formatDuration(ms) {
            if (!Number.isFinite(ms)) return ''
            const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
            const days = Math.floor(totalSeconds / 86400)
            const hours = Math.floor((totalSeconds % 86400) / 3600)
            const minutes = Math.floor((totalSeconds % 3600) / 60)
            const seconds = totalSeconds % 60
            if (days > 0) return `${days}${t('unitDay')} ${hours}${t('unitHour')}`
            if (hours > 0) return `${hours}${t('unitHour')} ${minutes}${t('unitMinute')}`
            if (minutes > 0) return `${minutes}${t('unitMinute')} ${seconds}${t('unitSecond')}`
            return `${seconds}${t('unitSecond')}`
          }

          function dashboardTypeName(type) {
            if (type === 'project') return t('typeProject')
            if (type === 'reference') return t('typeReference')
            if (type === 'feedback') return t('typeFeedback')
            return t('dashboardTypeOther')
          }

          function formatRelative(updatedAt) {
            const ms = Date.parse(updatedAt)
            const parts = dashboardRelativeParts(Number.isFinite(ms) ? ms : Date.now(), Date.now())
            if (!parts) return ''
            if (parts.unit === 'justNow') return t('dashboardJustNow')
            if (parts.unit === 'minute') return tf('dashboardRelativeMinute', { count: parts.count })
            if (parts.unit === 'hour') return tf('dashboardRelativeHour', { count: parts.count })
            return tf('dashboardRelativeDay', { count: parts.count })
          }

          function renderDashboard() {
            const data = dashboard
            const selectedProject = data && Array.isArray(data.workspaces) && data.workspaces.length > 0 ? data.workspaces[0] : null
            const retention = (data && data.retention) || apiMeta.retention || {}
            const cycleDays = Number(retention.memoryCycleDays) || DEFAULT_MEMORY_CYCLE_DAYS
            const verificationSeconds = Number(retention.verificationCycleSeconds) || 0
            const fraction = normalizeReviewBack(retention.reviewBackFraction)
            const fractionLabel = fraction === 1 / 8 ? t('retentionReviewEighth') : fraction === 1 / 3 ? t('retentionReviewThird') : t('retentionReviewQuarter')
            const cycleMs = Number(retention.effectiveCycleMs) || (verificationSeconds > 0 ? verificationSeconds * 1000 : cycleDays * 86400000)
            const hero = h('section', { className: 'dshm-dash-hero' },
                h('div', { className: 'dshm-dash-hero-glow', 'aria-hidden': 'true' }),
                h('div', { className: 'dshm-dash-hero-head' },
                  h('div', null,
                    h('span', { className: 'dshm-dash-kicker' },
                      h('span', { className: 'dshm-dash-live', 'aria-hidden': 'true' }),
                      t('dashboardLive'),
                    ),
                    h('h3', { className: 'dshm-dash-title' }, t('dashboardTitle')),
                    h('p', { className: 'dshm-dash-sub' }, t('dashboardSubtitle')),
                  ),
                  h('button', {
                    type: 'button',
                    className: 'dshm-dash-refresh' + (dashboardLoading ? ' is-loading' : ''),
                    disabled: dashboardLoading || dashboardWorkspaceId === '',
                    onClick: () => setDashboardTick(value => value + 1),
                  },
                    h('span', { className: 'dshm-dash-refresh-icon', 'aria-hidden': 'true' }, '⟳'),
                    t('dashboardRefresh'),
                  ),
                ),
                h('div', { className: 'dshm-dash-toolbar' },
                  h('label', { className: 'dshm-dash-workspace-label', htmlFor: 'dshm-dash-workspace' }, t('dashboardWorkspaceLabel')),
                  h(WorkspacePicker, {
                    id: 'dshm-dash-workspace',
                    className: 'dshm-dash-workspace-picker',
                    items: workspaces,
                    value: dashboardWorkspaceId,
                    disabled: wsLoading || workspaces.length === 0,
                    placeholder: t('dashboardWorkspaceSelect'),
                    ariaLabel: t('dashboardWorkspaceLabel'),
                    toggleLabel: t('workspacePickerToggle'),
                    emptyLabel: t('dashboardNoWorkspaces'),
                    noMatchLabel: t('pickerNoMatch'),
                    onChange: nextId => {
                      if (nextId === dashboardWorkspaceId) return
                      dashKbPosRef.current = null
                      dashHoverRef.current = null
                      setDashboardHoverState(null)
                      setDashSelected([])
                      setDashEnter(true)
                      setDashboard(null)
                      setDashboardError('')
                      setDashboardWorkspaceId(nextId)
                    },
                  }),
                  data && data.generatedAt && h('div', { className: 'dshm-dash-meta' },
                    verificationSeconds > 0
                      ? tf('dashboardVerificationLegend', { seconds: verificationSeconds, fraction: fractionLabel })
                      : tf('dashboardCycleLegend', { days: cycleDays, fraction: fractionLabel }),
                    h('br'),
                    tf('dashboardUpdated', { time: formatTime(data.generatedAt) }),
                    ' · ',
                    tf('dashboardAutoRefresh', { seconds: dashRemain }),
                  ),
                ),
            )

            if (!selectedProject) {
              return h('div', { className: 'dshm-dash' },
                hero,
                !dashboardWorkspaceId
                  ? h('div', { className: 'dshm-dash-empty' },
                      h('span', { className: 'dshm-dash-empty-icon' }, '◌'),
                      workspaces.length === 0 ? t('dashboardNoWorkspaces') : t('dashboardEmptyPrompt'),
                    )
                  : dashboardError
                    ? h('div', { className: 'dshm-dash-error' }, dashboardError)
                    : dashboard && !selectedProject
                      ? h('div', { className: 'dshm-dash-empty' },
                          h('span', { className: 'dshm-dash-empty-icon' }, '◌'),
                          t('dashboardNoProjects'),
                        )
                      : h('div', { className: 'dshm-dash-loading' },
                          h('span', { className: 'dshm-dash-loading-spinner', 'aria-hidden': 'true' }),
                          t('dashboardLoading'),
                        ),
              )
            }

            const memories = Array.isArray(selectedProject.memories) ? selectedProject.memories : []
            const stats = selectedProject.stats || {}
            const totalActive = Number(stats.activeCount !== undefined ? stats.activeCount : memories.length)
            const totalPinned = Number(stats.pinnedCount !== undefined ? stats.pinnedCount : memories.filter(memory => memory.pinned === true).length)
            const archivedCount = Number(stats.archivedCount) || 0
            const decaying = memories.filter(memory => memory.pinned !== true)
            const averageWeight = selectedProject.averageWeight !== undefined && selectedProject.averageWeight !== null
              ? Number(selectedProject.averageWeight)
              : (decaying.length > 0 ? decaying.reduce((sum, memory) => sum + (Number(memory.weight) || 0), 0) / decaying.length : null)
            const clusters = buildDashboardClusters(memories)
            const hover = dashboardHover
            const hoverCluster = dashboardClusterForHover(clusters, hover)
            const hoverIds = []
            if (hover && hover.kind === 'memory') hoverIds.push(hover.id)
            else if (hover && hover.kind === 'cluster') hover.ids.forEach(id => hoverIds.push(id))
            if (hoverCluster) hoverCluster.memberIds.forEach(id => { if (!hoverIds.includes(id)) hoverIds.push(id) })
            const selectedIds = Array.isArray(dashSelected) ? dashSelected : []
            const selectedSet = new Set(selectedIds)
            const selectedClusters = clusters.filter(cluster => cluster.memberIds.some(id => selectedSet.has(id)))
            const visible = visibleDashboardMemories(memories, { search: dashSearch, typeFilter: dashType, pinnedOnly: dashPinned, sort: dashSort })
            const hasOtherType = memories.some(memory => !DASH_KNOWN_TYPES.includes(memory.type))
            const hasFilter = String(dashSearch || '').trim() !== '' || dashType !== 'all' || dashPinned
            const plotWidth = DASH_GEOMETRY.plotRight - DASH_GEOMETRY.plotLeft
            const plotHeight = DASH_GEOMETRY.plotBottom - DASH_GEOMETRY.plotTop
            const curvePoints = []
            for (let index = 0; index <= 64; index += 1) {
              const position = index / 64
              curvePoints.push(`${(DASH_GEOMETRY.plotLeft + position * plotWidth).toFixed(2)},${(DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(position)) * plotHeight).toFixed(2)}`)
            }
            const clusterRadius = cluster => cluster.members.length > 1 ? 8 : cluster.members.every(memory => memory.pinned === true) ? 7 : 5.5
            const clusterColor = cluster => cluster.members.length > 1
              ? '#a5b4fc'
              : (DASHBOARD_TYPE_COLORS[cluster.members[0].type] || DASHBOARD_TYPE_COLORS.other)
            const badgeWidth = count => Math.max(24, 16 + String(count).length * 7)

            const findClusterAtEvent = event => {
              const svg = event && event.currentTarget
              if (!svg || typeof svg.getBoundingClientRect !== 'function') return null
              const rect = svg.getBoundingClientRect()
              if (!rect || !rect.width || !rect.height) return null
              const point = { x: ((event.clientX - rect.left) / rect.width) * DASH_GEOMETRY.width, y: ((event.clientY - rect.top) / rect.height) * DASH_GEOMETRY.height }
              return findDashboardCluster(clusters, point, rect.width / DASH_GEOMETRY.width)
            }

            const handlePointerMove = event => {
              if (!event || event.pointerType === 'touch') return
              const cluster = findClusterAtEvent(event)
              if (cluster) {
                setHoverFromCluster(cluster, 'chart')
                return
              }
              const rect = event.currentTarget.getBoundingClientRect()
              const point = { x: ((event.clientX - rect.left) / rect.width) * DASH_GEOMETRY.width }
              const position = Math.min(1, Math.max(0, (point.x - DASH_GEOMETRY.plotLeft) / plotWidth))
              setDashboardHover({ kind: 'curve', position, weight: dashboardCurveWeight(position), source: 'chart' })
            }

            const handlePointerLeave = event => {
              if (event && event.pointerType === 'touch') return
              const current = dashHoverRef.current
              if (current && current.source !== 'keyboard') setDashboardHover(null)
            }

            const handleChartClick = event => {
              const cluster = findClusterAtEvent(event)
              if (cluster) toggleDashSelection(cluster.memberIds)
              else clearDashSelection()
            }

            const handleChartFocus = () => {
              if (dashHoverRef.current || clusters.length === 0) return
              dashKbPosRef.current = clusters[0].position
              setHoverFromCluster(clusters[0], 'keyboard')
            }

            const handleChartBlur = () => {
              dashKbPosRef.current = null
              const current = dashHoverRef.current
              if (current && current.source === 'keyboard') setDashboardHover(null)
            }

            const snapKeyboardHover = position => {
              const x = DASH_GEOMETRY.plotLeft + position * plotWidth
              let nearest = null
              let nearestDistance = Infinity
              clusters.forEach(cluster => {
                const distance = Math.abs(cluster.x - x)
                if (distance < nearestDistance) {
                  nearest = cluster
                  nearestDistance = distance
                }
              })
              if (nearest && nearestDistance <= DASH_GEOMETRY.kbSnap) {
                dashKbPosRef.current = nearest.position
                setHoverFromCluster(nearest, 'keyboard')
              } else {
                setDashboardHover({ kind: 'curve', position, weight: dashboardCurveWeight(position), source: 'keyboard' })
              }
            }

            const handleChartKeyDown = event => {
              const key = event.key
              const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' ', 'Escape']
              if (!handled.includes(key)) return
              event.preventDefault()
              event.stopPropagation()
              if (key === 'Escape') {
                clearDashboardAll()
                return
              }
              if (key === 'Enter' || key === ' ') {
                const current = dashHoverRef.current
                if (!current) return
                if (current.kind === 'memory') toggleDashSelection([current.id])
                else if (current.kind === 'cluster') toggleDashSelection(current.ids)
                return
              }
              if (clusters.length === 0) return
              let position = dashKbPosRef.current
              if (position === null || position === undefined) {
                const current = dashHoverRef.current
                const currentCluster = dashboardClusterForHover(clusters, current)
                if (currentCluster) position = currentCluster.position
                else if (current && current.kind === 'curve') position = current.position
                else position = 0
              }
              if (key === 'ArrowLeft' || key === 'ArrowRight') {
                const step = event.shiftKey ? 0.05 : 0.01
                position = Math.min(1, Math.max(0, position + (key === 'ArrowRight' ? step : -step)))
                dashKbPosRef.current = position
                snapKeyboardHover(position)
              } else if (key === 'ArrowUp' || key === 'ArrowDown') {
                const eps = 0.0008
                const direction = key === 'ArrowDown' ? 1 : -1
                let target
                if (direction > 0) {
                  target = clusters.find(cluster => cluster.position > position + eps) || clusters[clusters.length - 1]
                } else {
                  const reversed = clusters.slice().reverse()
                  target = reversed.find(cluster => cluster.position < position - eps) || clusters[0]
                }
                dashKbPosRef.current = target.position
                setHoverFromCluster(target, 'keyboard')
              } else if (key === 'Home') {
                const first = clusters[0]
                dashKbPosRef.current = first.position
                setHoverFromCluster(first, 'keyboard')
              } else if (key === 'End') {
                const last = clusters[clusters.length - 1]
                dashKbPosRef.current = last.position
                setHoverFromCluster(last, 'keyboard')
              }
            }

            const wrapEl = dashWrapRef.current
            const wrapWidth = wrapEl && wrapEl.clientWidth ? wrapEl.clientWidth : DASH_GEOMETRY.width
            const scale = wrapWidth / DASH_GEOMETRY.width
            let tip = null
            const tipStyle = {}
            let arrow = null
            if (hover && hover.kind === 'curve') {
              const anchor = {
                x: (DASH_GEOMETRY.plotLeft + hover.position * plotWidth) * scale,
                y: (DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(hover.position)) * plotHeight) * scale,
              }
              const estW = 180
              const estH = 66
              const below = anchor.y - estH - 14 < 4
              const left = Math.min(Math.max(anchor.x - estW / 2, 6), Math.max(6, wrapWidth - estW - 6))
              tipStyle.left = Math.round(left)
              tipStyle.top = Math.round(below ? anchor.y + 16 : Math.max(4, anchor.y - estH - 14))
              tip = h('div', { key: 'tip-curve', ref: dashTooltipRef, className: 'dshm-dash-tip', role: 'status', style: tipStyle },
                h('div', { className: 'dshm-dash-tip-time' }, tf('dashboardHoverTime', { time: formatDuration(hover.position * cycleMs) })),
                h('div', { className: 'dshm-dash-tip-weight' }, tf('dashboardHoverWeight', { percent: Math.round(dashboardCurveWeight(hover.position) * 100) })),
              )
            } else if (hover && hoverCluster && hover.source !== 'list') {
              const anchor = { x: hoverCluster.x * scale, y: hoverCluster.y * scale }
              const multi = hoverCluster.members.length > 1
              const estW = multi ? 260 : 244
              const estH = multi ? 66 + Math.min(hoverCluster.members.length, DASHBOARD_TIP_MEMBERS) * 24 + (hoverCluster.members.length > DASHBOARD_TIP_MEMBERS ? 20 : 0) : 158
              const below = anchor.y - estH - 14 < 4
              const left = Math.min(Math.max(anchor.x - estW / 2, 6), Math.max(6, wrapWidth - estW - 6))
              tipStyle.left = Math.round(left)
              tipStyle.top = Math.round(below ? anchor.y + 16 : Math.max(4, anchor.y - estH - 14))
              arrow = { left: Math.round(Math.min(Math.max(anchor.x - left - 5, 8), Math.max(8, estW - 18))), below }
              const arrowNode = h('span', { key: 'tip-arrow', className: 'dshm-dash-arrow ' + (below ? 'dshm-dash-arrow--up' : 'dshm-dash-arrow--down'), style: below ? { left: arrow.left, top: -10 } : { left: arrow.left, bottom: -10 } })
              if (multi) {
                tip = h('div', { key: 'tip-cluster', ref: dashTooltipRef, className: 'dshm-dash-tip dshm-dash-tip--rich', role: 'status', style: tipStyle },
                  arrowNode,
                  h('div', { className: 'dshm-dash-tip-title' },
                    h('span', { className: 'dshm-dash-tip-title-dot', 'aria-hidden': 'true' }),
                    h('span', null, tf('dashboardClusterTitle', { count: hoverCluster.members.length })),
                  ),
                  hoverCluster.members.slice(0, DASHBOARD_TIP_MEMBERS).map(memory => {
                    const color = DASHBOARD_TYPE_COLORS[memory.type] || DASHBOARD_TYPE_COLORS.other
                    return h('div', { key: memory.id, className: 'dshm-dash-tip-row' },
                      h('span', { className: 'dshm-dash-tip-row-dot', style: { background: color, color }, 'aria-hidden': 'true' }),
                      h('span', { className: 'dshm-dash-tip-row-title' }, dashboardMemoryTitle(memory)),
                      h('span', { className: 'dshm-dash-tip-row-val' }, memory.pinned === true ? t('dashboardPinnedShort') : `${Math.round((Number(memory.weight) || 0) * 100)}%`),
                    )
                  }),
                  hoverCluster.members.length > DASHBOARD_TIP_MEMBERS && h('div', { className: 'dshm-dash-tip-more' }, tf('dashboardClusterMore', { count: hoverCluster.members.length - DASHBOARD_TIP_MEMBERS })),
                  h('div', { className: 'dshm-dash-tip-foot' }, tf('dashboardClusterFoot', { count: hoverCluster.members.length })),
                )
              } else {
                const memory = hoverCluster.members[0]
                const percent = Math.round((Number(memory.weight) || 0) * 100)
                const color = DASHBOARD_TYPE_COLORS[memory.type] || DASHBOARD_TYPE_COLORS.other
                tip = h('div', { key: 'tip-memory', ref: dashTooltipRef, className: 'dshm-dash-tip dshm-dash-tip--rich', role: 'status', style: tipStyle },
                  arrowNode,
                  h('div', { className: 'dshm-dash-tip-title' },
                    h('span', { className: 'dshm-dash-tip-row-dot', style: { background: color, color }, 'aria-hidden': 'true' }),
                    h('span', null, dashboardMemoryTitle(memory)),
                  ),
                  h('div', { className: 'dshm-dash-tip-tags' },
                    h('span', { className: 'dshm-dash-chip' }, dashboardTypeName(memory.type)),
                    memory.pinned === true && h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned' }, t('dashboardPinned')),
                  ),
                  h('div', { className: 'dshm-dash-tip-line' }, h('span', { className: 'dshm-dash-tip-label' }, t('dashboardTipWeight')), h('span', { className: 'dshm-dash-tip-value' }, `${percent}%`)),
                  h('div', { className: 'dshm-dash-tip-line' }, h('span', { className: 'dshm-dash-tip-label' }, t('dashboardTipRemaining')), h('span', { className: 'dshm-dash-tip-value' }, memory.pinned === true ? t('dashboardNeverForget') : formatDuration(Number(memory.remainingMs)))),
                  h('div', { className: 'dshm-dash-tip-line' }, h('span', { className: 'dshm-dash-tip-label' }, t('dashboardTipUpdated')), h('span', { className: 'dshm-dash-tip-value' }, formatRelative(memory.updatedAt))),
                  h('div', { className: 'dshm-dash-tip-foot' }, tf('dashboardTipPosition', { time: formatDuration((Number(memory.position) || 0) * cycleMs), percent: ((Number(memory.position) || 0) * 100).toFixed(1) })),
                )
              }
            }

            const xTicks = [0, 0.25, 0.5, 0.75, 1].map(position => {
              const x = DASH_GEOMETRY.plotLeft + position * plotWidth
              return h('text', {
                key: `xtick-${position}`,
                x,
                y: DASH_GEOMETRY.plotBottom + 20,
                textAnchor: position === 0 ? 'start' : position === 1 ? 'end' : 'middle',
                fontSize: 10.5,
                fill: '#94a3b8',
              }, formatDuration(position * cycleMs))
            })

            const gridLines = [0, 0.25, 0.5, 0.75, 1].map(weight => {
              const y = DASH_GEOMETRY.plotTop + (1 - weight) * plotHeight
              return h('line', {
                key: `grid-${weight}`,
                x1: DASH_GEOMETRY.plotLeft,
                x2: DASH_GEOMETRY.plotRight,
                y1: y,
                y2: y,
                stroke: weight === 0 ? 'rgba(148,163,184,.30)' : 'rgba(148,163,184,.14)',
                strokeWidth: 1,
                strokeDasharray: weight === 0 || weight === 1 ? undefined : '4 5',
              })
            })

            const yLabels = [1, 0.5, 0].map(weight => {
              const y = DASH_GEOMETRY.plotTop + (1 - weight) * plotHeight + 4
              return h('text', {
                key: `ylabel-${weight}`,
                x: 4,
                y,
                fontSize: 10.5,
                fill: '#94a3b8',
              }, `${Math.round(weight * 100)}%`)
            })

            const chart = h('div', { className: 'dshm-dash-chart-wrap', ref: dashWrapRef },
              h('svg', {
                viewBox: `0 0 ${DASH_GEOMETRY.width} ${DASH_GEOMETRY.height}`,
                className: 'dshm-dash-chart',
                ref: dashChartRef,
                role: 'group',
                tabIndex: 0,
                'aria-label': t('dashboardCurveAria'),
                onPointerMove: handlePointerMove,
                onPointerLeave: handlePointerLeave,
                onClick: handleChartClick,
                onFocus: handleChartFocus,
                onBlur: handleChartBlur,
                onKeyDown: handleChartKeyDown,
              },
                h('defs', null,
                  h('linearGradient', { id: 'dshmDashStroke', x1: '0', y1: '0', x2: '1', y2: '0' },
                    h('stop', { offset: '0%', stopColor: '#818cf8' }),
                    h('stop', { offset: '50%', stopColor: '#22d3ee' }),
                    h('stop', { offset: '100%', stopColor: '#34d399' }),
                  ),
                  h('linearGradient', { id: 'dshmDashFill', x1: '0', y1: '0', x2: '0', y2: '1' },
                    h('stop', { offset: '0%', stopColor: '#6366f1', stopOpacity: 0.34 }),
                    h('stop', { offset: '100%', stopColor: '#06b6d4', stopOpacity: 0.02 }),
                  ),
                ),
                h('g', null, gridLines),
                h('polygon', {
                  points: `${DASH_GEOMETRY.plotLeft},${DASH_GEOMETRY.plotBottom} ${curvePoints.join(' ')} ${DASH_GEOMETRY.plotRight},${DASH_GEOMETRY.plotBottom}`,
                  fill: 'url(#dshmDashFill)',
                }),
                h('polyline', {
                  points: curvePoints.join(' '),
                  className: 'dshm-dash-curve-line' + (dashEnter ? ' anim' : ''),
                  stroke: 'url(#dshmDashStroke)',
                }),
                h('g', null, yLabels),
                h('g', null, xTicks),
                h('text', {
                  x: DASH_GEOMETRY.plotLeft,
                  y: DASH_GEOMETRY.height - 10,
                  fontSize: 11,
                  fill: '#64748b',
                }, t('dashboardCurveStart')),
                h('text', {
                  x: DASH_GEOMETRY.plotRight,
                  y: DASH_GEOMETRY.height - 10,
                  fontSize: 11,
                  fill: '#64748b',
                  textAnchor: 'end',
                }, t('dashboardCurveEnd')),
                h('g', null, clusters.map(cluster => {
                  const multi = cluster.members.length > 1
                  const pinned = !multi && cluster.members.every(memory => memory.pinned === true)
                  const radius = clusterRadius(cluster)
                  const color = clusterColor(cluster)
                  const isHover = hoverCluster !== null && hoverCluster.id === cluster.id && hover !== null && hover.source !== 'list'
                  const isSelected = selectedClusters.some(candidate => candidate.id === cluster.id)
                  return h('g', {
                    key: cluster.id,
                    className: 'dshm-dash-cluster' + (multi ? ' is-multi' : '') + (isHover ? ' is-hover' : '') + (isSelected ? ' is-selected' : ''),
                    style: { '--dshm-accent': color },
                  },
                    pinned && h('circle', {
                      cx: cluster.x.toFixed(2),
                      cy: cluster.y.toFixed(2),
                      r: 11,
                      fill: 'none',
                      stroke: 'rgba(251,191,36,.5)',
                      strokeWidth: 1.2,
                    }),
                    h('circle', {
                      cx: cluster.x.toFixed(2),
                      cy: cluster.y.toFixed(2),
                      r: radius,
                      fill: color,
                      stroke: 'rgba(8,15,30,.92)',
                      strokeWidth: 1.5,
                      className: 'dshm-dash-dot' + (dashEnter ? ' anim' : ''),
                    }),
                    multi && h('g', {
                      className: 'dshm-dash-cluster-badge',
                      transform: `translate(${(cluster.x + 6).toFixed(2)},${(cluster.y - 24).toFixed(2)})`,
                    },
                      h('rect', { width: badgeWidth(cluster.members.length), height: 15, rx: 7.5 }),
                      h('text', { x: badgeWidth(cluster.members.length) / 2, y: 10.5 }, `×${cluster.members.length}`),
                    ),
                  )
                })),
                selectedClusters.length > 0 && h('g', { 'pointer-events': 'none' }, selectedClusters.map(cluster => h('circle', {
                  key: `sel-${cluster.id}`,
                  cx: cluster.x.toFixed(2),
                  cy: cluster.y.toFixed(2),
                  r: clusterRadius(cluster) + 6.5,
                  className: 'dshm-dash-sel-ring',
                  fill: 'rgba(99,102,241,.10)',
                  stroke: 'rgba(165,180,252,.95)',
                  strokeWidth: 1.6,
                }))),
                hover && hover.kind === 'curve' && h('g', { 'pointer-events': 'none', key: 'hover-curve' },
                  h('line', {
                    x1: (DASH_GEOMETRY.plotLeft + hover.position * plotWidth).toFixed(2),
                    x2: (DASH_GEOMETRY.plotLeft + hover.position * plotWidth).toFixed(2),
                    y1: DASH_GEOMETRY.plotTop,
                    y2: DASH_GEOMETRY.plotBottom,
                    className: 'dshm-dash-hover-line',
                  }),
                  h('line', {
                    x1: DASH_GEOMETRY.plotLeft,
                    x2: (DASH_GEOMETRY.plotLeft + hover.position * plotWidth).toFixed(2),
                    y1: (DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(hover.position)) * plotHeight).toFixed(2),
                    y2: (DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(hover.position)) * plotHeight).toFixed(2),
                    className: 'dshm-dash-hover-line',
                  }),
                  h('circle', {
                    cx: (DASH_GEOMETRY.plotLeft + hover.position * plotWidth).toFixed(2),
                    cy: (DASH_GEOMETRY.plotTop + (1 - dashboardCurveWeight(hover.position)) * plotHeight).toFixed(2),
                    r: 5,
                    fill: '#ecfeff',
                    stroke: '#22d3ee',
                    strokeWidth: 2,
                    className: 'dshm-dash-hover-dot',
                  }),
                ),
                hover && hover.kind !== 'curve' && hoverCluster && h('g', { 'pointer-events': 'none', key: 'hover-cluster' },
                  h('circle', {
                    cx: hoverCluster.x.toFixed(2),
                    cy: hoverCluster.y.toFixed(2),
                    r: clusterRadius(hoverCluster) + 5.5,
                    className: 'dshm-dash-hover-ring',
                    fill: 'rgba(34,211,238,.10)',
                    stroke: 'rgba(103,232,249,.9)',
                    strokeWidth: 1.6,
                  }),
                  hover.source !== 'list' && h('g', null,
                    h('line', {
                      x1: hoverCluster.x.toFixed(2),
                      x2: hoverCluster.x.toFixed(2),
                      y1: DASH_GEOMETRY.plotTop,
                      y2: DASH_GEOMETRY.plotBottom,
                      className: 'dshm-dash-hover-line',
                    }),
                    h('line', {
                      x1: DASH_GEOMETRY.plotLeft,
                      x2: hoverCluster.x.toFixed(2),
                      y1: hoverCluster.y.toFixed(2),
                      y2: hoverCluster.y.toFixed(2),
                      className: 'dshm-dash-hover-line',
                    }),
                  ),
                ),
              ),
              tip,
            )

            const typeChips = ['all', 'project', 'reference', 'feedback'].concat(hasOtherType ? ['other'] : [])
            const chipLabel = type => type === 'all' ? t('dashboardFilterAll') : dashboardTypeName(type)

            const statCard = (label, value, tone) => h('div', { className: `dshm-dash-stat dshm-dash-stat--${tone}` },
              h('div', { className: 'dshm-dash-stat-value' }, value),
              h('div', { className: 'dshm-dash-stat-label' }, label),
            )

            const legendDot = (color, label) => h('span', { className: 'dshm-dash-legend-item', key: label },
              h('span', { className: 'dshm-dash-legend-dot', style: { background: color, color }, 'aria-hidden': 'true' }),
              label,
            )

            const selectionBar = selectedIds.length > 0 && h('div', { className: 'dshm-dash-selbar' },
              h('span', { className: 'dshm-dash-selbar-text' },
                h('span', { className: 'dshm-dash-selbar-dot', 'aria-hidden': 'true' }),
                selectedIds.length === 1
                  ? tf('dashboardSelectedOne', { title: (memories.find(memory => memory.id === selectedIds[0]) || { title: selectedIds[0] }).title })
                  : tf('dashboardSelectedMany', { count: selectedIds.length }),
                h('span', null, t('dashboardSelectionHint')),
              ),
              h('button', { type: 'button', className: 'dshm-dash-selbar-cancel', onClick: clearDashSelection }, t('dashboardSelectionCancel')),
            )

            return h('div', { className: 'dshm-dash' },
              hero,
              dashboardError && h('div', { className: 'dshm-dash-error' }, dashboardError),
              h('div', { className: 'dshm-dash-stats' },
                statCard(t('dashboardSummaryActive'), totalActive, 'violet'),
                statCard(t('dashboardSummaryAverage'), averageWeight === null ? '—' : `${Math.round(averageWeight * 100)}%`, 'cyan'),
                statCard(t('dashboardSummaryPinned'), totalPinned, 'amber'),
                statCard(t('dashboardSummaryArchived'), archivedCount, 'emerald'),
              ),
              h('div', { className: 'dshm-dash-grid' },
                h('section', { className: 'dshm-dash-panel' },
                  h('div', { className: 'dshm-dash-panel-head' },
                    h('h4', { className: 'dshm-dash-panel-title' }, t('dashboardCurveHeading')),
                    h('span', { className: 'dshm-dash-chip' },
                      tf('dashboardCounts', {
                        active: totalActive,
                        archived: archivedCount,
                        pinned: totalPinned,
                        avg: averageWeight === null ? '—' : `${Math.round(averageWeight * 100)}%`,
                      }),
                    ),
                  ),
                  chart,
                  selectionBar,
                  h('p', { className: 'dshm-dash-note' }, t('dashboardCurveNote')),
                  h('div', { className: 'dshm-dash-legend' },
                    h('span', { className: 'dshm-dash-chip' }, dashboardTypeName('project')),
                    h('span', { className: 'dshm-dash-chip' }, dashboardTypeName('reference')),
                    h('span', { className: 'dshm-dash-chip' }, dashboardTypeName('feedback')),
                    h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned' }, t('dashboardPinned')),
                  ),
                ),
                h('section', { className: 'dshm-dash-panel' },
                  h('div', { className: 'dshm-dash-project' },
                    h('span', { className: 'dshm-dash-project-name' }, workspaceDisplayName(selectedProject)),
                    selectedProject.path && h('span', { className: 'dshm-dash-project-path' }, selectedProject.path),
                  ),
                  h('div', { className: 'dshm-dash-list-head' },
                    h('h4', { className: 'dshm-dash-panel-title' }, tf('dashboardListHeading', { count: totalActive })),
                    h('span', { className: 'dshm-dash-chip dshm-dash-chip--small' },
                      tf('dashboardCounts', {
                        active: totalActive,
                        archived: archivedCount,
                        pinned: totalPinned,
                        avg: averageWeight === null ? '—' : `${Math.round(averageWeight * 100)}%`,
                      }),
                    ),
                  ),
                  h('div', { className: 'dshm-dash-search-row' },
                    h('div', { className: 'dshm-dash-search' },
                      h('span', { className: 'dshm-dash-search-icon', 'aria-hidden': 'true' }, '⌕'),
                      h('input', {
                        type: 'search',
                        className: 'dshm-dash-search-input',
                        value: dashSearch,
                        placeholder: t('dashboardSearchPlaceholder'),
                        'aria-label': t('dashboardSearchPlaceholder'),
                        onChange: event => {
                          setDashSearch(event.target.value)
                          if (dashListRef.current) dashListRef.current.scrollTop = 0
                        },
                      }),
                    ),
                    h(WorkspacePicker, {
                      id: 'dshm-dash-sort',
                      className: 'dshm-dash-sort',
                      items: [
                        { id: 'urgency', title: t('dashboardSortUrgency') },
                        { id: 'weightDesc', title: t('dashboardSortWeight') },
                        { id: 'updated', title: t('dashboardSortUpdated') },
                        { id: 'title', title: t('dashboardSortTitle') },
                      ],
                      value: dashSort,
                      ariaLabel: t('dashboardSortAria'),
                      toggleLabel: t('workspacePickerToggle'),
                      placeholder: t('dashboardSortUrgency'),
                      onChange: nextSort => {
                        setDashSort(nextSort || 'urgency')
                        if (dashListRef.current) dashListRef.current.scrollTop = 0
                      },
                    }),
                  ),
                  h('div', { className: 'dshm-dash-chips' },
                    typeChips.map(type => {
                      const count = type === 'all'
                        ? memories.length
                        : memories.filter(memory => type === 'other' ? !DASH_KNOWN_TYPES.includes(memory.type) : memory.type === type).length
                      return h('button', {
                        key: type,
                        type: 'button',
                        className: 'dshm-dash-chipbtn' + (dashType === type ? ' is-active' : ''),
                        'aria-pressed': dashType === type ? 'true' : 'false',
                        onClick: () => {
                          setDashType(type)
                          if (dashListRef.current) dashListRef.current.scrollTop = 0
                        },
                      }, `${chipLabel(type)} ${count}`)
                    }),
                    h('button', {
                      type: 'button',
                      className: 'dshm-dash-chipbtn dshm-dash-chipbtn--pinned' + (dashPinned ? ' is-active' : ''),
                      'aria-pressed': dashPinned ? 'true' : 'false',
                      onClick: () => {
                        setDashPinned(value => !value)
                        if (dashListRef.current) dashListRef.current.scrollTop = 0
                      },
                    }, `★ ${t('dashboardFilterPinned')}`),
                  ),
                  hasFilter && h('div', { className: 'dshm-dash-filter-info' },
                    h('span', null, tf('dashboardFilterInfo', { visible: visible.length, total: memories.length })),
                    h('button', {
                      type: 'button',
                      className: 'dshm-dash-linkbtn',
                      onClick: () => {
                        setDashSearch('')
                        setDashType('all')
                        setDashPinned(false)
                        if (dashListRef.current) dashListRef.current.scrollTop = 0
                      },
                    }, t('dashboardFilterClear')),
                  ),
                  h('div', { className: 'dshm-dash-memory-list', ref: dashListRef },
                    visible.length === 0
                      ? h('div', { className: 'dshm-dash-empty-list' },
                          memories.length === 0 ? t('dashboardNoMemories') : t('dashboardNoMatch'),
                          memories.length > 0 && hasFilter && h('div', { style: { marginTop: 8 } },
                            h('button', {
                              type: 'button',
                              className: 'dshm-dash-linkbtn',
                              onClick: () => {
                                setDashSearch('')
                                setDashType('all')
                                setDashPinned(false)
                              },
                            }, t('dashboardFilterClear')),
                          ),
                        )
                      : visible.map((memory, index) => {
                          const percent = Math.round((Number(memory.weight) || 0) * 100)
                          const color = DASHBOARD_TYPE_COLORS[memory.type] || DASHBOARD_TYPE_COLORS.other
                          const isSelected = selectedSet.has(memory.id)
                          const isHover = hoverIds.includes(memory.id)
                          return h('div', {
                            key: memory.id,
                            role: 'button',
                            tabIndex: 0,
                            'aria-pressed': isSelected ? 'true' : 'false',
                            className: 'dshm-dash-memory' + (isSelected ? ' is-selected' : '') + (isHover ? ' is-hover' : ''),
                            style: { '--dshm-accent': color, animationDelay: `${Math.min(index, 8) * 0.045}s` },
                            onClick: () => toggleDashSelection([memory.id]),
                            onKeyDown: event => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                toggleDashSelection([memory.id])
                              }
                            },
                            onMouseEnter: () => setDashboardHover({ kind: 'memory', id: memory.id, source: 'list' }),
                            onMouseLeave: () => {
                              const current = dashHoverRef.current
                              if (current && current.source === 'list' && current.kind === 'memory' && current.id === memory.id) setDashboardHover(null)
                            },
                            onFocus: () => setDashboardHover({ kind: 'memory', id: memory.id, source: 'list' }),
                            onBlur: () => {
                              const current = dashHoverRef.current
                              if (current && current.source === 'list' && current.kind === 'memory' && current.id === memory.id) setDashboardHover(null)
                            },
                          },
                            h('div', { className: 'dshm-dash-memory-title-row' },
                              h('span', { className: 'dshm-dash-memory-title' }, memory.title),
                              h('span', { className: 'dshm-dash-chip dshm-dash-chip--small' }, dashboardTypeName(memory.type)),
                              memory.pinned === true && h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned dshm-dash-chip--small' }, t('dashboardPinnedShort')),
                            ),
                            h('div', { className: 'dshm-dash-meter' },
                              h('div', { className: 'dshm-dash-meter-fill', style: { width: `${Math.max(0, Math.min(100, percent))}%` } }),
                            ),
                            h('div', { className: 'dshm-dash-memory-meta' },
                              h('span', { className: 'dshm-dash-weight' }, tf('dashboardWeight', { percent })),
                              memory.pinned === true
                                ? `· ${t('dashboardNeverForget')}`
                                : `· ${tf('dashboardRemaining', { remaining: formatDuration(Number(memory.remainingMs)) })}`,
                            ),
                          )
                        }),
                  ),
                  archivedCount > 0 && h('p', { className: 'dshm-dash-note' }, tf('dashboardArchivedNote', { count: archivedCount })),
                ),
              ),
            )
          }

          return h('div', { style: s.page },
            h('style', null, WORKSPACE_PICKER_CSS + DASHBOARD_CSS),
            h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
              h('div', { style: { flex: '1 1 320px', minWidth: 0 } },
                h('h2', { style: s.title }, t('title')),
                h('p', { style: s.subtitle }, t('subtitle')),
              ),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...(view === 'dashboard' ? s.dashboardButtonActive : {}) },
                  onClick: () => {
                    setCurveHover(null)
                    setView(previous => previous === 'dashboard' ? 'settings' : 'dashboard')
                  },
                }, t(view === 'dashboard' ? 'dashboardBack' : 'dashboardOpen')),
              ),
            ),
            view === 'dashboard'
              ? renderDashboard()
              : h(React.Fragment, null,
            h('div', { style: s.note }, t('localNote')),
            h('div', { style: s.note }, t('boundaryNote')),

            snapshot.status === 'loading' && h('div', { style: s.note }, t('loadingSettings')),
            snapshot.status === 'unavailable' && h('div', { style: s.warn }, t('unavailable')),
            snapshot.status === 'ready' && snapshot.writable === false && h('div', { style: s.warn }, t('readOnly')),

            h('div', { style: s.card },
              h('h3', { style: s.heading }, t('modelHeading')),
              h('p', { style: s.hint }, t('modelNote')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(settings.autoSummarize),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, autoSummarize: event.target.checked })),
                }),
                h('span', {}, t('autoLabel')),
              ),
              h('div', { style: s.hint }, t('autoHint')),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('retentionHeading')),
              h('p', { style: s.hint }, t('retentionHint')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('retentionCycleLabel')),
                h('select', {
                  value: settings.memoryCycleDays,
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, memoryCycleDays: Number(event.target.value) })),
                  style: selectStyle,
                },
                  h('option', { value: 7, style: optionStyle }, t('retentionCycle7')),
                  h('option', { value: 14, style: optionStyle }, t('retentionCycle14')),
                  h('option', { value: 28, style: optionStyle }, t('retentionCycle28')),
                ),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('retentionReviewLabel')),
                h('select', {
                  value: String(settings.reviewBackFraction),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, reviewBackFraction: Number(event.target.value) })),
                  style: selectStyle,
                },
                  REVIEW_BACK_OPTIONS.map(option => h('option', { key: String(option), value: String(option), style: optionStyle },
                    option === 1 / 8 ? t('retentionReviewEighth') : option === 1 / 4 ? t('retentionReviewQuarter') : t('retentionReviewThird'))),
              ),
              ),
              h('div', { style: s.hint }, t('retentionReviewHint')),
              Number(apiMeta.retention?.verificationCycleSeconds) > 0 && h('div', { style: s.warn },
                tf('retentionVerificationActive', { seconds: Number(apiMeta.retention.verificationCycleSeconds) }),
              ),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('embeddingHeading')),
              h('p', { style: s.hint }, t('embeddingNote')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(settings.semanticSearchEnabled),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, semanticSearchEnabled: event.target.checked })),
                }),
                h('span', {}, t('semanticEnabledLabel')),
              ),
              h('div', { style: s.hint }, t('semanticEnabledHint')),
              settings.semanticSearchEnabled && h(React.Fragment, null,
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('semanticModeLabel')),
                  h('select', {
                    value: settings.semanticSearchMode,
                    disabled: settingsDisabled,
                    onChange: event => setSettings(previous => ({ ...previous, semanticSearchMode: event.target.value })),
                    style: selectStyle,
                  },
                    h('option', { value: 'session-model', style: optionStyle }, t('semanticModeSession')),
                    h('option', { value: 'custom-api', style: optionStyle }, t('semanticModeCustom')),
                  ),
                ),
                h('div', { style: s.hint },
                  settings.semanticSearchMode === 'custom-api'
                    ? t('semanticCustomHint')
                    : t('semanticSessionHint')),
              ),
              customApiFields && h(React.Fragment, null,
                h('div', { style: s.row },
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embBaseUrlLabel')),
                    h('input', {
                      type: 'text',
                      value: settings.embeddingBaseUrl,
                      placeholder: 'https://api.openai.com/v1',
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingBaseUrl: event.target.value })),
                      style: s.input,
                    }),
                  ),
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embModelLabel')),
                    h('input', {
                      type: 'text',
                      value: settings.embeddingModel,
                      placeholder: 'text-embedding-3-small',
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingModel: event.target.value })),
                      style: s.input,
                    }),
                  ),
                ),
                h('div', { style: s.hint }, tf('embBaseUrlHint', {
                  baseUrl: String(settings.embeddingBaseUrl || '').trim().replace(/\/+$/, '') || 'https://api.openai.com/v1',
                })),
                h('div', { style: s.hint }, t('embModelHint')),
                h('div', { style: s.row },
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embTimeoutLabel')),
                    h('input', {
                      type: 'number',
                      min: 1000,
                      max: 120000,
                      step: 1000,
                      value: settings.embeddingTimeoutMs,
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingTimeoutMs: event.target.value })),
                      style: { ...s.input, maxWidth: 200 },
                    }),
                  ),
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embKeyLabel')),
                    h('input', {
                      type: 'password',
                      value: apiKey,
                      autoComplete: 'off',
                      placeholder: apiKeyConfigured ? t('embKeyPlaceholderConfigured') : t('embKeyPlaceholderNew'),
                      disabled: settingsDisabled,
                      onChange: event => {
                        setApiKey(event.target.value)
                        if (event.target.value) setClearApiKey(false)
                      },
                      style: s.input,
                    }),
                  ),
                ),
                h('div', { style: s.hint }, t('embTimeoutHint')),
                h('div', { style: s.hint }, t('embKeyHint')),
                apiKeyConfigured && h('label', { style: s.checkRow },
                  h('input', {
                    type: 'checkbox',
                    checked: clearApiKey,
                    disabled: settingsDisabled,
                    onChange: event => {
                      const checked = event.target.checked
                      setClearApiKey(checked)
                      if (checked) setApiKey('')
                    },
                  }),
                  h('span', {}, t('embClearKey')),
                ),
              ),

              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: settingsDisabled ? 0.55 : 1 },
                  disabled: settingsDisabled,
                  onClick: saveSettings,
                }, saving ? '…' : t('save')),
              ),
            ),
            (settingsNotice || settingsError) && h('div', {
              role: 'status',
              style: settingsError ? s.error : s.notice,
            }, settingsError || settingsNotice),

            renderMemoryBrowser(),
            (actionNotice || actionError) && h('div', {
              role: 'status',
              style: actionError ? { ...s.error, marginTop: 4, padding: '8px 4px' } : { ...s.notice, marginTop: 4, padding: '8px 4px' },
            }, actionError || actionNotice),
            renderTransfer(),
              ),
          )
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-memory',
          order: 60,
          label: () => t('nav'),
        }, MemorySettings))
      },
    }
  },
})
