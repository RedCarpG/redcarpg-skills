#!/usr/bin/env node
// lint_tianshu.mjs — 交付前清单（references/checklist.md）里能静态查的几条，一次查完。不用依赖，只读。
//
// 用法：
//   node lint_tianshu.mjs page.html [more.css more.js …] [--strict]
//   node lint_tianshu.mjs --help
//
// 给 HTML 时，自动带上它的 <style>、内联 <script>，以及 <link rel=stylesheet> / <script src> 指向的本地文件。
// React 项目把 .jsx/.tsx 组件一起传进来：className 写的装饰和竖排也查（{表达式} 里的数字不算）。
// 查这些（对应清单里标〔脚本〕的条目）：
//   deco-aria      装饰（.ts-note、.ts-ink、.ts-motif、.ts-deco）没有 aria-hidden="true"
//   vertical-digit 竖排（class 含 ts-vertical）里有阿拉伯数字
//   anim-props     @keyframes 动了 opacity / transform / translate / scale / rotate 以外的属性
//                  （stroke-dashoffset、fill-opacity、background-position 只报「例外」，不算失败）
//   reduced-motion 没有 @media (prefers-reduced-motion: reduce)
//   print          没有 @media print
//   scroll-snap    用了 CSS scroll-snap（这种风格用自写的吸附）
//   zcool-bold     同一条规则里用了站酷小薇（或 var(--font-scene)）又设了 bold / 600 以上
//   lining-nums    用了 Cormorant 却没有 font-variant-numeric: lining-nums
//   script-close   .js 文件里出现结束 script 标签的原文（内联后脚本会在那里被截断，不报错）；
//                  HTML 内联脚本里有没闭合的 /* 注释（多半是被截断了）
//   hard-light     页面样式里把骨白写死（#ebe3cf、rgb(235 227 207 …)）而不是用 var(--text)、var(--muted)：打印时不会变深
// 输出每条 PASS / FAIL / NOTE，附文件和行号。有 FAIL 退出码 1；--strict 时 NOTE 也算。
// 查不了的（对比度、装饰压字、竖排重叠、引文出处、看起来暗不暗）还要截图看，见 checklist.md。

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
if (!argv.length || argv.includes('-h') || argv.includes('--help')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 26).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(argv.length ? 0 : 2);
}
const strict = argv.includes('--strict');
const inputs = argv.filter(a => a !== '--strict');

