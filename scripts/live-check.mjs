#!/usr/bin/env node
/**
 * 真机自检：用你自己的知乎 Cookie 走一遍「能看到我的收藏夹」的全链路。
 *
 * 用法（三选一）：
 *   node scripts/live-check.mjs --cookie "z_c0=...; d_c0=...; ..."
 *   ZHIHU_COOKIE="z_c0=..." node scripts/live-check.mjs
 *   node scripts/live-check.mjs --cookie-file cookies.txt
 *
 * 它只读、不写 Cookie、不生成报告，逐项打印通过/失败与失败时该怎么办。
 * 退出码 0 = 全通；1 = 有失败项（看 fixes 提示）。
 */
import { readFile } from 'node:fs/promises'
import { inspectCookie, normalizeCookie, ZhihuClient, ZhihuError } from '../lib/zhihu.js'
import { verifyCookie } from '../lib/auth.js'

const STEPS = []
let failed = 0

function step(name, detail) {
  STEPS.push({ name, ...detail })
  if (detail.ok === false) failed += 1
  const mark = detail.ok === false ? 'FAIL' : detail.skip ? 'SKIP' : ' OK '
  const info = detail.info ? `  ${detail.info}` : ''
  console.log(`[${mark}] ${name}${info}`)
  if (detail.fix) console.log(`        → ${detail.fix}`)
}

function argValue(flag) {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const cookieArg = argValue('--cookie')
const cookieFile = argValue('--cookie-file')
let raw = cookieArg || process.env.ZHIHU_COOKIE || ''
if (!raw && cookieFile) raw = await readFile(cookieFile, 'utf8')
raw = String(raw || '').trim()
if (!raw) {
  console.error('缺少 Cookie：用 --cookie "z_c0=..." 、--cookie-file 文件，或环境变量 ZHIHU_COOKIE。')
  process.exit(2)
}

const meta = inspectCookie(raw)
step('读取 Cookie', {
  ok: meta.hasLoginToken,
  info: `${meta.pairs} 个键；${meta.hasLoginToken ? '含 z_c0（登录凭证）' : '缺少 z_c0'}`,
  fix: meta.hasLoginToken ? undefined : '回到知乎重新登录，复制整条 Cookie 请求头（要包含 z_c0）。',
})

const verified = await verifyCookie(raw).catch((error) => ({ ok: false, reason: 'INVALID', message: error?.message }))
if (!verified.ok) {
  step('登录态校验（/me）', {
    ok: false,
    info: verified.message,
    fix:
      verified.reason === 'NETWORK'
        ? '确认能打开 zhihu.com 后重试；有代理请让终端也走代理。'
        : 'Cookie 已失效或不完整，重新登录知乎再复制一次。',
  })
  finish()
}
const user = verified.user
const cookie = normalizeCookie(raw)
step('登录态校验（/me）', { ok: true, info: `已登录：${user.name}（${user.token}）` })

const client = new ZhihuClient({ cookie })
let collections = []
try {
  collections = await client.listCollections({ limit: 200 })
  const priv = collections.filter((row) => row.isPublic === false).length
  step('我的收藏夹列表', {
    ok: true,
    info: `${collections.length} 个（其中私密 ${priv} 个）`,
  })
  if (!collections.length) {
    step('至少有一个收藏夹', {
      ok: false,
      info: '接口返回 0 个收藏夹',
      fix: '先在知乎网页上确认「我的收藏」里确实有收藏夹；若网页有而这里没有，把本脚本输出发我。',
    })
  }
} catch (error) {
  step('我的收藏夹列表', { ok: false, info: describe(error), fix: fixFor(error) })
}

if (collections.length) {
  const biggest = collections[0]
  console.log(`\n收藏夹体积 Top 5：`)
  for (const row of collections.slice(0, 5)) {
    console.log(`  · ${row.title}（${row.itemCount ?? '?'} 条${row.isPublic === false ? '，私密' : ''}）`)
  }
  try {
    const items = await client.listCollectionItems(biggest.id, { limit: 5, html: true })
    step(`读取「${biggest.title}」前 5 条`, { ok: true, info: `拿到 ${items.length} 条` })
    for (const item of items.slice(0, 3)) console.log(`        - [${item.kind}] ${item.title}`)
    if (items.length) {
      const full = await client.hydrate(items[0])
      const chars = (full.text || '').length
      step('展开一篇全文', {
        ok: chars > 200,
        info: `${chars} 字${full.dropped?.length ? `，丢弃 ${full.dropped.length} 段（格式问题）` : ''}`,
        fix: chars > 200 ? undefined : '这篇正文太短或只有图片，换一篇（报告引擎会自动跳过这类）。',
      })
    }
  } catch (error) {
    step('读取收藏夹内容', { ok: false, info: describe(error), fix: fixFor(error) })
  }
}

finish()

function describe(error) {
  if (error instanceof ZhihuError) return `[${error.code}] ${error.message}`
  return String(error?.message || error)
}

function fixFor(error) {
  const code = error instanceof ZhihuError ? error.code : ''
  if (code === 'AUTH_REQUIRED') return 'Cookie 过期或被判定为异常登录：重新登录知乎、复制最新 Cookie。'
  if (code === 'RATE_LIMITED') return '触发频率限制：等 1–2 分钟再跑，或把 --pace 调大（默认 350ms）。'
  if (code === 'USER_NOT_FOUND') return '账号不存在或被封；换成别人的用户名试试。'
  if (code === 'SIGNATURE_REQUIRED') return '知乎要求签名头：先在浏览器打开收藏夹页面，过几分钟再试；若一直如此请把输出发我。'
  return '把本段完整输出发我，我按错误码继续查。'
}

function finish() {
  console.log(`\n${failed ? `✗ ${failed} 项未通过` : '✓ 全链路通过：能看到账号、收藏夹和文章正文'}`)
  if (failed) {
    console.log('排查顺序：Cookie 是否含 z_c0 → 能否在浏览器打开 zhihu.com/collections → 是否触发了频率限制。')
    console.log(`步骤明细：${JSON.stringify(STEPS.map((s) => ({ step: s.name, ok: s.ok !== false })))}`)
  }
  process.exit(failed ? 1 : 0)
}
