import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { hybridSearch } from '../lib/embeddings.js'
import { renderMemoryContext } from '../lib/prompt.js'
import {
  DEFAULT_RECALL_WEIGHTING,
  RECALL_WEIGHTING_OPTIONS,
  formatRecallWeight,
  normalizeRecallWeighting,
  recallActivation,
  recallWeightPenalty,
  selectRecallMatches,
} from '../lib/recall.js'
import { selectSessionSemanticCandidates } from '../lib/session-semantic.js'
import { MemoryStore } from '../lib/store.js'
import { createMemoryTools } from '../lib/tools.js'

const DAY = 86_400_000

function makeStore(t, now = () => 1_700_000_000_000) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-recall-'))
  const store = new MemoryStore({ rootDir, now })
  t.after(() => {
    try {
      fs.rmSync(rootDir, { recursive: true, force: true })
    } catch {
      // Best effort cleanup for temp directories.
    }
  })
  return { rootDir, store }
}

test('recall weighting normalizes to the offered options', () => {
  assert.equal(DEFAULT_RECALL_WEIGHTING, 0.25)
  assert.deepEqual([...RECALL_WEIGHTING_OPTIONS], [0, 0.15, 0.25, 0.5])
  assert.equal(normalizeRecallWeighting(0), 0)
  assert.equal(normalizeRecallWeighting(0.15), 0.15)
  assert.equal(normalizeRecallWeighting(0.25), 0.25)
  assert.equal(normalizeRecallWeighting(0.5), 0.5)
  assert.equal(normalizeRecallWeighting(0.3), 0.25)
  assert.equal(normalizeRecallWeighting('nonsense'), 0.25)
  assert.equal(normalizeRecallWeighting(undefined), 0.25)
})

test('recall activation adds a log weight prior to normalized relevance', () => {
  const fresh = recallActivation(0.5, 1, 0.25)
  const half = recallActivation(0.5, 0.5, 0.25)
  const faded = recallActivation(0.5, 0.05, 0.25)
  assert.equal(fresh, 0.5)
  assert.ok(half < fresh && faded < half)
  assert.ok(Math.abs(half - (0.5 + 0.25 * Math.log(0.5))) < 1e-12)
  assert.ok(Math.abs(faded - (0.5 + 0.25 * Math.log(0.05))) < 1e-12)
  // beta = 0 restores pure relevance ranking.
  assert.equal(recallActivation(0.5, 0.05, 0), 0.5)
  assert.equal(recallWeightPenalty(0.05, 0), 0)
  // A clearly stronger match on a faded memory still beats a weak fresh one.
  assert.ok(recallActivation(0.95, 0.05, 0.25) > recallActivation(0.1, 1, 0.25))
  // The weight prior cannot beat a much stronger relevance match.
  assert.ok(recallActivation(1, 0.05, 0.25) > recallActivation(0.1, 1, 0.25))
  assert.equal(formatRecallWeight(1), '100%')
  assert.equal(formatRecallWeight(0.93), '93%')
  assert.equal(formatRecallWeight(0.05), '5.0%')
  assert.equal(formatRecallWeight(0.099), '9.9%')
})

test('recall selection keeps the pure-relevance leader as an exploration slot', () => {
  const updatedAt = '2027-01-01T00:00:00.000Z'
  const rows = [
    { id: 'faded', relevance: 1, weight: 0.05, score: recallActivation(1, 0.05, 0.5), updatedAt },
    { id: 'strong1', relevance: 0.6, weight: 1, score: recallActivation(0.6, 1, 0.5), updatedAt },
    { id: 'strong2', relevance: 0.55, weight: 1, score: recallActivation(0.55, 1, 0.5), updatedAt },
  ]
  const top2 = selectRecallMatches(rows, 2)
  assert.deepEqual(top2.map(row => row.id), ['strong1', 'faded'])
  // With a single slot there is no exploration slot to reserve.
  const top1 = selectRecallMatches(rows, 1)
  assert.equal(top1[0].id, 'strong1')
})