// 收集要查的东西：{ kind: 'html'|'css'|'js'|'inline-js', file, text, offsetLine }
const units = [];
const seen = new Set();
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
// "/src/main.tsx" 这种按站点根写的，当作相对 HTML 所在目录（Vite 项目的 index.html 就在根上）
const local = (html, href) => resolve(dirname(html), '.' + (href.startsWith('/') ? '' : '/') + href.replace(/[?#].*$/, ''));
function add(file) {
  const abs = resolve(file);
  if (seen.has(abs)) return;
  seen.add(abs);
  if (!existsSync(abs)) { console.log(`NOTE 找不到 ${file}，跳过`); return; }
  const text = readFileSync(abs, 'utf8');
  const name = basename(abs);
  if (/\.html?$/i.test(abs)) {
    units.push({ kind: 'html', file: name, text, line: 1 });
    for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi))
      units.push({ kind: 'css', file: name, text: m[1], line: lineOf(text, m.index + m[0].indexOf(m[1])), inline: true });
    for (const m of text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi))
      units.push({ kind: 'inline-js', file: name, text: m[1], line: lineOf(text, m.index + m[0].indexOf(m[1])) });
    for (const m of text.matchAll(/<link[^>]+rel=["']?stylesheet[^>]*>/gi)) {
      const href = /href=["']([^"']+)["']/.exec(m[0])?.[1];
      if (href && !/^(https?:)?\/\//.test(href)) add(local(abs, href));
    }
    for (const m of text.matchAll(/<script[^>]+src=["']([^"']+)["']/gi))
      if (!/^(https?:)?\/\//.test(m[1])) add(local(abs, m[1]));
  } else if (/\.css$/i.test(abs)) units.push({ kind: 'css', file: name, text, line: 1 });
  else if (/\.[mc]?[jt]sx?$/i.test(abs)) {
    units.push({ kind: 'js', file: name, text, line: 1 });
    if (/x$/i.test(abs)) units.push({ kind: 'jsx', file: name, text, line: 1 }); // JSX 里 className 写的装饰和竖排也查
  }
  else console.log(`NOTE 不认识的文件类型 ${file}，跳过`);
}
inputs.forEach(add);

const results = {};
const report = (id, level, msg) => (results[id] ??= []).push({ level, msg });
const at = (u, idx) => `${u.file}:${u.line + lineOf(u.text, idx) - 1}`;
const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));

const css = units.filter(u => u.kind === 'css').map(u => ({ ...u, clean: stripComments(u.text) }));

// deco-aria, vertical-digit
for (const u of units.filter(u => u.kind === 'html' || u.kind === 'jsx')) {
  for (const m of u.text.matchAll(/<([a-z][\w-]*)\b[^>]*\bclass(?:Name)?=["']([^"']*)["'][^>]*>/gi)) {
    const cls = m[2].split(/\s+/);
    if (cls.some(c => ['ts-note', 'ts-ink', 'ts-motif', 'ts-deco'].includes(c)) && !/aria-hidden=["']?true/i.test(m[0]))
      report('deco-aria', 'FAIL', `${at(u, m.index)} <${m[1]} class="${m[2]}"> 没有 aria-hidden="true"`);
    if (cls.some(c => c.startsWith('ts-vertical'))) {
      // 找到配对的结束标签（同名标签计数）
      const tag = m[1].toLowerCase();
      const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
      re.lastIndex = m.index + m[0].length;
      let depth = 1, end = u.text.length, t;
      while ((t = re.exec(u.text))) { depth += t[1] ? -1 : 1; if (!depth) { end = t.index; break; } }
      let inner = u.text.slice(m.index + m[0].length, end).replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
      if (u.kind === 'jsx') for (let prev = ''; prev !== inner;) { prev = inner; inner = inner.replace(/\{[^{}]*\}/g, ' '); } // {表达式} 里的数字不是显示出来的字
      const d = /[0-9]+/.exec(inner);
      if (d) report('vertical-digit', 'FAIL', `${at(u, m.index)} 竖排里有阿拉伯数字「${d[0]}」：写成汉字（hanNumber / hanDigits / hanTime）`);
    }
  }
}

// anim-props
const OK_PROPS = new Set(['opacity', 'transform', 'translate', 'scale', 'rotate', 'offset-distance']);
const EXCEPT = new Set(['stroke-dashoffset', 'fill-opacity', 'background-position']);
let keyframes = 0;
for (const u of css) {
  for (const m of u.clean.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    keyframes++;
    let depth = 1, i = m.index + m[0].length;
    for (; i < u.clean.length && depth; i++) depth += u.clean[i] === '{' ? 1 : u.clean[i] === '}' ? -1 : 0;
    const body = u.clean.slice(m.index + m[0].length, i);
    const props = new Set([...body.matchAll(/([a-z-]+)\s*:/g)].map(p => p[1]));
    for (const p of props) {
      if (OK_PROPS.has(p) || p === 'animation-timing-function') continue;
      report('anim-props', EXCEPT.has(p) ? 'NOTE' : 'FAIL', `${at(u, m.index)} @keyframes ${m[1]} 动了 ${p}${EXCEPT.has(p) ? '（小面积、一次性的例外，心里有数）' : '：会重绘，换成 transform / opacity'}`);
    }
  }
}

const allCss = css.map(u => u.clean).join('\n');
if (css.length) {
  if (!/@media[^{]*prefers-reduced-motion\s*:\s*reduce/.test(allCss)) report('reduced-motion', 'FAIL', '没有 @media (prefers-reduced-motion: reduce)');
  if (!/@media[^{]*\bprint\b/.test(allCss)) report('print', 'FAIL', '没有 @media print（打印时藏起氛围层和装饰）');
  if (/\bfont-family[^;{}]*Cormorant|--font-[\w-]+\s*:[^;]*Cormorant/.test(allCss) && !/lining-nums/.test(allCss))
    report('lining-nums', 'FAIL', '用了 Cormorant Garamond，没有 font-variant-numeric: lining-nums（旧式「1」像「I」）');
}
for (const u of css) {
  for (const m of u.clean.matchAll(/scroll-snap-type\s*:\s*(?!none)[^;}]+/g))
    report('scroll-snap', 'FAIL', `${at(u, m.index)} ${m[0].trim()}：分段吸附用自写的（motion.md「分段吸附」）`);
  for (const m of u.clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = m[2];
    if (/ZCOOL|var\(--font-scene\)/.test(body) && /font-weight\s*:\s*(bold|bolder|[6-9]00)/.test(body))
      report('zcool-bold', 'FAIL', `${at(u, m.index + m[0].indexOf('{'))} ${m[1].trim()}：站酷小薇只有一个字重，不要加粗`);
  }
  if (u.file !== 'tianshu.css')
    for (const m of u.clean.matchAll(/#ebe3cf\b|rgba?\(\s*235[\s,]+227[\s,]+207[^)]*\)/gi)) {
      const decl = u.clean.slice(0, m.index).split(/[;{}]/).pop();
      if (/^\s*--[\w-]+\s*:/.test(decl)) continue; // 定义变量本身可以
      report('hard-light', 'FAIL', `${at(u, m.index)} 写死了骨白：${(decl.trim() + ' ' + m[0]).slice(0, 80)}；改用 var(--text) / var(--muted)`);
    }
}

// script-close
for (const u of units.filter(u => u.kind === 'js')) {
  const m = /<\/script/i.exec(u.text);
  if (m) report('script-close', 'FAIL', `${at(u, m.index)} 出现结束 script 标签的原文：内联进 HTML 后脚本会在这里被截断`);
}
for (const u of units.filter(u => u.kind === 'inline-js')) {
  const open = u.text.lastIndexOf('/*');
  if (open >= 0 && u.text.indexOf('*/', open) < 0)
    report('script-close', 'FAIL', `${at(u, open)} 内联脚本里有没闭合的 /* 注释：多半是注释里的结束 script 标签把脚本截断了`);
}

const ids = ['deco-aria', 'vertical-digit', 'anim-props', 'reduced-motion', 'print', 'scroll-snap', 'zcool-bold', 'lining-nums', 'script-close', 'hard-light'];
console.log(`查了 ${units.length} 段（${[...new Set(units.map(u => u.file))].join('、')}），${keyframes} 个 @keyframes`);
let fail = 0;
for (const id of ids) {
  const r = results[id];
  if (!r) { console.log(`PASS ${id}`); continue; }
  for (const x of r) {
    console.log(`${x.level} ${id}  ${x.msg}`);
    if (x.level === 'FAIL' || (strict && x.level === 'NOTE')) fail++;
  }
}
process.exit(fail ? 1 : 0);
