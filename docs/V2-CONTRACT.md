# v2 契约（前后端对齐的唯一依据）

> 本文件是 v2 实现的接口契约。任何实现必须严格按此对齐；改动须先改本文件。
>
> **v2.1 更新（2026-12-14）**：登录主路径改为「一键登录（打开窗口扫码）」——由插件用独立临时浏览器配置打开知乎真实登录页，通过本机 CDP 读取会话 Cookie，扫码/账密登录后自动连接；粘贴 Cookie 与本机导入降级为「其他方式」。规格以 `docs/V2.1-SPEC.md` 为准，本文件中被 v2.1 取代的「二维码不做/粘贴为主」「工具与路由清单」「前端连接步骤」等描述按 v2.1 规格执行。扫码分两条路线：插件自拼知乎二维码接口（`/api/v4/account/qrcode` 匿名 404、需 `x-zse-96` 签名）不可行；本机真实浏览器登录窗口 + 手机扫码可行（经 CDP 读取会话），不逆向签名。

## 1. 目标（用户原话要点）

- 输入用户名 → 选该用户 → 点选其**任意公开收藏夹** → 交 AI 分析。
- 连接自己账号（v2.1 起）：**一键登录（打开窗口扫码）为主**——在独立临时浏览器配置里打开 `https://www.zhihu.com/signin`，用户扫码或用账号密码登录，插件经本机 CDP 读取会话 Cookie 并自动校验保存；粘贴 Cookie 与本机浏览器导入折叠为「其他方式」。不做的是「插件自拼知乎二维码接口」：该接口需 `x-zse-96` 签名，匿名调用 `/api/v4/account/qrcode` 全 404——但这不代表不能扫码，真实浏览器窗口里的扫码是可行的。
- 「不光是要读，而是要做好分析，最大化用户的收获」：报告必须有 6 个硬区块。
- 交付前验证「可用、易用、愿用」，并产出可直接 push 到 GitHub 的文件组。

## 2. 数据层：`lib/zhihu.js`

已有：`me()`、`listCollections()`、`listCollectionItems(id)`、`hydrate(item)`、`fetchDetail(item)`、`normalizeItem(content,{html})`。

新增（签名固定）：

```js
// 解析用户名/主页链接 → { token, name, headline, url, avatarUrl, answerCount, articleCount }
// 支持输入: "zhihu"、"https://www.zhihu.com/people/zhihu"、"zhihu.com/people/zhihu/collections"
// 失败抛 ZhihuError('USER_NOT_FOUND' | 'AUTH_REQUIRED' | 'RATE_LIMITED' | 'UPSTREAM')
export async function resolveUser(input)

// 任意用户的公开收藏夹列表 → [{ id, title, itemCount, description, updatedAt, url }]
// 匿名可读与否由 lib/auth.js 的 probe 决定；401/403 抛 AUTH_REQUIRED
export async function listUserCollections(token, { limit = 50 })

// 任意用户某公开收藏夹内的条目（分页拉全，上限由调用方给）
export async function listUserCollectionItems(token, collectionId, { limit = 60 })

// 单条内容的正文与元信息（复用现有实现）
export async function fetchItemContent(item)
```

约束：
- 所有请求带 `Cookie`（若已连接）、`x-api-version: 3.0.91`、`User-Agent`；无 Cookie 时也发，401 归一化为 `AUTH_REQUIRED`。
- 限速：连续请求间隔 ≥ 350ms，单次运行最多 80 次请求；命中 429/403 时抛 `RATE_LIMITED` 并附 `retryAfter`。
- 返回结构中的时间统一 ISO 字符串；数字做 `Number()` 兜底，`null` 安全。

## 3. 认证层：`lib/auth.js`（新文件）

```js
export const LOGIN_SOURCES = ['cookie', 'browser'] // v2.1 一键登录（browser-login）走独立路由 /login/start|status|cancel 与工具 action login_browser，不在该字段内；插件自拼二维码接口仍不可行

// 校验一份 cookie 是否有效 → { ok:true, user:{token,name,avatarUrl} } | { ok:false, reason:'EXPIRED'|'INVALID'|'NETWORK', message }
export async function verifyCookie(cookie)

// 尽力从本机 Chrome/Edge 读取知乎域 cookie（只读、失败返回 { ok:false, reason }）
// 已知限制：Chrome >= 127 的 app-bound 加密无法解密 → 必须优雅失败并提示改用粘贴
export async function importFromBrowser()

// 统一错误分类
export function classifyError(err) // → { code, message, fix }  code ∈ AUTH_REQUIRED|COOKIE_EXPIRED|RATE_LIMITED|USER_NOT_FOUND|UPSTREAM|SIGNATURE_REQUIRED
```

