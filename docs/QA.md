# 验收记录（QA）

三维验收：**可用**（跑得通）→ **易用**（用得顺）→ **愿用**（用得值）。
所有结论都附可复现的证据；证据分三层：静态（脚本断言）、运行时（真实 DSH 进程里调用）、产出物（真实 LLM 生成的报告）。

验收环境：

- DSH `0.4.0-rc.1`（Desktop，Windows；`engines.dsh: ^0.4.0-rc.1`），插件以 `link:` 方式接入 profile `desktop`
- 插件版本 `2.6.0`（v2.0–v2.5 验收记录保留为历史基线，v2.6 变更见第 11 节）
- 运行时为 DSH 自己的 Web GUI（本地端口，随进程分配）
- Node `24.22.3`（DSH 自带的运行时 node，路径随安装位置不同）
- 本机浏览器：Edge `159.0.4402.55`（v2.1 一键登录实测环境）
- 模型 `deepseek-account/deepseek-flash`

## 1. 可用（It runs）

| # | 检查项 | 命令 / 入口 | 结果 |
|---|---|---|---|
| A1 | 全文件语法 | `node --check` ×（index / client / lib 各文件 / 3 个 scripts） | 全通过 |
| A2 | 宿主侧冒烟（zhihu + auth + browser-login + service + routes + tool + report，离线） | `node scripts/smoke.mjs` | 全通过（含浏览器登录成功/超时/取消/无 z_c0/浏览器缺失/并发 start 状态机） |
| A3 | 前端冒烟（一键登录文案、步骤流程、错误文案、locale 三处一致） | `node scripts/client-smoke.mjs` | 全通过 |
| A4 | 发布包自检 | `node scripts/check-release.mjs .`（在发布目录内执行） | `✓ release package looks good` |
| A5 | 插件在真实宿主里注册 | `cordis_inspect` → host `Tool.listTools` | 工具列表含 `zhihu_digest` |
| A6 | 工具能真正应答 | `zhihu_digest {action:"status"}` | 返回未连接提示 + 指路「知乎收藏夹」页面，未抛栈 |
| A7 | 端到端出报告（真模型） | `zhihu_digest {action:"report", demo:true, tier:"brief"}` | 974 字报告落盘到 `storages/zhihu-digest/reports/zhihu-brief-<时间戳>-demo.md` |
| A8 | 面板图标挂载 | `cordis_inspect` → client `Slots.listSubTree{root:"sidebar.panellist"}` | occupant `id: "dsh-zhihu-digest", order: 40, active: true` |
| A9 | 主页面挂载 | 同上 `{root:"main"}` | occupant `key: "dsh-zhihu-digest", active: true` |
| A10 | 插件页配置区块 | `client.js` 注册 `plugins.bundle.config` key `dsh-zhihu-digest` | 已注册（`client-smoke.mjs` 断言覆盖注册参数） |

说明：直接 `curl` 插件 HTTP 路由会返回 `401 unauthorized`，这是 **DSH API 网关的会话鉴权**，不是插件错误。因此运行时验收走两条真实路径：**宿主工具**（A6/A7，host 进程内真实调用）与**客户端槽位**（A8/A9，真实前端注册状态）。面板内的 HTTP 请求由浏览器带令牌发起，与插件自身逻辑无关。

v2.1 的浏览器登录链路离线部分由 `smoke.mjs` 用注入的假启动器/假 CDP 覆盖，不依赖真实 Edge；真实 Edge 的 CDP page target 读取与清理在 `docs/FEASIBILITY.md` 第 2.2 节有 2026-12-14 实测记录。

## 2. 易用（It is usable）

