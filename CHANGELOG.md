# CHANGELOG

## 2.6.0

- 新增：**读取关注的专栏** —— 面板新增「选择专栏（关注 / 收藏）」：连接自己账号后列出关注的专栏（每页 20 条懒加载，最多 200 个）；切到他人主页时只列对方公开关注的专栏；`GET /columns` 支持 `token` 与 `refresh=1`，列表缓存 5 分钟。对应工具动作 `columns`。
- 新增：**本机收藏专栏链接**（不是知乎的收藏接口）——粘贴专栏首页链接、`c_xxx` 或纯数字 id 可「收藏专栏」，保存在本机 `prefs.json` 的 `savedColumns`，下次自动列出并标注「本机收藏」，可移除。知乎接口不提供「收藏的专栏」清单，插件也不会在知乎上关注/取关专栏；支持从收藏文章或专栏页复制的链接。
- 新增：**专栏文章选择** —— 专栏可整列勾选，或展开按 20 条一页逐篇查看标题、简介、类型、作者与点赞并勾选；支持全选本专栏、清空、加载更多；视频或无正文条目禁用并说明原因。专栏与收藏夹可混选，统一档位上限与去重；切换用户清空选择，刷新保留仍存在的整列选择并清空逐篇选择。对应工具动作 `column_items`。
- 新增：**报告与引用问答支持专栏** —— `POST /report` 接受 `columns: [{ id, mode: "whole"|"items", itemKeys }]`（兼容 `columnIds`/`columnId`），与 `collections` 共用上限、去重、失败统计与 `stats.ignored`，报告元数据记录所选专栏；展开的专栏条目同样有「引用」按钮，可加入 1–8 篇的引用问答。
- 新增：数据层 `lib/zhihu.js` 增加 `listFollowingColumns`、`listColumnItems`、`mapColumn`、`parseColumnInput`，以及供他人主页使用的 `listUserColumns`/`listUserColumnItems`；路由增加 `GET /columns`、`GET /column-items`；工具 `zhihu_digest` 增加 `columns`、`column_items` 动作（共 22 个动作），`report` 支持 `columns`。
- 修复：专栏接口解析 —— 专栏条目列表的 `data` 行本身是内容对象而非 `row.content` 包装，改为直接规范化；修复纯数字专栏 id 与 `/column/<id>` 链接的识别及专栏 URL 规范化（`c_` 前缀与数字 id 分别生成 `zhuanlan.zhihu.com/c_…` / `zhuanlan.zhihu.com/column/…`）。
- 修复：专栏面板部分 locale 文案被截断/不完整，补齐 `columns.*` 文案并保持 zh/en 一致（ui 各 285 键）。
- 兼容性：DSH 兼容要求升至 `^0.4.0-rc.1`（DSH 0.4.0-rc.1），`package.json` 与 `dist-github/package.json` 的 `engines.dsh` 已同步。
- 测试：`scripts/smoke.mjs` 109/109 通过、`scripts/client-smoke.mjs` 103/103 通过、`node --check` 通过；locale zh/en 展平各 288 键一致（ui 285 + meta 3）。v2.1–v2.5 的一键登录、逐篇挑选、历史报告清理、引用问答、反馈与不可修改的内容安全审核保持不变。
- 文档与发布：新增 `docs/RELEASE-2.6.md`；更新 README（根 / 英文 / 中文）、`SECURITY.md`、`docs/DETAIL.md`、`docs/QA.md`、`docs/V2-CONTRACT.md`、`docs/PUBLISH-TO-MARKET.md`；`scripts/sync-release.mjs` 与 `scripts/check-release.mjs` 纳入 `docs/RELEASE-2.6.md`；版本同步 2.6.0，重建 `dist-github.zip`。

## 2.5.0