`SIGNATURE_REQUIRED` 用于插件侧直接调用知乎数据/二维码接口时遇到签名校验的场景，`fix` 文案说明「知乎接口需 x-zse-96 签名，插件侧不逆向；登录请用一键登录窗口（扫码/账密）」。「不支持扫码登录」的说法自 v2.1 起作废——真实浏览器窗口登录不需要插件逆向签名。

## 4. 分析层：`lib/report.js`

三档 `tier ∈ {brief, normal, deep}`，对应 `精简 / 正常 / 详尽`。

报告结构（三档都有，深档放大）：

```
# 标题（收藏夹名 · 报告）
> 一句导读（这批收藏在讲什么、值不值得读）

## 一、知识地图        ← 主题聚成 3~7 个簇，每簇：名称 / 覆盖篇数 / 一句话主旨 / 代表篇
## 二、观点谱系        ← 对立或互补的观点分组，标注「A 方 vs B 方」，指出争议点
## 三、跨篇综合洞见    ← 单篇读不出来的结论（≥3 条，深档 ≥6 条），每条注明依据哪几篇
## 四、精读顺序        ← 分「必读/选读/可跳过」三档 + 建议阅读时长
## 五、可执行清单      ← 可直接照做的动作（≥3 条，深档 ≥8 条），每条一行
## 六、金句库          ← 原文摘录（带出处标题），brief 3 条 / normal 5 条 / deep 10 条
```

实现约束：
- 单篇先做一次「要点卡」压缩（标题/核心论点/关键论据/可执行点/金句），再对要点卡做跨篇综合（两阶段，避免长文爆窗）。
- 输出必须来自模型 JSON（`parseJsonLoose` 兜底），禁止用正则截 Markdown 段落。
- 每区块缺失要显式写「本篇材料不足以支撑此区块：<原因>」，**不许空着交差**。
- 返回 `{ markdown, tier, stats:{ articles, tokensApprox, elapsedMs }, sections:{...} }`。

## 5. 服务层：`lib/service.js`

```js
startReport({ tier, cookie?, userToken?, collectionId?, collectionIds?, articleIds?, collections?, limit?, jobId })
```
- `userToken` + `collectionId` 支持任意用户；缺省时用本人收藏夹。
- `collections`（v2.2）：`[{ id, mode: 'whole'|'items', itemKeys? }]`，逐篇显式勾选优先读、整夹补位、跨收藏夹去重；旧字段保留兼容（同时传时以 `collections` 为准）。
- 后台作业：`jobId` 可查进度 `{ phase, done, total, message }`。
- 取消：`cancelJob(jobId)`。

## 6. HTTP 路由：`index.js`（前缀 `/api/dsh-zhihu-digest`）