| # | 体验点 | 实现 |
|---|---|---|
| B1 | 一条主线，六步到底 | 登录 → 选人 → 选收藏夹 → 选文章 → 选档 → 生成；每步只问一件事，条件不满足时下一步禁用并给出原因 |
| B2 | 登录 3 步、零 F12 | 未连接时主按钮「一键登录（打开窗口扫码）」→ 本机临时浏览器窗口里扫码/账密登录 → 自动校验保存并连上；粘贴 Cookie 与「从本机浏览器导入」折叠进「其他方式（手动粘贴 / 本机导入）」 |
| B3 | 别人也能看 | 输入用户名（如 `zhihu`）即可浏览**他人公开收藏夹**，与自己账号互不影响；只拉公开数据 |
| B4 | 选题不累 | 收藏夹行可直接勾整夹，也可点「展开条目」逐篇看标题+简介摘要并勾选（20 条一页、加载更多、全选本收藏夹/清空本收藏夹）；实时显示已选篇数与三档上限，超限直接提示 |
| B5 | 长短可选，成本可见 | 精简 / 正常 / 详尽三张卡，标注篇数上限与预计耗时（0.08–0.16 分钟/篇，启发式） |
| B6 | 长任务不占界面 | 后台任务 + 进度条（phase / done / total）+ 取消按钮；离开页面不丢，回来接着看 |
| B7 | 报错可自救 | 错误统一 `message + fix` 两行；`AUTH_REQUIRED` / `COOKIE_EXPIRED` / `RATE_LIMITED` / `USER_NOT_FOUND` / `APP_BOUND_ENCRYPTION` / `SIGNATURE_REQUIRED` 各有对应处置；一键登录另覆盖未找到 Edge/Chrome、启动失败、临时环境不可用、窗口被关闭、超时、取消、读不到 `z_c0`，都给出重试或改用粘贴的下一步 |
| B8 | 双语 | 中英 locale 键集合一致性由 `check-release.mjs`（递归展平比对）、`client-smoke.mjs`（含 `client.js` 内嵌字典三处一致）及 CI 的 locale parity 校验 |
| B9 | 报告能带走 | 页面内渲染 Markdown，同时落盘 `.md`；也可 `zhihu_digest {action:"reports"}` 列出、`report-file` 取回 |

## 3. 愿用（It is worth using）

这一档不看代码，看**产出物本身**。A7 的真实生成结果（内置 3 篇示例收藏，精简档）摘要：

- 标题给结论而不是给主题：**「把『读』换成『交』：结构、输出与时间块的三条操作线」**
- 开头一句把三篇合成一套办法，而不是逐篇复述
- 「值得记住的五条」每条带篇名出处，可回查
- 「先读这三篇」给出**阅读顺序和理由**（先止损 → 操作最具体 → 通用骨架），不是罗列
- 结尾「一个提醒」点出三篇共同的适用边界（都假定你能自主安排时间），不吹不藏
- 落款声明 AI 生成、观点归原作者、标注「推论」的部分属编辑判断

正常 / 详尽档在此之上换成六区块结构（知识地图 / 观点谱系 / 跨篇综合洞见 / 精读顺序 / 可执行清单 / 金句库）：同一批材料实测 1525 / 2360 / 2963 字符（精简 / 正常 / 详尽）；材料不足的区块会明确写「本篇材料不足以支撑此区块：<原因>」，而不是编造。

## 4. 已知限制（先说清楚）

1. **扫码登录分两条路线**：插件自己调知乎二维码接口（`/api/v4/account/qrcode` 匿名 404、需 `x-zse-96` 签名）不可行，也不做；但**本机真实浏览器登录窗口 + 手机扫码**是 v2.1 的主路径（通过本机 CDP 端口读取会话 Cookie，不逆向签名）。详见 `docs/FEASIBILITY.md`。
2. **必须已登录知乎（连看别人的公开收藏夹也一样）**：所有数据接口都要登录态 Cookie，匿名请求被拒——实测 2026-12-13 `/api/v4/members/zhihu` 与 `/api/v4/people/zhihu/collections` 均返回 `403`（此前记录是 401，知乎收紧了）。因此「连接」是必经第一步，未连接时插件直接说明原因并指路，不让用户撞一个 403。
3. **一键登录需要本机 Edge 或 Chrome**：两者都没有时明确提示，回退到「其他方式」粘贴 Cookie。
4. **Chrome ≥ 127 从本机浏览器导入无法自动解密**：Windows 上 Chrome 改为 App-Bound 加密，第三方读不到 Cookie；此时返回 `APP_BOUND_ENCRYPTION` 并引导改用一键登录窗口或粘贴，不静默失败。
5. **有速率限制**：请求间隔 ≥350ms、单次报告 ≤80 次请求；触发 403/429 返回 `RATE_LIMITED` 并给出重试秒数。
6. **任务状态在内存**：进程重启后历史任务丢失（报告文件在磁盘，不丢）。
7. **`SIGNATURE_REQUIRED` 目前是归类而非实测**：由 `classifyError` 在遇到签名类 403 时给出，尚未拿到真实响应样本。

