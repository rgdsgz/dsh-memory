# 更新日志 / Changelog

本文件记录 `@rgdsgz/dsh-memory` 的用户可见变更。版本号遵循语义化版本。

## 0.7.5 — 2027-01-02

### 新增与变更

- **权重驱动的类人回忆优先级**：`memory_search` 现在按「归一化相关度 + β × ln(当前记忆权重)」排序（`recallWeighting`，默认 0.25），覆盖关键词、会话模型重排与自定义 API 三条检索路径；结果新增 `relevance`、`weight` 字段，`score` 为最终回忆激活度。权重越高的记忆越容易被排到前面，但明显更强的相关性匹配仍可胜出；权重只代表记忆保留强度，不代表真实性或内容重要性。
- **设置页「回忆权重」**：新增四档选项——关闭（0，恢复纯相关性排序）、弱（0.15）、标准（0.25，默认）、强（0.5）。
- **提示索引与工具权重展示**：系统提示上下文中的活跃索引改为固定记忆优先、其余按当前权重降序（并列按最近更新），每行显示类型、权重百分比与更新日期；`memory_read` 返回并显示权重；`memory_list` 按权重排序并显示权重。设置页里的工作区记忆搜索仍只按相关性。
- **探索保护与复习反馈**：`limit` ≥ 2 时结果始终保留一条纯相关性最高的命中，避免低权重但强匹配的记忆被权重挤出；命中返回仍计为复习并回拨权重。会话模型语义重排的候选补位改为按权重优先（并列按最近更新）。
- **修复**：工作区卡片、仪表盘拓扑中心、归档区、记忆补充与导出使用的本地目录改为从 DSH 默认环境解析真实磁盘路径（`defaultEnvironmentId` → `environments.mainDirectory` / 目录资源；旧 `workspace.path` 仍作兼容回退）；修复仪表盘同时挂载 15 秒固定 interval 与倒计时两个刷新定时器导致每 15 秒重复请求 `/dashboard` 的问题，手动刷新会重置倒计时。
- **文档与市场信息**：README、`docs/DETAIL.md` 同步新行为；新增 `screenshots.json` 列出 4 张预览图供插件市场展示；`package.json` 与中英文 `locale` 简介更新，突出技术特点与记忆规则。
- **测试**：自动化测试 115 项全部通过（新增 `test/recall.test.js`）。

### English summary (0.7.5)

Version 0.7.5 adds weight-driven, human-like recall priority: `memory_search` and all hybrid search paths rank by recall activation `relevance + beta * ln(weight)`, where `beta` is the new "Recall weighting" setting (0 off, 0.15 weak, 0.25 standard default, 0.5 strong). Results include `relevance`, `weight` and a combined `score`; when `limit >= 2` one pure-relevance leader is kept as an exploration slot. The prompt index orders pinned memories first and then by weight descending with weight percentages; `memory_read` displays weight and `memory_list` sorts by it, while the settings-page management search stays relevance-only. Semantics rerank candidates fill by weight. This release also resolves workspace paths from DSH's default environment, removes the duplicate dashboard auto-refresh timer, adds `screenshots.json` for storefront previews, and updates package/locale descriptions. All 115 automated tests pass.

## 0.7.4 — 2027-01-01

- 仅扩展兼容性声明：`engines.dsh` 改为 `>=0.0.0-0 <=0.4.1-alpha.2`，新增兼容 `0.4.1-alpha.1` 与 `0.4.1-alpha.2`；未包含功能变更。

### English summary (0.7.4)

Compatibility-only release: `engines.dsh` now reads `>=0.0.0-0 <=0.4.1-alpha.2`, adding `0.4.1-alpha.1` and `0.4.1-alpha.2` to the supported range. No functional changes.

## 0.7.3 — 2026-12-31

### 新增与变更

