# 2.6.0 发布与 GitHub 上传清单

版本：`2.6.0`。本次发布新增：**读取关注的专栏**，以及把专栏用于阅读报告和引用提问 —— 面板新增「选择专栏（关注 / 收藏）」区域，可列出自己关注的专栏（也可看他人公开关注的专栏），可整列勾选或展开逐篇挑选，并与收藏夹一起用于报告和引用问答；此外可把专栏首页链接、`c_xxx` 或纯数字 id 手动保存为本机收藏专栏（保存在本机偏好 `prefs.json`，不会在知乎上关注或取关专栏）。DSH 兼容要求升至 `^0.4.0-rc.1`（DSH `0.4.0-rc.1`）。v2.1–v2.5 的一键登录、逐篇挑选、历史报告清理、引用文章提问、反馈渠道与不可修改的内容安全底层逻辑保持不变。

## 1. 本次改了什么

- 数据层 `lib/zhihu.js`：新增 `listFollowingColumns`（关注专栏，每页 20，最多 200）、`listColumnItems`（专栏条目，每页 20）、`listUserColumns` / `listUserColumnItems`（他人公开关注的专栏及其条目）、`mapColumn`（列项规范化）与 `parseColumnInput`（识别专栏首页链接、`/column/<id>`、`c_xxx` 和纯数字 id）。
- 服务层 `lib/service.js`：新增 `listColumns`（本人 = 关注的专栏 + `prefs.json` 的 `savedColumns` 本机收藏，按 id 去重并标注 `saved:true`；详情失败保留链接并以 id 为标题；他人 = 公开关注的专栏；本人结果缓存 5 分钟，`refresh=1` 绕过）与 `listColumnItems`（分页、可读性标记）；报告选择解析新增 `columns`，与 `collections` 同构、可混用，兼容 `columnIds`/`columnId`。
- 面板 `client.js`：新增「选择专栏（关注 / 收藏）」区域 —— 关注专栏懒加载（每页 20）、本机收藏专栏输入框与「收藏专栏」/移除、整列勾选、展开条目逐篇勾选（每页 20、全选本专栏/清空/加载更多、视频或无正文条目禁用并说明原因）；切换用户清空逐篇/专栏选择，刷新保留仍存在的整夹/整列选择并清空逐篇选择；展开的专栏条目与收藏夹条目一样带「引用」按钮。
- 路由 `lib/routes.js`：新增 `GET /columns`（`token` 可选、`refresh=1`）与 `GET /column-items`（`columnId` / `id` / `url`、`offset`、`limit`、`token` 可选）；`POST /report` 新增 `columns`。
- 工具 `lib/tool.js`：`zhihu_digest` 新增 `columns` 与 `column_items` 动作（共 22 个），`report` 支持 `columns`；`ask` 的 `itemKeys` 可引用专栏文章（`article:<id>`，仍为 1–8 篇）。
- 修复：专栏条目接口的 `data` 行本身是内容对象（不是 `row.content` 包装）导致解析为空的问题；纯数字专栏 id 与 `/column/<id>` 链接的识别及专栏 URL 规范化（`c_` 前缀 → `/c_…`，数字 id → `/column/…`）；专栏面板部分 locale 文案截断/缺失（zh/en 展平各 288 键一致：ui 各 285 + meta 各 3）。
- 兼容性：`package.json` 与 `dist-github/package.json` 的 `version` 为 `2.6.0`、`engines.dsh` 为 `^0.4.0-rc.1`（DSH `0.4.0-rc.1`），Node 要求 `^20.19.0 || >=22.12.0`。
- 测试：`scripts/smoke.mjs` 109/109 passed（新增 `columns` / `column_items` 动作与 `report` 的 `columns` 选择用例）、`scripts/client-smoke.mjs` 103/103 passed（专栏面板文案与选择逻辑）、`node --check` 全通过；locale zh/en 展平各 288 键（ui 285 + meta 3）。
- 文档：新增本文件；更新 `README.md`、`dist-github/README.md`、`dist-github/README.zh-CN.md`、`SECURITY.md`、`docs/DETAIL.md`、`docs/QA.md`（新增第 11 节）、`docs/V2-CONTRACT.md`（新增 §15）、`docs/PUBLISH-TO-MARKET.md`、`CHANGELOG.md`；`scripts/sync-release.mjs` 与 `scripts/check-release.mjs` 的文件清单纳入本文件；同步 `dist-github/` 并重建 `dist-github.zip`。

## 2. 发布目录结构（dist-github 即 GitHub 仓库根）

| 文件/目录 | 内容 |
| --- | --- |
| `README.md` / `README.zh-CN.md` | 英文、中文说明（含 v2.6 关注专栏与本机收藏专栏、DSH `^0.4.0-rc.1` 要求） |
| `LICENSE` | MIT |
| `package.json` | 版本 `2.6.0`、`engines.dsh: ^0.4.0-rc.1`、DSH 插件元数据、`files` 含文档与脚本 |
| `index.js` | 宿主入口 |
| `client.js` | 客户端面板（含内置文案，含「选择专栏（关注 / 收藏）」区域） |
| `cordis.patch.yml` | bundle patch（entry id `include:zhihu-digest`） |
| `icon.svg` | 插件图标 |
| `lib/` | `ask.js`、`auth.js`、`browser-login.js`、`feedback.js`、`fixture.js`、`html.js`、`http.js`、`jobs.js`、`llm.js`、`paths.js`、`policy.js`、`report.js`、`routes.js`、`service.js`、`store.js`、`tool.js`、`zhihu.js` |
| `locale/` | `zh.json`、`en.json`（展平各 288 键 = ui 285 + meta 3） |
| `docs/` | `FEASIBILITY.md`、`QA.md`（含 v2.6 第 11 节）、`DETAIL.md`、`V2-CONTRACT.md`（含 §15）、`RELEASE-2.1.md` … `RELEASE-2.6.md`、`PUBLISH-TO-MARKET.md` |
| `scripts/` | `smoke.mjs`、`client-smoke.mjs`、`live-check.mjs`、`check-release.mjs` |
| `SECURITY.md` / `CONTRIBUTING.md` | 安全与贡献说明（SECURITY 适用范围 2.6.x，含专栏与本机 `savedColumns` 边界） |
| `CHANGELOG.md` | 含 2.6.0 段 |
| `.github/` | CI 与 Issue 模板 |

