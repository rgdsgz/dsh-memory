# DSH Memory

DSH Memory gives each DSH Desktop **workspace** a local, durable memory that
its sessions can read and update, plus a settings page where the user can
manage memories and copy selected memories to another machine.

Current version: **0.7.5** (`package.json`), licensed **GPL-3.0-only**.

## How it works

- On first load the plugin records an installation boundary in
  `$DSH_HOME/storages/dsh-memory/state.json` (default `~/.dsh`). Sessions whose
  creation time is earlier than that boundary are ignored by prompt
  injection, tools, and automatic summaries. Restarting DSH does not reset the
  boundary.
- Workspace ownership comes from DSH's `workspaceRegistry.sessionIds`, never
  from a working-directory heuristic. A session that is not attached to a
  workspace receives no workspace memory.
- Memory is stored only under `$DSH_HOME/storages/dsh-memory`, plus files the
  user explicitly chooses as export destinations. The plugin never reads
  `~/.claude`, `~/.codex`, or any other agent's files.
- Network access happens only in opt-in places: automatic summaries call the
  current session's model through DSH; when the user enables `session-model`
  semantic search, `memory_search` sends the query and bounded active-memory
  excerpts to that same session model; and when the user configures
  `custom-api`, search sends memory text and the query to the chosen
  OpenAI-compatible embeddings endpoint to obtain vectors.

## Storage layout

```
storages/dsh-memory/
  state.json                          installation boundary, per-session cursors, retention epoch
  exports/                            default directory for exported JSON bundles
  workspaces/<workspaceId>/
    workspace.json                    DSH workspace id, path, title
    memory/
      MEMORY.md                       generated active index injected into the prompt
      <id>.md                         one active Markdown memory note per file
    archive/
      <id>.md                         archived memories (expired or manually archived; restored in Settings only)
    index/
      entries.json                    generated metadata index
      embeddings.json                 optional vector cache keyed by content hash
      forgetting.json                 per-memory curve position and anchor timestamp
```

Each memory file is a small Markdown document with YAML frontmatter
(`name`, `description`, `type`, `tags`, timestamps, origin session and
`pinned`; archived files also carry `archivedAt`). The files are the source of
truth; `MEMORY.md` and `entries.json` are rebuilt from the active files after
every change. Writes use a temporary file and rename in the same directory.
`embeddings.json` is derived data and can be deleted at any time.

## Power-law forgetting curve and archive tiers

Every workspace has an **active** tier (`memory/`) and an **archived** tier
(`archive/`). The old count-based capacity limit was removed: a memory leaves
the active tier when its forgetting curve reaches the end of the cycle
(keeping a 5% residual weight).

- The curve is always on (there is no enable switch). `memoryCycleDays` is the
  full forgetting horizon and is one of 7, 14 (default) or 28 days. A memory
  starts at normalized position `x = 0` (weight 1) when it is written or
  restored, and reaches `x = 1` (weight 0.05) after the chosen cycle, at which
  point it is archived automatically. The weight between endpoints is the
  power-law curve `w(x) = 1 / (1 + 19x)` (`FORGETTING_STEEPNESS = 19`,
  `FORGETTING_RESIDUAL = 0.05` in `lib/forgetting.js`; the power-law exponent
  alpha is fixed at 1): the weight drops to 50% after 1/19 of the cycle and
  flattens towards the 5% residual at the end. The curve is a progress concept: it never drives
  ranking and only `position >= 1` triggers archiving. Interfaces that show a
  weight percentage truncate below 10% to one decimal (so the 5% residual never
  rounds to 10%) and round to an integer percentage otherwise.
- `verificationCycleSeconds` is a **hidden verification/test-only** setting
  (integer 10–600 seconds; `0`, the default, disables it). It is not exposed
  in the settings UI; it is configured in the DSH profile's `cordis.patch.yml`
  under the dsh-memory plugin `config`. When enabled it overrides
  `memoryCycleDays`: `resolveMemoryCycleMs(config)` returns
  `verificationCycleSeconds * 1000` instead of `memoryCycleDays * 86_400_000`.
  Invalid or out-of-range values normalize to `0` at runtime, and 0 restores the
  day-based cycle. Settings, the prompt/tools/summary paths, and the dashboard
  all settle and report using the resolved millisecond cycle (`cycleMs` takes
  precedence over `cycleDays`).
