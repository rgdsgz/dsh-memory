import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadClient } from './helpers/client-harness.mjs'

const client = loadClient()
const {
  DASH_TOPO,
  dashboardCurveWeight,
  formatDashboardPercent,
  shortMemoryTitle,
  buildDashboardTopology,
  dashboardNodeLabel,
  dashboardSessionShort,
  dashboardMemoryTitle,
  dashboardUpdatedMs,
  visibleDashboardMemories,
  dashboardRelativeParts,
  dictionaries,
  DASHBOARD_CSS,
} = client.__test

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

describe('power-law forgetting curve helpers', () => {
  test('curve weight starts at 100%, keeps a 5% residual at the end and never increases', () => {
    assert.equal(dashboardCurveWeight(0), 1)
    assert.equal(dashboardCurveWeight(1), 0.05)
    let previous = 1
    for (let step = 1; step <= 100; step += 1) {
      const weight = dashboardCurveWeight(step / 100)
      assert.ok(weight <= previous + 1e-12, 'curve must be monotonically decreasing')
      assert.ok(weight >= 0.05 - 1e-12 && weight <= 1)
      previous = weight
    }
    assert.equal(dashboardCurveWeight('0.25'), dashboardCurveWeight(0.25))
    assert.equal(dashboardCurveWeight(-1), 1)
    assert.equal(dashboardCurveWeight(2), 0.05)
    assert.equal(dashboardCurveWeight(undefined), 1)
    assert.equal(dashboardCurveWeight(Number.NaN), 1)
    // 1 / (1 + 19 * position): exactly 50% at position 1/19.
    approximate(dashboardCurveWeight(0.5), 1 / 10.5)
    approximate(dashboardCurveWeight(1 / 19), 0.5)
    assert.equal(dashboardCurveWeight(1), 1 / (1 + 19))
  })

  test('weight formatting truncates to one decimal below 10% and rounds to integer otherwise', () => {
    assert.equal(formatDashboardPercent(1), '100%')
    assert.equal(formatDashboardPercent(0.586), '59%')
    assert.equal(formatDashboardPercent(0.599), '60%')
    assert.equal(formatDashboardPercent(0.1), '10%')
    assert.equal(formatDashboardPercent(0.0999), '9.9%')
    assert.equal(formatDashboardPercent(0.096), '9.6%')
    assert.equal(formatDashboardPercent(0.05), '5.0%')
    assert.equal(formatDashboardPercent(0.0500001), '5.0%')
    assert.equal(formatDashboardPercent(0.05 + 1e-9), '5.0%')
    assert.equal(formatDashboardPercent(0), '0%')
    assert.equal(formatDashboardPercent(-1), '0%')
    assert.equal(formatDashboardPercent(undefined), '0%')
  })

  test('node labels are shortened to a bounded width', () => {
    assert.equal(shortMemoryTitle('短标题'), '短标题')
    assert.equal(shortMemoryTitle('一二三四五六七八九十'), '一二三四五六七八九十')
    assert.equal(shortMemoryTitle('一二三四五六七八九十甲'), '一二三四五六七八九…')
    assert.equal(shortMemoryTitle('这是一个超过十个字的记忆标题'), '这是一个超过十个字…')
    assert.equal(shortMemoryTitle('abcdefghijkl', 6), 'abcde…')
    assert.equal(shortMemoryTitle('', 6), '')
    assert.equal(shortMemoryTitle(null), '')
    assert.equal(shortMemoryTitle('  前后空白  '), '前后空白')
    assert.equal(shortMemoryTitle('一二三四五六七八九十十一', 2), '一二三四五六七八九…', 'limit below 2 falls back to 10')
  })
})

