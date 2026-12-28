// 客户端一半（client.js）的离线冒烟测试：不渲染 React 树，只验证模块信封、
// apply/inject 契约、三个 slot 注册、v2 六步流程的关键实现点，以及中英文字典的一致性。
// 运行：node scripts/client-smoke.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const code = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const zh = JSON.parse(fs.readFileSync(path.join(root, 'locale', 'zh.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(root, 'locale', 'en.json'), 'utf8'));

let results = 0;
let failures = 0;
function check(label, ok, detail = '') {
  results += 1;
  if (ok) {
    console.log(`PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${label}  ${detail}`);
  }
}

// 极简 React 替身：只要模块顶层能跑通即可（组件渲染只覆盖初始 state 分支）。
const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Fragment: 'Fragment',
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useMemo: (factory) => factory(),
  useCallback: (fn) => fn,
  useRef: (value) => ({ current: value }),
};

let captured = null;
const fakeWindow = {
  __ModuleLoader__: {
    load(config) {
      captured = config;
    },
  },
};

const moduleCache = { react: React, 'react-dom': { createRoot: () => ({ render: () => {} }) } };
const fakeRequire = (id) => {
  if (id in moduleCache) return moduleCache[id];
  throw new Error(`unexpected require(${id})`);
};

// client.js 是浏览器脚本（不是 ESM），用 Function 包一层注入 window/require。
// eslint-disable-next-line no-new-func
new Function('window', 'require', 'document', code)(fakeWindow, fakeRequire, { title: '' });

check('调用 window.__ModuleLoader__.load', captured !== null);
check('模块 id 等于包名', captured?.id === 'dsh-zhihu-digest', String(captured?.id));
check('factory 是函数', typeof captured?.factory === 'function');

const exported = captured ? captured.factory(fakeRequire) : null;
check('导出 apply', typeof exported?.apply === 'function');
check("inject 声明了 'slots'", JSON.stringify(exported?.inject) === JSON.stringify(['slots']), JSON.stringify(exported?.inject));

/* ---------------------------- v2 字典一致性 ---------------------------- */

const zhKeys = Object.keys(zh.ui || {});
const enKeys = Object.keys(en.ui || {});
check('zh 字典非空', zhKeys.length > 100, `实际 ${zhKeys.length}`);
check('en 字典与 zh 键名一致', zhKeys.length === enKeys.length && zhKeys.every((key) => key in en.ui), `zh ${zhKeys.length} / en ${enKeys.length}`);
check('所有 zh 文案都是非空字符串', zhKeys.every((key) => typeof zh.ui[key] === 'string' && zh.ui[key].trim().length > 0));
check('所有 en 文案都是非空字符串', enKeys.every((key) => typeof en.ui[key] === 'string' && en.ui[key].trim().length > 0));

const requiredV2Keys = [
  'step.connect',
  'step.user',
  'step.collections',
  'step.tier',
  'step.progress',
  'step.report',
  'conn.pasteCookie',
  'conn.browser',
  'conn.whyQr',
  'conn.whyQrBody',
  'conn.disconnect',
  'user.resolve',
  'user.useMine',
  'collections.selectAll',
  'collections.clear',
  'collections.firstNApply',
  'collections.selected',
  'tier.selected',
  'tier.generate',
  'progress.stage.fetch',
  'progress.stage.notes',
  'progress.stage.synthesize',
  'progress.stage.write',
  'progress.cancel',
  'report.copy',
  'report.openDir',
  'report.regenerate',
  'err.dismiss',
  'err.fix.auth',
  'err.unknownFix',
];
const missingZhKeys = requiredV2Keys.filter((key) => !(key in zh.ui));
const missingEnKeys = requiredV2Keys.filter((key) => !(key in en.ui));
check('zh 覆盖 v2 六步流程全部关键文案', missingZhKeys.length === 0, JSON.stringify(missingZhKeys));
check('en 覆盖 v2 六步流程全部关键文案', missingEnKeys.length === 0, JSON.stringify(missingEnKeys));

/* --------------------------- v2.1 一键登录文案 --------------------------- */