- **整区归档与删除工作区**：
  - 在 **设置 → 记忆** 的工作区选择器旁新增「归档工作区」「删除工作区」按钮；DSH 注册表中存在但尚无记忆的空工作区同样可以归档或删除。
  - **归档工作区**（无需确认）：该工作区从工作区选择器与仪表盘中隐藏；系统提示不再注入它的索引，`memory_*` 工具返回工作区已归档（paused … archived）的提示且不读写、不结算、不计复习，自动摘要暂停（包括已排队或正在生成的摘要，不写入任何记忆、不推进会话游标）。数据原样保留在本地，可在「记忆归档区」查看并整区恢复；恢复后，之前被单独归档的记忆保持归档状态。归档工作区中的单条记忆不能单独恢复，但可在归档区单条或批量永久删除（批量删除需确认）。
  - **删除工作区**（需确认，确认框显示工作区名称与将被删除的记忆条数）：永久删除本插件中该工作区的全部记忆数据（活跃记忆、归档记忆、索引、遗忘进度与 `workspace.json`），并在 `state.json` 写入墓碑。**不会**删除或修改 DSH 的工作区、会话历史或任何工作区文件。只要墓碑还在，即使 DSH 注册表仍登记着这个工作区，它也不会出现在设置页、仪表盘或归档区；之后该工作区又写入了新记忆（助手 `memory_save`、设置页新建或导入）时墓碑清除，工作区以这份新记忆重新出现。
  - 归档或删除后，该工作区的记忆对助手完全不可见；已有会话不会收到它的提示上下文，也不能通过工具读写。归档可以随时整区恢复，删除不可撤销（建议先导出备份）。
- **记忆归档区**：设置页右上角在「记忆仪表盘」旁新增「记忆归档区」按钮，点击切换到归档区视图（再点「返回设置」切回）。归档区按工作区列出所有归档内容：
  - 整区归档的工作区显示其全部记忆（活跃 + 归档），提供「恢复工作区」与「永久删除工作区」；其中的单条记忆可逐条或批量永久删除（批量删除带确认），不可单条恢复。没有记忆的整区归档工作区也会列出，以便恢复或删除。
  - 未整区归档、但其中有单独归档记忆的工作区只列出这些归档记忆，可逐条或批量「恢复」或「永久删除」（批量彻底删除带确认）。归档区也会先对未整区归档的工作区做到期结算。
  - 工作区名称按「标题 → 路径 → 未命名工作区」显示，同名或都未命名时自动编号（如 `未命名工作区 #1`、`#2`），确认框与提示里使用同一个编号名称。
- **记忆归档区批量操作**：每个工作区分组的工具条提供「全选本组」「批量恢复（n）」「批量彻底删除（n）」与已选计数；整区归档的工作区只提供批量彻底删除（并提示整区恢复需用「恢复工作区」）。批量恢复仅对未整区归档的工作区可用；批量彻底删除需二次确认，确认框显示工作区名称与选中条数。批量请求仍走 `/memories/batch` 并逐条报告成功 / 失败。
- **浏览工作区记忆的列表窗口**：活跃记忆列表改为固定高度（480px）的内部滚动窗口，会话多、记忆很长时只在窗口内滚动，页面其余部分保持不动。
- **主记忆浏览器只显示活跃记忆**：移除「全部 / 活跃 / 已归档」状态筛选，列表固定只加载活跃记忆；归档记忆统一在「记忆归档区」查看、恢复或删除。批量操作随之不再包含「恢复」。
- **工作区名称不再显示 UUID**：
  - 任何列出工作区的界面都按「标题 → 路径 → 未命名工作区」取名，不再把工作区 id（UUID）当作名称展示；多个同名或未命名的工作区自动追加编号（`#1`、`#2`…），搜索也会匹配编号。
  - 旧版本解析历史会话时留下、仅存在于记忆存储中且**没有标题、没有路径、没有任何记忆**的空壳工作区目录不再出现在工作区列表、仪表盘与归档区中（磁盘文件保持不动）；DSH 注册表中真实存在但尚无记忆的空工作区仍会显示并可以管理。