describe('relative time units and invalid timestamps', () => {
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

describe('workspace-centered memory topology', () => {
  const topoMemories = [
    { id: 'a1', title: 'A1', type: 'project', originSessionId: 's1', updatedAt: '2026-03-01T00:00:00.000Z', pinned: false },
    { id: 'b1', title: 'B1', type: 'reference', originSessionId: 's2', updatedAt: '2026-03-04T00:00:00.000Z', pinned: false },
    { id: 'a2', title: 'A2', type: 'feedback', originSessionId: 's1', updatedAt: '2026-03-03T00:00:00.000Z', pinned: true },
    { id: 'c1', title: 'C1', type: 'experimental', originSessionId: '', updatedAt: '2026-03-02T00:00:00.000Z', pinned: false },
  ]

  test('sessions become arms from the center and newer memories sit closer to the center', () => {
    const topo = buildDashboardTopology(topoMemories, 1_000)
    assert.equal(topo.nodes.length, 4)
    assert.equal(topo.arms.length, 3)
    assert.equal(topo.sessionCount, 3)
    assert.deepEqual(topo.center, { x: DASH_TOPO.cx, y: DASH_TOPO.cy })
    // Newest B1 sits exactly on the innermost ring.
    const byId = new Map(topo.nodes.map(node => [node.id, node]))
    assert.equal(byId.get('b1').rank, 0)
    assert.equal(byId.get('b1').r, DASH_TOPO.r0)
    // A2 (3rd) is nearer the center than A1 (1st).
    assert.ok(byId.get('a2').rank < byId.get('a1').rank)
    assert.ok(byId.get('a2').r < byId.get('a1').r)
    assert.ok(byId.get('b1').r <= byId.get('c1').r)
    // Pinned memory overrides its arm color and gets a larger dot.
    assert.equal(byId.get('a2').color, '#fbbf24')
    assert.equal(byId.get('a2').dotR, 7.5)
    // Unpinned memories take the color of their session arm so nodes and the
    // legend agree; different sessions get different arm colors.
    assert.equal(byId.get('a1').arm, byId.get('a2').arm)
    assert.equal(byId.get('a1').color, byId.get('a2').arm.color)
    assert.equal(byId.get('b1').color, byId.get('b1').arm.color)
    assert.notEqual(byId.get('b1').arm.color, byId.get('a1').arm.color)
    assert.equal(byId.get('c1').color, byId.get('c1').arm.color)
    assert.equal(byId.get('a1').dotR, 6.5)
    // Every node is attached to exactly one arm and sits on its arm's line.
    for (const node of topo.nodes) {
      assert.equal(node.arm.members.some(member => String(member.memory.id) === node.id), true)
      const dotAngle = (node.arm.angle + node.rankWiggle) * Math.PI / 180
      approximate(node.x, DASH_TOPO.cx + node.r * Math.cos(dotAngle), 1e-9)
      approximate(node.y, DASH_TOPO.cy + node.r * Math.sin(dotAngle), 1e-9)
    }
    // Arms are spread evenly around the circle starting at the fixed angle.
    assert.equal(topo.arms[0].angle, -55)
    approximate(topo.arms[1].angle, -55 + 120)
    approximate(topo.arms[2].angle, -55 + 240)
  })

  test('missing or non-numeric timestamps sort last and ties keep input order', () => {
    const topo = buildDashboardTopology([
      { id: 'bad', originSessionId: 's', updatedAt: 'nope' },
      { id: 'first', originSessionId: 's', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'second', originSessionId: 's', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'newest', originSessionId: 's', updatedAt: '2026-02-01T00:00:00.000Z' },
    ])
    const ranks = Object.fromEntries(topo.nodes.map(node => [node.id, node.rank]))
    assert.equal(ranks.newest, 0)
    assert.equal(ranks.first, 1)
    assert.equal(ranks.second, 2)
    assert.equal(ranks.bad, 3)
    const all = topo.nodes.map(node => node.r)
    assert.equal(all[0], DASH_TOPO.r0, 'newest node is the innermost one')
  })

  test('a large single session spreads over its whole arm instead of stacking', () => {
    const many = []
    for (let index = 0; index < 12; index += 1) {
      many.push({ id: 'x' + index, title: 'x' + index, originSessionId: 'session-16cc10ce', updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() })
    }
    const topo = buildDashboardTopology(many)
    assert.equal(topo.arms.length, 1)
    const radii = topo.nodes.map(node => node.r)
    assert.equal(radii[0], DASH_TOPO.r0, 'newest memory still sits on the innermost ring')
    approximate(radii[radii.length - 1], DASH_TOPO.rMax)
    for (let index = 1; index < radii.length; index += 1) {
      assert.ok(radii[index] > radii[index - 1], 'memory radius strictly grows outward within one arm')
    }
    assert.equal(topo.arms[0].endR, DASH_TOPO.rMax)
  })

  test('many sessions group beyond the arm budget into one "other sessions" arm', () => {
    const memories = []
    for (let index = 0; index < 10; index += 1) {
      memories.push({
        id: 'm' + index,
        originSessionId: 's' + String(index).padStart(2, '0'),
        type: index % 2 === 0 ? 'project' : 'feedback',
        updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      })
    }
    const topo = buildDashboardTopology(memories)
    assert.equal(topo.sessionCount, 10)
    assert.equal(topo.arms.length, 8, '7 own arms plus one grouped arm')
    const own = topo.arms.slice(0, 7)
    const other = topo.arms[7]
    assert.equal(other.grouped, true)
    assert.equal(other.key, '__other__')
    assert.equal(own.every(arm => arm.grouped === false), true)
    assert.equal(own.reduce((sum, arm) => sum + arm.members.length, 0), 7)
    assert.equal(other.members.length, 3)
    // The three oldest sessions fall into the grouped arm.
    assert.deepEqual(other.members.map(entry => entry.memory.id).sort(), ['m0', 'm1', 'm2'])
  })

  test('large memory sets stay inside the topology canvas', () => {
    const memories = []
    for (let index = 0; index < 120; index += 1) {
      memories.push({ id: 'm' + index, originSessionId: 's' + (index % 6), updatedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString() })
    }
    const topo = buildDashboardTopology(memories)
    for (const node of topo.nodes) {
      assert.ok(node.r <= DASH_TOPO.rMax)
      assert.ok(node.x >= 0 && node.x <= DASH_TOPO.width, `x ${node.x} inside canvas`)
      assert.ok(node.y >= 0 && node.y <= DASH_TOPO.height, `y ${node.y} inside canvas`)
    }
  })

  test('memories on one arm alternate sides of the arm axis as a zigzag polyline', () => {
    const many = []
    for (let index = 0; index < 9; index += 1) {
      many.push({ id: 'z' + index, title: 'z' + index, originSessionId: 'zigzag', updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() })
    }
    const topo = buildDashboardTopology(many)
    assert.equal(topo.arms.length, 1)
    const arm = topo.arms[0]
    assert.deepEqual(arm.nodes.map(node => node.id), arm.members.map(entry => String(entry.memory.id)))
    const rad = arm.angle * Math.PI / 180
    const axisX = Math.cos(rad)
    const axisY = Math.sin(rad)
    const signedOffsets = topo.nodes.map(node => {
      // Perpendicular offset = signed distance from the arm axis.
      const dx = node.x - DASH_TOPO.cx
      const dy = node.y - DASH_TOPO.cy
      return (dx * -axisY) + (dy * axisX)
    })
    assert.ok(signedOffsets[0] < -10, 'first memory sits left of the axis')
    for (let index = 1; index < signedOffsets.length; index += 1) {
      assert.ok(signedOffsets[index] * signedOffsets[index - 1] < 0, `memory ${index} alternates sides`)
      assert.ok(Math.sign(signedOffsets[index]) === -Math.sign(signedOffsets[index - 1]))
    }
    for (const node of topo.nodes) {
      assert.equal(Math.abs(node.lateral), DASH_TOPO.zigzag)
      assert.ok(Math.abs(node.lateral) >= DASH_TOPO.zigzag, 'lateral offset is preserved')
      // Still on the ring r: distance from the center is exactly r.
      approximate(Math.hypot(node.x - DASH_TOPO.cx, node.y - DASH_TOPO.cy), node.r, 1e-9)
    }
    // Consecutive zigzag points are connected, not straight from the center.
    const segA = Math.hypot(arm.nodes[1].x - arm.nodes[0].x, arm.nodes[1].y - arm.nodes[0].y)
    const radialA = Math.abs(arm.nodes[1].r - arm.nodes[0].r)
    assert.ok(segA > radialA, 'zigzag segment is longer than the radial gap')
    // A lone memory on an arm has no lateral offset.
    const single = buildDashboardTopology([{ id: 'one', originSessionId: 'only', updatedAt: '2026-01-01T00:00:00.000Z' }])
    assert.equal(single.nodes[0].lateral, 0)
    assert.equal(single.nodes[0].rankWiggle, 0)
  })

  test('dense arms shrink their markers and keep every memory inside the canvas', () => {
    const memories = []
    for (let index = 0; index < 120; index += 1) {
      memories.push({ id: 'd' + index, originSessionId: 'busy', updatedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString() })
    }
    const topo = buildDashboardTopology(memories)
    assert.equal(topo.arms.length, 1)
    for (const node of topo.nodes) {
      assert.ok(node.dotR < 6.5, 'markers shrink when memories are packed on one arm')
      assert.ok(node.dotR >= DASH_TOPO.minDotR, 'markers never shrink below the readable minimum')
      assert.ok(node.x >= 0 && node.x <= DASH_TOPO.width)
      assert.ok(node.y >= 0 && node.y <= DASH_TOPO.height)
    }
    // A small arm keeps the full-size marker.
    const small = buildDashboardTopology([
      { id: 's1', originSessionId: 'a', updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 's2', originSessionId: 'a', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
    assert.ok(small.nodes.every(node => node.dotR === 6.5))
  })

  test('empty, invalid and missing memory lists yield an empty topology without throwing', () => {
    for (const input of [[], null, undefined, 'not-a-list']) {
      const topo = buildDashboardTopology(input)
      assert.deepEqual(topo.nodes, [])
      assert.deepEqual(topo.arms, [])
      assert.equal(topo.sessionCount, 0)
      assert.equal(topo.step, DASH_TOPO.stepMax)
    }
    const skipped = buildDashboardTopology([null, undefined, {}, { id: 'ok', originSessionId: 's' }])
    assert.deepEqual(skipped.nodes.map(node => node.id), ['ok'])
  })

  test('node labels follow the arm direction', () => {
    assert.equal(dashboardNodeLabel(null), '')
    assert.equal(dashboardNodeLabel({}), '')
    assert.equal(dashboardNodeLabel({ arm: { angle: -55 } }), 'start')
    assert.equal(dashboardNodeLabel({ arm: { angle: 90 } }), 'middle')
    assert.equal(dashboardNodeLabel({ arm: { angle: 125 } }), 'end')
    assert.equal(dashboardNodeLabel({ arm: { angle: 270 } }), 'middle')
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
    const result = ids(visibleDashboardMemories(sampleMemories, {}))
    assert.deepEqual(result, ['m-early', 'm-tie', 'm-same-position', 'm-late', 'm-unknown', 'm-pinned'])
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

describe('dashboard UI wiring', () => {
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

  test('the dashboard only renders a forgetting curve for the selected memory', () => {
    assert.match(source, /function renderTopologySvg\(topo, selectedId, coreName, corePath\)/)
    const topoFn = source.slice(source.indexOf('function renderTopologySvg('), source.indexOf('function renderTooltip('))
    assert.ok(topoFn.length > 0)
    assert.doesNotMatch(topoFn, /\bselectedProject\b/, 'nested topology renderer must not reach into renderDashboard locals')
    assert.doesNotMatch(topoFn, /\bwsName\b/)
    assert.match(topoFn, /\bcoreName\b/)
    assert.match(topoFn, /\bcorePath\b/)
    assert.match(source, /function renderTooltip\(node, wsName\)/)
    assert.match(source, /function renderCurveSvg\(memory, cycleMs\)/)
    assert.match(source, /function renderDetail\(memory, cycleMs\)/)
    assert.match(source, /function renderDashboard\(\)/)
    assert.match(source, /const selectedMemory = selectedId \? topoNodes\.get\(selectedId\)\.memory : null/)
    assert.match(source, /selectedMemory\s*\n\s*\? renderDetail\(selectedMemory, cycleMs\)/)
    assert.match(source, /dashboardDetailEmpty/)
    assert.match(source, /dashboardDetailEmptyHint/)
    assert.match(source, /dashboardCurveNoteDetail/)
    assert.match(source, /dashboardCurveNotePinned/)
  })

  test('session labels strip the shared session- prefix', () => {
    assert.equal(dashboardSessionShort('session-16cc10ce-c837-4ee6-85e9-3887f779c496'), '16cc10ce')
    assert.equal(dashboardSessionShort('Session-ABC'), 'ABC')
    assert.equal(dashboardSessionShort('plain-id-123'), 'plain-id')
    assert.equal(dashboardSessionShort(''), '')
    assert.equal(dashboardSessionShort(null), '')
    assert.equal(dashboardSessionShort(undefined), '')
  })

  test('clicking a topology node or a list memory selects that memory and clicking the canvas clears it', () => {
    assert.match(source, /onClick: event => \{\s*if \(event && typeof event\.stopPropagation === 'function'\) event\.stopPropagation\(\)\s*toggleDashSelected\(node\.id\)/)
    assert.match(source, /className: 'topo-node' \+ \(selected \? ' is-selected' : ''\) \+ \(hovered \? ' is-hover' : ''\)/)
    assert.match(source, /onMouseEnter: \(\) => setDashHover\(node\.id, 'node'\)/)
    assert.match(source, /onFocus: \(\) => setDashHover\(node\.id, 'keyboard'\)/)
    assert.match(source, /setDashHover\(id, 'list'\)/)
    assert.match(source, /function insideDashInteractive\(target\) \{/)
    assert.match(source, /clearDashSelected\(\)/)
    assert.match(source, /renderTooltip\(tooltipNode, wsName\)/)
    assert.match(source, /function toggleDashSelected\(id\) \{/)
  })

  test('a pinned memory opens a flat 100% detail instead of a decaying curve', () => {
    assert.match(source, /const pinned = memory\.pinned === true/)
    assert.match(source, /'aria-label': tf\('dashboardCurveAriaDetail', \{ percent \}\)/)
    assert.match(source, /t\('dashboardCurveNotePinned'\)/)
  })

  test('new English and Chinese labels exist for every dashboard state', () => {
    const keys = [
      'dashboardMetaCycle', 'dashboardMetaReview', 'dashboardMetaUpdated', 'dashboardPickerHint',
      'dashboardNoPath', 'dashboardWsDesc', 'dashboardDetachedDesc', 'dashboardWsActive',
      'dashboardWsPinned', 'dashboardWsArchived', 'dashboardEnterTopology', 'dashboardWorkspaceEmpty',
      'dashboardEmptyWorkspaceHint', 'dashboardBackToWorkspaces', 'dashboardTopoHeading', 'dashboardTopoSummary',
      'dashboardTopoAria', 'dashboardNodeAria', 'dashboardCoreSub', 'dashboardOtherSessions',
      'dashboardSessionUnknown', 'dashboardSessionName', 'dashboardSessionCount', 'dashboardLegendPinned',
      'dashboardLegendCenter', 'dashboardTopoNote', 'dashboardDetailEmpty', 'dashboardDetailEmptyHint',
      'dashboardDetailClose', 'dashboardStatWeight', 'dashboardStatRemaining', 'dashboardStatUpdated',
      'dashboardStatPosition', 'dashboardCurveResidual', 'dashboardCurveAriaDetail', 'dashboardCurveNoteDetail',
      'dashboardCurveNotePinned', 'dashboardTipFoot',
      'workspacePickerToggle', 'pickerNoMatch', 'dashboardTypeOther', 'dashboardJustNow',
      'dashboardRelativeMinute', 'dashboardRelativeHour', 'dashboardRelativeDay', 'dashboardAutoRefresh',
      'dashboardSearchPlaceholder', 'dashboardSortAria', 'dashboardSortUrgency', 'dashboardSortWeight',
      'dashboardSortUpdated', 'dashboardSortTitle', 'dashboardFilterAll', 'dashboardFilterPinned',
      'dashboardTipWeight', 'dashboardTipRemaining', 'dashboardTipUpdated', 'dashboardTipPosition',
      'dashboardNeverForget', 'dashboardPinnedShort', 'dashboardCurveAria',
      'dashboardWorkspaceSearch',
    ]
    for (const key of keys) {
      assert.equal(typeof dictionaries.en[key], 'string', `en.${key}`)
      assert.equal(typeof dictionaries.zh[key], 'string', `zh.${key}`)
      assert.ok(dictionaries.en[key].length > 0, `en.${key} is empty`)
      assert.ok(dictionaries.zh[key].length > 0, `zh.${key} is empty`)
    }
    // Placeholders used by tf() must exist in both dictionaries.
    for (const [key, vars] of [
      ['dashboardAutoRefresh', ['seconds']],
      ['dashboardMetaCycle', ['days']],
      ['dashboardMetaReview', ['fraction']],
      ['dashboardMetaUpdated', ['time']],
      ['dashboardWsActive', ['count']],
      ['dashboardTopoSummary', ['sessions', 'count']],
      ['dashboardNodeAria', ['title', 'percent']],
      ['dashboardCoreSub', ['count']],
      ['dashboardSessionName', ['id']],
      ['dashboardSessionCount', ['count']],
      ['dashboardCurveAriaDetail', ['percent']],
      ['dashboardCurveNoteDetail', ['time']],
      ['dashboardWorkspaceEmpty', ['name']],
    ]) {
      for (const locale of ['en', 'zh']) {
        for (const name of vars) assert.ok(dictionaries[locale][key].includes('{' + name + '}'), `${locale}.${key} misses {${name}}`)
      }
    }
  })

  test('the stylesheet carries the star-map glass treatment scoped to the dashboard', () => {
    assert.match(DASHBOARD_CSS, /\.dshm-dash \{ position: relative;/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash::before \{ content: ""/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash::after \{ content: ""/)
    assert.match(DASHBOARD_CSS, /@keyframes dshmNebula/)
    assert.match(DASHBOARD_CSS, /\.topo-node\.is-selected/)
    assert.match(DASHBOARD_CSS, /\.dshm-topo-tip/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash-detail/)
    assert.match(DASHBOARD_CSS, /@media \(prefers-reduced-motion: reduce\)/)
    assert.match(DASHBOARD_CSS, /\.dshm-btn \{/)
    // Real Electron panels flickered or went black when backdrop-filter blurred under animated
    // transforms; the glass look must come from layered translucent gradients and light motion only.
    assert.doesNotMatch(DASHBOARD_CSS, /backdrop-filter/)
    assert.doesNotMatch(DASHBOARD_CSS, /filter: blur\(/)
    assert.match(DASHBOARD_CSS, /@keyframes dshmNebula \{ from \{ opacity: [.\d]+; \} to \{ opacity: [.\d]+; \} \}/)
    // Every non-conditional selector line must stay inside the dashboard scope.
    const selectorLines = DASHBOARD_CSS.split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('@') && !line.startsWith('}'))
      .filter(line => line.includes('{') && !line.startsWith('--'))
    for (const line of selectorLines) {
      if (line.startsWith('from') || line.startsWith('to') || /^\d+%/.test(line)) continue
      assert.ok(line.startsWith('.dshm-dash'), `unscoped selector: ${line.slice(0, 80)}`)
    }
    assert.match(source, /h\('style', null, WORKSPACE_PICKER_CSS \+ DASHBOARD_CSS\)/)
  })

  test('the picker and the settings page are unchanged by the dashboard rewrite', () => {
    assert.match(source, /h\(WorkspacePicker, \{/)
    assert.match(source, /role: 'combobox'/)
    assert.match(source, /if \(key === 'ArrowDown'\)/)
    assert.match(source, /document\.addEventListener\('pointerdown', closeOutside\)/)
    assert.match(source, /className: 'dshm-dash'/)
    assert.doesNotMatch(source, /toggleDashboardSelection\(/)
    assert.doesNotMatch(source, /buildDashboardClusters/)
  })

  test('each session arm is drawn as one polyline, never as per-memory straight lines', () => {
    const topoFn = source.slice(source.indexOf('function renderTopologySvg('), source.indexOf('function renderTooltip('))
    assert.doesNotMatch(topoFn, /h\('line'/, 'no per-memory radial lines are drawn any more')
    assert.match(topoFn, /topo\.arms\.forEach\(arm => \{/)
    assert.match(topoFn, /h\('polyline', \{/)
    assert.match(topoFn, /className: 'topo-edge topo-arm-edge'/)
    assert.match(topoFn, /points,/)
    assert.match(topoFn, /\.concat\(armNodes\.map\(pt\)\)\.join\(' '\)/)
    assert.match(topoFn, /className: 'topo-edge topo-arm-edge is-selected'/)
    // One gradient per arm keyed by the arm, not one per memory.
    assert.match(topoFn, /id: 'dshmTopoArm-' \+ safeId\(arm\.key\)/)
    assert.doesNotMatch(topoFn, /dshmTopoEdge-/)
  })

  test('the dashboard offers workspace search in the hero picker and on the card grid', () => {
    assert.match(source, /const \[dashWorkspaceQuery, setDashWorkspaceQuery\] = useState\(''\)/)
    assert.match(source, /h\(WorkspacePicker, \{\s*id: 'dash-ws-select',\s*className: 'dshm-dash-ws-picker',\s*items: allWorkspaces,\s*value: dashboardWorkspaceId,/)
    assert.match(source, /const filteredWorkspaces = filterWorkspaceList\(allWorkspaces, dashWorkspaceQuery\)/)
    assert.match(source, /id: 'dash-ws-search',/)
    assert.match(source, /placeholder: t\('dashboardWorkspaceSearch'\)/)
    assert.match(source, /filteredWorkspaces\.length === 0/)
    assert.match(source, /filteredWorkspaces\.map\(item => h\('button'/)
    assert.doesNotMatch(source, /id: 'dash-ws-select',\s*className: 'dshm-dash-select'/)
    assert.equal(dictionaries.en.dashboardWorkspaceSearch, 'Search workspaces by name or path…')
    assert.equal(dictionaries.zh.dashboardWorkspaceSearch, '按名称或路径搜索工作区…')
    // The dashboard dropdown must not be clipped by the hero or hidden behind cards.
    assert.match(DASHBOARD_CSS, /\.dshm-dash \.dshm-dash-hero \{[^}]*overflow: visible;[^}]*z-index: 5;/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash \.dshm-dash-ws-picker \.dshm-wsp-toggle \{[^}]*position: absolute/)
    assert.match(DASHBOARD_CSS, /\.dshm-dash \.dshm-dash-ws-search-row \{/)
  })
})
