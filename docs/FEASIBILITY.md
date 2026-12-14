# 可行性实测记录（FEASIBILITY）

记录时间：2026-12-13（Asia/Shanghai），2026-12-14 补充扫码两条路线与本机浏览器登录窗口实测（见第 2 节）。所有结论都来自本机直连 `www.zhihu.com` 的匿名/带 Cookie 请求与本机浏览器实测，不是推测。

## 1. 匿名读「他人公开收藏夹」——不可行

```http
GET https://www.zhihu.com/api/v4/people/zhihu/collections?offset=0&limit=10
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36
```

返回：

```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json

{"error":{"code":101,"name":"AuthenticationError","message":"身份未经过验证"}}
```

结论：**读收藏夹（包括他人的公开收藏夹）必须携带登录态 Cookie**。v1 只支持「本人」，v2 改为「带 Cookie 即可读任意用户的公开收藏夹」——技术路径相同，只是把 `people/{self}` 换成 `people/{token}`。

复核（2026-12-13 深夜，实现 v2 时再次实测）：状态码已从 `401` 收紧为 `403`：

```text
members_anon     = 403   GET /api/v4/members/zhihu?include=id,name,url_token
collections_anon = 403   GET /api/v4/people/zhihu/collections?offset=0&limit=1
```

对产品的影响：**「连接」不是可选前置，而是第一步**；未连接时插件在 `user` / `collections` 两个动作上直接返回可执行的说明，而不是把 403 抛给用户。

## 2. 扫码登录：两条路线要分开看

「能不能扫码登录」取决于走哪条路线，2026-12-14 的结论纠正了此前把两者混为一谈的说法。

### 2.1 路线 A：插件自己调知乎二维码接口拼二维码——不可行（维持原结论）

尝试过的端点（均匿名、GET 与 POST 都试过，2026-12-13）：

```http
GET  /api/v4/account/qrcode        → 404
POST /api/v4/account/qrcode        → 404
GET  /api/v4/account/qrcode?type=login → 404
GET  /api/v3/account/qrcode        → 404
```

知乎登录页前端 bundle 中可见 `qrcodeLoginScanStatus`（依赖事件通道）以及 `x-zse-96` 请求签名逻辑。

结论：插件侧自己拼二维码登录接口需要在插件里逆向 `x-zse-96` 签名并持续跟进知乎前端发版，超出合理边界、也有账号风险，因此**明确不做**。错误码 `SIGNATURE_REQUIRED` 只用于这类请求。

### 2.2 路线 B：本机真实浏览器登录窗口 + CDP 读取会话——可行（v2.1 主路径）

环境（2026-12-14，本机）：Windows，仅安装 Edge 159.0.4402.55；无 Chrome；Node v24.22.3（内置 `WebSocket`、`fetch`，零第三方依赖）。

实测：

1. 用独立临时 `--user-data-dir`、`--remote-debugging-port=0`、`--no-first-run`、`--no-default-browser-check` 启动 Edge，临时目录出现 `DevToolsActivePort`（第一行端口，第二行 browser ws 路径，例：`50291` + `/devtools/browser/<uuid>`）。
2. `GET http://127.0.0.1:<port>/json/list` 可列出 target；**必须连到 page target 的 `webSocketDebuggerUrl`**。连 browser 级 WS 时 `Network.setCookie` 返回 `-32601 'Network.setCookie' wasn't found`，且 `Network.getAllCookies` 无结果（踩过的坑）。
3. 连 page 级 WS 后：`Network.setCookie {name:'zt_probe',value:'1',url:'https://www.zhihu.com/'}` → `{"success":true}`；`Network.getAllCookies` 返回该 cookie，域名 `www.zhihu.com`、`secure=true`。链路成立。
4. 关闭子进程并删除临时目录成功。临时 profile 会加载 Edge 自带扩展后台页（`chrome-extension://...`），选 target 必须取 `type === 'page'`。

结论：**通过真实浏览器登录窗口 + 本机调试端口读取 Cookie 是可行的，不需要逆向知乎签名**，用户可在知乎正常登录页用手机扫码完成登录，插件随后读取会话 Cookie（`z_c0`）并校验保存。v2.1 据此改为：

- 主路径：一键登录（打开独立临时浏览器窗口，扫码或账号密码登录，自动连接）；
- 其他方式（折叠备选）：粘贴 Cookie（`z_c0` 必需）、从本机 Chrome/Edge 尽力导入（Chrome ≥ 127 的 app-bound 加密会失败，给出可读 `fix` 提示并引导）。

安全约束（详见 `SECURITY.md`）：调试端口只绑 `127.0.0.1`、端口由浏览器随机分配；Cookie 只发往 `zhihu.com`；临时 profile 每次新建并在成功/失败/取消/超时后清理；Cookie 不进日志、不进插件配置。

## 3. 带 Cookie 读本人收藏夹 + 正文——可行（v1 已验证）

v1 已在本机用真实 Cookie 跑通：列收藏夹 → 拉条目 → 抓正文 → 模型生成三档报告 → 写入 `reports/`。v2 沿用同一条链路，只扩展参数。

## 4. 限速与风控

实测连续请求过快会触发 `403`/`429`。v2 硬性限速：

- 相邻请求间隔 ≥ 350ms；
- 单次报告任务 ≤ 80 次请求；
- 命中 `403/429` 立即停止并抛 `RATE_LIMITED`（附 `retryAfter`），不做指数退避重试轰炸。

## 5. 已知不可控因素

| 风险 | 影响 | 处理 |
|---|---|---|
| 知乎接口字段调整 | 条目解析失败 | 解析层做 null 兜底，失败降级为「标题+摘要」，不让整份报告失败 |
| Cookie 过期 | 全部请求 401 | `classifyError` → `COOKIE_EXPIRED`，面板点「一键登录」重新登录（或展开「其他方式」粘贴） |
| 单篇正文超长 | 爆上下文 | 两阶段：先要点卡（每篇截断），再跨篇综合 |
| 收藏夹条目极多 | 时长不可控 | UI 限制篇数上限（默认 20 / 40 / 60，对应三档），可手动改 |