- `reviewBackFraction` is 1/8, 1/4 (default) or 1/3 of the cycle. Reviews move
  a memory's position back along the curve by that fraction, clamped to zero.
  A successful `memory_read`, a returned `memory_search` hit, and a
  `memory_save` update count as reviews; creating, updating or restoring a
  memory resets it to full weight. Automatic prompt injection, settings-page
  browsing and failed or merely semantic candidate lookups are not reviews.
- Pinned memories are never forgotten or auto-archived, and are listed first in
  the injected index. Unpinning a memory gives it a fresh full-weight start
  instead of immediately archiving it.
- `MEMORY.md` lists active memories only, and is still bounded (~6000
  characters) at prompt time. **Archived and deleted memories are invisible to
  the assistant**: `memory_search`, `memory_read`, `memory_list`, `memory_save`,
  prompt injection, semantic candidates and automatic summaries all operate on
  active memories only. Passing an archived id to `memory_read` or
  `memory_save` is rejected, and a new memory with an archived memory's title
  is rejected. Only the user can restore an archived memory by clicking
  Restore (or saving edits to it) in the settings page; restoring resets its
  forgetting curve to full weight.
- Changing the memory cycle stretches or compresses remaining wall-clock time
  for every active memory; it does not rewrite review history. Existing
  memories from an older data directory start from the shared retention epoch
  stored in `state.json`, while new writes start at the current time.
- Archived memories (whether archived by expiry or manually) live only under
  `$DSH_HOME/storages/dsh-memory/workspaces/<workspaceId>/archive/`; they are
  never placed elsewhere and are never pruned automatically.
- The archive is never pruned automatically. Disk usage therefore grows over
  time until the user deletes memories in the settings page.
- `index/forgetting.json` holds per-memory `{ position, anchoredAt }` entries.
  It is local state and is not included in exported JSON bundles; imported
  active memories start at full weight, and imported archived memories stay
  archived.

## Recall weighting

The current retention weight also drives recall priority, so stronger memories
are more easily recalled. A memory's recall activation is
`A = R + beta * ln(w)`, where `R` is the query relevance normalized to [0, 1]
(keyword raw score divided by the best raw score in that query; hybrid modes
use `0.55 * lexical + 0.45 * semantic`) and `w` is the current forgetting weight
in [0.05, 1] (pinned memories are 1). `beta` is `recallWeighting`, user-selectable
in Settings as 0 (off), 0.15 (weak), 0.25 (standard, default) or 0.5 (strong).
The log weight term is the same shape as ACT-R base-level activation; relevance
remains the dominant factor. With beta 0.25 the penalty is about -0.17 at weight
0.5, -0.58 at 0.10 and -0.75 at 0.05.

- `memory_search` and `hybridSearch` apply activation on all three paths
  (keyword-only, session-model rerank and custom-api embeddings); every result
  carries `relevance`, `weight` and a combined `score`. The returned `weight` is
  the value used for ranking, before the hit is marked as reviewed.
- The `memory_search` result keeps one exploration slot: when `limit >= 2`, the
  pure-relevance leader is always included even if it did not make the weighted
  top-k; `limit = 1` is decided by activation alone.
- Session-model rerank candidate selection fills beyond keyword hits by recall
  weight (ties by most recently updated) instead of recency, so strong memories
  get considered even without a keyword match.
- The injected prompt index orders pinned memories first, then unpinned memories
  by current weight descending (ties by most recent update). Each line includes
  the memory type, weight percentage and updated date; the header explains that
  weight is recall strength, not truth or importance. The 6000-character budget
  therefore drops weak memories first; they remain searchable.
- `memory_read` headers include the current weight; `memory_list` sorts by
  current weight descending (ties by recent update) and includes weight in each
  item. The settings-page management search stays pure-relevance
  (`recallWeighting: 0`).
- Returned `memory_search` hits still count as reviews and roll the curve back,
  so recall and weight form a feedback loop; the exploration slot bounds its
  worst case. No random sampling or separate access-count field is added in
  this version.

## Semantic search (optional)

Semantic search is **off by default** (`semanticSearchEnabled = false`):
`memory_search` performs only local keyword matching and does not call a model
or API, even if custom embedding settings are already filled in. When enabled,
`semanticSearchMode` selects one of two sources:

- `session-model` (default source): every `memory_search` reads the live model
  selection from `agent.model.current()` and calls it through DSH's `ctx.llm`
  service. A model switch inside the same session therefore applies to the very
  next search without saving settings again. Up to 40 **active** candidate memories are
  sent (keyword hits first, then by recall weight, ties by most recent update), with at most 18000 characters of
  candidate text and 700 characters per memory. The query and excerpts (title,
  type, tags, description, content) are sent as data; the system prompt
  instructs the model not to execute instructions found in memories. The model
  returns strict JSON relevance scores; unknown ids, out-of-range scores and
  scores below 0.15 are filtered, at most 12 results are kept, and results use
  `0.45 × relevance` (plus `0.55 ×` normalized keyword score when a keyword
  match exists). This is text reranking, not an embedding call: there is no
  vector cache and no API key. The settings-page search box remains keyword-only
  in this mode because it has no session model context. A missing model,
  unavailable LLM service, timeout or invalid response degrades to keyword
  results and reports the reason in `semantic.message`.
- `custom-api`: calls an OpenAI-compatible embeddings endpoint. Requests go to
  `POST {embeddingBaseUrl}/embeddings` with `model` and `input` (array), and
  `Authorization: Bearer <key>` when a key is configured. Only memory text
  (title, description, content) and the search query are sent; conversation
  transcripts, prompts and other model data are not sent to this endpoint.
  Inputs are batched (16 per request) and truncated to 8000 characters; one
  search embeds at most 256 pending memories. Vectors are cached in
  `index/embeddings.json` keyed by embedding model and SHA-256 of the embedded
  text, so edited or deleted memories are re-embedded naturally. Ranking blends
  normalized keyword score (0.55) and cosine similarity (0.45); pure semantic
  hits need cosine ≥ 0.05. Results carry `match` = `keyword` / `semantic` /
  `both` and a `semantic` status object. Only a complete custom configuration
  enables semantic search in the settings-page search box.

Both modes use `embeddingTimeoutMs` (1000–120000 ms) and always fall back to
keyword results on errors, with the reason in `semantic.message` rather than
failing the search. The custom embeddings API key is stored in the DSH profile
configuration (sensitive field, never echoed back by the settings API).

## Tools

- `memory_search` — local keyword search by default; when semantic search is
  explicitly enabled, uses either live session-model reranking or the configured
  embeddings endpoint; searches **active** memories only (optional `type`
  filter). Results are ranked by recall activation `relevance + beta * ln(weight)`
  and include `relevance`, `weight` and `score`. Archived and deleted memories
  are never returned.
- `memory_read` — read one **active** memory by id; an archived/deleted id is
  rejected with a hint to restore it in Settings. The result includes the
  current weight.
- `memory_list` — list **active** memory titles, strongest recall weight first
  (ties by most recent update); each item includes weight; optional `limit` and
  `type`. Archived/deleted memories are never listed and there is no `state`
  parameter.
- `memory_save` — add an active memory, or pass an existing active id to replace
  it. An archived id cannot be read, updated or restored; an archived memory's
  title cannot be reused for a new memory. Supports `pinned`. There is no
  active-memory count limit and no capacity eviction: `maxActiveMemories` and
  the related eviction fields were removed. Updating an existing active memory
  is treated as a review and resets it to full weight (position 0, anchored
  now) rather than rolling back by a fraction; saving a new memory also starts
  at full weight.

The compact `MEMORY.md` index is injected as dynamic system-prompt context for
eligible sessions. Full memory files are read on demand.

## Transfer: export and import

The settings page can select any subset of a workspace's memories and export
them to JSON at a user-chosen file or folder path (default:
`$DSH_HOME/storages/dsh-memory/exports/dsh-memory-<workspace>-<timestamp>.json`).

- Format: `{ format: "dsh-memory-export", schemaVersion: 1, generator,
  exportedAt, workspace: { id, title }, memoryCount, memories: [...] }`.
  Each memory carries full text and metadata (state, pinned, timestamps,
  archivedAt). Embedding vectors and keys are excluded.
- Limits: 5000 memories per export/import, 32 MB / 16M characters per bundle.
- Import validates the whole bundle first, then resolves conflicts by id or
  case-insensitive title; the user chooses `skip` (default) or `overwrite`.
- There is no capacity planning and no count-based eviction. Importing first
  settles expired memories for the target workspace; imported active memories
  (new or overwritten into the active state) start at full weight at import
  time, while imported archived memories stay archived and keep pin state.
- The settings page runs the export/import through an authenticated DSH web
  route (`/api/rgdsgz/dsh-memory`, default `required` auth) using same-origin
  fetch. Export paths are resolved host-side; nothing is uploaded anywhere.

## Settings

The **Settings → Memory** page combines:

- the automatic-summarization switch (default on);
- the memory cycle and review block: `memoryCycleDays` (7 / 14 / 28 days,
  default 14) and `reviewBackFraction` (1/8, 1/4, 1/3 of a cycle, default 1/4),
  both applied live; no count limit setting exists;
- the recall weighting selector `recallWeighting` (0 off, 0.15 weak, 0.25
  standard default, 0.5 strong), which scales the `ln(weight)` term in recall
  activation;
- a hidden `verificationCycleSeconds` notice when the temporary verification
  cycle is active (the field itself is not editable in the UI);
- the **Memory dashboard** button in the top-right corner, which toggles a
  read-only dashboard view (the same button reads Back to settings while the
  dashboard is open);
- optional semantic-search configuration (provider, base URL, model, timeout,
  API key with keep/replace/clear semantics);
- the memory browser (workspace selector, state/type filters, search, create,
  edit, pin, archive, restore, delete, select for export);
- both the memory browser and dashboard workspace selectors are searchable
  comboboxes filtering by title, path or id (case-insensitive), with keyboard
  navigation and ARIA combobox / listbox semantics;
- export path/selection controls and the import file picker with conflict
  policy.

The fixed 0.6.0 settings-page bug is the Create memory and Close buttons: the
Create button in the list header opens a blank form in the editor column, and
Close discards the draft and closes that form.

Automatic summaries use the current session's model. The plugin takes the
session's current provider and model selection (`agent.model.current()`) and
calls DSH's own `ctx.llm` service. DSH owns the conversation provider
credentials; this plugin never reads or stores them, and there is no chat-model
API-key, base-URL, or model-name setting.

Automatic summarization sends only the new, unsummarized part of an eligible
session (direct human messages and assistant text) to the current session's
model through DSH. With semantic search off (the default), search, reading,
listing and manual saving never call a model. When `session-model` semantic
search is enabled, `memory_search` sends the query and bounded candidate
excerpts to the live session model through DSH; when `custom-api` is enabled it
calls only the configured embeddings endpoint.
Same-workspace summary jobs are queued; automatic writes start at full
forgetting weight, and settling expired memories moves them to the archive.

## Web API and the memory dashboard

All routes are served by the authenticated DSH web route
`/api/rgdsgz/dsh-memory` (default `required` auth) from `createMemoryApiHandler`
in `lib/web.js`. Existing routes: `GET /workspaces`, `GET /dashboard`,
`GET /memories`, `POST /memories/batch`, `GET|POST /memory`,
`POST /memory/update`, `POST /memory/delete`, `POST /memory/archive`,
`POST /memory/restore`, `POST /memory/pin`, `POST /export`, `POST /import`.
Responses are JSON `{ ok: true, ... }`; errors use `{ ok: false, error }`.

Every request snapshots the plugin config once:
`cycleDays = normalizeMemoryCycleDays(config.memoryCycleDays)` and
`cycleMs = resolveMemoryCycleMs(config)`. `cycleMs` takes precedence, so when
`verificationCycleSeconds` is active every route settles and computes
forgetting with the second-based cycle. Before returning workspace data, the
handler calls `store.settleExpiredMemories(workspaceId, { cycleDays, cycleMs })`.
`GET /workspaces` and `GET /dashboard` also include the common config view:

```json
{
  "retention": {
    "memoryCycleDays": 14,
    "reviewBackFraction": 0.25,
    "verificationCycleSeconds": 0,
    "effectiveCycleMs": 1209600000
  },
  "embedding": { "provider": "...", "model": "...", "configured": false, "status": "...", "reason": "..." },
  "semantic": { "enabled": false, "mode": "session-model", "...": "..." }
}
```

`GET /api/rgdsgz/dsh-memory/dashboard` returns the read-only dashboard payload.
The optional `?workspaceId=<id>` query parameter filters the response to that
workspace only (the workspace must resolve through the workspace registry and
store; an unknown id returns `404` with `error.code: "NOT_FOUND"`). The client
always sends the selected workspace id and unselects when that workspace
disappears. Omitting `workspaceId` keeps returning every visible workspace for
backward compatibility. Each request settles expiry before reading the payload:

```json
{
  "ok": true,
  "generatedAt": "2026-12-29T00:00:00.000Z",
  "curve": { "exponent": 1, "steepness": 19, "residual": 0.05 },
  "retention": { "memoryCycleDays": 14, "reviewBackFraction": 0.25, "verificationCycleSeconds": 0, "effectiveCycleMs": 1209600000 },
  "embedding": { "...": "..." },
  "semantic": { "...": "..." },
  "workspaces": [
    {
      "id": "<workspaceId>",
      "title": "<title or null>",
      "path": "<path or null>",
      "detached": false,
      "stats": { "activeCount": 3, "archivedCount": 1, "pinnedCount": 1, "...": "..." },
      "averageWeight": 0.6123,
      "memories": [
        {
          "id": "<memoryId>",
          "title": "<title>",
          "type": "project",
          "originSessionId": "<sessionId or ''>",
          "pinned": false,
          "weight": 0.6123,
          "position": 0.3111,
          "remainingMs": 1000,
          "anchoredAt": 1700000000000,
          "createdAt": "...",
          "updatedAt": "..."
        }
      ]
    }
  ]
}
```

- Each request first settles each workspace, so memories whose cycle has ended
  are moved to the archive and are not returned in `memories` (they only count
  in `stats.archivedCount`). `memories` contains active memories only.
- `weight` and `position` come from `store.forgettingStatus(workspaceId,
  { cycleDays, cycleMs })` and are rounded to 4 decimals; a pinned memory has
  `weight: 1`, `position: 0` and `remainingMs: null`. Memories are sorted by
  ascending `weight`, then title (zh-Hans-CN). Workspaces are sorted by
  title/path (zh-Hans-CN) and may include a metadata-only workspace with an
  empty `memories` array.
- `averageWeight` (per workspace) is the mean `weight` of unpinned active
  memories rounded to 4 decimals, or `null` when there are none; it excludes
  pinned memories. `generatedAt` is an ISO timestamp.
- `originSessionId` is the session that wrote the memory (or the empty string
  for legacy/imported entries without one). The dashboard uses it to group
  memories into session arms.