- **记忆补充**：
  - 设置页右上角新增「记忆补充」视图，用于补回**插件安装（首次加载）之前创建、且工作区没有任何活跃或归档记忆**的旧会话。只列出零记忆且未归档 / 未删除的工作区；可用旧会话为安装边界之前创建的普通会话，跳过已归档会话、子代理 / 侧边会话、补充自身创建的会话以及缺少有效创建时间的会话，至少 1 个可用会话才能开始。
  - 选择 DSH provider / 模型（只保留有文本模型的 provider；无需另填 API Key）与模式：**直接总结旧会话文本（默认）**逐会话读取直接用户消息与助手文本，按约 18000 字符分块调用所选 DSH 模型，沿用自动摘要的校验与写回规则（最多 8 条、标题去重、拒绝归档 / 未知 id），同一批创建或更新的记忆统一锚定到任务开始时间（position 0、权重 1）；**由 agent 进入工作区自行补充**不读取旧会话文本，由 agent 在工作区里检查并调用 `memory_save`，其会话标记为 supplement 会话并跳过自动摘要，新建记忆随后重新锚定到同一时间。
  - 同一工作区同时只允许一个补充任务；页面显示进度、当前会话与错误列表，并在进度条下方提示「正在总结中，速度由工作区体量决定，可以退出此页面，稍后来查看」（任务在后台继续，稍后回到页面可查看结果），支持取消（中止进行中的模型 / agent 调用）。单会话失败不中断其他会话，以 partial 结束；失败会话游标不推进，成功会话写完后推进游标。新增 REST 接口 `GET /supplement/workspaces`、`GET /supplement/models`、`GET /supplement/status`、`POST /supplement/start`、`POST /supplement/cancel`，补充会话在自动摘要中跳过。
- **测试**：自动化测试共 **107 项**全部通过（新增 `test/workspace-lifecycle.test.js` 与 `test/supplement.test.js`，覆盖存储标志与墓碑、助手门控与摘要竞态、归档区批量操作、Web API 与客户端静态断言，以及记忆补充的资格 / 会话过滤 / 分块摘要 / 锚点 / 取消 / agent 模式 / 路由与字典键）。

### English summary (0.7.3)

Version 0.7.3 adds workspace-level archive and permanent delete, a dedicated memory archive area, and fixes workspace names showing raw UUIDs. In Settings → Memory, next to the workspace picker, "Archive workspace" hides the workspace from pickers and the dashboard (it appears in the archive area instead) and silences it for assistants: no prompt injection, all `memory_*` tools refuse with a "workspace archived" message, and automatic summaries pause without writing or advancing cursors; data stays on disk and the whole workspace can be restored from the archive area (individually archived memories stay archived). "Delete workspace" asks for confirmation naming the workspace and memory count, permanently removes only this plugin's data for the workspace (active and archived memories, indexes, forgetting state and `workspace.json`) and leaves a tombstone in `state.json`; DSH workspaces, sessions and files are untouched. A tombstoned workspace stays hidden even if DSH still lists it, until new memory is written to it. The new "Memory archive area" view lists archived content grouped by workspace: whole-archived workspaces show all their memories with "Restore workspace" / "Delete workspace" and per-memory permanent delete (confirmation), while active workspaces show only their individually archived memories with per-memory restore or permanent delete. Each archive group offers a selection toolbar (select all in group, batch restore and batch permanent delete with confirmation; batch restore is only offered for non-whole-archived workspaces). The main memory browser now lists active memories only, drops the state filter, and shows the list inside a fixed-height (480px) scrolling window. Workspace names use title → path → "Unnamed workspace", numbered (`#1`, `#2`…) when duplicated or unnamed; legacy empty shell directories with no name, path or memories are hidden (files kept). Version 0.7.3 also adds "Memory supplement": workspaces with no active or archived memories and at least one usable session created before plugin installation can be supplemented. The default direct mode summarizes the old session text with a chosen DSH model in ~18,000-character chunks and saves memories with one shared anchor (position 0, full weight 1); the optional agent mode lets an agent enter the workspace and call `memory_save` without reading old session transcripts (its session is excluded from automatic summaries). While a supplement job runs, a hint below the progress bar says summarizing may take time depending on workspace size and that you can leave the page and come back later; the job keeps running in the background. All 107 automated tests pass.

