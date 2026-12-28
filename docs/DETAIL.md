# DSH Memory

DSH Memory gives each DSH Desktop **workspace** a local, durable memory that
its sessions can read and update, plus a settings page where the user can
manage memories and copy selected memories to another machine.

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
  state.json                          installation boundary + per-session cursors
  exports/                            default directory for exported JSON bundles
  workspaces/<workspaceId>/
    workspace.json                    DSH workspace id, path, title
    memory/
      MEMORY.md                       generated active index injected into the prompt
      <id>.md                         one active Markdown memory note per file
    archive/
      <id>.md                         archived memories (user-managed in Settings only)
    index/
      entries.json                    generated metadata index
      embeddings.json                 optional vector cache keyed by content hash
```

Each memory file is a small Markdown document with YAML frontmatter
(`name`, `description`, `type`, `tags`, timestamps, origin session and
`pinned`; archived files also carry `archivedAt`). The files are the source of
truth; `MEMORY.md` and `entries.json` are rebuilt from the active files after
every change. Writes use a temporary file and rename in the same directory.
`embeddings.json` is derived data and can be deleted at any time.

## Capacity and archive tiers

Every workspace has an **active** tier (`memory/`, default limit 200, range
1–5000 via `maxActiveMemories`) and an **archived** tier (`archive/`).

- Creating, restoring, updating an archived id, automatic summary writes, and
  imports that would exceed the active limit first archive the
  least-recently-updated **unpinned** active memories until the limit fits.
- Pinned memories are never archived automatically and are listed first in the
  injected index.
- If pinned memories occupy every slot and no room can be made, the write fails
  before touching any file with `CAPACITY_REACHED`; no partial archive is left
  behind.
- `MEMORY.md` lists active memories only, so the injected prompt stays bounded
  (~6000 characters). **Archived and deleted memories are invisible to the
  assistant**: `memory_search`, `memory_read`, `memory_list`, `memory_save`,
  prompt injection, semantic candidates and automatic summaries all operate on
  active memories only. Passing an archived id to `memory_read` or
  `memory_save` is rejected, and a new memory with an archived memory's title
  is rejected. Only the user can restore an archived memory by clicking
  Restore (or saving edits to it) in the settings page, which respects capacity.
- Raising or lowering the limit does not retroactively archive existing
  memories; it applies to the next write, restore, or import.
- The archive is never pruned automatically. Disk usage therefore grows over
  time until the user deletes memories in the settings page.

## Semantic search (optional)

Semantic search is **off by default** (`semanticSearchEnabled = false`):
`memory_search` performs only local keyword matching and does not call a model
or API, even if custom embedding settings are already filled in. When enabled,
`semanticSearchMode` selects one of two sources:

- `session-model` (default source): every `memory_search` reads the live model
  selection from `agent.model.current()` and calls it through DSH's `ctx.llm`
  service. A model switch inside the same session therefore applies to the very
  next search without saving settings again. Up to 40 **active** candidate memories are
  sent (keyword hits first, then recent ones), with at most 18000 characters of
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
  filter). Archived and deleted memories are never returned.
- `memory_read` — read one **active** memory by id; an archived/deleted id is
  rejected with a hint to restore it in Settings.
- `memory_list` — list **active** memory titles, newest first; optional `limit`
  and `type`. Archived/deleted memories are never listed and there is no
  `state` parameter.
- `memory_save` — add an active memory, or pass an existing active id to replace
  it. An archived id cannot be read, updated or restored; an archived memory's
  title cannot be reused for a new memory. Supports `pinned`. Capacity rules apply.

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
- Capacity is planned before writing: imported and existing memories compete
  for active slots, the oldest unpinned are archived, and an impossible plan
  (too many pinned) rejects the entire import without modifying the workspace.
- The settings page runs the export/import through an authenticated DSH web
  route (`/api/rgdsgz/dsh-memory`, default `required` auth) using same-origin
  fetch. Export paths are resolved host-side; nothing is uploaded anywhere.

## Settings

The **Settings → Memory** page combines:

- the automatic-summarization switch (default on);
- active memory limit (default 200, range 1–5000);
- optional semantic-search configuration (provider, base URL, model, timeout,
  API key with keep/replace/clear semantics);
- the memory browser (workspace selector, state/type filters, search, create,
  edit, pin, archive, restore, delete, select for export);
- export path/selection controls and the import file picker with conflict
  policy.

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
Same-workspace summary jobs are queued; a summary that exceeds capacity may
archive the oldest unpinned memories, which the UI reports when actions are
initiated from the page.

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
by 38 automated tests in `test/memory.test.js` and `test/features.test.js`,
plus real DSH Desktop UI verification of the batch flow and inline notices.

Validated against DSH Desktop `0.4.0-rc.1` on 2026-12-27 in an isolated
`desktop` profile (separate DSH_HOME, real DSH Web shell): the Settings → 记忆
category registers and renders the plugin page; the memory browser lists
workspace memories, keyword search returns matches and the detail editor opens;
selecting memories and exporting to a custom absolute path writes a JSON bundle;
importing that bundle with the "skip" conflict policy reports 2 skipped and with
"overwrite" reports 2 updated, with no console errors or failed requests.
Capacity eviction, embedding fallback, cross-store transfer and cross-workspace
import are covered by the automated tests; no two-machine end-to-end copy was
performed.

Version 0.3.0 was also checked in the real DSH Desktop UI on 2026-12-27: the
plugin page reported version 0.3.0; semantic search was off by default, could be
enabled with the two source choices shown, and an enabled `session-model`
search returned semantic hits (`match: "both"`); the setting was restored to
off afterwards. Live switching between two models within one session, custom
embeddings calls and two-machine transfer remain covered by automated tests
rather than a live end-to-end run.
