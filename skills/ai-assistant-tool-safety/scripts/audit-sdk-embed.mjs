#!/usr/bin/env node
// 查一个嵌了 Claude Agent SDK 的项目：每个 query() 调用写没写「必须改的默认值」，代码里有没有写死的 key，
// 本机端口绑在哪。只读，不改文件；只看文本，结论要人对（选项可能在别的文件里拼好再展开进来）。
//
//   node audit-sdk-embed.mjs [目录]          默认当前目录，递归找 .ts/.tsx/.js/.mjs/.cjs
//   node audit-sdk-embed.mjs <目录> --json   输出 JSON
//
// 每个 query({...}) 调用（文件里引了 @anthropic-ai/claude-agent-sdk 的）查这几项，对应 references/claude-agent-sdk.md：
//   settingSources        ①  要显式写，一般是 []
//   disableClaudeAiConnectors / strictMcpConfig   ②  账号上的连接器、只用自己给的 MCP
//   canUseTool            ③  兜底拒绝
//   persistSession        不往 ~/.claude/projects 写会话文件
//   env                   ④  传去掉 CLAUDE* 的环境
// 调用里没看到、但项目别处出现过的，写「别处有：文件:行」（最多 3 处），要人确认是不是展开进了这个调用。
// 另外列出：像 key 的字面量（sk-ant-…、sk-…、AKIA…、ghp_…）；xxxServer.listen(...) 那一行没写 127.0.0.1 的。
// 有调用缺项或有 key 时退出码 1。只用 node 自带模块。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
  process.exit(0)
}
const ROOT = resolve(args.find((a) => !a.startsWith('--')) ?? '.')
if (!existsSync(ROOT)) { console.error(`找不到 ${ROOT}`); process.exit(2) }
const SKIP = new Set(['node_modules', 'dist', 'build', 'target', '.git', '.worktrees', 'coverage'])
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = join(d, e.name)
  if (e.isDirectory()) return SKIP.has(e.name) || e.name.startsWith('.') ? [] : walk(p)
  return /\.(m|c)?[jt]sx?$/.test(e.name) && !/\.(test|spec)\./.test(e.name) && !e.name.endsWith('.d.ts') ? [p] : []
})
const files = walk(ROOT).map((f) => ({ f, rel: relative(ROOT, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length

const CHECKS = [
  ['settingSources', /\bsettingSources\s*:/, '① 不写就加载 ~/.claude 的设置、CLAUDE.md、hooks'],
  ['disableClaudeAiConnectors / strictMcpConfig', /\b(disableClaudeAiConnectors|strictMcpConfig)\b/, '② 账号上的连接器会进会话'],
  ['canUseTool', /\bcanUseTool\s*:/, '③ 没有兜底，漏网的工具没人拦'],
  ['persistSession', /\bpersistSession\s*:\s*false/, '会话文件写进 ~/.claude/projects'],
  ['env', /\benv\s*:/, '④ 宿主的 CLAUDE* 变量传下去，底下的 Claude Code 当自己是子会话'],
]
/** 从 query( 开始按括号配对取出整个调用的文本 */
function callText(text, start) {
  let depth = 0
  for (let i = text.indexOf('(', start); i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return text.slice(start, i + 1)
  }
  return text.slice(start)
}
/** 项目里别处出现这一项的位置（最多 3 处，不算这个调用自己），给人顺着展开的变量去找 */
const elsewhere = (re, self) => {
  const out = []
  for (const { rel, text } of files) {
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
      if (rel === self.rel && m.index >= self.start && m.index < self.end) continue
      const lineStart = text.lastIndexOf('\n', m.index) + 1
      if (/^\s*(\/\/|\*|\/\*)/.test(text.slice(lineStart, m.index))) continue // 注释里提到的不算
      const at = `${rel}:${lineOf(text, m.index)}`
      if (out.includes(at)) continue
      out.push(at)
      if (out.length === 3) return out.join('、')
    }
  }
  return out.length ? out.join('、') : null
}

const calls = []
for (const { rel, text } of files) {
  if (!/@anthropic-ai\/claude-agent-sdk/.test(text)) continue
  for (const m of text.matchAll(/(?<![\w.])query\s*\(\s*\{/g)) {
    const body = callText(text, m.index)
    const missing = []
    for (const [name, re, why] of CHECKS) {
      if (re.test(body)) continue
      const other = elsewhere(re, { rel, start: m.index, end: m.index + body.length })
      missing.push({ name, why, elsewhere: other })
    }
    const spreads = [...new Set([...body.matchAll(/\.\.\.\s*([\w.]+)/g)].map((x) => x[1]))]
    calls.push({ at: `${rel}:${lineOf(text, m.index)}`, spreads, missing })
  }
}

const KEY = /\b(sk-ant-[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,})\b/g
const keys = []
const listens = []
for (const { rel, text } of files) {
  for (const m of text.matchAll(KEY)) keys.push(`${rel}:${lineOf(text, m.index)}  ${m[1].slice(0, 10)}…`)
  text.split('\n').forEach((line, i) => {
    if (/\b(?:server|srv|app|http\w*|\w+Server)\.listen\s*\(/.test(line) && !/127\.0\.0\.1|::1|localhost/.test(line)) listens.push(`${rel}:${i + 1}  ${line.trim().slice(0, 100)}`)
  })
}

const bad = calls.some((c) => c.missing.some((x) => !x.elsewhere)) || keys.length > 0
if (args.includes('--json')) console.log(JSON.stringify({ root: ROOT, calls, keys, listens }, null, 2))
else {
  console.log(`目录：${ROOT}\n\n## query() 调用（${calls.length} 个）`)
  if (!calls.length) console.log('没找到引了 @anthropic-ai/claude-agent-sdk 又调 query({...}) 的文件。')
  for (const c of calls) {
    console.log(`\n${c.at}  ${c.missing.length ? `缺 ${c.missing.length} 项` : '五项都写了'}${c.missing.length && c.spreads.length ? `；调用里展开了 ${c.spreads.join('、')}，先看它们` : ''}`)
    for (const x of c.missing) console.log(`    ${x.elsewhere ? '[人看]' : '[缺]  '} ${x.name}：${x.why}${x.elsewhere ? `（别处有：${x.elsewhere}，看是不是展开进了这个调用）` : ''}`)
  }
  console.log(`\n## 像 key 的字面量\n${keys.length ? keys.join('\n') : '没有。'}`)
  console.log(`\n## listen 没写 127.0.0.1 的行（地址可能在变量里，要人看）\n${listens.length ? listens.join('\n') : '没有。'}`)
}
process.exit(bad ? 1 : 0)