## 5. 复现

在仓库根目录执行：

```powershell
# 1) 语法
Get-ChildItem -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }

# 2) 冒烟（离线，不需要真实浏览器/账号）
node scripts/smoke.mjs
node scripts/client-smoke.mjs

# 3) 发布物自检（发布目录内）
node scripts/check-release.mjs .

# 4) 真机自检（需要自己的真实 Cookie，只读不落盘）
node scripts/live-check.mjs --cookie "z_c0=...; d_c0=...; ..."
```

`live-check.mjs` 逐项打印：读取 Cookie（键数、是否含 `z_c0`）→ 登录态（昵称 + url_token）→ 我的收藏夹（个数、私密数、体积 Top 5）→ 收藏夹前 5 条 → 展开一篇全文；失败项直接给出处置建议。用它可以把「面板里列表是空的」精确定位到 Cookie 缺失 / 失效 / 频率限制 / 签名头。实测：无 Cookie 时退出码 2 并提示用法；伪造 Cookie 时真实请求知乎返回未登录，脚本归类为 `EXPIRED` 并给出「重新登录后复制」。

运行时验收（在 DSH 会话里）：

```text
zhihu_digest { action: "status" }
zhihu_digest { action: "report", demo: true, tier: "brief" }
```

## 6. v2.1 更新记录（2026-12-14）

需求规格见 `docs/V2.1-SPEC.md`，发布清单见 `docs/RELEASE-2.1.md`。

- 登录主路径改为「一键登录（打开窗口扫码）」，面板未连接状态不再以 F12 为唯一或首要指引；粘贴 Cookie / 本机导入折叠为「其他方式」。
- 新增 `lib/browser-login.js`（独立临时浏览器 profile + 本机 CDP 读取会话 Cookie）、`login/start|status|cancel` 路由与 `login_browser|login_status|login_cancel` 工具动作。
- 文案纠正：区分「插件自拼二维码接口不可行」与「本机真实浏览器登录窗口扫码可行」；更新 README（根 / 英文 / 中文）、`docs/DETAIL.md`、`docs/FEASIBILITY.md`、`docs/V2-CONTRACT.md`。
- 发布配套：新增 `SECURITY.md`、`CONTRIBUTING.md`、`.github/ISSUE_TEMPLATE/{bug_report,feature_request}.md`、`docs/RELEASE-2.1.md`；`package.json` 版本同步 2.1.0；`CHANGELOG.md` 增加 2.1.0 段；`scripts/sync-release.mjs` 同步新增文档；`scripts/check-release.mjs` 校验新增文件；重建 `dist-github.zip`。
- 复验命令：`node scripts/smoke.mjs`、`node scripts/client-smoke.mjs`（根目录）；`node scripts/check-release.mjs .`（`dist-github` 内）。

## 7. v2.2 更新记录（2026-12-14）

需求规格见内部文档 `docs/V2.2-SPEC.md`（不随发布包分发），发布清单见 `docs/RELEASE-2.2.md`。

本次新增「收藏夹内逐篇查看与勾选」：

- 面板：收藏夹行可展开/收起，按 20 条一页懒加载并支持「加载更多」翻到收藏夹末尾；每条显示标题、简介摘要（≤120 字纯文本）、类型、作者、点赞数；视频/正文过短/无正文的条目禁用并写明原因。
- 选择模型：整夹（`whole`）/逐篇（`itemKeys`）/未选三态；整夹与逐篇可混用；全选本收藏夹 / 清空本收藏夹；已选计数与档位上限超限警示；加载中/空/错误+重试；切换用户清空逐篇选择与缓存，手动刷新保留仍存在的整夹选择并清空逐篇选择。
- 契约：`GET /items` 支持 `offset`/`limit`（默认 60，钳制 1..100）并返回 `paging{hasMore,nextOffset,total}`；`POST /report` 支持 `collections:[{id,mode,itemKeys}]`，逐篇显式勾选优先、整夹补位、跨收藏夹去重、仅抓所选条目详情；旧字段兼容；新增 `INVALID_SELECTION`（HTTP 400）；`stats` 新增 `requested/used/ignored`。
- 工具：`zhihu_digest` 的 `items` 支持 `offset`，`report` 支持 `collections`。
- 三处 i18n（`client.js` 内嵌字典、`locale/zh.json`、`locale/en.json`）同步，各展平 222 键（ui 219 + meta 3）且一致；分隔符按语言本地化。