| 方法 | 路径 | 入参 | 出参 |
|---|---|---|---|
| GET | `/status` | — | `{ connected, user, cookieSet, loginSources, tiers, model }` |
| POST | `/login/start` | — | 启动本机真实浏览器登录窗口（独立临时 profile），返回会话状态；并发调用有明确错误 |
| GET | `/login/status` | — | 登录状态（等待/成功/失败/取消/超时），成功后已校验保存凭据，不返回 Cookie 明文 |
| POST | `/login/cancel` | — | 取消等待并清理临时浏览器 profile/进程 |
| POST | `/connect` | `{ cookie }` | `{ ok, user }` 或 `{ ok:false, error:{code,message,fix} }` |
| POST | `/connect/browser` | — | `{ ok, user }` 或 `{ ok:false, error:{...} }` |
| POST | `/disconnect` | — | `{ ok:true }` |
| GET | `/user?token=zhihu` | query | `{ ok, user }` |
| GET | `/collections?token=zhihu` | query | `{ ok, collections:[...] }`（token 缺省=本人） |
| GET | `/items?token=&collectionId=&offset=&limit=` | query | `{ ok, items:[...], paging:{hasMore,nextOffset,total} }`（v2.2：`limit` 默认 60、钳制 1..100） |
| POST | `/report` | `{ tier, userToken?, collectionId?, collectionIds?, articleIds?, collections?, limit? }` | `{ ok, jobId }`（v2.2 新契约 `collections`；非法选择返回 400 `INVALID_SELECTION`） |
| GET | `/job?id=` | query | `{ ok, job:{ status, phase, done, total, message, result?:{markdown,path,stats}, error? } }` |
| POST | `/cancel` | `{ jobId }` | `{ ok }` |
| GET | `/reports` | — | `{ ok, reports:[{file,title,tier,createdAt}], storage:{count,bytes} }` |
| GET | `/report-file?file=` | query | `{ ok, markdown }` |
| POST | `/report-delete` | `{ file }`（或 `?file=`） | `{ ok, file, freedBytes }`；删除磁盘文件，文件名必须是 `reports/` 下的 `.md` 文件 |
| POST | `/reports-clear` | `{ confirm:true }`（或 `?confirm=1`） | `{ ok, deleted, freedBytes }`；清空 `reports/` 下全部 `.md` 文件 |
| GET/POST | `/prefs` | — | `{ ok, prefs }`（tier/lastUser 记忆） |
| GET | `/health` | — | `{ ok:true, version }` |

统一错误体：`{ ok:false, error:{ code, message, fix } }`，HTTP 200/4xx 都返回 JSON，前端只认 `error.code`。

## 7. 工具：`zhihu_digest`（Agent 用）

action 扩展为（v2.1/v2.2/v2.3）：`status | login_browser | login_status | login_cancel | connect | browser_import | disconnect | user | collections | items | report | job | cancel | reports | read_report | delete_report | clear_reports | prefs`。`login_browser` 打开本机登录窗口，`login_status` 轮询，`login_cancel` 取消清理。`items` 支持 `offset` 并返回 `paging`；`report` 支持 `collections`；`delete_report` 传 `reportName`，会删除对应磁盘文件；`clear_reports` 必须传 `confirm:true`。
- `connect` 需要 `cookie`；`user`/`collections` 需要 `token`；`report` 需要 `tier`，可选 `token`+`collectionId`。
- 返回文本必须是人话摘要 + 关键字段（不要 dump 原始 JSON）。

## 8. 前端：`client.js`

页面流程（单面板，步骤条）：

1. **连接**（v2.1）：状态卡（未连/已连）→ 主按钮「一键登录（打开窗口扫码）」→ 独立临时浏览器窗口打开知乎登录页，扫码或账密登录，自动校验保存并连上；等待中显示状态与「取消」；「其他方式（手动粘贴 / 本机导入）」折叠块内含粘贴 Cookie 与本机浏览器导入。不再展示“为什么不能扫码”这种旧说法。
2. **选人**：输入框（用户名或主页链接）→「解析」→ 用户卡（头像/昵称/一句话/收藏夹数）。
3. **选夹**：多选列表（标题/条目数/更新时间），支持「全选可见」「只选前 N」；已连本人时默认显示我的收藏夹。
4. **选档**：三档卡片（精简≈1 屏 / 正常≈3-5 屏 / 详尽≈8+ 屏），显示预计耗时与篇数。
5. **进度**：阶段条（抓取/要点卡/跨篇综合/成稿）+ 计数 + 取消。
6. **报告**：Markdown 渲染 + 复制 + 打开报告目录；历史报告区显示占用（份数/大小），支持逐条删除与清空全部（均需 `window.confirm` 确认，删除后刷新列表并显示释放空间）；失败显示 `error.fix`。

交互约束：所有异步按钮 loading 态；错误一律 `error.message + error.fix` 两行；不做悬浮窗（用 `slots` 已注册的面板位置）。

## 9. 验收（交付前必须给出证据）

