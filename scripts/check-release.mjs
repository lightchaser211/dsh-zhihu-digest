#!/usr/bin/env node
/**
 * 发布前自检：在仓库根目录执行 `node scripts/check-release.mjs .`
 * 只读检查，不修改任何文件。任何一项失败以非 0 退出。
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import { join, extname, sep } from 'node:path'

const root = process.argv[2] ?? '.'
const problems = []
const notes = []

const REQUIRED = [
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'CHANGELOG.md',
  'package.json',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'lib/service.js',
  'locale/zh.json',
  'locale/en.json',
  'scripts/smoke.mjs',
  'scripts/client-smoke.mjs',
  'docs/FEASIBILITY.md',
  'docs/V2-CONTRACT.md',
  'docs/DETAIL.md',
  'docs/RELEASE-2.1.md',
  'docs/RELEASE-2.2.md',
  'docs/RELEASE-2.3.md',
  'docs/RELEASE-2.4.md',
  'docs/RELEASE-2.5.md',
  'docs/RELEASE-2.6.md',
  'docs/PUBLISH-TO-MARKET.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  '.gitignore',
  '.github/workflows/ci.yml',
  '.github/ISSUE_TEMPLATE/bug_report.md',
  '.github/ISSUE_TEMPLATE/feature_request.md',
  'lib/browser-login.js',
  'lib/policy.js',
  'screenshots.json',
  'assets/screenshot-1-panel.png',
  'assets/screenshot-2-ask-feedback.png'
]

const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml', '.html', '.css', '.txt'])

async function exists(p) {
  try {
    await stat(join(root, p))
    return true
  } catch {
    return false
  }
}

for (const f of REQUIRED) {
  if (!(await exists(f))) problems.push(`缺少必需文件：${f}`)
}

// package.json 关键字段
let pkg = null
try {
  pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
} catch (e) {
  problems.push(`package.json 无法解析：${e.message}`)
}
if (pkg) {
  if (pkg.name !== 'dsh-zhihu-digest') problems.push(`package.json name 应为 dsh-zhihu-digest，实际 ${pkg.name}`)
  if (!/^\d+\.\d+\.\d+/.test(String(pkg.version ?? ''))) problems.push(`package.json version 非法：${pkg.version}`)
  if (pkg.private === true) problems.push('package.json 仍是 private: true，不能发布')
  if (!pkg.main) problems.push('package.json 缺少 main')
  if (pkg.exports?.['.'] !== './index.js') problems.push('package.json exports["."] 应指向 ./index.js')
  if (!pkg.dsh?.bundle?.patch) problems.push('package.json 缺少 dsh.bundle.patch（DSH 认不到插件）')
  if (!pkg.dsh?.client?.inject?.length) problems.push('package.json 缺少 dsh.client.inject')
  if (!pkg.engines?.dsh) problems.push('package.json 缺少 engines.dsh')
  if (pkg.license !== 'MIT') problems.push(`package.json license 应为 MIT，实际 ${pkg.license}`)
  for (const f of ['index.js', 'client.js', 'lib', 'locale']) {
    if (!(pkg.files ?? []).some((x) => x === f || x.startsWith(`${f}/`))) problems.push(`package.json files 未包含 ${f}`)
  }
  notes.push(`version ${pkg.version}`)
}

// 递归扫描文本文件
const SECRET_PATTERNS = [
  { re: /z_c0=(?!demo|fake|test|fixture|dummy|xxx|placeholder)[A-Za-z0-9_%\-]{16,}/i, name: '疑似真实 Cookie（z_c0=...）' },
  { re: /d_c0=(?!demo|fake|test|fixture|dummy|xxx|placeholder)[A-Za-z0-9_%\-]{16,}/i, name: '疑似真实 Cookie（d_c0=...）' },
  { re: /(?:api[_-]?key|secret|password)\s*[:=]\s*['"][^'"]{12,}['"]/i, name: '疑似硬编码密钥' }
]
const ABS_PATH = [/[A-Za-z]:\\\\/, /[A-Za-z]:\\[A-Za-z]/]
// 允许出现在文档里的示例路径（README 的 PowerShell 示例除外）
const ABS_ALLOW_FILES = new Set(['README.md', 'README.zh-CN.md', 'docs/FEASIBILITY.md', 'docs/V2-CONTRACT.md'])

const files = []
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'reports' || entry.name === '.git') continue
    const rel = dir === '.' ? entry.name : `${dir}/${entry.name}`
    if (entry.isDirectory()) await walk(rel)
    else files.push(rel)
  }
}
process.chdir(root)
await walk('.')

for (const rel of files) {
  const base = rel.split('/').pop()
  if (base.startsWith('_') && base.endsWith('.mjs')) problems.push(`发现临时探针脚本未清理：${rel}`)
  if (!TEXT_EXT.has(extname(rel))) continue
  let text
  try {
    text = await readFile(rel, 'utf8')
  } catch {
    continue
  }
  if (rel !== 'scripts/check-release.mjs') {
    for (const { re, name } of SECRET_PATTERNS) {
      if (re.test(text)) problems.push(`${rel} 含${name}，禁止提交`)
    }
  }
  if (!ABS_ALLOW_FILES.has(rel)) {
    for (const re of ABS_PATH) {
      if (re.test(text)) {
        problems.push(`${rel} 含本机绝对路径，发布物不应出现：${String(text.match(re)?.[0] ?? '')}`)
        break
      }
    }
  }
}

// locale 键一致性
let zh = null
let en = null
try {
  zh = JSON.parse(await readFile('locale/zh.json', 'utf8'))
  en = JSON.parse(await readFile('locale/en.json', 'utf8'))
} catch (e) {
  problems.push(`locale 读取失败：${e.message}`)
}
// 展平成 `a.b.c` 路径再比对，避免嵌套结构（meta/ui）掩盖缺失键
function flatten(obj, prefix = '') {
  const out = []
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...flatten(v, path))
    else out.push(path)
  }
  return out
}
if (zh && en) {
  const kz = flatten(zh).sort()
  const ke = flatten(en).sort()
  const missingEn = kz.filter((k) => !ke.includes(k))
  const missingZh = ke.filter((k) => !kz.includes(k))
  if (missingEn.length) problems.push(`locale/en.json 缺少键：${missingEn.slice(0, 8).join(', ')}`)
  if (missingZh.length) problems.push(`locale/zh.json 缺少键：${missingZh.slice(0, 8).join(', ')}`)
  notes.push(`locale ${kz.length} keys`)
}

// 市场截图清单（awesome-dsh-plugin / dshmarket 读取）
try {
  const shots = JSON.parse(await readFile('screenshots.json', 'utf8'))
  const list = Array.isArray(shots) ? shots : shots?.screenshots
  if (!Array.isArray(list) || list.length < 1 || list.length > 8) {
    problems.push('screenshots.json 必须列出 1-8 张截图')
  } else {
    for (const rel of list) {
      if (typeof rel !== 'string' || rel.startsWith('/') || rel.includes('..')) {
        problems.push(`screenshots.json 路径非法：${String(rel)}`)
        continue
      }
      if (!(await exists(rel))) problems.push(`screenshots.json 指向的文件不存在：${rel}`)
    }
    notes.push(`screenshots ${list.length} images`)
  }
} catch (e) {
  problems.push(`screenshots.json 读取失败：${e.message}`)
}

// 报告目录不应随仓库发布
if (await exists('reports')) notes.push('提示：reports/ 存在，确认已被 .gitignore 忽略')

console.log(`check-release: scanned ${files.length} files in ${root}`)
for (const n of notes) console.log(`  · ${n}`)
if (problems.length) {
  console.error(`\n✗ ${problems.length} problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log('\n✓ release package looks good')
