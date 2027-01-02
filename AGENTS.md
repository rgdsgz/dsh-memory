# DSH Memory repository rules

This repository is the **DSH Desktop-only** workspace memory plugin. It is a
standalone DSH bundle; do not add Claude Code, Codex, Cursor, claude-mem worker,
MCP or other agent integrations, importers, or compatibility layers.

## Contract

- Memory belongs to a DSH workspace id from `ctx.workspaceRegistry`. Use the
  registry's `sessionIds` membership, never a cwd heuristic. An unattached
  session gets no workspace memory.
- The first plugin load writes `installedAt` in
  `$DSH_HOME/storages/dsh-memory/state.json`. A session with
  `header.createdAt < installedAt` must be ignored by prompt context, tools, and
  automatic summaries. Never rewrite the boundary on a normal restart. A
  damaged state must fail closed (move it aside and start a later boundary).
- Data lives only under `$DSH_HOME/storages/dsh-memory/`. Never read
  `~/.claude`, `~/.claude-mem`, `~/.codex` or another agent's memory files.
  `memory/*.md` is the source of truth; `MEMORY.md` and `index/entries.json` are
  derived and rebuilt after every write.
- Automatic summaries use the current session's DSH model:
  `agent.model.current()` supplies the provider/model and `ctx.llm.prepareCall`
  + `prepared.stream` make the call through DSH. There is no API-key or
  custom-endpoint configuration option for summaries. If the session has no
  model selection, skip the summary.
- Semantic search is disabled by default. When explicitly enabled in
  `session-model` mode, `memory_search` reads the live model selection on
  every call through `agent.model.current()` and asks that model through
  `ctx.llm` to rank a bounded candidate set; missing model or request failures
  fall back to keyword results. In `custom-api` mode, only the configured
  OpenAI-compatible embeddings endpoint is called. Search/read/list/manual save
  never call a model while semantic search is off.
- Archived and deleted memories are user-managed only. Assistant tools
  (`memory_search`, `memory_read`, `memory_list`, `memory_save`), prompt
  injection, semantic candidates, and automatic summaries may only see active
  memories. An archived id cannot be read, updated, or restored by an assistant
  tool; a title held by an archived memory cannot be recreated by an assistant
  tool. Only the settings page may restore archived memories.
- Automatic summaries must not feed recalled or archived facts back into memory:
  skip turns that called `memory_save`, turns whose tools are exclusively
  `memory_*` lookups, and turns whose direct user messages are recall questions.
  Mixed work turns still summarize, but the summary prompt forbids copying the
  assistant's recitation and unknown/archived ids are rejected; an archived
  title is not revived by a duplicate-title merge.
- Summaries only send new eligible session text (direct user messages and
  assistant text) to the session model through DSH. The cursor advances only
  after every memory write succeeds. Failed runs leave it unchanged.
  Per-workspace async summary work is queued.
- A direct user request to remember a fact (for example “请记住” or “remember
  this”) bypasses the 120-character short-transcript threshold. The prompt
  context also tells the model to call `memory_save` immediately in that turn,
  even for a short message. This detection is a best-effort phrase match over
  direct user messages only.
- All file writes are temporary-file + rename. Write paths must reject
  traversal and unsafe ids.

## Development

- Runtime: DSH Desktop `0.4.0-rc.2` (`desktop` profile). DSH docs are at
  `F:\\DSH\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh\\docs\\`
  (readable with the `read` tool even though PowerShell cannot enter an asar).
- No build step: ESM JavaScript. Run `npm test` (107 tests at v0.7.4) and
  `node --check` for sync. Avoid new runtime dependencies; only
  `@deepseek-ai/schemastery` is used.
- Source changes are not shipped until the bundle is reloaded in DSH
  (`plugin_manager set_plugin include:dsh-memory enabled:false` then `true`)
  and checked in the real Desktop UI.
- UI text is localized in `locale/en.json`, `locale/zh.json` and the client
  dictionaries. Keep the bilingual settings copy in sync.
