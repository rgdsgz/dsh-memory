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
    const DEFAULT_RECALL_WEIGHTING = 0.25
    const RECALL_WEIGHTING_OPTIONS = [0, 0.15, 0.25, 0.5]
    const DEFAULT_TIMEOUT_MS = 20000
    const normalizeReviewBack = value => {
      const numeric = Number(value)
      return REVIEW_BACK_OPTIONS.find(option => Math.abs(option - numeric) < 1e-9) ?? DEFAULT_REVIEW_BACK
    }
    const normalizeRecallWeighting = value => {
      const numeric = Number(value)
      return RECALL_WEIGHTING_OPTIONS.find(option => Math.abs(option - numeric) < 1e-9) ?? DEFAULT_RECALL_WEIGHTING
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
      memoryListWindow: {
        height: 480, maxHeight: 480, width: '100%', overflowY: 'auto', overflowX: 'hidden',
        overscrollBehavior: 'contain', marginTop: 6, padding: '2px 10px 10px',
        border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8,
        background: 'rgba(128,128,128,0.03)', boxSizing: 'border-box',
        scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.45) transparent',
      },
      archiveBatchBar: {
        marginTop: 10, padding: '8px 10px', border: '1px dashed rgba(128,128,128,0.4)',
        borderRadius: 8, background: 'rgba(128,128,128,0.06)',
        display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between',
      },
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

    // Dashboard interaction model: geometry, helpers and pure filters shared by
    // the dashboard UI and the unit tests.
    const DASHBOARD_TYPE_COLORS = { project: '#818cf8', reference: '#34d399', feedback: '#fbbf24', other: '#94a3b8' }
    // Width 840 keeps the right-hand arm captions and outermost node labels
    // inside the viewBox (rmax 310 + label extent) while staying centered.
    // zigzag is the perpendicular offset (px) that alternating memories on an
    // arm sit left/right of the arm axis, so an arm is drawn as a polyline
    // (折线) instead of every memory sitting on one straight radial line.
    const DASH_TOPO = { width: 840, height: 700, cx: 420, cy: 350, r0: 84, rMax: 310, stepMax: 15.5, stepMin: 3, zigzag: 24, minDotR: 1.8, coreRadius: 55 }
    const DASH_PLOT = { width: 460, height: 264, left: 48, right: 446, top: 24, bottom: 212 }
    const DASH_KNOWN_TYPES = ['project', 'reference', 'feedback']
    const DASH_CURVE_RESIDUAL = 0.05
    const DASH_CURVE_STEEPNESS = 19
    // Readability caps: at most DASH_MAX_ARMS-1 sessions get their own arm and
    // the remaining sessions are grouped on one "other sessions" arm.
    const DASH_MAX_ARMS = 8
    const DASH_ARM_START_ANGLE = -55
    const DASH_SESSION_COLORS = ['#a78bfa', '#38bdf8', '#34d399', '#f472b6', '#fbbf24', '#fb7185', '#60a5fa', '#c084fc']
    const DASH_OTHER_SESSION = '__other__'
    const DASH_OTHER_COLOR = '#94a3b8'

    // Power-law forgetting curve (same shape as lib/forgetting.js): weight 1 at
    // the write time, 5% residual at the end of the cycle.
    function dashboardCurveWeight(position) {
      const numeric = Number(position)
      if (!Number.isFinite(numeric) || numeric <= 0) return 1
      if (numeric >= 1) return DASH_CURVE_RESIDUAL
      return Math.min(1, Math.max(DASH_CURVE_RESIDUAL, 1 / (1 + DASH_CURVE_STEEPNESS * numeric)))
    }

    // Weight display: floor (truncate) at one decimal while below 10% so the
    // end-of-cycle 5% residual never rounds up to 10%, plain integer otherwise.
    function formatDashboardPercent(weight) {
      const fraction = Math.max(0, Number(weight) || 0)
      const percent = Math.min(100, Math.max(0, fraction * 100))
      if (percent <= 0) return '0%'
      if (percent < 10) return `${(Math.floor(percent * 10 + 1e-9) / 10).toFixed(1)}%`
      return `${Math.round(percent)}%`
    }

    function shortMemoryTitle(title, max) {
      const text = String(title === null || title === undefined ? '' : title).trim()
      const limit = Number(max) > 2 ? Number(max) : 10
      if (text.length <= limit) return text
      return text.slice(0, limit - 1) + '…'
    }

    function dashboardSessionNow(memories, nowMs) {
      const now = nowMs === undefined ? Date.now() : Number(nowMs)
      return Number.isFinite(now) ? now : Date.now()
    }

    // Builds a workspace-centered topology: sessions are arms, rank (newest
    // first) sets the radius so newer memories sit closer to the center.
    function buildDashboardTopology(memories, nowMs) {
      const list = (Array.isArray(memories) ? memories : [])
        .filter(memory => memory && (memory.id === 0 || memory.id))
      const ordered = list.map((memory, index) => {
        const updated = dashboardUpdatedMs(memory)
        return { memory, updated, index }
      }).sort((a, b) => (b.updated - a.updated) || (a.index - b.index))
      const rankById = new Map(ordered.map((entry, rank) => [String(entry.memory.id), rank]))
      const sessionKey = memory => {
        const raw = memory && memory.originSessionId
        return raw === null || raw === undefined ? '' : String(raw).trim()
      }
      const sessions = new Map()
      ordered.forEach(entry => {
        const key = sessionKey(entry.memory)
        if (!sessions.has(key)) sessions.set(key, { key, updated: 0, memories: [] })
        const bucket = sessions.get(key)
        bucket.memories.push({ memory: entry.memory, updated: entry.updated })
        if (entry.updated > bucket.updated) bucket.updated = entry.updated
      })
      const sorted = Array.from(sessions.values()).sort((a, b) => (b.updated - a.updated) || String(a.key).localeCompare(String(b.key)))
      const arms = []
      if (sorted.length <= DASH_MAX_ARMS) {
        sorted.forEach((bucket, index) => {
          arms.push({ key: bucket.key, title: '', color: bucket.key ? DASH_SESSION_COLORS[index % DASH_SESSION_COLORS.length] : DASH_OTHER_COLOR, grouped: false, members: bucket.memories })
        })
      } else {
        const own = sorted.slice(0, DASH_MAX_ARMS - 1)
        const rest = sorted.slice(DASH_MAX_ARMS - 1)
        own.forEach((bucket, index) => {
          arms.push({ key: bucket.key, title: '', color: DASH_SESSION_COLORS[index % DASH_SESSION_COLORS.length], grouped: false, members: bucket.memories })
        })
        arms.push({
          key: DASH_OTHER_SESSION,
          title: '',
          color: DASH_OTHER_COLOR,
          grouped: true,
          members: rest.reduce((all, bucket) => all.concat(bucket.memories), []),
        })
      }
      const total = ordered.length
      const count = arms.length
      const step = count > 0
        ? (total > 1 ? Math.min(DASH_TOPO.stepMax, Math.max(DASH_TOPO.stepMin, (DASH_TOPO.rMax - DASH_TOPO.r0) / (total - 1))) : DASH_TOPO.stepMax)
        : DASH_TOPO.stepMax
      const nodes = []
      arms.forEach((arm, armIndex) => {
        const angle = DASH_ARM_START_ANGLE + (count > 0 ? (360 / count) * armIndex : 0)
        const rad = angle * Math.PI / 180
        const cos = Math.cos(rad)
        const sin = Math.sin(rad)
        arm.angle = angle
        arm.cos = cos
        arm.sin = sin
        arm.endR = DASH_TOPO.r0
        arm.nodes = []
        const memberCount = arm.members.length
        const span = DASH_TOPO.rMax - DASH_TOPO.r0
        // Dense arms shrink their markers so thousands of memories can still
        // be displayed without every dot overlapping its neighbours.
        const laneSpacing = memberCount > 1 ? (2 * span) / (memberCount - 1) : Infinity
        arm.members.forEach((entry, memberIndex) => {
          const rank = rankById.get(String(entry.memory.id)) || 0
          // Spread one arm's own memories over the radius so the newest of
          // that session sits nearest the center and large sessions stay
          // readable instead of stacking on the global rank spacing.
          const r = memberCount <= 1
            ? DASH_TOPO.r0
            : DASH_TOPO.r0 + span * (memberIndex / (memberCount - 1))
          // Alternate sides of the arm axis: that lateral offset turns the
          // connection into a zigzag polyline. The node keeps its radial
          // distance r from the center (polar angle is shifted instead), so
          // every node still lives on the ring r and inside the canvas.
          const lateral = memberCount <= 1 ? 0 : (memberIndex % 2 === 0 ? -1 : 1) * DASH_TOPO.zigzag
          const wiggle = lateral === 0 ? 0 : Math.atan2(lateral, r) * 180 / Math.PI
          const dotAngle = (angle + wiggle) * Math.PI / 180
          const x = DASH_TOPO.cx + r * Math.cos(dotAngle)
          const y = DASH_TOPO.cy + r * Math.sin(dotAngle)
          if (r > arm.endR) arm.endR = r
          const baseDotR = entry.memory.pinned === true ? 7.5 : 6.5
          const dotR = Math.min(baseDotR, Math.max(DASH_TOPO.minDotR, laneSpacing * 0.4))
          const node = {
            id: String(entry.memory.id),
            memory: entry.memory,
            arm,
            r,
            rank,
            lateral,
            rankWiggle: wiggle,
            x,
            y,
            dotR,
            color: entry.memory.pinned === true ? '#fbbf24' : arm.color,
          }
          arm.nodes.push(node)
          nodes.push(node)
        })
      })
      return {
        nodes,
        arms,
        step,
        sessionCount: sorted.length,
        center: { x: DASH_TOPO.cx, y: DASH_TOPO.cy },
      }
    }

    function dashboardNodeLabel(node) {
      if (!node || !node.arm) return ''
      const angle = node.arm.angle
      const cos = Math.cos(angle * Math.PI / 180)
      if (cos > 0.25) return 'start'
      if (cos < -0.25) return 'end'
      return 'middle'
    }

    const UNNAMED_WORKSPACE_FALLBACK = '未命名工作区'

    function workspaceDisplayName(item, unnamedLabel) {
      if (!item) return ''
      if (typeof item.label === 'string' && item.label) return item.label
      const fallback = unnamedLabel === undefined || unnamedLabel === null || unnamedLabel === ''
        ? UNNAMED_WORKSPACE_FALLBACK
        : String(unnamedLabel)
      const title = typeof item.title === 'string' ? item.title.trim() : ''
      const path = typeof item.path === 'string' ? item.path.trim() : ''
      if (title) return title
      if (path) return path
      return fallback
    }

    // Give unnamed workspaces a readable label and a short ordinal (#1, #2, …)
    // when several of them exist. A workspace id is never used as a name.
    function withWorkspaceLabels(items, unnamedLabel) {
      const list = Array.isArray(items) ? items : []
      const isUnnamed = item => {
        if (!item) return false
        const title = typeof item.title === 'string' ? item.title.trim() : ''
        const path = typeof item.path === 'string' ? item.path.trim() : ''
        return !title && !path
      }
      const unnamedTotal = list.filter(isUnnamed).length
      let unnamedIndex = 0
      return list.map(item => {
        if (!item) return item
        const base = workspaceDisplayName(item, unnamedLabel)
        if (!isUnnamed(item) || unnamedTotal <= 1) return { ...item, label: base }
        unnamedIndex += 1
        return { ...item, label: base + ' #' + unnamedIndex }
      })
    }

    // Keep only archive selections that still point at archived memories that
    // are currently listed for the same workspace group.
    function pruneArchiveSelection(selection, groups) {
      const source = selection && typeof selection === 'object' ? selection : {}
      const next = {}
      let changed = false
      for (const group of Array.isArray(groups) ? groups : []) {
        const current = Array.isArray(source[group.id]) ? source[group.id] : []
        if (current.length === 0) continue
        const available = new Set((Array.isArray(group.memories) ? group.memories : []).map(memory => memory.id))
        const kept = current.filter(id => available.has(id))
        if (kept.length > 0) next[group.id] = kept
        if (kept.length !== current.length) changed = true
      }
      if (Object.keys(next).length !== Object.keys(source).length) changed = true
      return changed ? next : source
    }

    function filterWorkspaceList(items, query) {
      const list = Array.isArray(items) ? items : []
      const raw = String(query === null || query === undefined ? '' : query).trim()
      if (!raw) return list.slice()
      const token = raw.toLowerCase()
      return list.filter(item => item && [item.title, item.path, item.id, item.label]
        .some(value => String(value === null || value === undefined ? '' : value).toLowerCase().includes(token)))
    }

    // Session ids in DSH look like "session-<uuid>"; the shared "session-"
    // prefix carries no information, so show a short piece of the unique id.
    function dashboardSessionShort(id) {
      const raw = String(id === null || id === undefined ? '' : id).trim()
      if (!raw) return ''
      const unique = raw.toLowerCase().startsWith('session-') ? raw.slice('session-'.length) : raw
      return unique.slice(0, 8)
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
      .dshm-dash { position: relative; margin-top: 16px; isolation: isolate; overflow: hidden; border-radius: 26px; padding: 18px 18px 22px; color: #eef2ff; font-family: "Segoe UI","Microsoft YaHei","PingFang SC",system-ui,-apple-system,sans-serif; font-size: 14px; line-height: 1.5; font-variant-numeric: tabular-nums; background: radial-gradient(900px 520px at 12% 0%, rgba(76,29,149,.5), transparent 62%), radial-gradient(760px 520px at 92% 8%, rgba(8,145,178,.34), transparent 60%), radial-gradient(700px 600px at 70% 100%, rgba(49,46,129,.38), transparent 62%), #05060f; box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 24px 70px rgba(0,0,0,.35); }
      .dshm-dash { --ink: #eef2ff; --muted: rgba(203,213,235,.72); --muted-2: rgba(148,163,184,.86); --glass-rim: rgba(184,200,255,.22); --glass-rim-hover: rgba(196,210,255,.42); --ease: cubic-bezier(.22,.8,.22,1); }
      .dshm-dash, .dshm-dash *, .dshm-dash *::before, .dshm-dash *::after { box-sizing: border-box; }
      .dshm-dash::before { content: ""; position: absolute; inset: -10%; z-index: 0; pointer-events: none; background: radial-gradient(closest-side at 18% 28%, rgba(99,102,241,.42), transparent 70%), radial-gradient(closest-side at 82% 22%, rgba(34,211,238,.26), transparent 70%), radial-gradient(closest-side at 55% 92%, rgba(139,92,246,.34), transparent 70%); opacity: .55; animation: dshmNebula 26s ease-in-out infinite alternate; }
      .dshm-dash::after { content: ""; position: absolute; inset: 0; z-index: 0; pointer-events: none; opacity: .5; background-image: radial-gradient(1.2px 1.2px at 12% 18%, rgba(255,255,255,.8), transparent 100%), radial-gradient(1px 1px at 36% 62%, rgba(255,255,255,.7), transparent 100%), radial-gradient(1.4px 1.4px at 58% 24%, rgba(199,210,254,.8), transparent 100%), radial-gradient(1px 1px at 76% 74%, rgba(255,255,255,.65), transparent 100%), radial-gradient(1.2px 1.2px at 90% 40%, rgba(165,243,252,.8), transparent 100%), radial-gradient(1px 1px at 24% 86%, rgba(255,255,255,.6), transparent 100%); background-size: 520px 520px; background-repeat: repeat; }
      .dshm-dash > * { position: relative; z-index: 1; }
      .dshm-dash button { position: relative; overflow: hidden; }
      .dshm-dash select option { background: #0b1226; color: #e2e8f0; }
      .dshm-dash input[type="checkbox"] { accent-color: #22d3ee; }
      .dshm-dash .topo-node.is-hover .topo-dot { transform: scale(1.45); filter: drop-shadow(0 0 8px var(--c, #a5b4fc)) brightness(1.15); }
      .dshm-dash .topo-node.is-hover .topo-halo { transform: scale(1.5); }
      .dshm-dash .dshm-dash-memory.is-hover { transform: translateY(-2px); border-color: rgba(196,210,255,.42); box-shadow: 0 12px 30px rgba(2,4,16,.45), 0 0 24px rgba(124,140,255,.16); }
      .dshm-dash .dshm-glass {
        position: relative;
        border: 1px solid var(--glass-rim);
        border-radius: 18px;
        background:
          linear-gradient(155deg, rgba(255, 255, 255, .085), rgba(255, 255, 255, .02) 34%, rgba(255, 255, 255, 0) 62%),
          linear-gradient(160deg, rgba(32, 42, 90, .82), rgba(9, 13, 32, .80));
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, .20), inset 0 0 0 .5px rgba(255, 255, 255, .04), 0 18px 48px rgba(2, 4, 16, .55);
        transition: transform .28s var(--ease), border-color .28s var(--ease), box-shadow .28s var(--ease);
      }
      .dshm-dash .dshm-glass:hover {
        border-color: var(--glass-rim-hover);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, .28), 0 22px 56px rgba(2, 4, 16, .6), 0 0 32px rgba(124, 140, 255, .18);
      }
      .dshm-dash .dshm-lift:hover { transform: translateY(-3px); }
      .dshm-dash .dshm-btn {
        padding: 7px 12px; color: inherit; background: rgba(129, 140, 248, .16);
        border: 1px solid rgba(165, 180, 252, .42); border-radius: 10px;
        font-size: 12.5px; cursor: pointer; white-space: nowrap;
        transition: transform .2s var(--ease), border-color .2s ease, background .2s ease, box-shadow .2s ease;
      }
      .dshm-dash .dshm-btn:hover { border-color: rgba(103, 232, 249, .7); box-shadow: 0 0 18px rgba(56, 189, 248, .22); transform: translateY(-1px); }
      .dshm-dash .dshm-btn:active { transform: scale(.97); box-shadow: inset 2px 2px 6px rgba(0, 0, 0, .45), inset -2px -2px 6px rgba(255, 255, 255, .08); }
      .dshm-dash .dshm-btn.is-active { border-color: rgba(103, 232, 249, .6); background: rgba(34, 211, 238, .14); color: #ecfeff; }
      .dshm-dash .dshm-btn:focus-visible { outline: 2px solid rgba(103, 232, 249, .75); outline-offset: 2px; }
      .dshm-dash .dshm-dash-hero { padding: 22px 22px 18px; overflow: visible; isolation: isolate; z-index: 5; animation: dshmRise .45s var(--ease) both; }
      .dshm-dash .dshm-dash-hero-glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; }
      .dshm-dash .dshm-dash-hero-glow::before, .dshm-dash .dshm-dash-hero-glow::after { content: ''; position: absolute; width: 340px; height: 340px; border-radius: 999px; pointer-events: none; opacity: .6; }
      .dshm-dash .dshm-dash-hero-glow::before { top: -210px; left: -80px; background: radial-gradient(circle, rgba(139, 92, 246, .9) 0%, rgba(139, 92, 246, 0) 68%); animation: dshmAurora 10s ease-in-out infinite; }
      .dshm-dash .dshm-dash-hero-glow::after { right: -100px; bottom: -250px; background: radial-gradient(circle, rgba(6, 182, 212, .85) 0%, rgba(6, 182, 212, 0) 68%); animation: dshmAurora 12s ease-in-out -4s infinite reverse; }
      .dshm-dash .dshm-dash-hero-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
      .dshm-dash .dshm-dash-kicker { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: rgba(224, 231, 255, .76); }
      .dshm-dash .dshm-dash-live { width: 8px; height: 8px; border-radius: 999px; background: #34d399; box-shadow: 0 0 0 4px rgba(52, 211, 153, .16), 0 0 16px rgba(52, 211, 153, .9); animation: dshmPulse 2.2s ease-in-out infinite; }
      .dshm-dash .dshm-dash-title { margin: 8px 0 4px; font-size: 24px; line-height: 1.2; font-weight: 750; letter-spacing: -.01em; background: linear-gradient(110deg, #f5f3ff 5%, #c4b5fd 38%, #67e8f9 72%, #6ee7b7 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
      .dshm-dash .dshm-dash-sub { margin: 0; max-width: 700px; font-size: 13px; line-height: 1.6; color: rgba(226, 232, 240, .76); }
      .dshm-dash .dshm-dash-refresh { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(165, 180, 252, .45); background: rgba(129, 140, 248, .18); color: #eef2ff; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: transform .2s var(--ease), box-shadow .2s ease, border-color .2s ease; }
      .dshm-dash .dshm-dash-refresh:hover:not(:disabled) { transform: translateY(-1px); border-color: rgba(103, 232, 249, .7); box-shadow: 0 8px 24px rgba(56, 189, 248, .22), 0 0 22px rgba(56, 189, 248, .25); }
      .dshm-dash .dshm-dash-refresh:active:not(:disabled) { transform: scale(.96); box-shadow: inset 2px 2px 6px rgba(0, 0, 0, .45), inset -2px -2px 6px rgba(255, 255, 255, .08); }
      .dshm-dash .dshm-dash-refresh:focus-visible { outline: 2px solid rgba(103, 232, 249, .75); outline-offset: 2px; }
      .dshm-dash .dshm-dash-refresh-icon { display: inline-block; font-size: 14px; line-height: 1; }
      .dshm-dash .dshm-dash-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 18px; padding: 10px 12px; border-radius: 14px; border: 1px solid rgba(184, 200, 255, .16); background: rgba(255, 255, 255, .045); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08); }
      .dshm-dash .dshm-dash-workspace-label { font-size: 12px; font-weight: 650; color: rgba(226, 232, 240, .84); white-space: nowrap; }
      .dshm-dash .dshm-dash-select { flex: 1 1 220px; width: auto; max-width: 100%; padding: 8px 11px; border-radius: 11px; border: 1px solid rgba(184, 200, 255, .3); background: rgba(8, 13, 32, .66); color: #e2e8f0; font-size: 13px; outline: none; transition: border-color .2s ease, box-shadow .2s ease; }
      .dshm-dash .dshm-dash-select:focus { border-color: rgba(103, 232, 249, .8); box-shadow: 0 0 0 3px rgba(34, 211, 238, .13); }
      .dshm-dash .dshm-dash-ws-picker { flex: 1 1 240px; width: 300px; max-width: 100%; }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-input { padding: 8px 34px 8px 11px; border-radius: 11px; border: 1px solid rgba(184, 200, 255, .3); background: rgba(8, 13, 32, .66); color: #e2e8f0; font-size: 13px; }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-input::placeholder { color: rgba(148, 163, 184, .8); }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-input:focus { border-color: rgba(103, 232, 249, .8); box-shadow: 0 0 0 3px rgba(34, 211, 238, .13); }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-toggle { position: absolute; overflow: visible; color: #cbd5f5; }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-list { max-height: 300px; border-radius: 12px; border: 1px solid rgba(148, 163, 184, .4); background: #0b1024; color: #e2e8f0; box-shadow: 0 18px 40px rgba(0, 0, 0, .5); }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-option { padding: 7px 10px; }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-option.is-active, .dshm-dash .dshm-dash-ws-picker .dshm-wsp-option:hover { background: rgba(99, 102, 241, .28); }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-option.is-selected .dshm-wsp-option-title { color: #67e8f9; }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-option-path { color: rgba(148, 163, 184, .9); }
      .dshm-dash .dshm-dash-ws-picker .dshm-wsp-empty { color: rgba(148, 163, 184, .9); }
      .dshm-dash .dshm-dash-meta { margin-left: auto; font-size: 11.5px; line-height: 1.55; color: rgba(203, 213, 225, .72); text-align: right; }
      .dshm-dash .dshm-dash-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
      .dshm-dash .dshm-dash-stat { position: relative; overflow: hidden; border-radius: 16px; padding: 14px 16px; animation: dshmRise .5s var(--ease) both; }
      .dshm-dash .dshm-dash-stat:nth-child(2) { animation-delay: .05s; }
      .dshm-dash .dshm-dash-stat:nth-child(3) { animation-delay: .1s; }
      .dshm-dash .dshm-dash-stat:nth-child(4) { animation-delay: .15s; }
      .dshm-dash .dshm-dash-stat::before { content: ''; position: absolute; right: -26px; top: -30px; width: 100px; height: 100px; border-radius: 999px; background: radial-gradient(circle, var(--dshm-accent, #7c8cff), transparent 68%); opacity: .34; pointer-events: none; }
      .dshm-dash .dshm-dash-stat--violet { --dshm-accent: #8b5cf6; }
      .dshm-dash .dshm-dash-stat--cyan { --dshm-accent: #22d3ee; }
      .dshm-dash .dshm-dash-stat--emerald { --dshm-accent: #34d399; }
      .dshm-dash .dshm-dash-stat--amber { --dshm-accent: #fbbf24; }
      .dshm-dash .dshm-dash-stat-value { position: relative; z-index: 1; font-size: 25px; line-height: 1.15; font-weight: 760; color: #f8fafc; }
      .dshm-dash .dshm-dash-stat-label { position: relative; z-index: 1; margin-top: 4px; font-size: 11.5px; color: rgba(203, 213, 225, .74); }
      .dshm-dash .dshm-dash-ws-search-row { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
      .dshm-dash .dshm-dash-ws-search { flex: 1 1 auto; max-width: 560px; }
      .dshm-dash .dshm-dash-ws-search .dshm-dash-search-input { padding: 10px 12px 10px 32px; border-radius: 12px; font-size: 13px; }
      .dshm-dash .dshm-ws-pick { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 14px; }
      .dshm-dash .dshm-ws-card { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left; padding: 18px 18px 16px; border-radius: 20px; color: inherit; font: inherit; cursor: pointer; animation: dshmRise .5s var(--ease) both; }
      .dshm-dash .dshm-ws-card:nth-child(2) { animation-delay: .07s; }
      .dshm-dash .dshm-ws-card:active { transform: scale(.985); box-shadow: inset 2px 2px 8px rgba(0, 0, 0, .45), inset -2px -2px 8px rgba(255, 255, 255, .06); }
      .dshm-dash .dshm-ws-card:focus-visible { outline: 2px solid rgba(103, 232, 249, .75); outline-offset: 2px; }
      .dshm-dash .dshm-ws-icon { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; background: radial-gradient(circle at 34% 30%, rgba(224, 231, 255, .96), rgba(129, 140, 248, .72) 42%, rgba(49, 46, 129, .92) 100%); box-shadow: 0 0 24px rgba(124, 140, 255, .55), inset 0 0 8px rgba(255, 255, 255, .3); color: #0b1030; font-size: 18px; margin-bottom: 8px; }
      .dshm-dash .dshm-ws-name { font-size: 17px; font-weight: 740; color: #f8fafc; letter-spacing: .01em; }
      .dshm-dash .dshm-ws-path { font-size: 11.5px; color: rgba(148, 163, 184, .86); overflow-wrap: anywhere; }
      .dshm-dash .dshm-ws-desc { margin-top: 6px; font-size: 12.5px; color: rgba(226, 232, 240, .78); line-height: 1.55; }
      .dshm-dash .dshm-ws-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
      .dshm-dash .dshm-ws-go { margin-top: 12px; font-size: 12.5px; font-weight: 700; color: #a5f3fc; letter-spacing: .01em; }
      .dshm-dash .dshm-ws-card:hover .dshm-ws-go { color: #ecfeff; text-shadow: 0 0 12px rgba(103, 232, 249, .7); }
      .dshm-dash .dshm-ws-hint { margin-top: 12px; }
      .dshm-dash .dshm-dash-grid { display: grid; grid-template-columns: minmax(0, 1.28fr) minmax(300px, .72fr); gap: 14px; margin-top: 14px; align-items: stretch; }
      .dshm-dash .dshm-dash-panel { border-radius: 20px; padding: 16px 18px 18px; animation: dshmRise .55s var(--ease) both; }
      .dshm-dash .dshm-dash-detail { animation-delay: .06s; min-height: 320px; display: flex; flex-direction: column; }
      .dshm-dash .dshm-dash-list-panel { margin-top: 14px; animation-delay: .1s; }
      .dshm-dash .dshm-dash-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash .dshm-dash-panel-title { margin: 0; font-size: 14px; font-weight: 680; color: #eef2ff; letter-spacing: .01em; }
      .dshm-dash .dshm-dash-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px; font-size: 11px; line-height: 1.6; border: 1px solid rgba(184, 200, 255, .26); background: rgba(255, 255, 255, .06); color: rgba(226, 232, 240, .88); white-space: nowrap; }
      .dshm-dash .dshm-dash-chip--pinned { border-color: rgba(251, 191, 36, .5); background: rgba(251, 191, 36, .14); color: #fde68a; }
      .dshm-dash .dshm-dash-chip--archived { border-color: rgba(148, 163, 184, .35); background: rgba(148, 163, 184, .08); color: rgba(203, 213, 225, .8); }
      .dshm-dash .dshm-dash-chip--small { font-size: 10px; padding: 0 6px; }
      .dshm-dash .dshm-dash-chip--session { border-color: rgba(184, 200, 255, .18); background: rgba(255, 255, 255, .04); color: rgba(226, 232, 240, .82); }
      .dshm-dash .dshm-dash-session-dot { width: 6px; height: 6px; border-radius: 50%; flex: 0 0 auto; box-shadow: 0 0 6px currentColor; }
      .dshm-dash .dshm-topo-wrap { position: relative; margin-top: 6px; border-radius: 16px; border: 1px solid rgba(160, 175, 255, .16); overflow: hidden;
        background:
          radial-gradient(circle at 50% 48%, rgba(76, 64, 170, .26), transparent 60%),
          radial-gradient(circle at 16% 10%, rgba(14, 116, 144, .16), transparent 52%),
          rgba(4, 7, 20, .42);
        box-shadow: inset 0 0 70px rgba(60, 70, 180, .14);
      }
      .dshm-dash .dshm-topo-svg { display: block; width: 100%; height: auto; user-select: none; -webkit-user-select: none; }
      .dshm-dash .topo-orbit { transform-origin: 390px 350px; animation: topoSpin 46s linear infinite; }
      .dshm-dash .topo-arm-label { font-size: 11.5px; font-weight: 700; letter-spacing: .02em; }
      .dshm-dash .topo-arm-sub { font-size: 9.5px; fill: rgba(203, 213, 235, .62); }
      .dshm-dash .topo-core-name { font-size: 13px; font-weight: 760; fill: #f5f3ff; letter-spacing: .01em; }
      .dshm-dash .topo-core-sub { font-size: 9px; fill: rgba(224, 231, 255, .82); }
      .dshm-dash .topo-core-path { font-size: 7.6px; fill: rgba(203, 213, 235, .62); }
      .dshm-dash .topo-node { cursor: pointer; outline: none; }
      .dshm-dash .topo-edge { pointer-events: none; }
      .dshm-dash .topo-node .topo-dot { transform-box: fill-box; transform-origin: center; transition: transform .22s var(--ease), filter .22s var(--ease); }
      .dshm-dash .topo-node .topo-halo { transform-box: fill-box; transform-origin: center; transition: transform .22s var(--ease), opacity .22s ease; }
      .dshm-dash .topo-node:hover .topo-dot, .dshm-dash .topo-node:focus-visible .topo-dot { transform: scale(1.45); filter: drop-shadow(0 0 8px var(--c, #a5b4fc)) brightness(1.15); }
      .dshm-dash .topo-node:hover .topo-halo, .dshm-dash .topo-node:focus-visible .topo-halo { transform: scale(1.5); }
      .dshm-dash .topo-node.is-selected .topo-dot { transform: scale(1.5); filter: drop-shadow(0 0 10px var(--c, #a5b4fc)) brightness(1.2); }
      .dshm-dash .topo-node.is-selected .topo-halo { transform: scale(1.7); }
      .dshm-dash .topo-node:active .topo-dot { transform: scale(1.2); }
      .dshm-dash .topo-pin-ring { animation: pinGlow 2.6s ease-in-out infinite; }
      .dshm-dash .topo-sel-ring { transform-box: fill-box; transform-origin: center; animation: topoSpin 7s linear infinite; stroke-dasharray: 4 3; }
      .dshm-dash .topo-pulse { transform-box: fill-box; transform-origin: center; animation: topoPing 1.1s var(--ease) 1 forwards; }
      .dshm-dash .topo-sel-label { font-size: 10.5px; font-weight: 700; fill: #ecfeff; paint-order: stroke; stroke: rgba(5, 8, 22, .85); stroke-width: 3px; stroke-linejoin: round; pointer-events: none; }
      .dshm-dash .dshm-topo-tip { position: absolute; z-index: 6; pointer-events: none; min-width: 176px; max-width: 250px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(165, 180, 252, .5); background: rgba(8, 12, 30, .96); box-shadow: 0 16px 40px rgba(0, 0, 0, .5), 0 0 22px rgba(124, 140, 255, .2); color: #eef2ff; font-size: 11.5px; line-height: 1.55; transform: translate(-50%, calc(-100% - 12px)); }
      .dshm-dash .dshm-topo-tip[hidden] { display: none; }
      .dshm-dash .dshm-topo-tip.is-below { transform: translate(-50%, 14px); }
      .dshm-dash .dshm-tip-title { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #f8fafc; }
      .dshm-dash .dshm-tip-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; box-shadow: 0 0 8px currentColor; }
      .dshm-dash .dshm-tip-tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0 6px; }
      .dshm-dash .dshm-tip-line { display: flex; justify-content: space-between; gap: 14px; }
      .dshm-dash .dshm-tip-line + .dshm-tip-line { margin-top: 2px; }
      .dshm-dash .dshm-tip-label { color: rgba(148, 163, 184, .85); }
      .dshm-dash .dshm-tip-value { font-weight: 600; color: #e2e8f0; }
      .dshm-dash .dshm-tip-foot { margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(148, 163, 184, .18); font-size: 10.5px; color: rgba(148, 163, 184, .85); }
      .dshm-dash .dshm-detail-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .dshm-dash .dshm-detail-close { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; border: 1px solid rgba(184, 200, 255, .28); background: rgba(255, 255, 255, .06); color: #e2e8f0; font-size: 15px; line-height: 1; cursor: pointer; transition: transform .2s var(--ease), border-color .2s ease, box-shadow .2s ease; }
      .dshm-dash .dshm-detail-close:hover { border-color: rgba(103, 232, 249, .7); box-shadow: 0 0 16px rgba(56, 189, 248, .3); }
      .dshm-dash .dshm-detail-close:active { transform: scale(.92); }
      .dshm-dash .dshm-detail-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 26px 14px; font-size: 12.5px; line-height: 1.8; color: rgba(203, 213, 235, .72); }
      .dshm-dash .dshm-detail-empty-icon { display: block; font-size: 28px; margin-bottom: 8px; color: #c7d2fe; text-shadow: 0 0 18px rgba(124, 140, 255, .9), 0 0 40px rgba(103, 232, 249, .5); animation: dshmPulse 3.2s ease-in-out infinite; }
      .dshm-dash .dshm-detail-empty b { color: #e0e7ff; font-weight: 680; }
      .dshm-dash .dshm-detail-empty-hint { display: block; margin-top: 6px; font-size: 11px; color: rgba(148, 163, 184, .8); }
      .dshm-dash .dshm-detail-inner { animation: dshmRise .35s var(--ease) both; }
      .dshm-dash .dshm-detail-title { margin: 6px 0 0; font-size: 15px; font-weight: 700; line-height: 1.45; color: #f8fafc; overflow-wrap: anywhere; }
      .dshm-dash .dshm-detail-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .dshm-dash .dshm-detail-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
      .dshm-dash .dshm-detail-stat { padding: 9px 11px; border-radius: 12px; border: 1px solid rgba(184, 200, 255, .16); background: rgba(255, 255, 255, .045); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08); }
      .dshm-dash .dshm-detail-stat-label { font-size: 10.5px; color: rgba(203, 213, 235, .68); letter-spacing: .02em; }
      .dshm-dash .dshm-detail-stat-value { font-size: 16px; font-weight: 720; color: #f8fafc; margin-top: 2px; overflow-wrap: anywhere; }
      .dshm-dash .dshm-detail-chart-wrap { margin-top: 12px; border-radius: 14px; border: 1px solid rgba(184, 200, 255, .14); background: rgba(4, 7, 20, .42); padding: 6px 6px 2px; box-shadow: inset 0 0 40px rgba(60, 70, 180, .1); }
      .dshm-dash .dshm-detail-chart { display: block; width: 100%; height: auto; }
      .dshm-dash .dshm-detail-curve { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; filter: drop-shadow(0 0 6px rgba(103, 232, 249, .45)); }
      .dshm-dash .dshm-detail-pulse { transform-box: fill-box; transform-origin: center; animation: detailPing 2.2s ease-out infinite; }
      .dshm-dash .dshm-detail-point-label { font-size: 11.5px; font-weight: 700; fill: #e0f2fe; paint-order: stroke; stroke: rgba(5, 8, 22, .85); stroke-width: 3px; stroke-linejoin: round; }
      .dshm-dash .dshm-detail-note { margin: 10px 0 0; font-size: 11px; line-height: 1.65; color: rgba(148, 163, 184, .9); }
      .dshm-dash .dshm-dash-list-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash .dshm-dash-list-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; }
      .dshm-dash .dshm-dash-search-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .dshm-dash .dshm-dash-search { position: relative; flex: 1 1 180px; min-width: 0; }
      .dshm-dash .dshm-dash-search-icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); font-size: 12px; opacity: .55; pointer-events: none; }
      .dshm-dash .dshm-dash-search-input { width: 100%; padding: 7px 10px 7px 28px; border-radius: 10px; border: 1px solid rgba(184, 200, 255, .26); background: rgba(8, 13, 32, .56); color: #e2e8f0; font: inherit; font-size: 12.5px; outline: none; box-sizing: border-box; transition: border-color .2s ease, box-shadow .2s ease; }
      .dshm-dash .dshm-dash-search-input::placeholder { color: rgba(148, 163, 184, .65); }
      .dshm-dash .dshm-dash-search-input:focus { border-color: rgba(103, 232, 249, .75); box-shadow: 0 0 0 3px rgba(34, 211, 238, .12); }
      .dshm-dash .dshm-dash-sort { flex: 0 1 auto; width: auto; max-width: 100%; padding: 7px 10px; border-radius: 10px; border: 1px solid rgba(184, 200, 255, .26); background: rgba(8, 13, 32, .7); color: #e2e8f0; font-size: 12.5px; }
      .dshm-dash .dshm-dash-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .dshm-dash .dshm-dash-chipbtn { display: inline-flex; align-items: center; gap: 4px; padding: 3px 11px; border-radius: 999px; border: 1px solid rgba(184, 200, 255, .24); background: rgba(255, 255, 255, .05); color: rgba(203, 213, 225, .84); font: inherit; font-size: 11.5px; line-height: 1.5; cursor: pointer; transition: transform .2s var(--ease), border-color .2s ease, background .2s ease, color .2s ease, box-shadow .2s ease; }
      .dshm-dash .dshm-dash-chipbtn:hover { border-color: rgba(165, 180, 252, .6); color: #f8fafc; box-shadow: 0 0 16px rgba(124, 140, 255, .22); }
      .dshm-dash .dshm-dash-chipbtn:active { transform: scale(.96); }
      .dshm-dash .dshm-dash-chipbtn.is-active { border-color: rgba(103, 232, 249, .65); background: rgba(34, 211, 238, .16); color: #f0fdff; box-shadow: 0 0 16px rgba(34, 211, 238, .2); }
      .dshm-dash .dshm-dash-chipbtn--pinned { margin-left: 2px; }
      .dshm-dash .dshm-dash-chipbtn--pinned.is-active { border-color: rgba(251, 191, 36, .65); background: rgba(251, 191, 36, .16); color: #fef3c7; box-shadow: 0 0 16px rgba(251, 191, 36, .18); }
      .dshm-dash .dshm-dash-filter-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 8px; font-size: 11.5px; color: rgba(203, 213, 225, .74); }
      .dshm-dash .dshm-dash-linkbtn { padding: 0; border: none; background: transparent; color: #67e8f9; font: inherit; font-size: 11.5px; cursor: pointer; overflow: visible; }
      .dshm-dash .dshm-dash-linkbtn:hover { text-decoration: underline; }
      .dshm-dash .dshm-dash-memory-list { max-height: 380px; overflow-y: auto; padding-right: 4px; scrollbar-width: thin; scrollbar-color: rgba(148, 163, 184, .35) transparent; }
      .dshm-dash .dshm-dash-memory { position: relative; overflow: hidden; margin-top: 8px; padding: 11px 13px 10px 16px; border-radius: 13px; border: 1px solid rgba(184, 200, 255, .16); background: linear-gradient(120deg, rgba(255, 255, 255, .055), rgba(255, 255, 255, .015)); transition: transform .22s var(--ease), border-color .22s var(--ease), box-shadow .22s var(--ease), background .22s var(--ease); cursor: pointer; outline: none; }
      .dshm-dash .dshm-dash-memory::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--dshm-accent, #7c8cff); box-shadow: 0 0 16px var(--dshm-accent, #7c8cff); }
      .dshm-dash .dshm-dash-memory:hover { transform: translateY(-2px); border-color: rgba(196, 210, 255, .42); background: linear-gradient(120deg, rgba(255, 255, 255, .085), rgba(255, 255, 255, .025)); box-shadow: 0 12px 30px rgba(2, 4, 16, .45), 0 0 24px rgba(124, 140, 255, .16); }
      .dshm-dash .dshm-dash-memory:active { transform: scale(.985); box-shadow: inset 2px 2px 8px rgba(0, 0, 0, .45), inset -2px -2px 8px rgba(255, 255, 255, .06); }
      .dshm-dash .dshm-dash-memory:focus-visible { outline: 2px solid rgba(103, 232, 249, .75); outline-offset: 1px; }
      .dshm-dash .dshm-dash-memory.is-selected { border-color: rgba(103, 232, 249, .7); background: linear-gradient(120deg, rgba(56, 189, 248, .16), rgba(255, 255, 255, .03)); box-shadow: 0 0 0 1px rgba(103, 232, 249, .22), 0 12px 30px rgba(8, 47, 73, .35), 0 0 26px rgba(34, 211, 238, .18); }
      .dshm-dash .dshm-dash-memory-title-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .dshm-dash .dshm-dash-memory-title { flex: 1 1 auto; min-width: 0; font-size: 13.5px; font-weight: 660; color: #f1f5f9; overflow-wrap: anywhere; }
      .dshm-dash .dshm-dash-memory-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; font-size: 11.5px; color: rgba(148, 163, 184, .88); }
      .dshm-dash .dshm-dash-session { color: rgba(165, 180, 252, .88); }
      .dshm-dash .dshm-dash-meter { position: relative; height: 8px; margin-top: 8px; border-radius: 999px; background: rgba(71, 85, 105, .45); overflow: hidden; }
      .dshm-dash .dshm-dash-meter-fill { position: relative; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--dshm-accent, #7c8cff), #67e8f9); box-shadow: 0 0 12px var(--dshm-accent, #7c8cff); transition: width .6s ease; overflow: hidden; }
      .dshm-dash .dshm-dash-meter-fill::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, rgba(255, 255, 255, .32) 50%, transparent 80%); background-size: 200% 100%; animation: dshmShimmer 2.6s linear infinite; }
      .dshm-dash .dshm-dash-weight { font-weight: 700; color: #f8fafc; }
      .dshm-dash .dshm-dash-empty-list { margin-top: 8px; padding: 22px 14px; text-align: center; border-radius: 12px; border: 1px dashed rgba(148, 163, 184, .3); color: rgba(203, 213, 225, .72); font-size: 12px; }
      .dshm-dash .dshm-dash-empty-state { text-align: center; padding: 46px 18px; font-size: 13px; line-height: 1.8; color: rgba(203, 213, 235, .78); }
      .dshm-dash .dshm-dash-empty-state .dshm-detail-empty-icon { margin: 0 auto 10px; }
      .dshm-dash .dshm-dash-empty-state .dshm-btn { margin-top: 14px; }
      .dshm-dash .dshm-dash-note { margin: 8px 0 0; font-size: 11.5px; line-height: 1.6; color: rgba(148, 163, 184, .88); }
      .dshm-dash .dshm-dash-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 10px; font-size: 11.5px; color: rgba(203, 213, 225, .82); }
      .dshm-dash .dshm-dash-legend-item { display: inline-flex; align-items: center; gap: 6px; }
      .dshm-dash .dshm-dash-legend-dot { width: 8px; height: 8px; border-radius: 999px; box-shadow: 0 0 8px currentColor; flex: 0 0 auto; }
      .dshm-dash .dshm-dash-legend-dash { display: inline-block; width: 20px; height: 0; border-top: 1.5px dashed rgba(52, 211, 153, .75); }
      .dshm-dash .dshm-dash-legend-ring { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: radial-gradient(circle at 34% 30%, #e0e7ff, #818cf8 45%, #312e81 100%); box-shadow: 0 0 8px rgba(124, 140, 255, .8); flex: 0 0 auto; }
      @keyframes dshmRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
      @keyframes dshmPulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
      @keyframes dshmAurora { 0%, 100% { transform: translate3d(0, 0, 0) scale(1); } 50% { transform: translate3d(24px, 18px, 0) scale(1.12); } }
      @keyframes dshmShimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
      @keyframes dshmNebula { from { opacity: .38; } to { opacity: .68; } }
      @keyframes rippleGo { to { transform: scale(1); opacity: 0; } }
      @keyframes topoSpin { to { transform: rotate(360deg); } }
      @keyframes topoPing { from { transform: scale(.9); opacity: .9; } to { transform: scale(3); opacity: 0; } }
      @keyframes detailPing { 0% { transform: scale(.8); opacity: .85; } 70% { transform: scale(2.6); opacity: 0; } 100% { transform: scale(2.6); opacity: 0; } }
      @keyframes pinGlow { 0%, 100% { opacity: .85; } 50% { opacity: .35; } }
      @media (max-width: 900px) {
        .dshm-dash .dshm-dash-grid { grid-template-columns: 1fr; }
        .dshm-dash .dshm-dash-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .dshm-dash .dshm-ws-pick { grid-template-columns: 1fr; }
        .dshm-dash .dshm-dash-memory-list { max-height: none; overflow-y: visible; padding-right: 0; }
        .dshm-dash .dshm-dash-meta { margin-left: 0; text-align: left; }
      }
      @media (prefers-reduced-motion: reduce) {
        .dshm-dash, .dshm-dash *, .dshm-dash *::before, .dshm-dash *::after { animation: none !important; transition: none !important; }
      }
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
        retentionHint: 'Memories start decaying from the moment they are written. The selected cycle is the full forgetting horizon: weight starts at 1 and decays along the power-law curve, keeping a 5% residual (0.05) at the end of the cycle, when the memory is archived automatically. Reviewing a memory moves its point back along the curve by the chosen fraction of the cycle. Pinned memories are never forgotten. Archived memories are hidden from assistant tools, the automatic memory index, the dashboard and the main memory list; they appear only in the Memory archive area, where you can inspect, restore or permanently delete them.',
        retentionCycleLabel: 'Memory cycle',
        retentionCycle7: '7 days',
        retentionCycle14: '14 days (default)',
        retentionCycle28: '28 days',
        retentionReviewLabel: 'Review rollback per hit',
        retentionReviewEighth: '1/8 of the cycle',
        retentionReviewQuarter: '1/4 of the cycle (default)',
        retentionReviewThird: '1/3 of the cycle',
        retentionReviewHint: 'A successful review moves the memory back along its curve by this fraction of the selected cycle. Reviews are memory_search hits returned to the assistant, memory_read calls, and memory_save updates; automatic prompt injection and settings-page browsing do not count.',
        recallWeightingLabel: 'Recall weighting',
        recallWeightingOff: 'Off — relevance only',
        recallWeightingWeak: 'Weak (0.15)',
        recallWeightingStandard: 'Standard (0.25, default)',
        recallWeightingStrong: 'Strong (0.5)',
        recallWeightingHint: 'How strongly a memory’s current weight (recall strength) affects which memories surface first: recall activation = normalized relevance + β × ln(weight). Higher β makes strong memories easier to recall; 0 restores pure relevance ranking. Weight reflects memory strength, not truth or importance. Prompt index order, memory_search results, memory_read and memory_list all show the current weight; the settings-page memory search stays relevance-only.',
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
        archiveOpen: 'Memory archive',
        archiveBack: 'Back to settings',
        unnamedWorkspace: 'Unnamed workspace',
        workspaceActionArchive: 'Archive workspace',
        workspaceActionDelete: 'Delete workspace',
        workspaceArchivedNotice: 'Workspace “{name}” archived. It is hidden from the workspace list, dashboard and assistant; its memories stay in the memory archive area.',
        workspaceDeletedNotice: 'Workspace “{name}” deleted permanently: {count} memory(ies) removed from this computer.',
        workspaceDeleteConfirm: 'Delete workspace “{name}” and all of its {count} memories permanently? Only the memory data on this computer is removed (the DSH workspace, sessions and files stay untouched). This cannot be undone, and the workspace stays hidden until new memories are produced again.',
        archiveHeading: 'Memory archive',
        archiveNote: 'Archived workspaces and individually archived memories are grouped by workspace here. They are hidden from assistant tools, the automatic memory index, the dashboard and the settings memory list. Restoring a workspace brings it back to the workspace list; memories already archived one by one stay archived.',
        archiveLoading: 'Loading archive…',
        archiveLoadFailed: 'Could not load the archive.',
        archiveEmpty: 'No archived memories or workspaces yet.',
        archiveCount: '{count} archived',
        archiveWorkspaceArchivedBadge: 'Workspace archived',
        archiveRestoreWorkspace: 'Restore workspace',
        archiveDeleteWorkspace: 'Delete workspace permanently',
        archiveRestoreWorkspaceNote: 'Restoring the workspace makes it available to the assistant and workspace lists again. Individually archived memories stay here.',
        archiveEmptyWorkspace: 'This archived workspace has no memories.',
        archiveDeleteMemory: 'Delete permanently',
        archiveWorkspaceRestored: 'Workspace “{name}” restored.',
        archiveSelectAll: 'Select all in this group',
        archiveBatchRestore: 'Restore selected ({count})',
        archiveBatchDelete: 'Delete selected permanently ({count})',
        archiveBatchDeleteConfirm: 'Permanently delete the {count} selected archived memories in workspace “{name}”? They will disappear from assistant search and cannot be recalled again. This cannot be undone.',
        archiveBatchRestored: 'Restored {count} memory(ies) to the workspace memory list.',
        archiveBatchDeleted: 'Permanently deleted {count} memory(ies).',
        archiveWholeBatchHint: 'A whole-archived workspace can only be restored with “Restore workspace”; memories here can only be permanently deleted, one by one or in bulk.',
        supplementOpen: 'Memory supplement',
        supplementBack: 'Back to settings',
        supplementHeading: 'Memory supplement',
        supplementNote: 'Create initial memories for a workspace that has no memories yet. Use one or more sessions created before the plugin was installed; archived, deleted, subagent, side, and supplement sessions are skipped, and the workspace must have at least one usable session.',
        supplementWorkspaceLabel: 'Workspace',
        supplementWorkspaceSelect: 'Select a workspace…',
        supplementWorkspaceEmpty: 'No workspace needs memory supplement.',
        supplementWorkspaceSessions: '{count} usable session(s)',
        supplementNoSessions: 'Please check the workspace or session status first.',
        supplementModelLabel: 'DSH model',
        supplementProviderLabel: 'Provider',
        supplementModelSelectLabel: 'Model',
        supplementNoModels: 'No available DSH model was found in this session.',
        supplementModelsLoading: 'Loading DSH models…',
        supplementModelsFailed: 'Could not load DSH models.',
        supplementModeLabel: 'Supplement mode',
        supplementModeDirect: 'Direct summary (default)',
        supplementModeDirectHint: 'Reads old sessions that have no memories and asks the selected model to save initial memories.',
        supplementModeAgent: 'Agent enters the workspace',
        supplementModeAgentHint: 'Starts a separate agent in this workspace; it inspects the project and saves memories itself, without reading old sessions.',
        supplementStart: 'Start supplement',
        supplementRunning: 'Supplementing…',
        supplementRunningHint: 'Summarizing… The time depends on the size of the workspace. You can leave this page and come back later to check.',
        supplementStartBusy: 'Starting…',
        supplementCancel: 'Stop supplement',
        supplementProgressSessions: '{done}/{total} sessions processed · created {created} · updated {updated}',
        supplementProgressAgent: 'The agent is working in the workspace…',
        supplementDone: 'Supplement complete: created {created}, updated {updated}, skipped {skipped}.',
        supplementPartial: 'Supplement finished with {failed} failed session(s): created {created}, updated {updated}.',
        supplementFailed: 'Memory supplement failed. See the error list below.',
        supplementCancelled: 'Supplement stopped. Memories saved before stopping are kept.',
        supplementInProgress: 'A supplement is already running for this workspace.',
        supplementUnavailable: 'Memory supplement is not available in this session.',
        supplementModelUnavailable: 'The selected model is unavailable.',
        supplementErrors: 'Sessions that could not be supplemented',
        supplementRefresh: 'Refresh',
        dashboardTitle: 'Memory dashboard',
        dashboardSubtitle: 'Pick a workspace first, then see a topology centered on it: each session extends outward as an arm, and the newer a memory the closer it sits to the center. Click a memory to reveal its own forgetting curve on the right. The dashboard is read-only and never counts as a review.',
        dashboardWorkspaceLabel: 'Workspace',
        dashboardWorkspaceSelect: 'Select a workspace…',
        dashboardWorkspaceSearch: 'Search workspaces by name or path…',
        dashboardEmptyPrompt: 'Select a workspace above to view its forgetting curve and active memories.',
        dashboardSummaryArchived: 'Archived',
        dashboardNoWorkspaces: 'No DSH workspace is available yet.',
        dashboardLive: 'Live topology',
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
        dashboardCurveNote: 'Weight starts at 100% when written and decays along the power-law curve, keeping a 5% residual at the end of the cycle before moving to the archive.',
        dashboardCurveStart: 'write',
        dashboardCurveEnd: 'cycle end',
        dashboardListHeading: 'Active memories ({count})',
        dashboardPinned: 'Pinned · never forgotten',
        dashboardRemaining: '{remaining} left',
        dashboardWeight: 'Weight {percent}%',
        dashboardArchivedNote: '{count} archived memories are not shown in the topology or the curve.',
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
        dashboardCurveAria: 'Memory forgetting curve.',
        dashboardMetaCycle: 'Cycle {days} days',
        dashboardMetaReview: 'Review rollback {fraction} of a cycle',
        dashboardMetaUpdated: 'Updated {time}',
        dashboardPickerHint: 'Pick a workspace to see a topology centered on it: sessions branch outward and newer memories sit closer to the center. Click a memory to reveal its own forgetting curve.',
        dashboardNoPath: '(no local path linked yet)',
        dashboardWsDesc: 'DSH workspace · memory data stays on this computer',
        dashboardDetachedDesc: 'Detached from the current workspace list · local memories stay viewable',
        dashboardWsActive: 'Active {count}',
        dashboardWsPinned: 'Pinned {count}',
        dashboardWsArchived: 'Archived {count}',
        dashboardEnterTopology: 'Open memory topology →',
        dashboardWorkspaceEmpty: '{name} has no memories yet.',
        dashboardEmptyWorkspaceHint: 'Memories appear here once sessions in this workspace call memory_save or finish an automatic summary.',
        dashboardBackToWorkspaces: 'Back to workspaces',
        dashboardTopoHeading: 'Memory topology',
        dashboardTopoSummary: '{sessions} sessions · {count} active memories',
        dashboardTopoAria: 'Memory topology centered on the workspace: sessions extend outward, newer memories sit closer to the center',
        dashboardNodeAria: '{title}, weight {percent}. Click to view this memory’s forgetting curve.',
        dashboardCoreSub: 'Workspace · {count} memories',
        dashboardOtherSessions: 'Other sessions',
        dashboardSessionUnknown: 'Unknown session',
        dashboardSessionName: 'Session {id}',
        dashboardSessionCount: '{count} memories',
        dashboardLegendPinned: 'Pinned · never forgotten',
        dashboardLegendCenter: 'Center: workspace',
        dashboardTopoNote: 'The center is the workspace; each outward arm is one session, and every memory hangs on the arm of the session that wrote it. Newer memories sit closer to the center. Hover for a summary; click a node to view the forgetting curve of that single memory; click a blank area or the node again to deselect.',
        dashboardDetailEmpty: 'Click a memory node in the topology (or a memory in the list below) to see its own forgetting curve, weight and remaining time here.',
        dashboardDetailEmptyHint: 'No memory selected · no curve is shown.',
        dashboardDetailClose: 'Close this memory’s curve',
        dashboardStatWeight: 'Current weight',
        dashboardStatRemaining: 'Remaining time',
        dashboardStatUpdated: 'Last updated',
        dashboardStatPosition: 'Position in cycle',
        dashboardCurveResidual: 'residual 5%',
        dashboardCurveAriaDetail: 'Forgetting curve of this memory, current weight {percent}',
        dashboardCurveNoteDetail: 'Weight starts at 100% when written and decays along the power-law curve, keeping a 5% residual at the end of the cycle before moving to the archive. The highlighted dot marks where this memory currently sits (time coordinate {time}).',
        dashboardCurveNotePinned: 'Pinned memory: its weight stays at 100% and it is never forgotten or archived.',
        dashboardTipFoot: 'Click to view this memory’s own forgetting curve',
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
        retentionHint: '记忆从写入那一刻开始衰减。所选周期就是完整遗忘期限：权重从 1 开始沿幂律曲线衰减，到周期结束时保留 5% 残值（0.05），记忆会自动移入归档区。复习会把该记忆在曲线上的位置往回移动所选周期的一个比例。固定记忆永不被自动遗忘。归档记忆不会提供给助手的记忆工具，也不会进入自动记忆索引、仪表盘或主记忆列表；它们只显示在「记忆归档区」，供你查看、恢复或彻底删除。',
        retentionCycleLabel: '记忆周期',
        retentionCycle7: '7 天',
        retentionCycle14: '14 天（默认）',
        retentionCycle28: '28 天',
        retentionReviewLabel: '每次复习的回拨幅度',
        retentionReviewEighth: '1/8 个周期',
        retentionReviewQuarter: '1/4 个周期（默认）',
        retentionReviewThird: '1/3 个周期',
        retentionReviewHint: '成功复习会把记忆沿曲线往回移动所选周期的一个比例。计入复习的操作是：memory_search 最终返回给助手的命中、成功 memory_read，以及 memory_save 更新；系统提示自动注入和设置页浏览搜索不计入复习。',
        recallWeightingLabel: '回忆权重',
        recallWeightingOff: '关闭（只看相关性）',
        recallWeightingWeak: '弱（0.15）',
        recallWeightingStandard: '标准（0.25，默认）',
        recallWeightingStrong: '强（0.5）',
        recallWeightingHint: '记忆当前权重（回忆强度）在多大程度上影响谁先被想起：回忆激活度 = 归一化相关度 + β × ln(权重)。β 越大，权重高的记忆越容易被想起；设为 0 恢复纯相关性排序。权重代表记忆强度，不代表真实性或内容重要性。系统提示索引顺序、memory_search 结果、memory_read 与 memory_list 都会显示当前权重；设置页里的记忆搜索仍只看相关性。',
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
        archiveOpen: '记忆归档区',
        archiveBack: '返回设置',
        unnamedWorkspace: '未命名工作区',
        workspaceActionArchive: '归档工作区',
        workspaceActionDelete: '删除工作区',
        workspaceArchivedNotice: '工作区「{name}」已归档：已从工作区列表、仪表盘与助手中隐藏，其中的记忆仍保留在记忆归档区。',
        workspaceDeletedNotice: '已彻底删除工作区「{name}」，共从本机移除 {count} 条记忆。',
        workspaceDeleteConfirm: '彻底删除工作区「{name}」及其全部 {count} 条记忆？此操作只移除本机上的记忆数据（不会删除 DSH 工作区、会话或文件），无法撤销；工作区会保持隐藏，直到再次产生新记忆才会重新出现。',
        archiveHeading: '记忆归档区',
        archiveNote: '整区归档的工作区与单独归档的记忆会按工作区集中显示在这里。它们不会提供给助手工具、自动记忆索引、仪表盘和设置页记忆列表。恢复工作区后它会重新出现在工作区列表；此前单独归档的记忆仍留在归档区。',
        archiveLoading: '正在读取归档区…',
        archiveLoadFailed: '无法读取归档区。',
        archiveEmpty: '归档区里还没有已归档的记忆或工作区。',
        archiveCount: '共 {count} 条归档记忆',
        archiveWorkspaceArchivedBadge: '工作区已归档',
        archiveRestoreWorkspace: '恢复工作区',
        archiveDeleteWorkspace: '彻底删除工作区',
        archiveRestoreWorkspaceNote: '恢复工作区后，它会重新出现在工作区列表并可被助手使用；此前单独归档的记忆仍留在归档区。',
        archiveEmptyWorkspace: '这个已归档的工作区没有记忆。',
        archiveDeleteMemory: '彻底删除',
        archiveWorkspaceRestored: '工作区「{name}」已恢复。',
        archiveSelectAll: '全选本组',
        archiveBatchRestore: '批量恢复（{count}）',
        archiveBatchDelete: '批量彻底删除（{count}）',
        archiveBatchDeleteConfirm: '确定永久删除工作区「{name}」归档区中选中的 {count} 条记忆吗？删除后助手将无法再检索或回忆它们，此操作无法撤销。',
        archiveBatchRestored: '已恢复 {count} 条记忆，它们已回到工作区记忆列表。',
        archiveBatchDeleted: '已彻底删除 {count} 条记忆。',
        archiveWholeBatchHint: '整区归档的工作区只能通过「恢复工作区」整体恢复；这里的记忆只能逐条或批量彻底删除。',
        supplementOpen: '记忆补充',
        supplementBack: '返回设置',
        supplementHeading: '记忆补充',
        supplementNote: '为还没有任何记忆的工作区补充初始记忆。会读取安装本插件之前创建的旧会话；已归档、已删除、子代理、侧边会话以及记忆补充自己产生的会话会被跳过，并且该工作区至少要有一个可用会话。',
        supplementWorkspaceLabel: '工作区',
        supplementWorkspaceSelect: '请选择工作区…',
        supplementWorkspaceEmpty: '没有需要补充记忆的工作区。',
        supplementWorkspaceSessions: '可用会话 {count} 个',
        supplementNoSessions: '请先检查工作区或会话状态',
        supplementModelLabel: 'DSH 模型',
        supplementProviderLabel: '提供方',
        supplementModelSelectLabel: '模型',
        supplementNoModels: '当前会话没有可用的 DSH 模型。',
        supplementModelsLoading: '正在读取 DSH 模型…',
        supplementModelsFailed: '读取 DSH 模型失败。',
        supplementModeLabel: '补充方式',
        supplementModeDirect: '直接总结（默认）',
        supplementModeDirectHint: '读取没有记忆的旧会话，交给所选模型总结并保存初始记忆。',
        supplementModeAgent: '由 Agent 进入工作区补充',
        supplementModeAgentHint: '在本工作区启动一个独立 Agent，由它检查项目并自行保存记忆，不读取旧会话。',
        supplementStart: '开始补充',
        supplementRunning: '补充中…',
        supplementRunningHint: '正在总结中，速度由工作区体量决定，可以退出此页面，稍后来查看',
        supplementStartBusy: '启动中…',
        supplementCancel: '停止补充',
        supplementProgressSessions: '已处理 {done}/{total} 个会话 · 新建 {created} · 更新 {updated}',
        supplementProgressAgent: 'Agent 正在工作区中补充记忆…',
        supplementDone: '补充完成：新建 {created} 条，更新 {updated} 条，跳过 {skipped} 条。',
        supplementPartial: '补充结束，有 {failed} 个会话失败：新建 {created} 条，更新 {updated} 条。',
        supplementFailed: '记忆补充失败，请查看下方错误列表。',
        supplementCancelled: '补充已停止，停止前保存的记忆会保留。',
        supplementInProgress: '这个工作区已经有补充任务在运行。',
        supplementUnavailable: '当前会话无法使用记忆补充。',
        supplementModelUnavailable: '所选模型当前不可用。',
        supplementErrors: '未能补充的会话',
        supplementRefresh: '刷新',
        dashboardTitle: '记忆仪表盘',
        dashboardSubtitle: '先选择工作区，再查看以工作区为中心的记忆拓扑：不同会话的分支从中心向四周延伸，记忆越新离中心越近；点击某条记忆后，在右侧查看这条记忆自己的遗忘曲线。仪表盘只读，不会算作复习。',
        dashboardWorkspaceLabel: '工作区',
        dashboardWorkspaceSelect: '请选择工作区…',
        dashboardWorkspaceSearch: '按名称或路径搜索工作区…',
        dashboardEmptyPrompt: '先在上方选择一个工作区，再查看它的遗忘曲线和活跃记忆。',
        dashboardSummaryArchived: '已归档',
        dashboardNoWorkspaces: '暂无可选的 DSH 工作区。',
        dashboardLive: '实时拓扑',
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
        dashboardCurveNote: '权重从写入时的 100% 沿幂律曲线衰减，到周期结束时保留 5% 残值并自动归档。',
        dashboardCurveStart: '写入',
        dashboardCurveEnd: '周期结束',
        dashboardListHeading: '活跃记忆（{count}）',
        dashboardPinned: '已固定 · 永不遗忘',
        dashboardRemaining: '剩余 {remaining}',
        dashboardWeight: '权重 {percent}%',
        dashboardArchivedNote: '已归档 {count} 条记忆，不在拓扑与曲线中显示。',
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
        dashboardCurveAria: '记忆遗忘曲线。',
        dashboardMetaCycle: '周期 {days} 天',
        dashboardMetaReview: '每次复习回拨 {fraction} 个周期',
        dashboardMetaUpdated: '更新于 {time}',
        dashboardPickerHint: '选择工作区后，会以工作区为中心显示记忆拓扑：不同会话的分支从中心向四周延伸，记忆越新离中心越近。点击某条记忆，才会显示这条记忆单独的遗忘曲线。',
        dashboardNoPath: '（尚未关联本地路径）',
        dashboardWsDesc: 'DSH 桌面工作区 · 记忆数据保存在本机',
        dashboardDetachedDesc: '已脱离当前 DSH 工作区列表 · 仍可查看本机记忆',
        dashboardWsActive: '活跃 {count}',
        dashboardWsPinned: '固定 {count}',
        dashboardWsArchived: '已归档 {count}',
        dashboardEnterTopology: '进入记忆拓扑 →',
        dashboardWorkspaceEmpty: '{name} 还没有任何记忆。',
        dashboardEmptyWorkspaceHint: '当这个工作区里的会话调用 memory_save 或完成自动总结后，记忆会出现在这里。',
        dashboardBackToWorkspaces: '返回工作区列表',
        dashboardTopoHeading: '记忆拓扑',
        dashboardTopoSummary: '{sessions} 个会话 · {count} 条活跃记忆',
        dashboardTopoAria: '以工作区为中心的记忆拓扑：不同会话在四周延伸，记忆越新离中心越近',
        dashboardNodeAria: '{title}，权重 {percent}，点击查看这条记忆的遗忘曲线',
        dashboardCoreSub: '工作区 · {count} 条记忆',
        dashboardOtherSessions: '其他会话',
        dashboardSessionUnknown: '未知会话',
        dashboardSessionName: '会话 {id}',
        dashboardSessionCount: '{count} 条记忆',
        dashboardLegendPinned: '固定记忆 · 永不遗忘',
        dashboardLegendCenter: '中心：工作区',
        dashboardTopoNote: '中心是工作区；从中心向外延伸的是不同会话的分支，每条记忆挂在它所属会话的臂上。记忆越新，离中心越近。悬停查看摘要，点击节点查看这条记忆自己的遗忘曲线；点击空白处或再点一次可取消选中。',
        dashboardDetailEmpty: '点击拓扑里的记忆节点（或下方列表中的记忆），这里会显示这一条记忆自己的遗忘曲线、权重与剩余时间。',
        dashboardDetailEmptyHint: '未选中记忆时，不显示任何曲线。',
        dashboardDetailClose: '关闭这条记忆的曲线',
        dashboardStatWeight: '当前权重',
        dashboardStatRemaining: '剩余时间',
        dashboardStatUpdated: '上次更新',
        dashboardStatPosition: '在周期中的位置',
        dashboardCurveResidual: '残值 5%',
        dashboardCurveAriaDetail: '这条记忆的遗忘曲线，当前权重 {percent}',
        dashboardCurveNoteDetail: '权重从写入时的 100% 沿幂律曲线衰减，到周期结束时保留 5% 残值并自动归档。高亮点是这条记忆当前所在的位置（时间坐标 {time}）。',
        dashboardCurveNotePinned: '固定记忆：权重始终保持 100%，不衰减、不归档。',
        dashboardTipFoot: '点击查看这条记忆自己的遗忘曲线',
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
      DASH_TOPO,
      DASH_PLOT,
      dashboardCurveWeight,
      formatDashboardPercent,
      shortMemoryTitle,
      buildDashboardTopology,
      dashboardNodeLabel,
      dashboardSessionShort,
      workspaceDisplayName,
      withWorkspaceLabels,
      pruneArchiveSelection,
      filterWorkspaceList,
      pickerReduce,
      dashboardMemoryTitle,
      dashboardUpdatedMs,
      visibleDashboardMemories,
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
            recallWeighting: DEFAULT_RECALL_WEIGHTING,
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
          const [dashboardHover, setDashboardHoverState] = useState(null)
          const [dashSelectedId, setDashSelectedId] = useState('')
          const [dashRemain, setDashRemain] = useState(15)
          const [dashSearch, setDashSearch] = useState('')
          const [dashWorkspaceQuery, setDashWorkspaceQuery] = useState('')
          const [dashType, setDashType] = useState('all')
          const [dashPinned, setDashPinned] = useState(false)
          const [dashSort, setDashSort] = useState('urgency')

          const [workspaceNotice, setWorkspaceNotice] = useState('')
          const [workspaceError, setWorkspaceError] = useState('')
          const [workspaceBusy, setWorkspaceBusy] = useState('')
          const [archiveGroups, setArchiveGroups] = useState([])
          const [archiveLoading, setArchiveLoading] = useState(false)
          const [archiveLoaded, setArchiveLoaded] = useState(false)
          const [archiveError, setArchiveError] = useState('')
          const [archiveNotice, setArchiveNotice] = useState('')
          const [archiveActionError, setArchiveActionError] = useState('')
          const [archiveBusy, setArchiveBusy] = useState('')
          const [archiveTick, setArchiveTick] = useState(0)
          const [archiveSelected, setArchiveSelected] = useState(() => ({}))
          const [supplementWorkspaces, setSupplementWorkspaces] = useState([])
          const [supplementWorkspacesLoading, setSupplementWorkspacesLoading] = useState(false)
          const [supplementWorkspacesError, setSupplementWorkspacesError] = useState('')
          const [supplementWorkspaceId, setSupplementWorkspaceId] = useState('')
          const [supplementProviders, setSupplementProviders] = useState([])
          const [supplementModelsLoading, setSupplementModelsLoading] = useState(false)
          const [supplementModelsError, setSupplementModelsError] = useState('')
          const [supplementProvider, setSupplementProvider] = useState('')
          const [supplementModel, setSupplementModel] = useState('')
          const [supplementMode, setSupplementMode] = useState('direct')
          const [supplementJob, setSupplementJob] = useState(null)
          const [supplementStarting, setSupplementStarting] = useState(false)
          const [supplementError, setSupplementError] = useState('')
          const [supplementNotice, setSupplementNotice] = useState('')
          const [supplementRefreshTick, setSupplementRefreshTick] = useState(0)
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
          const dashRemainRef = useRef(15)
          const dashListRef = useRef(null)
          const supplementPreviousStatusRef = useRef('')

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
              recallWeighting: normalizeRecallWeighting(value.recallWeighting),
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
            if (view !== 'archive') return undefined
            let cancelled = false
            setArchiveLoading(true)
            setArchiveError('')
            setArchiveActionError('')
              requestJson('/archive')
              .then(data => {
                if (cancelled) return
                const groups = Array.isArray(data.groups) ? data.groups : []
                setArchiveGroups(groups)
                setArchiveSelected(previous => pruneArchiveSelection(previous, groups))
                setArchiveLoaded(true)
              })
              .catch(caught => {
                if (cancelled) return
                setArchiveError(caught?.message || t('archiveLoadFailed'))
                setArchiveLoaded(true)
              })
              .finally(() => {
                if (!cancelled) setArchiveLoading(false)
              })
            return () => { cancelled = true }
          }, [view, archiveTick])

          useEffect(() => {
            if (view !== 'supplement') return undefined
            let cancelled = false
            setSupplementWorkspacesLoading(true)
            setSupplementWorkspacesError('')
            setSupplementModelsLoading(true)
            setSupplementModelsError('')
            requestJson('/supplement/workspaces')
              .then(data => {
                if (cancelled) return
                const list = Array.isArray(data.workspaces) ? data.workspaces : []
                setSupplementWorkspaces(list)
                setSupplementWorkspaceId(previous => (previous && list.some(item => item.id === previous) ? previous : ''))
              })
              .catch(caught => {
                if (!cancelled) setSupplementWorkspacesError(caught?.message || t('saveFailed'))
              })
              .finally(() => {
                if (!cancelled) setSupplementWorkspacesLoading(false)
              })
            requestJson('/supplement/models')
              .then(data => {
                if (cancelled) return
                const providers = (Array.isArray(data.providers) ? data.providers : [])
                  .filter(provider => provider && Array.isArray(provider.models) && provider.models.length > 0)
                setSupplementProviders(providers)
                setSupplementProvider(previous => (
                  previous && providers.some(provider => provider.id === previous)
                    ? previous
                    : (providers[0]?.id || '')
                ))
              })
              .catch(caught => {
                if (!cancelled) setSupplementModelsError(caught?.message || t('supplementModelsFailed'))
              })
              .finally(() => {
                if (!cancelled) setSupplementModelsLoading(false)
              })
            return () => { cancelled = true }
          }, [view, supplementRefreshTick])

          useEffect(() => {
            if (!supplementProvider) {
              setSupplementModel('')
              return
            }
            const provider = supplementProviders.find(item => item.id === supplementProvider)
            const models = Array.isArray(provider?.models) ? provider.models : []
            setSupplementModel(previous => (
              previous && models.some(model => model.id === previous) ? previous : (models[0]?.id || '')
            ))
          }, [supplementProvider, supplementProviders])

          useEffect(() => {
            if (view !== 'supplement' || !supplementJob || supplementJob.status !== 'running') return undefined
            let cancelled = false
            const poll = async () => {
              try {
                const data = await requestJson(`/supplement/status?jobId=${encodeURIComponent(supplementJob.id)}`)
                if (cancelled || !data?.job) return
                setSupplementJob(previous => (previous && previous.id === data.job.id ? { ...previous, ...data.job } : data.job))
              } catch {
                // Keep the last known progress; the next poll retries.
              }
            }
            const timer = window.setInterval(poll, 1500)
            return () => {
              cancelled = true
              window.clearInterval(timer)
            }
          }, [view, supplementJob?.id, supplementJob?.status])

          useEffect(() => {
            if (!supplementJob) return
            if (supplementJob.status === 'running') {
              supplementPreviousStatusRef.current = 'running'
              return
            }
            if (supplementPreviousStatusRef.current !== 'running') {
              supplementPreviousStatusRef.current = supplementJob.status
              return
            }
            supplementPreviousStatusRef.current = supplementJob.status
            if (supplementJob.status === 'completed') {
              setSupplementNotice(tf('supplementDone', {
                created: supplementJob.created,
                updated: supplementJob.updated,
                skipped: supplementJob.skipped,
              }))
            } else if (supplementJob.status === 'partial') {
              setSupplementNotice(tf('supplementPartial', {
                created: supplementJob.created,
                updated: supplementJob.updated,
                failed: supplementJob.failedSessions,
              }))
            } else if (supplementJob.status === 'cancelled') {
              setSupplementNotice(t('supplementCancelled'))
            } else {
              setSupplementError(t('supplementFailed'))
            }
            setSupplementRefreshTick(value => value + 1)
            void loadWorkspaces()
          }, [supplementJob?.status, supplementJob?.id])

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
            // The settings browser only lists active memories; archived
            // memories live in the dedicated memory archive area.
            const params = new URLSearchParams({ workspaceId, state: 'active' })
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
          }, [workspaceId, typeFilter, query, semantic, requestTick])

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

          async function archiveSelectedWorkspace() {
            if (!workspaceId || workspaceBusy) return
            const wsId = workspaceId
            const labeled = withWorkspaceLabels(workspaces, t('unnamedWorkspace')).find(item => item.id === wsId)
            const name = workspaceLabel(labeled || workspace || { id: wsId })
            setWorkspaceNotice('')
            setWorkspaceError('')
            setWorkspaceBusy('archive')
            try {
              await requestJson('/workspace/archive', { method: 'POST', body: { workspaceId: wsId } })
              setWorkspaceNotice(tf('workspaceArchivedNotice', { name }))
              await loadWorkspaces()
            } catch (caught) {
              setWorkspaceError(caught?.message || String(caught))
            } finally {
              setWorkspaceBusy('')
            }
          }

          async function deleteSelectedWorkspace() {
            if (!workspaceId || workspaceBusy) return
            const wsId = workspaceId
            const target = workspace
            const labeled = withWorkspaceLabels(workspaces, t('unnamedWorkspace')).find(item => item.id === wsId)
            const name = workspaceLabel(labeled || target || { id: wsId })
            const count = target ? (Number(target.activeCount) || 0) + (Number(target.archivedCount) || 0) : 0
            let confirmed = false
            try {
              confirmed = window.confirm(tf('workspaceDeleteConfirm', { name, count }))
            } catch {
              confirmed = false
            }
            if (!confirmed) return
            setWorkspaceNotice('')
            setWorkspaceError('')
            setWorkspaceBusy('delete')
            try {
              const data = await requestJson('/workspace/delete', { method: 'POST', body: { workspaceId: wsId } })
              setWorkspaceNotice(tf('workspaceDeletedNotice', { name, count: Number(data.removed) || 0 }))
              setDetail(null)
              setIsNew(false)
              setSelected(new Set())
              await loadWorkspaces()
            } catch (caught) {
              setWorkspaceError(caught?.message || String(caught))
            } finally {
              setWorkspaceBusy('')
            }
          }

          function archiveGroupLabel(group) {
            const labeled = withWorkspaceLabels(archiveGroups, t('unnamedWorkspace')).find(item => item.id === group.id)
            return workspaceDisplayName(labeled || group, t('unnamedWorkspace'))
          }

          async function restoreArchivedWorkspace(group) {
            if (!group || archiveBusy) return
            const name = archiveGroupLabel(group)
            setArchiveNotice('')
            setArchiveActionError('')
            setArchiveBusy('restore-workspace:' + group.id)
            try {
              await requestJson('/workspace/restore', { method: 'POST', body: { workspaceId: group.id } })
              setArchiveNotice(tf('archiveWorkspaceRestored', { name }))
              await loadWorkspaces()
              setArchiveTick(value => value + 1)
            } catch (caught) {
              setArchiveActionError(caught?.message || String(caught))
            } finally {
              setArchiveBusy('')
            }
          }

          async function deleteArchivedWorkspace(group) {
            if (!group || archiveBusy) return
            const name = archiveGroupLabel(group)
            let confirmed = false
            try {
              confirmed = window.confirm(tf('workspaceDeleteConfirm', {
                name,
                count: Number(group.totalArchived) || 0,
              }))
            } catch {
              confirmed = false
            }
            if (!confirmed) return
            setArchiveNotice('')
            setArchiveActionError('')
            setArchiveBusy('delete-workspace:' + group.id)
            try {
              const data = await requestJson('/workspace/delete', { method: 'POST', body: { workspaceId: group.id } })
              setArchiveNotice(tf('workspaceDeletedNotice', { name, count: Number(data.removed) || 0 }))
              await loadWorkspaces()
              setArchiveTick(value => value + 1)
            } catch (caught) {
              setArchiveActionError(caught?.message || String(caught))
            } finally {
              setArchiveBusy('')
            }
          }

          async function restoreArchivedMemory(group, memory) {
            if (!group || !memory || archiveBusy) return
            setArchiveNotice('')
            setArchiveActionError('')
            setArchiveBusy('restore-memory:' + memory.id)
            try {
              await requestJson('/memory/restore', { method: 'POST', body: { workspaceId: group.id, id: memory.id } })
              setArchiveNotice(t('memoryRestored'))
              await loadWorkspaces(workspaceId || undefined)
              setArchiveTick(value => value + 1)
            } catch (caught) {
              setArchiveActionError(caught?.message || String(caught))
            } finally {
              setArchiveBusy('')
            }
          }

          async function deleteArchivedMemory(group, memory) {
            if (!group || !memory || archiveBusy) return
            let confirmed = false
            try {
              confirmed = window.confirm(t('confirmDelete'))
            } catch {
              confirmed = false
            }
            if (!confirmed) return
            setArchiveNotice('')
            setArchiveActionError('')
            setArchiveBusy('delete-memory:' + memory.id)
            try {
              await requestJson('/memory/delete', {
                method: 'POST',
                body: { workspaceId: group.id, id: memory.id, state: 'any' },
              })
              setArchiveNotice(t('memoryDeleted'))
              await loadWorkspaces(workspaceId || undefined)
              setArchiveTick(value => value + 1)
            } catch (caught) {
              setArchiveActionError(caught?.message || String(caught))
            } finally {
              setArchiveBusy('')
            }
          }

          function archiveSelectionFor(groupId) {
            const ids = archiveSelected[groupId]
            return Array.isArray(ids) ? ids : []
          }

          function toggleArchiveSelected(groupId, id) {
            setArchiveSelected(previous => {
              const current = Array.isArray(previous[groupId]) ? previous[groupId] : []
              const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
              return { ...previous, [groupId]: next }
            })
          }

          function toggleArchiveGroupSelected(groupId, ids) {
            setArchiveSelected(previous => {
              const current = Array.isArray(previous[groupId]) ? previous[groupId] : []
              const allSelected = ids.length > 0 && ids.every(id => current.includes(id))
              return { ...previous, [groupId]: allSelected ? [] : ids.slice() }
            })
          }

          function dropArchiveSelection(groupId, doneIds) {
            setArchiveSelected(previous => {
              const current = Array.isArray(previous[groupId]) ? previous[groupId] : []
              const next = current.filter(id => !doneIds.includes(id))
              return { ...previous, [groupId]: next }
            })
          }

          async function runArchiveBatch(group, action) {
            if (!group || archiveBusy) return
            if (action !== 'restore' && action !== 'delete') return
            const whole = group.wholeArchived === true
            if (action === 'restore' && whole) return
            const memories = Array.isArray(group.memories) ? group.memories : []
            const available = new Set(memories.map(memory => memory.id))
            const ids = archiveSelectionFor(group.id).filter(id => available.has(id))
            if (ids.length === 0) return
            const name = archiveGroupLabel(group)
            if (action === 'delete') {
              let confirmed = false
              try {
                confirmed = window.confirm(tf('archiveBatchDeleteConfirm', { name, count: ids.length }))
              } catch {
                confirmed = false
              }
              if (!confirmed) return
            }
            setArchiveNotice('')
            setArchiveActionError('')
            setArchiveBusy('batch-' + action + ':' + group.id)
            try {
              const data = await requestJson('/memories/batch', {
                method: 'POST',
                body: { workspaceId: group.id, action, ids },
              })
              const succeeded = Array.isArray(data.succeeded) ? data.succeeded : []
              const failed = Array.isArray(data.failed) ? data.failed : []
              if (succeeded.length > 0) {
                dropArchiveSelection(group.id, succeeded)
                if (failed.length === 0) {
                  setArchiveNotice(tf(action === 'restore' ? 'archiveBatchRestored' : 'archiveBatchDeleted', { count: succeeded.length }))
                }
              }
              if (failed.length > 0) {
                const first = failed[0] || {}
                const reason = first.message || first.code || ''
                setArchiveActionError(tf('batchFailed', { ok: succeeded.length, failed: failed.length, reason }))
              }
              await loadWorkspaces(workspaceId || undefined)
              setArchiveTick(value => value + 1)
            } catch (caught) {
              setArchiveActionError(caught?.message || String(caught))
            } finally {
              setArchiveBusy('')
            }
          }

          const workspace = workspaces.find(item => item.id === workspaceId) || null
          const workspaceChoices = withWorkspaceLabels(workspaces, t('unnamedWorkspace'))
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
            const recallWeighting = normalizeRecallWeighting(settings.recallWeighting)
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
              { op: 'set', path: ['recallWeighting'], value: recallWeighting },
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
            const name = workspaceDisplayName(item, t('unnamedWorkspace'))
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
                [['archive', 'batchArchive'], ['pin', 'batchPin'], ['unpin', 'batchUnpin']].map(([action, key]) => {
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
                // Fixed-size list window: long workspaces scroll inside this
                // box instead of stretching the settings page.
                h('div', {
                  style: s.memoryListWindow,
                  role: 'list',
                  'aria-label': tf('listHeading', { total: listLoaded ? listInfo.total : listMemories.length }),
                },
                  listMemories.map(memory => {
                    const isCurrent = !isNew && Boolean(detail && detail.id === memory.id)
                    const active = pendingDetailId === memory.id || (isCurrent && pendingDetailId === '')
                    const itemStyle = active
                      ? { ...s.item, ...s.itemActive }
                      : isCurrent ? { ...s.item, opacity: 0.6 } : s.item
                    return h('div', { key: memory.id, style: itemStyle, role: 'listitem' },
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
                ),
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
                      items: workspaceChoices,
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
                workspace && h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: wsLoading || workspaceBusy !== '' ? 0.55 : 1 },
                  disabled: wsLoading || workspaceBusy !== '',
                  onClick: () => { void archiveSelectedWorkspace() },
                }, workspaceBusy === 'archive' ? t('working') : t('workspaceActionArchive')),
                workspace && h('button', {
                  type: 'button',
                  style: { ...s.button, ...s.danger, opacity: wsLoading || workspaceBusy !== '' ? 0.55 : 1 },
                  disabled: wsLoading || workspaceBusy !== '',
                  onClick: () => { void deleteSelectedWorkspace() },
                }, workspaceBusy === 'delete' ? t('working') : t('workspaceActionDelete')),
              ),
              (workspaceNotice || workspaceError) && h('div', {
                role: workspaceError ? 'alert' : 'status',
                style: workspaceError
                  ? { ...s.error, marginTop: 10, padding: '8px 4px' }
                  : { ...s.notice, marginTop: 10, padding: '8px 4px' },
              }, workspaceError || workspaceNotice),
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

          function renderArchive() {
            const labeledGroups = withWorkspaceLabels(archiveGroups, t('unnamedWorkspace'))
            const busy = archiveBusy !== ''
            const messageError = archiveActionError || archiveError
            const message = messageError || archiveNotice
            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('archiveHeading')),
              h('p', { style: s.hint }, t('archiveNote')),
              message && h('div', {
                role: messageError ? 'alert' : 'status',
                style: messageError
                  ? { ...s.error, marginTop: 10, padding: '8px 4px' }
                  : { ...s.notice, marginTop: 10, padding: '8px 4px' },
              }, message),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: archiveLoading ? 0.55 : 1 },
                  disabled: archiveLoading,
                  onClick: () => setArchiveTick(value => value + 1),
                }, t('refresh')),
              ),
              archiveLoading && !archiveLoaded
                ? h('div', { style: { ...s.note, marginTop: 12 } }, t('archiveLoading'))
                : labeledGroups.length === 0
                  ? (archiveLoaded ? h('div', { style: { ...s.note, marginTop: 12 } }, t('archiveEmpty')) : null)
                  : h('div', { style: { marginTop: 4 } }, labeledGroups.map(group => {
                const whole = group.wholeArchived === true
                const groupName = workspaceDisplayName(group, t('unnamedWorkspace'))
                const groupId = group.id
                const memories = Array.isArray(group.memories) ? group.memories : []
                const selectedIds = archiveSelectionFor(groupId).filter(id => memories.some(memory => memory.id === id))
                const selectedCount = selectedIds.length
                const allGroupSelected = memories.length > 0 && selectedCount === memories.length
                const groupBatchDisabled = busy || selectedCount === 0
                return h('div', { key: groupId, style: { ...s.item, display: 'block', marginTop: 14 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
                    h('div', { style: s.itemTitleRow },
                      h('span', { style: s.itemTitle }, groupName),
                      whole && h('span', { style: s.badge }, t('archiveWorkspaceArchivedBadge')),
                      group.detached === true && h('span', { style: s.badge }, t('detachedBadge')),
                      h('span', { style: s.badge }, tf('archiveCount', { count: memories.length })),
                    ),
                    whole && h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                      h('button', {
                        type: 'button',
                        style: { ...s.button, opacity: busy ? 0.55 : 1 },
                        disabled: busy,
                        onClick: () => { void restoreArchivedWorkspace(group) },
                      }, archiveBusy === 'restore-workspace:' + groupId ? t('working') : t('archiveRestoreWorkspace')),
                      h('button', {
                        type: 'button',
                        style: { ...s.button, ...s.danger, opacity: busy ? 0.55 : 1 },
                        disabled: busy,
                        onClick: () => { void deleteArchivedWorkspace(group) },
                      }, archiveBusy === 'delete-workspace:' + groupId ? t('working') : t('archiveDeleteWorkspace')),
                    ),
                  ),
                  group.path && h('div', { style: s.metaLine }, String(group.path)),
                  whole && h('div', { style: s.hint }, t('archiveRestoreWorkspaceNote')),
                  whole && h('div', { style: s.hint }, t('archiveWholeBatchHint')),
                  memories.length > 0 && h('div', {
                    style: s.archiveBatchBar,
                    role: 'group',
                    'aria-label': t('batchGroupLabel'),
                  },
                    h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 } },
                      h('input', {
                        type: 'checkbox',
                        checked: allGroupSelected,
                        disabled: busy,
                        'aria-label': t('archiveSelectAll'),
                        ref: element => { if (element) element.indeterminate = selectedCount > 0 && !allGroupSelected },
                        onChange: () => toggleArchiveGroupSelected(groupId, memories.map(memory => memory.id)),
                      }),
                      h('span', {}, t('archiveSelectAll')),
                    ),
                    h('div', { style: { ...s.batchButtons, alignItems: 'center' } },
                      h('span', { style: { ...s.hint, margin: '0 4px 0 0' } }, tf('batchHint', { count: selectedCount })),
                      !whole && h('button', {
                        type: 'button',
                        style: { ...s.button, opacity: groupBatchDisabled ? 0.55 : 1 },
                        disabled: groupBatchDisabled,
                        onClick: () => { void runArchiveBatch(group, 'restore') },
                      }, archiveBusy === 'batch-restore:' + groupId ? t('working') : tf('archiveBatchRestore', { count: selectedCount })),
                      h('button', {
                        type: 'button',
                        style: { ...s.button, ...s.danger, opacity: groupBatchDisabled ? 0.55 : 1 },
                        disabled: groupBatchDisabled,
                        onClick: () => { void runArchiveBatch(group, 'delete') },
                      }, archiveBusy === 'batch-delete:' + groupId ? t('working') : tf('archiveBatchDelete', { count: selectedCount })),
                    ),
                  ),
                  memories.length === 0
                    ? h('div', { style: { ...s.note, marginTop: 10 } }, t('archiveEmptyWorkspace'))
                    : memories.map(memory => h('div', { key: memory.id, style: { ...s.item, marginTop: 8 } },
                      h('input', {
                        type: 'checkbox',
                        checked: selectedIds.includes(memory.id),
                        disabled: busy,
                        'aria-label': memory.title,
                        onChange: () => toggleArchiveSelected(groupId, memory.id),
                        style: { marginTop: 2 },
                      }),
                      h('div', { style: s.itemMain },
                        h('div', { style: s.itemTitleRow },
                          h('span', { style: s.itemTitle }, memory.title),
                          memory.pinned === true && h('span', { style: s.badge }, t('pinnedBadge')),
                          h('span', { style: s.badge }, t('archivedBadge')),
                          h('span', { style: s.badge }, typeLabel(memory.type)),
                        ),
                        h('div', { style: s.itemDesc }, memory.snippet || memory.description || ''),
                        h('div', { style: s.metaLine }, formatTime(memory.updatedAt)),
                      ),
                      h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' } },
                        !whole && h('button', {
                          type: 'button',
                          style: { ...s.button, opacity: busy ? 0.55 : 1 },
                          disabled: busy,
                          onClick: () => { void restoreArchivedMemory(group, memory) },
                        }, archiveBusy === 'restore-memory:' + memory.id ? t('working') : t('restoreMemory')),
                        h('button', {
                          type: 'button',
                          style: { ...s.button, ...s.danger, opacity: busy ? 0.55 : 1 },
                          disabled: busy,
                          onClick: () => { void deleteArchivedMemory(group, memory) },
                        }, archiveBusy === 'delete-memory:' + memory.id ? t('working') : t('archiveDeleteMemory')),
                      ),
                    )),
                )
              })),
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

          // Keep the dashboard's selected memory and hover in sync after a
          // refresh: ids that disappeared (archived/removed) are dropped.
          useEffect(() => {
            if (view !== 'dashboard' || !dashboard) return
            const project = dashboard.workspaces && dashboard.workspaces[0]
            const ids = new Set((project && Array.isArray(project.memories) ? project.memories : []).map(memory => String(memory.id)))
            setDashSelectedId(previous => (previous && ids.has(previous) ? previous : ''))
            setDashboardHoverState(previous => (previous && previous.id && ids.has(String(previous.id)) ? previous : null))
          }, [dashboard, view])

          useEffect(() => {
            if (view === 'dashboard') return
            setDashSelectedId('')
            setDashboardHoverState(null)
          }, [view])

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

          function refreshDashboard() {
            dashRemainRef.current = 15
            setDashRemain(15)
            setDashboardTick(value => value + 1)
          }

          useEffect(() => {
            setDashSelectedId('')
            setDashboardHoverState(null)
            setDashType('all')
            setDashSearch('')
            setDashWorkspaceQuery('')
            setDashPinned(false)
            if (dashListRef.current) dashListRef.current.scrollTop = 0
          }, [dashboardWorkspaceId])

          useEffect(() => {
            if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
            const onKeyDown = event => {
              if (!event || event.key !== 'Escape') return
              setDashSelectedId('')
              setDashboardHoverState(null)
            }
            document.addEventListener('keydown', onKeyDown)
            return () => document.removeEventListener('keydown', onKeyDown)
          }, [])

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

          function formatClock(iso) {
            const date = new Date(iso)
            if (!iso || Number.isNaN(date.getTime())) return ''
            const pad = n => String(n).padStart(2, '0')
            return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
          }

          function dashboardSessionLabel(key) {
            if (key === DASH_OTHER_SESSION) return t('dashboardOtherSessions')
            if (!key) return t('dashboardSessionUnknown')
            return tf('dashboardSessionName', { id: dashboardSessionShort(key) })
          }

          function setDashHover(id, source) {
            setDashboardHoverState(previous => {
              if (!id) return previous === null ? previous : null
              if (previous && previous.id === id && previous.source === source) return previous
              return { id, source }
            })
          }

          function toggleDashSelected(id) {
            const key = String(id)
            setDashSelectedId(previous => (previous === key ? '' : key))
          }

          function clearDashSelected() {
            setDashSelectedId('')
            setDashboardHoverState(null)
          }

          // Walks the DOM chain without relying on Element.closest(), which is
          // not available on every SVG element in every engine. Interactive
          // descendants are tagged with data-dash-keep so a click on them never
          // counts as a click on empty space.
          function insideDashInteractive(target) {
            let node = target || null
            let guard = 0
            const stop = typeof document === 'undefined' ? null : document.body
            while (node && guard < 60 && node !== stop) {
              guard += 1
              if (typeof node.getAttribute === 'function') {
                if (node.getAttribute('data-dash-keep')) return true
                const tag = String(node.tagName || '').toUpperCase()
                if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'LABEL' || tag === 'TEXTAREA' || tag === 'OPTION') return true
              }
              node = node.parentNode || null
            }
            return false
          }

          function renderTopologySvg(topo, selectedId, coreName, corePath) {
            const C = DASH_TOPO
            const defs = []
            defs.push(h('radialGradient', { key: 'core', id: 'dshmTopoCore', cx: '36%', cy: '30%', r: '78%' },
              h('stop', { offset: '0%', stopColor: '#f5f3ff' }),
              h('stop', { offset: '28%', stopColor: '#a5b4fc' }),
              h('stop', { offset: '62%', stopColor: '#4f46e5' }),
              h('stop', { offset: '100%', stopColor: '#0b1030' }),
            ))
            const safeId = id => String(id).replace(/[^A-Za-z0-9_-]/g, '_')
            topo.arms.forEach(arm => {
              const x1 = C.cx + C.coreRadius * arm.cos
              const y1 = C.cy + C.coreRadius * arm.sin
              const x2 = C.cx + arm.endR * arm.cos
              const y2 = C.cy + arm.endR * arm.sin
              defs.push(h('linearGradient', {
                key: 'arm-' + arm.key,
                id: 'dshmTopoArm-' + safeId(arm.key),
                gradientUnits: 'userSpaceOnUse',
                x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1),
              },
                h('stop', { offset: '0%', stopColor: arm.color, stopOpacity: 0.08 }),
                h('stop', { offset: '55%', stopColor: arm.color, stopOpacity: 0.42 }),
                h('stop', { offset: '100%', stopColor: arm.color, stopOpacity: 0.78 }),
              ))
            })
            const parts = []
            parts.push(h('defs', { key: 'defs' }, defs))
            ;[96, 170, 244, 318].forEach(r => {
              parts.push(h('circle', { key: 'ring-' + r, cx: C.cx, cy: C.cy, r, fill: 'none', stroke: 'rgba(165,180,252,.09)', strokeWidth: 1, strokeDasharray: '2 7' }))
            })
            parts.push(h('circle', { key: 'orbit', className: 'topo-orbit', cx: C.cx, cy: C.cy, r: 196, fill: 'none', stroke: 'rgba(125,211,252,.2)', strokeWidth: 1, strokeDasharray: '3 10' }))
            // One polyline per arm: core edge -> memory 1 -> memory 2 -> ...,
            // so memories of a session are joined in series as a zigzag. The
            // selected memory highlights the segments that pass through it.
            topo.arms.forEach(arm => {
              const armNodes = Array.isArray(arm.nodes) ? arm.nodes : []
              if (armNodes.length === 0) return
              const startX = C.cx + C.coreRadius * arm.cos
              const startY = C.cy + C.coreRadius * arm.sin
              const pt = point => point.x.toFixed(1) + ',' + point.y.toFixed(1)
              const points = [pt({ x: startX, y: startY })].concat(armNodes.map(pt)).join(' ')
              parts.push(h('polyline', {
                key: 'arm-line-' + arm.key,
                className: 'topo-edge topo-arm-edge',
                points,
                fill: 'none',
                stroke: 'url(#dshmTopoArm-' + safeId(arm.key) + ')',
                strokeWidth: 1.6,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }))
              const selectedIndex = armNodes.findIndex(node => node.id === selectedId)
              if (selectedIndex < 0) return
              const selectedNode = armNodes[selectedIndex]
              const highlight = [pt(selectedIndex > 0 ? armNodes[selectedIndex - 1] : { x: startX, y: startY }), pt(selectedNode)]
              if (armNodes[selectedIndex + 1]) highlight.push(pt(armNodes[selectedIndex + 1]))
              parts.push(h('polyline', {
                key: 'arm-line-selected-' + arm.key,
                className: 'topo-edge topo-arm-edge is-selected',
                points: highlight.join(' '),
                fill: 'none',
                stroke: selectedNode.color,
                strokeWidth: 2.2,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                style: { filter: 'drop-shadow(0 0 5px ' + selectedNode.color + ')' },
              }))
            })
            topo.arms.forEach(arm => {
              const rad = arm.angle * Math.PI / 180
              const lr = arm.endR + 18
              const lx = C.cx + lr * Math.cos(rad)
              const ly = C.cy + lr * Math.sin(rad)
              const cosv = Math.cos(rad)
              const anchor = cosv > 0.25 ? 'start' : cosv < -0.25 ? 'end' : 'middle'
              // Near-horizontal arms put the outermost node's label on the same
              // line as the arm label; lift the arm caption above that row.
              const labelY = ly + (Math.abs(cosv) > 0.5 ? -22 : 0)
              const label = dashboardSessionLabel(arm.key)
              parts.push(h('text', { key: 'arm-' + arm.key, className: 'topo-arm-label', x: lx.toFixed(1), y: labelY.toFixed(1), textAnchor: anchor, fill: arm.color }, label))
              parts.push(h('text', { key: 'arm-sub-' + arm.key, className: 'topo-arm-sub', x: lx.toFixed(1), y: (labelY + 13).toFixed(1), textAnchor: anchor }, tf('dashboardSessionCount', { count: arm.members.length })))
            })
            parts.push(h('g', { key: 'core', className: 'topo-core' },
              h('circle', { cx: C.cx, cy: C.cy, r: 66, fill: 'rgba(99,102,241,.14)' }),
              h('circle', { cx: C.cx, cy: C.cy, r: C.coreRadius, fill: 'url(#dshmTopoCore)', stroke: 'rgba(199,210,254,.65)', strokeWidth: 1.2 }),
              h('ellipse', { cx: C.cx - 16, cy: C.cy - 24, rx: 24, ry: 10, fill: 'rgba(255,255,255,.22)', transform: `rotate(-24 ${C.cx - 16} ${C.cy - 24})` }),
              h('text', { className: 'topo-core-name', x: C.cx, y: C.cy - 2, textAnchor: 'middle' }, shortMemoryTitle(coreName || '', 18)),
              h('text', { className: 'topo-core-sub', x: C.cx, y: C.cy + 14, textAnchor: 'middle' }, tf('dashboardCoreSub', { count: topo.nodes.length })),
              corePath ? h('text', { className: 'topo-core-path', x: C.cx, y: C.cy + 27, textAnchor: 'middle' }, shortMemoryTitle(corePath, 40)) : null,
            ))
            topo.nodes.forEach(node => {
              const m = node.memory
              const selected = node.id === selectedId
              const x = node.x
              const y = node.y
              const color = node.color
              const dotR = node.dotR
              const cosv = Math.cos((node.arm.angle + (node.rankWiggle || 0)) * Math.PI / 180)
              const anchor = cosv >= 0 ? 'start' : 'end'
              const lx = x + (cosv >= 0 ? 1 : -1) * (dotR + 10)
              const hovered = dashboardHover && String(dashboardHover.id) === node.id
              parts.push(h('g', {
                key: 'node-' + node.id,
                className: 'topo-node' + (selected ? ' is-selected' : '') + (hovered ? ' is-hover' : ''),
                'data-node': node.id,
                'data-dash-keep': '1',
                tabIndex: 0,
                role: 'button',
                'aria-label': tf('dashboardNodeAria', { title: m.title, percent: formatDashboardPercent(m.weight) }),
                style: { '--c': color },
                onClick: event => {
                  if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                  toggleDashSelected(node.id)
                },
                onKeyDown: event => {
                  if (!event || (event.key !== 'Enter' && event.key !== ' ')) return
                  if (typeof event.preventDefault === 'function') event.preventDefault()
                  if (typeof event.stopPropagation === 'function') event.stopPropagation()
                  toggleDashSelected(node.id)
                },
                onMouseEnter: () => setDashHover(node.id, 'node'),
                onMouseLeave: () => setDashHover('', ''),
                onFocus: () => setDashHover(node.id, 'keyboard'),
                onBlur: () => setDashHover('', ''),
              },
                h('circle', { className: 'topo-halo', cx: x.toFixed(1), cy: y.toFixed(1), r: dotR + 8, fill: color, fillOpacity: 0.16 }),
                m.pinned === true ? h('circle', { className: 'topo-pin-ring', cx: x.toFixed(1), cy: y.toFixed(1), r: dotR + 5, fill: 'none', stroke: 'rgba(251,191,36,.7)', strokeWidth: 1.1 }) : null,
                h('circle', { className: 'topo-dot', cx: x.toFixed(1), cy: y.toFixed(1), r: dotR, fill: color, stroke: 'rgba(255,255,255,.65)', strokeWidth: 1.1 }),
                h('circle', { className: 'topo-dot-hi', cx: (x - dotR * 0.3).toFixed(1), cy: (y - dotR * 0.35).toFixed(1), r: (dotR * 0.28).toFixed(1), fill: 'rgba(255,255,255,.8)', pointerEvents: 'none' }),
                selected ? h('circle', { className: 'topo-sel-ring', cx: x.toFixed(1), cy: y.toFixed(1), r: dotR + 9, fill: 'none', stroke: 'rgba(165,243,252,.9)', strokeWidth: 1.4 }) : null,
                selected ? h('circle', { className: 'topo-pulse', cx: x.toFixed(1), cy: y.toFixed(1), r: dotR, fill: 'none', stroke: 'rgba(165,243,252,.85)', strokeWidth: 1.4 }) : null,
                selected ? h('text', { className: 'topo-sel-label', x: lx.toFixed(1), y: (y + 4).toFixed(1), textAnchor: anchor }, shortMemoryTitle(m.title, 10)) : null,
              ))
            })
            return h('svg', {
              className: 'dshm-topo-svg',
              viewBox: `0 0 ${C.width} ${C.height}`,
              role: 'group',
              'aria-label': t('dashboardTopoAria'),
            }, parts)
          }

          function renderTooltip(node, wsName) {
            if (!node) return null
            const m = node.memory
            const color = node.color
            const below = node.y < 170
            const leftPct = (node.x / DASH_TOPO.width * 100).toFixed(1) + '%'
            const topPct = (node.y / DASH_TOPO.height * 100).toFixed(1) + '%'
            const left = `clamp(132px, ${leftPct}, calc(100% - 132px))`
            return h('div', {
              className: 'dshm-topo-tip' + (below ? ' is-below' : ''),
              role: 'tooltip',
              style: { left, top: topPct },
            },
              h('div', { className: 'dshm-tip-title' },
                h('span', { className: 'dshm-tip-dot', style: { background: color, color } }),
                h('span', null, m.title),
              ),
              h('div', { className: 'dshm-tip-tags' },
                h('span', { className: 'dshm-dash-chip dshm-dash-chip--small' }, dashboardTypeName(m.type)),
                m.pinned === true ? h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned dshm-dash-chip--small' }, t('dashboardPinnedShort')) : null,
                h('span', { className: 'dshm-dash-chip dshm-dash-chip--session dshm-dash-chip--small' },
                  h('span', { className: 'dshm-dash-session-dot', style: { background: node.arm.color, color: node.arm.color } }),
                  dashboardSessionLabel(node.arm.key),
                ),
              ),
              h('div', { className: 'dshm-tip-line' },
                h('span', { className: 'dshm-tip-label' }, t('dashboardTipWeight')),
                h('span', { className: 'dshm-tip-value' }, formatDashboardPercent(m.weight)),
              ),
              h('div', { className: 'dshm-tip-line' },
                h('span', { className: 'dshm-tip-label' }, t('dashboardTipRemaining')),
                h('span', { className: 'dshm-tip-value' }, m.pinned === true ? t('dashboardNeverForget') : formatDuration(Number(m.remainingMs))),
              ),
              h('div', { className: 'dshm-tip-line' },
                h('span', { className: 'dshm-tip-label' }, t('dashboardTipUpdated')),
                h('span', { className: 'dshm-tip-value' }, formatRelative(m.updatedAt)),
              ),
              h('div', { className: 'dshm-tip-foot' }, t('dashboardTipFoot')),
            )
          }

          function renderCurveSvg(memory, cycleMs) {
            const P = DASH_PLOT
            const W = P.right - P.left
            const H = P.bottom - P.top
            const pinned = memory.pinned === true
            const position = Math.min(1, Math.max(0, Number(memory.position) || 0))
            const weight = pinned ? 1 : dashboardCurveWeight(position)
            const residualY = P.top + (1 - DASH_CURVE_RESIDUAL) * H
            const grid = []
            ;[1, 0.5, 0].forEach(w => {
              const y = P.top + (1 - w) * H
              grid.push(h('line', { key: 'gy-' + w, x1: P.left, y1: y.toFixed(2), x2: P.right, y2: y.toFixed(2), stroke: 'rgba(148,163,184,.16)', strokeWidth: 1 }))
            })
            for (let i = 1; i < 4; i += 1) {
              const gx = P.left + (W * i) / 4
              grid.push(h('line', { key: 'gx-' + i, x1: gx.toFixed(2), y1: P.top, x2: gx.toFixed(2), y2: P.bottom, stroke: 'rgba(148,163,184,.10)', strokeWidth: 1, strokeDasharray: '3 4' }))
            }
            const curve = []
            const steps = 60
            for (let s = 0; s <= steps; s += 1) {
              const p = s / steps
              const w = dashboardCurveWeight(p)
              curve.push(`${(P.left + p * W).toFixed(2)},${(P.top + (1 - w) * H).toFixed(2)}`)
            }
            const points = curve.join(' ')
            const px = P.left + position * W
            const py = P.top + (1 - weight) * H
            const percent = formatDashboardPercent(pinned ? 1 : (Number.isFinite(Number(memory.weight)) ? Number(memory.weight) : weight))
            return h('svg', {
              className: 'dshm-detail-chart',
              viewBox: `0 0 ${P.width} ${P.height}`,
              role: 'img',
              'aria-label': tf('dashboardCurveAriaDetail', { percent }),
            },
              h('defs', null,
                h('linearGradient', { id: 'dshmMemStroke', x1: '0', y1: '0', x2: '1', y2: '0' },
                  h('stop', { offset: '0%', stopColor: '#818cf8' }),
                  h('stop', { offset: '55%', stopColor: '#22d3ee' }),
                  h('stop', { offset: '100%', stopColor: '#34d399' }),
                ),
                h('linearGradient', { id: 'dshmMemFill', x1: '0', y1: '0', x2: '0', y2: '1' },
                  h('stop', { offset: '0%', stopColor: '#6366f1', stopOpacity: 0.36 }),
                  h('stop', { offset: '100%', stopColor: '#06b6d4', stopOpacity: 0.02 }),
                ),
              ),
              h('g', null, grid),
              pinned
                ? h('line', { x1: P.left, y1: P.top, x2: P.right, y2: P.top, stroke: '#fbbf24', strokeWidth: 3, strokeLinecap: 'round', style: { filter: 'drop-shadow(0 0 6px rgba(251,191,36,.55))' } })
                : h(React.Fragment, null,
                  h('line', { x1: P.left, y1: residualY.toFixed(2), x2: P.right, y2: residualY.toFixed(2), stroke: 'rgba(52,211,153,.45)', strokeWidth: 1.1, strokeDasharray: '4 4' }),
                  h('text', { x: P.left + 6, y: (residualY - 5).toFixed(2), fontSize: 9.5, fill: '#6ee7b7' }, t('dashboardCurveResidual')),
                  h('polygon', { points: `${P.left},${P.bottom} ${points} ${P.right},${P.bottom}`, fill: 'url(#dshmMemFill)' }),
                  h('polyline', { className: 'dshm-detail-curve', points, stroke: 'url(#dshmMemStroke)' }),
                ),
              h('g', null, [1, 0.5, 0].map(w => h('text', { key: 'yl-' + w, x: 4, y: (P.top + (1 - w) * H + 3.5).toFixed(2), fontSize: 10, fill: 'rgba(203,213,235,.66)' }, formatDashboardPercent(w)))),
              h('g', null, [0, 0.25, 0.5, 0.75, 1].map(p => {
                const x = P.left + p * W
                const label = p === 0 ? t('dashboardCurveStart') : p === 1 ? t('dashboardCurveEnd') : formatDuration(p * cycleMs)
                const anchor = p === 0 ? 'start' : p === 1 ? 'end' : 'middle'
                return h('text', { key: 'xt-' + p, x: x.toFixed(2), y: P.bottom + 20, fontSize: 9.5, fill: 'rgba(148,163,184,.86)', textAnchor: anchor }, label)
              })),
              h('line', { x1: px.toFixed(2), y1: py.toFixed(2), x2: px.toFixed(2), y2: P.bottom, stroke: 'rgba(165,180,252,.4)', strokeWidth: 1, strokeDasharray: '3 4' }),
              h('line', { x1: P.left, y1: py.toFixed(2), x2: px.toFixed(2), y2: py.toFixed(2), stroke: 'rgba(165,180,252,.4)', strokeWidth: 1, strokeDasharray: '3 4' }),
              h('circle', { className: 'dshm-detail-pulse', cx: px.toFixed(2), cy: py.toFixed(2), r: 8, fill: 'none', stroke: 'rgba(103,232,249,.7)', strokeWidth: 1.3 }),
              h('circle', { cx: px.toFixed(2), cy: py.toFixed(2), r: 5, fill: '#67e8f9', stroke: 'rgba(8,15,30,.9)', strokeWidth: 1.6, style: { filter: 'drop-shadow(0 0 7px rgba(103,232,249,.95))' } }),
              h('text', { className: 'dshm-detail-point-label', x: Math.min(Math.max(px, P.left + 34), P.right - 34).toFixed(2), y: Math.max(P.top + 12, py - 12).toFixed(2), textAnchor: 'middle' }, percent),
            )
          }

          function renderDetail(memory, cycleMs) {
            const pinned = memory.pinned === true
            const percent = formatDashboardPercent(pinned ? 1 : memory.weight)
            const position = Math.min(1, Math.max(0, Number(memory.position) || 0))
            const node = topoNodes.get(String(memory.id))
            const sessionColor = node ? node.arm.color : DASH_OTHER_COLOR
            return h('div', { className: 'dshm-detail-inner' },
              h('h5', { className: 'dshm-detail-title' }, memory.title),
              h('div', { className: 'dshm-detail-chips' },
                h('span', { className: 'dshm-dash-chip' }, dashboardTypeName(memory.type)),
                pinned ? h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned' }, t('dashboardPinned')) : null,
                h('span', { className: 'dshm-dash-chip dshm-dash-chip--session' },
                  h('span', { className: 'dshm-dash-session-dot', style: { background: sessionColor, color: sessionColor } }),
                  dashboardSessionLabel(memory.originSessionId),
                ),
              ),
              h('div', { className: 'dshm-detail-stats' },
                h('div', { className: 'dshm-detail-stat' },
                  h('div', { className: 'dshm-detail-stat-label' }, t('dashboardStatWeight')),
                  h('div', { className: 'dshm-detail-stat-value' }, percent),
                ),
                h('div', { className: 'dshm-detail-stat' },
                  h('div', { className: 'dshm-detail-stat-label' }, t('dashboardStatRemaining')),
                  h('div', { className: 'dshm-detail-stat-value' }, pinned ? t('dashboardNeverForget') : formatDuration(Number(memory.remainingMs))),
                ),
                h('div', { className: 'dshm-detail-stat' },
                  h('div', { className: 'dshm-detail-stat-label' }, t('dashboardStatUpdated')),
                  h('div', { className: 'dshm-detail-stat-value' }, formatRelative(memory.updatedAt)),
                ),
                h('div', { className: 'dshm-detail-stat' },
                  h('div', { className: 'dshm-detail-stat-label' }, t('dashboardStatPosition')),
                  h('div', { className: 'dshm-detail-stat-value' }, (position * 100).toFixed(1) + '%'),
                ),
              ),
              h('div', { className: 'dshm-detail-chart-wrap' }, renderCurveSvg(memory, cycleMs)),
              h('p', { className: 'dshm-detail-note' },
                pinned ? t('dashboardCurveNotePinned') : tf('dashboardCurveNoteDetail', { time: formatDuration(position * cycleMs) }),
              ),
            )
          }

          let topoNodes = new Map()
          const dashHover = dashboardHover

          function renderDashboard() {
            const data = dashboard
            const allWorkspaces = withWorkspaceLabels(workspaces, t('unnamedWorkspace'))
            const retention = (data && data.retention) || apiMeta.retention || {}
            const cycleDays = Number(retention.memoryCycleDays) || DEFAULT_MEMORY_CYCLE_DAYS
            const verificationSeconds = Number(retention.verificationCycleSeconds) || 0
            const fraction = normalizeReviewBack(retention.reviewBackFraction)
            const fractionText = fraction === 1 / 8 ? '1/8' : fraction === 1 / 3 ? '1/3' : '1/4'
            const cycleMs = Number(retention.effectiveCycleMs) || (verificationSeconds > 0 ? verificationSeconds * 1000 : cycleDays * 86400000)
            const selectedProject = data && dashboardWorkspaceId && Array.isArray(data.workspaces)
              ? data.workspaces.find(item => item.id === dashboardWorkspaceId) || null
              : null
            const activeMemories = selectedProject && Array.isArray(selectedProject.memories) ? selectedProject.memories : []
            const archivedCount = selectedProject && selectedProject.stats ? Number(selectedProject.stats.archivedCount) || 0 : 0
            const pinnedCount = activeMemories.filter(memory => memory.pinned === true).length
            const averageWeight = selectedProject ? selectedProject.averageWeight : null
            const topo = buildDashboardTopology(activeMemories, Date.now())
            topoNodes = new Map(topo.nodes.map(node => [node.id, node]))
            const selectedId = dashSelectedId && topoNodes.has(String(dashSelectedId)) ? String(dashSelectedId) : ''
            const selectedMemory = selectedId ? topoNodes.get(selectedId).memory : null
            const hoverNode = dashHover && dashHover.id ? topoNodes.get(String(dashHover.id)) || null : null
            const tooltipNode = hoverNode && dashHover.source !== 'list' ? hoverNode : null
            const generatedClock = data ? formatClock(data.generatedAt) : ''
            const metaParts = [
              tf('dashboardMetaCycle', { days: cycleDays }),
              tf('dashboardMetaReview', { fraction: fractionText }),
            ]
            if (generatedClock) metaParts.push(tf('dashboardMetaUpdated', { time: generatedClock }))
            metaParts.push(tf('dashboardAutoRefresh', { seconds: dashRemain }))
            const selectedWorkspaceItem = allWorkspaces.find(item => item.id === dashboardWorkspaceId) || selectedProject
            const wsName = selectedWorkspaceItem ? workspaceDisplayName(selectedWorkspaceItem) : ''
            const wsPath = selectedWorkspaceItem && selectedWorkspaceItem.path ? String(selectedWorkspaceItem.path) : ''
            const hero = h('section', { className: 'dshm-dash-hero dshm-glass' },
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
                  className: 'dshm-dash-refresh',
                  onClick: refreshDashboard,
                },
                  h('span', { className: 'dshm-dash-refresh-icon', 'aria-hidden': 'true' }, '⟳'),
                  t('dashboardRefresh'),
                ),
              ),
              h('div', { className: 'dshm-dash-toolbar' },
                h('label', { className: 'dshm-dash-workspace-label', htmlFor: 'dash-ws-select' }, t('dashboardWorkspaceLabel')),
                h(WorkspacePicker, {
                  id: 'dash-ws-select',
                  className: 'dshm-dash-ws-picker',
                  items: allWorkspaces,
                  value: dashboardWorkspaceId,
                  placeholder: t('dashboardWorkspaceSelect'),
                  ariaLabel: t('dashboardWorkspaceLabel'),
                  toggleLabel: t('workspacePickerToggle'),
                  noMatchLabel: t('pickerNoMatch'),
                  onChange: id => {
                    if (!id || id === dashboardWorkspaceId) return
                    setDashboardWorkspaceId(id)
                    setDashSelectedId('')
                    setDashboardHoverState(null)
                  },
                }),
                h('div', { className: 'dshm-dash-meta' }, metaParts.join(' · ')),
              ),
            )
            const root = children => h('div', {
              className: 'dshm-dash',
              onClick: event => {
                if (insideDashInteractive(event && event.target)) return
                clearDashSelected()
              },
            }, children)

            // Step 1: pick a workspace. Cards mirror the prototype; the select
            // in the hero stays in sync as a compact alternative.
            if (!dashboardWorkspaceId || !selectedProject) {
              if (dashboardWorkspaceId && dashboardError && !dashboardLoading) {
                return root([
                  hero,
                  h('section', { key: 'err', className: 'dshm-dash-empty-state dshm-glass dshm-dash-panel' },
                    h('div', null, dashboardError),
                    h('button', { type: 'button', className: 'dshm-btn', onClick: refreshDashboard }, t('dashboardRefresh')),
                  ),
                ])
              }
              if (dashboardWorkspaceId) {
                return root([
                  hero,
                  h('section', { key: 'loading', className: 'dshm-dash-empty-state dshm-glass dshm-dash-panel' }, t('dashboardLoading')),
                ])
              }
              if (!Array.isArray(allWorkspaces) || allWorkspaces.length === 0) {
                return root([
                  hero,
                  h('section', { key: 'none', className: 'dshm-dash-empty-state dshm-glass dshm-dash-panel' }, t('dashboardNoWorkspaces')),
                ])
              }
              const filteredWorkspaces = filterWorkspaceList(allWorkspaces, dashWorkspaceQuery)
              return root([
                hero,
                h('div', { key: 'picker-search', className: 'dshm-dash-ws-search-row' },
                  h('div', { className: 'dshm-dash-search dshm-dash-ws-search' },
                    h('span', { className: 'dshm-dash-search-icon', 'aria-hidden': 'true' }, '⌕'),
                    h('input', {
                      id: 'dash-ws-search',
                      type: 'search',
                      className: 'dshm-dash-search-input',
                      value: dashWorkspaceQuery,
                      placeholder: t('dashboardWorkspaceSearch'),
                      'aria-label': t('dashboardWorkspaceSearch'),
                      autoComplete: 'off',
                      onChange: event => setDashWorkspaceQuery(event.target.value),
                    }),
                  ),
                ),
                filteredWorkspaces.length === 0
                  ? h('section', { key: 'picker-nomatch', className: 'dshm-dash-empty-state dshm-glass dshm-dash-panel' }, t('pickerNoMatch'))
                  : h('div', { key: 'picker', className: 'dshm-ws-pick' },
                    filteredWorkspaces.map(item => h('button', {
                      key: item.id,
                      type: 'button',
                      className: 'dshm-ws-card dshm-glass dshm-lift',
                      onClick: () => {
                        setDashboardWorkspaceId(item.id)
                        setDashSelectedId('')
                        setDashboardHoverState(null)
                      },
                    },
                      h('span', { className: 'dshm-ws-icon', 'aria-hidden': 'true' }, '✦'),
                      h('span', { className: 'dshm-ws-name' }, workspaceDisplayName(item)),
                      h('span', { className: 'dshm-ws-path' }, item.path || t('dashboardNoPath')),
                      h('span', { className: 'dshm-ws-desc' }, item.detached === true ? t('dashboardDetachedDesc') : t('dashboardWsDesc')),
                      h('span', { className: 'dshm-ws-chips' },
                        h('span', { className: 'dshm-dash-chip' }, tf('dashboardWsActive', { count: Number(item.activeCount) || 0 })),
                        h('span', { className: 'dshm-dash-chip' }, tf('dashboardWsPinned', { count: Number(item.pinnedCount) || 0 })),
                        h('span', { className: 'dshm-dash-chip dshm-dash-chip--archived' }, tf('dashboardWsArchived', { count: Number(item.archivedCount) || 0 })),
                      ),
                      h('span', { className: 'dshm-ws-go' }, t('dashboardEnterTopology')),
                    )),
                  ),
                h('p', { key: 'hint', className: 'dshm-dash-note dshm-ws-hint' }, t('dashboardPickerHint')),
              ])
            }

            // Step 2: workspace selected but empty.
            if (activeMemories.length === 0) {
              return root([
                hero,
                h('section', { key: 'empty', className: 'dshm-dash-empty-state dshm-glass dshm-dash-panel' },
                  h('span', { className: 'dshm-detail-empty-icon', 'aria-hidden': 'true' }, '✦'),
                  h('div', null, tf('dashboardWorkspaceEmpty', { name: wsName })),
                  h('p', { className: 'dshm-dash-note' }, t('dashboardEmptyWorkspaceHint')),
                  h('button', { type: 'button', className: 'dshm-btn', onClick: () => setDashboardWorkspaceId('') }, t('dashboardBackToWorkspaces')),
                ),
              ])
            }

            const stats = h('div', { key: 'stats', className: 'dshm-dash-stats' },
              h('div', { className: 'dshm-dash-stat dshm-glass dshm-lift dshm-dash-stat--violet' },
                h('div', { className: 'dshm-dash-stat-value' }, String(activeMemories.length)),
                h('div', { className: 'dshm-dash-stat-label' }, t('dashboardSummaryActive')),
              ),
              h('div', { className: 'dshm-dash-stat dshm-glass dshm-lift dshm-dash-stat--cyan' },
                h('div', { className: 'dshm-dash-stat-value' }, averageWeight !== null && averageWeight !== undefined ? formatDashboardPercent(averageWeight) : '—'),
                h('div', { className: 'dshm-dash-stat-label' }, t('dashboardSummaryAverage')),
              ),
              h('div', { className: 'dshm-dash-stat dshm-glass dshm-lift dshm-dash-stat--emerald' },
                h('div', { className: 'dshm-dash-stat-value' }, String(pinnedCount)),
                h('div', { className: 'dshm-dash-stat-label' }, t('dashboardSummaryPinned')),
              ),
              h('div', { className: 'dshm-dash-stat dshm-glass dshm-lift dshm-dash-stat--amber' },
                h('div', { className: 'dshm-dash-stat-value' }, String(archivedCount)),
                h('div', { className: 'dshm-dash-stat-label' }, t('dashboardSummaryArchived')),
              ),
            )

            const legend = h('div', { className: 'dshm-dash-legend' },
              topo.arms.map(arm => h('span', { key: 'legend-' + arm.key, className: 'dshm-dash-legend-item' },
                h('span', { className: 'dshm-dash-legend-dot', style: { background: arm.color, color: arm.color } }),
                dashboardSessionLabel(arm.key),
              )),
              h('span', { className: 'dshm-dash-legend-item' },
                h('span', { className: 'dshm-dash-legend-dot', style: { background: '#fbbf24', color: '#fbbf24' } }),
                t('dashboardLegendPinned'),
              ),
              h('span', { className: 'dshm-dash-legend-item' },
                h('span', { className: 'dshm-dash-legend-ring' }),
                t('dashboardLegendCenter'),
              ),
            )

            const topoPanel = h('section', { key: 'topo', className: 'dshm-dash-panel dshm-glass' },
              h('div', { className: 'dshm-dash-panel-head' },
                h('h4', { className: 'dshm-dash-panel-title' }, t('dashboardTopoHeading')),
                h('span', { className: 'dshm-dash-chip' }, tf('dashboardTopoSummary', { sessions: topo.sessionCount, count: activeMemories.length })),
              ),
              h('div', { className: 'dshm-topo-wrap' },
                renderTopologySvg(topo, selectedId, wsName, wsPath),
                renderTooltip(tooltipNode, wsName),
              ),
              legend,
              h('p', { className: 'dshm-dash-note' }, t('dashboardTopoNote')),
            )

            const detailPanel = h('section', { key: 'detail', className: 'dshm-dash-panel dshm-dash-detail dshm-glass' },
              h('div', { className: 'dshm-detail-head' },
                h('h4', { className: 'dshm-dash-panel-title' }, t('dashboardCurveHeading')),
                selectedMemory
                  ? h('button', {
                    type: 'button',
                    className: 'dshm-detail-close',
                    'aria-label': t('dashboardDetailClose'),
                    onClick: () => {
                      setDashSelectedId('')
                      setDashboardHoverState(null)
                    },
                  }, '×')
                  : null,
              ),
              selectedMemory
                ? renderDetail(selectedMemory, cycleMs)
                : h('div', { className: 'dshm-detail-empty' },
                  h('span', { className: 'dshm-detail-empty-icon', 'aria-hidden': 'true' }, '✦'),
                  h('div', null, t('dashboardDetailEmpty')),
                  h('span', { className: 'dshm-detail-empty-hint' }, t('dashboardDetailEmptyHint')),
                ),
            )

            const visible = visibleDashboardMemories(activeMemories, {
              search: dashSearch,
              typeFilter: dashType,
              pinnedOnly: dashPinned,
              sort: dashSort,
            })
            const filtered = dashSearch.trim() !== '' || dashType !== 'all' || dashPinned === true
            const typeChips = [['all', t('dashboardFilterAll')], ['project', t('typeProject')], ['reference', t('typeReference')], ['feedback', t('typeFeedback')], ['other', t('dashboardTypeOther')]]
            const listPanel = h('section', { key: 'list', className: 'dshm-dash-panel dshm-dash-list-panel dshm-glass' },
              h('div', { className: 'dshm-dash-list-head' },
                h('div', { className: 'dshm-dash-list-title-row' },
                  h('h4', { className: 'dshm-dash-panel-title' }, tf('dashboardListHeading', { count: activeMemories.length })),
                  h('span', { className: 'dshm-dash-chip' }, tf('dashboardCounts', {
                    active: activeMemories.length,
                    archived: archivedCount,
                    pinned: pinnedCount,
                    avg: averageWeight !== null && averageWeight !== undefined ? formatDashboardPercent(averageWeight) : '—',
                  })),
                ),
              ),
              h('div', { className: 'dshm-dash-search-row' },
                h('div', { className: 'dshm-dash-search' },
                  h('span', { className: 'dshm-dash-search-icon', 'aria-hidden': 'true' }, '⌕'),
                  h('input', {
                    id: 'dash-search',
                    type: 'search',
                    className: 'dshm-dash-search-input',
                    placeholder: t('dashboardSearchPlaceholder'),
                    value: dashSearch,
                    onChange: event => setDashSearch(event.target.value),
                  }),
                ),
                h('select', {
                  className: 'dshm-dash-sort',
                  style: selectStyle,
                  'aria-label': t('dashboardSortAria'),
                  value: dashSort,
                  onChange: event => setDashSort(event.target.value),
                },
                  h('option', { value: 'urgency', style: optionStyle }, t('dashboardSortUrgency')),
                  h('option', { value: 'weightDesc', style: optionStyle }, t('dashboardSortWeight')),
                  h('option', { value: 'updated', style: optionStyle }, t('dashboardSortUpdated')),
                  h('option', { value: 'title', style: optionStyle }, t('dashboardSortTitle')),
                ),
              ),
              h('div', { className: 'dshm-dash-chips' },
                typeChips.map(pair => h('button', {
                  key: pair[0],
                  type: 'button',
                  className: 'dshm-dash-chipbtn' + (dashType === pair[0] ? ' is-active' : ''),
                  onClick: () => setDashType(pair[0]),
                }, pair[1])),
                h('button', {
                  type: 'button',
                  className: 'dshm-dash-chipbtn dshm-dash-chipbtn--pinned' + (dashPinned === true ? ' is-active' : ''),
                  onClick: () => setDashPinned(previous => !previous),
                }, '★ ' + t('dashboardFilterPinned')),
              ),
              filtered ? h('div', { className: 'dshm-dash-filter-info' },
                h('span', null, tf('dashboardFilterInfo', { visible: visible.length, total: activeMemories.length })),
                h('button', {
                  type: 'button',
                  className: 'dshm-dash-linkbtn',
                  onClick: () => {
                    setDashSearch('')
                    setDashType('all')
                    setDashPinned(false)
                  },
                }, t('dashboardFilterClear')),
              ) : null,
              h('div', { className: 'dshm-dash-memory-list', ref: dashListRef },
                visible.length === 0
                  ? h('div', { className: 'dshm-dash-empty-list' }, t('dashboardNoMatch'))
                  : visible.map(memory => {
                    const id = String(memory.id)
                    const node = topoNodes.get(id)
                    const typeKey = DASH_KNOWN_TYPES.includes(memory.type) ? memory.type : 'other'
                    const accent = node ? node.arm.color : DASHBOARD_TYPE_COLORS[typeKey]
                    const percentText = formatDashboardPercent(memory.weight).replace('%', '')
                    const percentNumber = Math.max(0, Math.min(100, (Number(memory.weight) || 0) * 100))
                    return h('div', {
                      key: id,
                      className: 'dshm-dash-memory'
                        + (selectedId === id ? ' is-selected' : '')
                        + (dashHover && String(dashHover.id) === id ? ' is-hover' : ''),
                      role: 'button',
                      tabIndex: 0,
                      'data-dash-keep': '1',
                      'data-memory': id,
                      style: { '--dshm-accent': accent },
                      onClick: event => {
                        if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                        toggleDashSelected(id)
                      },
                      onKeyDown: event => {
                        if (!event || (event.key !== 'Enter' && event.key !== ' ')) return
                        if (typeof event.preventDefault === 'function') event.preventDefault()
                        if (typeof event.stopPropagation === 'function') event.stopPropagation()
                        toggleDashSelected(id)
                      },
                      onMouseEnter: () => setDashHover(id, 'list'),
                      onMouseLeave: () => setDashHover('', ''),
                    },
                      h('div', { className: 'dshm-dash-memory-title-row' },
                        h('span', { className: 'dshm-dash-memory-title' }, memory.title),
                        h('span', { className: 'dshm-dash-chip' }, dashboardTypeName(memory.type)),
                        memory.pinned === true ? h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned' }, t('dashboardPinnedShort')) : null,
                      ),
                      h('div', { className: 'dshm-dash-memory-meta' },
                        h('span', { className: 'dshm-dash-weight' }, tf('dashboardWeight', { percent: percentText })),
                        h('span', null, '· ' + (memory.pinned === true ? t('dashboardNeverForget') : tf('dashboardRemaining', { remaining: formatDuration(Number(memory.remainingMs)) }))),
                        h('span', { className: 'dshm-dash-session' }, '· ' + dashboardSessionLabel(node ? node.arm.key : dashboardSessionShort(memory.originSessionId))),
                      ),
                      h('div', { className: 'dshm-dash-meter' },
                        h('div', { className: 'dshm-dash-meter-fill', style: { width: `${percentNumber}%` } }),
                      ),
                    )
                  }),
              ),
              archivedCount > 0 ? h('p', { className: 'dshm-dash-note' }, tf('dashboardArchivedNote', { count: archivedCount })) : null,
            )

            return root([
              hero,
              stats,
              h('div', { key: 'grid', className: 'dshm-dash-grid' }, topoPanel, detailPanel),
              listPanel,
            ])
          }

          function renderSupplement() {
            const selected = supplementWorkspaces.find(item => item.id === supplementWorkspaceId) || null
            const providerEntry = supplementProviders.find(item => item.id === supplementProvider) || null
            const models = Array.isArray(providerEntry?.models) ? providerEntry.models : []
            const running = supplementJob?.status === 'running'
            const usableCount = Number(selected?.usableSessionCount || 0)
            const noUsableSessions = Boolean(selected) && usableCount === 0
            const canStart = !supplementStarting && !running && Boolean(selected)
              && !noUsableSessions && Boolean(supplementProvider) && Boolean(supplementModel)
            const percent = supplementJob && Number(supplementJob.totalSessions) > 0
              ? Math.min(100, Math.round((Math.min(Number(supplementJob.processedSessions) || 0, Number(supplementJob.totalSessions)) / Number(supplementJob.totalSessions)) * 100))
              : 0

            function supplementErrorText(caught) {
              switch (caught?.code) {
                case 'SUPPLEMENT_NO_SESSIONS':
                  return t('supplementNoSessions')
                case 'SUPPLEMENT_IN_PROGRESS':
                  return t('supplementInProgress')
                case 'SUPPLEMENT_MODEL_UNAVAILABLE':
                  return t('supplementModelUnavailable')
                case 'SUPPLEMENT_UNAVAILABLE':
                  return t('supplementUnavailable')
                default:
                  return caught?.message || t('saveFailed')
              }
            }

            async function startSupplement() {
              if (!canStart) return
              setSupplementStarting(true)
              setSupplementError('')
              setSupplementNotice('')
              try {
                const data = await requestJson('/supplement/start', {
                  method: 'POST',
                  body: {
                    workspaceId: supplementWorkspaceId,
                    provider: supplementProvider,
                    model: supplementModel,
                    mode: supplementMode,
                  },
                })
                const job = data?.job ?? null
                supplementPreviousStatusRef.current = job?.status === 'running' ? 'running' : ''
                setSupplementJob(job)
              } catch (caught) {
                setSupplementError(supplementErrorText(caught))
              } finally {
                setSupplementStarting(false)
              }
            }

            async function cancelSupplement() {
              if (!supplementJob || supplementJob.status !== 'running') return
              try {
                const data = await requestJson('/supplement/cancel', {
                  method: 'POST',
                  body: { jobId: supplementJob.id, workspaceId: supplementJob.workspaceId },
                })
                if (data?.job) setSupplementJob(previous => (previous ? { ...previous, ...data.job } : data.job))
              } catch (caught) {
                setSupplementError(supplementErrorText(caught))
              }
            }

            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('supplementHeading')),
              h('p', { style: s.hint }, t('supplementNote')),
              h('div', { style: { ...s.row, alignItems: 'flex-end' } },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('supplementWorkspaceLabel')),
                  h('select', {
                    value: supplementWorkspaceId,
                    disabled: running || supplementWorkspacesLoading,
                    onChange: event => {
                      setSupplementWorkspaceId(event.target.value)
                      setSupplementJob(null)
                      supplementPreviousStatusRef.current = ''
                      setSupplementError('')
                      setSupplementNotice('')
                    },
                    style: selectStyle,
                  },
                    h('option', { value: '', style: optionStyle },
                      supplementWorkspacesLoading ? t('loadingSettings') : t('supplementWorkspaceSelect')),
                    supplementWorkspaces.map(item => h('option', { key: item.id, value: item.id, style: optionStyle },
                      item.title || item.path || item.id)),
                  ),
                ),
                h('button', {
                  type: 'button',
                  style: s.button,
                  disabled: supplementWorkspacesLoading || running,
                  onClick: () => setSupplementRefreshTick(value => value + 1),
                }, t('supplementRefresh')),
              ),
              supplementWorkspacesError && h('div', { style: s.error }, supplementWorkspacesError),
              !supplementWorkspacesLoading && !supplementWorkspacesError && supplementWorkspaces.length === 0
                && h('div', { style: { ...s.note, marginTop: 10 } }, t('supplementWorkspaceEmpty')),
              selected && h('p', { style: s.hint }, tf('supplementWorkspaceSessions', { count: usableCount })),
              selected && selected.path && selected.path !== selected.title
                && h('p', { style: { ...s.hint, opacity: 0.55 } }, selected.path),
              noUsableSessions && h('div', { style: { ...s.warn, marginTop: 8 } }, t('supplementNoSessions')),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('supplementModelLabel')),
              supplementModelsLoading && h('div', { style: s.note }, t('supplementModelsLoading')),
              supplementModelsError && h('div', { style: s.error }, supplementModelsError),
              !supplementModelsLoading && !supplementModelsError && supplementProviders.length === 0
                && h('div', { style: { ...s.warn, marginTop: 8 } }, t('supplementNoModels')),
              supplementProviders.length > 0 && h('div', { style: { ...s.row, alignItems: 'flex-end' } },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('supplementProviderLabel')),
                  h('select', {
                    value: supplementProvider,
                    disabled: running,
                    onChange: event => setSupplementProvider(event.target.value),
                    style: selectStyle,
                  }, supplementProviders.map(provider => h('option', { key: provider.id, value: provider.id, style: optionStyle },
                    provider.name || provider.id))),
                ),
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('supplementModelSelectLabel')),
                  h('select', {
                    value: supplementModel,
                    disabled: running || models.length === 0,
                    onChange: event => setSupplementModel(event.target.value),
                    style: selectStyle,
                  }, models.map(model => h('option', { key: model.id, value: model.id, style: optionStyle },
                    model.name || model.id))),
                ),
              ),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('supplementModeLabel')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'radio',
                  name: 'dshm-supplement-mode',
                  checked: supplementMode !== 'agent',
                  disabled: running,
                  onChange: () => setSupplementMode('direct'),
                }),
                h('span', {}, t('supplementModeDirect')),
              ),
              h('div', { style: s.hint }, t('supplementModeDirectHint')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'radio',
                  name: 'dshm-supplement-mode',
                  checked: supplementMode === 'agent',
                  disabled: running,
                  onChange: () => setSupplementMode('agent'),
                }),
                h('span', {}, t('supplementModeAgent')),
              ),
              h('div', { style: s.hint }, t('supplementModeAgentHint')),

              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...(canStart ? s.dashboardButtonActive : {}) },
                  disabled: !canStart,
                  onClick: () => { void startSupplement() },
                }, running ? t('supplementRunning') : supplementStarting ? t('supplementStartBusy') : t('supplementStart')),
                running && h('button', {
                  type: 'button',
                  style: s.button,
                  onClick: () => { void cancelSupplement() },
                }, t('supplementCancel')),
              ),
              supplementError && h('div', { style: s.error }, supplementError),
              supplementNotice && h('div', { style: s.notice }, supplementNotice),
              supplementJob && (running || (Array.isArray(supplementJob.errors) && supplementJob.errors.length > 0)) && h('div', { style: { ...s.batchBar, marginTop: 12 } },
                running && h('div', { style: { fontSize: 12.5, lineHeight: 1.5 } },
                  supplementJob.mode === 'agent'
                    ? t('supplementProgressAgent')
                    : tf('supplementProgressSessions', {
                      done: supplementJob.processedSessions,
                      total: supplementJob.totalSessions,
                      created: supplementJob.created,
                      updated: supplementJob.updated,
                    }),
                ),
                running && h('div', { style: { ...s.meter, marginTop: 8 } },
                  h('div', { style: { ...s.meterFill, width: `${percent}%`, background: 'rgba(80,140,255,0.8)' } }),
                ),
                running && h('div', { style: { ...s.hint, marginTop: 8 } }, t('supplementRunningHint')),
                Array.isArray(supplementJob.errors) && supplementJob.errors.length > 0 && h('div', { style: { marginTop: 8 } },
                  h('div', { style: { fontSize: 12, fontWeight: 600 } }, t('supplementErrors')),
                  h('ul', { style: { margin: '4px 0 0', paddingLeft: 18, fontSize: 11.5, lineHeight: 1.5, opacity: 0.8 } },
                    supplementJob.errors.slice(0, 5).map((message, index) => h('li', { key: index }, message))),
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
                    setView(previous => previous === 'dashboard' ? 'settings' : 'dashboard')
                  },
                }, t(view === 'dashboard' ? 'dashboardBack' : 'dashboardOpen')),
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...(view === 'archive' ? s.dashboardButtonActive : {}) },
                  onClick: () => {
                    setView(previous => previous === 'archive' ? 'settings' : 'archive')
                  },
                }, t(view === 'archive' ? 'archiveBack' : 'archiveOpen')),
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...(view === 'supplement' ? s.dashboardButtonActive : {}) },
                  onClick: () => {
                    setView(previous => previous === 'supplement' ? 'settings' : 'supplement')
                  },
                }, t(view === 'supplement' ? 'supplementBack' : 'supplementOpen')),
              ),
            ),
            view === 'supplement'
              ? renderSupplement()
              : view === 'dashboard'
              ? renderDashboard()
              : view === 'archive'
                ? renderArchive()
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
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('recallWeightingLabel')),
                h('select', {
                  value: String(settings.recallWeighting),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, recallWeighting: Number(event.target.value) })),
                  style: selectStyle,
                },
                  RECALL_WEIGHTING_OPTIONS.map(option => h('option', { key: String(option), value: String(option), style: optionStyle },
                    option === 0 ? t('recallWeightingOff')
                      : option === 0.15 ? t('recallWeightingWeak')
                      : option === 0.25 ? t('recallWeightingStandard')
                      : t('recallWeightingStrong'))),
                ),
              ),
              h('div', { style: s.hint }, t('recallWeightingHint')),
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
