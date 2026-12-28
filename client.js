window.__ModuleLoader__.load({
  id: 'dsh-zhihu-digest',
  factory(require) {
    const React = require('react');
    const { useCallback, useEffect, useMemo, useRef, useState } = React;
    const h = React.createElement;

    const ENDPOINT = '/api/dsh-zhihu-digest/';
    const NS = 'dsh-zhihu-digest';
    const STEP_KEYS = ['step.connect', 'step.user', 'step.collections', 'step.tier', 'step.progress', 'step.report'];
    const PHASES = ['fetch', 'notes', 'synthesize', 'write'];

    const MESSAGES = {
      "en": {
        "title": "Zhihu collection reading reports",
        "subtitle": "Pick collections, read every item in full, and get a report at the depth you choose.",
        "configSummary": "Connect your Zhihu account, pick collections, read them through, and get a brief, normal, or deep reading report. Open “Zhihu collections” from the sidebar to start.",
        "sidebarLabel": "Zhihu collections",
        "step.connect": "Connect",
        "step.user": "Reader",
        "step.collections": "Collections",
        "step.tier": "Depth",
        "step.progress": "Generate",
        "step.report": "Report",
        "conn.chipConnected": "Connected",
        "conn.chipDisconnected": "Zhihu not connected",
        "conn.sectionTitle": "Account",
        "conn.sectionHintDisconnected": "Click “One-click login (scan QR)”, scan or sign in on Zhihu in the browser window that opens, and the account connects automatically when done. No F12 and no copying cookies. The credential stays on this machine.",
        "conn.sectionHintConnected": "Cookies expire; if this one does, click “One-click login” again, or paste a fresh one under “Other ways”. The credential stays on this machine.",
        "conn.pasteCookie": "Paste Cookie",
        "conn.cookiePlaceholder": "Full Cookie header, a cURL command, copied DevTools table rows, or just the z_c0 value — all fine",
        "conn.cookieHint": "No need to clean it up: the plugin parses it. What matters is that z_c0 is in there.",
        "conn.methodsTitle": "Pasting manually? Three ways to get the Cookie (pick one)",
        "conn.method1": "① Easiest: F12 → Application → Cookies → https://www.zhihu.com → find the z_c0 row → double-click the Value cell → Ctrl+A, Ctrl+C → paste above.",
        "conn.method2": "② Most reliable: F12 → Network → press F5 → click any request to zhihu.com → right-click → Copy → Copy as cURL → paste the whole thing.",
        "conn.method3": "③ Whole table: F12 → Application → Cookies → https://www.zhihu.com → click the first row → Ctrl+A → Ctrl+C → paste (multiple lines are fine).",
        "conn.connect": "Verify and connect",
        "conn.connecting": "Verifying…",
        "conn.cancel": "Close",
        "conn.browser": "Import from browser",
        "conn.browserBusy": "Reading local browser…",
        "conn.browserHint": "Reads the Zhihu cookie from Chrome/Edge on this machine only; if the browser encryption is unsupported, you'll be asked to paste instead.",
        "conn.disconnect": "Disconnect",
        "conn.disconnecting": "Disconnecting…",
        "conn.whyQr": "Why can the login window scan a QR code?",
        "conn.whyQrBody": "The window is your local Edge/Chrome on Zhihu's real login page. The QR scan or password sign-in is handled by Zhihu's own page; the plugin only reads the post-login z_c0 through a local debugging port. It does not reverse-engineer Zhihu's login API and never stores your password.",
        "conn.lastError": "Last connection note",
        "conn.lastErrorLine": "{msg}: {detail}",
        "conn.expired": "The credential stays on this machine.",
        "user.title": "Whose collections?",
        "user.hintSelf": "You are reading your own collections. You can also enter another user's name or profile URL.",
        "user.hintOther": "Reading this user's public collections; private collections are not listed.",
        "user.placeholder": "Username or profile URL, e.g. zhihu or https://www.zhihu.com/people/zhihu",
        "user.resolve": "Resolve user",
        "user.resolving": "Resolving…",
        "user.useMine": "Use my collections",
        "user.collectionsCount": "collections",
        "user.answers": "answers",
        "user.articles": "articles",
        "user.you": "you",
        "user.unknown": "Zhihu user",
        "collections.title": "Choose collections",
        "collections.hint": "Tick collections to read, or expand one to pick individual items; the total appears below. Columns are picked in the next section.",
        "collections.refresh": "Refresh",
        "collections.refreshing": "Refreshing…",
        "collections.selectAll": "Select all",
        "collections.clear": "Clear",
        "collections.firstN": "First",
        "collections.firstNUnit": "only",
        "collections.firstNApply": "Apply",
        "collections.selected": "Selected",
        "collections.selectedUnit": "collections",
        "collections.totalArticles": "total",
        "collections.articleUnit": "articles",
        "collections.capHint": "This report reads at most {n} articles",
        "collections.empty": "No collections yet",
        "collections.emptyHint": "Press Refresh, or try another user.",
        "collections.loading": "Reading collections…",
        "collections.items": "items",
        "collections.private": "private",
        "collections.updated": "updated",
        "collections.untitled": "Untitled collection",
        "tier.title": "Report depth",
        "tier.hint": "Depth changes length and detail only; every conclusion comes from the selected source text.",
        "tier.estimateArticles": "Up to {n} articles",
        "tier.estimateTime": "About {n} min",
        "tier.chars": "~{n} characters",
        "tier.selected": "{n} articles selected; this report reads up to {m}",
        "tier.generate": "Write the {label} report",
        "tier.generating": "Writing…",
        "tier.default": "default",
        "tier.labelBrief": "brief",
        "tier.labelNormal": "normal",
        "tier.labelDeep": "deep",
        "tier.taglineBrief": "~1 screen: conclusions, must-reads, checklist",
        "tier.taglineNormal": "3-5 screens: knowledge map, viewpoints, actions",
        "tier.taglineDeep": "8+ screens: cross-item insights, reading order, per-item cards",
        "progress.title": "Progress",
        "progress.stage.fetch": "Fetching",
        "progress.stage.notes": "Note cards",
        "progress.stage.synthesize": "Synthesis",
        "progress.stage.write": "Drafting",
        "progress.queued": "Queued",
        "progress.count": "{done} / {total}",
        "progress.percent": "{n}%",
        "progress.cancel": "Cancel",
        "progress.cancelling": "Cancelling…",
        "progress.cancelled": "Cancelled",
        "progress.failed": "Generation failed",
        "progress.retry": "Retry",
        "progress.done": "Report generated",
        "progress.waiting": "Waiting to start…",
        "report.title": "Report",
        "report.copy": "Copy all",
        "report.copied": "Copied",
        "report.openDir": "Open report folder",
        "report.dirCopied": "Folder path copied — paste it into the Explorer address bar to open.",
        "report.dirMissing": "There is no report folder yet.",
        "report.regenerate": "Regenerate",
        "report.regenerating": "Regenerating…",
        "report.path": "Saved to",
        "report.pathLine": "{msg}: {detail}",
        "report.articles": "{n} articles read",
        "report.sourceChars": "{n}k source characters",
        "report.chars": "{n} characters written",
        "report.minutes": "{n} min",
        "report.model": "model {model}",
        "report.history": "Past reports",
        "report.historyHint": "Stored on this machine; click one to reopen.",
        "report.storage": "{n} files · {size} on disk",
        "report.delete": "Delete",
        "report.deleteConfirm": "Delete this report? Its file will be removed from disk too and cannot be recovered.",
        "report.deleteAll": "Clear all",
        "report.clearConfirm": "Clear all saved reports? Every report file will be removed from disk and cannot be recovered.",
        "report.deleting": "Deleting…",
        "report.clearing": "Clearing…",
        "report.loading": "Loading report…",
        "report.tierBrief": "brief",
        "report.tierNormal": "normal",
        "report.tierDeep": "deep",
        "report.empty": "No report yet",
        "err.network": "Cannot reach the local service. Check that DSH is still running.",
        "err.networkFix": "Refresh the page; if that fails, restart DSH and open this panel again.",
        "err.timeout": "The request timed out; Zhihu may be slow right now.",
        "err.timeoutFix": "Retry shortly; if timeouts continue, check your network or use one-click login / paste a Cookie again.",
        "err.badResponse": "The service returned something this panel cannot read; versions may not match.",
        "err.badResponseFix": "Make sure the plugin is on v2 and try again; if it still fails, send a screenshot.",
        "err.unknown": "That did not finish. Please try again.",
        "err.unknownFix": "Check the network and cookie, then retry; restart DSH if it keeps failing.",
        "err.clipboard": "The browser refused clipboard access.",
        "err.clipboardFix": "Click anywhere on the page and retry, or select the text and copy it manually.",
        "err.dismiss": "Got it",
        "err.fix.auth": "Click “One-click login (scan QR)” in the account section, or paste the full zhihu.com Cookie header under “Other ways”.",
        "err.fix.cookieExpired": "The Cookie expired: click “One-click login (scan QR)” again, or paste a fresh Cookie header.",
        "err.fix.rate": "Too many requests; wait 1-2 minutes, or select fewer articles.",
        "err.fix.user": "Check the username or profile URL; private content cannot be read.",
        "err.fix.upstream": "Retry shortly; if it keeps failing, pick another collection or log in again / paste a Cookie.",
        "err.fix.signature": "That endpoint needs a signature, which this plugin does not reverse-engineer. Use “One-click login (scan QR)” or paste a Cookie instead.",
        "err.msg.auth": "Connect a Zhihu account first.",
        "err.msg.cookieExpired": "The Zhihu cookie has expired.",
        "err.msg.rate": "Zhihu is rate-limiting requests. Try again later.",
        "err.msg.user": "No such Zhihu user was found.",
        "err.msg.upstream": "Zhihu did not return usable content.",
        "err.msg.signature": "That login method needs a signature and is not supported.",
        "err.userMissing": "Enter a username or profile URL first.",
        "err.userMissingFix": "For example zhihu, or https://www.zhihu.com/people/zhihu.",
        "err.noCollections": "Select at least one collection or column first.",
        "err.noCollectionsFix": "Tick a collection or column first, then generate; if the list is empty, try another user or refresh.",
        "err.reportFix": "Go back to Collections and confirm the selection, then retry; if it still fails, log in again or paste a Cookie.",
        "err.cookieShort": "That cookie looks too short to be complete.",
        "err.cookieShortFix": "Copy the whole Cookie header (it is usually long) and paste it again.",
        "common.loading": "Loading…",
        "common.articlesUnit": "articles",
        "common.minutesUnit": "min",
        "login": "Account",
        "loginHint": "Click “One-click login (scan QR)” and sign in to Zhihu in the window that opens; or expand “Other ways” to paste a Cookie manually. The credential stays on this machine.",
        "verify": "Verify and save",
        "verifyOnly": "Verify only",
        "clear": "Clear credential",
        "connected": "Connected",
        "notConnected": "Not connected",
        "collections": "My collections",
        "refresh": "Refresh",
        "selectAll": "Select all",
        "items": "Saved items",
        "tier": "Report length",
        "generate": "Write report",
        "demo": "Try with built-in sample",
        "progress": "Working",
        "report": "Report",
        "copy": "Copy",
        "savedTo": "Saved to",
        "openFailed": "Failed",
        "conn.oneClick": "One-click login (scan QR)",
        "conn.oneClickHint": "Opens a small browser window on this machine at Zhihu's real login page. Scan the QR code or sign in there; no F12 and no copying cookies. The credential stays on this machine.",
        "conn.loginStarting": "Opening the login window…",
        "conn.loginWaiting": "Login window opened: scan the QR code or sign in there; it connects automatically when you're done.",
        "conn.loginVerifying": "Login detected, verifying your account…",
        "conn.loginSuccess": "Completing login…",
        "conn.loginError": "Login failed",
        "conn.loginTimeout": "Timed out; the login window was closed.",
        "conn.loginCancelled": "Login cancelled (window closed).",
        "conn.loginCancel": "Cancel",
        "conn.loginCancelling": "Cancelling…",
        "conn.loginRetry": "Retry",
        "conn.loginUsePaste": "Paste instead",
        "conn.otherWays": "Other ways (paste manually / import from this browser)",
        "conn.otherWaysHint": "Use these only if the one-click window cannot open, or you prefer to connect manually.",
        "conn.fallbackHint": "Try again, or open “Other ways” and paste a Cookie.",
        "collections.expand": "Show items",
        "collections.collapse": "Hide items",
        "collections.itemsLoading": "Loading items…",
        "collections.itemsError": "Couldn't load items",
        "collections.itemsErrorLine": "{msg}: {detail}",
        "collections.itemsRetry": "Retry",
        "collections.itemsEmpty": "This collection is empty",
        "collections.itemsEmptyHint": "Press Refresh, or try another collection.",
        "collections.loadMore": "Load more ({n} loaded)",
        "collections.loadingMore": "Loading…",
        "collections.pickAll": "Select whole collection",
        "collections.pickNone": "Clear this collection",
        "collections.wholeTag": "Whole",
        "collections.partialTag": "{n} selected",
        "collections.selectedDetailed": "{c} collections · {n} items selected",
        "collections.overCap": "{n} items selected, over the {tier} limit ({cap}); picked items are read first, then whole collections, and the rest is ignored.",
        "collections.wholeItemsHint": "The whole collection is selected; untick it to pick individual items.",
        "collections.unreadableShort": "Too short to include",
        "collections.unreadableNone": "No readable text",
        "collections.unreadableKind": "This content type isn't supported",
        "collections.emptyRow": "This collection is empty",
        "item.kind.answer": "Answer",
        "item.kind.article": "Article",
        "item.kind.pin": "Pin",
        "item.kind.zvideo": "Video",
        "item.excerptPlaceholder": "(No summary)",
        "item.upvotes": "{n} upvotes",
        "err.noItems": "No items selected",
        "err.noItemsFix": "Expand a collection and tick items, or select the whole collection, then generate.",
        "err.msg.invalidSelection": "That selection is not valid.",
        "err.fix.invalidSelection": "Expand a collection and tick items, or select the whole collection, then try again.",
        "cite.title": "Ask with cited articles",
        "cite.hint": "Expand a collection, click “Cite” on specific items, then pick 1–8 articles to ask about. Answers use only the cited texts and default to two-pass verification instead of parroting the author.",
        "cite.add": "Cite",
        "cite.added": "Cited",
        "cite.remove": "Remove",
        "cite.selected": "{n} articles cited",
        "cite.empty": "No cited articles yet: expand a collection and click “Cite” on an item.",
        "cite.limit": "You can cite up to {n} articles; remove some before adding more.",
        "cite.question": "Your question",
        "cite.questionPlaceholder": "e.g. Where do these articles disagree on this topic, and what should I do?",
        "cite.questionRequired": "Write a question first.",
        "cite.mode": "Answer mode",
        "cite.modeVerify": "Objective verification (default)",
        "cite.modeVerifyHint": "Cross-check the cited texts and separate article facts, author opinions, my inferences, and doubts; do not blindly follow the author or give unsupported advice.",
        "cite.modeFollow": "Follow the author's reasoning",
        "cite.modeFollowHint": "Only choose this when you explicitly want the author's framework; sources and uncertainty are still marked.",
        "cite.ask": "Answer with cited articles",
        "cite.asking": "Reading sources and verifying…",
        "cite.answerTitle": "Cited Q&A",
        "cite.verifiedTag": "Verified against cited texts",
        "cite.followTag": "Author's reasoning",
        "cite.copy": "Copy answer",
        "cite.copied": "Copied",
        "cite.sourcesTitle": "Sources",
        "cite.failures": "Could not read: {msg}",
        "cite.verifiedNote": "Note: verification means cross-checking the cited texts and their logical consistency; the plugin does not check external facts online. Confirm important claims with the original sources or authoritative references.",
        "cite.followNote": "Note: this answer follows the author's reasoning and is not verified as fact; check important conclusions separately.",
        "feedback.title": "Feedback",
        "feedback.hint": "Found a problem or have a suggestion? Contact the author; the copied template includes the plugin version and can include reproduction steps.",
        "feedback.author": "Author: {name}",
        "feedback.zhihuId": "Zhihu ID: {id}",
        "feedback.openProfile": "Open author's Zhihu profile",
        "feedback.copyTemplate": "Copy feedback template",
        "feedback.copied": "Feedback template copied",
        "feedback.authorNote": "The feedback channel only creates a local link or text; the plugin never uploads anything automatically.",
        "feedback.authorLabel": "Author",
        "feedback.idLabel": "Zhihu ID",
        "feedback.versionLabel": "Plugin version: {v}",
        "feedback.unknown": "unknown",
        "feedback.loading": "Loading feedback info…",
        "sources.selectedDetailed": "{c} sources · {n} items selected",
        "columns.title": "Choose columns (followed / saved)",
        "columns.hint": "Your followed columns plus column links you saved on this machine. Tick a whole column or expand it to pick individual items. For another user, only their followed public columns are listed.",
        "columns.addPlaceholder": "Paste a column URL or a column id like c_123",
        "columns.add": "Save column",
        "columns.adding": "Saving…",
        "columns.addHint": "Zhihu has no API for a list of saved columns, so column links you paste are stored in this machine's local preferences and appear next time.",
        "columns.loading": "Loading followed columns…",
        "columns.empty": "No followed or saved columns yet",
        "columns.emptyHint": "Make sure this account follows columns, or paste a column link above to save it on this machine.",
        "columns.untitled": "Untitled column",
        "columns.countUnknown": "Count unknown",
        "columns.savedTag": "Saved locally",
        "columns.removeSaved": "Remove saved",
        "columns.pickAll": "Select all in this column",
        "columns.pickNone": "Clear this column",
        "columns.selectedDetailed": "{c} columns · {n} items selected",
        "columns.invalid": "Could not recognise this column link or id.",
        "columns.invalidFix": "Paste a column link like https://zhuanlan.zhihu.com/c_123456, or c_123456 / a numeric column id."
      },
      "zh": {
        "title": "知乎收藏夹阅读报告",
        "subtitle": "选中收藏夹 → 逐篇读全文 → 按档位写成一份能读的报告",
        "configSummary": "连接你自己的知乎账号，选中收藏夹后逐篇读完，生成精简 / 正常 / 详尽三档读后报告。点侧边栏「知乎收藏夹」开始。",
        "sidebarLabel": "知乎收藏夹",
        "step.connect": "连接",
        "step.user": "选人",
        "step.collections": "选夹",
        "step.tier": "选档",
        "step.progress": "生成",
        "step.report": "报告",
        "conn.chipConnected": "已连接",
        "conn.chipDisconnected": "未连接知乎账号",
        "conn.sectionTitle": "账号连接",
        "conn.sectionHintDisconnected": "点「一键登录（打开窗口扫码）」，在弹出的浏览器窗口里扫码或登录知乎，完成后会自动连接；不需要按 F12，也不用复制 Cookie。凭据只保存在本机。",
        "conn.sectionHintConnected": "Cookie 会过期；失效后重新点「一键登录」即可，也可以在「其他方式」里手动粘贴。凭据只保存在本机。",
        "conn.pasteCookie": "粘贴 Cookie",
        "conn.cookiePlaceholder": "整段 Cookie、cURL 命令、从 F12 表格复制的一列、或只贴 z_c0 的值——都可以",
        "conn.cookieHint": "不用自己整理格式，插件会清洗；关键是里面要有 z_c0。",
        "conn.methodsTitle": "手动粘贴时怎么取 Cookie？三种办法，任选一种",
        "conn.method1": "① 最简单：F12 → 应用(Application) → 左侧 Cookies → https://www.zhihu.com → 找到 z_c0 这一行 → 双击 Value 列 → Ctrl+A、Ctrl+C → 粘贴到上面。",
        "conn.method2": "② 最稳：F12 → 网络(Network) → 按 F5 刷新 → 随便点一条 zhihu.com 的请求 → 右键 → 复制 → 复制为 cURL → 整段粘贴。",
        "conn.method3": "③ 整表：F12 → 应用 → Cookies → https://www.zhihu.com → 点第一行 → Ctrl+A → Ctrl+C → 粘贴（多行也行）。",
        "conn.connect": "验证并连接",
        "conn.connecting": "正在验证…",
        "conn.cancel": "收起",
        "conn.browser": "从本机浏览器导入",
        "conn.browserBusy": "正在读取本机浏览器…",
        "conn.browserHint": "只读取本机 Chrome/Edge 的知乎 Cookie；若浏览器加密不兼容，会提示改用粘贴。",
        "conn.disconnect": "断开连接",
        "conn.disconnecting": "正在断开…",
        "conn.whyQr": "一键登录窗口为什么能扫码？",
        "conn.whyQrBody": "这里打开的是本机 Edge/Chrome 的真实知乎登录页，扫码或账号密码登录都由知乎页面自己完成；插件只通过本机调试端口读取登录后的 z_c0，不逆向知乎登录接口，也不保存你的密码。",
        "conn.lastError": "上次连接提示",
        "conn.lastErrorLine": "{msg}：{detail}",
        "conn.expired": "凭据只保存在本机。",
        "user.title": "选择要看的人",
        "user.hintSelf": "当前读取你自己的收藏夹。也可以输入他人的用户名或主页链接。",
        "user.hintOther": "正在读取此人的公开收藏夹；私密收藏夹不会出现。",
        "user.placeholder": "用户名或主页链接，例如 zhihu 或 https://www.zhihu.com/people/zhihu",
        "user.resolve": "解析用户",
        "user.resolving": "正在解析…",
        "user.useMine": "用我的收藏夹",
        "user.collectionsCount": "个收藏夹",
        "user.answers": "回答",
        "user.articles": "文章",
        "user.you": "你",
        "user.unknown": "知乎用户",
        "collections.title": "选择收藏夹",
        "collections.hint": "勾选要读的收藏夹，或展开收藏夹逐篇挑选文章；篇数合计会显示在下方。专栏在下一栏单独选择。",
        "collections.refresh": "刷新",
        "collections.refreshing": "正在刷新…",
        "collections.selectAll": "全选",
        "collections.clear": "清空",
        "collections.firstN": "只选前",
        "collections.firstNUnit": "个",
        "collections.firstNApply": "应用",
        "collections.selected": "已选",
        "collections.selectedUnit": "个收藏夹",
        "collections.totalArticles": "共",
        "collections.articleUnit": "篇",
        "collections.capHint": "本次最多读 {n} 篇",
        "collections.empty": "暂无收藏夹",
        "collections.emptyHint": "点「刷新」重新读取，或换一个人试试。",
        "collections.loading": "正在读取收藏夹…",
        "collections.items": "条",
        "collections.private": "私密",
        "collections.updated": "更新于",
        "collections.untitled": "未命名收藏夹",
        "tier.title": "选择报告档位",
        "tier.hint": "档位只改篇幅与深度，所有结论都来自所选内容的原文。",
        "tier.estimateArticles": "最多读 {n} 篇",
        "tier.estimateTime": "预计 {n} 分钟",
        "tier.chars": "约 {n} 字",
        "tier.selected": "已选 {n} 篇，本次最多读 {m} 篇",
        "tier.generate": "生成{label}报告",
        "tier.generating": "正在生成…",
        "tier.default": "默认",
        "tier.labelBrief": "精简",
        "tier.labelNormal": "正常",
        "tier.labelDeep": "详尽",
        "tier.taglineBrief": "约 1 屏：只留结论、必读与清单",
        "tier.taglineNormal": "3-5 屏：知识地图 + 观点谱系 + 可执行清单",
        "tier.taglineDeep": "8+ 屏：跨篇洞见 + 精读顺序 + 逐篇要点卡",
        "progress.title": "生成进度",
        "progress.stage.fetch": "抓取",
        "progress.stage.notes": "要点卡",
        "progress.stage.synthesize": "跨篇综合",
        "progress.stage.write": "成稿",
        "progress.queued": "排队中",
        "progress.count": "{done} / {total}",
        "progress.percent": "{n}%",
        "progress.cancel": "取消",
        "progress.cancelling": "正在取消…",
        "progress.cancelled": "已取消",
        "progress.failed": "生成失败",
        "progress.retry": "重试",
        "progress.done": "报告已生成",
        "progress.waiting": "等待开始…",
        "report.title": "报告",
        "report.copy": "复制全文",
        "report.copied": "已复制",
        "report.openDir": "打开报告目录",
        "report.dirCopied": "报告目录路径已复制，粘贴到资源管理器地址栏即可打开。",
        "report.dirMissing": "还没有可打开的报告目录。",
        "report.regenerate": "重新生成",
        "report.regenerating": "正在重新生成…",
        "report.path": "保存位置",
        "report.pathLine": "{msg}：{detail}",
        "report.articles": "共读 {n} 篇",
        "report.sourceChars": "原文 {n}k 字",
        "report.chars": "成稿 {n} 字",
        "report.minutes": "用时 {n} 分钟",
        "report.model": "模型 {model}",
        "report.history": "历史报告",
        "report.historyHint": "保存在本机；点一条重新打开。",
        "report.storage": "{n} 份 · 占用 {size}",
        "report.delete": "删除",
        "report.deleteConfirm": "确定删除这份报告吗？对应的磁盘文件也会一并删除，无法恢复。",
        "report.deleteAll": "清空全部",
        "report.clearConfirm": "确定清空全部历史报告吗？所有报告文件都会从磁盘删除，无法恢复。",
        "report.deleting": "正在删除…",
        "report.clearing": "正在清空…",
        "report.loading": "正在读取报告…",
        "report.tierBrief": "精简版",
        "report.tierNormal": "正常版",
        "report.tierDeep": "详尽版",
        "report.empty": "还没有报告",
        "err.network": "连不上本机服务，请确认 DSH 仍在运行。",
        "err.networkFix": "刷新页面；若仍失败，重启 DSH 后再打开本面板。",
        "err.timeout": "请求超时了，可能是知乎网络较慢。",
        "err.timeoutFix": "稍后重试；连续超时请检查网络，或重新一键登录 / 粘贴 Cookie。",
        "err.badResponse": "服务返回了无法识别的内容，可能版本不匹配。",
        "err.badResponseFix": "确认插件已更新到 v2 后重试；仍失败请截图反馈。",
        "err.unknown": "操作没有完成，请稍后重试。",
        "err.unknownFix": "确认网络与 Cookie 状态后重试；连续失败请重启 DSH。",
        "err.clipboard": "浏览器拒绝了剪贴板访问。",
        "err.clipboardFix": "点击页面任意位置后重试，或手动选中文本复制。",
        "err.dismiss": "知道了",
        "err.fix.auth": "在连接区点「一键登录（打开窗口扫码）」；或在「其他方式」里粘贴 zhihu.com 的整段 Cookie。",
        "err.fix.cookieExpired": "Cookie 已过期：重新点「一键登录（打开窗口扫码）」，或粘贴新的整段 Cookie。",
        "err.fix.rate": "请求太频繁，等 1-2 分钟后重试，或减少选中的篇数。",
        "err.fix.user": "检查用户名或主页链接是否正确；私密内容无法读取。",
        "err.fix.upstream": "稍后重试；若持续失败，换一个收藏夹或重新一键登录 / 粘贴 Cookie。",
        "err.fix.signature": "该接口需要签名，插件不做逆向；请用「一键登录（打开窗口扫码）」或粘贴 Cookie。",
        "err.msg.auth": "需要先连接知乎账号。",
        "err.msg.cookieExpired": "知乎 Cookie 已过期。",
        "err.msg.rate": "知乎限流了，请稍后再试。",
        "err.msg.user": "没有找到这个知乎用户。",
        "err.msg.upstream": "知乎暂时没有返回可用内容。",
        "err.msg.signature": "该登录方式需要签名，暂不支持。",
        "err.userMissing": "先输入用户名或主页链接。",
        "err.userMissingFix": "例如输入 zhihu，或粘贴 https://www.zhihu.com/people/zhihu。",
        "err.noCollections": "先勾选至少一个收藏夹或专栏。",
        "err.noCollectionsFix": "在「选择收藏夹」或「选择专栏」里勾选后再生成；没有内容时换一个人或刷新。",
        "err.reportFix": "回到「选夹」确认选择有效，再重试；若仍失败，重新一键登录或粘贴 Cookie。",
        "err.cookieShort": "Cookie 太短了，可能没有粘贴完整。",
        "err.cookieShortFix": "复制请求头里整段 Cookie（通常很长），再粘贴。",
        "common.loading": "加载中…",
        "common.articlesUnit": "篇",
        "common.minutesUnit": "分钟",
        "login": "账号连接",
        "loginHint": "点「一键登录（打开窗口扫码）」，在弹出的浏览器窗口里登录知乎；也可以展开「其他方式」手动粘贴 Cookie。凭据只保存在本机。",
        "verify": "验证并保存",
        "verifyOnly": "只验证",
        "clear": "清除凭据",
        "connected": "已连接",
        "notConnected": "未连接",
        "collections": "我的收藏夹",
        "refresh": "刷新",
        "selectAll": "全选",
        "items": "收藏内容",
        "tier": "报告档位",
        "generate": "生成报告",
        "demo": "试跑（内置示例）",
        "progress": "生成中",
        "report": "报告",
        "copy": "复制",
        "savedTo": "已保存到",
        "openFailed": "失败",
        "conn.oneClick": "一键登录（打开窗口扫码）",
        "conn.oneClickHint": "在本机打开一个浏览器小窗口，直达知乎登录页。扫码或账密登录后会自动连接，不需要 F12，也不用复制 Cookie。凭据只保存在本机。",
        "conn.loginStarting": "正在打开登录窗口…",
        "conn.loginWaiting": "已打开登录窗口：请在窗口里扫码 / 登录，完成后会自动连接",
        "conn.loginVerifying": "已读到登录信息，正在验证账号…",
        "conn.loginSuccess": "正在完成登录…",
        "conn.loginError": "登录失败",
        "conn.loginTimeout": "等待超时，登录窗口已关闭。",
        "conn.loginCancelled": "已取消登录（窗口已关闭）。",
        "conn.loginCancel": "取消",
        "conn.loginCancelling": "正在取消…",
        "conn.loginRetry": "重试",
        "conn.loginUsePaste": "改用粘贴",
        "conn.otherWays": "其他方式（手动粘贴 / 本机导入）",
        "conn.otherWaysHint": "打不开登录窗口或想手动连接时再用。",
        "conn.fallbackHint": "重试；或展开「其他方式」粘贴 Cookie。",
        "collections.expand": "展开条目",
        "collections.collapse": "收起条目",
        "collections.itemsLoading": "正在读取条目…",
        "collections.itemsError": "加载条目失败",
        "collections.itemsErrorLine": "{msg}：{detail}",
        "collections.itemsRetry": "重试",
        "collections.itemsEmpty": "这个收藏夹还没有内容",
        "collections.itemsEmptyHint": "点「刷新」重新读取，或换一个收藏夹。",
        "collections.loadMore": "加载更多（已加载 {n} 条）",
        "collections.loadingMore": "正在加载…",
        "collections.pickAll": "全选本收藏夹",
        "collections.pickNone": "清空本收藏夹",
        "collections.wholeTag": "整夹",
        "collections.partialTag": "已选 {n} 篇",
        "collections.selectedDetailed": "已选 {c} 个收藏夹 · 共 {n} 篇",
        "collections.overCap": "已选 {n} 篇，超出「{tier}」档上限（{cap} 篇）；生成时会先读逐篇勾选的文章，再按顺序读整夹，其余忽略。",
        "collections.wholeItemsHint": "整个收藏夹已选；取消整夹勾选后可逐篇挑选。",
        "collections.unreadableShort": "正文过短，暂不可选",
        "collections.unreadableNone": "没有可读正文",
        "collections.unreadableKind": "该类型暂不支持生成报告",
        "collections.emptyRow": "这个收藏夹是空的",
        "item.kind.answer": "回答",
        "item.kind.article": "文章",
        "item.kind.pin": "想法",
        "item.kind.zvideo": "视频",
        "item.excerptPlaceholder": "（暂无简介）",
        "item.upvotes": "赞 {n}",
        "err.noItems": "还没有勾选文章",
        "err.noItemsFix": "先展开收藏夹勾选具体文章，或直接勾选整个收藏夹，再生成报告。",
        "err.msg.invalidSelection": "选择无效。",
        "err.fix.invalidSelection": "请展开收藏夹勾选具体文章，或勾选整个收藏夹后再试。",
        "cite.title": "引用文章提问",
        "cite.hint": "展开收藏夹，在具体文章右侧点「引用」，选 1–8 篇后针对它们提问。回答默认只依据所选原文并做两轮核验，不盲从作者思路。",
        "cite.add": "引用",
        "cite.added": "已引用",
        "cite.remove": "移除",
        "cite.selected": "已引用 {n} 篇",
        "cite.empty": "还没有引用文章：展开收藏夹，在具体条目右侧点「引用」。",
        "cite.limit": "一次最多引用 {n} 篇，已到上限；先移除几篇再加入。",
        "cite.question": "你的问题",
        "cite.questionPlaceholder": "例如：这些文章里关于这件事的建议有哪些分歧？我该怎么做？",
        "cite.questionRequired": "先写下你要问的问题。",
        "cite.mode": "回答方式",
        "cite.modeVerify": "客观核验（默认）",
        "cite.modeVerifyHint": "对照所选原文交叉检查，区分文章事实、作者观点、我的推断与存疑；不盲从作者思路，不给没有依据的建议。",
        "cite.modeFollow": "按文章思路回答",
        "cite.modeFollowHint": "仅当你明确想沿用作者的分析框架时选择；仍会标注来源与不确定处。",
        "cite.ask": "引用这些文章回答",
        "cite.asking": "正在读取原文并核验…",
        "cite.answerTitle": "引用问答",
        "cite.verifiedTag": "已对照所选原文核验",
        "cite.followTag": "按文章思路",
        "cite.copy": "复制回答",
        "cite.copied": "已复制",
        "cite.sourcesTitle": "依据的文章",
        "cite.failures": "以下文章未能读取：{msg}",
        "cite.verifiedNote": "说明：核验是基于所选文章原文的交叉检查与逻辑一致性审查；插件不会联网核实外部事实，重要信息请回到原文或权威来源确认。",
        "cite.followNote": "说明：这是按文章思路整理的答案，不等于事实已核实；重要结论请另行核对。",
        "feedback.title": "功能反馈",
        "feedback.hint": "使用中遇到问题或有改进建议，欢迎联系作者；复制反馈模板时可按需附上插件版本与复现步骤。",
        "feedback.author": "作者：{name}",
        "feedback.zhihuId": "知乎 ID：{id}",
        "feedback.openProfile": "打开作者知乎主页",
        "feedback.copyTemplate": "复制反馈模板",
        "feedback.copied": "已复制反馈模板",
        "feedback.authorNote": "反馈渠道仅在本机生成链接或文本，插件不会自动上传任何内容。",
        "feedback.authorLabel": "作者",
        "feedback.idLabel": "知乎 ID",
        "feedback.versionLabel": "插件版本：{v}",
        "feedback.unknown": "未知",
        "feedback.loading": "反馈信息加载中…",
        "sources.selectedDetailed": "已选 {c} 个来源 · 共 {n} 篇",
        "columns.title": "选择专栏（关注 / 收藏）",
        "columns.hint": "这里列出你关注的专栏，以及你手动收藏到本机的专栏链接；可整列勾选，或展开逐篇挑选。切到他人主页时只列出对方关注的公开专栏。",
        "columns.addPlaceholder": "粘贴专栏首页链接或 c_ 开头的专栏 id",
        "columns.add": "收藏专栏",
        "columns.adding": "正在保存…",
        "columns.addHint": "知乎接口不提供“收藏的专栏”清单，所以这里把你粘贴的专栏链接保存在本机偏好里，下次直接出现。",
        "columns.loading": "正在读取关注的专栏…",
        "columns.empty": "还没有关注或收藏任何专栏",
        "columns.emptyHint": "确认这个账号关注过专栏，或在上面粘贴一个专栏链接收藏到本机。",
        "columns.untitled": "未命名专栏",
        "columns.countUnknown": "篇数未知",
        "columns.savedTag": "本机收藏",
        "columns.removeSaved": "移除收藏",
        "columns.pickAll": "全选本专栏",
        "columns.pickNone": "清空本专栏",
        "columns.selectedDetailed": "已选 {c} 个专栏 · 共 {n} 篇",
        "columns.invalid": "无法识别这个专栏链接或 id。",
        "columns.invalidFix": "请粘贴形如 https://zhuanlan.zhihu.com/c_123456 的专栏链接，或 c_123456 / 纯数字专栏 id。"
      }
    };
    let localeService = null;
    let boundTranslate = null;

    function activeLang() {
      try {
        const active = localeService && typeof localeService.getLocale === 'function' ? localeService.getLocale().active : '';
        if (active && MESSAGES[active]) return active;
        if (active && String(active).toLowerCase().indexOf('zh') === 0) return 'zh';
        if (active && String(active).toLowerCase().indexOf('en') === 0) return 'en';
      } catch {
        /* fall back to the bundled language */
      }
      return 'zh';
    }

    function interpolate(text, vars) {
      let out = String(text);
      for (const name of Object.keys(vars || {})) out = out.split(`{${name}}`).join(String(vars[name]));
      return out;
    }

    function t(key, vars) {
      let value;
      if (boundTranslate) {
        try {
          value = boundTranslate(key);
        } catch {
          value = undefined;
        }
      }
      if (!value || value === key) {
        const dict = MESSAGES[activeLang()] || MESSAGES.zh;
        value = dict[key] || MESSAGES.zh[key] || key;
      }
      return vars ? interpolate(value, vars) : value;
    }

    /* ---------------- errors ---------------- */

    const CODE_META = {
      AUTH_REQUIRED: { message: 'err.msg.auth', fix: 'err.fix.auth' },
      COOKIE_EXPIRED: { message: 'err.msg.cookieExpired', fix: 'err.fix.cookieExpired' },
      RATE_LIMITED: { message: 'err.msg.rate', fix: 'err.fix.rate' },
      USER_NOT_FOUND: { message: 'err.msg.user', fix: 'err.fix.user' },
      UPSTREAM: { message: 'err.msg.upstream', fix: 'err.fix.upstream' },
      SIGNATURE_REQUIRED: { message: 'err.msg.signature', fix: 'err.fix.signature' },
      INVALID_SELECTION: { message: 'err.msg.invalidSelection', fix: 'err.fix.invalidSelection' },
    };

    class UiError extends Error {
      constructor(message, fix, code) {
        super(message);
        this.name = 'UiError';
        this.fix = fix || '';
        this.code = code;
      }
    }

    function hasCjk(text) {
      return /[\u3400-\u4dbf\u4e00-\u9fff]/.test(String(text || ''));
    }

    function localizeError(detail, fallbackMessage) {
      const code = detail && detail.code;
      const meta = code ? CODE_META[code] : undefined;
      const raw = String((detail && detail.message) || '');
      const message =
        meta && activeLang() !== 'zh'
          ? t(meta.message)
          : hasCjk(raw)
            ? raw
            : meta
              ? t(meta.message)
              : fallbackMessage || t('err.unknown');
      const fix = meta ? t(meta.fix) : (detail && detail.fix) || t('err.unknownFix');
      return new UiError(message, fix, code);
    }

    function toUiError(cause) {
      if (cause instanceof UiError) return cause;
      if (cause && typeof cause === 'object') return localizeError(cause, t('err.unknown'));
      return new UiError(String(cause || t('err.unknown')), t('err.unknownFix'));
    }

    async function api(pathname, options = {}) {
      const method = options.method || 'GET';
      const body = options.body;
      const timeout = options.timeout || 60000;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
      let response;
      try {
        response = await fetch(`${ENDPOINT}${pathname}`, {
          method,
          headers: body === undefined ? undefined : { 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          credentials: 'same-origin',
          signal: controller ? controller.signal : undefined,
        });
      } catch (cause) {
        if (cause && cause.name === 'AbortError') throw new UiError(t('err.timeout'), t('err.timeoutFix'));
        throw new UiError(t('err.network'), t('err.networkFix'));
      } finally {
        if (timer) clearTimeout(timer);
      }
      const text = await response.text();
      let data;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new UiError(t('err.badResponse'), t('err.badResponseFix'));
      }
      if (data && data.ok === false) throw localizeError(data.error || data, t('err.unknown'));
      if (!response.ok) throw localizeError(data && data.error ? data.error : data, t('err.unknown'));
      return data;
    }

    async function copyText(text) {
      try {
        if (!navigator || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard');
        await navigator.clipboard.writeText(text);
      } catch {
        throw new UiError(t('err.clipboard'), t('err.clipboardFix'));
      }
    }

    /* ---------------- helpers ---------------- */

    function numberOf(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number : 0;
    }

    function canonicalTier(value) {
      const key = String(value || '').trim().toLowerCase();
      if (key === 'deep' || key === 'detailed' || key === '详尽') return 'deep';
      if (key === 'brief' || key === '精简') return 'brief';
      return 'normal';
    }

    function tierLabelKey(key) {
      return key === 'brief' ? 'tier.labelBrief' : key === 'deep' ? 'tier.labelDeep' : 'tier.labelNormal';
    }

    function tierTaglineKey(key) {
      return key === 'brief' ? 'tier.taglineBrief' : key === 'deep' ? 'tier.taglineDeep' : 'tier.taglineNormal';
    }

    function reportTierKey(key) {
      return key === 'brief' ? 'report.tierBrief' : key === 'deep' ? 'report.tierDeep' : 'report.tierNormal';
    }

    function estimateMinutes(cap) {
      const count = numberOf(cap);
      if (!count) return '—';
      const low = Math.max(1, Math.round(count * 0.08));
      const high = Math.max(low + 1, Math.round(count * 0.16));
      return `${low}-${high}`;
    }

    function parseUserInput(raw) {
      const text = String(raw || '').trim();
      if (!text) return '';
      const match = text.match(/zhihu\.com\/people\/([^/?#\s]+)/i);
      if (match) {
        try {
          return decodeURIComponent(match[1]);
        } catch {
          return match[1];
        }
      }
      if (/^https?:\/\//i.test(text)) return '';
      return text.replace(/^@/, '').replace(/[?#].*$/, '').trim();
    }

    function dirOf(filePath) {
      const text = String(filePath || '');
      return text.replace(/[\\/][^\\/]*$/, '');
    }

    function formatDate(value) {
      if (!value) return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      try {
        return date.toLocaleDateString(activeLang() === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
      } catch {
        return String(value);
      }
    }

    function formatSize(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }

    const FALLBACK_TIERS = [
      { key: 'brief', chars: 1000, maxArticles: 40 },
      { key: 'normal', chars: 3800, maxArticles: 70 },
      { key: 'deep', chars: 10000, maxArticles: 120 },
    ];
    const MAX_CITED_ARTICLES = 8;

    /* ---------------- style ---------------- */

    const STYLE = `
.dshzd { display:flex; flex-direction:column; gap:14px; padding:18px 20px 28px; color:inherit; font-size:13px; line-height:1.6; min-width:0; box-sizing:border-box; width:100%; height:100%; flex:1 1 auto; min-height:0; overflow-y:auto; }
.dshzd > * { flex:none; }
.dshzd * { min-width:0; }
.dshzd-list > *, .dshzd-entries > *, .dshzd-collections > * { flex:none; }
.dshzd-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.dshzd-title { font-size:16px; font-weight:600; letter-spacing:.01em; }
.dshzd-sub { opacity:.62; font-size:12px; margin-top:2px; }
.dshzd-chip { display:inline-flex; align-items:center; gap:6px; padding:3px 9px; border-radius:999px; font-size:11px; border:1px solid color-mix(in srgb, currentColor 16%, transparent); opacity:.9; white-space:nowrap; max-width:100%; overflow:hidden; text-overflow:ellipsis; }
.dshzd-chip.ok { border-color: color-mix(in srgb, #22a06b 45%, transparent); color:#22a06b; }
.dshzd-chip.warn { border-color: color-mix(in srgb, #d9822b 45%, transparent); color:#c9772a; }
.dshzd-dot { width:6px; height:6px; border-radius:999px; background:currentColor; flex:none; }
.dshzd-steps { display:flex; gap:4px; overflow-x:auto; padding:1px 0 3px; scrollbar-width:none; }
.dshzd-steps::-webkit-scrollbar { display:none; }
.dshzd-step { display:flex; align-items:center; gap:5px; flex:none; padding:3px 8px; border-radius:999px; border:1px solid color-mix(in srgb, currentColor 12%, transparent); font-size:11px; white-space:nowrap; opacity:.45; }
.dshzd-step b { font-size:10px; font-weight:600; opacity:.75; }
.dshzd-step.done { opacity:.8; }
.dshzd-step.done b { color:#22a06b; }
.dshzd-step.active { opacity:1; border-color: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 9%, transparent); }
.dshzd-card { border:1px solid color-mix(in srgb, currentColor 13%, transparent); border-radius:10px; padding:14px 16px; background: color-mix(in srgb, currentColor 3%, transparent); display:flex; flex-direction:column; gap:10px; min-width:0; }
.dshzd-card h4 { margin:0; font-size:12.5px; font-weight:600; letter-spacing:.02em; opacity:.85; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.dshzd-card h4 > span:last-child { min-width:0; }
.dshzd-hint { font-size:11.5px; opacity:.6; line-height:1.55; }
.dshzd-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; }
.dshzd-login-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; }
.dshzd-spinner { width:14px; height:14px; border:2px solid color-mix(in srgb, currentColor 22%, transparent); border-top-color: var(--dsw-alias-accent-primary, #2f6fed); border-radius:999px; animation: dshzd-spin .8s linear infinite; flex:none; }
@keyframes dshzd-spin { to { transform: rotate(360deg); } }
.dshzd-btn { appearance:none; border:1px solid color-mix(in srgb, currentColor 18%, transparent); background:transparent; color:inherit; border-radius:7px; padding:5px 11px; font-size:12px; cursor:pointer; line-height:1.5; white-space:nowrap; }
.dshzd-btn:hover:not(:disabled) { background: color-mix(in srgb, currentColor 7%, transparent); }
.dshzd-btn:disabled { opacity:.45; cursor:not-allowed; }
.dshzd-btn.primary { background: var(--dsw-alias-accent-primary, #2f6fed); border-color: transparent; color: var(--dsw-alias-text-on-accent, #fff); }
.dshzd-btn.primary:hover:not(:disabled) { background: var(--dsw-alias-accent-primary, #2f6fed); filter:brightness(1.06); }
.dshzd-btn.ghost { border-color: transparent; opacity:.75; }
.dshzd-input, .dshzd-textarea, .dshzd-num { width:100%; box-sizing:border-box; border:1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius:8px; background: color-mix(in srgb, currentColor 2%, transparent); color:inherit; font:inherit; padding:8px 10px; resize:vertical; }
.dshzd-num { width:58px; padding:5px 7px; }
.dshzd-textarea { min-height:74px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11.5px; line-height:1.5; }
.dshzd-input:focus, .dshzd-textarea:focus, .dshzd-num:focus { outline: 2px solid color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 45%, transparent); outline-offset:0; }
.dshzd-list { display:flex; flex-direction:column; gap:2px; max-height:280px; overflow:auto; padding-right:2px; }
.dshzd-item { display:flex; align-items:flex-start; gap:9px; padding:7px 8px; border-radius:7px; cursor:pointer; min-width:0; }
.dshzd-item:hover { background: color-mix(in srgb, currentColor 5%, transparent); }
.dshzd-item input { margin:3px 0 0; accent-color: var(--dsw-alias-accent-primary, #2f6fed); flex:none; }
.dshzd-item-main { min-width:0; flex:1; }
.dshzd-item-title { font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshzd-item-meta { font-size:11px; opacity:.55; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshzd-report-row { align-items:center; cursor:default; }
.dshzd-report-row .dshzd-item-main { cursor:pointer; }
.dshzd-report-row .dshzd-item-main:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 55%, transparent); outline-offset:1px; border-radius:5px; }
.dshzd-report-history { max-height:280px; overflow-y:auto; }
.dshzd-report-history-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
.dshzd-user { display:flex; align-items:center; gap:10px; min-width:0; }
.dshzd-avatar { width:40px; height:40px; border-radius:999px; object-fit:cover; flex:none; background: color-mix(in srgb, currentColor 10%, transparent); }
.dshzd-avatar-fallback { display:flex; align-items:center; justify-content:center; font-size:15px; font-weight:600; opacity:.75; }
.dshzd-user-main { min-width:0; flex:1; display:flex; flex-direction:column; gap:1px; }
.dshzd-user-name { font-size:13px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshzd-user-meta { font-size:11px; opacity:.62; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshzd-user-stats { display:flex; gap:10px; flex-wrap:wrap; font-size:11px; opacity:.62; }
.dshzd-tiers { display:grid; grid-template-columns:repeat(auto-fit, minmax(82px, 1fr)); gap:8px; }
.dshzd-tier { border:1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius:9px; padding:9px 10px; cursor:pointer; display:flex; flex-direction:column; gap:2px; min-width:0; }
.dshzd-tier:hover { background: color-mix(in srgb, currentColor 4%, transparent); }
.dshzd-tier:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 45%, transparent); outline-offset:1px; }
.dshzd-tier.active { border-color: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 62%, transparent); background: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 9%, transparent); }
.dshzd-tier b { font-size:12.5px; font-weight:600; }
.dshzd-tier.active b { color: var(--dsw-alias-accent-primary, #2f6fed); }
.dshzd-tier span { font-size:10.5px; opacity:.6; }
.dshzd-tier .dshzd-tier-tagline { opacity:.48; line-height:1.45; }
.dshzd-progress { height:4px; border-radius:999px; background: color-mix(in srgb, currentColor 12%, transparent); overflow:hidden; }
.dshzd-progress > div { height:100%; background: var(--dsw-alias-accent-primary, #2f6fed); transition: width .4s ease; }
.dshzd-progress.indeterminate > div { width:38% !important; animation: dshzd-slide 1.3s ease-in-out infinite; }
@keyframes dshzd-slide { 0% { margin-left:-40%; } 100% { margin-left:100%; } }
.dshzd-stages { display:flex; gap:3px; flex-wrap:wrap; }
.dshzd-stage { display:flex; align-items:center; gap:5px; padding:2px 6px; border-radius:6px; font-size:11px; opacity:.42; }
.dshzd-stage-dot { width:6px; height:6px; border-radius:999px; background:currentColor; flex:none; }
.dshzd-stage.active { opacity:1; background: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 8%, transparent); }
.dshzd-stage.done { opacity:.85; }
.dshzd-stage.done .dshzd-stage-dot { background:#22a06b; }
.dshzd-err { border:1px solid color-mix(in srgb, #d14343 42%, transparent); background: color-mix(in srgb, #d14343 8%, transparent); color:#c0392b; border-radius:8px; padding:8px 11px; font-size:12px; white-space:pre-wrap; word-break:break-word; }
.dshzd-err-msg { font-weight:600; }
.dshzd-err-fix { margin-top:3px; opacity:.85; font-weight:400; }
.dshzd-err-actions { margin-top:7px; }
.dshzd-report { border:1px solid color-mix(in srgb, currentColor 13%, transparent); border-radius:10px; padding:18px 22px; max-height:60vh; overflow:auto; background: color-mix(in srgb, currentColor 2%, transparent); }
.dshzd-report h1 { font-size:18px; margin:0 0 10px; line-height:1.45; }
.dshzd-report h2 { font-size:14.5px; margin:20px 0 8px; padding-top:14px; border-top:1px solid color-mix(in srgb, currentColor 10%, transparent); }
.dshzd-report h3 { font-size:13px; margin:14px 0 6px; }
.dshzd-report p { margin:7px 0; }
.dshzd-report ul, .dshzd-report ol { margin:7px 0; padding-left:20px; }
.dshzd-report li { margin:3px 0; }
.dshzd-report blockquote { margin:10px 0; padding:7px 12px; border-left:2px solid color-mix(in srgb, currentColor 22%, transparent); opacity:.8; font-size:12px; }
.dshzd-report hr { border:none; border-top:1px dashed color-mix(in srgb, currentColor 18%, transparent); margin:16px 0; }
.dshzd-report code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11.5px; background: color-mix(in srgb, currentColor 8%, transparent); padding:1px 4px; border-radius:4px; }
.dshzd-report table { border-collapse:collapse; margin:10px 0; font-size:12px; width:100%; }
.dshzd-report th, .dshzd-report td { border:1px solid color-mix(in srgb, currentColor 15%, transparent); padding:5px 8px; text-align:left; vertical-align:top; }
.dshzd-report th { background: color-mix(in srgb, currentColor 6%, transparent); font-weight:600; }
.dshzd-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; opacity:.7; word-break:break-all; }
.dshzd-empty { font-size:12px; opacity:.55; padding:6px 2px; }
.dshzd-scroll { max-height:220px; overflow:auto; }
.dshzd-meta-row { display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:11px; opacity:.62; }
.dshzd-details { border:1px solid color-mix(in srgb, currentColor 12%, transparent); border-radius:8px; padding:8px 10px; }
.dshzd-details summary { cursor:pointer; font-size:12px; opacity:.72; }
.dshzd-details p { margin:6px 0 0; font-size:11.5px; opacity:.6; line-height:1.6; }
.dshzd-details .dshzd-list { margin-top:6px; }
.dshzd-collections { display:flex; flex-direction:column; gap:4px; }
.dshzd-collection { border:1px solid color-mix(in srgb, currentColor 11%, transparent); border-radius:8px; overflow:hidden; min-width:0; }
.dshzd-collection-head { display:flex; align-items:center; gap:7px; padding:5px 7px; flex-wrap:wrap; cursor:default; }
.dshzd-collection-head:hover { background: color-mix(in srgb, currentColor 4%, transparent); }
.dshzd-collection-head > input[type="checkbox"] { margin:0; accent-color: var(--dsw-alias-accent-primary, #2f6fed); flex:none; }
.dshzd-expand { appearance:none; border:1px solid color-mix(in srgb, currentColor 16%, transparent); background:transparent; color:inherit; border-radius:6px; padding:2px 6px; font-size:11px; line-height:1.5; cursor:pointer; white-space:nowrap; flex:none; }
.dshzd-expand:hover { background: color-mix(in srgb, currentColor 6%, transparent); }
.dshzd-expand:focus-visible, .dshzd-item input:focus-visible, .dshzd-btn:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 55%, transparent); outline-offset:1px; }
.dshzd-collection-head .dshzd-item-main { flex:1; min-width:80px; }
.dshzd-tag { flex:none; font-size:10px; padding:1px 7px; border-radius:999px; border:1px solid color-mix(in srgb, currentColor 18%, transparent); opacity:.8; white-space:nowrap; }
.dshzd-tag.whole { border-color: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 55%, transparent); color: var(--dsw-alias-accent-primary, #2f6fed); }
.dshzd-items-panel { border-top:1px solid color-mix(in srgb, currentColor 9%, transparent); padding:7px 8px 8px 10px; display:flex; flex-direction:column; gap:6px; min-width:0; }
.dshzd-entries { display:flex; flex-direction:column; gap:2px; max-height:320px; overflow:auto; }
.dshzd-entry { cursor:pointer; align-items:flex-start; }
.dshzd-entry > label { display:flex; align-items:flex-start; gap:8px; flex:1 1 auto; min-width:0; cursor:pointer; }
.dshzd-entry.disabled { cursor:not-allowed; opacity:.72; }
.dshzd-entry.disabled > label { cursor:default; }
.dshzd-entry input { margin-top:4px; }
.dshzd-cite-btn { flex:none; align-self:flex-start; margin-top:2px; white-space:nowrap; padding:2px 8px; font-size:11px; }
.dshzd-cite-btn.active { border-color: color-mix(in srgb, var(--dsw-alias-accent-primary, #2f6fed) 55%, transparent); color: var(--dsw-alias-accent-primary, #2f6fed); }
.dshzd-cite-list { display:flex; flex-direction:column; gap:6px; }
.dshzd-cite-item { display:flex; align-items:center; gap:8px; padding:6px 8px; border:1px solid color-mix(in srgb, currentColor 11%, transparent); border-radius:7px; font-size:12px; }
.dshzd-cite-item > span { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshzd-ask-text { white-space:pre-wrap; word-break:break-word; }
.dshzd-excerpt { font-size:11px; opacity:.64; line-height:1.45; margin-top:2px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; white-space:normal; word-break:break-word; }
.dshzd-unreadable { font-size:10.5px; opacity:.65; margin-top:2px; }
.dshzd-warn { border:1px solid color-mix(in srgb, #d9822b 45%, transparent); background: color-mix(in srgb, #d9822b 8%, transparent); color:#b36b1f; border-radius:7px; padding:6px 9px; font-size:11.5px; line-height:1.5; }
.dshzd-items-error { font-size:11.5px; padding:6px 9px; }
.dshzd-item-loading { display:flex; align-items:center; gap:7px; }
`;

    /* ---------------- markdown ---------------- */

    function inlineNodes(text, keyPrefix) {
      const parts = [];
      const regex = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
      let last = 0;
      let match;
      let index = 0;
      while ((match = regex.exec(text)) !== null) {
        if (match.index > last) parts.push(text.slice(last, match.index));
        const token = match[0];
        if (token.startsWith('**')) parts.push(h('strong', { key: `${keyPrefix}-b${index}` }, token.slice(2, -2)));
        else parts.push(h('code', { key: `${keyPrefix}-c${index}` }, token.slice(1, -1)));
        last = match.index + token.length;
        index += 1;
      }
      if (last < text.length) parts.push(text.slice(last));
      return parts.length ? parts : [text];
    }

    function renderTable(rows, key) {
      const header = rows[0];
      const body = rows.slice(1).filter((row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell.trim())));
      const split = (line) =>
        line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());
      return h(
        'table',
        { key },
        h('thead', null, h('tr', null, split(header).map((cell, i) => h('th', { key: i }, inlineNodes(cell, `th${key}${i}`))))),
        body.length
          ? h(
              'tbody',
              null,
              body.map((line, r) => h('tr', { key: r }, split(line).map((cell, c) => h('td', { key: c }, inlineNodes(cell, `td${key}${r}${c}`))))),
            )
          : null,
      );
    }

    function renderMarkdown(markdown) {
      const lines = String(markdown || '').split(/\r?\n/);
      const out = [];
      let list = null;
      let table = null;
      const flushList = () => {
        if (!list) return;
        out.push(h(list.ordered ? 'ol' : 'ul', { key: `l${out.length}` }, list.items.map((item, i) => h('li', { key: i }, inlineNodes(item, `li${out.length}${i}`)))));
        list = null;
      };
      const flushTable = () => {
        if (!table) return;
        if (table.rows.length >= 2) out.push(renderTable(table.rows, `t${out.length}`));
        table = null;
      };
      lines.forEach((line, index) => {
        const key = `ln${index}`;
        if (/^\s*\|.*\|\s*$/.test(line)) {
          flushList();
          if (!table) table = { rows: [] };
          table.rows.push(line);
          return;
        }
        flushTable();
        if (/^\s*([-*+])\s+/.test(line)) {
          if (!list || list.ordered) {
            flushList();
            list = { ordered: false, items: [] };
          }
          list.items.push(line.replace(/^\s*[-*+]\s+/, ''));
          return;
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
          if (!list || !list.ordered) {
            flushList();
            list = { ordered: true, items: [] };
          }
          list.items.push(line.replace(/^\s*\d+[.)]\s+/, ''));
          return;
        }
        flushList();
        if (!line.trim()) return;
        const heading = line.match(/^(#{1,6})\s+(.*)$/);
        if (heading) {
          out.push(h(`h${Math.min(6, heading[1].length)}`, { key }, inlineNodes(heading[2], key)));
          return;
        }
        if (/^(---|\*\*\*|___)\s*$/.test(line)) {
          out.push(h('hr', { key }));
          return;
        }
        if (/^>\s?/.test(line)) {
          out.push(h('blockquote', { key }, inlineNodes(line.replace(/^>\s?/, ''), key)));
          return;
        }
        out.push(h('p', { key }, inlineNodes(line, key)));
      });
      flushList();
      flushTable();
      return out;
    }

    /* ---------------- icon ---------------- */

    // sidebar.panellist 的 ownerProps 是 { size, active }：方块边长由侧边栏给定，
    // 选中态用略粗的描边回应，避免放大后线条发虚。
    function ZhihuDigestIcon({ size = 20, active = false } = {}) {
      const edge = Number.isFinite(size) && size > 0 ? size : 20;
      return h(
        'svg',
        {
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2 : 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('rect', { x: 4, y: 3.5, width: 12, height: 17, rx: 2.6 }),
        h('path', { d: 'M8 8h4.4' }),
        h('path', { d: 'M8 11.4h3.2' }),
        h('circle', { cx: 17.2, cy: 15.4, r: 3.2 }),
        h('path', { d: 'M19.6 17.8 22 20.2' }),
      );
    }

    /* ---------------- pieces ---------------- */

    function Section({ title, hint, children, actions }) {
      return h(
        'section',
        { className: 'dshzd-card' },
        h('h4', null, title, actions && actions.length ? h('span', { style: { marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' } }, actions) : null),
        hint ? h('div', { className: 'dshzd-hint' }, hint) : null,
        children,
      );
    }

    function UserCard({ user, collectionCount, isSelf }) {
      const name = (user && (user.name || user.token)) || t('user.unknown');
      const avatar = user && (user.avatarUrl || user.avatar);
      const answers = numberOf(user && user.answerCount);
      const articles = numberOf(user && user.articleCount);
      const initial = String(name).slice(0, 1).toUpperCase();
      return h(
        'div',
        { className: 'dshzd-user' },
        avatar
          ? h('img', {
              className: 'dshzd-avatar',
              src: avatar,
              alt: '',
              onError: (event) => {
                event.currentTarget.style.visibility = 'hidden';
              },
            })
          : h('div', { className: 'dshzd-avatar dshzd-avatar-fallback' }, initial || '?'),
        h(
          'div',
          { className: 'dshzd-user-main' },
          h('div', { className: 'dshzd-user-name' }, isSelf ? `${name} · ${t('user.you')}` : name),
          user && user.headline ? h('div', { className: 'dshzd-user-meta' }, user.headline) : null,
          h(
            'div',
            { className: 'dshzd-user-stats' },
            collectionCount !== undefined && collectionCount !== null
              ? h('span', { key: 'c' }, `${collectionCount} ${t('user.collectionsCount')}`)
              : null,
            answers ? h('span', { key: 'a' }, `${answers} ${t('user.answers')}`) : null,
            articles ? h('span', { key: 'r' }, `${articles} ${t('user.articles')}`) : null,
          ),
        ),
      );
    }

    function ErrorBanner({ error, onDismiss }) {
      if (!error) return null;
      return h(
        'div',
        { className: 'dshzd-err', role: 'alert' },
        h('div', { className: 'dshzd-err-msg' }, error.message),
        error.fix ? h('div', { className: 'dshzd-err-fix' }, error.fix) : null,
        h(
          'div',
          { className: 'dshzd-err-actions' },
          h(
            'div',
            { className: 'dshzd-row' },
            error.onRetry
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshzd-btn',
                    onClick: () => {
                      try {
                        error.onRetry();
                      } catch {
                        /* best effort */
                      }
                    },
                  },
                  t('collections.itemsRetry'),
                )
              : null,
            h('button', { type: 'button', className: 'dshzd-btn ghost', onClick: onDismiss }, t('err.dismiss')),
          ),
        ),
      );
    }

    /* ---------------- page ---------------- */

    function ZhihuDigestPage() {
      const [status, setStatus] = useState(null);
      const [statusLoading, setStatusLoading] = useState(true);
      const [cookieInput, setCookieInput] = useState('');
      const [otherOpen, setOtherOpen] = useState(false);
      const [login, setLogin] = useState(null);
      const [busy, setBusy] = useState('');
      const [error, setError] = useState(null);
      const [target, setTarget] = useState(null);
      const [userInput, setUserInput] = useState('');
      const [collections, setCollections] = useState([]);
      const [collectionsLoading, setCollectionsLoading] = useState(false);
      const [columns, setColumns] = useState([]);
      const [columnsLoading, setColumnsLoading] = useState(false);
      const [columnsError, setColumnsError] = useState(null);
      const [columnInput, setColumnInput] = useState('');
      const [columnPicker, setColumnPicker] = useState({});
      const [expandedColumns, setExpandedColumns] = useState({});
      const [columnItems, setColumnItems] = useState({});
      const [picker, setPicker] = useState({});
      const [expanded, setExpanded] = useState({});
      const [itemsByCollection, setItemsByCollection] = useState({});
      const [firstN, setFirstN] = useState('3');
      const [tier, setTier] = useState('normal');
      const [job, setJob] = useState(null);
      const [markdown, setMarkdown] = useState('');
      const [reportMeta, setReportMeta] = useState(null);
      const [reportPath, setReportPath] = useState('');
      const [copyState, setCopyState] = useState('');
      const [dirHint, setDirHint] = useState('');
      const [reports, setReports] = useState([]);
      const [reportStorage, setReportStorage] = useState({ count: 0, bytes: 0 });
      const [citations, setCitations] = useState({});
      const [question, setQuestion] = useState('');
      const [askMode, setAskMode] = useState('verify');
      const [askAnswer, setAskAnswer] = useState('');
      const [askMeta, setAskMeta] = useState(null);
      const [askCopy, setAskCopy] = useState('');
      const [feedback, setFeedback] = useState(null);
      const [feedbackCopy, setFeedbackCopy] = useState('');
      const [lastRequest, setLastRequest] = useState(null);
      const [localeRev, setLocaleRev] = useState(0);
      const mounted = useRef(true);
      const generationRef = useRef(0);
      const inflightRef = useRef({});
      void localeRev;

      const guard = useCallback(async (label, run) => {
        setBusy(label);
        setError(null);
        try {
          return await run();
        } catch (cause) {
          if (mounted.current) setError(toUiError(cause));
          return undefined;
        } finally {
          if (mounted.current) setBusy('');
        }
      }, []);

      const loadReports = useCallback(async () => {
        try {
          const data = await api('reports');
          if (!mounted.current) return;
          setReports(Array.isArray(data.reports) ? data.reports : []);
          if (data.storage && typeof data.storage === 'object') {
            setReportStorage({ count: Number(data.storage.count) || 0, bytes: Number(data.storage.bytes) || 0 });
          }
        } catch {
          /* report history is optional */
        }
      }, []);

      const refreshStatus = useCallback(async () => {
        const data = await api('status');
        if (!mounted.current) return data;
        setStatus(data);
        setTier(canonicalTier(data && data.prefs ? data.prefs.tier : 'normal'));
        return data;
      }, []);

      const resetSelection = useCallback(() => {
        generationRef.current += 1;
        inflightRef.current = {};
        setPicker({});
        setColumnPicker({});
        setExpanded({});
        setExpandedColumns({});
        setItemsByCollection({});
        setColumnItems({});
        setCitations({});
        setAskAnswer('');
        setAskMeta(null);
      }, []);

      const loadItemsPage = useCallback(async (collectionId, offset, token, append) => {
        const generation = generationRef.current;
        const inflightKey = `${token || ''}|${generation}|${collectionId}:${offset}`;
        if (inflightRef.current[inflightKey]) return;
        const marker = {};
        inflightRef.current[inflightKey] = marker;
        setItemsByCollection((previous) => {
          const current = previous[collectionId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
          return { ...previous, [collectionId]: { ...current, loadingOffset: offset, error: null, errorOffset: null } };
        });
        try {
          const params = new URLSearchParams();
          params.set('collectionId', collectionId);
          if (token) params.set('token', token);
          params.set('offset', String(offset));
          params.set('limit', '20');
          const data = await api(`items?${params.toString()}`);
          if (!mounted.current || generation !== generationRef.current) return;
          const rows = Array.isArray(data.items) ? data.items : [];
          setItemsByCollection((previous) => {
            const current = previous[collectionId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
            const baseItems = append || offset > 0 ? current.items : [];
            const seen = new Set(baseItems.map((row) => row.key));
            const merged = baseItems.slice();
            for (const row of rows) {
              if (!row || !row.key || seen.has(row.key)) continue;
              seen.add(row.key);
              merged.push(row);
            }
            const paging = data.paging || {};
            const hasMore = Boolean(paging.hasMore);
            const nextOffset = paging.nextOffset !== undefined && paging.nextOffset !== null ? paging.nextOffset : hasMore ? offset + rows.length : null;
            return {
              ...previous,
              [collectionId]: { ...current, items: merged, loaded: true, loadingOffset: null, error: null, errorOffset: null, hasMore, nextOffset },
            };
          });
        } catch (cause) {
          if (!mounted.current || generation !== generationRef.current) return;
          const uiError = toUiError(cause);
          setItemsByCollection((previous) => {
            const current = previous[collectionId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
            return { ...previous, [collectionId]: { ...current, loadingOffset: null, error: uiError, errorOffset: offset, loaded: current.loaded } };
          });
        } finally {
          if (inflightRef.current[inflightKey] === marker) delete inflightRef.current[inflightKey];
        }
      }, []);

      const loadCollections = useCallback(async (token, keepSelection) => {
        setCollectionsLoading(true);
        setError(null);
        generationRef.current += 1;
        inflightRef.current = {};
        if (!keepSelection) {
          setPicker({});
          setColumnPicker({});
          setExpanded({});
          setExpandedColumns({});
          setItemsByCollection({});
          setColumnItems({});
          setCitations({});
          setAskAnswer('');
          setAskMeta(null);
        }
        try {
          const suffix = token ? `collections?token=${encodeURIComponent(token)}` : 'collections';
          const data = await api(suffix);
          if (!mounted.current) return;
          const list = Array.isArray(data.collections) ? data.collections : [];
          setCollections(list);
          if (keepSelection) {
            setPicker((previous) => {
              const next = {};
              for (const row of list) {
                const picked = previous[row.id];
                if (picked && picked.whole) next[row.id] = { whole: true };
              }
              return next;
            });
            setExpanded({});
            setItemsByCollection({});
            setExpandedColumns({});
            setColumnItems({});
            generationRef.current += 1;
            inflightRef.current = {};
          }
        } catch (cause) {
          if (!mounted.current) return;
          const uiError = toUiError(cause);
          if (keepSelection) {
            uiError.onRetry = () => {
              void loadCollections(token, true);
            };
            setItemsByCollection((previous) => {
              let changed = false;
              const next = {};
              for (const [id, entry] of Object.entries(previous)) {
                if (entry && entry.loadingOffset !== null && entry.loadingOffset !== undefined) {
                  next[id] = { ...entry, loadingOffset: null };
                  changed = true;
                } else {
                  next[id] = entry;
                }
              }
              return changed ? next : previous;
            });
          } else {
            setCollections([]);
            setPicker({});
            setColumnPicker({});
            setExpanded({});
            setItemsByCollection({});
            setExpandedColumns({});
            setColumnItems({});
            generationRef.current += 1;
            inflightRef.current = {};
          }
          setError(uiError);
        } finally {
          if (mounted.current) setCollectionsLoading(false);
        }
      }, []);

      const loadColumnItemsPage = useCallback(async (columnId, offset, token, append) => {
        const generation = generationRef.current;
        const inflightKey = `col|${token || ''}|${generation}|${columnId}:${offset}`;
        if (inflightRef.current[inflightKey]) return;
        const marker = {};
        inflightRef.current[inflightKey] = marker;
        setColumnItems((previous) => {
          const current = previous[columnId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
          return { ...previous, [columnId]: { ...current, loadingOffset: offset, error: null, errorOffset: null } };
        });
        try {
          const params = new URLSearchParams();
          params.set('columnId', columnId);
          if (token) params.set('token', token);
          params.set('offset', String(offset));
          params.set('limit', '20');
          const data = await api(`column-items?${params.toString()}`);
          if (!mounted.current || generation !== generationRef.current) return;
          const rows = Array.isArray(data.items) ? data.items : [];
          setColumnItems((previous) => {
            const current = previous[columnId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
            const baseItems = append || offset > 0 ? current.items : [];
            const seen = new Set(baseItems.map((row) => row.key));
            const merged = baseItems.slice();
            for (const row of rows) {
              if (!row || !row.key || seen.has(row.key)) continue;
              seen.add(row.key);
              merged.push(row);
            }
            const paging = data.paging || {};
            const hasMore = Boolean(paging.hasMore);
            const nextOffset = paging.nextOffset !== undefined && paging.nextOffset !== null ? paging.nextOffset : hasMore ? offset + rows.length : null;
            return {
              ...previous,
              [columnId]: { ...current, items: merged, loaded: true, loadingOffset: null, error: null, errorOffset: null, hasMore, nextOffset },
            };
          });
        } catch (cause) {
          if (!mounted.current || generation !== generationRef.current) return;
          const uiError = toUiError(cause);
          setColumnItems((previous) => {
            const current = previous[columnId] || { items: [], loaded: false, loadingOffset: null, error: null, errorOffset: null, hasMore: false, nextOffset: null };
            return { ...previous, [columnId]: { ...current, loadingOffset: null, error: uiError, errorOffset: offset, loaded: current.loaded } };
          });
        } finally {
          if (inflightRef.current[inflightKey] === marker) delete inflightRef.current[inflightKey];
        }
      }, []);

      const loadColumns = useCallback(async (token, keepSelection, refresh) => {
        setColumnsLoading(true);
        setColumnsError(null);
        if (!keepSelection) {
          setColumnPicker({});
          setExpandedColumns({});
          setColumnItems({});
        } else {
          setExpandedColumns({});
          setColumnItems({});
        }
        try {
          const params = new URLSearchParams();
          if (token) params.set('token', token);
          if (refresh) params.set('refresh', '1');
          const suffix = params.toString() ? `columns?${params.toString()}` : 'columns';
          const data = await api(suffix);
          if (!mounted.current) return;
          const list = Array.isArray(data.columns) ? data.columns : [];
          setColumns(list);
          if (keepSelection) {
            setColumnPicker((previous) => {
              const next = {};
              for (const row of list) {
                const picked = previous[row.id];
                if (picked && picked.whole) next[row.id] = { whole: true };
              }
              return next;
            });
            setExpandedColumns({});
            setColumnItems({});
          }
        } catch (cause) {
          if (!mounted.current) return;
          const uiError = toUiError(cause);
          setColumnsError(uiError);
          if (!keepSelection) {
            setColumns([]);
            setColumnPicker({});
            setExpandedColumns({});
            setColumnItems({});
          }
        } finally {
          if (mounted.current) setColumnsLoading(false);
        }
      }, []);

      useEffect(() => {
        mounted.current = true;
        let cancelled = false;
        (async () => {
          try {
            const data = await api('status');
            if (cancelled || !mounted.current) return;
            setStatus(data);
            setTier(canonicalTier(data && data.prefs ? data.prefs.tier : 'normal'));
            if (data && data.connected) {
              await loadCollections('', false);
              await loadColumns('', false);
            }
          } catch (cause) {
            if (!cancelled && mounted.current) setError(toUiError(cause));
          } finally {
            if (!cancelled && mounted.current) setStatusLoading(false);
          }
        })();
        void (async () => {
          try {
            const data = await api('login/status');
            if (!cancelled && mounted.current && data && data.login) setLogin(data.login);
          } catch {
            /* browser login status is optional */
          }
        })();
        void (async () => {
          try {
            const data = await api('feedback');
            if (!cancelled && mounted.current) setFeedback(data);
          } catch {
            /* feedback info is optional */
          }
        })();
        void loadReports();
        return () => {
          cancelled = true;
          mounted.current = false;
        };
      }, [loadReports, loadCollections, loadColumns]);

      useEffect(() => {
        if (!localeService || typeof localeService.subscribe !== 'function') return undefined;
        return localeService.subscribe(() => setLocaleRev((value) => value + 1));
      }, []);

      useEffect(() => {
        if (!job || job.status !== 'running' || !job.id) return undefined;
        let alive = true;
        const tick = async () => {
          try {
            const data = await api(`job?id=${encodeURIComponent(job.id)}`);
            if (!alive || !mounted.current || !data.job) return;
            const next = data.job;
            setJob(next);
            if (next.status === 'done' && next.result) {
              setMarkdown(next.result.markdown || '');
              setReportPath(next.result.path || '');
              setReportMeta(next.result.stats || null);
              setDirHint('');
              void loadReports();
            } else if (next.status === 'error') {
              const raw = String(next.error || '');
              setError(new UiError(hasCjk(raw) ? raw : t('err.unknown'), t('err.reportFix')));
            }
          } catch (cause) {
            if (alive && mounted.current) setError(toUiError(cause));
          }
        };
        const timer = setInterval(tick, 1500);
        void tick();
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [job && job.id, job && job.status, loadReports]);

      useEffect(() => {
        if (!login || !['starting', 'waiting', 'verifying'].includes(login.status)) return undefined;
        let alive = true;
        const tick = async () => {
          try {
            const data = await api('login/status');
            if (!alive || !mounted.current) return;
            const next = data && data.login ? data.login : null;
            if (next) setLogin(next);
            if (next && next.status === 'success') {
              const nextStatus = await refreshStatus();
              if (mounted.current && nextStatus && nextStatus.connected) {
                await loadCollections('', false);
                await loadColumns('', false);
              }
            } else if (next && (next.status === 'error' || next.status === 'timeout')) {
              if (mounted.current) {
                setError(new UiError(next.error || next.message || t('conn.loginError'), t('conn.fallbackHint')));
              }
            }
          } catch (cause) {
            if (alive && mounted.current) setError(toUiError(cause));
          }
        };
        const timer = setInterval(tick, 1500);
        void tick();
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [login && login.status, refreshStatus, loadCollections, loadColumns]);

      const submitCookie = () =>
        guard('connect', async () => {
          const cookie = cookieInput.trim();
          if (cookie.length < 20) throw new UiError(t('err.cookieShort'), t('err.cookieShortFix'));
          await api('connect', { method: 'POST', body: { cookie } });
          if (!mounted.current) return;
          setCookieInput('');
          setOtherOpen(false);
          const next = await refreshStatus();
          if (next && next.connected) {
            await loadCollections('', false);
            await loadColumns('', false);
          }
        });

      const importFromBrowser = () =>
        guard('browser', async () => {
          await api('connect/browser', { method: 'POST' });
          const next = await refreshStatus();
          if (next && next.connected) {
            await loadCollections('', false);
            await loadColumns('', false);
          }
        });

      const startLogin = () =>
        guard('login', async () => {
          const data = await api('login/start', { method: 'POST' });
          if (!mounted.current) return;
          setLogin(data && data.login ? data.login : null);
        });

      const cancelLogin = () =>
        guard('loginCancel', async () => {
          const data = await api('login/cancel', { method: 'POST' });
          if (!mounted.current) return;
          setLogin(data && data.login ? data.login : null);
        });

      const disconnect = () =>
        guard('disconnect', async () => {
          await api('disconnect', { method: 'POST' });
          if (!mounted.current) return;
          setStatus((previous) => ({ ...(previous || {}), connected: false, user: null, profile: null, cookieSet: false }));
          setCollections([]);
          setColumns([]);
          setColumnsError(null);
          setColumnInput('');
          resetSelection();
          setTarget(null);
          setMarkdown('');
          setJob(null);
          setReportMeta(null);
          setReportPath('');
          setLastRequest(null);
        });

      const resolveUser = () =>
        guard('user', async () => {
          const token = parseUserInput(userInput);
          if (!token) throw new UiError(t('err.userMissing'), t('err.userMissingFix'));
          const data = await api(`user?token=${encodeURIComponent(token)}`);
          const user = data.user || data.profile;
          if (!user || !user.token) throw new UiError(t('err.msg.user'), t('err.fix.user'));
          if (!mounted.current) return;
          setTarget(user);
          setUserInput('');
          await loadCollections(user.token, false);
          await loadColumns(user.token, false);
          void api('prefs', { method: 'POST', body: { lastUser: user.token } }).catch(() => {});
        });

      const useMine = () => {
        resetSelection();
        setTarget(null);
        setUserInput('');
        if (status && status.connected) {
          void loadCollections('', false);
          void loadColumns('', false);
        }
      };

      const changeTier = (next) => {
        const key = canonicalTier(next);
        setTier(key);
        void api('prefs', { method: 'POST', body: { tier: key } }).catch(() => {});
      };

      const toggleCollectionPick = (id) => {
        setPicker((previous) => {
          const current = previous[id];
          if (!current) return { ...previous, [id]: { whole: true } };
          if (current.whole) {
            const next = { ...previous };
            delete next[id];
            return next;
          }
          return { ...previous, [id]: { whole: true } };
        });
      };

      const selectWholeCollection = (id) => {
        setPicker((previous) => ({ ...previous, [id]: { whole: true } }));
      };

      const clearCollectionPick = (id) => {
        setPicker((previous) => {
          if (!(id in previous)) return previous;
          const next = { ...previous };
          delete next[id];
          return next;
        });
      };

      const toggleItemPick = (id, key) => {
        setPicker((previous) => {
          const current = previous[id];
          if (current && current.whole) return previous;
          const keys = current && Array.isArray(current.itemKeys) ? current.itemKeys.slice() : [];
          const at = keys.indexOf(key);
          if (at >= 0) keys.splice(at, 1);
          else keys.push(key);
          const next = { ...previous };
          if (keys.length) next[id] = { itemKeys: keys };
          else delete next[id];
          return next;
        });
      };

      const toggleCitation = (item) => {
        if (!item || !item.key) return;
        setCitations((previous) => {
          const next = { ...previous };
          if (next[item.key]) {
            delete next[item.key];
            return next;
          }
          if (Object.keys(next).length >= MAX_CITED_ARTICLES) {
            setError(new UiError(t('cite.limit', { n: MAX_CITED_ARTICLES }), t('cite.hint')));
            return previous;
          }
          next[item.key] = {
            key: item.key,
            kind: item.kind,
            id: item.id,
            title: item.title || item.key,
            author: item.author || '',
            url: item.url || '',
          };
          return next;
        });
      };

      const removeCitation = (key) => {
        setCitations((previous) => {
          if (!(key in previous)) return previous;
          const next = { ...previous };
          delete next[key];
          return next;
        });
      };

      const askCited = () =>
        guard('ask', async () => {
          const keys = Object.keys(citations);
          if (!keys.length) throw new UiError(t('cite.empty'), t('cite.hint'));
          const q = question.trim();
          if (!q) throw new UiError(t('cite.questionRequired'), t('cite.hint'));
          setAskAnswer('');
          setAskMeta(null);
          const data = await api('ask', {
            method: 'POST',
            body: { question: q, itemKeys: keys, mode: askMode },
            timeout: 300000,
          });
          if (!mounted.current) return;
          setAskAnswer(String(data.answer || ''));
          setAskMeta({
            mode: data.mode,
            verified: Boolean(data.verified),
            articles: Array.isArray(data.articles) ? data.articles : [],
            failures: Array.isArray(data.failures) ? data.failures : [],
            model: data.model || '',
          });
        });

      const copyAsk = () =>
        guard('copyAsk', async () => {
          if (!askAnswer) return;
          await copyText(askAnswer);
          if (!mounted.current) return;
          setAskCopy('answer');
          setTimeout(() => {
            if (mounted.current) setAskCopy('');
          }, 2000);
        });

      const copyFeedback = () =>
        guard('copyFeedback', async () => {
          const base = feedback && feedback.template ? String(feedback.template) : '';
          if (!base) return;
          const ua = typeof navigator !== 'undefined' && navigator && navigator.userAgent ? navigator.userAgent : '';
          const text = `${base}${base.endsWith('\n') ? '' : '\n'}${ua ? `浏览器：${ua}\n` : ''}`;
          await copyText(text);
          if (!mounted.current) return;
          setFeedbackCopy('ok');
          setTimeout(() => {
            if (mounted.current) setFeedbackCopy('');
          }, 2000);
        });

      const selectAllCollections = () => {
        setPicker(() => {
          const next = {};
          for (const row of collections) if (numberOf(row.itemCount) > 0) next[row.id] = { whole: true };
          return next;
        });
      };

      const clearAllCollections = () => setPicker({});

      const applyFirstN = () => {
        const count = Number.parseInt(firstN, 10);
        if (!Number.isFinite(count) || count <= 0) {
          setPicker({});
          return;
        }
        setPicker(() => {
          const next = {};
          for (const row of collections.slice(0, count)) next[row.id] = { whole: true };
          return next;
        });
      };

      const toggleExpand = (id) => {
        const willOpen = !expanded[id];
        setExpanded((previous) => ({ ...previous, [id]: willOpen }));
        if (!willOpen) return;
        const entry = itemsByCollection[id];
        if (!entry) {
          void loadItemsPage(id, 0, target ? target.token : '', false);
        } else if (entry.loadingOffset === null && !entry.loaded) {
          void loadItemsPage(id, entry.errorOffset !== null && entry.errorOffset !== undefined ? entry.errorOffset : 0, target ? target.token : '', false);
        }
      };

      const loadMoreItems = (id) => {
        const entry = itemsByCollection[id];
        if (!entry || entry.loadingOffset !== null) return;
        if (entry.nextOffset === null || entry.nextOffset === undefined) return;
        void loadItemsPage(id, entry.nextOffset, target ? target.token : '', true);
      };

      const retryItems = (id) => {
        const entry = itemsByCollection[id];
        if (!entry || entry.loadingOffset !== null) return;
        const offset = entry.errorOffset !== null && entry.errorOffset !== undefined ? entry.errorOffset : 0;
        void loadItemsPage(id, offset, target ? target.token : '', offset > 0 || entry.loaded);
      };

      const toggleColumnPick = (id) => {
        setColumnPicker((previous) => {
          const current = previous[id];
          if (!current) return { ...previous, [id]: { whole: true } };
          if (current.whole) {
            const next = { ...previous };
            delete next[id];
            return next;
          }
          return { ...previous, [id]: { whole: true } };
        });
      };

      const selectWholeColumn = (id) => {
        setColumnPicker((previous) => ({ ...previous, [id]: { whole: true } }));
      };

      const clearColumnPick = (id) => {
        setColumnPicker((previous) => {
          if (!(id in previous)) return previous;
          const next = { ...previous };
          delete next[id];
          return next;
        });
      };

      const toggleColumnItemPick = (id, key) => {
        setColumnPicker((previous) => {
          const current = previous[id];
          if (current && current.whole) return previous;
          const keys = current && Array.isArray(current.itemKeys) ? current.itemKeys.slice() : [];
          const at = keys.indexOf(key);
          if (at >= 0) keys.splice(at, 1);
          else keys.push(key);
          const next = { ...previous };
          if (keys.length) next[id] = { itemKeys: keys };
          else delete next[id];
          return next;
        });
      };

      const selectAllColumns = () => {
        setColumnPicker((previous) => {
          const next = { ...previous };
          for (const row of columns) {
            if (!row.saved || numberOf(row.itemCount) > 0 || row.itemCount === undefined) next[row.id] = { whole: true };
          }
          return next;
        });
      };

      const clearAllColumns = () => setColumnPicker({});

      const toggleColumnExpand = (id) => {
        const willOpen = !expandedColumns[id];
        setExpandedColumns((previous) => ({ ...previous, [id]: willOpen }));
        if (!willOpen) return;
        const entry = columnItems[id];
        if (!entry) {
          void loadColumnItemsPage(id, 0, target ? target.token : '', false);
        } else if (entry.loadingOffset === null && !entry.loaded) {
          void loadColumnItemsPage(id, entry.errorOffset !== null && entry.errorOffset !== undefined ? entry.errorOffset : 0, target ? target.token : '', false);
        }
      };

      const loadMoreColumnItems = (id) => {
        const entry = columnItems[id];
        if (!entry || entry.loadingOffset !== null) return;
        if (entry.nextOffset === null || entry.nextOffset === undefined) return;
        void loadColumnItemsPage(id, entry.nextOffset, target ? target.token : '', true);
      };

      const retryColumnItems = (id) => {
        const entry = columnItems[id];
        if (!entry || entry.loadingOffset !== null) return;
        const offset = entry.errorOffset !== null && entry.errorOffset !== undefined ? entry.errorOffset : 0;
        void loadColumnItemsPage(id, offset, target ? target.token : '', offset > 0 || entry.loaded);
      };

      const columnInputId = (raw) => {
        const text = String(raw || '').trim();
        if (!text) return '';
        const match =
          text.match(/(?:^|\/)(c_[A-Za-z0-9_-]+)/) ||
          text.match(/zhuanlan\.zhihu\.com\/(?:column\/)?([A-Za-z0-9_-]+)/i) ||
          text.match(/\/column\/([A-Za-z0-9_-]+)/i);
        if (match && match[1]) return match[1];
        if (/^[A-Za-z0-9_-]{3,64}$/.test(text)) return text;
        return '';
      };

      const addColumn = () =>
        guard('columnAdd', async () => {
          const id = columnInputId(columnInput);
          if (!id) throw new UiError(t('columns.invalid'), t('columns.invalidFix'));
          const prefsData = await api('prefs');
          const saved = Array.isArray(prefsData.savedColumns) ? prefsData.savedColumns.slice() : [];
          const kept = saved.filter((entry) => {
            const parsed = typeof entry === 'string' ? columnInputId(entry) : entry && typeof entry === 'object' ? columnInputId(entry.url || entry.id) : '';
            return parsed !== id;
          });
          kept.push({ id, url: String(columnInput || '').trim() });
          await api('prefs', { method: 'POST', body: { savedColumns: kept } });
          if (!mounted.current) return;
          setColumnInput('');
          await loadColumns(target ? target.token : '', true, true);
        });

      const removeSavedColumn = (id) =>
        guard('columnRemove', async () => {
          const prefsData = await api('prefs');
          const saved = Array.isArray(prefsData.savedColumns) ? prefsData.savedColumns.slice() : [];
          const kept = saved.filter((entry) => {
            const parsed = typeof entry === 'string' ? columnInputId(entry) : entry && typeof entry === 'object' ? columnInputId(entry.url || entry.id) : '';
            return parsed !== id;
          });
          await api('prefs', { method: 'POST', body: { savedColumns: kept } });
          if (!mounted.current) return;
          await loadColumns(target ? target.token : '', true, true);
        });

      const generate = useCallback(
        (request) =>
          guard('report', async () => {
            let source = request;
            if (!source) {
              const list = [];
              for (const row of collections) {
                const picked = picker[row.id];
                if (!picked) continue;
                if (picked.whole) list.push({ id: row.id, mode: 'whole' });
                else if (Array.isArray(picked.itemKeys) && picked.itemKeys.length) list.push({ id: row.id, mode: 'items', itemKeys: picked.itemKeys.slice() });
              }
              const listColumns = [];
              for (const row of columns) {
                const picked = columnPicker[row.id];
                if (!picked) continue;
                if (picked.whole) listColumns.push({ id: row.id, mode: 'whole' });
                else if (Array.isArray(picked.itemKeys) && picked.itemKeys.length) listColumns.push({ id: row.id, mode: 'items', itemKeys: picked.itemKeys.slice() });
              }
              source = { tier, collections: list, columns: listColumns, userToken: target ? target.token : undefined };
            }
            const collectionsPayload = Array.isArray(source.collections)
              ? source.collections
                  .filter((item) => item && item.id)
                  .map((item) =>
                    item.mode === 'items'
                      ? { id: String(item.id), mode: 'items', itemKeys: Array.isArray(item.itemKeys) ? item.itemKeys.map(String) : [] }
                      : { id: String(item.id), mode: 'whole' },
                  )
              : [];
            const columnsPayload = Array.isArray(source.columns)
              ? source.columns
                  .filter((item) => item && item.id)
                  .map((item) =>
                    item.mode === 'items'
                      ? { id: String(item.id), mode: 'items', itemKeys: Array.isArray(item.itemKeys) ? item.itemKeys.map(String) : [] }
                      : { id: String(item.id), mode: 'whole' },
                  )
              : [];
            if (!collectionsPayload.length && !columnsPayload.length) throw new UiError(t('err.noCollections'), t('err.noCollectionsFix'));
            const payload = { tier: canonicalTier(source.tier || tier), collections: collectionsPayload };
            if (columnsPayload.length) payload.columns = columnsPayload;
            if (source.userToken) payload.userToken = source.userToken;
            setMarkdown('');
            setReportMeta(null);
            setReportPath('');
            setDirHint('');
            const data = await api('report', { method: 'POST', body: payload });
            if (!data || !data.jobId) throw new UiError(t('err.unknown'), t('err.reportFix'));
            setLastRequest(payload);
            if (!mounted.current) return;
            setJob({ id: data.jobId, status: 'running', phase: 'queued', done: 0, total: 0, message: t('progress.queued') });
          }),
        [guard, tier, picker, collections, columnPicker, columns, target],
      );

      const cancelJob = () =>
        guard('cancel', async () => {
          if (!job || !job.id) return;
          await api('cancel', { method: 'POST', body: { jobId: job.id, id: job.id } });
          if (!mounted.current) return;
          setJob((previous) => (previous ? { ...previous, status: 'cancelled', phase: 'cancelled' } : previous));
        });

      const copyReport = () =>
        guard('copy', async () => {
          await copyText(markdown);
          setCopyState('report');
          setTimeout(() => {
            if (mounted.current) setCopyState('');
          }, 2000);
        });

      const openReportDir = () =>
        guard('dir', async () => {
          const dir = dirOf(reportPath);
          if (!dir) throw new UiError(t('report.dirMissing'), t('err.reportFix'));
          await copyText(dir);
          setDirHint(dir);
          setTimeout(() => {
            if (mounted.current) setDirHint('');
          }, 5000);
        });

      const regenerate = () => {
        if (!lastRequest) return;
        void generate(lastRequest);
      };

      const openReport = (file) =>
        guard('loadReport', async () => {
          const data = await api(`report-file?file=${encodeURIComponent(file)}&name=${encodeURIComponent(file)}`);
          if (!mounted.current) return;
          setMarkdown(data.markdown || '');
          setReportPath(data.path || '');
          setReportMeta(null);
          setJob({ id: `file-${file}`, status: 'done', phase: 'done', done: 1, total: 1 });
          setLastRequest(null);
          setCopyState('');
        });

      const askConfirm = (message) => typeof window === 'undefined' || typeof window.confirm !== 'function' || window.confirm(message);

      const deleteReport = (file) => {
        if (!file || !askConfirm(t('report.deleteConfirm'))) return;
        void guard('deleteReport', async () => {
          await api('report-delete', { method: 'POST', body: { file } });
          if (!mounted.current) return;
          if (reportPath.endsWith(file)) {
            setMarkdown('');
            setReportPath('');
            setReportMeta(null);
            setJob(null);
            setLastRequest(null);
          }
          await loadReports();
        });
      };

      const clearAllReports = () => {
        if (!reports.length || !askConfirm(t('report.clearConfirm'))) return;
        void guard('clearReports', async () => {
          await api('reports-clear', { method: 'POST' });
          if (!mounted.current) return;
          setMarkdown('');
          setReportPath('');
          setReportMeta(null);
          setJob(null);
          setLastRequest(null);
          await loadReports();
        });
      };

      const connected = Boolean(status && status.connected);
      const selfUser = (status && (status.user || status.profile)) || null;
      const targetUser = target || selfUser;
      const isSelf = !target || Boolean(selfUser && target.token === selfUser.token);

      const tiers = useMemo(() => {
        const source = status && Array.isArray(status.tiers) && status.tiers.length ? status.tiers : FALLBACK_TIERS;
        const seen = [];
        const rows = [];
        source.forEach((row) => {
          const key = canonicalTier(row && row.key);
          if (seen.includes(key)) return;
          seen.push(key);
          rows.push({
            key,
            label: t(tierLabelKey(key)),
            tagline: t(tierTaglineKey(key)),
            chars: numberOf(row && row.chars),
            maxArticles: numberOf(row && row.maxArticles),
          });
        });
        return rows.length ? rows : FALLBACK_TIERS.map((row) => ({ ...row, label: t(tierLabelKey(row.key)), tagline: t(tierTaglineKey(row.key)) }));
      }, [status && status.tiers, localeRev]);

      const currentTier = tiers.find((row) => row.key === tier) || tiers[0] || { key: 'normal', label: t('tier.labelNormal'), chars: 3800, maxArticles: 70, tagline: '' };
      const cap = currentTier.maxArticles || 0;

      const selectedCollections = collections.filter((row) => {
        const picked = picker[row.id];
        return Boolean(picked) && (Boolean(picked.whole) || (Array.isArray(picked.itemKeys) && picked.itemKeys.length > 0));
      });
      const selectedColumns = columns.filter((row) => {
        const picked = columnPicker[row.id];
        return Boolean(picked) && (Boolean(picked.whole) || (Array.isArray(picked.itemKeys) && picked.itemKeys.length > 0));
      });
      const selectedCollectionArticleCount = selectedCollections.reduce((sum, row) => {
        const picked = picker[row.id];
        if (picked.whole) return sum + numberOf(row.itemCount);
        return sum + (Array.isArray(picked.itemKeys) ? picked.itemKeys.length : 0);
      }, 0);
      const selectedColumnArticleCount = selectedColumns.reduce((sum, row) => {
        const picked = columnPicker[row.id];
        if (picked.whole) return sum + numberOf(row.itemCount);
        return sum + (Array.isArray(picked.itemKeys) ? picked.itemKeys.length : 0);
      }, 0);
      const selectedArticleCount = selectedCollectionArticleCount + selectedColumnArticleCount;
      const selectedSourceCount = selectedCollections.length + selectedColumns.length;
      const overCap = cap > 0 && selectedArticleCount > cap;
      const running = Boolean(job && job.status === 'running');
      const jobVisible = Boolean(job) && (job.status === 'running' || job.status === 'error' || job.status === 'cancelled');
      const reportReady = Boolean(markdown);

      const stepsDone = [connected, Boolean(targetUser), selectedArticleCount > 0, Boolean(currentTier), Boolean(job) && job.status !== 'error', reportReady];
      let activeStep = stepsDone.findIndex((value) => !value);
      if (activeStep < 0) activeStep = STEP_KEYS.length - 1;

      const percent = job
        ? numberOf(job.total) > 0
          ? Math.max(0, Math.min(100, Math.round((numberOf(job.done) / numberOf(job.total)) * 100)))
          : Math.max(0, Math.min(100, Math.round(numberOf(job.progress) * 100)))
        : 0;

      let phaseIndex = job ? PHASES.indexOf(String(job.phase || job.stage || '')) : -1;
      if (phaseIndex < 0) phaseIndex = job && job.status === 'done' ? PHASES.length : 0;

      const statsParts = [];
      if (reportMeta) {
        if (numberOf(reportMeta.articles)) statsParts.push(t('report.articles', { n: numberOf(reportMeta.articles) }));
        if (numberOf(reportMeta.sourceChars)) statsParts.push(t('report.sourceChars', { n: Math.round(numberOf(reportMeta.sourceChars) / 1000) }));
        if (numberOf(reportMeta.chars)) statsParts.push(t('report.chars', { n: numberOf(reportMeta.chars) }));
        if (numberOf(reportMeta.elapsedMs)) statsParts.push(t('report.minutes', { n: Math.max(1, Math.round(numberOf(reportMeta.elapsedMs) / 60000)) }));
        if (reportMeta.model) statsParts.push(t('report.model', { model: reportMeta.model }));
      }

      const header = h(
        'div',
        { className: 'dshzd-head' },
        h(
          'div',
          null,
          h('div', { className: 'dshzd-title' }, t('title')),
          h('div', { className: 'dshzd-sub' }, t('subtitle')),
        ),
        h(
          'span',
          { className: `dshzd-chip ${connected ? 'ok' : 'warn'}` },
          h('span', { className: 'dshzd-dot' }),
          connected ? `${t('conn.chipConnected')} · ${(selfUser && selfUser.name) || t('user.unknown')}` : t('conn.chipDisconnected'),
        ),
      );

      if (statusLoading && !status) {
        return h(
          'div',
          { className: 'dshzd' },
          h('style', null, STYLE),
          header,
          h('div', { className: 'dshzd-steps' }, STEP_KEYS.map((key, index) => h('div', { key, className: `dshzd-step ${index === 0 ? 'active' : ''}` }, h('b', null, String(index + 1)), h('span', null, t(key))))),
          h('div', { className: 'dshzd-card' }, h('div', { className: 'dshzd-hint' }, t('common.loading'))),
        );
      }

      const steps = h(
        'div',
        { className: 'dshzd-steps' },
        STEP_KEYS.map((key, index) =>
          h(
            'div',
            { key, className: `dshzd-step ${index === activeStep ? 'active' : ''} ${stepsDone[index] ? 'done' : ''}` },
            h('b', null, String(index + 1)),
            h('span', null, t(key)),
          ),
        ),
      );

      const loginActive = Boolean(login && ['starting', 'waiting', 'verifying'].includes(login.status));
      const loginStatusKey =
        login && login.status === 'waiting'
          ? 'conn.loginWaiting'
          : login && login.status === 'verifying'
            ? 'conn.loginVerifying'
            : login && login.status === 'success'
              ? 'conn.loginSuccess'
              : 'conn.loginStarting';
      const loginFailed = Boolean(login && ['error', 'timeout', 'cancelled'].includes(login.status));
      const loginFailedTitle =
        login && login.status === 'timeout'
          ? t('conn.loginTimeout')
          : login && login.status === 'cancelled'
            ? t('conn.loginCancelled')
            : t('conn.loginError');

      const connectionSection = h(
        Section,
        {
          title: t('conn.sectionTitle'),
          hint: connected ? t('conn.sectionHintConnected') : t('conn.sectionHintDisconnected'),
        },
        connected
          ? h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              h(UserCard, { user: selfUser, isSelf: true }),
              h('div', { className: 'dshzd-hint' }, t('conn.expired')),
              h(
                'div',
                { className: 'dshzd-row' },
                h('button', { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy), onClick: disconnect }, busy === 'disconnect' ? t('conn.disconnecting') : t('conn.disconnect')),
              ),
            )
          : h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              h(
                'div',
                { className: 'dshzd-row' },
                h(
                  'button',
                  { type: 'button', className: 'dshzd-btn primary', disabled: Boolean(busy) || loginActive, onClick: startLogin },
                  loginActive && busy === 'login' ? t('conn.loginStarting') : t('conn.oneClick'),
                ),
              ),
              h('div', { className: 'dshzd-hint' }, t('conn.oneClickHint')),
              loginActive
                ? h(
                    'div',
                    { className: 'dshzd-login-row' },
                    h('span', { className: 'dshzd-spinner' }),
                    h('span', { className: 'dshzd-hint' }, t(loginStatusKey)),
                    h(
                      'button',
                      { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy), onClick: cancelLogin },
                      busy === 'loginCancel' ? t('conn.loginCancelling') : t('conn.loginCancel'),
                    ),
                  )
                : null,
              loginFailed
                ? h(
                    'div',
                    { className: 'dshzd-err', role: 'alert' },
                    h('div', { className: 'dshzd-err-msg' }, loginFailedTitle),
                    login.error || login.message ? h('div', { className: 'dshzd-err-fix' }, login.error || login.message) : null,
                    h(
                      'div',
                      { className: 'dshzd-err-actions' },
                      h(
                        'div',
                        { className: 'dshzd-row' },
                        h('button', { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy), onClick: startLogin }, t('conn.loginRetry')),
                        h('button', { type: 'button', className: 'dshzd-btn ghost', onClick: () => setOtherOpen(true) }, t('conn.loginUsePaste')),
                      ),
                    ),
                  )
                : null,
              h(
                'details',
                {
                  className: 'dshzd-details',
                  open: otherOpen,
                  onToggle: (event) => setOtherOpen(Boolean(event && event.currentTarget && event.currentTarget.open)),
                },
                h('summary', null, t('conn.otherWays')),
                h('div', { className: 'dshzd-hint' }, t('conn.otherWaysHint')),
                h(
                  'div',
                  { style: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 } },
                  h('div', { className: 'dshzd-hint' }, t('conn.pasteCookie')),
                  h('textarea', {
                    className: 'dshzd-textarea',
                    placeholder: t('conn.cookiePlaceholder'),
                    value: cookieInput,
                    onChange: (event) => setCookieInput(event.target.value),
                    spellCheck: false,
                  }),
                  h('div', { className: 'dshzd-hint' }, t('conn.cookieHint')),
                  h(
                    'details',
                    { className: 'dshzd-details' },
                    h('summary', null, t('conn.methodsTitle')),
                    h(
                      'ol',
                      { style: { margin: '6px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 } },
                      h('li', null, t('conn.method1')),
                      h('li', null, t('conn.method2')),
                      h('li', null, t('conn.method3')),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'dshzd-row' },
                    h(
                      'button',
                      { type: 'button', className: 'dshzd-btn primary', disabled: Boolean(busy) || !cookieInput.trim(), onClick: submitCookie },
                      busy === 'connect' ? t('conn.connecting') : t('conn.connect'),
                    ),
                    h(
                      'button',
                      { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy), onClick: importFromBrowser },
                      busy === 'browser' ? t('conn.browserBusy') : t('conn.browser'),
                    ),
                  ),
                  h('div', { className: 'dshzd-hint' }, t('conn.browserHint')),
                ),
              ),
            ),
        h('details', { className: 'dshzd-details' }, h('summary', null, t('conn.whyQr')), h('p', null, t('conn.whyQrBody'))),
      );

      const lastErrorNote =
        status && status.lastError && !connected
          ? h('div', { className: 'dshzd-hint' }, t('conn.lastErrorLine', { msg: t('conn.lastError'), detail: hasCjk(status.lastError) ? status.lastError : t('err.msg.upstream') }))
          : null;

      const userSection = connected
        ? h(
            Section,
            {
              title: t('user.title'),
              hint: target ? t('user.hintOther') : t('user.hintSelf'),
              actions: target ? [h('button', { key: 'mine', type: 'button', className: 'dshzd-btn ghost', onClick: useMine }, t('user.useMine'))] : null,
            },
            h(UserCard, { user: targetUser, collectionCount: collections.length, isSelf: isSelf }),
            h(
              'div',
              { className: 'dshzd-row' },
              h('input', {
                className: 'dshzd-input',
                style: { flex: '1 1 160px', width: 'auto' },
                placeholder: t('user.placeholder'),
                value: userInput,
                onChange: (event) => setUserInput(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' && !busy) void resolveUser();
                },
                spellCheck: false,
              }),
              h('button', { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy) || !userInput.trim(), onClick: resolveUser }, busy === 'user' ? t('user.resolving') : t('user.resolve')),
            ),
          )
        : null;

      const pickMode = (id) => {
        const picked = picker[id];
        if (!picked) return 'none';
        if (picked.whole) return 'whole';
        return Array.isArray(picked.itemKeys) && picked.itemKeys.length ? 'items' : 'none';
      };

      const itemsErrorBlock = (error, collectionId) =>
        h(
          'div',
          { className: 'dshzd-err dshzd-items-error', role: 'alert' },
          h('div', { className: 'dshzd-err-msg' }, t('collections.itemsErrorLine', { msg: t('collections.itemsError'), detail: error.message })),
          error.fix ? h('div', { className: 'dshzd-err-fix' }, error.fix) : null,
          h(
            'div',
            { className: 'dshzd-err-actions' },
            h('button', { type: 'button', className: 'dshzd-btn', onClick: () => retryItems(collectionId) }, t('collections.itemsRetry')),
          ),
        );

      const renderItemsPanel = (row, mode, pickedKeys, emptyCollection) => {
        const entry = itemsByCollection[row.id];
        const items = entry && Array.isArray(entry.items) ? entry.items : [];
        const error = entry ? entry.error : null;
        const loaded = Boolean(entry && entry.loaded);
        const loading = !entry || (entry.loadingOffset !== null && items.length === 0 && !error);
        const children = [];
        children.push(
          h(
            'div',
            { key: 'actions', className: 'dshzd-row' },
            mode === 'whole' ? h('span', { className: 'dshzd-hint' }, t('collections.wholeItemsHint')) : null,
            h(
              'button',
              { type: 'button', className: 'dshzd-btn ghost', disabled: mode === 'whole' || emptyCollection, onClick: () => selectWholeCollection(row.id) },
              t('collections.pickAll'),
            ),
            h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: mode === 'none', onClick: () => clearCollectionPick(row.id) }, t('collections.pickNone')),
          ),
        );
        if (loading) {
          children.push(
            h('div', { key: 'loading', className: 'dshzd-empty dshzd-item-loading' }, h('span', { className: 'dshzd-spinner' }), h('span', null, t('collections.itemsLoading'))),
          );
        } else if (error && !loaded) {
          children.push(h('div', { key: 'error', className: 'dshzd-items-error-wrap' }, itemsErrorBlock(error, row.id)));
        } else if (loaded && items.length === 0 && !error) {
          children.push(
            h('div', { key: 'empty', className: 'dshzd-empty' }, t('collections.itemsEmpty'), h('div', { className: 'dshzd-hint' }, t('collections.itemsEmptyHint'))),
          );
        }
        if (items.length > 0) {
          children.push(
            h(
              'div',
              { key: 'entries', className: 'dshzd-entries' },
              items.map((item) => {
                const readable = item.readable !== false;
                const disabled = mode === 'whole' || !readable;
                const checked = mode === 'whole' || (mode === 'items' && pickedKeys.includes(item.key));
                const reason =
                  item.unreadableReason === 'UNSUPPORTED_KIND'
                    ? 'collections.unreadableKind'
                    : item.unreadableReason === 'NO_CONTENT'
                      ? 'collections.unreadableNone'
                      : item.unreadableReason === 'TOO_SHORT'
                        ? 'collections.unreadableShort'
                        : null;
                const cited = Boolean(citations[item.key]);
                return h(
                  'div',
                  { key: item.key, className: `dshzd-item dshzd-entry ${disabled ? 'disabled' : ''}` },
                  h(
                    'label',
                    { style: { display: 'flex', alignItems: 'flex-start', gap: 8, flex: '1 1 auto', minWidth: 0, cursor: disabled ? 'default' : 'pointer' } },
                    h('input', {
                      type: 'checkbox',
                      checked,
                      disabled,
                      onChange: () => {
                        if (!disabled) toggleItemPick(row.id, item.key);
                      },
                    }),
                    h(
                      'div',
                      { className: 'dshzd-item-main' },
                      h('div', { className: 'dshzd-item-title', title: item.title || '' }, item.title || item.key),
                      h('div', { className: 'dshzd-excerpt' }, item.excerpt || t('item.excerptPlaceholder')),
                      h(
                        'div',
                        { className: 'dshzd-item-meta' },
                        `${t(`item.kind.${item.kind}`)} · ${item.author || t('user.unknown')} · ${t('item.upvotes', { n: numberOf(item.voteup) })}`,
                      ),
                      readable || !reason ? null : h('div', { className: 'dshzd-unreadable' }, t(reason)),
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: `dshzd-btn ghost dshzd-cite-btn ${cited ? 'active' : ''}`,
                      disabled: !readable,
                      title: t('cite.add'),
                      'aria-pressed': cited,
                      onClick: (event) => {
                        if (event && event.stopPropagation) event.stopPropagation();
                        toggleCitation(item);
                      },
                    },
                    cited ? t('cite.added') : t('cite.add'),
                  ),
                );
              }),
            ),
          );
        }
        if (error && loaded) {
          children.push(h('div', { key: 'error-more', className: 'dshzd-items-error-wrap' }, itemsErrorBlock(error, row.id)));
        }
        if (loaded && !error && entry.hasMore) {
          const loadingMore = entry.loadingOffset !== null;
          children.push(
            h(
              'button',
              { key: 'more', type: 'button', className: 'dshzd-btn ghost', disabled: loadingMore, onClick: () => loadMoreItems(row.id) },
              loadingMore ? t('collections.loadingMore') : t('collections.loadMore', { n: items.length }),
            ),
          );
        }
        return h(
          'div',
          { id: `dshzd-items-${row.id}`, className: 'dshzd-items-panel' },
          children,
        );
      };

      const collectionsSection = connected
        ? h(
            Section,
            {
              title: t('collections.title'),
              hint: t('collections.hint'),
              actions: [
                h(
                  'button',
                  { key: 'refresh', type: 'button', className: 'dshzd-btn ghost', disabled: collectionsLoading || Boolean(busy), onClick: () => void loadCollections(target ? target.token : '', true) },
                  collectionsLoading ? t('collections.refreshing') : t('collections.refresh'),
                ),
                h('button', { key: 'all', type: 'button', className: 'dshzd-btn ghost', disabled: !collections.length, onClick: selectAllCollections }, t('collections.selectAll')),
                h('button', { key: 'clear', type: 'button', className: 'dshzd-btn ghost', disabled: Object.keys(picker).length === 0, onClick: clearAllCollections }, t('collections.clear')),
              ],
            },
            h(
              'div',
              { className: 'dshzd-row' },
              h('span', { className: 'dshzd-hint' }, t('collections.firstN')),
              h('input', {
                className: 'dshzd-num',
                type: 'number',
                min: 1,
                max: Math.max(1, collections.length),
                value: firstN,
                onChange: (event) => setFirstN(event.target.value),
                'aria-label': t('collections.firstN'),
              }),
              h('span', { className: 'dshzd-hint' }, t('collections.firstNUnit')),
              h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: !collections.length, onClick: applyFirstN }, t('collections.firstNApply')),
            ),
            collectionsLoading
              ? h('div', { className: 'dshzd-empty' }, t('collections.loading'))
              : collections.length
                ? h(
                    'div',
                    { className: 'dshzd-list dshzd-collections' },
                    collections.map((row) => {
                      const mode = pickMode(row.id);
                      const pickedKeys = mode === 'items' ? picker[row.id].itemKeys : [];
                      const emptyCollection = numberOf(row.itemCount) <= 0;
                      const isOpen = Boolean(expanded[row.id]);
                      return h(
                        'div',
                        { key: row.id, className: 'dshzd-collection' },
                        h(
                          'div',
                          { className: 'dshzd-item dshzd-collection-head' },
                          h('input', {
                            type: 'checkbox',
                            checked: mode === 'whole',
                            disabled: emptyCollection,
                            'aria-checked': mode === 'items' ? 'mixed' : mode === 'whole' ? 'true' : 'false',
                            'aria-label': row.title || t('collections.untitled'),
                            ref: (node) => {
                              if (node) node.indeterminate = mode === 'items';
                            },
                            onChange: () => {
                              if (!emptyCollection) toggleCollectionPick(row.id);
                            },
                          }),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dshzd-expand',
                              'aria-expanded': isOpen,
                              'aria-controls': `dshzd-items-${row.id}`,
                              onClick: () => toggleExpand(row.id),
                            },
                            `${isOpen ? '▾' : '▸'} ${t(isOpen ? 'collections.collapse' : 'collections.expand')}`,
                          ),
                          h(
                            'div',
                            { className: 'dshzd-item-main' },
                            h('div', { className: 'dshzd-item-title', title: row.title || '' }, row.title || t('collections.untitled')),
                            h(
                              'div',
                              { className: 'dshzd-item-meta' },
                              `${numberOf(row.itemCount)} ${t('collections.items')}`,
                              row.updatedAt ? ` · ${t('collections.updated')} ${formatDate(row.updatedAt)}` : '',
                              row.isPublic === false ? ` · ${t('collections.private')}` : '',
                              emptyCollection ? ` · ${t('collections.emptyRow')}` : '',
                            ),
                          ),
                          mode === 'whole'
                            ? h('span', { className: 'dshzd-tag whole' }, t('collections.wholeTag'))
                            : mode === 'items'
                              ? h('span', { className: 'dshzd-tag' }, t('collections.partialTag', { n: pickedKeys.length }))
                              : null,
                        ),
                        isOpen ? renderItemsPanel(row, mode, pickedKeys, emptyCollection) : null,
                      );
                    }),
                  )
                : h('div', { className: 'dshzd-empty' }, t('collections.empty'), h('div', { className: 'dshzd-hint' }, t('collections.emptyHint'))),
            h(
              'div',
              { className: 'dshzd-meta-row', role: 'status', 'aria-live': 'polite' },
              h('span', null, t('collections.selectedDetailed', { c: selectedCollections.length, n: selectedCollectionArticleCount })),
              cap ? h('span', null, t('collections.capHint', { n: cap })) : null,
            ),
            overCap ? h('div', { className: 'dshzd-warn', role: 'status', 'aria-live': 'polite' }, t('collections.overCap', { n: selectedArticleCount, tier: currentTier.label, cap })) : null,
          )
        : null;

      const columnPickMode = (id) => {
        const picked = columnPicker[id];
        if (!picked) return 'none';
        if (picked.whole) return 'whole';
        return Array.isArray(picked.itemKeys) && picked.itemKeys.length ? 'items' : 'none';
      };

      const renderColumnItemsPanel = (row, mode, pickedKeys) => {
        const entry = columnItems[row.id];
        const items = entry && Array.isArray(entry.items) ? entry.items : [];
        const error = entry ? entry.error : null;
        const loaded = Boolean(entry && entry.loaded);
        const loading = !entry || (entry.loadingOffset !== null && items.length === 0 && !error);
        const children = [];
        children.push(
          h(
            'div',
            { key: 'actions', className: 'dshzd-row' },
            mode === 'whole' ? h('span', { className: 'dshzd-hint' }, t('collections.wholeItemsHint')) : null,
            h(
              'button',
              { type: 'button', className: 'dshzd-btn ghost', disabled: mode === 'whole', onClick: () => selectWholeColumn(row.id) },
              t('columns.pickAll'),
            ),
            h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: mode === 'none', onClick: () => clearColumnPick(row.id) }, t('columns.pickNone')),
          ),
        );
        if (loading) {
          children.push(
            h('div', { key: 'loading', className: 'dshzd-empty dshzd-item-loading' }, h('span', { className: 'dshzd-spinner' }), h('span', null, t('collections.itemsLoading'))),
          );
        } else if (error && !loaded) {
          children.push(
            h(
              'div',
              { key: 'error', className: 'dshzd-items-error-wrap' },
              h(
                'div',
                { className: 'dshzd-err dshzd-items-error', role: 'alert' },
                h('div', { className: 'dshzd-err-msg' }, t('collections.itemsErrorLine', { msg: t('collections.itemsError'), detail: error.message })),
                error.fix ? h('div', { className: 'dshzd-err-fix' }, error.fix) : null,
                h('div', { className: 'dshzd-err-actions' }, h('button', { type: 'button', className: 'dshzd-btn', onClick: () => retryColumnItems(row.id) }, t('collections.itemsRetry'))),
              ),
            ),
          );
        } else if (loaded && items.length === 0 && !error) {
          children.push(
            h('div', { key: 'empty', className: 'dshzd-empty' }, t('collections.itemsEmpty'), h('div', { className: 'dshzd-hint' }, t('columns.emptyHint'))),
          );
        }
        if (items.length > 0) {
          children.push(
            h(
              'div',
              { key: 'entries', className: 'dshzd-entries' },
              items.map((item) => {
                const readable = item.readable !== false;
                const disabled = mode === 'whole' || !readable;
                const checked = mode === 'whole' || (mode === 'items' && pickedKeys.includes(item.key));
                const reason =
                  item.unreadableReason === 'UNSUPPORTED_KIND'
                    ? 'collections.unreadableKind'
                    : item.unreadableReason === 'NO_CONTENT'
                      ? 'collections.unreadableNone'
                      : item.unreadableReason === 'TOO_SHORT'
                        ? 'collections.unreadableShort'
                        : null;
                const cited = Boolean(citations[item.key]);
                return h(
                  'div',
                  { key: item.key, className: `dshzd-item dshzd-entry ${disabled ? 'disabled' : ''}` },
                  h(
                    'label',
                    { style: { display: 'flex', alignItems: 'flex-start', gap: 8, flex: '1 1 auto', minWidth: 0, cursor: disabled ? 'default' : 'pointer' } },
                    h('input', {
                      type: 'checkbox',
                      checked,
                      disabled,
                      onChange: () => {
                        if (!disabled) toggleColumnItemPick(row.id, item.key);
                      },
                    }),
                    h(
                      'div',
                      { className: 'dshzd-item-main' },
                      h('div', { className: 'dshzd-item-title', title: item.title || '' }, item.title || item.key),
                      h('div', { className: 'dshzd-excerpt' }, item.excerpt || t('item.excerptPlaceholder')),
                      h(
                        'div',
                        { className: 'dshzd-item-meta' },
                        `${t(`item.kind.${item.kind}`)} · ${item.author || t('user.unknown')} · ${t('item.upvotes', { n: numberOf(item.voteup) })}`,
                      ),
                      readable || !reason ? null : h('div', { className: 'dshzd-unreadable' }, t(reason)),
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: `dshzd-btn ghost dshzd-cite-btn ${cited ? 'active' : ''}`,
                      disabled: !readable,
                      title: t('cite.add'),
                      'aria-pressed': cited,
                      onClick: (event) => {
                        if (event && event.stopPropagation) event.stopPropagation();
                        toggleCitation(item);
                      },
                    },
                    cited ? t('cite.added') : t('cite.add'),
                  ),
                );
              }),
            ),
          );
        }
        if (error && loaded) {
          children.push(h('div', { key: 'error-more', className: 'dshzd-items-error-wrap' }, h('span', { className: 'dshzd-hint' }, t('collections.itemsErrorLine', { msg: t('collections.itemsError'), detail: error.message }))));
        }
        if (loaded && !error && entry.hasMore) {
          const loadingMore = entry.loadingOffset !== null;
          children.push(
            h(
              'button',
              { key: 'more', type: 'button', className: 'dshzd-btn ghost', disabled: loadingMore, onClick: () => loadMoreColumnItems(row.id) },
              loadingMore ? t('collections.loadingMore') : t('collections.loadMore', { n: items.length }),
            ),
          );
        }
        return h('div', { id: `dshzd-col-items-${row.id}`, className: 'dshzd-items-panel' }, children);
      };

      const columnsSection = connected
        ? h(
            Section,
            {
              title: t('columns.title'),
              hint: t('columns.hint'),
              actions: [
                h(
                  'button',
                  { key: 'refresh', type: 'button', className: 'dshzd-btn ghost', disabled: columnsLoading || Boolean(busy), onClick: () => void loadColumns(target ? target.token : '', true, true) },
                  columnsLoading ? t('collections.refreshing') : t('collections.refresh'),
                ),
                h('button', { key: 'all', type: 'button', className: 'dshzd-btn ghost', disabled: !columns.length, onClick: selectAllColumns }, t('collections.selectAll')),
                h('button', { key: 'clear', type: 'button', className: 'dshzd-btn ghost', disabled: Object.keys(columnPicker).length === 0, onClick: clearAllColumns }, t('collections.clear')),
              ],
            },
            isSelf
              ? h(
                  'div',
                  { className: 'dshzd-row' },
                  h('input', {
                    className: 'dshzd-input',
                    style: { flex: '1 1 220px', width: 'auto' },
                    placeholder: t('columns.addPlaceholder'),
                    value: columnInput,
                    onChange: (event) => setColumnInput(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' && !busy) void addColumn();
                    },
                    spellCheck: false,
                  }),
                  h('button', { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy) || !columnInput.trim(), onClick: () => void addColumn() }, busy === 'columnAdd' ? t('columns.adding') : t('columns.add')),
                )
              : null,
            isSelf ? h('div', { className: 'dshzd-hint' }, t('columns.addHint')) : null,
            columnsError
              ? h(
                  'div',
                  { className: 'dshzd-err dshzd-items-error', role: 'alert' },
                  h('div', { className: 'dshzd-err-msg' }, columnsError.message),
                  columnsError.fix ? h('div', { className: 'dshzd-err-fix' }, columnsError.fix) : null,
                )
              : null,
            columnsLoading
              ? h('div', { className: 'dshzd-empty' }, t('columns.loading'))
              : columns.length
                ? h(
                    'div',
                    { className: 'dshzd-list dshzd-collections' },
                    columns.map((row) => {
                      const mode = columnPickMode(row.id);
                      const pickedKeys = mode === 'items' ? columnPicker[row.id].itemKeys : [];
                      const isOpen = Boolean(expandedColumns[row.id]);
                      return h(
                        'div',
                        { key: row.id, className: 'dshzd-collection' },
                        h(
                          'div',
                          { className: 'dshzd-item dshzd-collection-head' },
                          h('input', {
                            type: 'checkbox',
                            checked: mode === 'whole',
                            'aria-checked': mode === 'items' ? 'mixed' : mode === 'whole' ? 'true' : 'false',
                            'aria-label': row.title || t('columns.untitled'),
                            ref: (node) => {
                              if (node) node.indeterminate = mode === 'items';
                            },
                            onChange: () => toggleColumnPick(row.id),
                          }),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dshzd-expand',
                              'aria-expanded': isOpen,
                              'aria-controls': `dshzd-col-items-${row.id}`,
                              onClick: () => toggleColumnExpand(row.id),
                            },
                            `${isOpen ? '▾' : '▸'} ${t(isOpen ? 'collections.collapse' : 'collections.expand')}`,
                          ),
                          h(
                            'div',
                            { className: 'dshzd-item-main' },
                            h('div', { className: 'dshzd-item-title', title: row.title || '' }, row.title || t('columns.untitled')),
                            h(
                              'div',
                              { className: 'dshzd-item-meta' },
                              `${row.itemCount !== undefined ? `${numberOf(row.itemCount)} ${t('collections.items')}` : t('columns.countUnknown')}`,
                              row.author ? ` · ${row.author}` : '',
                              row.saved ? ` · ${t('columns.savedTag')}` : '',
                            ),
                          ),
                          mode === 'whole'
                            ? h('span', { className: 'dshzd-tag whole' }, t('collections.wholeTag'))
                            : mode === 'items'
                              ? h('span', { className: 'dshzd-tag' }, t('collections.partialTag', { n: pickedKeys.length }))
                              : null,
                          row.saved
                            ? h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'dshzd-btn ghost',
                                  disabled: Boolean(busy),
                                  onClick: () => void removeSavedColumn(row.id),
                                },
                                busy === 'columnRemove' ? t('report.deleting') : t('columns.removeSaved'),
                              )
                            : null,
                        ),
                        isOpen ? renderColumnItemsPanel(row, mode, pickedKeys) : null,
                      );
                    }),
                  )
                : h('div', { className: 'dshzd-empty' }, t('columns.empty'), h('div', { className: 'dshzd-hint' }, t('columns.emptyHint'))),
            h(
              'div',
              { className: 'dshzd-meta-row', role: 'status', 'aria-live': 'polite' },
              h('span', null, t('columns.selectedDetailed', { c: selectedColumns.length, n: selectedColumnArticleCount })),
            ),
          )
        : null;

      const citeSection = connected
        ? h(
            Section,
            { title: t('cite.title'), hint: t('cite.hint') },
            Object.keys(citations).length
              ? h(
                  'div',
                  { className: 'dshzd-cite-list' },
                  Object.values(citations).map((cite) =>
                    h(
                      'div',
                      { key: cite.key, className: 'dshzd-cite-item' },
                      h('span', { title: cite.title }, `[${cite.kind}] ${cite.title}${cite.author ? ` · ${cite.author}` : ''}`),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dshzd-btn ghost',
                          disabled: Boolean(busy),
                          onClick: () => removeCitation(cite.key),
                        },
                        t('cite.remove'),
                      ),
                    ),
                  ),
                )
              : h('div', { className: 'dshzd-empty' }, t('cite.empty')),
            h('div', { className: 'dshzd-hint' }, t('cite.selected', { n: Object.keys(citations).length, max: MAX_CITED_ARTICLES })),
            h('label', { className: 'dshzd-hint', htmlFor: 'dshzd-ask-question' }, t('cite.question')),
            h('textarea', {
              id: 'dshzd-ask-question',
              className: 'dshzd-textarea',
              rows: 3,
              placeholder: t('cite.questionPlaceholder'),
              value: question,
              spellCheck: false,
              onChange: (event) => setQuestion(event.target.value),
            }),
            h(
              'div',
              { className: 'dshzd-row', role: 'radiogroup', 'aria-label': t('cite.mode') },
              [
                { key: 'verify', label: t('cite.modeVerify'), hint: t('cite.modeVerifyHint') },
                { key: 'follow', label: t('cite.modeFollow'), hint: t('cite.modeFollowHint') },
              ].map((row) =>
                h(
                  'label',
                  { key: row.key, style: { display: 'flex', alignItems: 'flex-start', gap: 6, cursor: 'pointer', flex: '1 1 220px' } },
                  h('input', {
                    type: 'radio',
                    name: 'dshzd-ask-mode',
                    checked: askMode === row.key,
                    onChange: () => setAskMode(row.key),
                  }),
                  h(
                    'span',
                    null,
                    h('b', null, row.label),
                    h('span', { style: { display: 'block', opacity: 0.7, fontSize: 11 } }, row.hint),
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'dshzd-row' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dshzd-btn primary',
                  disabled: Boolean(busy) || !Object.keys(citations).length || !question.trim(),
                  onClick: () => void askCited(),
                },
                busy === 'ask' ? t('cite.asking') : t('cite.ask'),
              ),
            ),
            askAnswer
              ? h(
                  'div',
                  { className: 'dshzd-answer', style: { display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 } },
                  h(
                    'div',
                    { className: 'dshzd-row' },
                    h('b', null, t('cite.answerTitle')),
                    h(
                      'span',
                      { className: 'dshzd-tag', 'data-verified': Boolean(askMeta && askMeta.verified) },
                      askMeta && askMeta.verified ? t('cite.verifiedTag') : t('cite.followTag'),
                    ),
                    h(
                      'button',
                      { type: 'button', className: 'dshzd-btn ghost', onClick: () => void copyAsk() },
                      askCopy === 'answer' ? t('cite.copied') : t('cite.copy'),
                    ),
                  ),
                  h('div', { className: 'dshzd-ask-text' }, renderMarkdown(askAnswer)),
                  h('div', { className: 'dshzd-hint' }, askMeta && askMeta.verified ? t('cite.verifiedNote') : t('cite.followNote')),
                  askMeta && askMeta.failures && askMeta.failures.length
                    ? h('div', { className: 'dshzd-warn' }, t('cite.failures', { msg: askMeta.failures.map((f) => `${f.title || f.key}：${f.reason || ''}`).join('；') }))
                    : null,
                  askMeta && askMeta.articles && askMeta.articles.length
                    ? h(
                        'div',
                        null,
                        h('div', { className: 'dshzd-hint' }, t('cite.sourcesTitle')),
                        h(
                          'ul',
                          { style: { margin: '4px 0 0', paddingLeft: 18 } },
                          askMeta.articles.map((a) =>
                            h(
                              'li',
                              { key: `${a.key}-${a.index}` },
                              `[${a.index}] ${a.title}${a.author ? ` — ${a.author}` : ''}`,
                              a.url
                                ? h('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer', style: { marginLeft: 6 } }, a.url)
                                : null,
                            ),
                          ),
                        ),
                      )
                    : null,
                )
              : null,
          )
        : null;

      const feedbackSection = h(
        Section,
        { title: t('feedback.title'), hint: t('feedback.hint') },
        feedback && feedback.author
          ? h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 } },
              h('div', null, `${t('feedback.authorLabel')}：${feedback.author.name}`),
              h('div', null, `${t('feedback.idLabel')}：${feedback.author.zhihuId}`),
              h(
                'a',
                { href: feedback.author.zhihuUrl, target: '_blank', rel: 'noopener noreferrer' },
                feedback.author.zhihuUrl,
              ),
              h('div', { className: 'dshzd-hint' }, t('feedback.versionLabel', { v: feedback.version || t('feedback.unknown') })),
              h(
                'div',
                { className: 'dshzd-row' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshzd-btn ghost',
                    disabled: Boolean(busy) || !feedback.template,
                    onClick: () => void copyFeedback(),
                  },
                  feedbackCopy === 'ok' ? t('feedback.copied') : t('feedback.copyTemplate'),
                ),
              ),
            )
          : h('div', { className: 'dshzd-empty' }, t('feedback.loading')),
      );

      const tierSection =
        connected && targetUser
          ? h(
              Section,
              { title: t('tier.title'), hint: t('tier.hint') },
              h(
                'div',
                { className: 'dshzd-tiers', role: 'radiogroup', 'aria-label': t('tier.title') },
                tiers.map((row) =>
                  h(
                    'div',
                    {
                      key: row.key,
                      role: 'radio',
                      'aria-checked': row.key === tier,
                      tabIndex: 0,
                      className: `dshzd-tier ${row.key === tier ? 'active' : ''}`,
                      onClick: () => changeTier(row.key),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          changeTier(row.key);
                        }
                      },
                    },
                    h('b', null, row.label, row.key === 'normal' ? ` · ${t('tier.default')}` : ''),
                    h('span', null, row.chars ? t('tier.chars', { n: row.chars }) : ''),
                    h('span', null, row.maxArticles ? t('tier.estimateArticles', { n: row.maxArticles }) : ''),
                    h('span', null, t('tier.estimateTime', { n: estimateMinutes(row.maxArticles) })),
                    h('span', { className: 'dshzd-tier-tagline' }, row.tagline),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'dshzd-meta-row' },
                h('span', null, selectedArticleCount ? t('tier.selected', { n: selectedArticleCount, m: cap }) : t('tier.estimateArticles', { n: cap })),
                h('span', null, `${t('tier.estimateTime', { n: estimateMinutes(cap) })}`),
              ),
              overCap
                ? h('div', { className: 'dshzd-warn', role: 'status', 'aria-live': 'polite' }, t('collections.overCap', { n: selectedArticleCount, tier: currentTier.label, cap }))
                : null,
              h(
                'div',
                { className: 'dshzd-row' },
                h(
                  'button',
                  { type: 'button', className: 'dshzd-btn primary', disabled: Boolean(busy) || running || !selectedArticleCount || !connected, onClick: () => void generate(null) },
                  busy === 'report' ? t('tier.generating') : t('tier.generate', { label: currentTier.label }),
                ),
                h('span', { className: 'dshzd-hint' }, selectedSourceCount ? t('sources.selectedDetailed', { c: selectedSourceCount, n: selectedArticleCount }) : t('err.noCollections')),
              ),
            )
          : null;

      const progressSection = jobVisible
        ? h(
            'section',
            { className: 'dshzd-card' },
            h('h4', null, running ? t('progress.title') : job.status === 'error' ? t('progress.failed') : t('progress.cancelled')),
            running
              ? h(
                  'div',
                  { className: 'dshzd-stages' },
                  PHASES.map((phase, index) =>
                    h(
                      'div',
                      { key: phase, className: `dshzd-stage ${index < phaseIndex ? 'done' : index === phaseIndex ? 'active' : ''}` },
                      h('span', { className: 'dshzd-stage-dot' }),
                      h('span', null, t(`progress.stage.${phase}`)),
                    ),
                  ),
                )
              : null,
            job.status === 'error' && job.error && hasCjk(job.error) ? h('div', { className: 'dshzd-err' }, job.error) : null,
            h('div', { className: `dshzd-progress ${running && !percent ? 'indeterminate' : ''}` }, h('div', { style: { width: `${Math.max(percent, 4)}%` } })),
            h(
              'div',
              { className: 'dshzd-row', style: { justifyContent: 'space-between' } },
              h(
                'span',
                { className: 'dshzd-hint' },
                running
                  ? `${t('progress.count', { done: numberOf(job.done), total: numberOf(job.total) })} · ${job.message || t('progress.waiting')}`
                  : job.status === 'error'
                    ? t('err.reportFix')
                    : t('progress.cancelled'),
              ),
              running
                ? h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy), onClick: cancelJob }, busy === 'cancel' ? t('progress.cancelling') : t('progress.cancel'))
                : lastRequest
                  ? h('button', { type: 'button', className: 'dshzd-btn', disabled: Boolean(busy) || running, onClick: regenerate }, t('progress.retry'))
                  : null,
            ),
          )
        : null;

      const reportSection = reportReady
        ? h(
            'section',
            { className: 'dshzd-card' },
            h(
              'h4',
              null,
              t('report.title'),
              h(
                'span',
                { style: { marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' } },
                h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy), onClick: copyReport }, copyState === 'report' ? t('report.copied') : t('report.copy')),
                h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy), onClick: openReportDir }, t('report.openDir')),
                h('button', { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy) || running || !lastRequest, onClick: regenerate }, busy === 'report' ? t('report.regenerating') : t('report.regenerate')),
              ),
            ),
            statsParts.length ? h('div', { className: 'dshzd-hint' }, statsParts.join(' · ')) : null,
          reportPath ? h('div', { className: 'dshzd-path' }, t('report.pathLine', { msg: t('report.path'), detail: reportPath })) : null,
            dirHint ? h('div', { className: 'dshzd-hint' }, t('report.dirCopied')) : null,
            h('div', { className: 'dshzd-report' }, renderMarkdown(markdown)),
          )
        : null;

      const reportsSection = reports.length
        ? h(
            'section',
            { className: 'dshzd-card' },
            h(
              'details',
              { className: 'dshzd-details' },
              h('summary', null, `${t('report.history')} (${reports.length})`),
              h('div', { className: 'dshzd-hint' }, t('report.historyHint')),
              h(
                'div',
                { className: 'dshzd-report-history-head' },
                h(
                  'span',
                  { className: 'dshzd-hint', style: { margin: 0 } },
                  t('report.storage', {
                    n: reportStorage.count || reports.length,
                    size: formatSize(reportStorage.bytes || reports.reduce((sum, item) => sum + (Number(item.size) || 0), 0)),
                  }),
                ),
                h(
                  'button',
                  { type: 'button', className: 'dshzd-btn ghost', disabled: Boolean(busy), onClick: clearAllReports },
                  busy === 'clearReports' ? t('report.clearing') : t('report.deleteAll'),
                ),
              ),
              h(
                'div',
                { className: 'dshzd-list dshzd-report-history' },
                reports.map((row) => {
                  const file = row.file || row.name;
                  return h(
                    'div',
                    {
                      key: file,
                      className: 'dshzd-item dshzd-report-row',
                    },
                    h(
                      'div',
                      {
                        className: 'dshzd-item-main',
                        role: 'button',
                        tabIndex: 0,
                        onClick: () => void openReport(file),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            void openReport(file);
                          }
                        },
                      },
                      h('div', { className: 'dshzd-item-title' }, row.title || file),
                      h(
                        'div',
                        { className: 'dshzd-item-meta' },
                        `${formatDate(row.createdAt || row.mtime)}${row.tier ? ` · ${t(reportTierKey(canonicalTier(row.tier)))}` : ''}${row.size ? ` · ${formatSize(row.size)}` : ''}`,
                      ),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dshzd-btn ghost',
                        disabled: Boolean(busy),
                        onClick: (event) => {
                          if (event && event.stopPropagation) event.stopPropagation();
                          deleteReport(file);
                        },
                      },
                      busy === 'deleteReport' ? t('report.deleting') : t('report.delete'),
                    ),
                  );
                }),
              ),
            ),
          )
        : null;

      return h(
        'div',
        { className: 'dshzd' },
        h('style', null, STYLE),
        header,
        steps,
        h(ErrorBanner, { error, onDismiss: () => setError(null) }),
        lastErrorNote,
        connectionSection,
        userSection,
        collectionsSection,
        columnsSection,
        citeSection,
        tierSection,
        progressSection,
        reportSection,
        reportsSection,
        feedbackSection,
      );
    }

    /**
     * plugins.bundle.config 的 ownerProps 是 { view, form }：`summary` 只画一行摘要，
     * `page` 才画完整表单。分成两层组件，让 hooks 留在内层，避免 summary 分支跳过 hooks。
     */
    function ZhihuDigestConfig(props) {
      const view = props && props.view === 'summary' ? 'summary' : 'page';
      if (view === 'summary') {
        return h('div', { className: 'dshzd-hint' }, t('configSummary'));
      }
      return h(ZhihuDigestPage);
    }

    function installLocale(ctx) {
      if (!ctx || typeof ctx.get !== 'function' || typeof ctx.effect !== 'function') return;
      const service = ctx.get('locale');
      if (!service || typeof service.register !== 'function') return;
      localeService = service;
      try {
        boundTranslate = typeof service.bind === 'function' ? service.bind(NS) : null;
      } catch {
        boundTranslate = null;
      }
      ctx.effect(() => {
        try {
          return service.register(NS, MESSAGES);
        } catch (error) {
          if (typeof console !== 'undefined' && console.error) console.error('[zhihu-digest] locale registration failed', error);
          return undefined;
        }
      }, 'zhihu-digest: locale dictionaries');
    }

    const mounted = { bundle: null, sidebar: null, main: null };

    return {
      inject: ['slots'],
      apply(ctx) {
        installLocale(ctx);
        ctx.slots.inject('plugins.bundle.config', () => {
          mounted.bundle = ctx.slots.register({ name: 'plugins.bundle.config', key: 'dsh-zhihu-digest' }, ZhihuDigestConfig);
        });
        ctx.slots.inject('sidebar.panellist', () => {
          mounted.sidebar = ctx.slots.register(
            { name: 'sidebar.panellist', id: 'dsh-zhihu-digest', order: 40, label: () => t('sidebarLabel') },
            ZhihuDigestIcon,
          );
        });
        ctx.slots.inject('main', () => {
          mounted.main = ctx.slots.register({ name: 'main', key: 'dsh-zhihu-digest' }, ZhihuDigestPage);
        });
        return () => {
          for (const key of ['bundle', 'sidebar', 'main']) {
            const dispose = mounted[key];
            mounted[key] = null;
            if (typeof dispose === 'function') dispose();
          }
        };
      },
    };
  },
});
