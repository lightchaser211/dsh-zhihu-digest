# 2.4.0 发布与 GitHub 上传清单

版本：`2.4.0`。本次发布新增：**引用具体文章提问**（在收藏夹逐篇列表中点「引用」，选 1–8 篇后提问；默认「客观核验」两轮：先起草、再对照所选原文核验改稿，区分文章事实/作者观点/推断/存疑，不盲从作者思路，也不声称做过外部事实核查；只有用户明确选择才「按文章思路回答」）、`POST /api/dsh-zhihu-digest/ask`、工具动作 `ask`、`GET /api/dsh-zhihu-digest/feedback` 与工具动作 `feedback`、面板底部**功能反馈卡片**（作者 H X（二十六画生）的知乎 ID `h-x-69-75`、主页链接与可复制反馈模板）。v2.1–v2.3 的一键登录、逐篇挑选、历史报告删除/清空保持不变。

## 1. 发布目录说明

- `dist-github/` 是**可直接作为 GitHub 仓库根目录推送**的发布目录；仓库根就是它的内容，不要把 `dist-github` 这层目录本身提交进去。
- 根目录是插件开发/运维工作区；发布文件由 `scripts/sync-release.mjs` 从根同步到 `dist-github/`。
- 本次同步的 `FILES` 在 2.3 基础上新增 `docs/RELEASE-2.4.md`；`DIRS` 仍为 `lib/`、`locale/`。
- **只在 `dist-github/` 维护、不由 sync 覆盖**的文件：`README.md`、`README.zh-CN.md`、`CHANGELOG.md`、`LICENSE`、`.gitignore`、`package.json`、`.github/`（工作流与 issue 模板）。这些文件如改动需直接修改 `dist-github/` 对应文件。

## 2. 上传到 GitHub 的内容清单（dist-github/ 下）

### 根文件

| 文件 | 说明 |
|---|---|
| `README.md` | 英文主 README（快速开始 3 步、无 F12、逐篇挑选、历史报告清理、引用文章提问、功能反馈） |
| `README.zh-CN.md` | 中文 README（内容与英文版对齐） |
| `LICENSE` | MIT，含与知乎无关联声明 |
| `CHANGELOG.md` | 含 2.4.0 段（引用文章问答、客观核验、反馈渠道、路由/工具、测试与发布说明） |
| `SECURITY.md` | 凭据存储/外发边界/临时 profile 清理/漏洞私密报告 |
| `CONTRIBUTING.md` | 本地自测命令、PR/issue 规范、发布流程 |
| `package.json` | 版本 `2.4.0`、DSH 插件元数据、`files` 含文档与脚本 |
| `cordis.patch.yml` | DSH 插件补丁元数据 |
| `index.js` | DSH 包入口（宿主路由与工具） |
| `client.js` | 前端面板（一键登录、逐篇勾选/引用、档位、进度、报告、历史报告清理、引用文章问答、反馈卡片） |
| `icon.svg` | 插件图标 |
| `.gitignore` | 忽略 node_modules/、reports/、日志、.env、`.agent-teams/`、scripts/out/ 等 |

### 目录

| 目录 | 说明 |
|---|---|
| `.github/` | **必须上传**：`workflows/ci.yml`（Node 22/24 语法、locale 嵌套键校验、两个冒烟、发布自检）与 `ISSUE_TEMPLATE/bug_report.md`、`ISSUE_TEMPLATE/feature_request.md` |
| `docs/` | `FEASIBILITY.md`、`QA.md`（含 v2.4 第 9 节）、`DETAIL.md`、`V2-CONTRACT.md`、`RELEASE-2.1.md`、`RELEASE-2.2.md`、`RELEASE-2.3.md`、`RELEASE-2.4.md` |
| `lib/` | `ask.js`、`auth.js`、`browser-login.js`、`feedback.js`、`fixture.js`、`html.js`、`http.js`、`jobs.js`、`llm.js`、`paths.js`、`report.js`、`routes.js`、`service.js`、`store.js`、`tool.js`、`zhihu.js` |
| `locale/` | `zh.json`、`en.json`（含引用问答与功能反馈文案） |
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

确认输出 `check-release: scanned ... files` 与 `✓ release package looks good`；`smoke.mjs` 95/95、`client-smoke.mjs` 103/103；再推送并等 `.github/workflows/ci.yml` 全绿。

## 4. GitHub 上传操作步骤

以下在 `dist-github/` 目录内执行（先安装 Git 并配置 `user.name` / `user.email`）。把 `<仓库地址>` 替换成你新建的空仓库 URL。

```sh
cd dist-github

# 首次发布初始化仓库（已存在 .git 则跳过）
git init
git branch -M main

# 查看将要提交的内容
git status --short
git add -A

# 提交
git commit -m "release: v2.4.0 - cite specific articles for Q&A with verification and feedback channel"

# 打 tag
git tag -a v2.4.0 -m "v2.4.0"

# 推送（首次需先设置 remote）
git remote add origin <仓库地址>
git push -u origin main
git push origin v2.4.0
```

已有远端仓库时，`git remote add` 改为 `git remote set-url origin <仓库地址>`；若仓库已存在历史，先 `git pull --rebase origin main` 再 push。

### 推送前自检清单

- [ ] `.github/` 已随 `git add -A` 纳入（含 `ISSUE_TEMPLATE/` 两个模板与 `workflows/ci.yml`）
- [ ] `docs/` 下有 `FEASIBILITY.md`、`QA.md`、`DETAIL.md`、`V2-CONTRACT.md`、`RELEASE-2.1.md`、`RELEASE-2.2.md`、`RELEASE-2.3.md`、`RELEASE-2.4.md`
- [ ] `SECURITY.md`、`CONTRIBUTING.md`、`LICENSE`、`CHANGELOG.md` 在根目录
- [ ] `lib/ask.js`、`lib/feedback.js` 已包含且被提交
- [ ] 两处 `package.json` 版本均为 `2.4.0`
- [ ] `CHANGELOG.md` 有 2.4.0 段
- [ ] `README.md` / `README.zh-CN.md` 有引用文章提问（v2.4）与功能反馈（v2.4）说明
- [ ] 没有 `z_c0=` 等凭据、`cookie.json`、`dist-github.zip`、`scripts/out/`
- [ ] `node scripts/check-release.mjs .` 通过

### 发布 Release 说明（GitHub Releases）

- Tag：`v2.4.0`，标题：`v2.4.0 — 点选具体文章引用提问（默认客观核验）+ 插件内反馈渠道`
- 正文可直接摘取 `CHANGELOG.md` 的 2.4.0 段；附件可上传 `dist-github.zip`（可选，仓库本身已含全部文件）。
- 升级提示：旧版生成报告、一键登录、逐篇挑选、历史报告清理用法不变；新版在收藏夹逐篇条目右侧多了「引用」按钮，面板多了「引用文章提问」与「功能反馈」卡片，工具多了 `ask` / `feedback` 两个动作。
