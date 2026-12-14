# 2.2.0 发布与 GitHub 上传清单

版本：`2.2.0`。本次发布包含：**收藏夹内逐篇查看与勾选**（展开收藏夹、看标题+简介摘要、勾选具体文章，整夹与逐篇可混用）、`collections` 报告契约与 `offset/paging` 条目分页、`stats.requested/used/ignored` 统计口径、`INVALID_SELECTION` 错误码、文档与发布物更新。v2.1 的零 F12 一键登录（浏览器窗口扫码/账密，经本机 CDP 读取会话）保持不变。

## 1. 发布目录说明

- `dist-github/` 是**可直接作为 GitHub 仓库根目录推送**的发布目录；仓库根就是它的内容，不要把 `dist-github` 这层目录本身提交进去。
- 根目录是插件开发/运维工作区；发布文件由 `scripts/sync-release.mjs` 从根同步到 `dist-github/`。
- 本次同步的 `FILES`：`index.js`、`client.js`、`icon.svg`、`cordis.patch.yml`、`docs/V2-CONTRACT.md`、`docs/FEASIBILITY.md`、`docs/QA.md`、`docs/DETAIL.md`、`docs/RELEASE-2.1.md`、`docs/RELEASE-2.2.md`、`SECURITY.md`、`CONTRIBUTING.md`、`scripts/smoke.mjs`、`scripts/client-smoke.mjs`、`scripts/check-release.mjs`、`scripts/live-check.mjs`。
- 整目录同步（删除后重拷）的 `DIRS`：`lib/`、`locale/`。
- **只在 `dist-github/` 维护、不由 sync 覆盖**的文件：`README.md`、`README.zh-CN.md`、`CHANGELOG.md`、`LICENSE`、`.gitignore`、`package.json`、`.github/`（工作流与 issue 模板）。这些文件如改动需直接修改 `dist-github/` 对应文件。

## 2. 上传到 GitHub 的内容清单（dist-github/ 下）

### 根文件

| 文件 | 说明 |
|---|---|
| `README.md` | 英文主 README（快速开始 3 步、无 F12、v2.2 逐篇挑选、隐私与限制、开发与文档） |
| `README.zh-CN.md` | 中文 README（内容与英文版对齐） |
| `LICENSE` | MIT，含与知乎无关联声明 |
| `CHANGELOG.md` | 含 2.2.0 段（逐篇选择、契约、修复、统计与发布说明） |
| `SECURITY.md` | 凭据存储/外发边界/临时 profile 清理/漏洞私密报告 |
| `CONTRIBUTING.md` | 本地自测命令、PR/issue 规范、发布流程 |
| `package.json` | 版本 `2.2.0`、DSH 插件元数据、`files` 含文档与脚本 |
| `cordis.patch.yml` | DSH 插件补丁元数据 |
| `index.js` | DSH 包入口（宿主路由与工具） |
| `client.js` | 前端面板（一键登录、收藏夹展开逐篇勾选、档位、进度、报告界面） |
| `icon.svg` | 插件图标 |
| `.gitignore` | 忽略 node_modules/、reports/、日志、.env、`.agent-teams/`、scripts/out/ 等 |

### 目录

| 目录 | 说明 |
|---|---|
| `.github/` | **必须上传**：`workflows/ci.yml`（Node 22/24 语法、locale 嵌套键校验、两个冒烟、发布自检）与 `ISSUE_TEMPLATE/bug_report.md`、`ISSUE_TEMPLATE/feature_request.md` |
| `docs/` | `FEASIBILITY.md`、`QA.md`（含 v2.2 第 7 节）、`DETAIL.md`（含逐篇挑选说明）、`V2-CONTRACT.md`、`RELEASE-2.1.md`、`RELEASE-2.2.md` |
| `lib/` | `auth.js`、`browser-login.js`、`fixture.js`、`html.js`、`http.js`、`jobs.js`、`llm.js`、`paths.js`、`report.js`、`routes.js`、`service.js`、`store.js`、`tool.js`、`zhihu.js` |
| `locale/` | `zh.json`、`en.json`（各展平 222 键，含 v2.2 逐篇选择文案） |
| `scripts/` | `smoke.mjs`、`client-smoke.mjs`、`check-release.mjs`、`live-check.mjs`（**不包含** `sync-release.mjs`、`scripts/out/`） |