- **可用**：`node scripts/smoke.mjs`（含 v2 新增用例与浏览器登录状态机）全绿；`node scripts/client-smoke.mjs` 全绿；真机 GUI 走通「一键登录窗口扫码/账密 → 解析用户 → 选夹 → 出报告」，粘贴 Cookie 作为「其他方式」亦可用。
- **易用**：步骤条 5 步内可完成任务；任何失败信息含「下一步怎么办」；无裸 JSON、无英文报错。
- **愿用**：用真实收藏夹跑一份 `deep` 报告，抽查 6 区块齐全、洞见有依据标注、精读顺序可执行。
- 记录到 `docs/QA.md`，含命令、输出摘要、截图路径（如有）。

## 10. GitHub 发布物：`dist-github/`

```
dist-github/
  README.md            # 介绍/安装/截图/限制/路线图（v2.1：一键登录窗口扫码、零 F12；扫码两条路线说明）
  README.zh-CN.md      # 中文主 README
  LICENSE              # MIT，作者 NanmiCoder 之外加上本插件作者
  package.json         # name dsh-zhihu-digest, version 2.4.0, main index.js, dsh.client 元数据
  .gitignore
  .github/workflows/ci.yml   # node 22/24: 语法检查 + 两个 smoke
  .github/ISSUE_TEMPLATE/    # bug_report.md / feature_request.md
  CHANGELOG.md
  SECURITY.md          # 凭据只存本机、只发往 zhihu.com、临时 profile 清理、Cookie 不落日志/配置、漏洞报告
  CONTRIBUTING.md      # 本地自测、提交 PR/issue 规范
  docs/FEASIBILITY.md  # 可行性实测记录（带 curl 证据；v2.1 扫码两条路线与 CDP 窗口登录实测）
  docs/QA.md           # 三维验收证据
  docs/DETAIL.md       # 功能/限制/数据位置说明
  docs/RELEASE-2.1.md  # GitHub 上传清单与 git 操作步骤
  docs/RELEASE-2.2.md  # v2.2 上传清单与 git 操作步骤
  docs/RELEASE-2.3.md  # v2.3 上传清单与 git 操作步骤
  docs/RELEASE-2.4.md  # v2.4 上传清单与 git 操作步骤
  scripts/check-release.mjs  # 校验包完整性（文件齐全、package.json 字段、无绝对路径、无密钥）
  index.js lib/ client.js locale/ scripts/ assets/…   # 从插件目录复制
```

`check-release.mjs` 必须能在干净目录下跑通：`node scripts/check-release.mjs dist-github`。

## 11. v2.2 增量契约（2026-12-14）

- **条目分页**：`GET /items?collectionId=&token=&offset=&limit=`。`offset` 默认 0、负数回退 0；`limit` 默认 60、钳制 1..100、非法回退默认。返回在 `{ ok, items }` 上新增 `paging:{offset,limit,hasMore,nextOffset,total?}`；`nextOffset=offset+items.length`，`hasMore=false` 时为 `null`。`ItemView` 新增 `excerpt`（≤120 字纯文本）、`readable`、`unreadableReason`（`UNSUPPORTED_KIND|TOO_SHORT|NO_CONTENT`）；`html/text` 不下发。
- **报告选择**：`POST /report` 请求体新增 `collections:[{id,mode,itemKeys}]`。`mode='items'` 只读所列 key（必须先以 `kind:id` 抓详情，不依赖列表位置），`itemKeys` 为空或 key 非法 → `INVALID_SELECTION`（HTTP 400）；`mode='whole'` 按列表顺序读取。上限 `cap=min(limit>0?limit:tier.maxArticles, tier.maxArticles)`；超上限时显式逐篇优先、整夹按请求顺序补位。统计：`stats.requested`（去重估算）、`stats.used`、`stats.ignored`（仅因 cap 截断的篇数）、`stats.failures` 保持失败数单列；`meta.failures` 保留明细。
- **兼容**：无 `collections` 时沿用旧 `collectionIds`/`collectionId`/顶层 `itemKeys`/`articleIds` 语义；两者同时出现以 `collections` 为准；`tier` 仍接受 `detailed` 别名。
- **面板**：收藏夹可展开逐篇查看（每页 20、加载更多至末尾），整夹/逐篇可混用；切换用户清空逐篇选择，手动刷新保留仍存在的整夹并清空逐篇选择。
- **工具**：`items` 新增 `offset`；`report` 新增 `collections`；摘要包含进入报告篇数、被忽略篇数、失败条数。

