# DSH Memory

DSH Memory gives each DSH Desktop **workspace** a local, durable memory that
its sessions can read and update.

## How it works

- On first load the plugin records an installation boundary in
  `$DSH_HOME/storages/dsh-memory/state.json` (default `~/.dsh`). Sessions whose
  creation time is earlier than that boundary are ignored by prompt
  injection, tools, and automatic summaries. Restarting DSH does not reset the
  boundary.
- Workspace ownership comes from DSH's `workspaceRegistry.sessionIds`, never
  from a working-directory heuristic. A session that is not attached to a
  workspace receives no workspace memory.
- Memory is stored only under `$DSH_HOME/storages/dsh-memory`. It never reads
  `~/.claude`, `~/.codex`, or any other agent's files, and it does not use the
  network except when you configure an API key and enable automatic summaries.

## Storage layout

```
storages/dsh-memory/
  state.json                          installation boundary + per-session cursors
  workspaces/<workspaceId>/
    workspace.json                    DSH workspace id, path, title
    memory/
      MEMORY.md                       generated index injected into the prompt
      <id>.md                         one Markdown memory note per file
    index/
      entries.json                    generated metadata index
```

Each memory file is a small Markdown document with YAML frontmatter
(`name`, `description`, `type`, `tags`, timestamps and origin session). The
files are the source of truth; `MEMORY.md` and `entries.json` are rebuilt from
them after every change. Writes use a temporary file and rename in the same
directory.

## Tools

- `memory_search` — local full-text search over this workspace's memories.
- `memory_read` — read one memory by id.
- `memory_list` — list memories in this workspace.
- `memory_save` — add a memory, or pass an existing id to update it.

The compact `MEMORY.md` index is injected as dynamic system-prompt context
for eligible sessions. Full memory files are read on demand.

## Settings

Open **Settings → Memory** (or the settings section shown on this plugin's
page) to set:

- API base URL (default `https://api.deepseek.com`);
- model name (default `deepseek-chat`);
- whether to automatically summarize new conversation after a turn ends;
- the memory-model API key.

The API key is stored in DSH Credentials under the reference
`DSH_MEMORY_API_KEY`; it is never written into `state.json` or the plugin's
configuration file.

Automatic summarization sends only the new, unsummarized part of an eligible
session (direct human messages and assistant text) to the configured
OpenAI-compatible `/chat/completions` endpoint. Search, reading, listing, and
manual saving work without an API key or network access.

Each session keeps its own event cursor in `state.json`. A cursor only moves
after a successful model response has been parsed and every suggested memory
write has succeeded; a failed or missing-key run leaves it unchanged. Summary
jobs are queued per workspace so concurrent sessions cannot overlap their
read/index/apply cycle. `MEMORY.md` is a bounded, generated index; the full
memory text is never injected into the prompt.

Validated against DSH Desktop `0.3.0-rc.5` on 2026-12-26: installation through
the plugin manager, the settings page (settings save, API key save/remove), a
new session receiving the memory context and successfully calling
`memory_save`/`memory_list`, and an install-before session being refused by
`memory_list`. Automatic summarization is covered with a mock fetch in the
unit tests; no paid model request was made during validation.
