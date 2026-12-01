#!/usr/bin/env node
// 把「开工检查清单」里能机械查的几项对一个 Tauri + sidecar 项目查一遍（只读，不改文件）。
//
//   node check-wiring.mjs [项目根目录]            默认当前目录
//   node check-wiring.mjs <根> --json              输出 JSON
//   --build-rs <路径>      默认 src-tauri/build.rs（读 COMMANDS 里的字符串）
//   --rust-src <目录>      默认 src-tauri/src（找 generate_handler![...]）
//   --capabilities <目录>  默认 src-tauri/capabilities（读 allow-xxx）
//   --frontend <目录>      默认 src（找 invoke("xxx")）
//   --shared <目录>        默认 sidecar/src/shared（查它只引 shared 自己）
//   --sidecar <目录>       默认 sidecar/src（查 server.listen 绑在哪）
//   --max-ts 600 --max-rs 800   文件行数上限
//
// 查五项：
//   1. Rust 命令四处对齐：build.rs 声明 / generate_handler 注册 / capabilities 给了窗口 / 前端 invoke
//   2. eslint 规则：no-floating-promises、no-misused-promises、switch-exhaustiveness-check、no-explicit-any、max-lines
//   3. shared 文件夹是纯的：不引 node:、不引包、不引 shared 以外的文件
//   4. sidecar 里 xxxServer.listen(...) 那一行写了 127.0.0.1（没写的列出来给人看）
//   5. 超过行数上限的文件，不算测试文件（项目里的「只许变短」名单要人对）
// 找不到的文件或目录那一项写「跳过」。有问题时退出码 1。只用 node 自带模块。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
  process.exit(0)
}
const VALUE = new Set(['--build-rs', '--rust-src', '--capabilities', '--frontend', '--shared', '--sidecar', '--max-ts', '--max-rs'])
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
const ROOT = resolve(args.find((a, i) => !a.startsWith('--') && !VALUE.has(args[i - 1])) ?? '.')
const P = (p) => resolve(ROOT, p)
const cfg = {
  buildRs: P(opt('--build-rs', 'src-tauri/build.rs')),
  rustSrc: P(opt('--rust-src', 'src-tauri/src')),
  caps: P(opt('--capabilities', 'src-tauri/capabilities')),
  frontend: P(opt('--frontend', 'src')),
  shared: P(opt('--shared', 'sidecar/src/shared')),
  sidecar: P(opt('--sidecar', 'sidecar/src')),
  maxTs: Number(opt('--max-ts', 600)),
  maxRs: Number(opt('--max-rs', 800)),
}
const SKIP_DIRS = new Set(['node_modules', 'dist', 'target', '.git', '.worktrees', 'gen', 'build', 'coverage'])
const walk = (dir, exts) => !existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name)
  if (e.isDirectory()) return SKIP_DIRS.has(e.name) || e.name.startsWith('.') ? [] : walk(p, exts)
  return exts.some((x) => e.name.endsWith(x)) ? [p] : []
})
const rel = (p) => relative(ROOT, p).split(sep).join('/')
const read = (p) => readFileSync(p, 'utf8')
const results = []
const report = (name, status, lines = []) => results.push({ name, status, lines })