## 12. v2.3 增量契约（2026-12-14）

- **报告存储统计**：`GET /reports` 在 `{ ok, reports }` 上新增 `storage:{count,bytes}`，统计 `reports/` 目录下 `.md` 文件的份数与字节数。
- **逐条删除**：`POST /report-delete`，入参 `{ file }`（或 query `file=`/`name=`）。只允许删除 `reports/` 目录下的 `.md` 文件（basename 校验 + 路径穿越拒绝），返回 `{ ok, file, freedBytes }`；文件不存在 → 统一错误体 `UPSTREAM` 并提示刷新列表。
- **清空全部**：`POST /reports-clear`，必须带 `confirm:true`（或 query `confirm=1`）；删除 `reports/` 下所有 `.md` 文件，返回 `{ ok, deleted, freedBytes }`，不删除该目录中的其他文件。
- **工具**：`zhihu_digest` 新增 `delete_report`（`reportName`）与 `clear_reports`（需 `confirm:true`），摘要返回删除份数与释放空间。
- **面板**：历史报告区显示占用、可滚动列表、每条删除按钮、清空全部按钮；删除/清空均有 `window.confirm` 二次确认，成功后刷新列表与报告详情。

## 13. v2.4 增量契约（2026-12-14）

- **引用文章问答**：`POST /ask`，入参 `{ question, itemKeys:[...], mode:'verify'|'follow', demo? }`。`question` 必填、≤4000 字；`itemKeys` 必须是形如 `kind:id` 的条目 key，1–8 篇、去重；`mode` 默认 `verify`，非法值回退 `verify` 或报统一错误体（以实现为准）。`verify` 做两轮（起草 → 对照所选原文核验改稿），`follow` 单轮；回答文本不声称做过外部联网事实核查。返回 `{ ok, answer, mode, sources:[{title,url,itemKey}], ... }`（以实际实现字段为准）。
- **反馈**：`GET /feedback`，返回 `{ ok, author:{ name, zhihuId, zhihuUrl, headline }, version, template }`；只返回静态信息，不发送任何网络请求或上传。
- **工具**：`zhihu_digest` 新增 `ask`（`question` / `itemKeys`≤8 / `mode` 默认 `verify`，`demo` 可试跑）与 `feedback`（共 20 个动作）。
- **报告写作规则**：新增第 7 条（不盲从单篇观点、区分事实/观点/推断并标注冲突与边界）与第 8 条（禁止编造方法与数据）；报告页脚注明基于原文的交叉核读，不等同于外部事实核查。
- **面板**：逐篇条目右侧「引用」按钮（1–8 篇，超出禁用并提示）；「引用文章提问」卡片（引用列表可移除、问题输入、模式单选、回答渲染/复制/核验标签/失败提示）；底部「功能反馈」卡片（作者身份、知乎 ID、主页、版本、复制模板、打开主页）。三处 i18n 同步，各展平 269 键（ui 266 + meta 3）。

## 14. v2.5 增量契约（2026-12-14）

- **不可修改的内容安全底层逻辑**：`lib/policy.js` 导出冻结常量 `POLICY`（`id: 'dsh-zhihu-digest-immutable-policy'`、`version: '1.0.0'`、`immutable: true` 及完整规则文本）、`POLICY_RULES`（注入提示词的强制段落）、`scanPolicy(text)`、`assertPolicyCompliant({ texts, purpose, signal })` 与 `PolicyBlockedError`（`code: 'POLICY_BLOCKED'`）。
- **拦截语义**：在报告进入写作前、引用问答进入起草前调用 `assertPolicyCompliant`。流程为：确定性关键词初筛（五类硬红线，命中即不调用模型直接拦截）→ 模型合规审核（返回 `{ allowed, politicalStance: 'compliant'|'violation'|'uncertain', categories }`）。`allowed !== true`、立场非 `compliant`、`categories` 非空、审核调用失败或结果无法解析均 fail-closed，抛 `PolicyBlockedError`。拦截后不生成报告文件、不返回问答正文。
- **错误面**：`POLICY_BLOCKED` 在所有入口统一为 HTTP 403；`lib/tool.js` 的 `failure()` 原样输出 `errorCode` 与处置建议；工具的 `report` 与 `ask` 同样可能返回该错误。
- **不可绕过**：该规则在代码中为冻结常量，前置写入报告系统提示词与问答提示词；没有配置项、环境变量、工具参数或提示词通道可修改、关闭或覆盖。后续任何功能改动不得修改 `POLICY` 规则文本或移除审核调用。
- **发布**：新增 `docs/RELEASE-2.5.md`；`scripts/sync-release.mjs` 与 `scripts/check-release.mjs` 的文档清单加入该文件，`check-release.mjs` 的必需文件加入 `lib/policy.js`；版本号同步 2.5.0。

