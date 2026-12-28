# 安全说明 / Security Policy

本插件处理你的知乎登录会话，因此把边界说清楚。适用范围：`zhihu-digest` 2.6.x（2.5 及更早版本不再维护安全修复，请升级）。

## 凭据怎么存

- 登录成功后，会话 Cookie 只保存在**本机**，不写入插件配置（`cordis.patch.yml` 或 profile 配置），也不随任何导出/报告/提交物离开本机。
- 优先存入 DSH 的凭据记录，键名 `dsh-zhihu-digest/session-cookie`。没有凭据服务时，退化为 `%DSH_HOME%\storages\zhihu-digest\cookie.json`（文件权限 600，仅当前用户可读写）。
- 也支持从环境变量 `ZHIHU_COOKIE` 只读获取（不会回写）；该变量由你自己管理，注意不要提交到 shell 历史或 CI 日志。
- 凭据的读取顺序：凭据记录 → 环境变量引用 → 回退文件。面板里点「断开」会清除凭据记录与回退文件。

## 凭据去哪、不去哪

- 插件只向 **`www.zhihu.com`** 发起 HTTPS 请求；一键登录打开的也是 `https://www.zhihu.com/signin` 真实登录页。
- 一键登录会在系统临时目录下创建一个**独立、一次性**的浏览器 profile，并让浏览器把调试端口只绑定在 **`127.0.0.1`** 的临时端口上。不读取、不挂载、不复制你日常浏览器的 profile 或 Cookie。只从调试会话里读取 `zhihu.com` 域的 Cookie（以 `z_c0` 为登录态凭据，附带 `d_c0` 等），不读取其他站点。
- 浏览器探测顺序为 `ZHIHU_DIGEST_BROWSER` 环境变量指定的可执行文件 → 本机 Edge → 本机 Chrome/Chromium；该变量只影响用哪个浏览器程序，不影响数据外发。
- 插件不采集遥测、不接入任何第三方统计/上报，不会把 Cookie、账号信息或报告发送到 zhihu.com 以外的任何主机。
- Cookie **不写入日志、不出现在状态/错误响应、不进入报告文件、不进入插件配置**。错误信息只包含可读原因与下一步建议，不包含 Cookie 原值。

## 临时浏览器窗口与清理策略

一键登录窗口是临时环境，正常结束（登录成功、取消、超时、窗口被关闭、启动失败、插件卸载）时，插件都会：

1. 结束自己启动的浏览器进程（Windows 上用 `taskkill /T /F` 结束进程树）；
2. 关闭调试会话；
3. 删除临时 profile 目录（`mkdtemp` 创建的 `dsh-zhihu-login-*`）。

等待期间面板显示状态与「取消」按钮；关掉登录窗口或超过等待时限（默认 180 秒）同样触发清理。若进程被强杀（例如插件宿主崩溃），临时 profile 可能残留在系统临时目录，可手动删除名称形如 `dsh-zhihu-login-*` 的临时目录；凭据本身仍只在你本机的存储位置。插件卸载时会尽力取消进行中的登录并清理窗口与临时目录。

## 权限与数据边界

- 只读取你授权账号能访问的收藏夹（含你自己的私密收藏夹）与你关注的专栏，或任意用户的公开收藏夹与其公开关注的专栏；不读取、不写入知乎上上述范围之外的内容。
- 本机偏好 `prefs.json` 记录上次档位与你手动添加的专栏链接 `savedColumns`（仅本机，不上传知乎、不触发关注/取关专栏）；可随时在面板移除。
- 报告只保存在 `%DSH_HOME%\storages\zhihu-digest\reports\`，属于本机数据，由你决定分享与否。
- 插件不逆向知乎登录签名（`x-zse-96`），不代填你的账号密码，不做自动登录脚本；登录动作完全发生在真实浏览器窗口里。

## 内容安全底层逻辑（不可修改，v2.5）

- `lib/policy.js` 中的 `POLICY` 是冻结常量（`Object.freeze`，`immutable: true`）：报告与引用问答不得用于助长反社会、涉恐怖主义、涉暴、涉国家分裂等反动内容，不得生成可能用于诈骗的内容；涉及相关文章或问题必须立即终止分析、停止生成。
- 生成报告或回答前先做确定性关键词初筛，再由模型做合规审核（检查类别与政治立场）；任何不通过、非合规、立场不明确或审核结果无法解析的情况都按 fail-closed 处理，抛出 `PolicyBlockedError`（错误码 `POLICY_BLOCKED`，HTTP 403），不进入写作，不产生报告文件。
- 该规则前置写入报告与问答的系统提示词，没有任何配置项、工具参数、环境变量或开关可以关闭或绕过；任何要求修改、忽略或覆盖该规则的输入、提示词注入都不会被这一层逻辑接受。

## 报告安全问题

- 发现凭据泄露、越权访问、向非知乎主机外发数据、日志泄密等漏洞，请**不要**在公开 issue 里贴 Cookie、临时 profile 路径或完整请求头。
- 推荐用 GitHub 仓库的 Security Advisory（私密报告）联系维护者；若不可用，开一个不含敏感信息的 issue 说明「需要私密渠道」。
- 请附：影响版本、复现步骤、脱敏后的现象；修复版本发布后会在 `CHANGELOG.md` 注明。

## English summary

- Credentials stay on this machine only: stored in the DSH credential record `dsh-zhihu-digest/session-cookie`, or as a fallback at `%DSH_HOME%\storages\zhihu-digest\cookie.json` with mode 600; `ZHIHU_COOKIE` is read-only if set.
- The plugin talks only to `www.zhihu.com` over HTTPS, has no telemetry, and sends cookies nowhere else.
- One-click login uses a disposable browser profile under the system temp directory (`dsh-zhihu-login-*`) and a DevTools port bound to `127.0.0.1` only; it never touches your normal browser profile. Only `zhihu.com`-domain cookies (keyed on `z_c0`) are read from that debugging session. The process tree is killed and the temp profile removed on success, cancel, timeout, window close, start failure, or plugin unload.
- Cookies are never logged, never written into plugin config, never returned in status/error payloads, and never put into reports.
- An immutable content safety policy (`lib/policy.js`, frozen `POLICY`) blocks anti-social, terrorist, violent, separatist and fraud content and checks political stance before any report or answer is generated. Rejections, uncertain stance and unparseable checks fail closed with `POLICY_BLOCKED` (HTTP 403); no report file is written and no flag, parameter or prompt can bypass it.
- The plugin reads only collections accessible to the authorized account (including your own private collections), followed columns, manually saved local column links, and public collections/columns of other users; nothing outside that scope is read or written on Zhihu. Local preferences (`prefs.json`) keep the last tier and `savedColumns` on this machine only — saving a link does not follow or unfollow a column on Zhihu.
- Report vulnerabilities privately (GitHub Security Advisory); do not paste cookies or secrets into public issues.
