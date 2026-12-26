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
- The API key lives only in DSH Credentials under `DSH_MEMORY_API_KEY`. Never
  write it to config, Markdown, state files, logs, or test fixtures. Without a
  key, search/read/list/manual save must work offline and automatic
  summarization must make no network request.
- Summaries only send new eligible session text (direct user messages and
  assistant text) to the configured OpenAI-compatible endpoint. The cursor
  advances only after every memory write succeeds. Failed or missing-key runs
  leave it unchanged. Per-workspace async summary work is queued.
- All file writes are temporary-file + rename. Write paths must reject
  traversal and unsafe ids.

## Development

- Runtime: DSH Desktop `0.3.0-rc.5` (`desktop` profile). DSH docs are at
  `F:\\DSH\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh\\docs\\`
  (readable with the `read` tool even though PowerShell cannot enter an asar).
- No build step: ESM JavaScript. Run `npm test` (18 tests at v0.1.0) and
  `node --check` for sync. Avoid new runtime dependencies; only
  `@deepseek-ai/schemastery` is used.
- Source changes are not shipped until the bundle is reloaded in DSH
  (`plugin_manager set_plugin include:dsh-memory enabled:false` then `true`)
  and checked in the real Desktop UI.
- UI text is localized in `locale/en.json`, `locale/zh.json` and the client
  dictionaries. Keep the bilingual settings copy in sync.