- 新增：**不可修改的内容安全底层逻辑**（`lib/policy.js`）——冻结常量 `POLICY` 明确：所做总结不得用于助长反社会、涉恐怖主义、涉暴、涉国家分裂等反动内容，不得生成可能用于诈骗的内容；涉及相关文章或问题时必须立即终止分析、停止生成；生成报告/回答前检验政治立场，不得与中国共产党的大政方针或社会主义核心价值观相悖。没有任何开关、参数或提示词可以修改、关闭或绕过。
- 新增：报告与引用问答生成前的强制审核 —— 先用页面关键词做确定性初筛（命中即不调模型直接拦截），再由模型做合规审核（`allowed` / `politicalStance: compliant|violation|uncertain` / `categories`）。任何不通过、立场非合规、审核结果无法解析或调用失败均 fail-closed，抛出 `PolicyBlockedError`（错误码 `POLICY_BLOCKED`，HTTP 403），不进入写作、不产生报告文件。
- 改进：`lib/report.js` 与 `lib/ask.js` 把 `POLICY_RULES` 前置写入系统提示词；`routes` / `service` / `auth` / `zhihu` / `tool` 统一 `POLICY_BLOCKED` 错误码与说明；工具描述标注底层逻辑不可修改。
- 测试：`scripts/smoke.mjs` 新增 v2.5 用例（冻结常量文案、关键词初筛不调模型、问答/报告拦截、立场 violation/uncertain/非 JSON fail-closed、提示词前置），105/105 通过；`scripts/client-smoke.mjs` 103/103 通过；真机验证危险问题返回 `POLICY_BLOCKED`、合规 demo 提问正常应答。
- 文档与发布：新增 `docs/RELEASE-2.5.md`；更新 README（根 / 英文 / 中文）、`SECURITY.md`、`docs/DETAIL.md`、`docs/QA.md`、`docs/V2-CONTRACT.md`；版本同步 2.5.0，重建 `dist-github.zip`。

## 2.4.0

- 新增：**引用具体文章提问**——面板收藏夹逐篇列表每条右侧有「引用」按钮，可点选 1–8 篇，在「引用文章提问」卡片中写问题并提问；默认「客观核验」模式做两轮（先起草，再对照所选原文核验改稿），区分文章事实 / 文章观点 / 推断建议 / 存疑，不盲从作者思路；只有用户明确选择才「按文章思路回答」。插件不联网做外部事实核查，回答会标注依据与不确定性。
- 新增：HTTP 路由 `POST /api/dsh-zhihu-digest/ask`（`question` / `itemKeys` ≤8 / `mode: verify|follow`，`demo` 可试跑）、`GET /api/dsh-zhihu-digest/feedback`；工具动作 `ask` 与 `feedback`（`zhihu_digest` 共 20 个动作）。
- 新增：**功能反馈渠道**——面板底部「功能反馈」卡片展示作者 H X（二十六画生）、知乎 ID `h-x-69-75`、主页 `https://www.zhihu.com/people/h-x-69-75`，支持一键复制反馈模板；只在本机生成文本或打开链接，不自动上传。
- 新增模块 `lib/ask.js`（引用问答两轮提示词与流程）、`lib/feedback.js`（作者身份与模板）。
- 改进：`lib/report.js` 的写作规则补充「不盲从观点、标注推断、指出冲突与边界」；报告页脚明确报告是基于原文的交叉核读，不等同外部事实核查。
- 测试：`scripts/smoke.mjs` 新增 v2.4 用例（反馈信息与工具 `feedback`、引用问答默认两轮核验、工具 `ask` 的 `follow` 模式、空问题拒绝），95/95 通过；`scripts/client-smoke.mjs` 103/103 通过；真机重载后调用 `ask`（demo）成功返回两轮核验回答。
- 文档与发布：新增 `docs/RELEASE-2.4.md`；更新 README（根 / 英文 / 中文）、`docs/QA.md`、`docs/DETAIL.md`、`docs/V2-CONTRACT.md`；版本同步 2.4.0，重建 `dist-github.zip`。

## 2.3.0

