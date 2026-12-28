# 更新日志 / Changelog

本文件记录 `@rgdsgz/dsh-memory` 的用户可见变更。版本号遵循语义化版本。

## 0.5.1 — 2026-12-28

### 修复

- **批量操作只计数并执行适用的记忆**：按钮按所选记忆的当前状态与固定标记分别计数；例如全部为活跃记忆时“恢复所选”显示 0 并禁用，已固定的记忆不计入“固定所选”，未固定的记忆不计入“取消固定所选”。`runBatch` 只向批量接口提交对应动作适用的 id，避免对已归档或已固定记忆重复操作却提示“成功”。
- **批量结果提示移到操作入口下方**：批量成功与失败提示现在显示在批量工具条内、紧邻触发按钮；即使操作后当前列表为空也保留提示，不再因为长列表把结果推到屏幕外。批量失败使用 `role="alert"`，批量工具条带分组语义与可读名称。
- **切换细节**：新详情加载期间弱化上一条详情的选中样式，只高亮目标条目；全选复选框支持半选（indeterminate）状态；英文批量提示改为自然表达。

### 测试

- 自动化测试保持 38 项，新增客户端静态回归断言覆盖按适用动作计数与禁用、提交前过滤、就地批量提示与无障碍角色。已在真实 DSH Desktop 界面复核：3 条记忆中 1 条固定并全选时，归档 3 / 恢复 0（禁用）/ 固定 2 / 取消固定 1 / 保存 3 / 删除 3；归档后恢复 3，最后批量删除并确认列表清空后的提示仍在工具条内。
- README 与 `docs/DETAIL.md` 补充 0.5.1 修复说明。

### English summary (0.5.1)

Follow-up UX fixes for batch actions: each batch button is counted and enabled only for applicable memories (for example, restoring archived-only items or pinning unpinned items), and the client submits only those applicable ids. Batch success and failure messages now render inside the batch toolbar next to the buttons and remain visible when a batch empties the current list; failures use `role="alert"`. Also weakens the previous detail highlight while a new detail loads, adds indeterminate select-all state, and improves English batch copy. Test suite: 38 passing tests plus real Desktop UI verification.

## 0.5.0 — 2026-12-28

### 新增

- **设置页批量操作**：在记忆列表中勾选多条记忆后，可以一次批量**归档、恢复、固定、取消固定、删除**，以及**保存所选到文件**（导出 / 备份，保留完整正文、状态与元数据）。
- **批量接口**：新增 `POST /api/rgdsgz/dsh-memory/memories/batch`（请求体 `{ workspaceId, action, ids }`，`action` 为 `delete` / `archive` / `restore` / `pin` / `unpin`）。
  - 每条记忆独立处理，返回 `succeeded`、`failed`（含逐条错误码与原因）、`updated`（操作后的最终状态）与 `archivedIds`（因容量限制被移入归档区的 id）。
  - 个别 id 缺失或非法不会回滚已成功的条目；重复 id 会被去重。
  - 批量删除需要二次确认；批量恢复仍受活跃容量上限约束（固定记忆不会被自动归档）。
  - 请求始终携带工作区 id，跨工作区访问仍被拒绝；非法 `action` 或 `ids` 会在改动任何记忆前返回 400。

### 修复

- **切换记忆时界面闪烁**：点击列表中的另一条记忆时保留当前列表与详情区，不再先清空为“加载中”或空状态；新详情到达后直接替换。过期详情响应按工作区与请求序号丢弃，快速连续点击时只显示最后一次选择。
- **工作区切换竞态**：快速切换工作区时，旧工作区的列表、详情、批量选择与操作提示不会覆盖新工作区；旧请求的忙碌 / 错误状态只在原工作区清除，已过期的刷新不会把选择切回旧工作区。
- **编辑安全**：详情加载期间禁用编辑表单，避免把上一条记忆的内容误保存到新选中的记忆；切换工作区会重置导入文件与忙碌状态。

### 测试与文档

- 自动化测试增至 38 项：新增批量接口（部分失败、重复 id、容量驱逐、跨工作区隔离、非法请求）以及客户端静态回归断言（批量入口、切换防闪烁、工作区竞态守卫）。
- README 与 `docs/DETAIL.md` 补充 0.5.0 说明。

### English summary (0.5.0)

Batch actions in the settings memory browser (archive, restore, pin, unpin, delete, and save selected to a JSON file) backed by `POST /api/rgdsgz/dsh-memory/memories/batch`, with per-item results, partial failures, capacity-aware restore and workspace isolation. Also fixes UI flicker when switching between memories and stale-response races when switching workspaces. Test suite: 38 passing tests.

## 0.4.0 — 2026-12-27

- 归档 / 删除对助手真正不可见：`memory_search`、`memory_read`、`memory_list` 只处理活跃记忆，`memory_save` 不能用归档 id 或归档标题复活记忆；语义检索与提示注入只使用活跃记忆。设置页仍是唯一恢复入口。
- 自动摘要防回流：跳过调用过 `memory_save` 的回合、纯 `memory_*` 查询回合与纯回忆问句；混合工作回合仍总结，但拒绝未知 / 归档 id 与归档标题。
- 自动化测试增至 35 项。

## 0.3.0 — 2026-12-27

- 语义检索显式开关（默认关闭）：关闭时不调用模型或外部接口，仅本地关键词检索。
- 语义检索来源可选 `session-model`（每次搜索读取当前会话模型，实时跟随模型切换）或 `custom-api`（OpenAI 兼容 Embeddings，配置独立）。
- 失败自动降级为关键词结果并说明原因。

## 0.2.0 — 2026-12-26

- 设置页记忆管理：工作区选择、活跃 / 归档 / 全部视图、搜索与类型过滤、新建 / 编辑 / 删除 / 归档 / 恢复 / 固定。
- 活跃记忆容量与自动归档（`maxActiveMemories`，默认 200，固定记忆不参与自动归档）。
- 可选语义检索（0.3.0 起默认关闭）、导出 / 导入及冲突策略。

## 0.1.x — 2026-12-26

- 首个可用版本：工作区级持久记忆、系统提示索引注入、`memory_search` / `memory_read` / `memory_list` / `memory_save` 工具、使用当前会话模型的自动摘要、安装边界（`installedAt`）与本地 Markdown 存储。
