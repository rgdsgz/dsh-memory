# 参与 dsh-memory

感谢你愿意反馈问题或改进 dsh-memory。仓库遵循 [AGENTS.md](AGENTS.md) 中的项目约定；提交前请先确认你的反馈不包含任何密钥或私人数据。

## 反馈问题

- **Bug / 功能建议**：请通过 [Issue 表单](https://github.com/rgdsgz/dsh-memory/issues/new/choose) 提交。仓库提供 Bug 反馈和功能建议两个模板，并会分别标记 `bug` / `enhancement`。
- **使用问题、想法讨论**：请到 [GitHub Discussions](https://github.com/rgdsgz/dsh-memory/discussions)。
- **安全漏洞**：请不要在公开 Issue 或 Discussion 中披露细节；请按 [SECURITY.md](SECURITY.md) 私下报告。

公开反馈前请先脱敏：不要粘贴 API Key、Token、密码、完整的私人记忆正文、未脱敏的会话日志或本机用户路径。最小复现步骤、插件版本、DSH Desktop 版本（例如 `0.4.0-rc.1`，`desktop` profile）和脱敏后的日志通常已经足够定位问题。

## 提交 Pull Request

1. Fork 仓库并从最新的 `main` 创建分支。
2. 遵守 [AGENTS.md](AGENTS.md)：
   - 本仓库是 DSH Desktop 专用插件，不添加其他 agent 的集成、导入或兼容层；
   - 运行时保持纯 ESM、无构建步骤，不新增运行依赖（仅使用 `@deepseek-ai/schemastery`）；
   - 记忆只按 `workspaceRegistry` 的工作区归属隔离，数据只写入 `$DSH_HOME/storages/dsh-memory/`；
   - 所有文件写入使用临时文件 + rename，并拒绝路径穿越和不安全 id；
   - 只改设置页才能归档/删除用户管理的记忆，助手工具不能绕过这些规则；
   - 设置页界面和中英文文案（`locale/*.json` 与 `client.js` 词典）保持同步。
3. 运行测试：

   ```sh
   npm install
   npm test
   node --check index.js
   node --check client.js
   ```

4. 涉及设置页 UI、插件加载或 DSH 路由的改动，请说明在真实 DSH Desktop 中如何重载并验证（版本、profile、观察到的结果）。
5. PR 描述请说明：解决什么问题、怎么做、如何测试、是否包含界面或兼容性变化；如关联 Issue，请使用“Fixes #编号”或“Closes #编号”。

请保持变更聚焦、测试完整，不提交 `.env`、密钥、私人记忆或生成的临时文件。