- 新增：**历史报告可清理**——面板「历史报告」区显示当前占用（份数与磁盘大小）；每条报告可点「删除」（`window.confirm` 二次确认），删除时同时删除磁盘上的 `.md` 文件与列表记录，并提示释放的空间；新增「清空全部」删除 `reports/` 下所有 `.md` 报告。只删记录不删文件的问题因此不存在。
- 新增：HTTP 路由 `POST /api/dsh-zhihu-digest/report-delete`（`{ file }` 或 query）、`POST /api/dsh-zhihu-digest/reports-clear`（需 `confirm:true`）；`GET /reports` 返回新增 `storage:{count,bytes}`。
- 新增：工具动作 `delete_report`（`reportName`）与 `clear_reports`（`confirm:true`），`zhihu_digest` 共 18 个动作。
- 安全：只允许删除 `reports/` 目录下的 `.md` 文件（basename 校验，路径穿越被拒绝），清空全部不删除该目录中的其他文件。
- 面板：历史报告列表改为可滚动完整列表，新增每条删除按钮、清空全部按钮与占用展示；删除/清空后列表与占用立即刷新，正在查看的报告被删时正文视图同步清空。三处 i18n（`client.js` 内嵌字典 / `locale/zh.json` / `locale/en.json`）同步（各展平 229 键：ui 226 + meta 3）。
- 测试：`scripts/smoke.mjs` 新增 A8 删除/清空用例（路由统计、逐条删除删磁盘文件、工具删除、清空需确认、路径穿越拒绝、删不存在文件统一错误体），90/90 通过；`scripts/client-smoke.mjs` 新增删除/清空确认与占用展示断言，103/103 通过。真机重载插件后调用 `delete_report` 删除一份报告并确认磁盘文件消失。
- 文档与发布：新增 `docs/RELEASE-2.3.md`；更新 `docs/DETAIL.md`、`docs/V2-CONTRACT.md`、README（根 / 英文 / 中文）；版本同步 2.3.0，重建 `dist-github.zip`。

## 2.2.1

- 修复：侧边栏插件页进入后收藏夹列表全部塌缩为不可点击的细条。原因是插件根容器是 DSH 主面板（定高纵向 flex 容器）的 flex 子项，内容变长后被压缩，列表内带 `overflow:hidden` 的收藏夹行随之收缩；现在根容器自身撑满主面板并内部滚动（`height:100%; flex:1 1 auto; overflow-y:auto`），根子项与列表行禁止 `flex-shrink`。
- 测试：`scripts/client-smoke.mjs` 新增两条 CSS 布局回归断言（100/100 通过）；真机重启插件并用实际 DSH 窗口截图确认收藏夹行与逐篇条目正常显示、可勾选。

## 2.2.0

- 新增：**收藏夹内逐篇查看与勾选**——在面板里展开任意收藏夹，按 20 条一页懒加载「加载更多」，逐条看到标题、简介摘要（≤120 字纯文本）、类型、作者与点赞数；可勾选具体文章或整夹，整夹与逐篇可混用，也能一直翻到收藏夹末尾。
- 新增：报告请求的 `collections: [{ id, mode: 'whole' | 'items', itemKeys }]` 契约——显式逐篇勾选优先读、整夹按顺序补足剩余上限、同一篇跨收藏夹全局去重、逐篇模式只抓所选条目正文（不抓同夹其他条目）；旧 `collectionIds` / `collectionId` / `itemKeys` / `articleIds` 保留兼容。
- 新增：`GET /api/dsh-zhihu-digest/items` 支持 `offset` 翻页并返回 `paging{hasMore,nextOffset,total}`（`limit` 默认 60、钳制 1..100）；条目新增 `readable` / `unreadableReason`；工具 `zhihu_digest` 的 `items` 支持 `offset`、`report` 支持 `collections`。
- 修复：逐篇选择请求的 `key` 解析（`KEY_PATTERN` 缺少捕获组导致请求 `/answers/undefined` 的真实 bug）。
- 改进：统计口径——`stats.requested` 为去重后的估算总数，`stats.ignored` 只计因档位上限被截断的篇数（`used + ignored` 与去重后请求量自洽，失败数单列）；新增 `INVALID_SELECTION` 错误码（HTTP 400）。
- 改进：面板计数与档位上限提示（`已选 N 篇，超出「某档」上限…`）、展开/空/错误+重试、加载中状态；切换用户清空逐篇选择与缓存，手动刷新保留仍存在的整夹选择并清空逐篇选择；三处 i18n（`client.js` 内嵌字典 / `locale/zh.json` / `locale/en.json`）同步，错误分隔符按语言本地化。
- 测试：`scripts/smoke.mjs` 新增 A1–A8 逐篇选择回归（分页、只抓所选、混合去重、逐篇优先与上限截断、旧契约兼容、选择校验、统计口径），`scripts/client-smoke.mjs` 新增前端选择模型与文案检查；复验结果 smoke 88/88、client-smoke 98/98。
- 文档与发布：新增 `docs/RELEASE-2.2.md`（发布清单与上传步骤）；更新 `README.md` / `README.zh-CN.md` / `docs/QA.md` / `docs/DETAIL.md`；版本同步 2.2.0，重建 `dist-github.zip`。