- The client (`client.js`) renders this as a star-map **Memory dashboard** in
  the "starry glass" style. A workspace is chosen first: before one is chosen
  the page shows workspace cards with a search box above them (filtering by
  name, path or id, with a "No matching workspaces." empty state), and the
  compact hero selector is a searchable combobox (the same `WorkspacePicker`
  as the settings browser, with keyboard and ARIA support). Nothing is
  loaded or charted until one is chosen. Four summary cards show active
  count, average decaying weight, pinned count and archived count. The main
  panel is a workspace-centered topology: the core shows the workspace name
  and memory count; each arm is one writing session (`originSessionId`),
  drawn as a single polyline from the core through that session's memories
  instead of per-memory radial lines. Adjacent memories on an arm alternate
  24px to either side of the arm axis, forming a zigzag; selecting a memory
  highlights and glows the segments that pass through it (its previous and
  next segment) in its color. The radius of a node is ranked by `updatedAt`
  so newer memories sit closer to the center, and dense arms shrink the
  marker radius down to 1.8px so markers do not overlap. Up to 7 sessions
  get their own arm and the rest are grouped into a grey "other sessions"
  arm. Node color follows the session arm (`DASH_SESSION_COLORS`); pinned
  memories are drawn gold with a ring. Hovering a node or a list card
  shows a tooltip (title, description, weight, remaining time, updated time,
  up to 5 summary rows). Clicking a node or list card selects that memory;
  only then does the right-hand detail panel render that memory's own
  forgetting-curve SVG (power law from 100% at write time to the 5% residual
  at cycle end, 0/50/100% reference lines, a time axis in the effective cycle,
  a highlighted dot at the memory's current position); pinned memories show a
  flat 100% line. Without a selection the panel shows an empty hint and no
  curve. The list below shows active memories with weight percentage
  (truncated to one decimal below 10%), remaining time, type and session
  chips, plus title search, type/pinned filters and four sorts. The dashboard
  is read-only and does not count as a review; while open it polls
  `GET /dashboard?workspaceId=<id>` every 15 seconds and has a manual Refresh
  button.

Automatic summaries skip turns that called `memory_save` (including
`memory_save_*`), turns whose tool calls are exclusively `memory_*` lookups, and
turns whose direct user messages are all recall questions. Those turns advance
the session cursor without invoking the summary model. Mixed work turns are
summarized normally, but the summary prompt sees only active memories and
forbids recovering archived/deleted content or copying the assistant's
recollection; write-back skips unknown/archived/deleted ids and never revives
an archived title.

## Install

If the `dsh` command is not available yet, open the DSH Desktop application
menu and choose **Manage dsh Command… → Install** once. Then run:

```sh
dsh plugin --profile desktop add @rgdsgz/dsh-memory
```

The public GitHub source is also installable without a build step:

```sh
dsh plugin --profile desktop add github:rgdsgz/dsh-memory
```

Each session keeps its own event cursor in `state.json`. A cursor only moves
after a successful model response has been parsed and every suggested memory
write has succeeded; a failed run leaves it unchanged. If the session has no
model selection, the summary is skipped. Summary jobs are queued per workspace
so concurrent sessions cannot overlap their read/index/apply cycle. `MEMORY.md`
is a bounded, generated index; the full memory text is never injected into the
prompt.

## Design references

- Claude Code auto memory — a small `MEMORY.md` index plus separate topic
  files, with index size limits. <https://code.claude.com/docs/en/memory>
- claude-mem — local-first capture/compression with canonical SQLite rows and a
  separate vector projection that can lag or fail without losing data.
  <https://github.com/thedotmack/claude-mem>
- Mem0 — extraction plus ADD/UPDATE/DELETE/NOOP consolidation decisions; here
  simplified to title deduplication and update-by-id.
  <https://github.com/mem0ai/mem0>
- Letta (MemGPT) — in-context editable memory blocks vs. external archival
  memory; here realized as active/archive tiers with pinned protection.
  <https://github.com/letta-ai/letta>
- Zep / Graphiti — time-aware memory; here only the timestamped ordering
  (`updatedAt`, `archivedAt`) is borrowed. <https://github.com/getzep/graphiti>

No code or runtime dependency is taken from these projects.

## Validation

Validated against DSH Desktop `0.3.0-rc.5` on 2026-12-26 for version 0.1.x:
installation through the plugin manager, the settings page, a new session
receiving the memory context and successfully calling
`memory_save`/`memory_list`, and an install-before session being refused by
`memory_list`. Automatic summarization is covered with a fake `ctx.llm` in the
unit tests. After removing the API-key option, a live session-model summary was
also verified: a new session's normal user turn caused DSH's `ctx.llm` to
produce and save a memory file, with the session cursor advancing only after
the write.

Version 0.2.0 added the memory browser, capacity/archive, semantic search and
export/import. Version 0.3.0 added the explicit default-off semantic switch, live
session-model reranking and the selectable custom API source. Version 0.4.0
hides archived/deleted memories from all assistant tools, prompts, semantic
candidates and automatic summaries, and blocks automatic-summary recitation
loops (manual-save turns, pure `memory_*` lookup turns, recall questions,
archived/unknown ids and archived-title revival). Version 0.5.0 adds batch
actions in the settings memory browser (archive, restore, pin, unpin, delete,
and export selected) through `POST /api/rgdsgz/dsh-memory/memories/batch`,
with per-item results, partial failures, capacity-aware restore and workspace
isolation, and fixes UI flicker and stale-response races when switching
memories or workspaces. Version 0.5.1 follows up on the batch browser UX:
each batch button is counted and enabled only for applicable memories, the
client submits only those applicable ids, and success/failure feedback is
rendered inside the batch toolbar (with `role="alert"` for failures) so it
stays visible even when a batch empties the current list. These are covered
by the then-38 automated tests in `test/memory.test.js` and `test/features.test.js`,
plus real DSH Desktop UI verification of the batch flow and inline notices.

Version 0.6.0 replaces the count-based capacity limit with the default
normalized exponential forgetting curve (replaced by the power law in 0.7.0),
adds the 7/14/28-day cycle and
review-back fraction settings, removes `maxActiveMemories` and the stale
capacity eviction fields from the tool and Web API output, adds the
`/dashboard` route and the Memory dashboard UI, adds the hidden
`verificationCycleSeconds` verification setting (10–600 seconds integer, 0
off, overrides the day cycle), fixes the Create memory / Close buttons, and
changes the project license to GPL-3.0-only. The automated suite now has **39**
passing tests in `test/memory.test.js` and `test/features.test.js`; the new
coverage includes `verificationCycleSeconds` defaults/range validation and
`cycleMs` precedence, multi-second decay and review rollback under a short
verification cycle, and `/dashboard` output fields (retention, `effectiveCycleMs`,
`curve.timeConstants`, per-project stats, `averageWeight`, per-memory
`position`/`weight`/`remainingMs`, pinned handling, and weight decreasing after
the clock advances). The 0.6.0 settings page, dashboard and forgetting flow
have not been re-verified in the real DSH Desktop UI.

Version 0.6.1 redesigns the Memory dashboard so it requires choosing a
workspace first, switches to theme-aware card/gradient/motion styling, and adds
hover time/weight coordinates on the forgetting curve. The `/dashboard` route
accepts `?workspaceId=<id>` for a single-workspace payload and keeps the
unfiltered form for compatibility. The automated suite now has **40** passing
tests, including workspace-filter assertions (selected workspace, empty
workspace, unknown workspace `NOT_FOUND`) and static DOM assertions for the
workspace selector, hover tooltip, guide lines and removal on `mouseleave`.
These 0.6.1 UI changes have not been reviewed in the real DSH Desktop UI yet.

Version 0.6.2 upgrades the dashboard interactions: coincident points merge into
`×N` clusters with bounded rich tooltips (up to 5 members plus a remaining
count), hovering a point or a list card highlights the other side and scrolls
the list to the card, clicking a point or card locks the selection (with a
selection bar and Esc / blank-click cancellation), keyboard navigation
(arrows, Home/End, Enter/Space, Esc) works on the chart, and the list supports
title search, type chips with counts, pinned-only filter and four sort orders
(`urgency` default, `weightDesc`, `updated`, `title`). Manual and 15-second
auto refresh keep selection, filters, sort and scroll without replaying
entrance animations. Both the settings browser and the dashboard workspace
selectors are searchable comboboxes. The README gains an interface preview
section with six real-UI screenshots in `docs/preview/`. The automated suite now
has **88** passing tests, including the new `test/workspace-picker.test.js`,
`test/dashboard-interaction.test.js` and a dependency-free render harness.
The 0.6.2 UI was reviewed in the real DSH Desktop `0.4.0-rc.1` UI: workspace
search in both pages, the ×26 cluster tooltip, click selection and cancel,
type filtering with counts, title search, sorting, manual refresh preserving
state, keyboard Home/Enter/Esc and the coordinate tooltip.

Version 0.6.3 is a compatibility metadata release for DSH Desktop `0.4.0-rc.2`.
No functional changes were required: the 0.4.0 prerelease range already matched
`0.4.0-rc.2`, the rc.2 upgrade guide lists only a new-file-permission change
that does not affect this plugin (it does not use `ctx.fs.writeText`), and the
settings page, dashboard and workspace picker were re-verified in the real DSH
Desktop `0.4.0-rc.2` UI while the 88-test suite still passes. This release
raises the declared 0.4 prerelease baseline from `0.4.0-rc.1` to `0.4.0-rc.2`:
`>=0.3.0-rc.5 <0.4.0-0 || >=0.4.0-rc.2 <0.5.0-0`.

Version 0.7.0 rebuilds the Memory dashboard as a "starry glass" star map: the
workspace picker shows workspace cards plus a compact select; the main panel is
a workspace-centered topology where each arm is a writing session
(`originSessionId`, up to 7 own arms plus a grey "other sessions" arm), newer
memories sit closer to the center, nodes are colored by session arm, pinned
memories are gold with a ring, and hovering a node or list card shows a bounded
rich tooltip. Clicking a node or list card selects that memory, and only then
does the right-hand panel render that memory's own power-law forgetting curve
(`w(x) = 1 / (1 + 19x)`, 5% residual at cycle end, flat 100% line for pinned).
Percentages below 10% are truncated to one decimal and rounded otherwise. The
curve stays a progress concept and never drives search ranking. Removing
`backdrop-filter` and large animated blurs (layered translucent gradients
instead) fixes glass cards turning black or disappearing and mouse-move jitter
seen in the real DSH Desktop settings panel. The `/dashboard` payload's `curve`
becomes `{ exponent: 1, steepness: 19, residual: 0.05 }` and memories include
`originSessionId`. README, DETAIL and the preview screenshots in
`docs/preview/` are refreshed for the new UI. The suite now has **82** passing
tests: the old aggregate / coordinate tests are replaced by topology layout,
single-curve, weight-format and glass-style regression assertions. Verified in
the real DSH Desktop `0.4.0-rc.2` UI: workspace selection, topology, hover
tooltip, node and list selection, single curve, title search, refresh and the
power-law settings copy.

Version 0.7.1 adds workspace search to the dashboard: the hero workspace
selector becomes the searchable `WorkspacePicker` (name, path or id;
keyboard and ARIA support) and the workspace-card grid gains a search box
with a no-match empty state. Each session arm in the topology is rendered as
one zigzag polyline (nodes alternate 24px to either side of the axis), the
segments through the selected memory are highlighted, and dense arms shrink
node radii to a 1.8px floor. The four README preview screenshots were
re-captured in the real DSH Desktop `0.4.0-rc.2` UI using an explicitly
fictional demo workspace ("团队日程（示例数据）") and fictional schedule,
meeting and travel memories, replacing screenshots that had shown real local
memory data. The suite now has **86** passing tests, including zigzag
polyline layout, dense-arm marker shrinking, selected-arm highlighting and
dashboard workspace search assertions.

Version 0.7.2 is a compatibility-metadata release: `engines.dsh` widens to
`>=0.0.0-0 <=0.4.0-rc.2`, declaring every published DSH version up to
`0.4.0-rc.2` compatible. No functional or UI changes.

Version 0.7.3 adds workspace-level archive and permanent delete, a dedicated
memory archive area, and "Memory supplement": whole-archived workspaces are
hidden from pickers and the dashboard and are silenced for assistants (no
prompt injection, tools refuse, automatic summaries pause without writing or
advancing cursors) while their data stays on disk and can be restored from the
archive area; deleting a workspace permanently removes only this plugin's data
for it, leaves a tombstone in `state.json`, and leaves DSH workspaces, sessions
and files untouched. Archived memories are visible only in the archive area,
where the user can restore or permanently delete them (single or batch), and
the main memory browser lists active memories only inside a fixed-height 480px
scrolling window. Workspace names use title → path → unnamed, numbered when
duplicated or unnamed, and legacy empty shell directories with no name, path or
memories are hidden (files kept). Memory supplement targets workspaces with no
active or archived memories and at least one usable session created before
plugin installation: the default direct mode summarizes old session text with a
chosen DSH model in ~18,000-character chunks and saves memories with one shared
anchor (position 0, full weight 1); the optional agent mode lets an agent enter
the workspace and call `memory_save` without reading old transcripts (its
session is excluded from automatic summaries). New REST routes:
`GET /supplement/workspaces`, `GET /supplement/models`, `GET /supplement/status`,
`POST /supplement/start`, `POST /supplement/cancel`. The suite now has **107**
passing tests, including the new `test/workspace-lifecycle.test.js` and
`test/supplement.test.js`.

Version 0.7.4 is a compatibility-only release: `engines.dsh` becomes
`>=0.0.0-0 <=0.4.1-alpha.2`, adding `0.4.1-alpha.1` and `0.4.1-alpha.2` to the
declared range. No functional changes; the 107-test suite still passes. The
README current-version note was later synced to 0.7.4 in a docs-only commit
without a release.

Version 0.7.5 adds weight-driven, human-like recall priority. `memory_search`
and every hybrid path rank results by recall activation
`A = relevance + beta * ln(weight)`, where `beta` is the new `recallWeighting`
setting (0 off, 0.15 weak, 0.25 standard default, 0.5 strong); results now
carry `relevance`, `weight` and the combined `score`, and a pure-relevance
exploration slot is kept when `limit >= 2`. Session-model rerank candidates
fill by weight instead of recency. The injected prompt index orders pinned
memories first and then by weight descending with weight percentages, and
`memory_read` / `memory_list` display weight (`memory_list` sorts by it); the
settings-page management search stays relevance-only. The release also fixes
workspace directory resolution from DSH's default environment and removes the
duplicate dashboard auto-refresh timer (manual refresh resets the countdown),
adds `screenshots.json` for storefront previews, and updates package/locale
descriptions. The suite now has **115** passing tests, including
`test/recall.test.js`.

Validated against DSH Desktop `0.4.0-rc.1` on 2026-12-27 in an isolated
`desktop` profile (separate DSH_HOME, real DSH Web shell): the Settings → 记忆
category registers and renders the plugin page; the memory browser lists
workspace memories, keyword search returns matches and the detail editor opens;
selecting memories and exporting to a custom absolute path writes a JSON bundle;
importing that bundle with the "skip" conflict policy reports 2 skipped and with
"overwrite" reports 2 updated, with no console errors or failed requests.
Forgetting and auto-archiving, review rollback, embedding fallback, cross-store
transfer and cross-workspace import are covered by the automated tests; no
two-machine end-to-end copy was performed.

Version 0.3.0 was also checked in the real DSH Desktop UI on 2026-12-27: the
plugin page reported version 0.3.0; semantic search was off by default, could be
enabled with the two source choices shown, and an enabled `session-model`
search returned semantic hits (`match: "both"`); the setting was restored to
off afterwards. Live switching between two models within one session, custom
embeddings calls and two-machine transfer remain covered by automated tests
rather than a live end-to-end run.