## 0.7.2 — 2026-12-31

- 仅放宽兼容性声明：`engines.dsh` 改为 `>=0.0.0-0 <=0.4.0-rc.2`，未包含功能变更（本条目为补记）。

### English summary (0.7.2)

Compatibility-only release: `engines.dsh` was broadened to `>=0.0.0-0 <=0.4.0-rc.2`. No functional changes.

## 0.7.1 — 2026-12-31

### 新增与变更

- **仪表盘工作区搜索**：
  - 选中工作区后，顶部工具栏的「工作区」下拉框改为可搜索组合框（与设置页记忆浏览器使用同一个可搜索选择器）：按工作区名称、路径或 id 过滤（不区分大小写），支持 ↑/↓ 移动、Home/End 跳到首尾、Enter 选择与 Esc 关闭，含 ARIA combobox / listbox 语义。
  - 未选择工作区时，工作区卡片网格上方新增搜索框「按名称或路径搜索工作区…」，同样按名称、路径或 id 过滤卡片；没有匹配时显示「没有匹配的工作区。」空状态。
- **会话拓扑折线化**：
  - 每个会话臂改为一条折线：从工作区核心出发，依次连接该会话的记忆节点（中心 → 最新 → … → 最旧）。同一臂上相邻记忆交替偏置在臂轴两侧（横向偏移 24px），形成锯齿状折线，而不是所有节点都落在一条直线上。
  - 选中记忆时，用该记忆的颜色加粗并发光高亮穿过它的相邻折线段（前后两段）；未选中时每条臂以所属会话的渐变色折线呈现。
  - 单个会话记忆很多时，节点半径按可用间距自动缩小（下限 1.8px，固定记忆仍略大于普通节点）以避免密集重叠；节点的径向距离仍按最近更新时间排名，越新的记忆离中心越近。
- **文档与预览图**：README 的界面预览全部改用虚构的示例工作区「团队日程（示例数据）」与虚构记忆（日程、会议、差旅报销等），在真实 DSH Desktop `0.4.0-rc.2` 中重新截取四张截图，替换了此前包含本机真实记忆数据的旧图，并在预览一节明确标注为虚构示例数据。
- **测试**：自动化测试共 **86 项**全部通过；新增单个会话折线、节点收缩、选中折线高亮以及仪表盘顶部组合框与卡片网格搜索的回归断言。
- **实机验证**：在 DSH Desktop `0.4.0-rc.2`（`desktop` profile，本地 link 加载）复核了工作区卡片搜索、顶部工作区组合框、折线拓扑与选中段高亮、单条遗忘曲线、列表标题搜索 / 筛选 / 排序，以及预览所用的虚构工作区正常渲染。

### English summary (0.7.1)

Version 0.7.1 adds workspace search to the memory dashboard and turns the topology into zigzag polylines. After a workspace is selected, the hero `select` is replaced by the same searchable, keyboard- and ARIA-accessible workspace picker used by the settings browser (filtering by name, path or id). Before a workspace is chosen, a search box above the workspace cards filters them the same way and shows a "No matching workspaces." empty state. Each session arm is drawn as one polyline from the core through its memories; adjacent memories alternate to either side of the arm axis (24px) so the arm zigzags, and the segments through the selected memory are highlighted and glow in its color. Dense arms shrink node radii down to 1.8px so markers do not overlap. The four README preview screenshots were re-captured from the real DSH Desktop UI using an explicitly fictional demo workspace ("团队日程（示例数据）") and fictional schedule, meeting and travel memories, replacing the earlier images that showed real local memories. All 86 automated tests pass.

