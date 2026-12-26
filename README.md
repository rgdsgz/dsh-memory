# DSH Memory

DSH Desktop 专用的本地工作区记忆插件：同一个 DSH 工作区里的会话可以共享一份持久记忆。

- **只属于 DSH**：不使用 Claude Code、Codex 或任何其他 agent 的记忆文件。
- **工作区级**：记忆按 DSH `workspaceRegistry` 的 workspace id 保存；同一工作区的会话共享，不同工作区隔离。
- **只服务安装后的会话**：首次加载时记录安装边界，安装前创建的会话不会被注入、调用工具或自动总结；重启 DSH 不会改变这个边界。
- **本地优先**：记忆保存在 `$DSH_HOME/storages/dsh-memory/`（默认 `~/.dsh/storages/dsh-memory/`）。检索和手动记忆不需要联网。

## 功能

- 四个工具：`memory_search`、`memory_read`、`memory_list`、`memory_save`。
- 把工作区的 `MEMORY.md` 索引作为动态系统提示上下文注入可用会话；全文记忆按需读取。
- 在设置页配置记忆模型的 API 地址、模型名、自动摘要开关和 API key。
- 每轮对话结束后，用你自己的 API key 调用 OpenAI 兼容的 `chat/completions` 接口，把新对话提炼成工作区记忆。
- 参考 Claude Code 的记忆文件思路：一个 `MEMORY.md` 索引加若干带 frontmatter 的主题 Markdown 文件；但路径、归属和安装边界完全按 DSH 重做。

## 安装

本仓库本身就是一个 DSH bundle（入口在 `package.json` 的 `dsh` 字段和
`cordis.patch.yml`）。在 DSH Desktop 的插件管理 / 本地插件安装中选择本目录，
或在已安装 `dsh` CLI 的环境中运行：

```sh
dsh plugin --profile desktop add <本仓库的绝对路径>
```

当前 DSH Desktop 使用的 profile 是 `desktop`。安装或修改后按插件管理提示重启 /
刷新 DSH。

## 设置

打开 **设置 → 记忆**：

1. 可选：修改 API 地址和模型名（默认 `https://api.deepseek.com` / `deepseek-chat`）。
2. 粘贴 API key 并点「保存 Key」。它保存在 DSH Credentials 的
   `DSH_MEMORY_API_KEY` 引用下，不会出现在普通配置或日志里。
3. 保持或关闭「自动总结新对话」。
4. 点「保存设置」。

不配置 API key 时，`memory_search`、`memory_read`、`memory_list` 和
`memory_save` 仍可正常使用；只是不会自动总结对话。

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
- 摘要游标只保存在本地 `state.json`，每轮到 `agent/turn-stopping` 后防抖触发，成功保存后才前进；同一工作区的异步摘要会排队串行执行。没有 key 时不发起网络请求。
- 除了调用你配置的记忆模型接口外，插件不向任何地方发送数据。

## 已验证

2026-12-26 在本机 DSH Desktop `0.3.0-rc.5` 的 `desktop` profile 中实测：

- 通过插件管理从本目录安装成功，出现在「已安装插件」中，Host 端工具与客户端设置页均已加载。
- **设置 → 记忆** 页面正常渲染；保存设置、保存临时 API key（显示掩码）以及移除 key 均成功，测试后 key 已移除。
- 新建一个安装后的会话：上下文出现 `Persistent workspace memory for: dsh-memory`；模型成功调用 `memory_save` 保存测试记忆，并成功调用 `memory_list` 取回它的 id。
- 安装前创建的当前这个旧会话调用 `memory_list` 被拒绝，提示为 `inactive for sessions created before the plugin was installed`。
- `npm test`：18 项全部通过。

自动摘要的请求/解析/写回路径由测试中的假 `fetch` 覆盖，没有用真实计费 API key 发起网络请求。首版只做本地关键词检索，没有 embedding 检索或删除记忆的工具。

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
- `lib/summarizer.js`：调用记忆模型并写回记忆。
- `client.js`：设置页 UI。

## License

Apache-2.0