const requiredV21Keys = [
  'conn.oneClick',
  'conn.oneClickHint',
  'conn.loginStarting',
  'conn.loginWaiting',
  'conn.loginVerifying',
  'conn.loginSuccess',
  'conn.loginError',
  'conn.loginTimeout',
  'conn.loginCancelled',
  'conn.loginCancel',
  'conn.loginCancelling',
  'conn.loginRetry',
  'conn.loginUsePaste',
  'conn.otherWays',
  'conn.otherWaysHint',
  'conn.fallbackHint',
];
const missingV21Zh = requiredV21Keys.filter((key) => typeof zh.ui[key] !== 'string' || !zh.ui[key].trim());
const missingV21En = requiredV21Keys.filter((key) => typeof en.ui[key] !== 'string' || !en.ui[key].trim());
check('zh 覆盖 v2.1 一键登录全部文案', missingV21Zh.length === 0, JSON.stringify(missingV21Zh));
check('en 覆盖 v2.1 一键登录全部文案', missingV21En.length === 0, JSON.stringify(missingV21En));
check('zh 主按钮文案是一键登录', zh.ui['conn.oneClick'] === '一键登录（打开窗口扫码）', String(zh.ui['conn.oneClick']));
check('en 主按钮文案是一键登录', en.ui['conn.oneClick'] === 'One-click login (scan QR)', String(en.ui['conn.oneClick']));
check(
  'zh 未连接提示主推一键登录且说明无需 F12',
  /一键登录/.test(zh.ui['conn.sectionHintDisconnected']) &&
    /不需要按 F12/.test(zh.ui['conn.sectionHintDisconnected']) &&
    /登录页|登录窗口/.test(zh.ui['conn.oneClickHint']) &&
    /不需要 F12/.test(zh.ui['conn.oneClickHint']),
);
check(
  'en 未连接提示主推一键登录且说明无需 F12',
  /One-click login/.test(en.ui['conn.sectionHintDisconnected']) &&
    /No F12/.test(en.ui['conn.sectionHintDisconnected']) &&
    /login page|login window/i.test(en.ui['conn.oneClickHint']) &&
    /no F12/.test(en.ui['conn.oneClickHint']),
);
const allZhText = Object.values(zh.ui).join('\n');
const allEnText = Object.values(en.ui).join('\n');
check(
  '不再出现「不支持扫码 / 无法代为扫码」类旧文案',
  !/不支持扫码|无法代为扫码|扫码登录不可用|二维码不做|为什么不能扫码/.test(allZhText + '\n' + allEnText),
);
check(
  '不再出现「扫码登录不可用」的错误指引',
  !/扫码登录不可用/.test(allZhText + '\n' + allEnText),
);
check(
  '登录失败文案指向重试与改用粘贴',
  /重试/.test(zh.ui['conn.loginRetry']) &&
    /粘贴/.test(zh.ui['conn.loginUsePaste']) &&
    /Retry|Try again/i.test(en.ui['conn.loginRetry']) &&
    /paste/i.test(en.ui['conn.loginUsePaste']),
);
check(
  '其他方式折叠区文案',
  /其他方式/.test(zh.ui['conn.otherWays']) &&
    /粘贴/.test(zh.ui['conn.otherWays']) &&
    /导入/.test(zh.ui['conn.otherWays']) &&
    /Other ways/i.test(en.ui['conn.otherWays']) &&
    /paste/i.test(en.ui['conn.otherWays']) &&
    /import/i.test(en.ui['conn.otherWays']),
);
check(
  'zh 固定错误指引指向一键登录',
  /一键登录/.test(zh.ui['err.fix.auth']) &&
    /一键登录/.test(zh.ui['err.fix.cookieExpired']) &&
    /其他方式/.test(zh.ui['err.fix.auth']),
);
check(
  'en 固定错误指引指向一键登录',
  /One-click login/.test(en.ui['err.fix.auth']) &&
    /One-click login/.test(en.ui['err.fix.cookieExpired']) &&
    /Other ways/.test(en.ui['err.fix.auth']),
);

