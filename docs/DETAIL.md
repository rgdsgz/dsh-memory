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
- Network access happens only in two opt-in places: automatic summaries call
  the current session's model through DSH, and — when the user configures an
  OpenAI-compatible embeddings endpoint — search sends memory text and the
  query to that endpoint to obtain vectors.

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
      <id>.md                         archived memories (still searchable)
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
  (~6000 characters). Archived memories remain reachable through
  `memory_search` and `memory_read`; saving an archived id (or clicking
  Restore in the UI) promotes it back to active while respecting capacity.
- Raising or lowering the limit does not retroactively archive existing
  memories; it applies to the next write, restore, or import.
- The archive is never pruned automatically. Disk usage therefore grows over
  time until the user deletes memories in the settings page.

## Semantic search (optional)

`embeddingProvider` is `none` by default (local keyword search only) or
`openai-compatible`.

- Requests go to `POST {embeddingBaseUrl}/embeddings` with `model` and `input`
  (array), and `Authorization: Bearer <key>` when a key is configured. Only
  memory text (title, description, content) and the search query are sent.
  Conversation transcripts, prompts, and the key itself are never sent to this
  endpoint.
- Inputs are batched (16 per request) and truncated to 8000 characters; one
  search embeds at most 256 pending memories.
- Vectors are cached in `index/embeddings.json` keyed by embedding model and
  SHA-256 of the embedded text, so edited or deleted memories are re-embedded
  naturally.
- Ranking blends normalized keyword score (0.55) and cosine similarity (0.45);
  pure semantic hits need cosine ≥ 0.05. Results carry `match` =
  `keyword` / `semantic` / `both` and a `semantic` status object.
- Any configuration gap, network error, timeout, auth failure or malformed
  response degrades to keyword results; the error is reported in
  `semantic.message` instead of failing the search.
- The embeddings API key is stored in the DSH profile configuration (sensitive
  field, never echoed back by the settings API) — separate from conversation
  summaries, which still have no key/base-URL/model settings.

## Tools

- `memory_search` — hybrid search when embeddings are configured, otherwise
  local keyword search; searches active and archived memories (optional
  `state` and `type` filters).
- `memory_read` — read one memory by id (active first, then archived).
- `memory_list` — list memories, newest first; `state` = `active` (default) /
  `archived` / `all`.
- `memory_save` — add a memory, or pass an existing id to replace it (an
  archived id is restored to active). Supports `pinned`. Capacity rules apply.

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
model through DSH. Search, reading, listing, and manual saving never call a
chat model; semantic search calls only the configured embeddings endpoint.
Same-workspace summary jobs are queued; a summary that exceeds capacity may
archive the oldest unpinned memories, which the UI reports when actions are
initiated from the page.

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
export/import; these are covered by 29 automated tests in
`test/memory.test.js` and `test/features.test.js`.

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