自动化证据（本机复跑）：

| 检查项 | 命令 | 结果 |
|---|---|---|
| 宿主侧冒烟 | `node scripts/smoke.mjs` | 88/88 passed（含 A1–A8 逐篇选择：分页、只抓所选、混合去重、逐篇优先与上限截断、旧契约兼容、选择校验、统计口径） |
| 前端冒烟 | `node scripts/client-smoke.mjs` | 98/98 passed（含 v2.2 文案键、三态选择、懒加载/加载更多、刷新/切用户清理、竞态回归） |
| 语法检查 | `node --check`（index/client/lib/scripts） | 全部通过 |
| 发布自检 | `node scripts/check-release.mjs .`（dist-github 内） | `✓ release package looks good` |

已知残留（发布说明需披露）：

1. **真机 UI 点选与真实 LLM 端到端未在本轮重跑**：A1–A8 均为离线自动化断言；真实账号下展开收藏夹点选并按逐篇选择生成报告，需要在交付前或发布说明中作为残留验证风险披露（不影响离线契约正确性）。
2. 极端「混合 + 超上限」场景下，因 cap 提前耗尽而跳过的整夹，其 `itemCount` 与已选显式 key / 其他整夹的估算重叠无法扣减，`requested/ignored` 可能有少量估算偏差（`used` 与 `ignored` 语义不受影响）。
3. 刷新列表失败且在途条目为首次加载时，重置后该条目面板可能短暂空白，收起再展开即可重试，不会卡死。

## 8. v2.3 更新记录（2026-12-14）

发布清单见 `docs/RELEASE-2.3.md`。本次新增「历史报告删除与清空」：

- 面板：历史报告区显示占用（份数 + 大小）、完整可滚动列表、每条「删除」按钮、顶部「清空全部」按钮；都带 `window.confirm` 二次确认；删除/清空后刷新列表与占用，正在查看的报告被删时正文视图清空；三处 i18n 各展平 229 键（ui 226 + meta 3）同步。
- 服务：`reportStorage()` 统计 `reports/` 下 `.md` 的份数与字节；`deleteReport(name)` 校验 basename + `.md` 后缀后 `fs.unlink`，返回 `{ ok, file, freedBytes }`；`clearReports()` 删除 `reports/` 下全部 `.md` 并返回 `{ ok, deleted, freedBytes }`，不动其他文件。
- 路由：`POST /report-delete`、`POST /reports-clear`（`confirm:true` 必须）；`GET /reports` 新增 `storage:{count,bytes}`。
- 工具：`zhihu_digest` 新增 `delete_report` / `clear_reports`（共 18 个动作），清空必须 `confirm:true`。

| 检查项 | 命令 | 结果 |
|---|---|---|
| 宿主侧冒烟 | `node scripts/smoke.mjs` | 90/90 passed（含 A8 删除/清空/路径穿越/统一错误体） |
| 前端冒烟 | `node scripts/client-smoke.mjs` | 103/103 passed（含删除/清空确认与占用展示、CSS 布局回归） |
| 真机验证 | 重载插件后 live 调用 `zhihu_digest` | `delete_report` 删除 `zhihu-brief-20261214-221007.md` 返回释放 2KB；磁盘文件已消失 |
| 真机界面 | 最大化 DSH 窗口打开「知乎收藏夹」 | 历史报告区显示「6 份 · 占用 47.2 KB」「清空全部」与每行「删除」按钮；列表可滚动，已删除项实时消失 |

## 9. v2.4 更新记录（2026-12-14）

发布清单见 `docs/RELEASE-2.4.md`。本次新增「引用具体文章提问（默认客观核验）」与「功能反馈渠道」：

