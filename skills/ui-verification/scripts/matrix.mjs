#!/usr/bin/env node
// matrix.mjs — 按核对清单批量截图：几个视口 × 深浅色 × 语言，每个组合调一次 shot.mjs，最后出一张表并标出问题。
//
// 用法：
//   node matrix.mjs URL OUTDIR [--sizes 1440x900,375x812] [--themes light,dark] [--langs en-US,zh-TW] [--name home] [-- shot.mjs 的其他参数]
//   node matrix.mjs http://localhost:5173/ shots --langs en-US -- --wait-for "#app .loaded" --wait 2500
//   node matrix.mjs --help
//
// 默认 1440x900、375x812 两个视口，light、dark 两种配色，不改语言。文件名：OUTDIR/<name>-<视口>-<配色>[-<语言>].png。
// `--` 后面的参数原样交给每一次 shot.mjs（--wait、--wait-for、--pre、--eval、--mobile、--full…）。
// 每个组合读 shot.mjs 打出的那一行，表里标出：
//   溢出       scrollWidth > innerWidth（手机宽度最常见：有东西把页面撑宽了）
//   视口不对   innerWidth 和要的宽度不一样
//   配色不对   prefers-color-scheme 和要的不一样
//   语言不对   navigator.language 和 --langs 给的不一样
//   失败       shot.mjs 退出码非 0
// http(s) 地址先探一次，打不开（没起服务、404）直接退出 1，不截 Chrome 的错误页。
// 打印（.pdf）不在这里：用 shot.sh print.pdf … 或 shot.mjs --print 单独截。
// 退出码：有任何一项被标出就是 1。截完自己看图，表只说明「截到的是不是你要的环境」，不说明页面对不对。

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const own = dd >= 0 ? argv.slice(0, dd) : argv;
const pass = dd >= 0 ? argv.slice(dd + 1) : [];
if (own.includes('-h') || own.includes('--help') || own.length < 2) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 20).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(own.length < 2 && !own.includes('-h') && !own.includes('--help') ? 2 : 0);
}
// 默认视口：桌面、手机两档，和 layout-check.mjs 一样（2026-12-19 用户定）。项目有自己的档位就用 --sizes 传
const opt = { sizes: '1440x900,375x812', themes: 'light,dark', langs: '', name: 'shot' };
const pos = [];
for (let i = 0; i < own.length; i++) {
  const k = own[i];
  if (k.startsWith('--')) opt[k.slice(2)] = own[++i];
  else pos.push(k);
}
const [url, outdir] = pos;
// 先探一下地址：打不开时 shot.mjs 会照样截下 Chrome 的错误页、表里看不出来
if (/^https?:/i.test(url)) {
  const bad = await fetch(url).then(r => (r.ok ? null : `HTTP ${r.status}`), e => e.cause?.code || e.message);
  if (bad) { console.error(`matrix.mjs: 打不开 ${url}（${bad}），开发服务器起了吗？`); process.exit(1); }
}
mkdirSync(outdir, { recursive: true });
const list = s => (s ? s.split(',').map(x => x.trim()).filter(Boolean) : []);
const langs = list(opt.langs);

const rows = [];
for (const size of list(opt.sizes)) for (const theme of list(opt.themes)) for (const lang of langs.length ? langs : [null]) {
  const file = join(outdir, `${opt.name}-${size}-${theme}${lang ? '-' + lang : ''}.png`);
  const args = [join(here, 'shot.mjs'), file, size, url, `--${theme}`, ...(lang ? ['--lang', lang] : []), ...pass];
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  const line = (r.stdout || '').split('\n').find(l => l.startsWith(file)) || '';
  const m = /(\{.*\})\s*$/.exec(line);
  const info = m ? JSON.parse(m[1]) : null;
  const flags = [];
  if (r.status !== 0 || !info) flags.push('失败' + (r.stderr ? '：' + r.stderr.trim().split('\n').pop() : ''));
  else {
    const w = +size.split('x')[0];
    if (info.scrollWidth > info.innerWidth) flags.push(`溢出 ${info.scrollWidth}>${info.innerWidth}`);
    if (info.innerWidth !== w) flags.push(`视口不对 ${info.innerWidth}`);
    if (info.dark !== (theme === 'dark')) flags.push('配色不对');
    if (lang && info.lang !== lang) flags.push(`语言不对 ${info.lang}`);
  }
  rows.push({ file, size, theme, lang: lang || (info && info.lang) || '', info, flags });
  console.error(`${flags.length ? '!!' : 'ok'} ${file}`);
}

console.log('\n| 视口 | 配色 | 语言 | innerWidth | scrollWidth | 问题 | 文件 |\n|---|---|---|---|---|---|---|');
for (const r of rows)
  console.log(`| ${r.size} | ${r.theme} | ${r.lang} | ${r.info ? r.info.innerWidth : '—'} | ${r.info ? r.info.scrollWidth : '—'} | ${r.flags.join('；') || '—'} | ${r.file} |`);
process.exit(rows.some(r => r.flags.length) ? 1 : 0);
