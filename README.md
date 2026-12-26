# DSH Memory

DSH Desktop 专用的本地工作区记忆插件：同一个 DSH 工作区里的会话共享一份持久记忆，新会话可以直接续上之前的事实、决定和约定。

仓库：<https://github.com/rgdsgz/dsh-memory> · npm：`@rgdsgz/dsh-memory` · License：Apache-2.0

> 当前版本 `0.1.4`。本机实测环境：DSH Desktop `0.3.0-rc.5`（`desktop` profile）。

## 目录

- [它是什么](#它是什么)
- [工作原理](#工作原理)
- [安装与升级](#安装与升级)
- [使用方式](#使用方式)
- [内置工具](#内置工具)
- [设置与自动摘要](#设置与自动摘要)
- [数据布局](#数据布局)
- [与 `~/.dsh/sessions` 的区别](#与-dshsessions-的区别)
- [隐私与安全](#隐私与安全)
- [常见问题](#常见问题)
- [已知限制](#已知限制)
- [开发与测试](#开发与测试)

## 它是什么

DSH Memory 是一个 DSH Desktop 的 bundle 插件。安装后，它给工作区中的 Agent 提供四类能力：

1. **记忆注入**：把工作区的 `MEMORY.md` 索引作为动态系统提示上下文，注入首次安装之后创建的可用会话。
2. **记忆工具**：`memory_search`、`memory_read`、`memory_list`、`memory_save`，让 Agent 在需要时查找、读取、列出或保存完整记忆。
3. **自动摘要**：每轮对话结束后，用**该会话当前选择的模型**从新对话中提炼工作区记忆，不需要用户配置 API Key。
4. **设置页面**：在 **设置 → 记忆** 中开关自动摘要（默认开启）。

它**不是** Claude Code / Codex 记忆插件的移植，也不读取这些 agent 的数据：

- 不使用 `~/.claude`、`~/.claude-mem`、`~/.codex` 或任何其他 agent 的记忆文件。
- 不需要另起 worker、MCP server，也没有构建步骤。
- 记忆不跨工作区共享，也不自动跨机器同步；所有数据都留在本机 DSH 数据目录。

核心特性：

| 特性 | 行为 |
| --- | --- |
| 工作区级 | 按 `ctx.workspaceRegistry` 的 workspace id 归属，同一工作区的会话共享，不同工作区隔离 |
| 安装边界 | 首次加载记录 `installedAt`；更早创建的会话不注入、不允许调工具、不自动摘要 |
| 文本优先 | 一个 `MEMORY.md` 索引 + 每条记忆一个带 YAML frontmatter 的 Markdown 文件 |
| 只写 DSH 自己的目录 | 数据位于 `$DSH_HOME/storages/dsh-memory/` |
| 模型零配置 | 自动摘要走 `ctx.llm` 与当前会话模型，插件不保存 provider 密钥 |
| 离线可用工具 | 搜索、读取、列表、手动保存不调用模型、不访问网络 |

## 工作原理

```text
DSH 会话（安装后创建、属于某个 workspace）
        │
        ├─ 系统提示上下文：MEMORY.md 索引（最多约 6000 字符）
        ├─ Agent 按需调用 memory_search / memory_read / memory_list / memory_save
        │                         │
        │                         ▼
        │            ~/.dsh/storages/dsh-memory/workspaces/<workspaceId>/
        │                memory/MEMORY.md + memory/<id>.md + index/entries.json
        │
        └─ 一轮结束（agent/turn-stopping）
                 └─ 1.2 秒防抖 → 读取上次游标之后的新事件
                      → 当前会话模型（ctx.llm）→ 解析 JSON → 写记忆 → 推进游标
```

### 安装边界

第一次加载插件时，会在 `$DSH_HOME/storages/dsh-memory/state.json` 写入 `installedAt`（毫秒时间戳）。只有 `session.header.createdAt >= installedAt` 的会话才可用：

- 不会给安装前创建的会话注入记忆上下文；
- 工具调用会被拒绝，提示类似 `dsh-memory is inactive for sessions created before the plugin was installed`；
- 不会把这些会话交给自动摘要。

重启 DSH 不会重置边界。若 `state.json` 损坏，采取**失败关闭**策略：把坏文件改名备份，并建立一个新的、更晚的边界，而不是猜测旧值。恢复很久以前的旧会话也不会让它可以访问记忆。

### 工作区归属

归属只看 `ctx.workspaceRegistry.sessionIds` 的会话成员关系，**不用 cwd 猜测**。未挂到工作区的会话不会获得工作区记忆。工作区的 `workspace.json` 只保存 path/title 快照供展示，不是归属依据。

### 上下文注入

对满足条件的会话，插件通过 `ctx.systemPrompt.context` 注入：

- 固定的说明头（如何用工具、不要存密钥、用户明确要求记住时立即 `memory_save` 等）；
- 当前工作区 `MEMORY.md` 索引的压缩文本。

整段上下文约 6000 字符封顶；索引太长时会截断并提示改用 `memory_search` / `memory_list`。**完整记忆文件不会一次性注入**，需要时由工具按 id 读取。

### 工具与自动摘要

- 四个工具通过 `ctx.tools.register` 注册；每次调用都会重新检查工作区归属和安装边界。
- 自动摘要在 `agent/turn-stopping` 之后排队（1200ms 防抖）。它读取该会话游标之后的新事件，只提取**直接用户消息**和**助手文本**，发给 `ctx.llm` 使用的当前会话模型。
- 模型返回的 JSON 由插件校验后写回：创建新记忆或按 id 更新已有记忆；成功后重建 `MEMORY.md` 与 `index/entries.json`，最后才推进该会话游标。
- 同一 workspace 的摘要按队列串行执行，避免两个会话同时改索引时互相覆盖。
- 失败（超时、解析失败、写回失败）不会推进游标；之后有新消息时会从旧游标重试。

## 安装与升级

要求：**DSH Desktop**，`desktop` profile；已在 `0.3.0-rc.5` 上验证，包声明兼容 `>=0.3.0-rc.5 <0.4.0`。本插件是纯 ESM JavaScript，**没有构建步骤**。

### 先让 `dsh` 命令可用

如果终端里还没有 `dsh` 命令，打开 DSH Desktop 顶部菜单：

**应用 → 管理 dsh 命令… → 安装**

Windows 上只需做一次。之后新开终端即可使用 `dsh`。

### 命令行安装

从 npm 安装最新版：

```sh
dsh plugin --profile desktop add @rgdsgz/dsh-memory
```

也可以直接从公开 GitHub 仓库安装：

```sh
dsh plugin --profile desktop add github:rgdsgz/dsh-memory
```

本地开发时直接挂本仓库目录：

```sh
dsh plugin --profile desktop add <本仓库的绝对路径>
```

安装或升级后，按 DSH 插件管理界面的提示刷新 / 重启，或重新加载插件。

### 界面安装

也可以在侧边栏 **插件 → 添加插件 → 安装第三方插件** 中安装，输入框只填包名：

```text
@rgdsgz/dsh-memory
```

不要往这个输入框粘贴整条 `dsh plugin ...` 命令。安装源建议使用 npm 官方源，以免镜像尚未同步到最新版本。

### 升级与验证

1. 升级：在插件页点更新，或指定版本运行
   `dsh plugin --profile desktop add @rgdsgz/dsh-memory@0.1.4`。
2. 确认 **设置 → 记忆** 能打开，并且有「自动总结新对话」开关。
3. 新建一个会话，发一句 `请记住：本仓库提交前必须运行 npm test。`
4. 本轮结束后，`$DSH_HOME/storages/dsh-memory/workspaces/<workspaceId>/memory/` 下应出现对应 `.md` 文件，`MEMORY.md` 里出现该条索引。

> 升级版本会保留已有记忆和安装边界；不要手工修改 `state.json`。

### 卸载

在插件页卸载 DSH Memory。插件本身没有删除记忆数据的钩子，`$DSH_HOME/storages/dsh-memory/` 会保留；如果确认不再需要，可以自行备份后删除该目录。

## 使用方式

安装后不用记命令，直接用自然语言即可。例如在新会话里说：

- `请记住：本仓库提交前必须运行 npm test。` —— 明确要求记住；即使这条消息很短也会触发摘要，系统提示也会要求模型当轮调用 `memory_save`。
- `之前我们决定用什么数据库？` —— 模型用 `memory_search` 找相关记忆，再用 `memory_read` 读全文。
- `把这个决定记下来：……` —— 模型保存为一条 `project` / `feedback` 记忆。
- `看看这个工作区已经有哪些记忆。` —— 模型调用 `memory_list`。

自动摘要默认开启：**不用每次显式要求“记住”，普通对话在每轮结束后也会被提炼成可复用的事实**。只有低于 120 字符且没有明确“记住”请求的对话才会先累积到下一轮。

## 内置工具

| 工具 | 用途 | 主要参数 |
| --- | --- | --- |
| `memory_search` | 在当前工作区记忆里做本地关键词检索，返回 id、摘要与分数 | `query`（必填）、`limit`（1–25，默认 8）、`type`（可选筛选） |
| `memory_read` | 按 id 读取一条完整记忆 | `id`（必填） |
| `memory_list` | 列出记忆标题，最新优先 | `limit`（1–50，默认 20）、`type`（可选筛选） |
| `memory_save` | 新建记忆；传 `id` 时整条替换已有记忆 | `title`、`content`（必填）；`id`、`description`、`type`、`tags`（可选） |

说明：

- 记忆类型：`project`（项目事实 / 决定）、`reference`（链接 / 资料）、`feedback`（偏好 / 规则）。省略 `type` 时默认为 `project`。
- `description` 省略时会从正文生成；`tags` 是短关键词列表。
- 同一工作区里标题会被做不区分大小写的重复检查；要更新已有记忆请传它的 `id`。
- `memory_search` 是**本地字面关键词检索**：中文按双字切分，英文按词；没有 embedding / 向量检索。
- 手动 `memory_save` 以及搜索、读取、列表都不依赖模型和网络。

## 设置与自动摘要

入口：**设置 → 记忆**（插件详情页里的设置区域也指向同一页面）。本版只有一个设置项：

| 设置 | 默认 | 行为 |
| --- | --- | --- |
| 自动总结新对话 | 开启 | 每轮结束后用**该会话当前选择的模型**总结新对话；修改在下一轮生效 |

- 自动摘要通过 DSH 的 `ctx.llm` 服务和当前会话的 provider/model 调用；DSH 负责 provider 凭据，插件不读取、不保存。
- 本版**没有** API Key、API 地址或模型名配置。
- 如果该会话没有模型选择，跳过摘要，游标不动。
- 摘要只发送：上次游标之后的新事件里的**直接用户文本**和**助手文本**；工具调用/结果、系统注入上下文不会发给摘要模型。
- 单次最多从一段对话提出 8 条记忆变更；transcript 超过 24000 字符会截取头尾，已有记忆提供给模型时也有总长/单条上限。
- 120 字符的短对话阈值：普通短对话先累积到下一轮；但出现 `请记住 / 记下 / remember / don't forget` 等**直接用户请求**时会跳过阈值立即摘要。
- 即使明确说“记住”，自动摘要在极少数情况下仍可能不写记忆（例如摘要模型返回空数组或失败）。需要确定性时，直接让 Agent 调用 `memory_save`；系统提示会要求它在当轮这样做，但这仍是模型行为，不能百分百保证。

## 数据布局

默认在 `~/.dsh/storages/dsh-memory/`（受 `$DSH_HOME` 影响）：

```text
storages/dsh-memory/
  state.json                         schemaVersion / installedAt / 每会话摘要游标
  workspaces/<workspaceId>/
    workspace.json                   workspace id、path、title 快照
    memory/
      MEMORY.md                      自动生成的索引，会注入系统提示
      <id>.md                        每条记忆一个文件（frontmatter + Markdown 正文）
    index/
      entries.json                   自动生成的元数据索引（不含正文）
```

### `state.json`

- `installedAt`：首次加载插件的毫秒时间戳（安装边界）。
- `sessions.<sessionId>.cursor`：该会话已经成功摘要到的下一个事件位置。
- `sessions.<sessionId>.updatedAt`：最后一次成功推进的时间。

**不要手工修改这个文件。** 游标只在摘要成功写回后前进；失败会保留旧值，等后续消息重试。

### 记忆文件格式

每条记忆是一个带 YAML frontmatter 的 Markdown 文档，例如：

```markdown
---
name: "提交前先跑测试"
description: "记录本仓库提交前必须运行 npm test 的约定。"
type: "feedback"
tags: ["convention", "testing"]
createdAt: "2026-12-26T09:53:09.167Z"
updatedAt: "2026-12-26T09:53:09.167Z"
originSessionId: "session-..."
---

本仓库的所有提交前必须先运行 `npm test`。
```

- `memory/*.md` 是**唯一真相**。`MEMORY.md` 和 `index/entries.json` 是派生索引，每次成功写入后从 Markdown 文件重建。
- 写入使用同目录临时文件 + 原子替换（rename），写路径会拒绝路径穿越和不安全 id。
- 删除或修改数据前请先备份整个 `storages/dsh-memory/` 目录。
- 备份 / 迁移到另一台机器：复制这个目录即可（工作区 id 要能对应上）。

## 与 `~/.dsh/sessions` 的区别

| 路径 | 内容 | 谁写 |
| --- | --- | --- |
| `~/.dsh/sessions/` | DSH 自己的原始会话事件日志（按 cwd 编码，`session-<uuid>/session.v4.jsonl.zstd`） | DSH 会话系统 |
| `~/.dsh/storages/dsh-memory/` | 本插件的长期记忆（Markdown + 索引 + `state.json`） | DSH Memory |

dsh-memory **不直接读写** `~/.dsh/sessions` 下的文件；自动摘要通过 DSH 的会话 API 读取 `session.readEvents()` 的事件。删除 `~/.dsh/sessions` 里的文件会破坏 DSH 的会话历史，而不是只删记忆。要删除测试会话，请用 DSH 界面的「删除会话」。

## 隐私与安全

- 插件只在 `$DSH_HOME/storages/dsh-memory/` 下写文件；不读 `~/.claude`、`~/.claude-mem`、`~/.codex` 或其他 agent 的文件。
- 搜索、读取、列表、手动保存：**不联网、不调用模型**。
- 只有开启自动摘要、并且该会话有模型选择时，才会通过 DSH 的 `ctx.llm` 把新对话文本（仅用户/助手文本）发给当前会话的模型。
- 没有 API Key 设置；不会把 provider 密钥写进配置、Markdown、state 或日志。
- 系统提示会提醒模型**不要保存密码、API Key、access token 等秘密**；但记忆是模型生成的文本，使用前仍需自行复核敏感内容。
- 记忆是本地明文 Markdown，访问这台机器的本机用户和 DSH 进程可读；不要把它当成机密保险箱。

## 常见问题

**Q：旧会话为什么调用 `memory_list` 会报 `inactive for sessions created before the plugin was installed`？**
A：这是设计中的安装边界。该会话在首次加载插件之前创建，按规则被忽略；新建一个会话即可。

**Q：为什么我的普通短消息没有生成记忆？**
A：自动摘要要求 transcript ≥ 120 字符，否则先累积到下一轮；若确实要立刻记住，直接说“请记住…”（会绕过阈值），或者让 Agent 调用 `memory_save`。另外还要检查：自动摘要开关是否开启、会话是否有模型选择、会话是否已挂到工作区。

**Q：需要自己填 API Key 吗？**
A：不需要。自动摘要用 DSH 自己的 `ctx.llm` 和当前会话模型；本版没有 API Key / base URL / 模型名设置。

**Q：我换了会话模型，会怎样？**
A：自动摘要使用当前会话 `agent.model.current()` 的 provider/model，不固定模型。

**Q：两个会话同时写同一工作区的记忆会冲突吗？**
A：同一 workspace 的摘要工作排队串行执行；写入用临时文件 + rename。

**Q：为什么我要求“记住”但模型没有调用 `memory_save`？**
A：系统提示要求它当轮调用，但模型行为不是强制的。只要检测到明确请求，短对话仍会触发自动摘要并写入；不需要一定靠工具调用。若需要确定性，直接在界面对 Agent 说“调用 memory_save 保存……”即可。

**Q：怎么删除一条记忆？**
A：当前版本没有 `memory_delete` 工具或设置项。可先备份 `storages/dsh-memory/`，手动删除对应的 `memory/<id>.md`，再触发一次记忆写入（例如 `memory_save`）让索引重建；普通使用请优先更新旧记忆而不是销毁它。

## 已知限制

- 检索是本地关键词匹配，没有 embedding / 向量 / 语义搜索。
- 没有记忆删除工具、没有跨设备同步、没有 Web 管理界面。
- 自动摘要是「best effort」：模型失败或返回格式不合要求时不会推进游标，但本轮的纯文本不会立即变成记忆。
- `MEMORY.md` 注入上限约 6000 字符；索引过长会提示用 `memory_search` / `memory_list`。
- 只在 DSH Desktop `0.3.x`（验证于 `0.3.0-rc.5`）上测试；用的是 `desktop` profile。
- 插件只给**安装后**的会话使用；安装前创建的会话会被一直忽略，这是有意的边界。

## 开发与测试

```sh
npm install       # 仅需 devDependency @deepseek-ai/schemastery
npm test          # 20 项全部通过
node --check index.js
```

测试覆盖：存储 / frontmatter、搜索、安装边界与工作区归属、提示上下文、工具行为、对话提取、模型响应解析、摘要持久化，以及“明确要求记住”绕过 120 字符阈值的路径。

主要文件：

- `index.js`：插件入口、配置 schema、动态上下文、自动摘要调度、按 workspace 串行队列。
- `lib/store.js`：文件存储、记忆 CRUD、索引与本地搜索。
- `lib/context.js`：工作区归属与安装边界判定。
- `lib/prompt.js`：系统提示中的记忆索引（6000 字符上限）。
- `lib/transcript.js`：只提取直接用户文本与助手文本；明确“记住”请求检测。
- `lib/summarizer.js`：通过 `ctx.llm` 调用当前会话模型并写回记忆。
- `lib/tools.js`：四个记忆工具的定义。
- `client.js`：设置页 UI。
- [docs/DETAIL.md](docs/DETAIL.md)：英文简要设计说明。

验证记录（2026-12-26，DSH Desktop `0.3.0-rc.5`）：

- 通过插件管理安装并加载 Host 工具与客户端设置页；设置页渲染并保存成功。
- 安装后的新会话能看到 `Persistent workspace memory for: dsh-memory` 并成功调用 `memory_save` / `memory_list`。
- 安装前旧会话被工作区/边界门禁拒绝。
- 自动摘要使用当前会话模型；短消息明确说“请记住”会绕过 120 字符阈值并生成记忆。
- npm 与 GitHub 两种命令行安装均已在干净 profile 中实测通过。

## License

Apache-2.0。它在 MIT 的基础上增加了明确的专利许可和声明义务；完整条款见 [LICENSE](LICENSE)，版权与声明见 [NOTICE](NOTICE)。