## 0.7.0 — 2026-12-31

### 新增与变更

- **记忆星图仪表盘**：
  - 仪表盘重做为「星空玻璃」风格：先通过工作区卡片或顶部下拉框选择工作区，再以工作区为中心展示会话拓扑。
  - 每条臂代表一个写作会话（按 `originSessionId` 分组），最多 7 个会话各占一臂，多出的会话合并到灰色的「其他会话」臂；节点离中心的远近按最近更新时间排名，越新的记忆离中心越近。
  - 节点颜色按所属会话区分，固定记忆统一为金色并带外环；悬停节点或列表项弹出摘要提示（标题、摘要、权重、剩余时间、更新时间）。
  - 点击节点或列表项选中记忆后，右侧才渲染**这条记忆自己的遗忘曲线**（横轴为当前生效周期，高亮点标出当前位置与权重，固定记忆为 100% 水平线）；未选中时不画任何曲线。再次点击、点 ×、点击空白处或按 Esc 取消选中。
  - 活跃记忆列表支持标题搜索、类型 / 仅固定筛选、四种排序与筛选计数；手动刷新与 15 秒自动刷新保留选中、搜索、筛选、排序与滚动位置；≤ 900px 时自动上下排列，尊重 `prefers-reduced-motion`。
- **幂律遗忘曲线**：权重公式由指数衰减改为幂律 `w(x) = 1 / (1 + 19x)`（幂指数固定为 1）；写入时 100%，周期结束时保留 5% 残值（0.05），位置到达 1 时仍照常自动归档。复习回拨、固定保护与惰性结算规则不变。界面显示权重时，低于 10% 向下截断保留一位小数（`5.0%` 不会四舍五入成 `10%`），其余四舍五入为整数百分比。`GET /dashboard` 的 `curve` 变为 `{ exponent: 1, steepness: 19, residual: 0.05 }`，每条记忆新增 `originSessionId`。
- **玻璃效果稳定性修复**：移除仪表盘中的 `backdrop-filter` 与大面积动态模糊，改用分层半透明渐变模拟玻璃质感，修复在 DSH Desktop 设置面板中部分卡片变黑、消失以及鼠标移动时界面抽搐的问题。
- **文档与预览图**：README、`docs/DETAIL.md` 与新界面一致（星图仪表盘、幂律曲线、权重显示规则、会话着色）；`docs/preview/` 更换为真实 DSH Desktop `0.4.0-rc.2` 的新界面截图（截取插件内容区域）。
- **测试**：自动化测试共 **82 项**全部通过；以新的星图布局、单条曲线、权重格式与玻璃样式回归测试替换了旧仪表盘的聚合 / 坐标浮层测试。

### English summary (0.7.0)

Version 0.7.0 rebuilds the Memory dashboard as a "starry glass" star map. After choosing a workspace from the workspace cards or the compact select, the dashboard shows a workspace-centered topology with one arm per writing session (`originSessionId`, up to seven own arms plus a grey "other sessions" arm), newer memories closer to the center, nodes colored by session arm with pinned memories in gold, and rich hover tooltips. Clicking a node or a list card selects that memory, and only then does the right-hand panel render that memory's own forgetting curve (a flat 100% line for pinned memories). The list supports title search, type / pinned filters, four sort orders and filtered counts; manual and 15-second auto refresh keep state; the layout stacks at ≤ 900px and respects `prefers-reduced-motion`. The forgetting curve becomes a power law `w(x) = 1 / (1 + 19x)` with a 5% residual weight at cycle end, while archiving still triggers at position 1. Displayed percentages below 10% are truncated to one decimal and rounded otherwise. `/dashboard` now returns `curve: { exponent: 1, steepness: 19, residual: 0.05 }` and `originSessionId` per memory. Removing `backdrop-filter` and large animated blurs fixes black / missing glass cards and mouse-move jitter seen in the real DSH Desktop settings panel. README, DETAIL and the `docs/preview/` screenshots are refreshed. All 82 automated tests pass.