// 1. Rust 命令四处对齐
{
  if (!existsSync(cfg.buildRs) || !existsSync(cfg.rustSrc)) report('Rust 命令四处对齐', '跳过', [`没找到 ${rel(cfg.buildRs)} 或 ${rel(cfg.rustSrc)}`])
  else {
    const declared = new Set()
    const m = read(cfg.buildRs).match(/COMMANDS\s*:[^=]*=\s*&\[([\s\S]*?)\]/)
    if (m) for (const s of m[1].matchAll(/"([\w-]+)"/g)) declared.add(s[1])
    const registered = new Set()
    for (const f of walk(cfg.rustSrc, ['.rs'])) {
      for (const h of read(f).matchAll(/generate_handler!\s*\[([\s\S]*?)\]/g)) {
        for (const id of h[1].split(',').map((s) => s.replace(/\/\/.*$/gm, '').trim()).filter(Boolean)) registered.add(id.split('::').pop())
      }
    }
    const granted = new Set()
    for (const f of walk(cfg.caps, ['.json'])) {
      for (const p of read(f).matchAll(/"allow-([a-z0-9-]+)"/g)) granted.add(p[1].replace(/-/g, '_'))
    }
    const invoked = new Map()
    for (const f of walk(cfg.frontend, ['.ts', '.tsx', '.js', '.vue', '.svelte'])) {
      if (/\.test\.|\.spec\./.test(f)) continue
      for (const c of read(f).matchAll(/\binvoke\s*(?:<[^>()]*(?:<[^>]*>[^>()]*)*>)?\s*\(\s*["'`]([\w-]+)["'`]/g)) {
        if (!invoked.has(c[1])) invoked.set(c[1], rel(f))
      }
    }
    const lines = []
    const diff = (a, b) => [...a].filter((x) => !b.has(x)).sort()
    const say = (list, msg) => { if (list.length) lines.push(`${msg}：${list.join('、')}`) }
    if (!declared.size) lines.push(`${rel(cfg.buildRs)} 里没读到 COMMANDS 清单（没声明的话，Tauri 不按 capabilities 检查应用命令）`)
    else {
      say(diff(invoked.keys(), declared).map((c) => `${c}（${invoked.get(c)}）`), '前端调了、build.rs 没声明')
      say(diff(declared, registered), 'build.rs 声明了、generate_handler 没注册')
      say(diff(registered, declared), '注册了、build.rs 没声明')
      say(diff(granted, declared), 'capabilities 给了、build.rs 里没有')
      say(diff(declared, granted), '声明了、没有给任何窗口')
    }
    report('Rust 命令四处对齐', lines.length ? '有问题' : '通过', lines.length ? lines : [`${declared.size} 个命令，前端调了 ${invoked.size} 个`])
  }
}

// 2. eslint 规则
{
  const f = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.ts', 'eslint.config.cjs', '.eslintrc.json', '.eslintrc.cjs', '.eslintrc.js'].map(P).find(existsSync)
  if (!f) report('eslint 规则', '跳过', ['没找到 eslint 配置'])
  else {
    const text = read(f)
    const want = ['no-floating-promises', 'no-misused-promises', 'switch-exhaustiveness-check', 'no-explicit-any', 'max-lines']
    const missing = want.filter((r) => !text.includes(r))
    report('eslint 规则', missing.length ? '有问题' : '通过', missing.length ? [`${rel(f)} 里没有：${missing.join('、')}`] : [rel(f)])
  }
}

// 3. shared 是纯的
{
  if (!existsSync(cfg.shared)) report('shared 只引 shared', '跳过', [`没找到 ${rel(cfg.shared)}`])
  else {
    const lines = []
    for (const f of walk(cfg.shared, ['.ts', '.tsx', '.mts'])) {
      if (/\.test\.|\.spec\./.test(f)) continue
      for (const m of read(f).matchAll(/\b(?:import|export)\b[^'";]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g)) {
        const spec = m[1] ?? m[2]
        if (spec.startsWith('.')) {
          const target = resolve(dirname(f), spec)
          if (!(target + sep).startsWith(cfg.shared + sep) && target !== cfg.shared) lines.push(`${rel(f)} 引了 shared 外面的 ${spec}`)
        } else lines.push(`${rel(f)} 引了 ${spec.startsWith('node:') ? 'Node 模块' : '包'} ${spec}`)
      }
    }
    report('shared 只引 shared', lines.length ? '有问题' : '通过', lines)
  }
}

// 4. 本机端口绑 127.0.0.1
{
  if (!existsSync(cfg.sidecar)) report('本机端口只绑 127.0.0.1', '跳过', [`没找到 ${rel(cfg.sidecar)}`])
  else {
    const lines = []
    let seen = 0
    for (const f of walk(cfg.sidecar, ['.ts', '.mts', '.js', '.mjs'])) {
      if (/\.test\.|\.spec\./.test(f)) continue
      read(f).split('\n').forEach((line, i) => {
        if (!/\b(?:server|srv|app|http\w*|\w+Server)\.listen\s*\(/.test(line)) return
        seen++
        if (!/127\.0\.0\.1|::1|localhost/.test(line)) lines.push(`${rel(f)}:${i + 1}  ${line.trim().slice(0, 100)}`)
      })
    }
    report('本机端口只绑 127.0.0.1', lines.length ? '要人看' : '通过', lines.length ? ['这几行没写明 127.0.0.1（地址可能在变量里，要人看）：', ...lines] : [`${seen} 处 listen 都写了`])
  }
}

// 5. 文件行数
{
  const lines = []
  const check = (dir, exts, max) => walk(dir, exts).forEach((f) => {
    if (/\.test\.|\.spec\./.test(f)) return // 测试文件不算（和项目里的架构测试一样）
    const n = read(f).split('\n').length
    if (n > max) lines.push(`${rel(f)}  ${n} 行（上限 ${max}）`)
  })
  const dirs = [...new Set([cfg.frontend, cfg.sidecar])].filter(existsSync)
  for (const d of dirs) check(d, ['.ts', '.tsx', '.mts'], cfg.maxTs)
  if (existsSync(cfg.rustSrc)) check(cfg.rustSrc, ['.rs'], cfg.maxRs)
  report('文件行数上限', lines.length ? '要人看' : '通过', lines.length ? ['超了的（在项目名单里、只许变短的不算问题）：', ...lines.sort()] : [])
}

if (args.includes('--json')) console.log(JSON.stringify({ root: ROOT, results }, null, 2))
else {
  console.log(`项目：${ROOT}\n`)
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}`)
    for (const l of r.lines) console.log(`    ${l}`)
  }
}
process.exit(results.some((r) => r.status === '有问题') ? 1 : 0)