// client.js 内嵌字典必须与 locale/*.json 完全一致，避免两处文案漂移。
const messagesMatch = code.match(/const MESSAGES = (\{[\s\S]*?\n    \});/);
let embedded = null;
try {
  embedded = messagesMatch ? JSON.parse(messagesMatch[1]) : null;
} catch (error) {
  embedded = null;
}
check('client.js 内嵌 MESSAGES 可解析', Boolean(embedded), String(messagesMatch ? 'JSON 解析失败' : '未找到 MESSAGES'));
check('内嵌 zh 字典与 locale/zh.json 一致', Boolean(embedded) && JSON.stringify(embedded.zh) === JSON.stringify(zh.ui));
check('内嵌 en 字典与 locale/en.json 一致', Boolean(embedded) && JSON.stringify(embedded.en) === JSON.stringify(en.ui));

/* ------------------------------ v2 实现点 ------------------------------ */

check('通过 ctx.get("locale") 取语言服务', code.includes("ctx.get('locale')"));
check('向 dsh-zhihu-digest 命名空间注册双语文案', code.includes('service.register(NS, MESSAGES)'));
check('订阅 locale 变化以即时切换文案', code.includes('localeService.subscribe'));
check('路由：连接', code.includes("api('connect'"));
check('路由：从本机浏览器导入', code.includes("api('connect/browser'"));
check('路由：解析用户', code.includes('user?token='));
check('路由：收藏夹支持 token 参数', code.includes('collections?token='));
check('路由：生成报告', code.includes("api('report'"));
check('路由：轮询 /job?id=', code.includes('job?id='));
check('路由：取消任务', code.includes("api('cancel'"));
check('路由：报告列表', code.includes("api('reports'"));
check('路由：读取报告文件', code.includes('report-file?file='));
check('路由：删除报告文件与清空全部', code.includes("api('report-delete'") && code.includes("api('reports-clear'"));
check('错误统一渲染 message + fix 两行', code.includes('error.message') && code.includes('error.fix'));
check('复用 v1 Markdown 渲染器', code.includes('function renderMarkdown(') && code.includes('renderMarkdown(markdown)'));
check('保留 sidebar 图标尺寸契约', code.includes('function ZhihuDigestIcon(') && code.includes('strokeWidth: active ? 2 : 1.6'));
check(
  '登录路由：start / status / cancel',
  code.includes("api('login/start'") &&
    code.includes("api('login/status')") &&
    code.includes("api('login/cancel'"),
);
check(
  '主按钮调用 startLogin 且主文案是一键登录',
  code.includes('onClick: startLogin') &&
    code.includes("t('conn.oneClick')") &&
    code.includes("t('conn.oneClickHint')"),
);
check(
  '等待态轮询 login/status（约 1.5s）并展示等待文案与取消按钮',
  /const timer = setInterval\(tick, 1500\)/.test(code) &&
    code.includes("'conn.loginWaiting'") &&
    code.includes("'conn.loginVerifying'") &&
    code.includes("onClick: cancelLogin") &&
    code.includes("t('conn.loginCancel')"),
);
check(
  '轮询在卸载/离开时清理定时器',
  /const timer = setInterval\(tick, 1500\);[\s\S]{0,500}alive = false;[\s\S]{0,120}clearInterval\(timer\)/.test(code),
);
check(
  '登录成功后刷新状态并拉取自选收藏夹',
  /next\.status === 'success'[\s\S]{0,300}refreshStatus\(\)[\s\S]{0,300}loadCollections\('', false\)/.test(code),
);
check(
  '登录失败渲染错误与重试/改用粘贴',
  code.includes("t('conn.loginRetry')") &&
    code.includes("t('conn.loginUsePaste')") &&
    code.includes("setError(new UiError(next.error || next.message || t('conn.loginError'), t('conn.fallbackHint')))"),
);
check(
  '粘贴 Cookie 与本机浏览器导入折叠进 details「其他方式」',
  /'details',\s*\{\s*className: 'dshzd-details',\s*open: otherOpen/.test(code) &&
    code.includes("h('summary', null, t('conn.otherWays'))") &&
    code.includes("t('conn.pasteCookie')") &&
    code.includes('onClick: submitCookie') &&
    code.includes('onClick: importFromBrowser'),
);
check(
  '保留扫码原理说明折叠区',
  code.includes("t('conn.whyQr')") && code.includes("t('conn.whyQrBody')") && /真实知乎登录页/.test(zh.ui['conn.whyQrBody']),
);
check(
  '一键登录按钮为未连接区主按钮',
  /className: 'dshzd-btn primary'[^\n]*onClick: startLogin/.test(code),
);

/* ------------------------------ v2.2 选择体验 ------------------------------ */

const requiredV22Keys = [
  'collections.expand',
  'collections.collapse',
  'collections.loadMore',
  'collections.loadingMore',
  'collections.pickAll',
  'collections.pickNone',
  'collections.wholeTag',
  'collections.partialTag',
  'collections.selectedDetailed',
  'collections.overCap',
  'collections.wholeItemsHint',
  'collections.unreadableShort',
  'collections.unreadableNone',
  'collections.unreadableKind',
  'collections.emptyRow',
  'collections.itemsLoading',
  'collections.itemsError',
  'collections.itemsRetry',
  'collections.itemsEmpty',
  'collections.itemsEmptyHint',
  'item.excerptPlaceholder',
  'item.upvotes',
  'item.kind.answer',
  'item.kind.article',
  'item.kind.pin',
  'item.kind.zvideo',
];
const missingV22Zh = requiredV22Keys.filter((key) => typeof zh.ui[key] !== 'string' || !zh.ui[key].trim());
const missingV22En = requiredV22Keys.filter((key) => typeof en.ui[key] !== 'string' || !en.ui[key].trim());
check('zh 覆盖 v2.2 选择体验全部文案', missingV22Zh.length === 0, JSON.stringify(missingV22Zh));
check('en 覆盖 v2.2 选择体验全部文案', missingV22En.length === 0, JSON.stringify(missingV22En));

check(
  '收藏夹可展开/收起并带 aria 状态',
  code.includes('const toggleExpand = (id) =>') &&
    code.includes("'aria-expanded': isOpen") &&
    code.includes("'aria-controls': `dshzd-items-${row.id}`") &&
    code.includes("t(isOpen ? 'collections.collapse' : 'collections.expand')"),
);
check(
  '首次展开才懒加载收藏夹条目（offset 0）且不预取',
  /const toggleExpand = \(id\) => \{[\s\S]{0,260}if \(!entry\) \{[\s\S]{0,80}void loadItemsPage\(id, 0, target \? target\.token : '', false\)/.test(code),
);
check(
  '加载更多携带 paging.nextOffset 并 append 合并',
  code.includes('void loadItemsPage(id, entry.nextOffset, target ? target.token : \'\', true)') &&
    code.includes('const nextOffset = paging.nextOffset !== undefined') &&
    code.includes('if (loaded && !error && entry.hasMore)'),
);
check(
  '条目内部去重并更新 hasMore/nextOffset',
  code.includes('const seen = new Set(baseItems.map((row) => row.key))') &&
    code.includes('hasMore, nextOffset'),
);
check(
  '收藏夹三态：整夹 / 逐篇 / 未选',
  code.includes("if (picked.whole) return 'whole';") &&
    code.includes("return Array.isArray(picked.itemKeys) && picked.itemKeys.length ? 'items' : 'none';") &&
    code.includes("aria-checked': mode === 'items' ? 'mixed'"),
);
check(
  '整夹选中时逐篇禁用；逐篇勾选调用 toggleItemPick',
  code.includes('const disabled = mode === \'whole\' || !readable;') &&
    code.includes('if (!disabled) toggleItemPick(row.id, item.key)') &&
    code.includes('const checked = mode === \'whole\' || (mode === \'items\' && pickedKeys.includes(item.key));'),
);
check(
  '不可读条目禁用并给出原因文案',
  code.includes("item.unreadableReason === 'UNSUPPORTED_KIND'") &&
    code.includes("item.unreadableReason === 'NO_CONTENT'") &&
    code.includes("item.unreadableReason === 'TOO_SHORT'") &&
    code.includes("h('div', { className: 'dshzd-unreadable' }, t(reason))"),
);
check(
  '全选跳过空收藏夹，清空归零',
  code.includes('for (const row of collections) if (numberOf(row.itemCount) > 0) next[row.id] = { whole: true };') &&
    code.includes('const clearAllCollections = () => setPicker({});'),
);
check(
  '全选/清空按钮接入',
  code.includes('onClick: selectAllCollections') && code.includes('onClick: clearAllCollections'),
);
check(
  '选中篇数统计与超限警示',
  code.includes('const cap = currentTier.maxArticles || 0;') &&
    code.includes('const overCap = cap > 0 && selectedArticleCount > cap;') &&
    code.includes("t('collections.overCap', { n: selectedArticleCount, tier: currentTier.label, cap })") &&
    code.includes("t('collections.selectedDetailed', { c: selectedCollections.length, n: selectedCollectionArticleCount })") &&
    code.includes('const selectedSourceCount = selectedCollections.length + selectedColumns.length;'),
);
check(
  '切换用户清空已选与条目缓存',
  /const resolveUser = \(\) =>[\s\S]{0,600}setTarget\(user\);[\s\S]{0,120}await loadCollections\(user\.token, false\)/.test(code) &&
    /const useMine = \(\) => \{[\s\S]{0,120}resetSelection\(\);/.test(code) &&
    /if \(!keepSelection\) \{[\s\S]{0,200}setPicker\(\{\}\);[\s\S]{0,80}setExpanded\(\{\}\);[\s\S]{0,80}setItemsByCollection\(\{\}\);/.test(code),
);
check(
  '刷新收藏夹清缓存并保留整夹勾选',
  code.includes("onClick: () => void loadCollections(target ? target.token : '', true)") &&
    /if \(keepSelection\) \{[\s\S]{0,320}if \(picked && picked\.whole\) next\[row\.id\] = \{ whole: true \};[\s\S]{0,260}setExpanded\(\{\}\);[\s\S]{0,80}setItemsByCollection\(\{\}\)/.test(code),
);
check(
  '加载失败保留已加载条目并支持原位重试',
  code.includes('loadingOffset: null, error: uiError, errorOffset: offset, loaded: current.loaded') &&
    code.includes('const retryItems = (id) =>') &&
    code.includes("void loadItemsPage(id, offset, target ? target.token : '', offset > 0 || entry.loaded)") &&
    code.includes('onClick: () => retryItems(collectionId)'),
);
check(
  '刷新失败时重置在途条目 loadingOffset，确保可重试',
  /if \(keepSelection\) \{\s*uiError\.onRetry = \(\) => \{\s*void loadCollections\(token, true\);\s*\};\s*setItemsByCollection\(\(previous\) => \{[\s\S]{0,600}loadingOffset: null/.test(code) &&
    code.includes("setItemsByCollection((previous) => {"),
);
check(
  '错误提示分隔符走 locale 模板（英文不用全角标点）',
  ['conn.lastErrorLine', 'report.pathLine', 'collections.itemsErrorLine'].every(
    (key) => typeof zh.ui[key] === 'string' && typeof en.ui[key] === 'string' && !/[：，。；！？]/.test(en.ui[key]),
  ) &&
    code.includes("t('conn.lastErrorLine'") &&
    code.includes("t('report.pathLine'") &&
    code.includes("t('collections.itemsErrorLine'") &&
    !code.includes("${t('collections.itemsError')}：") &&
    !code.includes("${t('conn.lastError')}：") &&
    !code.includes("${t('report.path')}："),
);
check('已删除无用的 selectedPickedCount', !code.includes('selectedPickedCount'));
check(
  '生成请求携带整夹/逐篇模式与所选列表',
  code.includes("if (picked.whole) list.push({ id: row.id, mode: 'whole' });") &&
    code.includes("else if (Array.isArray(picked.itemKeys) && picked.itemKeys.length) list.push({ id: row.id, mode: 'items', itemKeys: picked.itemKeys.slice() });") &&
    code.includes('const payload = { tier: canonicalTier(source.tier || tier), collections: collectionsPayload };') &&
    code.includes('if (source.userToken) payload.userToken = source.userToken;'),
);

const absolutePath = code.match(/["'`][A-Za-z]:[\\/]/);
check('代码里没有绝对路径', !absolutePath, absolutePath ? absolutePath[0] : '');
check('没有外部 CSS 引入', !/@import|https?:\/\/[^'"`\s]+\.css/i.test(code));
check('没有新的 require 依赖', !/require\((['"])(?!react)/.test(code));

/* -------------------------------- apply -------------------------------- */

const registrations = [];
const supported = new Set(['plugins.bundle.config', 'sidebar.panellist', 'main']);
const ctx = {
  slots: {
    inject(name, callback) {
      if (!supported.has(name)) throw new Error(`unknown slot ${name}`);
      return callback();
    },
    register(descriptor, component) {
      registrations.push({ descriptor, component });
      return () => {
        registrations.splice(registrations.indexOf(descriptor), 1);
      };
    },
  },
};

let dispose = null;
try {
  dispose = exported.apply(ctx);
} catch (error) {
  check('apply 不抛错', false, String(error?.message || error));
}

check('apply 返回清理函数', typeof dispose === 'function');
check('注册了 3 个 slot', registrations.length === 3, `实际 ${registrations.length}`);

const byName = Object.fromEntries(registrations.map((item) => [item.descriptor.name, item.descriptor]));
check('注册 plugins.bundle.config', Boolean(byName['plugins.bundle.config']));
check('bundle.config key 正确', byName['plugins.bundle.config']?.key === 'dsh-zhihu-digest', String(byName['plugins.bundle.config']?.key));
check('注册 sidebar.panellist', Boolean(byName['sidebar.panellist']));
check('侧边栏 id 正确', byName['sidebar.panellist']?.id === 'dsh-zhihu-digest', String(byName['sidebar.panellist']?.id));
check('侧边栏 label 是函数', typeof byName['sidebar.panellist']?.label === 'function');
check('侧边栏 label 走 locale 文案', byName['sidebar.panellist']?.label?.() === zh.ui.sidebarLabel, String(byName['sidebar.panellist']?.label?.()));
check('侧边栏 order 为数字', Number.isFinite(byName['sidebar.panellist']?.order), String(byName['sidebar.panellist']?.order));
check('注册 main', Boolean(byName.main));
check('main key 正确', byName.main?.key === 'dsh-zhihu-digest', String(byName.main?.key));
check('三个组件都是函数', registrations.every((item) => typeof item.component === 'function'));

// sidebar.panellist 的 ownerProps 是 { size, active }：图标必须接受并铺满给定边长。
const icon = byName['sidebar.panellist'] && registrations.find((item) => item.descriptor.name === 'sidebar.panellist').component;
try {
  const tree = icon({ size: 24, active: true });
  check('图标按 size 渲染', tree?.props?.width === 24 && tree?.props?.height === 24, `${tree?.props?.width}x${tree?.props?.height}`);
  check('图标在选中态加粗描边', tree?.props?.strokeWidth === 2, String(tree?.props?.strokeWidth));
} catch (error) {
  check('图标可独立渲染', false, String(error?.message || error));
}

// plugins.bundle.config 的 ownerProps 是 { view }：summary 只输出一行，不挂载整页。
const config = registrations.find((item) => item.descriptor.name === 'plugins.bundle.config').component;
try {
  const summary = config({ view: 'summary' });
  check('bundle config summary 只画一行', summary?.props?.className === 'dshzd-hint', String(summary?.props?.className));
  check('summary 不渲染整页', summary?.type !== 'section' && typeof summary?.type === 'string', String(summary?.type));
} catch (error) {
  check('bundle config summary 可渲染', false, String(error?.message || error));
}

// main 页初始 state 是「加载中」：离线渲染必须不抛错，且带六步步骤条。
const main = registrations.find((item) => item.descriptor.name === 'main')?.component;
try {
  const tree = main();
  check('main 页初始渲染不抛错', Boolean(tree));
  check('main 页根节点是 dshzd', tree?.props?.className === 'dshzd', String(tree?.props?.className));
  const json = JSON.stringify(tree);
  check('main 页包含六步步骤条', ['step.connect', 'step.user', 'step.collections', 'step.tier', 'step.progress', 'step.report'].every((key) => json.includes(key)));
  check('main 页初始显示加载态', json.includes(zh.ui['common.loading']));
} catch (error) {
  check('main 页可独立渲染', false, String(error?.message || error));
}

if (typeof dispose === 'function') dispose();
check('清理后注册表为空', registrations.length === 0, `残留 ${registrations.length}`);

/* ----------------------------- locale 服务接入 ----------------------------- */

const localeRegistrations = [];
const fakeLocale = {
  getLocale: () => ({ active: 'en', locales: [], revision: 1 }),
  subscribe: () => () => {},
  bind: () => (key, vars) => {
    const text = en.ui[key] || key;
    return vars ? Object.keys(vars).reduce((out, name) => out.split(`{${name}}`).join(String(vars[name])), text) : text;
  },
  register: (ns, dicts) => {
    localeRegistrations.push({ ns, dicts });
    return () => {};
  },
};
const localeCtx = {
  get: (name) => (name === 'locale' ? fakeLocale : undefined),
  effect: (callback) => {
    const cleanup = callback();
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  },
  slots: ctx.slots,
};

let disposeLocale = null;
try {
  disposeLocale = exported.apply(localeCtx);
  check('locale 服务可用时 apply 不抛错', typeof disposeLocale === 'function');
} catch (error) {
  check('locale 服务可用时 apply 不抛错', false, String(error?.message || error));
}

check('向 locale 注册了一个命名空间', localeRegistrations.length === 1 && localeRegistrations[0].ns === 'dsh-zhihu-digest', JSON.stringify(localeRegistrations.map((row) => row.ns)));
check('注册内容同时含 zh/en 且与文件一致', Boolean(localeRegistrations[0]) && JSON.stringify(localeRegistrations[0].dicts) === JSON.stringify({ en: en.ui, zh: zh.ui }));

const localizedLabel = registrations.find((item) => item.descriptor.name === 'sidebar.panellist')?.descriptor.label;
check('英文 locale 下侧边栏走英文文案', localizedLabel?.() === en.ui.sidebarLabel, String(localizedLabel?.()));

if (typeof disposeLocale === 'function') disposeLocale();
check('locale 清理后注册表为空', registrations.length === 0, `残留 ${registrations.length}`);

check('CSS：根容器撑满主面板并内部滚动，防止被 flex 压缩', /\.dshzd\s*\{[^}]*height:100%[^}]*overflow-y:auto/s.test(code) || /\.dshzd\s*\{[^}]*overflow-y:auto[^}]*height:100%/s.test(code));
check('CSS：根容器紧邻子项与收藏夹列表行禁止 shrink', code.includes('.dshzd > * { flex:none; }') && code.includes('.dshzd-list > *, .dshzd-entries > *, .dshzd-collections > * { flex:none; }'));
check(
  '历史报告：逐条删除与清空全部都有确认',
  code.includes("t('report.deleteConfirm')") &&
    code.includes("t('report.clearConfirm')") &&
    code.includes('window.confirm(message)') &&
    code.includes("onClick: clearAllReports") &&
    code.includes('deleteReport(file)'),
);
check(
  '历史报告：展示占用并且删除后刷新列表',
  code.includes("t('report.storage'") &&
    code.includes('setReportStorage') &&
    code.includes('await loadReports()') &&
    Boolean(zh.ui['report.delete']) &&
    Boolean(zh.ui['report.deleteAll']) &&
    Boolean(en.ui['report.deleteConfirm']),
);

console.log(`\n${results - failures}/${results} passed`);
if (failures > 0) process.exitCode = 1;