## 0.6.3 — 2026-12-30

### 新增与变更

- **兼容 DSH Desktop `0.4.0-rc.2`**：评估后无需针对性功能改动（rc.2 升级指南只涉及新文本文件默认权限 `0644`，本插件自行写入 Markdown，不调用 `ctx.fs.writeText`）。
- **兼容范围**：`engines.dsh` 从 `>=0.3.0-rc.5 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0` 更新为 `>=0.3.0-rc.5 <0.4.0-0 || >=0.4.0-rc.2 <0.5.0-0`。0.6.2 的范围本身已包含 `0.4.0-rc.2`；本次把 0.4 预发布下限提升到已验证的 `0.4.0-rc.2`，不再声明兼容 `0.4.0-rc.1`，仍覆盖后续全部 `0.4.x`（含预发布）。
- **验证**：88 项自动化测试全部通过；在真实 DSH Desktop `0.4.0-rc.2`（`desktop` profile，npm 安装的 0.6.2）复核了设置页、仪表盘、工作区按名称搜索与工作区数据加载。

### English summary (0.6.3)

Version 0.6.3 is a DSH Desktop `0.4.0-rc.2` compatibility release. No functional changes were required: the only rc.2 upgrade note covers default `0644` permissions for new text files written through DSH / `ctx.fs.writeText`, which this plugin does not use. The declared `engines.dsh` range now reads `>=0.3.0-rc.5 <0.4.0-0 || >=0.4.0-rc.2 <0.5.0-0`: it already covered `0.4.0-rc.2` semantically, and now raises the 0.4 prerelease baseline to the verified `0.4.0-rc.2` (dropping the `0.4.0-rc.1` declaration while still covering all later 0.4.x releases). All 88 tests pass, and the settings page, dashboard, workspace name search and workspace data loading were re-verified in the real DSH Desktop `0.4.0-rc.2`.

## 0.6.2 — 2026-12-30

### 新增与变更

- **记忆仪表盘交互升级**：
  - 同一位置的重合圆点合并为 `×N` 聚合点；悬停显示该位置最多 5 条记忆的标题、权重与类型（超出显示「另有 N 条」），点击整组选中。
  - 曲线与右侧列表双向联动：悬停圆点 / 聚合点或列表卡片时另一侧同步高亮，列表自动滚动到对应卡片；悬停曲线空白处仍显示时间坐标与权重坐标。
  - 点击圆点、聚合点或列表卡片锁定选中（支持把单条加入 / 移出已选整组）；图表下方出现选中条，可再次点击、按 Esc、点击空白处或「取消选中」取消。
  - 键盘导航：Tab 聚焦曲线后 ←/→ 移动时间坐标（Shift 步进更大）、↑/↓ 在记忆间跳转、Home/End 到首尾、Enter/Space 选中、Esc 取消。
  - 列表搜索、类型筛选（含计数）、仅看固定与四种排序（「最快到期」默认、「权重从高到低」、「最近更新」、「标题」）；筛选生效时显示「显示 N / 总数 条」与「清除筛选」。
  - 手动刷新与每 15 秒自动刷新不重放入场动画、不丢失选中 / 搜索 / 筛选 / 排序；大聚合浮层与徽标不再溢出面板。宽度 ≤ 860px 时图表与列表改为上下排列。
