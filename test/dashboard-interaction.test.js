import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadClient } from './helpers/client-harness.mjs'

const client = loadClient()
const {
  DASH_GEOMETRY,
  dashboardCurveWeight,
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
  dictionaries,
  DASHBOARD_CSS,
} = client.__test

const plotWidth = DASH_GEOMETRY.plotRight - DASH_GEOMETRY.plotLeft
const plotHeight = DASH_GEOMETRY.plotBottom - DASH_GEOMETRY.plotTop
const positionFor = pixel => (pixel - DASH_GEOMETRY.plotLeft) / plotWidth
const approximate = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} should be within ${epsilon} of ${expected}`)

const sampleMemories = [
  { id: 'm-late', title: 'Beta', type: 'reference', position: 0.9, weight: 0.4, pinned: false, updatedAt: '2026-01-03T00:00:00.000Z', remainingMs: 1000 },
  { id: 'm-pinned', title: 'Alpha', type: 'project', position: 0.05, weight: 1, pinned: true, updatedAt: '2025-12-01T00:00:00.000Z', remainingMs: 0 },
  { id: 'm-early', title: 'Gamma', type: 'feedback', position: 0.1, weight: 0.2, pinned: false, updatedAt: '2026-01-02T00:00:00.000Z', remainingMs: 2000 },
  { id: 'm-unknown', title: 'Delta', type: 'experimental', position: 0.3, weight: 1, pinned: false, updatedAt: '2026-01-01T00:00:00.000Z', remainingMs: 3000 },
  { id: 'm-tie', title: 'Epsilon', type: 'project', position: 0.2, weight: 0.2, pinned: false, updatedAt: 'not-a-date', remainingMs: 4000 },
  { id: 'm-same-position', title: 'Zeta', type: 'project', position: 0.2, weight: 0.2, pinned: false, updatedAt: '2026-01-01T00:00:00.000Z', remainingMs: 5000 },
]
const ids = list => list.map(item => item.id)

describe('forgetting curve helpers', () => {
  test('curve weight starts at 100%, ends at 0% and never increases', () => {
    assert.equal(dashboardCurveWeight(0), 1)
    assert.equal(dashboardCurveWeight(1), 0)
    assert.equal(dashboardCurveWeight(0.5), dashboardCurveWeight(0.5))
    let previous = 1
    for (let step = 1; step <= 100; step += 1) {
      const weight = dashboardCurveWeight(step / 100)
      assert.ok(weight <= previous + 1e-12, 'curve must be monotonically decreasing')
      assert.ok(weight >= 0 && weight <= 1)
      previous = weight
    }
    assert.equal(dashboardCurveWeight('0.25'), dashboardCurveWeight(0.25))
    assert.equal(dashboardCurveWeight(-1), 1)
    assert.equal(dashboardCurveWeight(2), 0)
    assert.equal(dashboardCurveWeight(undefined), 1)
    approximate(dashboardCurveWeight(0.5), (Math.exp(-2.5) - Math.exp(-5)) / (1 - Math.exp(-5)))
  })

  test('relative time units and invalid timestamps', () => {
    const now = 1_000_000_000
    assert.deepEqual(dashboardRelativeParts(now - 1_000, now), { unit: 'justNow', count: 0 })
    assert.deepEqual(dashboardRelativeParts(now, now), { unit: 'justNow', count: 0 })
    assert.deepEqual(dashboardRelativeParts(now - 60_000, now), { unit: 'minute', count: 1 })
    assert.deepEqual(dashboardRelativeParts(now - 59 * 60_000, now), { unit: 'minute', count: 59 })
    assert.deepEqual(dashboardRelativeParts(now - 60 * 60_000, now), { unit: 'hour', count: 1 })
    assert.deepEqual(dashboardRelativeParts(now - 23 * 3_600_000, now), { unit: 'hour', count: 23 })
    assert.deepEqual(dashboardRelativeParts(now - 24 * 3_600_000, now), { unit: 'day', count: 1 })
    assert.deepEqual(dashboardRelativeParts(now - 50 * 3_600_000, now), { unit: 'day', count: 2 })
    assert.deepEqual(dashboardRelativeParts(now + 5_000, now), { unit: 'justNow', count: 0 })
    assert.equal(dashboardRelativeParts(Number.NaN, now), null)
    assert.equal(dashboardRelativeParts('2026-01-01', 'not-a-date'), null)
  })

  test('memory title and updated timestamps tolerate missing or invalid fields', () => {
    assert.equal(dashboardMemoryTitle({ title: 'Title' }), 'Title')
    assert.equal(dashboardMemoryTitle({ title: '' }), '')
    assert.equal(dashboardMemoryTitle(null), '')
    assert.equal(dashboardUpdatedMs({ updatedAt: '2026-01-01T00:00:00.000Z' }), Date.parse('2026-01-01T00:00:00.000Z'))
    assert.equal(dashboardUpdatedMs({ updatedAt: 'nope' }), 0)
    assert.equal(dashboardUpdatedMs(null), 0)
  })
})

describe('dashboard dot grouping', () => {
  test('adjacent positions within the pixel threshold merge into one cluster', () => {
    const input = [
      { id: 'b', position: positionFor(DASH_GEOMETRY.plotLeft + 10), title: 'B' },
      { id: 'a', position: positionFor(DASH_GEOMETRY.plotLeft), title: 'A' },
      { id: 'c', position: positionFor(DASH_GEOMETRY.plotLeft + 25), title: 'C' },
    ]
    const copy = input.slice()
    const clusters = buildDashboardClusters(input)
    assert.deepEqual(input, copy, 'input order must not be mutated')
    assert.equal(clusters.length, 1, 'chained gaps of 10px and 15px stay connected')
    const cluster = clusters[0]
    assert.equal(cluster.id, 'c0')
    assert.deepEqual(cluster.members.map(item => item.id), ['a', 'b', 'c'])
    assert.deepEqual(cluster.memberIds, ['a', 'b', 'c'])
    const meanX = DASH_GEOMETRY.plotLeft + 35 / 3
    approximate(cluster.x, meanX)
    approximate(cluster.position, 35 / 3 / plotWidth)
    approximate(cluster.weight, dashboardCurveWeight(cluster.position))
    approximate(cluster.y, DASH_GEOMETRY.plotTop + (1 - cluster.weight) * plotHeight)
  })

  test('a gap larger than the threshold starts a new cluster while boundary gaps merge', () => {
    const boundary = buildDashboardClusters([{ id: 'a', position: positionFor(DASH_GEOMETRY.plotLeft) }, { id: 'b', position: positionFor(DASH_GEOMETRY.plotLeft + DASH_GEOMETRY.clusterDist) }])
    assert.equal(boundary.length, 1, 'exactly clusterDist merges')
    const split = buildDashboardClusters([{ id: 'a', position: positionFor(DASH_GEOMETRY.plotLeft) }, { id: 'b', position: positionFor(DASH_GEOMETRY.plotLeft + DASH_GEOMETRY.clusterDist + 0.01) }])
    assert.equal(split.length, 2)
    assert.deepEqual(split.map(cluster => cluster.id), ['c0', 'c1'])
    assert.deepEqual(split.map(cluster => cluster.members.length), [1, 1])
  })

  test('positions are clamped for display and non-numeric positions count as zero', () => {
    const clusters = buildDashboardClusters([{ id: 'x', position: 'bad' }, { id: 'y' }, { id: 'z', position: -0.5 }])
    // z sits far to the left of the plot, so it forms its own cluster, clamped to the plot edge.
    assert.equal(clusters.length, 2)
    for (const cluster of clusters) {
      assert.ok(cluster.position >= 0 && cluster.position <= 1)
      assert.equal(cluster.weight, 1)
    }
    const origin = buildDashboardClusters([{ id: 'x', position: 'bad' }, { id: 'y' }])
    assert.equal(origin.length, 1)
    approximate(origin[0].position, 0)
    assert.equal(origin[0].weight, 1)
    const high = buildDashboardClusters([{ id: 'far', position: 5 }])
    assert.equal(high[0].position, 1)
    assert.equal(high[0].weight, 0)
  })

  test('empty and non-array input yields no clusters', () => {
    assert.deepEqual(buildDashboardClusters([]), [])
    assert.deepEqual(buildDashboardClusters(null), [])
    assert.deepEqual(buildDashboardClusters(undefined), [])
  })
})

describe('dashboard list filters and sorting', () => {
  test('search ignores case and surrounding spaces and only looks at titles', () => {
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { search: '  gamma ' })), ['m-early'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { search: 'project' })), [], 'type names are not part of the title search')
    assert.equal(visibleDashboardMemories(sampleMemories, { search: '' }).length, sampleMemories.length)
    assert.equal(visibleDashboardMemories(sampleMemories, { search: '   ' }).length, sampleMemories.length)
  })

  test('type filters include a catch-all for unknown types and pinned-only combines with them', () => {
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { typeFilter: 'project' })).sort(), ['m-pinned', 'm-same-position', 'm-tie'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { typeFilter: 'feedback' })), ['m-early'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { typeFilter: 'other' })), ['m-unknown'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { pinnedOnly: true })), ['m-pinned'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { pinnedOnly: true, typeFilter: 'project' })), ['m-pinned'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { pinnedOnly: true, typeFilter: 'reference' })), [])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { typeFilter: 'other', search: 'alp' })), [])
  })

  test('default urgency order lists pinned memories last and sorts fading memories first', () => {
    // Unpinned ascending weight: Gamma/Epsilon/Zeta (0.2) then Beta (0.4) then Delta (1.0, pinned flag false
    // but full weight); pinned Alpha is always last.
    const result = ids(visibleDashboardMemories(sampleMemories, {}))
    assert.deepEqual(result, ['m-early', 'm-tie', 'm-same-position', 'm-late', 'm-unknown', 'm-pinned'])
    // Weight ties prefer the earlier curve position, then title.
    const tie = visibleDashboardMemories(sampleMemories, { typeFilter: 'project' })
    assert.deepEqual(ids(tie), ['m-tie', 'm-same-position', 'm-pinned'], 'same position falls back to title order')
    assert.deepEqual(ids(visibleDashboardMemories(undefined, {})), [])
  })

  test('weight-descending keeps pinned memories first, updated uses timestamps and title sorts by locale', () => {
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { sort: 'weightDesc' })), ['m-pinned', 'm-unknown', 'm-late', 'm-tie', 'm-early', 'm-same-position'])
    assert.deepEqual(ids(visibleDashboardMemories(sampleMemories, { sort: 'updated' })), ['m-late', 'm-early', 'm-unknown', 'm-same-position', 'm-pinned', 'm-tie'])
    const byTitle = ids(visibleDashboardMemories(sampleMemories, { sort: 'title' }))
    assert.deepEqual(byTitle, [...sampleMemories].sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN')).map(item => item.id))
  })

  test('filtered results are fresh arrays and missing numeric fields are treated as zero', () => {
    const input = [{ id: 'b', title: 'B' }, { id: 'a', title: 'A', weight: 0 }]
    const result = visibleDashboardMemories(input, { sort: 'urgency' })
    assert.notEqual(result, input)
    assert.equal(input[0].id, 'b', 'input order must not be mutated')
    assert.deepEqual(ids(result), ['a', 'b'], 'missing weight is zero and the tie breaks by title')
    assert.equal(visibleDashboardMemories([{ id: 'x', title: null, type: 'project' }], { search: 'null' }).length, 0)
  })
})

describe('hover and selection state helpers', () => {
  test('hover pruning keeps valid targets, collapses a shrinking cluster and drops emptied ones', () => {
    assert.equal(pruneDashboardHover(null, ['a']), null)
    const memory = { kind: 'memory', id: 'a', source: 'chart' }
    const all = ['a', 'b']
    assert.equal(pruneDashboardHover(memory, all), memory)
    assert.equal(pruneDashboardHover(memory, ['b']), null)
    const cluster = { kind: 'cluster', ids: ['a', 'b', 'c'], source: 'chart' }
    assert.equal(pruneDashboardHover(cluster, new Set(['a', 'b', 'c'])), cluster)
    assert.deepEqual(pruneDashboardHover(cluster, new Set(['a', 'c', 'd'])), { kind: 'cluster', ids: ['a', 'c'], source: 'chart' })
    assert.deepEqual(pruneDashboardHover(cluster, ['c']), { kind: 'memory', id: 'c', source: 'chart' })
    assert.equal(pruneDashboardHover(cluster, ['z']), null)
    const curve = { kind: 'curve', position: 0.3, weight: 0.5, source: 'chart' }
    assert.equal(pruneDashboardHover(curve, []), curve)
    assert.equal(pruneDashboardHover(memory, 'not-a-set'), null)
  })

  test('selection pruning keeps valid ids, preserves identity when unchanged and drops when empty', () => {
    assert.equal(pruneDashboardSelection(null, ['a']), null)
    assert.equal(pruneDashboardSelection([], ['a']), null)
    const selected = ['a', 'b']
    assert.equal(pruneDashboardSelection(selected, ['a', 'b', 'c']), selected)
    assert.deepEqual(pruneDashboardSelection(selected, ['b', 'z']), ['b'])
    assert.equal(pruneDashboardSelection(selected, ['z']), null)
    assert.equal(pruneDashboardSelection(selected, new Set(['b'])).length, 1)
  })

  test('toggling a memory card or a merged cluster adds it, or removes it when already selected', () => {
    assert.deepEqual(toggleDashboardSelection([], ['a']), ['a'])
    assert.deepEqual(toggleDashboardSelection(['a'], ['a']), [])
    assert.deepEqual(toggleDashboardSelection(['a', 'b'], ['c', 'd']), ['a', 'b', 'c', 'd'])
    // Clicking a merged cluster with some members already selected completes the group.
    assert.deepEqual(toggleDashboardSelection(['a'], ['a', 'b', 'c']), ['a', 'b', 'c'])
    // Clicking the whole group again deselects every member.
    assert.deepEqual(toggleDashboardSelection(['a', 'b', 'c'], ['a', 'b', 'c']), [])
    // Clicking a single member of a selected group removes only that member.
    assert.deepEqual(toggleDashboardSelection(['a', 'b', 'c'], ['b']), ['a', 'c'])
    const untouched = ['a']
    assert.equal(toggleDashboardSelection(untouched, []), untouched)
    assert.deepEqual(toggleDashboardSelection(['a'], ['a', null, undefined]), [])
  })

  test('dashboard click handlers reference a real selection toggler', () => {
    const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    assert.match(source, /const toggleDashSelection = ids => \{/)
    assert.match(source, /const next = toggleDashboardSelection\(current, ids\)/)
    assert.match(source, /if \(cluster\) toggleDashSelection\(cluster\.memberIds\)/)
  })

  test('Escape clears dashboard selection before the host can close the settings panel', () => {
    const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    assert.match(source, /const onWindowKeyDownCapture = event => \{/)
    assert.match(source, /window\.addEventListener\('keydown', onWindowKeyDownCapture, true\)/)
    assert.match(source, /window\.removeEventListener\('keydown', onWindowKeyDownCapture, true\)/)
    assert.match(source, /event\.stopImmediatePropagation\(\)/)
    assert.match(source, /clearDashboardAll\(\)\n\s*\}\n\s*const onResize/)
  })

  test('hover signatures change only when the target or position changes', () => {
    assert.equal(dashboardHoverSig(null), '')
    assert.equal(dashboardHoverSig({ kind: 'curve', position: 0.123456, source: 'chart' }), 'curve:0.1235')
    assert.equal(dashboardHoverSig({ kind: 'curve', position: 0.1234, source: 'keyboard' }), 'curve:0.1234')
    assert.equal(dashboardHoverSig({ kind: 'memory', id: 'm1' }), 'memory:m1:chart')
    assert.equal(dashboardHoverSig({ kind: 'cluster', ids: ['a', 'b'], source: 'list' }), 'cluster:a|b:list')
    assert.notEqual(dashboardHoverSig({ kind: 'memory', id: 'a', source: 'chart' }), dashboardHoverSig({ kind: 'memory', id: 'a', source: 'list' }))
  })

  test('a hover resolves to the cluster that contains it', () => {
    const clusters = buildDashboardClusters([{ id: 'a', position: 0.1 }, { id: 'b', position: 0.101 }, { id: 'c', position: 0.8 }])
    assert.equal(clusters.length, 2)
    assert.equal(dashboardClusterForHover(clusters, { kind: 'memory', id: 'a' }), clusters[0])
    assert.equal(dashboardClusterForHover(clusters, { kind: 'cluster', ids: ['b', 'a'] }), clusters[0])
    assert.equal(dashboardClusterForHover(clusters, { kind: 'memory', id: 'c' }), clusters[1])
    assert.equal(dashboardClusterForHover(clusters, { kind: 'memory', id: 'missing' }), null)
    assert.equal(dashboardClusterForHover(clusters, { kind: 'curve', position: 0.5 }), null)
    assert.equal(dashboardClusterForHover(null, { kind: 'memory', id: 'a' }), null)
    assert.equal(dashboardClusterForHover(clusters, null), null)
    assert.equal(dashboardClusterForHover(clusters, { kind: 'cluster', ids: [] }), null)
  })
})

describe('pointer hit testing', () => {
  test('picks the nearest cluster within 18 CSS pixels, with a slightly larger target for merged dots', () => {
    const clusters = buildDashboardClusters([{ id: 'single', position: 0.2 }, { id: 'a', position: 0.8 }, { id: 'b', position: 0.801 }])
    assert.equal(clusters.length, 2)
    const single = clusters[0]
    const multi = clusters[1]
    assert.equal(findDashboardCluster(clusters, { x: single.x, y: single.y }, 1), single)
    assert.equal(findDashboardCluster(clusters, { x: single.x + 17.9, y: single.y }, 1), single)
    assert.equal(findDashboardCluster(clusters, { x: single.x + 18.1, y: single.y }, 1), null)
    assert.equal(findDashboardCluster(clusters, { x: multi.x + 19.9, y: multi.y }, 1), multi)
    assert.equal(findDashboardCluster(clusters, { x: multi.x + 20.1, y: multi.y }, 1), null)
    // At half scale the same CSS distance covers twice as many SVG units.
    assert.equal(findDashboardCluster(clusters, { x: single.x + 35, y: single.y }, 0.5), single)
    assert.equal(findDashboardCluster(clusters, { x: single.x + 37, y: single.y }, 0.5), null)
  })

  test('chooses the closest of two candidates inside the radius and tolerates empty input', () => {
    const clusters = buildDashboardClusters([{ id: 'a', position: 0.1 }, { id: 'b', position: 0.14 }])
    assert.equal(clusters.length, 2, 'set up two nearby single clusters')
    const first = clusters[0]
    const second = clusters[1]
    // Both are within the 18px radius, but the point is closer to the second cluster.
    const point = { x: (first.x + second.x) / 2 + 3, y: (first.y + second.y) / 2 }
    assert.ok(Math.hypot(point.x - first.x, point.y - first.y) < 18)
    assert.ok(Math.hypot(point.x - second.x, point.y - second.y) < 18)
    assert.equal(findDashboardCluster(clusters, point, 1), second)
    assert.equal(findDashboardCluster([], { x: 0, y: 0 }, 1), null)
    assert.equal(findDashboardCluster(clusters, null, 1), null)
    assert.equal(findDashboardCluster(null, { x: 0, y: 0 }, 1), null)
  })
})

describe('dashboard UI wiring', () => {
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

  test('the settings page and the dashboard both use the searchable workspace picker', () => {
    const usages = [...source.matchAll(/h\(WorkspacePicker, \{([\s\S]*?)\n\s*\}\)/g)].map(match => match[1])
    assert.equal(usages.length, 3, 'settings workspace, dashboard workspace and dashboard sort')
    const settings = usages.find(block => block.includes("id: 'dshm-workspace'"))
    assert.ok(settings)
    assert.match(settings, /items: workspaces/)
    assert.match(settings, /value: workspaceId/)
    assert.match(settings, /onChange: nextId => \{\s*if \(nextId !== workspaceId\) setWorkspaceId\(nextId\)/)
    const dashboard = usages.find(block => block.includes("id: 'dshm-dash-workspace'"))
    assert.ok(dashboard)
    assert.match(dashboard, /items: workspaces/)
    assert.match(dashboard, /value: dashboardWorkspaceId/)
    assert.match(dashboard, /onChange: nextId =>/)
    assert.match(dashboard, /setDashboardWorkspaceId\(nextId\)/)
    assert.doesNotMatch(source, /id: 'dshm-workspace'[\s\S]{0,200}h\('select'/)
  })

  test('the picker component exposes combobox semantics and keyboard handling', () => {
    assert.match(source, /role: 'combobox'/)
    assert.match(source, /'aria-expanded': picker\.open \? 'true' : 'false'/)
    assert.match(source, /'aria-controls': listId/)
    assert.match(source, /'aria-activedescendant': picker\.open && picker\.active >= 0 \? inputId \+ '-opt-' \+ picker\.active : undefined/)
    assert.match(source, /role: 'listbox'/)
    assert.match(source, /role: 'option'/)
    assert.match(source, /'aria-selected': index === picker\.active \? 'true' : 'false'/)
    assert.match(source, /if \(key === 'ArrowDown'\)/)
    assert.match(source, /if \(key === 'Enter'\)/)
    assert.match(source, /key === 'Escape' && picker\.open/)
    assert.match(source, /document\.addEventListener\('pointerdown', closeOutside\)/)
  })

  test('dashboard curve handles pointer, keyboard, selection and animation state', () => {
    assert.match(source, /onPointerMove: handlePointerMove/)
    assert.match(source, /onPointerLeave: handlePointerLeave/)
    assert.match(source, /onFocus: handleChartFocus/)
    assert.match(source, /onBlur: handleChartBlur/)
    assert.match(source, /onKeyDown: handleChartKeyDown/)
    assert.match(source, /tabIndex: 0/)
    assert.match(source, /'aria-label': t\('dashboardCurveAria'\)/)
    assert.match(source, /className: 'dshm-dash-memory' \+ \(isSelected \? ' is-selected' : ''\) \+ \(isHover \? ' is-hover' : ''\)/)
    assert.match(source, /dshm-dash-tip dshm-dash-tip--rich/)
    assert.match(source, /dshm-dash-list/)
    assert.match(source, /dashboardSelectedOne/)
    assert.match(source, /dashboardSelectedMany/)
    assert.match(source, /dashboardNoMatch/)
    assert.match(source, /dashboardFilterInfo/)
    assert.match(source, /dashRemainRef\.current = 15/)
    assert.match(source, /setDashboardTick\(value => value \+ 1\)/)
    assert.match(source, /setDashEnter\(true\)/)
  })

  test('new English and Chinese labels exist for every picker and dashboard state', () => {
    const keys = [
      'workspacePickerToggle', 'pickerNoMatch', 'dashboardTypeOther', 'dashboardJustNow',
      'dashboardRelativeMinute', 'dashboardRelativeHour', 'dashboardRelativeDay', 'dashboardAutoRefresh',
      'dashboardSearchPlaceholder', 'dashboardSortAria', 'dashboardSortUrgency', 'dashboardSortWeight',
      'dashboardSortUpdated', 'dashboardSortTitle', 'dashboardFilterAll', 'dashboardFilterPinned',
      'dashboardFilterInfo', 'dashboardFilterClear', 'dashboardNoMatch', 'dashboardSelectedOne',
      'dashboardSelectedMany', 'dashboardSelectionHint', 'dashboardSelectionCancel', 'dashboardClusterTitle',
      'dashboardClusterFoot', 'dashboardClusterMore', 'dashboardTipWeight', 'dashboardTipRemaining', 'dashboardTipUpdated',
      'dashboardTipPosition', 'dashboardNeverForget', 'dashboardPinnedShort', 'dashboardCurveAria',
    ]
    for (const key of keys) {
      assert.equal(typeof dictionaries.en[key], 'string', `en.${key}`)
      assert.equal(typeof dictionaries.zh[key], 'string', `zh.${key}`)
      assert.ok(dictionaries.en[key].length > 0, `en.${key} is empty`)
      assert.ok(dictionaries.zh[key].length > 0, `zh.${key} is empty`)
    }
    // Placeholders used by tf() must exist in both dictionaries.
    for (const [key, vars] of [['dashboardFilterInfo', ['visible', 'total']], ['dashboardAutoRefresh', ['seconds']], ['dashboardClusterTitle', ['count']], ['dashboardSelectedOne', ['title']], ['dashboardTipPosition', ['time', 'percent']]]) {
      for (const locale of ['en', 'zh']) {
        for (const name of vars) assert.ok(dictionaries[locale][key].includes('{' + name + '}'), `${locale}.${key} misses {${name}}`)
      }
    }
  })

  test('the stylesheet still carries the dashboard and picker styling', () => {
    assert.match(DASHBOARD_CSS, /\.dshm-dash-hero/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash-tip/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash-tip-more/)
    assert.match(DASHBOARD_CSS, /@media \(max-width: 860px\)/)
    assert.match(source, /const WORKSPACE_PICKER_CSS = `/)
    assert.match(source, /\.dshm-wsp-list/)
    assert.match(source, /\.dshm-wsp-option\.is-active/)
  })

  test('the client really injects the plugin stylesheet into its page', () => {
    assert.match(source, /h\('style', null, WORKSPACE_PICKER_CSS \+ DASHBOARD_CSS\)/)
  })

  test('the picker keeps a compact base layout inside the column settings field', () => {
    const pickerCss = client.__test.WORKSPACE_PICKER_CSS
    assert.match(pickerCss, /\.dshm-wsp \{ position: relative; min-width: 0;/)
    assert.doesNotMatch(pickerCss, /\.dshm-wsp \{[^}]*flex:/)
    assert.match(pickerCss, /\.dshm-workspace-picker \{ max-width: 420px; \}/)
  })

  test('the dashboard renders before a workspace is selected without touching null data', () => {
    assert.match(source, /const data = dashboard/)
    assert.match(source, /data && data\.generatedAt && h\('div', \{ className: 'dshm-dash-meta' \}/)
    assert.doesNotMatch(source, /^\s*data\.generatedAt &&/m)
  })

  test('a large merged cluster keeps its tooltip and badge bounded', () => {
    assert.match(source, /const DASHBOARD_TIP_MEMBERS = 5/)
    assert.match(source, /hoverCluster\.members\.slice\(0, DASHBOARD_TIP_MEMBERS\)/)
    assert.match(source, /dashboardClusterMore/)
    assert.match(source, /const badgeWidth = count => Math\.max\(24, 16 \+ String\(count\)\.length \* 7\)/)
  })
})
