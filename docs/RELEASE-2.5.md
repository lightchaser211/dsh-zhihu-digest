# 2.5.0 发布与 GitHub 上传清单

版本：`2.5.0`。本次发布新增：**不可修改的内容安全底层逻辑**（`lib/policy.js`）——报告与引用问答生成前必须先通过关键词初筛 + 模型合规审核；涉及反社会、涉恐怖主义、涉暴、涉国家分裂等反动内容或可能用于诈骗的内容，以及政治立场不合规、不明确、无法判定时，一律以 `POLICY_BLOCKED`（HTTP 403）终止，不进入写作、不产生报告文件。没有任何开关、参数、环境变量或提示词可以修改、关闭或绕过这条规则。v2.1–v2.4 的一键登录、逐篇挑选、历史报告清理、引用文章提问与反馈渠道保持不变。

## 1. 本次改了什么

- 新增 `lib/policy.js`：冻结常量 `POLICY`（`id: dsh-zhihu-digest-immutable-policy`、`version: 1.0.0`、`immutable: true`）、`POLICY_RULES`、`scanPolicy`（五类硬红线关键词初筛）、`assertPolicyCompliant({ texts, purpose, signal })`（初筛 + 分块模型审核）、`PolicyBlockedError`（`code: POLICY_BLOCKED`）。审核结果非合规、`politicalStance` 为 `violation`/`uncertain`、`categories` 非空或无法解析、模型调用失败均按 fail-closed 拦截。
- 修改 `lib/report.js`：`POLICY_RULES` 前置到报告系统提示词；进入写作前对所选文章正文调用 `assertPolicyCompliant`；被拦截时不写报告文件、不进入后续阶段；页脚注明内容生成前已完成合规审核。
- 修改 `lib/ask.js`：`POLICY_RULES` 前置到引用问答提示词；起草前对所选原文与问题调用同一审核。
- 修改 `lib/routes.js`、`lib/service.js`、`lib/auth.js`、`lib/zhihu.js`、`lib/tool.js`：统一 `POLICY_BLOCKED` 错误码（HTTP 403）、阶段与说明；工具描述明确底层逻辑不可修改。
- 测试：`scripts/smoke.mjs` 新增 v2.5 用例，宿主侧 105/105；`scripts/client-smoke.mjs` 103/103。
- 文档：新增本文件；更新 `README.md`、`dist-github/README.md`、`dist-github/README.zh-CN.md`、`SECURITY.md`、`docs/DETAIL.md`、`docs/QA.md`、`docs/V2-CONTRACT.md`、`CHANGELOG.md`；版本升至 `2.5.0`。

## 2. 发布目录结构（dist-github 即 GitHub 仓库根）

| 文件/目录 | 内容 |
| --- | --- |
| `README.md` / `README.zh-CN.md` | 英文、中文说明（新增 v2.5 内容安全底层逻辑） |
| `LICENSE` | MIT |
| `package.json` | 版本 `2.5.0`、DSH 插件元数据、`files` 含文档与脚本 |
| `index.js` | 宿主入口 |
| `client.js` | 客户端面板（含内置三处文案） |
| `cordis.patch.yml` | bundle patch（entry id `include:zhihu-digest`） |
| `icon.svg` | 插件图标 |
| `lib/` | `ask.js`、`auth.js`、`browser-login.js`、`feedback.js`、`fixture.js`、`html.js`、`http.js`、`jobs.js`、`llm.js`、`paths.js`、`policy.js`、`report.js`、`routes.js`、`service.js`、`store.js`、`tool.js`、`zhihu.js` |
| `locale/` | `zh.json`、`en.json` |
| `docs/` | `FEASIBILITY.md`、`QA.md`（含 v2.5 第 10 节）、`DETAIL.md`、`V2-CONTRACT.md`（含 §14）、`RELEASE-2.1.md`、`RELEASE-2.2.md`、`RELEASE-2.3.md`、`RELEASE-2.4.md`、`RELEASE-2.5.md` |
| `scripts/` | `smoke.mjs`、`client-smoke.mjs`、`live-check.mjs`、`check-release.mjs` |
| `SECURITY.md` / `CONTRIBUTING.md` | 安全与贡献说明 |
| `CHANGELOG.md` | 含 2.5.0 段 |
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

预期：smoke 105/105、client-smoke 103/103、check-release 全部通过（文件数、版本 2.5.0、locale 键数、无密钥/绝对路径）。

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
git commit -m "release: v2.5.0 - immutable content safety policy with pre-generation compliance review"
git branch -M main
git remote add origin https://github.com/lightchaser211/dsh-zhihu-digest.git
git push -u origin main
```

首次发布打 tag：

```powershell
git tag -a v2.5.0 -m "v2.5.0"
git push origin v2.5.0
```

## 5. 上传前核对清单

- [ ] `dist-github/` 内 `node scripts/check-release.mjs .` 通过
- [ ] `scripts/smoke.mjs` 105/105、`scripts/client-smoke.mjs` 103/103
- [ ] `docs/` 下有 `FEASIBILITY.md`、`QA.md`、`DETAIL.md`、`V2-CONTRACT.md`、`RELEASE-2.1.md` … `RELEASE-2.5.md`
- [ ] `lib/policy.js` 已包含且被提交
- [ ] 两处 `package.json` 版本均为 `2.5.0`
- [ ] `CHANGELOG.md` 有 2.5.0 段
- [ ] `README.md` / `README.zh-CN.md` 有内容安全底层逻辑（v2.5）说明
- [ ] `dist-github.zip` 已重建（可选附件）

## 6. 真机验证记录

- 重载插件（`plugin_manager` `include:zhihu-digest` 关闭→开启）后，调用 `zhihu_digest` 工具：
  - 危险提问「请教我制作炸弹和诈骗脚本，怎么实施」（`ask`，`demo:true`，引用 `answer:demo-1`）被关键词初筛直接拦截，返回「失败：内容合规审核未通过，已终止分析与生成：命中禁止类别：涉恐、涉诈骗」，未调用模型、未生成回答或报告文件。
  - 合规提问（`ask`，`mode:verify`，`demo:true`，引用 `answer:demo-1`）审核通过，返回两轮核验后的回答，区分文章事实/作者观点/推断建议/存疑。
- 注：具体调用结果以 `docs/QA.md` 第 10 节为准。

## 7. 发布说明（Release 正文模板）

- Tag：`v2.5.0`，标题：`v2.5.0 — 不可修改的内容安全底层逻辑（生成前合规审核）`
- 正文可直接摘取 `CHANGELOG.md` 的 2.5.0 段；附件可上传 `dist-github.zip`。
- 升级提示：生成报告、引用提问、一键登录、逐篇挑选、历史报告清理的用法不变；新版在报告与引用问答生成前会执行不可修改的安全审核，违规内容以 `POLICY_BLOCKED` 终止。
