# 参与贡献 / Contributing

欢迎提 issue 和 PR。改动请保持小而聚焦，并遵守本项目对凭据与用户数据的安全边界（见 [SECURITY.md](SECURITY.md)）。

## 环境

- Node.js 22 或 24（与 CI 一致；无第三方运行时依赖，不需要 `npm install`）。
- 可选：本机 Edge 或 Chrome（只在真机试一键登录时需要）。
- 插件代码按 DSH 插件规范编写；仓库根目录的 `index.js` 是 DSH 包入口。

## 本地自测（提交前必跑）

在仓库根目录执行：

```sh
node --check index.js
node scripts/smoke.mjs          # 宿主侧离线冒烟（知乎协议、认证、浏览器登录状态机、服务、路由、工具、报告）
node scripts/client-smoke.mjs   # 前端冒烟（文案、步骤流程、错误文案、locale 一致性）
```

在发布目录执行（根目录 `dist-github/`，或你自己的发布目录）：

```sh
node scripts/check-release.mjs .
```

可选真机检查（需要你自己登录后的 Cookie，只读不落盘）：

```sh
node scripts/live-check.mjs --cookie "<z_c0=...; d_c0=...; ...>"
```

- CI（`.github/workflows/ci.yml`）在 Node 22/24、Ubuntu/Windows 上跑语法检查、locale 键一致性、两个冒烟与发布自检。PR 需全绿。
- 新增或修改文案时，必须同步 `locale/zh.json`、`locale/en.json` 与 `client.js` 里的内嵌字典，三处保持一致；`check-release.mjs` 与 `client-smoke.mjs` 会校验。
- 新增发布文件时，在 `scripts/sync-release.mjs` 的 `FILES` 列表登记，并视情况加入 `scripts/check-release.mjs` 的 `REQUIRED`；不要削弱已有校验。
- 不要提交临时脚本（`_*.mjs`）、Cookie、生成报告、`node_modules/` 或本机绝对路径。

## 代码与安全约束

- 不引入第三方依赖（保持零依赖，便于 DSH 直接加载）。
- 不逆向或伪造知乎 `x-zse-96` 签名；不代填账号密码；登录只通过真实浏览器登录页完成。
- Cookie 只能来自本机存储/本机调试会话，只发往 `www.zhihu.com`；不得写入日志、状态/错误响应、插件配置或报告。
- 一键登录使用一次性临时 profile 与本机 `127.0.0.1` 调试端口；结束时必须结束浏览器进程并清理临时目录。
- 新增网络请求前先确认目标域名与用途，并在 PR 说明里写明。

## 提 issue

- 用 issue 模板（Bug report / Feature request）；先搜一下是否已有同类 issue。
- Bug 报告请附：插件版本、DSH 版本、操作系统、Node/浏览器版本、复现步骤、期望与实际行为、脱敏后的错误信息（`message` + `fix`）。
- **不要**在公开 issue 里贴 Cookie、临时 profile 路径、完整请求头或个人信息（截图前打码昵称/收藏夹内容）。
- 安全问题请走私密渠道，见 [SECURITY.md](SECURITY.md)。

## 提 PR

- 从 `main` 拉分支，一个 PR 只做一件事；说明动机、改动点与验证方式。
- PR 描述里附上本地自测输出摘要（`smoke.mjs`、`client-smoke.mjs`、`check-release.mjs`）。
- 涉及界面/文案的改动建议附截图；涉及登录流程的改动请说明对「其他方式（粘贴/本机导入）」的影响。
- 不要把发布产物（`dist-github/` 内的同步副本或 zip）与源码改动混在同一个提交里，除非是发布 PR。
- 维护者可能会要求补充测试或调整文案；合并后会更新 `CHANGELOG.md`。

## 发布流程（维护者）

1. 更新版本号（根 `package.json` 与 `dist-github/package.json` 保持一致）与 `CHANGELOG.md`。
2. 根目录执行 `node scripts/sync-release.mjs`，同步到 `dist-github/`。
3. 在 `dist-github/` 内执行 `node scripts/check-release.mjs .`，必须通过。
4. 重建 `dist-github.zip`（见 `docs/RELEASE-2.1.md`），并按其中清单推送/打 tag。