- **设置页与仪表盘的工作区选择支持按名称搜索**：两个页面的工作区选择改为可搜索的组合框，按工作区名称、路径或 id 过滤（不区分大小写），支持键盘上下移动、Home/End、Enter 选择、Esc 关闭，含 ARIA combobox / listbox 语义。
- **文档与预览图**：README 新增「界面预览」一节，仓库 [`docs/preview/`](docs/preview/) 附上取自真实 DSH Desktop 界面的 6 张预览截图。
- **测试**：自动化测试从 40 项增至 **88 项**。新增 `test/workspace-picker.test.js`（基于无依赖渲染 harness 的工作区选择器交互测试）、`test/dashboard-interaction.test.js`（仪表盘纯函数、聚合、浮层上限、筛选 / 排序 / 选中切换与样式注入的回归断言）与 `test/helpers/client-harness.mjs`。
- **实机验证**：在 DSH Desktop `0.4.0-rc.1`（`desktop` profile，本地 link 加载）真实界面复核了设置页 / 仪表盘工作区搜索、聚合浮层（×26）、点击整组选中与取消、类型筛选与计数、标题搜索、排序、手动刷新保留状态、键盘 Home / Enter / Esc 以及曲线坐标浮层。

### English summary (0.6.2)

Version 0.6.2 upgrades the memory dashboard interactions: coincident points merge into `×N` clusters with rich bounded tooltips (up to 5 rows plus a remaining count), chart and list hover linkage, click-to-select locking with a selection bar, keyboard navigation, title search, type chips with counts, pinned-only filter, four sort orders, and 15-second / manual refresh that preserves state without replaying entrance animations. Both the settings page and dashboard workspace selectors become searchable comboboxes filtering by title, path or id with keyboard and ARIA support. README gains an interface preview section with six real-UI screenshots under `docs/preview/`. The automated suite grows from 40 to 88 tests.

## 0.6.1 — 2026-12-29

### 新增与变更

- **记忆仪表盘改版**：仪表盘不再直接铺开全部工作区。进入后先在工作区下拉框中选择一个项目，再只展示该项目的统计、衰减曲线与活跃记忆列表；未选择时显示引导提示。所有工作区仍通过一次 `GET /dashboard` 返回，但页面只显示选中的工作区；轮询与「刷新仪表盘」只请求当前选中的 `workspaceId`。
- **仪表盘视觉与交互优化**：使用 DSH 主题色重绘仪表盘卡片、渐变面积图、光晕与入场/绘制动效，支持 `prefers-reduced-motion`；固定记忆保留醒目光环。
- **曲线悬停坐标**：鼠标在曲线上移动时显示悬停点的时间坐标（按当前生效周期换算）与权重坐标，并绘制参考线与高亮点；鼠标移出曲线后提示消失。
- **`/dashboard` 支持按工作区过滤**：`GET /api/rgdsgz/dsh-memory/dashboard?workspaceId=<id>` 只返回指定工作区（仍做到期结算并校验访问权限）；未知工作区返回 `NOT_FOUND`。不传 `workspaceId` 仍返回全部工作区，保持兼容。
- **测试**：测试套件增至 40 项，新增仪表盘工作区过滤、空选择与悬停 tooltip DOM 断言，以及原生 select/option 主题样式计数断言。

### English summary (0.6.1)

Version 0.6.1 redesigns the memory dashboard to require selecting one workspace before showing its stats, decay curve and active memories, refreshes the dashboard visuals with theme-aware styling and motion, and adds a pointer tooltip showing the hovered time and weight coordinates on the curve. `GET /dashboard?workspaceId=<id>` now filters the payload to one workspace while keeping the unfiltered response for compatibility. Test suite: 40 passing tests.

## 0.6.0 — 2026-12-29

### 新增与变更

