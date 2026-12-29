# 安全策略

## 支持的版本

安全修复会优先提供给最新的 `0.6.x` 版本。旧版本可能不再接收修复，请先升级到最新版本再复现问题。

## 报告安全问题

**请不要在公开 Issue 或 Discussion 中披露漏洞细节、API Key、Token、密码、完整记忆正文或其他敏感数据。**

请通过 GitHub 的 [私密漏洞报告](https://github.com/rgdsgz/dsh-memory/security/advisories/new) 提交安全问题。报告最好包含：

- 受影响的 dsh-memory 版本和 DSH Desktop 版本（例如 `0.4.0-rc.1`，`desktop` profile）；
- 漏洞的影响范围和触发前提；
- 最小复现步骤或脱敏后的证据；
- 你建议的修复方式（可选）。

维护者会通过 GitHub Security Advisory 私下沟通，并在修复后视情况发布安全公告。

## 范围

欢迎报告与插件本身相关的问题，例如 DSH Web 路由鉴权边界、导入导出路径校验、工作区记忆隔离、归档/删除隔离或存储路径安全。DSH Desktop 主程序或你自行配置的第三方 Embedding 服务中的问题，请反馈给对应的维护方。