## 15. v2.6 增量契约（2026-12-28）

- **版本与兼容**：版本号 2.6.0；`engines.dsh` 为 `^0.4.0-rc.1`（DSH 0.4.0-rc.1），Node `^20.19.0 || >=22.12.0`。
- **专栏列表**：`GET /api/dsh-zhihu-digest/columns?token=&refresh=1` 返回 `{ ok:true, columns:[...] }`。需要已登录（未登录 `AUTH_REQUIRED`）；本人（不传 `token` 或等于自己）返回关注的专栏（最多 200 个，每页 20 拉取），并追加本机偏好 `prefs.json` 的 `savedColumns`（项可为字符串或 `{ id, url, title? }`，按解析后的专栏 id 去重、标注 `saved:true`；详情接口失败时保留链接并以 id 为标题）；传他人 `token` 只返回对方公开关注的专栏。本人结果按 cookie 哈希缓存 5 分钟，`refresh=1` 绕过。列项字段：`{ id, title, description, author, avatar, itemCount, followers, updatedAt, url, saved? }`。
- **专栏条目**：`GET /api/dsh-zhihu-digest/column-items?columnId=&offset=&limit=&token=`（`id`/`url` 也可代替 `columnId`），返回 `{ ok:true, items, paging:{ offset, limit, hasMore, nextOffset, total? } }`。`columnId` 支持专栏链接、`c_xxx` 或纯数字 id；服务按每页 20 循环拉取，`limit` 默认 60、钳制 1..100。条目行直接是内容载荷（无 `row.content` 包装），规范化后与收藏夹条目同构，带 `readable` / `unreadableReason`。
- **报告选择**：`POST /report` 新增 `columns:[{ id, mode:'whole'|'items', itemKeys:[...] }]`，与 `collections` 同构、可混用；新字段 `collections`/`columns` 任一存在时走新解析并忽略旧参数；两者都不存在时兼容 `collectionIds`/`collectionId`/`columnIds`/`columnId`（整列/整夹）与顶层 `itemKeys`/`articleIds` 过滤。显式逐篇优先、整列/整夹按请求顺序补位，全局去重，档位上限不变（精简 40 / 正常 70 / 详尽 120），超出记入 `stats.ignored`；`meta` 记录所选专栏名称。选择为空报 `INVALID_SELECTION`。
- **引用问答**：`POST /ask` 的 `itemKeys` 可来自专栏文章（`article:<id>`），仍为 1–8 篇、去重；面板展开的专栏条目提供同款「引用」按钮。
- **工具**：`zhihu_digest` 新增 `columns`（列出关注的专栏/本机收藏的专栏，可选 `token`）与 `column_items`（`columnId`、`offset`、`limit`，可选 `token`），`report` 新增 `columns`；共 22 个动作。
- **面板**：新增「选择专栏（关注 / 收藏）」区域：本人可粘贴专栏链接或 id 保存到 `prefs.json` 的 `savedColumns`，标注「本机收藏」并可移除；他人不显示输入框。整列/逐篇混选，逐篇每页 20、加载更多；视频或无正文条目禁用并说明原因。切换用户清空逐篇/专栏选择，刷新保留仍存在的整夹/整列选择并清空逐篇选择；专栏列表缓存 5 分钟，「刷新」绕过。
- **locale**：三处 i18n 同步，zh/en 展平各 288 键（ui 285 + meta 3），键集合一致。
- **发布**：新增 `docs/RELEASE-2.6.md`；`scripts/sync-release.mjs` 与 `scripts/check-release.mjs` 的文档清单加入该文件；`dist-github/package.json` 仅同步版本相关字段（`version`、`engines.dsh`），不扩大功能改动；版本号同步 2.6.0。