## 2.1.0

- 新增：**一键登录（打开窗口扫码）**——面板主按钮会在本机用独立临时浏览器配置打开知乎登录页，窗口里用手机扫码或账号密码登录后自动校验、保存并连接，全程无需 F12、复制或粘贴（`lib/browser-login.js`，通过本机 CDP 调试端口只读会话 Cookie）。
- 新增：登录相关路由 `POST /api/dsh-zhihu-digest/login/start`、`GET /api/dsh-zhihu-digest/login/status`、`POST /api/dsh-zhihu-digest/login/cancel` 与工具动作 `login_browser` / `login_status` / `login_cancel`。
- 改进：粘贴 Cookie 与「从本机浏览器导入」折叠为面板中的**「其他方式（手动粘贴 / 本机导入）」**，仅作备选；面板文案移除 F12 前置要求。
- 改进：登录窗口失败、取消、关闭、超时、读不到 `z_c0` 均给出人话提示与下一步；临时浏览器配置在成功/失败/取消/超时后清理。
- 纠正：区分「插件自己调二维码接口不可行」与「本机真实浏览器登录窗口扫码可行（通过 CDP 读取会话）」，更新 README、可行性记录与验收文档。
- 源码/文档/测试：支持浏览器登录状态机的离线测试（注入假启动器/假 CDP）；新增 `SECURITY.md`、`CONTRIBUTING.md`、Issue 模板与 `docs/RELEASE-2.1.md`；版本号同步为 2.1.0，重建 `dist-github.zip`。

## 2.0.1

- 改进：`connect` / `verify` 现在接受用户随手粘贴的任意格式——整段 Cookie 头、带 `Cookie:` 前缀的行、DevTools「复制为 cURL」整段命令、F12 表格 Ctrl+A 复制的多行（Name<TAB>Value）、JSON 对象、以及只贴 `z_c0` 的值，都会自动清洗成 Cookie 头。
- 改进：缺 `z_c0` 时报错会写明「识别成什么格式、只找到哪些 cookie」，并给出三种复制办法；面板粘贴框下方另加「不知道从哪复制？三种办法」折叠说明。

## 2.0.0

- 新增：输入用户名/主页链接，浏览**任意用户**的公开收藏夹（不再限本人）。
- 新增：`lib/auth.js` 登录来源抽象（粘贴 Cookie / 本机浏览器导入），统一错误分类 6 码。
- 新增：二维码登录可行性说明（知乎登录接口需 `x-zse-96` 签名，匿名 qrcode 接口 404），UI 内给出人话解释。
- 升级：三档报告改为六固定区块（知识地图 / 观点谱系 / 跨篇洞见 / 精读顺序 / 可执行清单 / 金句库），两阶段生成（要点卡 → 跨篇综合）。
- 升级：面板改为六步流程（连接 → 选人 → 选夹 → 选档 → 进度 → 报告）。
- 新增：报告任务可取消；进度分阶段（抓取 / 要点卡 / 跨篇综合 / 成稿）。
- 新增：`dist-github` 发布物与 `scripts/check-release.mjs` 自检、GitHub Actions CI。
- 新增：`scripts/live-check.mjs` —— 30 秒真机自检（账号 → 收藏夹 → 正文逐项打印通过/失败与处置建议），第一次连接时先用它定位问题。
- 修正：**所有接口都需要登录态**。实测 2026-12-13 匿名请求 `/api/v4/members/*` 与 `/api/v4/people/*/collections` 均返回 `403`，因此「看别人的公开收藏夹」也要先连接自己的 Cookie；未连接时的报错改为直接说明这一点并给下一步，不再抛泛化的 403。
- 改进：浏览器导入改为**逐个浏览器尝试**（Edge 被占用时自动试 Chrome），全部失败时按「最该先处理」的原因给结论，并列出试过哪些浏览器、各自卡在哪。
- 修复：brief 档从正则截取改为结构化 JSON，避免区块丢失。

## 1.0.0

- 首个可用版本：本人收藏夹、三档报告、Markdown 落盘、`zhihu_digest` 工具。