- 面板：收藏夹逐篇条目右侧新增「引用」按钮，可点选 1–8 篇（重复点选/取消，超过 8 篇时禁用并提示）；新增「引用文章提问」卡片（引用列表可移除、问题输入、`verify`/`follow` 模式单选、提问按钮、回答 Markdown 渲染/复制/核验标签/失败提示）；新增「功能反馈」卡片（作者 H X（二十六画生）、知乎 ID `h-x-69-75`、主页链接、版本号、复制反馈模板、在知乎打开主页）。三处 i18n 同步（各 269 键：ui 266 + meta 3）。
- 服务/模块：新增 `lib/ask.js`（`askArticles`，默认两轮：起草 maxTokens 12000 → 对照所选原文核验改稿 maxTokens 12000；`follow` 单轮并保留来源与不确定性提示；最多 8 篇、问题 ≤4000 字），新增 `lib/feedback.js`（作者身份与反馈模板，不自动上传）。
- 路由：`POST /api/dsh-zhihu-digest/ask`（`question` / `itemKeys` ≤8 / `mode: verify|follow`，`demo: true` 用示例文章）、`GET /api/dsh-zhihu-digest/feedback`。
- 工具：`zhihu_digest` 新增 `ask` 与 `feedback`（共 20 个动作）；`ask` 的 `mode` 默认 `verify`。
- 报告写作规则新增第 7 条（不盲从单篇观点、区分事实/观点/推断并标注冲突与边界）与第 8 条（禁止编造方法与数据）；报告页脚更新为「基于原文的交叉核读，不等同于外部事实核查」。

| 检查项 | 命令 | 结果 |
|---|---|---|
| 宿主侧冒烟 | `node scripts/smoke.mjs` | 95/95 passed（含 v2.4 反馈信息与工具 `feedback`、`ask` 默认两轮核验、`ask` 的 `follow` 模式、空问题拒绝） |
| 前端冒烟 | `node scripts/client-smoke.mjs` | 103/103 passed |
| 真机验证 | 重载插件后 live 调用 `zhihu_digest action=ask demo=true` | 返回两轮核验 Markdown（结论 / 文章事实 / 文章观点 / 推断 / 存疑 / 可执行建议 / 引用文章） |

已知残留（发布说明需披露）：

1. 插件不做联网外部事实核查；`verify` 模式是对所选原文的交叉核验，不能保证原文本身为真。
2. 真机面板上的「引用文章提问」与「反馈卡片」点选 UI 与真实模型端到端需在重载后由截图确认（本机重载后经 tool 调用验证了 `ask`）。

## 10. v2.5 更新记录（2026-12-14）

发布清单见 `docs/RELEASE-2.5.md`。本次新增一条不可修改的内容安全底层逻辑：

- 新增 `lib/policy.js`：冻结常量 `POLICY`（`immutable:true`）、`POLICY_RULES`、`scanPolicy`（五类页面关键词初筛）、`assertPolicyCompliant`（关键词初筛 + 模型合规审核）、`PolicyBlockedError`（`POLICY_BLOCKED`）。审核结果非合规、立场 `violation`/`uncertain`、结果无法解析均按 fail-closed 拦截。
- 报告流水线：`lib/report.js` 在进入写作前调用 `assertPolicyCompliant`，并将 `POLICY_RULES` 前置到系统提示词；被拦截时不产生报告文件、不进入后续阶段。
- 引用问答：`lib/ask.js` 在起草前对所选原文与问题调用同一审核，并将 `POLICY_RULES` 前置到提示词。
- 错误面：`routes` 对 `POLICY_BLOCKED` 返回 HTTP 403；`service`、`auth`、`zhihu`、`tool` 同步错误码与说明。
- 工具描述明确该底层逻辑不可修改、不可绕过。

| 检查项 | 命令 | 结果 |
|---|---|---|
| 宿主侧冒烟 | `node scripts/smoke.mjs` | 105/105 passed（含 v2.5 冻结常量、关键词初筛不调模型、问答/报告拦截、立场 violation/uncertain/非 JSON fail-closed、提示词前置） |
| 前端冒烟 | `node scripts/client-smoke.mjs` | 103/103 passed |
| 真机验证 | 重载插件后 live 调用 `zhihu_digest action=ask` | 危险问题被关键词初筛直接拦截，返回「内容合规审核未通过，已终止分析与生成：命中禁止类别：涉恐、涉诈骗」，未调用模型；合规 demo 提问（mode=verify）审核通过并返回两轮核验回答 |