- **默认启用艾宾浩斯遗忘曲线，取代“活跃记忆容量上限”**：不再有 `maxActiveMemories` 上限与超额驱逐。每条记忆从写入起权重为 1，按所选周期衰减到 0 后自动移入归档区；周期可选 7 / 14 / 28 天（默认 14 天）。固定（Pin）记忆永不遗忘；手动恢复、编辑归档记忆或取消固定后重新从满权重计时；旧数据以统一的 `retentionEpoch` 为起点，之后每次写入单独计时。
- **归档只保存在插件目录内**：到期归档与手动归档都只写入 `$DSH_HOME/storages/dsh-memory/workspaces/<workspaceId>/archive/`，不写到其他位置，也不会自动清理。
- **复习回拨**：每次有效复习将记忆沿曲线回拨所选周期比例，可选 1/8 / 1/4 / 1/3（默认 1/4）。`memory_search` 返回给助手的命中、`memory_read` 成功读取按比例回拨，`memory_save` 更新按重新写入处理并重置为满权重；自动注入、设置页浏览与未返回的候选不算复习。
- **设置页与数据**：设置页用“记忆周期”和“复习回拨幅度”两个下拉项替换旧的容量上限输入；遗忘状态保存在工作区 `index/forgetting.json`，`state.json` 新增 `retentionEpoch`。工具输出与 Web API 移除了过时的 `archivedIds` / `evicted` 容量驱逐字段及残留提示。
- **记忆仪表盘**：设置页右上角新增「记忆仪表盘」入口，可与设置视图切换；仪表盘按项目展示每个工作区同步后的活跃记忆衰减情况，包括汇总卡片（有记忆的项目数、活跃记忆、固定记忆、衰减记忆平均权重）、每个项目的 SVG 遗忘曲线与活跃记忆列表（当前权重百分比、曲线位置、剩余时间、固定标记与类型颜色；固定记忆显示为永不遗忘），并每 15 秒自动刷新。
- **临时短周期验证（`verificationCycleSeconds`）**：插件配置新增隐藏设置，用于在秒级周期下临时验证遗忘曲线，取值为整数 10–600 秒，默认 0（关闭）；开启后优先于 `memoryCycleDays` 的天数周期，设为 0 即恢复 7 / 14 / 28 天周期。该设置仅供验证 / 测试使用，不是普通用户的日常选项；启用期间设置页与仪表盘会显示当前生效的临时周期。
- **设置页新建 / 关闭记忆按钮修复**：记忆列表上方新增「新建记忆」按钮，新建编辑区标题旁新增「关闭」按钮，可直接开始新建或退出新建状态，不必依赖列表行的选中状态。
- **文档**：README 的常见问题（FAQ）集中解释自动摘要、记忆周期、复习回拨、固定、归档恢复、语义检索、记忆仪表盘与临时短周期验证等设置项；`docs/DETAIL.md` 同步改写数据流与 API 说明。
- **协议迁移**：仓库协议从 Apache-2.0 改为 GPL-3.0-only（GNU GPL v3.0），更新 `LICENSE`、`NOTICE`、`package.json`、`package-lock.json` 与 README。此前已发布的版本仍按其发布时的协议提供。

### 验证

- 自动化测试 39 项全部通过（`npm test`），覆盖配置（含 `verificationCycleSeconds` 默认值、范围校验与 `cycleMs` 优先级）、遗忘权重与到期归档、复习回拨、固定豁免、恢复 / 取消固定重置、短验证周期下的秒级衰减、仪表盘接口字段与时间推进、导入导出、Web API 与批量操作；已通过 `node --check`。

### English summary (0.6.0)

Version 0.6.0 makes the Ebbinghaus forgetting curve the default active-memory lifecycle, replacing the count-based `maxActiveMemories` limit: memories decay from weight 1 at write time to 0 after the selected 7/14/28-day cycle (default 14), then are archived automatically inside `$DSH_HOME/storages/dsh-memory/workspaces/<workspaceId>/archive/`. Pinned memories are exempt; restore and unpin reset the curve, and old workspaces start from a shared `retentionEpoch`. Reviews roll the position back by 1/8, 1/4 (default) or 1/3 of the cycle. The settings page adds a memory dashboard (`GET /api/rgdsgz/dsh-memory/dashboard`) with per-project decay curves, weights, remaining time, pinned markers and a 15-second refresh, fixes the new/close memory buttons, and exposes the hidden `verificationCycleSeconds` option (integer 10–600 seconds, 0 = off, overrides the day-based cycle, for verification only). README FAQ and `docs/DETAIL.md` are updated. The repository license is now GPL-3.0-only. Test suite: 39 passing tests.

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