## 3. 本地复核（发布前）

```powershell
Set-Location <插件目录>
node scripts\smoke.mjs
node scripts\client-smoke.mjs
node scripts\sync-release.mjs
Set-Location dist-github
node scripts\check-release.mjs .
```

预期：smoke 109/109、client-smoke 103/103、check-release 全部通过（文件数、版本 2.6.0、locale 展平 288 键、无密钥/绝对路径）。

重建压缩包：

```powershell
Set-Location <插件目录>
Remove-Item dist-github.zip -ErrorAction SilentlyContinue
Compress-Archive -Path .\dist-github\* -DestinationPath .\dist-github.zip
```

## 4. 上传到 GitHub

```powershell
Set-Location dist-github
git init
git add .
git commit -m "release: v2.6.0 - followed columns and column selection for reports and citation Q&A"
git branch -M main
git remote add origin https://github.com/lightchaser211/dsh-zhihu-digest.git
git push -u origin main
```

首次发布打 tag：

```powershell
git tag -a v2.6.0 -m "v2.6.0"
git push origin v2.6.0
```

## 5. 上传前核对清单

- [ ] `dist-github/` 内 `node scripts/check-release.mjs .` 通过
- [ ] `scripts/smoke.mjs` 109/109、`scripts/client-smoke.mjs` 103/103
- [ ] `docs/` 下有 `FEASIBILITY.md`、`QA.md`、`DETAIL.md`、`V2-CONTRACT.md`、`RELEASE-2.1.md` … `RELEASE-2.6.md`
- [ ] `lib/zhihu.js`、`lib/service.js`、`lib/routes.js`、`lib/tool.js`、`client.js`、`locale/` 的 v2.6 改动已包含
- [ ] 两处 `package.json` 版本均为 `2.6.0`、`engines.dsh` 均为 `^0.4.0-rc.1`
- [ ] `CHANGELOG.md` 有 2.6.0 段
- [ ] `README.md` / `README.zh-CN.md` 有「读取专栏 / 选择专栏」与 v2.6 说明
- [ ] `locale/` zh/en 展平各 288 键（ui 285 + meta 3）且键集合一致
- [ ] `dist-github.zip` 已重建（可选附件）
- [ ] 真机验证已补做（见第 6 节说明）

## 6. 已验证数据与真机备注

- 静态与离线测试（本轮）：`scripts/smoke.mjs` 109/109 passed；`scripts/client-smoke.mjs` 103/103 passed；`node --check` 全通过；locale zh/en 展平各 288 键（ui 285 + meta 3）一致。
- 发布包校验（本轮）：在 `dist-github` 内执行 `node scripts/check-release.mjs .`：`check-release: scanned 52 files in .`、`version 2.6.0`、`locale 288 keys`、`screenshots 2 images`，`✓ release package looks good`（退出码 0）。
- 真机（DSH `0.4.0-rc.1`，本地 bundle 移除并重新安装后）：插件 2.6.0 成功加载；面板显示版本 2.6.0；`zhihu_digest status` 返回账号已连接；`columns` 返回 4 个关注专栏；`column_items` 成功读取专栏条目（2 个专栏分别返回共 129 / 49 条）。未重跑真实 LLM 的专栏报告/引用问答端到端；v2.5 的真机验证记录见 `docs/QA.md` 第 10 节。

## 7. 发布说明（Release 正文模板）

- Tag：`v2.6.0`，标题：`v2.6.0 — 关注专栏与专栏文章选择（报告 / 引用问答）`
- 正文可直接摘取 `CHANGELOG.md` 的 2.6.0 段；附件可上传 `dist-github.zip`。
- 升级提示：兼容要求升至 DSH `0.4.0-rc.1`（`engines.dsh: ^0.4.0-rc.1`）；生成报告、引用提问、一键登录、逐篇挑选、历史报告清理的用法不变。新增「选择专栏（关注 / 收藏）」：可读取自己关注的专栏与他人公开关注的专栏，展开逐篇勾选，和收藏夹一起用于报告与引用问答；知乎接口不提供「收藏的专栏」清单，因此本机收藏的专栏链接需在面板手动粘贴保存（仅存本机，不会在知乎上关注/取关）。

### npm 发布注意（本清单不执行发布）

- 仓库根 `package.json` 为 `private: true`，只用于源码与测试；发布到 npm 请从 `dist-github/` 目录执行。
- 发布前先确认已 `npm login`：`npm whoami`、`npm view dsh-zhihu-digest version`；确认 `dist-github/package.json` 为 `2.6.0` 且 `engines.dsh` 为 `^0.4.0-rc.1`。
- 执行 `npm publish`（在 `dist-github/` 内）。发布后 npm 常有几分钟到数小时同步延迟；立即安装测试请固定版本：`dsh plugin add dsh-zhihu-digest@2.6.0`。
- 本清单作者执行同步时**未**运行 `npm publish` 或 `git push`，这两步需维护者确认后手动执行。
