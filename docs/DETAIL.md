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
  network except when automatic summaries call the current session's model.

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
page). The page has one setting: whether to **automatically summarize new
conversation** after a turn ends. It is on by default.

Automatic summaries use the current session's model. The plugin takes the
session's current provider and model selection (`agent.model.current()`) and
calls DSH's own `ctx.llm` service. DSH owns the provider credentials; this
plugin never reads or stores them. There is no API-key, base-URL, or model-name
setting in this version.

Automatic summarization sends only the new, unsummarized part of an eligible
session (direct human messages and assistant text) to the current session's
model through DSH. Search, reading, listing, and manual saving never call a
model and work offline.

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

Validated against DSH Desktop `0.3.0-rc.5` on 2026-12-26: installation through
the plugin manager, the settings page, a new session receiving the memory
context and successfully calling `memory_save`/`memory_list`, and an
install-before session being refused by `memory_list`. Automatic summarization
is covered with a fake `ctx.llm` in the unit tests. After removing the
API-key option, a live session-model summary was also verified: a new session's
normal user turn caused DSH's `ctx.llm` to produce and save a memory file,
with the session cursor advancing only after the write.