## 11. v2.6 更新记录（2026-12-28）

发布清单见 `docs/RELEASE-2.6.md`。本次新增「读取关注的专栏」及相关选择、报告和引用问答能力：

- 面板：新增「选择专栏（关注 / 收藏）」区域：本人的关注专栏（20 条一页懒加载，最多 200 个）与本机收藏的专栏链接（`prefs.json` 的 `savedColumns`，按链接/`c_xxx`/纯数字 id 保存，标注「本机收藏」，可移除）；专栏可整列勾选或展开按 20 条一页逐篇勾选、全选本专栏/清空/加载更多；与收藏夹混选，展开条目同样可「引用」加入引用问答。切换用户清空逐篇/专栏选择，刷新保留仍存在的整夹/整列并清空逐篇选择；专栏列表缓存 5 分钟，「刷新」绕过。
- 服务/数据层：`lib/zhihu.js` 新增关注专栏、专栏条目、他人公开专栏读取与 `mapColumn`、`parseColumnInput`；`lib/service.js` 新增 `listColumns`（本人含本机收藏链接；他人只读公开关注专栏）、专栏条目分页与报告选择解析（`columns`，兼容 `columnIds`/`columnId`）。
- 路由与工具：`GET /columns`、`GET /column-items`（`/api/dsh-zhihu-digest/` 前缀）；`POST /report` 接受 `columns`；`zhihu_digest` 新增 `columns`、`column_items`（共 22 个动作），`report` 支持 `columns`。
- 修复：专栏条目接口 `data` 行直接是内容对象（不是 `row.content`）导致解析为空的问题；纯数字专栏 id 与 `/column/<id>` 链接的解析/URL 规范化；专栏面板被截断/缺失的 locale 文案（zh/en 展平各 288 键一致：ui 各 285 + meta 各 3）。
- 兼容性：`package.json` 与 `dist-github/package.json` 的 `engines.dsh` 升至 `^0.4.0-rc.1`（DSH `0.4.0-rc.1`），版本号 2.6.0。
- 文档与发布：更新 README（根/英文/中文）、CHANGELOG、SECURITY、DETAIL、V2-CONTRACT、PUBLISH-TO-MARKET；新增 `docs/RELEASE-2.6.md`，并纳入 `scripts/sync-release.mjs` 与 `scripts/check-release.mjs` 文件清单。

| 检查项 | 命令 | 结果 |
|---|---|---|
| 宿主侧冒烟 | `node scripts/smoke.mjs` | 109/109 passed（含 `columns`、`column_items` 动作与 `report` 的 `columns` 选择） |
| 前端冒烟 | `node scripts/client-smoke.mjs` | 103/103 passed（含专栏面板文案与选择逻辑） |
| 语法检查 | `node --check`（index / client / lib 各文件 / scripts） | 全通过 |
| 三处 i18n | 统计 `locale` 键数 | zh/en 展平各 288 键（ui 285 + meta 3），键集合一致 |
| 发布包校验 | 在 `dist-github` 执行 `node scripts/check-release.mjs .` | 通过：`scanned 52 files`、`version 2.6.0`、`locale 288 keys`、`screenshots 2 images`、`✓ release package looks good`（退出码 0） |
| 真机验证（DSH 0.4.0-rc.1） | `plugin_manager` 移除并重新安装本地 bundle 后，调用 `zhihu_digest` | 插件 2.6.0 成功加载，工具出现在运行态；`status` 返回已连接账号；`columns` 返回 4 个关注专栏；`column_items` 返回专栏条目（`c_1877792272659144704` 共 129 条、`c_44867584` 共 49 条）；面板显示「插件版本：2.6.0」与「先勾选至少一个收藏夹或专栏」 |

已知残留（发布说明需披露）：

1. 已在 DSH `0.4.0-rc.1` 真机验证插件加载、关注专栏列表与专栏条目读取；未重跑真实 LLM 的专栏报告/引用问答端到端（离线冒烟已覆盖 `report.columns` 与引用问答参数路径）。
2. 知乎接口不提供「收藏的专栏」清单；本机收藏的专栏链接由面板输入框手动粘贴并保存在 `prefs.json`，不会自动从收藏文章元数据生成，也不会在知乎上关注/取关专栏。
