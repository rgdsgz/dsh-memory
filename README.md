# DSH Memory

DSH Desktop 专用的本地工作区记忆插件：同一个 DSH 工作区里的会话可以共享一份持久记忆。

仓库：<https://github.com/rgdsgz/dsh-memory> · npm：`@rgdsgz/dsh-memory`

- **只属于 DSH**：不使用 Claude Code、Codex 或任何其他 agent 的记忆文件。
- **工作区级**：记忆按 DSH `workspaceRegistry` 的 workspace id 保存；同一工作区的会话共享，不同工作区隔离。
- **只服务安装后的会话**：首次加载时记录安装边界，安装前创建的会话不会被注入、调用工具或自动总结；重启 DSH 不会改变这个边界。
- **本地优先**：记忆保存在 `$DSH_HOME/storages/dsh-memory/`（默认 `~/.dsh/storages/dsh-memory/`）。检索和手动记忆不需要联网。

## 功能

- 四个工具：`memory_search`、`memory_read`、`memory_list`、`memory_save`。
- 把工作区的 `MEMORY.md` 索引作为动态系统提示上下文注入可用会话；全文记忆按需读取。
- 自动摘要使用**当前会话的模型与 DSH 凭据**（通过 DSH 自己的 `ctx.llm` 服务调用），不需要用户填写 API Key；本版不提供 API Key、API 地址或模型名的配置。
- 每轮对话结束后，把新对话提炼成工作区记忆；不足 120 字符的短对话会和下一轮合并。用户明确说“记住 / 不要忘记”等请求时，会跳过这个阈值立即摘要，系统提示还会要求模型当轮调用 `memory_save`。
- 参考 Claude Code 的记忆文件思路：一个 `MEMORY.md` 索引加若干带 frontmatter 的主题 Markdown 文件；但路径、归属和安装边界完全按 DSH 重做。

## 安装

要求 DSH Desktop `0.3.0-rc.5`（`desktop` profile）。如果终端里还没有 `dsh`
命令，先在 DSH Desktop 顶部菜单打开 **应用 → 管理 dsh 命令… → 安装**
（Windows 上只需做一次）。

从 npm 安装：

```sh
dsh plugin --profile desktop add @rgdsgz/dsh-memory
```

也可以直接从公开的 GitHub 仓库安装（本插件是纯 ESM，没有构建步骤）：

```sh
dsh plugin --profile desktop add github:rgdsgz/dsh-memory
```

本地开发时也可以安装本仓库目录本身：

```sh
dsh plugin --profile desktop add <本仓库的绝对路径>
```

安装或修改后按插件管理提示重启 / 刷新 DSH。

## 设置

打开 **设置 → 记忆**，只有「自动总结新对话」开关和「保存设置」按钮：

- 默认开启。每轮对话结束后，用**该会话当前选择的模型**自动总结新对话；修改在下一轮生效。
- 自动摘要由 DSH 的 LLM 服务鉴权与调用，插件不读取、不保存 provider 的密钥。
- 如果该会话没有模型选择，跳过自动摘要，游标保持不动。
- 对话不足 120 字符时先累积到下一轮；但用户明确要求记住时（如“请记住”“不要忘记”）不受此限制，系统提示也会要求模型立即调用 `memory_save`。

`memory_search`、`memory_read`、`memory_list` 和 `memory_save` 始终可用，且不调用模型或网络。

## 数据位置与边界

```
~/.dsh/storages/dsh-memory/
  state.json                       安装边界 installedAt 与每个会话的摘要游标
  workspaces/<workspaceId>/
    workspace.json                 工作区 id / path / title
    memory/
      MEMORY.md                    自动生成的索引（注入系统提示）
      <id>.md                      单个记忆（frontmatter + Markdown）
    index/
      entries.json                 自动生成的元数据索引
```

- 安装边界在每次启动时保持不变，损坏时采取“失败关闭”策略（重新建立一个更晚的边界，不会猜测旧边界）。
- 会话归属只通过 `ctx.workspaceRegistry` 的 `sessionIds` 判断，不用 cwd 猜测。
- 摘要游标只保存在本地 `state.json`，每轮到 `agent/turn-stopping` 后防抖触发，成功保存后才前进；同一工作区的异步摘要会排队串行执行。
- 摘要只通过 DSH 的 `ctx.llm` 服务发给当前会话的模型；插件不保存会话密钥，也不把数据发到其他地址。
- 只有新产生的、仍未摘要的用户/助手文本会发送给摘要模型；工具输出和系统注入的上下文不会发送。

## 已验证

2026-12-26 在本机 DSH Desktop `0.3.0-rc.5` 的 `desktop` profile 中实测：

- 通过插件管理从本目录安装成功，出现在「已安装插件」中，Host 端工具与客户端设置页均已加载。
- **设置 → 记忆** 页面正常渲染；「自动总结新对话」可以保存。
- 新建一个安装后的会话：上下文出现 `Persistent workspace memory for: dsh-memory`；模型成功调用 `memory_save` 保存测试记忆，并成功调用 `memory_list` 取回它的 id。
- 安装前创建的旧会话调用 `memory_list` 被拒绝，提示为 `inactive for sessions created before the plugin was installed`。
- 默认的会话模型摘要路径：新建会话发送一条普通消息，DSH 通过 `ctx.llm` 使用该会话的模型生成摘要并写入工作区记忆，游标前进。
- 命令行安装：`dsh plugin --profile dsh-memory-cli-test add @rgdsgz/dsh-memory`
  已在全新 profile 中成功安装，`dsh --profile dsh-memory-cli-test --dump-config`
  能组合出 `id: dsh-memory` 的 bundle 条目，退出码 0。
- 服务器公开后，`dsh plugin --profile dsh-memory-gh-test add github:rgdsgz/dsh-memory`
  在另一个全新 profile 中也成功安装，并能通过 `--dump-config` 看到同一个 bundle 条目。
- `npm test`：20 项全部通过。

自动摘要的请求/解析/写回路径由测试中的假 `ctx.llm` 覆盖。首版只做本地关键词检索，没有 embedding 检索或删除记忆的工具。短对话的 120 字符阈值有单元测试覆盖，用户明确要求记住时绕过阈值的路径也有测试覆盖。

## 开发

无构建步骤，直接是 ESM JavaScript：

```sh
npm test
```

测试覆盖存储、frontmatter、搜索、安装边界与工作区归属、提示上下文、工具行为、
对话提取、模型响应解析和摘要持久化。

主要文件：

- `index.js`：插件入口、配置 schema、动态上下文、自动摘要调度。
- `lib/store.js`：文件存储、记忆 CRUD、索引与本地搜索。
- `lib/context.js`：工作区归属与安装边界判定。
- `lib/prompt.js`：系统提示中的记忆索引。
- `lib/transcript.js`：仅提取人类用户与助手文本。
- `lib/summarizer.js`：通过 `ctx.llm` 调用当前会话模型并写回记忆。
- `client.js`：设置页 UI。

## License

Apache-2.0。它在 MIT 的基础上增加了明确的专利许可和声明义务；完整条款见
`LICENSE`，版权与声明见 `NOTICE`。