### 不要上传

- `dist-github.zip`、根目录的 `lib/`/`docs/`/`scripts/` 开发副本、`node_modules/`、`reports/`、`scripts/out/`、任何 Cookie/报告/临时 profile、`.agent-teams/`、`docs/TEAM-BLOCKER.md`、`docs/V2.1-SPEC.md`、`docs/V2.2-SPEC.md`（内部规格，不随发布包分发）。

## 3. 推送前本地验证

在根目录执行：

```sh
node scripts/sync-release.mjs
```

在发布目录（`dist-github/`）内执行：

```sh
node scripts/check-release.mjs .
node --check index.js
node --check lib/service.js
node scripts/smoke.mjs
node scripts/client-smoke.mjs
```

确认输出 `check-release: scanned ... files` 与 `✓ release package looks good`；再按 `.github/workflows/ci.yml` 的命令跑 `smoke.mjs` 与 `client-smoke.mjs`（或在推送后等 CI 全绿）。

## 4. GitHub 上传操作步骤

以下在 `dist-github/` 目录内执行（先安装 Git 并配置 `user.name` / `user.email`；本机若 PowerShell 未配置 git 命令，请用 Git Bash 或 Git for Windows 的完整路径）。把 `<仓库地址>` 替换成你新建的空仓库 URL。

```sh
cd dist-github

# 首次发布初始化仓库（已存在 .git 则跳过）
git init
git branch -M main

# 查看将要提交的内容
git status --short
git add -A

# 提交
git commit -m "release: v2.2.0 - pick individual articles by title and summary"

# 打 tag
git tag -a v2.2.0 -m "v2.2.0"

# 推送（首次需先设置 remote）
git remote add origin <仓库地址>
git push -u origin main
git push origin v2.2.0
```

已有远端仓库时，`git remote add` 改为 `git remote set-url origin <仓库地址>`；若仓库已存在历史，先 `git pull --rebase origin main` 再 push。

### 推送前自检清单

- [ ] `.github/` 已随 `git add -A` 纳入（含 `ISSUE_TEMPLATE/` 两个模板与 `workflows/ci.yml`）
- [ ] `docs/` 下有 `FEASIBILITY.md`、`QA.md`、`DETAIL.md`、`V2-CONTRACT.md`、`RELEASE-2.1.md`、`RELEASE-2.2.md`
- [ ] `SECURITY.md`、`CONTRIBUTING.md`、`LICENSE`、`CHANGELOG.md` 在根目录
- [ ] `lib/browser-login.js` 已包含且被提交
- [ ] 两处 `package.json` 版本均为 `2.2.0`
- [ ] `CHANGELOG.md` 有 2.2.0 段
- [ ] `README.md` / `README.zh-CN.md` 有逐篇选择说明
- [ ] 没有 `z_c0=` 等凭据、`cookie.json`、`dist-github.zip`、`scripts/out/`
- [ ] `node scripts/check-release.mjs .` 通过

### 发布 Release 说明（GitHub Releases）

- Tag：`v2.2.0`，标题：`v2.2.0 — 展开收藏夹，逐篇看简介再勾选`
- 正文可直接摘取 `CHANGELOG.md` 的 2.2.0 段；附件可上传 `dist-github.zip`（可选，仓库本身已含全部文件）。
- 升级提示：旧版选择整夹的用法不变；新版展开收藏夹即可逐篇查看标题与简介并勾选，整夹与逐篇可以混用。仍建议用「一键登录」窗口扫码/账密，无需 F12。