test('memory weight changes search ranking and the prompt index order', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  store.ensureState()
  const workspace = { id: 'ws-recall', title: 'Recall Project', path: 'D:\\recall', sessionIds: ['s-1'] }
  store.ensureWorkspace(workspace)
  // The old memory has a slightly stronger keyword match (two content hits).
  const old = store.createMemory(workspace.id, {
    title: 'Shared keyword',
    content: 'shared keyword shared keyword',
    type: 'project',
  })
  clock += 7 * DAY // half of the 14-day cycle: weight is about 9.5%
  const fresh = store.createMemory(workspace.id, {
    title: 'Shared keyword two',
    content: 'shared keyword',
    type: 'project',
  })
  const pinned = store.createMemory(workspace.id, {
    title: 'Pinned reference',
    content: 'pinned reference',
    type: 'reference',
    pinned: true,
  })

  const plain = store.searchMemories(workspace.id, 'shared keyword', { limit: 8, recallWeighting: 0 })
  assert.equal(plain.matches[0].id, old.id)
  const weighted = store.searchMemories(workspace.id, 'shared keyword', { limit: 8, recallWeighting: 0.25 })
  assert.equal(weighted.matches[0].id, fresh.id)
  const oldRow = weighted.matches.find(row => row.id === old.id)
  const freshRow = weighted.matches.find(row => row.id === fresh.id)
  assert.ok(oldRow.weight > 0.09 && oldRow.weight < 0.10)
  assert.equal(freshRow.weight, 1)
  assert.ok(oldRow.relevance > freshRow.relevance)
  assert.ok(Math.abs(freshRow.score - freshRow.relevance) < 1e-9)
  assert.ok(oldRow.score < oldRow.relevance)
  assert.equal(oldRow.state, 'active')

  const viaHybrid = await hybridSearch(store, workspace.id, 'shared keyword', {
    limit: 8,
    config: { memoryCycleDays: 14, recallWeighting: 0.25 },
  })
  assert.equal(viaHybrid.matches[0].id, fresh.id)
  assert.equal(viaHybrid.semantic.enabled, false)
  const viaHybridPlain = await hybridSearch(store, workspace.id, 'shared keyword', {
    limit: 8,
    config: { memoryCycleDays: 14, recallWeighting: 0.25 },
    recallWeighting: 0,
  })
  assert.equal(viaHybridPlain.matches[0].id, old.id)

  const rendered = renderMemoryContext(store, workspace)
  assert.match(rendered, /ordered with pinned memories first, then by recall strength/)
  assert.match(rendered, /Weight reflects how strongly a memory is retained, not whether it is true or important/)
  const pinnedIndex = rendered.indexOf(pinned.id)
  const freshIndex = rendered.indexOf(fresh.id)
  const oldIndex = rendered.indexOf(old.id)
  assert.ok(pinnedIndex >= 0 && freshIndex >= 0 && oldIndex >= 0)
  assert.ok(pinnedIndex < freshIndex)
  assert.ok(freshIndex < oldIndex)
  assert.match(rendered, /## Pinned/)
  assert.match(rendered, /## Active/)
  assert.match(rendered, /\(weight 100%, updated \d{4}-\d{2}-\d{2}\)/)
  assert.match(rendered, /\(weight 9\.5%, updated \d{4}-\d{2}-\d{2}\)/)
})

test('memory tools expose weight in search, read and list results', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  store.ensureState()
  const workspace = { id: 'ws-tools-recall', title: 'Tools Recall', path: 'D:\\tools-recall', sessionIds: ['s-1'] }
  store.ensureWorkspace(workspace)
  const old = store.createMemory(workspace.id, {
    title: 'Shared keyword',
    content: 'shared keyword shared keyword',
    type: 'project',
  })
  clock += 7 * DAY
  const fresh = store.createMemory(workspace.id, {
    title: 'Shared keyword two',
    content: 'shared keyword',
    type: 'project',
  })
  const registry = { list: () => [workspace] }
  const config = {
    autoSummarize: true,
    memoryCycleDays: 14,
    reviewBackFraction: 0.25,
    recallWeighting: 0.25,
  }
  const tools = Object.fromEntries(
    createMemoryTools({ store, workspaceRegistry: registry, getConfig: () => config }).map(tool => [tool.name, tool]),
  )
  const context = { agent: { session: { id: 's-1', header: { createdAt: 1_700_000_000_000 } } } }
  const search = await tools.memory_search.execute({ query: 'shared keyword' }, context)
  assert.equal(search.matches[0].id, fresh.id)
  assert.equal(typeof search.matches[0].weight, 'number')
  assert.equal(typeof search.matches[0].relevance, 'number')
  const searchText = tools.memory_search.output.render({}, search)[0].text
  assert.match(searchText, /weight 100%/)
  assert.match(searchText, /weight \d+(\.\d+)?%/)
  // The search hit counted as a review, so the old memory's weight moved back.
  const read = await tools.memory_read.execute({ id: old.id }, context)
  assert.equal(typeof read.weight, 'number')
  assert.ok(read.weight > 0.1)
  assert.match(tools.memory_read.output.render({}, read)[0].text, /weight: \d+(\.\d+)?%/)
  const list = await tools.memory_list.execute({}, context)
  assert.equal(list.memories[0].id, fresh.id)
  assert.ok(list.memories.every(memory => typeof memory.weight === 'number'))
  assert.match(tools.memory_list.output.render({}, list)[0].text, /weight 100%/)
})

test('session-model rerank candidates fill by recall weight instead of recency', () => {
  const memories = [
    { id: 'recent', title: 'Recent', description: '', type: 'project', tags: [], content: 'recent', updatedAt: '2027-01-02T00:00:00.000Z' },
    { id: 'strong', title: 'Strong', description: '', type: 'project', tags: [], content: 'strong', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'middle', title: 'Middle', description: '', type: 'project', tags: [], content: 'middle', updatedAt: '2026-06-01T00:00:00.000Z' },
  ]
  const weights = new Map([['recent', 0.1], ['strong', 0.9], ['middle', 0.5]])
  const { candidates } = selectSessionSemanticCandidates(memories, [], { weights })
  assert.deepEqual(candidates.map(candidate => candidate.id), ['strong', 'middle', 'recent'])
  // Without a weights map the previous recency order is preserved.
  const fallback = selectSessionSemanticCandidates(memories, [])
  assert.deepEqual(fallback.candidates.map(candidate => candidate.id), ['recent', 'middle', 'strong'])
})
