#!/usr/bin/env node
// layout-check.mjs — 界面排版自动检查：几个页面（或场景）× 几个视口 × 深浅色，每一格在页面里量一遍，列出问题、把地方框红截图。
//
// 用法：
//   node layout-check.mjs URL [URL…] [选项]
//   node layout-check.mjs --config <场景表.mjs> [选项]
//   node layout-check.mjs --help
//
// 查这些（kind）：
//   empty    内容没到：没有看得见的字也没有大图（白屏）、还显示「正在读…」「加载中」「Loading」、[aria-busy=true]、waitFor 等不到
//   text     两段字压在一起（上面没有不透明的东西有意盖着）；canvas 上画的字也查；斜着的 SVG 字按真正的四边形比
//   spill    子元素掉出带框（边框或底色）的父元素 > 2px
//   cut      字被不能滚的祖先（overflow 不是 visible）裁掉一截；ellipsis、line-clamp 的不算
//   squeezed 带省略号的格子被挤得只露出 0–2 个字（全文至少 3 个字）
//   off      字有一截在窗口外（在能滚的那一层里、滚过去看得见的不算）
//   under    字被一小块不透明的东西盖住（整张纸、整页盖着的浮层不算）
//   small    字号 < --min-font（默认 12px，算上 CSS zoom），canvas 上 fillText 的字也算
//   low      字和背后的对比度 < --min-contrast（默认正文 4.5:1、24px 以上 3:1，按截图取背景）；禁用的控件、整块调淡又标着
//            .off / .disabled / .is-disabled / .inactive / [data-disabled] / [aria-disabled=true] 的不算
//   target   可点的东西（按钮、链接、输入框、role=button…）宽或高 < --min-target（默认 32px）；句子里的行内链接和行内按钮不算；尺寸显示一位小数
//   error    页面报错（未捕获异常、未处理的 Promise 拒绝、console.error）、场景步骤出错
//   nonfinite --state 给的状态对象里有 NaN / Infinity
// 看不见的都不查：display none、visibility hidden、透明度 < 0.05、收起的 <details>，读屏用的视觉隐藏
// （clip-path: inset(50%)、clip: rect(0 0 0 0)、裁切的 ≤1px 盒子、高度收成 0 的折叠区）。
// 坐标都按屏幕上的算：CSS zoom、transform 缩放过的裁切框会换算。
// 量之前：模拟「减少动态效果」（prefers-reduced-motion: reduce），所有 CSS/WAAPI 动画 finish()，指针移出窗口（不留悬停）。
// 默认只量第一屏（视口那么高）；折线下面的要 --full（把视口拉到整页高再量，100vh 的布局会跟着变高）。
//
// 选项：
//   --sizes 1440x900,375x812           视口（默认桌面、手机两档，和 matrix.mjs 一样；2026-12-19 用户定，以前是棋枰窗口的
//                                      1200x780,900x640,380x620。项目有自己的档位就照项目 DESIGN.md 传）
//   --themes light,dark                配色：设 prefers-color-scheme；URL 里的 {theme} 换成它；页面脚本前 window.__layoutTheme 是它
//   --ignore "#fx,.sr-only,target:#close"  不查的选择器（逗号分隔）；写成 kind:选择器 只对那一类不查
//   --skip low,target                  整类不查
//   --min-font 12  --min-contrast 4.5  --min-contrast-large 3  --min-target 32   阈值（给 0 关掉那一项）
//                       对比度：正文 4.5:1，24px 以上的大字 3:1（2026-12-19 用户定，以前不分字号一律 3）；
//                       字号 12 保留（同日用户定）；可点下限 32、工具类页面用 28（用户 2026-12-06 定）
//   --scope SEL         只查这个选择器里面的（跳过全站共用的顶栏、侧栏）；页面上找不到它报 empty
//   --full              量整页，不只第一屏
//   --reduced-motion on|off   默认 on；要量动效本身的中间状态才关
//   --state <页面里的表达式>            比如 window.__S，查里面的 NaN / Infinity
//   --wait 600          打开（和场景步骤）之后等多久再量，毫秒
//   --wait-for SEL      量之前等这个选择器（或表达式）成立，最多 15 秒；等不到报 error，照量（量出来的多半是加载画面）
//   --only a,b          只跑这几个场景：和场景名一样的只要那个，没有一样的才按「名字里有」
//   --out DIR           截图和报告放哪（默认系统临时目录 layout-check/）；不要放进项目仓库。截图名里的 : \ / * ? 等换成 -
//   --all               没问题的格也截图        --json   另写 report.json
//   --chrome PATH       Chrome / Edge（或环境变量 CHROME）
//
// 场景表（--config，一个 .mjs，export default 一个对象）。选项的优先级：命令行 > 场景自己的 > 顶层的 > 默认；ignore 三处合起来。
//   export default {
//     setup: async () => ({ base: "http://127.0.0.1:1234/", close: async () => {} }), // 起项目自己的服务（可选；或直接写 base）
//     init: ({ theme, size, scene }) => `window.fakeHost = {}`,  // 每页在页面脚本之前跑的 JS（字符串或返回字符串的函数）
//     waitFor: "#app .ready",   // 每个场景量之前都要成立的「内容到了」（选择器、表达式、或在页面里跑的函数）
//     waitMs: 15000,            // waitFor 最多等多久
//     scenes: {                 // 场景名 → URL 字符串，或 { url（相对 base）, steps, 以及下面这些可以按场景改的 }
//       settings: {
//         url: "?theme={theme}",
//         steps: async (p) => { await p.click("#menubtn"); await p.click('[data-go="settings"]'); },
//         waitFor: () => document.querySelector("#settings .loaded"),  // 这个场景自己的「内容到了」，和顶层的都要成立
//         sizes: ["760x552"], themes: ["light"], minTarget: 28, ignore: ["#tip"], scope: "main", full: true, wait: 1000,
//       },
//     },
//     // 顶层也能写：sizes themes ignore skip minFont minContrast minContrastLarge minTarget state wait scope full reducedMotion out
//   };
//   steps 拿到的 p：p.eval(函数或表达式, 参数)、p.click(选择器)、p.key("Escape")、p.mouse(x, y)、p.sleep(毫秒)、p.goto(url)、
//   p.waitFor(选择器 / 表达式 / 页面里跑的函数, 毫秒)：按真假算，返回 DOM 节点、Promise 都行；p.theme、p.size、p.base、p.scene。
//   场景名别用 : 这类文件名里不合法的字（截图名会换掉，但几个场景可能撞名）。
//
// report.json（--json）：
//   { options: {…合并后的顶层选项},
//     summary: [{ kind, a: 元素, b: 另一个元素（text、under、spill 才有）, count: 几格里报了, sizes: [报的尺寸、对比度…], cells: ["场景-视口-配色", …] }],
//     report:  [{ scene, size, theme, shot: 截图文件名 | null, found: [{ kind, a, b?, size?, over?, box: [x, y, w, h] }], errors: [字符串], contrastNotAssessed: 量不了对比度的段数 }] }
//   终端最后也按 类 × 元素 汇总（每类列前 8 个）。
//
// 要跑多久：每格约 1–2 秒（静态页）到 5–8 秒（要起服务、走场景步骤、--wait 长的）；结束时打印总秒数。
//   10 个场景 × 3 视口 × 2 配色 = 60 格，大约 5–8 分钟。先用 --only、--sizes 一格跑通再全跑。
// 退出码：有问题 1，没有 0；用法或环境错 2。要 Node 22+（自带 WebSocket）和 Chrome / Edge，不用 Playwright。
// 有意的（装饰层、读屏用的字、浮层）写进 ignore，不要靠调高阈值。报出来的先看截图再判断，别照单全改。

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const KINDS = ['empty', 'text', 'spill', 'cut', 'squeezed', 'off', 'under', 'small', 'low', 'target', 'error', 'nonfinite'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg, code = 2) => { console.error(`layout-check: ${msg}`); process.exit(code); };

// ── 参数
const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help') || !argv.length) {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  const end = lines.findIndex((l, i) => i > 0 && !l.startsWith('//'));
  console.log(lines.slice(1, end).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(argv.length ? 0 : 2);
}
const FLAGS = new Set(['all', 'json', 'full']);
const cli = {};
const urls = [];
for (let i = 0; i < argv.length; i++) {
  const k = argv[i];
  if (!k.startsWith('--')) { urls.push(k); continue; }
  const name = k.slice(2);
  if (FLAGS.has(name)) { cli[name] = true; continue; }
  if (i + 1 >= argv.length) die(`${k} 后面要给值（--help 看用法）`);
  cli[name] = argv[++i];
}
const known = new Set(['sizes', 'themes', 'ignore', 'skip', 'min-font', 'min-contrast', 'min-contrast-large', 'min-target', 'state', 'wait', 'wait-for', 'only', 'out', 'all', 'json', 'full', 'scope', 'reduced-motion', 'chrome', 'config']);
for (const k of Object.keys(cli)) if (!known.has(k)) die(`不认识的选项 --${k}（--help 看用法）`);
if (typeof WebSocket !== 'function') die(`要 Node 22 以上（自带 WebSocket），现在是 ${process.version}`);

let config = {};
if (cli.config) {
  const file = resolve(cli.config);
  if (!existsSync(file)) die(`找不到场景表 ${file}`);
  try { config = (await import(pathToFileURL(file).href)).default ?? {}; }
  catch (e) { die(`场景表加载失败：${e.message}\n  先单独 node --check ${cli.config}，确认它 export default 一个对象`); }
}
const list = (v, d) => (v == null ? d : Array.isArray(v) ? v : String(v).split(',').map((s) => s.trim()).filter(Boolean));
const num = (v, d) => (v == null ? d : Number.isFinite(+v) ? +v : die(`阈值要是数字：${v}`));
const onOff = (v, d) => (v == null ? d : typeof v === 'boolean' ? v : /^(1|on|true|yes)$/i.test(String(v)) ? true : /^(0|off|false|no)$/i.test(String(v)) ? false : die(`开关要写 on 或 off，收到 ${v}`));
/** 选项：命令行 > 场景自己的 > 场景表顶层的 > 默认。ignore 是三处合起来。 */
function resolveOpt(s = {}, where = '') {
  const pick = (cliKey, key) => cli[cliKey] ?? s[key] ?? config[key];
  const o = {
    sizes: list(pick('sizes', 'sizes'), ['1440x900', '375x812']),
    themes: list(pick('themes', 'themes'), ['light', 'dark']),
    ignore: [...list(config.ignore, []), ...list(s.ignore, []), ...list(cli.ignore, [])],
    skip: new Set(list(pick('skip', 'skip'), [])),
    minFont: num(pick('min-font', 'minFont'), 12),
    minContrast: num(pick('min-contrast', 'minContrast'), 4.5),
    minContrastLarge: num(pick('min-contrast-large', 'minContrastLarge'), 3),
    minTarget: num(pick('min-target', 'minTarget'), 32),
    state: pick('state', 'state') ?? '',
    wait: num(pick('wait', 'wait'), 600),
    // 「内容到了」的条件：场景表顶层的和场景自己的都要成立；命令行的 --wait-for 也加上
    waitFor: [config.waitFor, s.waitFor, cli['wait-for']].filter((w) => w != null && w !== ''),
    scope: pick('scope', 'scope') ?? '',
    full: cli.full ? true : onOff(s.full ?? config.full, false),
    reducedMotion: onOff(pick('reduced-motion', 'reducedMotion'), true),
  };
  for (const k of o.skip) if (!KINDS.includes(k)) die(`${where}skip 里的 ${k} 不是检查项（有：${KINDS.join(' ')}）`);
  for (const t of o.themes) if (!['light', 'dark'].includes(t)) die(`${where}themes 只认 light、dark，收到 ${t}`);
  o.SIZES = o.sizes.map((z) => { const m = /^(\d+)x(\d+)$/.exec(z); if (!m) die(`${where}视口要写成 1200x780 这样，收到 ${z}`); return [z, +m[1], +m[2]]; });
  if (o.minFont <= 0) o.skip.add('small');
  if (o.minContrast <= 0) o.skip.add('low');
  if (o.minTarget <= 0) o.skip.add('target');
  return o;
}
const opt = { ...resolveOpt(), out: resolve(cli.out ?? config.out ?? join(tmpdir(), 'layout-check')) };

// 场景：命令行的 URL 各算一个；场景表的 scenes
const toUrl = (u) => (/^[a-z][a-z0-9+.-]+:/i.test(u) ? u : existsSync(u) ? pathToFileURL(resolve(u)).href : u);
let scenes = urls.map((u) => ({ name: (/^[a-z][a-z0-9+.-]+:/i.test(u) ? u.replace(/^[a-z]+:\/\//i, '') : u.split(/[\/]/).pop()).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || 'page', url: toUrl(u), steps: null, def: {} }));
if (config.scenes) {
  const ent = Array.isArray(config.scenes) ? config.scenes.map((s, i) => [s.name ?? `scene${i + 1}`, s]) : Object.entries(config.scenes);
  scenes.push(...ent.map(([name, s]) => ({ name, url: typeof s === 'string' ? s : s.url ?? config.url ?? '', steps: typeof s === 'function' ? s : s.steps ?? null, def: s && typeof s === 'object' ? s : {} })));
}
for (const sc of scenes) sc.opt = resolveOpt(sc.def, `场景 ${sc.name} 的 `);
// --only a,b：和场景名一样的就只要那个；没有一样的才按「名字里有」
if (cli.only) {
  const want = list(cli.only, []);
  const missing = want.filter((w) => !scenes.some((s) => s.name === w || s.name.includes(w)));
  if (missing.length) die(`没有名字里带「${missing.join('」「')}」的场景（有：${scenes.map((s) => s.name).join(' ')}）`);
  scenes = scenes.filter((s) => want.some((w) => (scenes.some((x) => x.name === w) ? s.name === w : s.name.includes(w))));
}
if (!scenes.length) die('没给页面：给一个 URL，或者 --config 场景表（--help 看用法）');
// 截图文件名：Windows 上 : 会变成备用数据流（图悄悄丢了），\ / * ? " < > | 不合法
const fileSafe = (s) => s.replace(/[\x00-\x1f:\\/*?"<>|]+/g, '-').replace(/[. ]+$/, '') || 'scene';

// ── Chrome
function findChrome() {
  const given = cli.chrome || process.env.CHROME || process.env.CHROME_PATH;
  if (given) return existsSync(given) ? given : die(`--chrome / CHROME 给的 ${given} 不存在`);
  const env = process.env, c = [];
  if (process.platform === 'win32') {
    for (const b of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)) c.push(join(b, 'Google/Chrome/Application/chrome.exe'));
    for (const b of [env['PROGRAMFILES(X86)'], env.PROGRAMFILES].filter(Boolean)) c.push(join(b, 'Microsoft/Edge/Application/msedge.exe'));
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    for (const d of (env.PATH || '').split(':')) for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge']) c.push(join(d, n));
  }
  return c.find((p) => existsSync(p)) || die('找不到 Chrome 或 Edge：装一个，或者用 --chrome <路径> / 环境变量 CHROME 指给它');
}

// ── 装进页面的：记 canvas 上画的字（照 cirra-plugins-kit 的 playcheck）、页面报错
function instrument() {
  if (window.__lc) return;
  const pc = (window.__lc = { errors: [], texts: new WeakMap(), canvases: new Set() });
  addEventListener('error', (e) => pc.errors.push(`error: ${e.message || e.type}${e.filename ? ` @ ${e.filename}:${e.lineno}` : ''}`));
  addEventListener('unhandledrejection', (e) => pc.errors.push(`unhandledrejection: ${(e.reason && (e.reason.message || e.reason)) || ''}`));
  const listOf = (c) => {
    let l = pc.texts.get(c);
    if (!l) { pc.texts.set(c, (l = new Map())); if (c instanceof HTMLCanvasElement) pc.canvases.add(new WeakRef(c)); }
    return l;
  };
  const put = (l, t) => {
    const k = `${t.text}|${t.box.map(Math.round).join(',')}`;
    l.delete(k); l.set(k, t);
    if (l.size > 2000) l.delete(l.keys().next().value);
  };
  const tf = (m, x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  const boxOf = (m, x0, y0, x1, y1) => {
    const p = [tf(m, x0, y0), tf(m, x1, y0), tf(m, x0, y1), tf(m, x1, y1)];
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const P = CanvasRenderingContext2D.prototype;
  for (const kind of ['fillText', 'strokeText']) {
    const orig = P[kind];
    P[kind] = function (text, x, y, ...rest) {
      try {
        const s = String(text);
        if (s.trim()) {
          const mt = this.measureText(s), m = this.getTransform();
          const box = boxOf(m, x - mt.actualBoundingBoxLeft, y - mt.actualBoundingBoxAscent, x + mt.actualBoundingBoxRight, y + mt.actualBoundingBoxDescent);
          const em = Number((/(\d+(?:\.\d+)?)px/.exec(this.font) || [])[1]) || mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent;
          const style = kind === 'fillText' ? this.fillStyle : this.strokeStyle;
          put(listOf(this.canvas), { text: s, box, px: em * Math.hypot(m.c, m.d), color: typeof style === 'string' ? style : null, alpha: this.globalAlpha, hops: 0 });
        }
      } catch {}
      return orig.call(this, text, x, y, ...rest);
    };
  }
  // clearRect / 不透明 fillRect 把盖住的字抹掉（只认没有裁剪或矩形裁剪的；别的形状裁剪时不删）
  const clipState = new WeakMap();
  const st = (g) => { let s = clipState.get(g); if (!s) clipState.set(g, (s = { clip: null, stack: [], path: null, odd: false })); return s; };
  const meet = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  const hook = (name, fn) => {
    const orig = P[name];
    if (typeof orig !== 'function') return;
    P[name] = function (...a) { try { fn.call(this, st(this), a); } catch {} return orig.apply(this, a); };
  };
  hook('save', (s) => s.stack.push(s.clip));
  hook('restore', (s) => { if (s.stack.length) s.clip = s.stack.pop(); });
  hook('reset', (s) => { s.clip = null; s.stack = []; s.path = null; s.odd = false; });
  hook('beginPath', (s) => { s.path = null; s.odd = false; });
  hook('rect', function (s, [x, y, w, h]) {
    const b = boxOf(this.getTransform(), x, y, x + w, y + h);
    s.path = s.path ? [Math.min(s.path[0], b[0]), Math.min(s.path[1], b[1]), Math.max(s.path[2], b[2]), Math.max(s.path[3], b[3])] : b;
  });
  for (const name of ['moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'roundRect', 'bezierCurveTo', 'quadraticCurveTo']) hook(name, (s) => { s.odd = true; });
  hook('clip', (s, a) => {
    const ok = !a.some((v) => typeof Path2D === 'function' && v instanceof Path2D) && !s.odd && s.path;
    s.clip = s.clip === 'unknown' || !ok ? 'unknown' : s.clip ? meet(s.clip, s.path) : s.path;
  });
  for (const kind of ['clearRect', 'fillRect']) {
    const orig = P[kind];
    P[kind] = function (x, y, w, h) {
      try {
        const l = pc.texts.get(this.canvas);
        if (l && l.size && (kind === 'clearRect' || (this.globalAlpha >= 1 && this.globalCompositeOperation === 'source-over' && typeof this.fillStyle === 'string'))) {
          let b = boxOf(this.getTransform(), x, y, x + w, y + h);
          const c = st(this).clip;
          if (c === 'unknown') b = null; else if (c) b = meet(b, c);
          if (b) for (const [k, t] of l) if (t.box[0] >= b[0] - 0.5 && t.box[1] >= b[1] - 0.5 && t.box[2] <= b[2] + 0.5 && t.box[3] <= b[3] + 0.5) l.delete(k);
        }
      } catch {}
      return orig.apply(this, arguments);
    };
  }
  // 离屏 canvas 上的字跟着 drawImage 搬到目标上（最多 8 手）
  const drawImage = P.drawImage;
  P.drawImage = function (src, ...a) {
    try {
      const l = src && pc.texts.get(src);
      if (l && l.size) {
        let sx = 0, sy = 0, sw = src.width, sh = src.height, dx, dy, dw, dh;
        if (a.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a;
        else if (a.length >= 4) [dx, dy, dw, dh] = a;
        else { [dx, dy] = a; dw = sw; dh = sh; }
        const kx = dw / sw, ky = dh / sh, m = this.getTransform(), to = listOf(this.canvas);
        for (const t of l.values()) {
          if (t.hops >= 8) continue;
          const [x0, y0, x1, y1] = t.box;
          if (x1 < sx || y1 < sy || x0 > sx + sw || y0 > sy + sh) continue;
          put(to, { ...t, box: boxOf(m, dx + (x0 - sx) * kx, dy + (y0 - sy) * ky, dx + (x1 - sx) * kx, dy + (y1 - sy) * ky), px: t.px * Math.abs(ky) * Math.hypot(m.c, m.d), alpha: t.alpha * this.globalAlpha, hops: t.hops + 1 });
        }
      }
    } catch {}
    return drawImage.call(this, src, ...a);
  };
  for (const prop of ['width', 'height'])
    for (const C of [HTMLCanvasElement, typeof OffscreenCanvas === 'function' ? OffscreenCanvas : null].filter(Boolean)) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, prop);
      if (!d || !d.set) continue;
      Object.defineProperty(C.prototype, prop, { ...d, set(v) { pc.texts.delete(this); return d.set.call(this, v); } });
    }
}

// ── 在页面里量（整个函数原样送进页面：不引外面的东西）
//   排版五类照棋枰 test/screens/overlap.mjs 的 scanLayout；字号、canvas 字、对比度要的字表照 playcheck；可点区域是新加的。
function scan(o) {
  const KINDS = ['empty', 'text', 'spill', 'cut', 'squeezed', 'off', 'under', 'small', 'low', 'target', 'error', 'nonfinite'];
  const allIgnore = [], kindIgnore = {};
  for (const sel of o.ignore) {
    const m = /^([a-z]+):(.+)$/.exec(sel);
    if (m && KINDS.includes(m[1])) (kindIgnore[m[1]] ||= []).push(m[2]);
    else allIgnore.push(sel);
  }
  const match = (e, sels) => sels.some((s) => { try { return !!e.closest(s); } catch { return false; } });
  const ignored = (e) => match(e, allIgnore);
  const ignoredFor = (kind, ...els) => els.some((e) => e && kindIgnore[kind] && match(e, kindIgnore[kind]));
  const vw = innerWidth, vh = innerHeight;
  const out = [];
  const csCache = new Map();
  const cs = (e) => { let s = csCache.get(e); if (!s) csCache.set(e, (s = getComputedStyle(e))); return s; };
  const visCache = new Map();
  const shown = (e) => {
    if (visCache.has(e)) return visCache.get(e);
    let ok = true;
    const s = cs(e);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') ok = false;
    else if (+s.opacity < 0.05) ok = false;
    // 收起的 <details> 里的内容、content-visibility: hidden 的：Chrome 还给它们排版框，但看不见
    else if (e.checkVisibility && !e.checkVisibility({ contentVisibilityAuto: true })) ok = false;
    else if (e.parentElement) ok = shown(e.parentElement);
    visCache.set(e, ok);
    return ok;
  };
  // 被裁没了：自己或祖先是视觉隐藏的盒子（position: fixed 的跳出祖先的裁切，到它为止）
  const awayCache = new Map();
  const away = (e) => {
    if (awayCache.has(e)) return awayCache.get(e);
    const s = cs(e);
    const r = clippedAway(e, s) || (s.position !== 'fixed' && !!e.parentElement && away(e.parentElement));
    awayCache.set(e, r);
    return r;
  };
  const visible = (e) => shown(e) && !away(e);
  const scrolls = (s) => /auto|scroll/.test(s.overflowX) || /auto|scroll/.test(s.overflowY);
  const clips = (s) => s.overflowX !== 'visible' || s.overflowY !== 'visible';
  /** 读屏用的「视觉隐藏」：clip-path: inset(50%)、clip: rect(0 0 0 0)、裁切的 ≤1px 盒子（含高度收成 0 的折叠区）。 */
  function clippedAway(e, s) {
    if (s.display === 'contents' || e === document.body || e === document.documentElement) return false;
    let b = null;
    const box = () => (b ||= e.getBoundingClientRect());
    if (clips(s) && s.display !== 'inline' && (box().width <= 1 || box().height <= 1)) return true;
    const cp = s.clipPath || '';
    if (cp.startsWith('inset(')) {
      const v = cp.slice(6).split(/\)|\sround\s/)[0].trim().split(/\s+/);
      const [t, r = t, bt = t, l = r] = v;
      const len = (x, full) => (x.endsWith('%') ? (parseFloat(x) / 100) * full : parseFloat(x) || 0);
      // inset 的百分比按元素自己的（没缩放的）尺寸
      const W = e.offsetWidth ?? box().width, H = e.offsetHeight ?? box().height;
      if (len(t, H) + len(bt, H) >= H - 0.5 || len(l, W) + len(r, W) >= W - 0.5) return true;
    }
    if (/^rect\(/.test(s.clip || '') && /absolute|fixed/.test(s.position)) {
      const n = (s.clip.match(/-?[\d.]+(?=px)|auto/g) || []);
      if (n.length === 4 && !n.includes('auto') && (+n[2] - +n[0] <= 1 || +n[1] - +n[3] <= 1)) return true;
    }
    return false;
  }
  /** 裁切框（padding 盒，不含滚动条）用屏幕坐标：client* 不算 CSS zoom 和 transform 的缩放，rect 算，按比例换过来。 */
  const innerBox = (p) => {
    const b = p.getBoundingClientRect();
    const kx = p.offsetWidth ? b.width / p.offsetWidth : 1, ky = p.offsetHeight ? b.height / p.offsetHeight : 1;
    return { x: b.left + p.clientLeft * kx, y: b.top + p.clientTop * ky, w: p.clientWidth * kx || b.width, h: p.clientHeight * ky || b.height };
  };
  const inScope = (e) => { if (!o.scope) return true; try { return !!e.closest(o.scope); } catch { return true; } };
  const inter = (a, b) => {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const r = Math.min(a.x + a.w, b.x + b.w), btm = Math.min(a.y + a.h, b.y + b.h);
    return r > x && btm > y ? { x, y, w: r - x, h: btm - y } : null;
  };
  const R = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  const BIG = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
  // 整页上下能滚（文档比窗口高、根上没有 overflow: hidden）：在窗口下沿被截的字滚下去看得见，不算 off。
  // 左右不放过：整页横向能滚本身就是溢出
  const se = document.scrollingElement || document.documentElement;
  const sy = se.scrollHeight > vh + 1 && ![document.documentElement, document.body].some((e) => e && /hidden|clip/.test(getComputedStyle(e).overflowY));
  const ROOT = sy ? { x: -1e6, y: 0, w: 2e6, h: vh } : BIG;
  const clipCache = new Map();
  const clipOf = (e) => {
    if (clipCache.has(e)) return clipCache.get(e);
    let c = { x: 0, y: 0, w: vw, h: vh }, hard = BIG, soft = ROOT;
    const p = e.parentElement;
    if (p) {
      ({ c, hard, soft } = clipOf(p));
      const s = cs(p);
      if (clips(s) && s.display !== 'contents') {
        const box = innerBox(p);
        c = c && inter(c, box);
        if (scrolls(s)) soft = soft && inter(soft, box); else hard = hard && inter(hard, box);
      }
      if (cs(e).position === 'fixed') { c = { x: 0, y: 0, w: vw, h: vh }; hard = BIG; soft = BIG; }
    }
    const r = { c, hard, soft };
    clipCache.set(e, r);
    return r;
  };
  const name = (e) => {
    let s = e.tagName.toLowerCase();
    if (e.id) s += `#${e.id}`;
    else if (typeof e.className === 'string' && e.className.trim()) s += '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.');
    const host = e.id ? null : e.closest('[id]');
    if (host && host !== e) s = `${host.tagName.toLowerCase()}#${host.id} ${s}`;
    const t = (e.textContent || e.getAttribute('aria-label') || e.getAttribute('title') || e.value || '').toString().replace(/\s+/g, ' ').trim().slice(0, 16);
    return t ? `${s}「${t}」` : s;
  };
  const parse = (c) => {
    if (!c) return null;
    const ctx = (scan.ctx ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const solid = (s) => {
    if (s.backgroundImage && s.backgroundImage !== 'none') return true;
    if (s.backdropFilter && s.backdropFilter !== 'none') return true;
    const m = s.backgroundColor.match(/[\d.]+/g);
    if (!m) return false;
    return (m.length > 3 ? +m[3] : 1) >= 0.6;
  };
  const opaque = (e) => {
    if (solid(cs(e))) return true;
    for (const pe of ['::before', '::after']) {
      const s = getComputedStyle(e, pe);
      if (s.content === 'none' || s.position !== 'absolute') continue;
      if (solid(s)) return true;
    }
    return false;
  };
  const framed = (e) => {
    const s = cs(e);
    const bw = ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none' && (parse(s[`border${k}Color`]) || [0, 0, 0, 1])[3] > 0);
    return bw || opaque(e);
  };
  const spills = (p, pb) => {
    const found = [];
    const walk = (e) => {
      for (const ch of e.children) {
        if (!visible(ch) || ignored(ch)) continue;
        const s = cs(ch);
        if (s.position === 'fixed') continue;
        const abs = s.position === 'absolute';
        const cb = R(ch.getBoundingClientRect());
        const over = Math.max(pb.x - cb.x, cb.x + cb.w - (pb.x + pb.w), pb.y - cb.y, cb.y + cb.h - (pb.y + pb.h));
        const op = abs ? ch.offsetParent : null;
        const ob = op ? R(op.getBoundingClientRect()) : null;
        const fills = !!ob && Math.abs(cb.w - ob.w) < ob.w * 0.15 && Math.abs(cb.h - ob.h) < ob.h * 0.15;
        if (abs && !fills) continue;
        if (!abs && cb.w >= 1 && cb.h >= 1 && over > 2) { found.push({ ch, over, cb }); continue; }
        if (clips(s)) continue;
        walk(ch);
      }
    };
    walk(p);
    return found;
  };
  /** (x, y) 上、在 target 前面、自己带不透明底色（或是图、画布、视频）的元素：有就是被盖住了。 */
  const covered = (target, x, y) => {
    if (x < 0 || y < 0 || x >= vw || y >= vh) return false;
    for (const e of document.elementsFromPoint(x, y)) {
      if (e === target || target.contains(e) || e.contains(target)) return false;
      if (/^(IMG|CANVAS|VIDEO|SVG)$/i.test(e.tagName)) return true;
      if (visible(e) && solid(cs(e))) return true;
    }
    return false;
  };
  const blurred = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (/blur\(/.test(cs(e).filter)) return true; return false; };
  const disabledOf = (el) => !!el.closest(':disabled,[aria-disabled="true"],[inert]');

  const DIM_SEL = '.off,.disabled,.is-disabled,.is-off,.inactive,[data-disabled],[data-off],[aria-disabled="true"]';
  const squeezedSeen = new Set();
  // 「还在加载」的字：短的、以这些开头或结尾的
  const LOADING = /^(正在(加载|加載|載入|载入|读|讀|获取|獲取|准备|準備|连接|連接|启动|啟動)|加载中|加載中|載入中|载入中|读取中|讀取中|loading\b|please wait)|(加载中|加載中|載入中|载入中|读取中|讀取中|loading)\s*(\.{2,}|…+|。)?$/i;
  let seenChars = 0;
  const loading = [];
  // 自己或祖先有带旋转的 transform（不算 180° 翻转）
  const rotated = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const t = cs(e).transform;
      if (!t || t === 'none') continue;
      const m = /matrix(3d)?\(([^)]+)\)/.exec(t);
      if (!m) continue;
      const v = m[2].split(',').map(Number);
      const [a, b] = m[1] ? [v[0], v[1]] : [v[0], v[1]];
      if (Math.abs(b) > 0.09 * Math.hypot(a, b)) return true;
    }
    return false;
  };

  // ── DOM 的字：每个文字节点的每一行
  const texts = [];
  const rows = []; // 给 node 那边量对比度、字号
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const area = (x) => (x ? x.w * x.h : 0);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.data.trim()) continue;
    const owner = n.parentElement;
    if (!owner || !visible(owner) || ignored(owner) || !inScope(owner)) continue;
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(owner.tagName)) continue;
    const col = parse(cs(owner).color);
    if (col && col[3] < 0.05) continue;
    range.selectNodeContents(n);
    // 字直接在裁切的元素里（overflow: hidden 的那个就是 owner）：它自己的框也算
    let { c, hard, soft } = clipOf(owner);
    { const so = cs(owner);
      if (clips(so) && so.display !== 'contents' && so.display !== 'inline') {
        const box = innerBox(owner);
        c = c && inter(c, box);
        if (scrolls(so)) soft = soft && inter(soft, box); else hard = hard && inter(hard, box);
      } }
    let ell = false, ellEl = null;
    for (let a = owner, k = 0; a && k < 3; a = a.parentElement, k++) {
      if (cs(a).textOverflow === 'ellipsis') { ell = true; ellEl ||= a; }
      if ((cs(a).webkitLineClamp ?? 'none') !== 'none') ell = true;
    }
    // 带省略号的格子被挤得只剩一两个字（squeezed）：一个字一个字量，数完全露出来的
    if (ellEl && clips(cs(ellEl)) && ellEl.scrollWidth > ellEl.clientWidth + 1 && !squeezedSeen.has(ellEl) && !ignoredFor('squeezed', owner)) {
      squeezedSeen.add(ellEl);
      const full = (ellEl.textContent || '').replace(/\s+/g, ' ').trim();
      const ib = innerBox(ellEl);
      // 省略号自己占的宽度：它前面放不下的字都被换掉了
      const mc = (scan.ctx ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
      mc.font = cs(ellEl).font;
      const edge = ib.x + ib.w - mc.measureText('…').width * (ib.w / (ellEl.clientWidth || ib.w));
      // 格子里所有文字节点（「✦」和后面的字可能分在几个 span 里），一个字一个字数
      let shown = 0, budget = 120;
      const tw = document.createTreeWalker(ellEl, NodeFilter.SHOW_TEXT);
      outer: for (let tn = tw.nextNode(); tn; tn = tw.nextNode()) {
        let off = 0;
        for (const ch of tn.data) {
          const len = ch.length;
          if (ch.trim()) {
            if (--budget < 0) break outer;
            const cr = document.createRange();
            cr.setStart(tn, off); cr.setEnd(tn, off + len);
            const q = cr.getBoundingClientRect();
            if (q.width && q.right <= edge + 0.5) shown++; else if (q.width) break outer;
          }
          off += len;
        }
      }
      const total = [...full.replace(/\s/g, '')].length;
      if (shown <= 2 && total >= 3) { const q = ellEl.getBoundingClientRect(); out.push({ kind: 'squeezed', a: name(ellEl), size: `只露出 ${shown} 个字（共 ${total}）`, box: [q.left, q.top, q.width, q.height] }); }
    }
    let alpha = 1;
    for (let e = owner; e && e.nodeType === 1; e = e.parentElement) alpha *= +cs(e).opacity;
    // 调淡了、又在标着「没打开 / 禁用」的块里（.off、.disabled、aria-disabled…；透明度可以设在它的子元素上）：当禁用的，不量对比度
    const dimmed = alpha < 0.95 && !!owner.closest(DIM_SEL);
    let within = null;
    for (let e = owner; e && e.nodeType === 1; e = e.parentElement) {
      const bg = parse(cs(e).backgroundColor);
      if (bg && bg[3] > 0.95) { const q = e.getBoundingClientRect(); within = [q.left, q.top, q.right, q.bottom]; break; }
    }
    const blur = blurred(owner), dis = disabledOf(owner) || dimmed, px = parseFloat(cs(owner).fontSize) * (owner.currentCSSZoom || 1);
    const label = name(owner);
    // 旋转的字：SVG 的按 getBBox 四个角过 getScreenCTM 得到斜的四边形；HTML 的旋转只记一下（字压字不比它）
    let quad = null, rot = false;
    if (typeof SVGGraphicsElement === 'function' && owner instanceof SVGGraphicsElement) {
      try {
        const m = owner.getScreenCTM();
        if (m && Math.abs(m.b) > 0.09 * Math.hypot(m.a, m.b)) {
          const bb = owner.getBBox();
          quad = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x + bb.width, bb.y + bb.height], [bb.x, bb.y + bb.height]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
        }
      } catch {}
    } else rot = rotated(owner);
    let counted = false;
    for (const rr of range.getClientRects()) {
      const r = R(rr);
      if (r.w < 2 || r.h < 2) continue;
      const seen = c && inter(r, c);
      if (!seen || seen.w < 2 || seen.h < 2) continue; // 读屏用的 1px 裁切（sr-only）也在这里跳过
      texts.push({ owner, r: seen, full: r, quad, rot });
      if (!counted) {
        counted = true;
        const t = n.data.trim();
        seenChars += t.length;
        if (t.length <= 24 && LOADING.test(t) && !ignoredFor('empty', owner)) loading.push({ el: owner, a: `${label.replace(/「.*$/, '')}「${t}」` });
      }
      if (!blur && !covered(owner, seen.x + seen.w / 2, seen.y + seen.h / 2))
        rows.push({ where: 'dom', a: label, text: n.data.trim().slice(0, 40), box: [seen.x, seen.y, seen.x + seen.w, seen.y + seen.h], px, fg: col && [col[0], col[1], col[2], col[3] * alpha], alpha: Math.round(alpha * 100) / 100, within, disabled: dis, ig: KINDS.filter((k) => ignoredFor(k, owner)) });
      if (ell || area(seen) >= area(r) * 0.9) continue;
      if (area(soft && inter(r, soft)) < area(r) * 0.9) continue;
      const byHard = area(hard && inter(r, hard)) < area(r) * 0.9;
      const kind = byHard ? 'cut' : 'off';
      if (!ignoredFor(kind, owner)) out.push({ kind, a: label, box: [r.x, r.y, r.w, r.h] });
    }
  }

  // ── 字压字
  const rectQuad = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const signed = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; s += x0 * y1 - x1 * y0; } return s / 2; };
  const polyArea = (p) => (p.length < 3 ? 0 : Math.abs(signed(p)));
  /** 凸多边形 subj 被凸多边形 clip 裁剪（Sutherland–Hodgman，方向不限）。 */
  const clipPoly = (subj, clip) => {
    const dir = Math.sign(signed(clip)) || 1;
    let outp = subj;
    for (let i = 0; i < clip.length && outp.length; i++) {
      const [ax, ay] = clip[i], [bx, by] = clip[(i + 1) % clip.length];
      const side = ([x, y]) => dir * ((bx - ax) * (y - ay) - (by - ay) * (x - ax));
      const inp = outp; outp = [];
      for (let j = 0; j < inp.length; j++) {
        const P = inp[j], Q = inp[(j + 1) % inp.length], sp = side(P), sq = side(Q);
        if (sp >= 0) outp.push(P);
        if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); outp.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
      }
    }
    return outp;
  };
  const above = (x, y, low) => {
    for (const e of document.elementsFromPoint(x, y)) {
      if (e === low || e.contains(low)) return false;
      if (opaque(e) && visible(e)) return true;
    }
    return false;
  };
  const seenPair = new Set();
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const A = texts[i], B = texts[j];
      if (A.owner === B.owner) continue;
      if (A.rot || B.rot) continue; // HTML 里旋转的字：轴对齐的框不准，不比
      const k = inter(A.r, B.r);
      if (!k || k.w < 3 || k.h < Math.min(A.r.h, B.r.h) * 0.3) continue;
      if (A.quad || B.quad) {
        // 斜着的 SVG 字（环形排字）：按真正的四边形求相交面积
        const qa = A.quad || rectQuad(A.r), qb = B.quad || rectQuad(B.r);
        if (polyArea(clipPoly(qa, qb)) < Math.max(9, 0.2 * Math.min(polyArea(qa), polyArea(qb)))) continue;
      }
      const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
      const stack = document.elementsFromPoint(cx, cy);
      const ia = stack.findIndex((e) => e === A.owner || e.contains(A.owner));
      const ib = stack.findIndex((e) => e === B.owner || e.contains(B.owner));
      const low = ia < 0 && ib < 0 ? null : ia < 0 ? A.owner : ib < 0 ? B.owner : ia < ib ? B.owner : A.owner;
      if (low && above(cx, cy, low)) continue;
      if (ignoredFor('text', A.owner, B.owner)) continue;
      const key = `${name(A.owner)}|${name(B.owner)}`;
      if (seenPair.has(key)) continue;
      seenPair.add(key);
      out.push({ kind: 'text', a: name(A.owner), b: name(B.owner), box: [k.x, k.y, k.w, k.h] });
    }

  // ── 字被一小块不透明的东西盖住
  const seenUnder = new Set();
  for (const T of texts) {
    const x = T.r.x + T.r.w / 2, y = T.r.y + T.r.h / 2;
    for (const e of document.elementsFromPoint(x, y)) {
      if (e === T.owner || e.contains(T.owner)) break;
      if (T.owner.contains(e) || ignored(e) || !visible(e) || !solid(cs(e))) continue;
      let big = false;
      for (let a = e; a && !a.contains(T.owner); a = a.parentElement) {
        const b = a.getBoundingClientRect();
        if (opaque(a) && b.width * b.height > 40000) big = true;
      }
      if (big) break;
      const key = `${name(T.owner)}|${name(e)}`;
      if (!seenUnder.has(key) && !ignoredFor('under', T.owner, e)) {
        seenUnder.add(key);
        out.push({ kind: 'under', a: name(T.owner), b: name(e), box: [T.r.x, T.r.y, T.r.w, T.r.h] });
      }
      break;
    }
  }

  // ── 子元素掉出带框的父元素
  for (const p of document.body.querySelectorAll('*')) {
    if (!inScope(p) || !visible(p) || ignored(p) || !framed(p)) continue;
    const s = cs(p);
    if (clips(s) || s.display === 'contents' || s.display === 'inline') continue;
    const pb = R(p.getBoundingClientRect());
    if (pb.w < 2 || pb.h < 2) continue;
    const { c } = clipOf(p);
    if (!c || !inter(pb, c)) continue;
    for (const { ch, over, cb } of spills(p, pb)) if (!ignoredFor('spill', ch, p)) out.push({ kind: 'spill', a: name(ch), b: name(p), over: Math.round(over), box: [cb.x, cb.y, cb.w, cb.h] });
  }

  // ── canvas 上画的字（instrument 记下的）
  const ctexts = [];
  const lc = window.__lc;
  for (const ref of lc ? [...lc.canvases] : []) {
    const cv = ref.deref();
    if (!cv) { lc.canvases.delete(ref); continue; }
    if (!cv.isConnected || !visible(cv) || ignored(cv) || !inScope(cv)) continue;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height || !cv.width || !cv.height) continue;
    const kx = r.width / cv.width, ky = r.height / cv.height;
    const blur = blurred(cv);
    for (const t of (lc.texts.get(cv) || new Map()).values()) {
      const box = [r.left + t.box[0] * kx, r.top + t.box[1] * ky, r.left + t.box[2] * kx, r.top + t.box[3] * ky];
      const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
      if (blur || covered(cv, cx, cy)) continue;
      const fg = parse(t.color);
      const row = { where: 'canvas', a: `${name(cv).replace(/「.*$/, '')}「${t.text.slice(0, 16)}」`, text: t.text.slice(0, 40), box, px: t.px * ky, fg: fg && [fg[0], fg[1], fg[2], fg[3] * t.alpha], within: [r.left, r.top, r.right, r.bottom], ig: KINDS.filter((k) => ignoredFor(k, cv)) };
      // 同一串字的描边、阴影重画（同字、差 6px 以内）只留一条
      if (ctexts.some((u) => u.text === row.text && Math.abs(u.box[0] - box[0]) <= 6 && Math.abs(u.box[1] - box[1]) <= 6)) continue;
      ctexts.push(row);
      rows.push(row);
      if ((box[0] < -1 || box[1] < -1 || box[2] > vw + 1 || box[3] > vh + 1) && !row.ig.includes('off')) out.push({ kind: 'off', a: row.a, box: [box[0], box[1], box[2] - box[0], box[3] - box[1]] });
    }
  }
  const barea = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  for (let i = 0; i < ctexts.length; i++)
    for (let j = i + 1; j < ctexts.length; j++) {
      const a = ctexts[i].box, b = ctexts[j].box;
      const k = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
      if (barea(k) > 0 && barea(k) >= 0.25 * Math.min(barea(a), barea(b)) && !ctexts[i].ig.includes('text'))
        out.push({ kind: 'text', a: ctexts[i].a, b: ctexts[j].a, box: [k[0], k[1], k[2] - k[0], k[3] - k[1]] });
    }

  // ── 可点区域
  const targets = [];
  if (o.minTarget > 0) {
    const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=menuitem],[role=option],[onclick]';
    const els = [...document.querySelectorAll(SEL)].filter((e) => inScope(e) && visible(e) && !ignored(e) && !disabledOf(e) && !ignoredFor('target', e));
    const set = new Set(els);
    for (const e of els) {
      // 外面还有一个可点的包着（label 包着 input、按钮里的链接）：量外面那个
      let p = e.parentElement, nested = false;
      for (; p; p = p.parentElement) if (set.has(p)) { nested = true; break; }
      if (nested) continue;
      const s = cs(e);
      // 句子里的行内链接、行内按钮（WCAG 2.5.8 的例外：目标在句子里）；包着它的行内元素（如弹出框的
      // 外壳 span）跳过，拿外面那一块的字数比。Chrome 把 display:inline 的 <button> 算成 inline-block
      const btn = e.tagName === 'BUTTON' || e.getAttribute('role') === 'button';
      if ((s.display === 'inline' && (e.tagName === 'A' || btn)) || (btn && s.display === 'inline-block')) {
        let host = e.parentElement, at = e;
        while (host && host.parentElement && cs(host).display === 'inline') { at = host; host = host.parentElement; }
        let prose = 0;
        if (btn) {
          // 按钮要紧挨着句子里的字（前后是有字的文本节点）：一排按钮、图上的按钮不算在句子里
          const words = (n) => (n && n.nodeType === 3 ? n.data.trim().length : 0);
          if (!(e instanceof SVGElement) && (words(at.previousSibling) || words(at.nextSibling))) prose = (host.textContent || '').trim().length - (e.textContent || '').trim().length;
        } else if (host) prose = (host.textContent || '').trim().length - (e.textContent || '').trim().length;
        if (prose > 8) continue;
      }
      let b = e.getBoundingClientRect();
      let x0 = b.left, y0 = b.top, x1 = b.right, y1 = b.bottom;
      // 复选框、单选框：算上它的 label（点 label 也能勾）
      for (const l of e.labels || []) {
        if (!visible(l)) continue;
        const q = l.getBoundingClientRect();
        x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom);
      }
      const w = x1 - x0, h = y1 - y0;
      if (w * h < 4) continue; // 读屏用的 1px 元素
      const { c } = clipOf(e);
      if (!c || !inter({ x: x0, y: y0, w, h }, c)) continue;
      // 显示一位小数：27.5 写成「28」会让人以为是误报
      const d1 = (v) => String(Math.round(v * 10) / 10);
      if (w < o.minTarget || h < o.minTarget) targets.push({ kind: 'target', a: name(e), size: `${d1(w)}×${d1(h)}`, box: [x0, y0, w, h] });
    }
  }

  // ── 状态里的 NaN / Infinity
  let nonfinite = [];
  if (o.state) {
    let root;
    try { root = (0, eval)(o.state); } catch (e) { nonfinite = null; out.push({ kind: 'nonfinite', a: `--state 表达式出错：${e.message}`, box: [0, 0, 0, 0] }); }
    const walk = (v, path, depth, seen) => {
      if (typeof v === 'number' && !Number.isFinite(v)) nonfinite.push(path);
      if (!v || typeof v !== 'object' || depth >= 4 || seen.has(v) || nonfinite.length > 50) return;
      seen.add(v);
      for (const k of Object.keys(v).slice(0, 200)) { let x; try { x = v[k]; } catch { continue; } walk(x, `${path}.${k}`, depth + 1, seen); }
    };
    if (nonfinite) {
      if (root === undefined) out.push({ kind: 'nonfinite', a: `--state ${o.state} 是 undefined（状态还没建好，或表达式写错）`, box: [0, 0, 0, 0] });
      else walk(root, o.state, 0, new WeakSet());
      for (const p of nonfinite) out.push({ kind: 'nonfinite', a: p, box: [0, 0, 0, 0] });
    }
  }

  // ── 内容到了没有（页面卡在加载中、白屏也照样 ✓ 的那种）
  {
    const root = o.scope ? document.querySelector(o.scope) : document.body;
    if (!root) out.push({ kind: 'empty', a: `--scope ${o.scope} 在页面上找不到`, box: [0, 0, 0, 0] });
    else {
      let media = false;
      for (const m of root.querySelectorAll('img,canvas,svg,video')) {
        if (!visible(m) || ignored(m)) continue;
        const q = m.getBoundingClientRect();
        if (q.width * q.height >= vw * vh * 0.05) { media = true; break; }
      }
      const chars = seenChars + ctexts.reduce((s, t) => s + t.text.length, 0);
      if (!chars && !media && !ignoredFor('empty', root)) out.push({ kind: 'empty', a: `${o.scope ? `${o.scope} 里` : '页面上'}没有看得见的字，也没有大图或画布（白屏、还没画出来？）`, box: [0, 0, 0, 0] });
      const seenL = new Set();
      for (const l of loading) {
        if (seenL.has(l.a) || seenL.size >= 3) continue;
        seenL.add(l.a);
        const q = l.el.getBoundingClientRect();
        out.push({ kind: 'empty', a: `还在加载：${l.a}`, box: [q.left, q.top, q.width, q.height] });
      }
      // aria-busy：里面已经报了「还在加载」的字就不重复
      for (const b of [...root.querySelectorAll('[aria-busy="true"]')].filter((e) => visible(e) && !ignored(e) && !ignoredFor('empty', e) && !loading.some((l) => e.contains(l.el))).slice(0, 3)) {
        const q = b.getBoundingClientRect();
        out.push({ kind: 'empty', a: `${name(b)} 还是 aria-busy="true"`, box: [q.left, q.top, q.width, q.height] });
      }
    }
  }

  const fix = (f) => { f.box = f.box.map((v) => Math.round(v)); return f; };
  return {
    found: [...out, ...targets].map(fix),
    rows: rows.map((r) => ({ ...r, box: r.box.map((v) => Math.round(v * 10) / 10) })),
    errors: lc ? lc.errors.splice(0) : [],
    instrumented: !!lc,
    viewport: [vw, vh],
  };
}

// ── PNG 解码和对比度（照 playcheck）
function decodePng(buf) {
  let p = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), tag = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (tag === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9];
      if (d[8] !== 8 || d[12] !== 0 || (type !== 2 && type !== 6)) throw new Error(`PNG 格式不支持（位深 ${d[8]}、颜色类型 ${type}）`);
    } else if (tag === 'IDAT') idat.push(d);
    else if (tag === 'IEND') break;
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = type === 6 ? 4 : 3, stride = w * bpp;
  const cur = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      px[o] = cur[x * bpp]; px[o + 1] = cur[x * bpp + 1]; px[o + 2] = cur[x * bpp + 2]; px[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    cur.copy(prev);
  }
  return { w, h, px };
}
const lum = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** 字框外一圈像素亮度的中位数（框里多半是字自己）。 */
function ringBackground(img, box, within) {
  const ring = Math.min(6, Math.max(2, Math.round((box[3] - box[1]) / 4)));
  const [wx0, wy0, wx1, wy1] = within || [0, 0, img.w, img.h];
  const x0 = Math.max(0, Math.floor(wx0), Math.floor(box[0]) - ring), y0 = Math.max(0, Math.floor(wy0), Math.floor(box[1]) - ring);
  const x1 = Math.min(img.w, Math.ceil(wx1), Math.ceil(box[2]) + ring), y1 = Math.min(img.h, Math.ceil(wy1), Math.ceil(box[3]) + ring);
  const px = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (x >= box[0] && x < box[2] && y >= box[1] && y < box[3]) continue;
      const o = (y * img.w + x) * 4;
      px.push([img.px[o], img.px[o + 1], img.px[o + 2]]);
    }
  if (!px.length) return null;
  px.sort((p, q) => lum(p) - lum(q));
  return px[px.length >> 1];
}
/** 字框里实际画出来的像素和背景的对比度，取第 90 百分位（描边、阴影算上）。 */
function renderedContrast(img, box, bg) {
  const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1]));
  const x1 = Math.min(img.w, Math.ceil(box[2])), y1 = Math.min(img.h, Math.ceil(box[3]));
  const r = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * img.w + x) * 4; r.push(ratio([img.px[o], img.px[o + 1], img.px[o + 2]], bg)); }
  if (!r.length) return null;
  r.sort((a, b) => a - b);
  return r[Math.min(r.length - 1, Math.floor(r.length * 0.9))];
}

/** 字号、对比度：按元素（canvas 按每串字）合并，一个元素只报一条。 */
function textFindings(rows, img, opt) {
  const small = new Map(), low = new Map();
  let unknown = 0;
  for (const t of rows) {
    if (!opt.skip.has('small') && !t.ig.includes('small') && t.px < opt.minFont - 0.05 && !small.has(t.a))
      small.set(t.a, { kind: 'small', a: t.a, size: `${Math.round(t.px * 10) / 10}px`, box: [t.box[0], t.box[1], t.box[2] - t.box[0], t.box[3] - t.box[1]] });
    if (opt.skip.has('low') || t.ig.includes('low') || t.disabled) continue;
    if (!img || !t.fg) { unknown++; continue; }
    const bg = ringBackground(img, t.box, t.within);
    if (!bg) { unknown++; continue; }
    const fg = [0, 1, 2].map((i) => t.fg[i] * t.fg[3] + bg[i] * (1 - t.fg[3]));
    const c = Math.max(ratio(fg, bg), renderedContrast(img, t.box, bg) ?? 0);
    // 大字（≥ 24px）用大字的线；--min-contrast 给得比它还低时，全部按 --min-contrast
    const need = t.px >= 24 ? Math.min(opt.minContrast, opt.minContrastLarge) : opt.minContrast;
    if (c < need && !low.has(t.a)) low.set(t.a, { kind: 'low', a: t.a, size: `${Math.round(c * 100) / 100}:1 on rgb(${bg.join(',')})${t.alpha != null && t.alpha < 0.95 ? `（透明度 ${t.alpha}）` : ''}`, box: [t.box[0], t.box[1], t.box[2] - t.box[0], t.box[3] - t.box[1]] });
  }
  return { found: [...small.values(), ...low.values()].map((f) => ({ ...f, box: f.box.map(Math.round) })), unknown };
}

// ── CDP：一个 Chrome，每一格一个干净的 browser context
mkdirSync(opt.out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'layout-check-'));
const chromePath = findChrome();
const chrome = spawn(chromePath, ['--headless=new', ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', 'about:blank'], { stdio: 'ignore' });
const exited = new Promise((r) => chrome.once('exit', r));
let ws, closed = false, project = null;
const pending = new Map(), listeners = new Set();
let msgId = 0;
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++msgId;
  pending.set(id, { res, rej, method });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
async function cleanup() {
  if (closed) return;
  closed = true;
  try { await project?.close?.(); } catch {}
  try { await Promise.race([ws && send('Browser.close'), sleep(1500)]); } catch {}
  try { ws && ws.close(); } catch {}
  await Promise.race([exited, sleep(2500)]);
  if (chrome.exitCode === null) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    else chrome.kill('SIGKILL');
    await Promise.race([exited, sleep(2000)]);
  }
  for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); } }
}
process.on('SIGINT', () => cleanup().then(() => process.exit(130)));

async function connect() {
  let line;
  for (let i = 0; i < 150 && !line; i++) { try { line = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { await sleep(100); } }
  if (!line || !line[1]) throw new Error(`${chromePath} 没起来（15 秒没写 DevToolsActivePort）：关掉占着的 Chrome 进程，或用 --chrome 换一个`);
  ws = new WebSocket(`ws://127.0.0.1:${line[0]}${line[1].trim()}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('连不上 Chrome 的调试端口')); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.rej(new Error(`${p.method}: ${m.error.message}`)); else p.res(m.result);
    } else if (m.method) for (const l of listeners) l(m);
  };
}

/** 开一格：新 context + 新页，回一个小的页面接口。 */
async function openPage(w, h, theme, init, reducedMotion) {
  const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => send(method, params, sessionId);
  const errors = [];
  const waiters = [];
  const on = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(`exception: ${(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]}`);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)}`);
    for (const wt of [...waiters]) if (wt.method === m.method) { waiters.splice(waiters.indexOf(wt), 1); wt.res(m.params); }
  };
  listeners.add(on);
  const once = (method, ms = 30000) => new Promise((res, rej) => { const wt = { method, res }; waiters.push(wt); setTimeout(() => { const i = waiters.indexOf(wt); if (i >= 0) { waiters.splice(i, 1); rej(new Error(`等 ${method} 超时（${ms / 1000} 秒）`)); } }, ms); });
  await S('Page.enable');
  await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] });
  await S('Page.addScriptToEvaluateOnNewDocument', { source: `window.__layoutTheme=${JSON.stringify(theme)};(${instrument})();${init ? `\n;${init}` : ''}` });
  const js = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text || '').split('\n')[0]);
    return r.result.value;
  };
  const page = {
    errors,
    js,
    eval: (fn, arg) => js(typeof fn === 'function' ? `(${fn})(${arg === undefined ? '' : JSON.stringify(arg)})` : String(fn)),
    sleep,
    async goto(url) {
      const l = once('Page.loadEventFired');
      const r = await S('Page.navigate', { url });
      if (r.errorText) { l.catch(() => {}); throw new Error(`打不开 ${url}：${r.errorText}`); }
      await l;
    },
    // what：选择器、页面里的表达式、或在页面里跑的函数（可以 async）；结果按真假算，返回 DOM 节点也行
    async waitFor(what, ms = 15000) {
      const isSel = typeof what === 'string' && /^[#.\[a-z*]/i.test(what) && !/[()=!&|]/.test(what);
      const expr = typeof what === 'function' ? `(${what})()` : isSel ? `document.querySelector(${JSON.stringify(what)})` : String(what);
      const check = `(async () => !!(await (${expr})))()`;
      const t0 = Date.now();
      const show = typeof what === 'function' ? String(what).replace(/\s+/g, ' ').slice(0, 80) : what;
      while (!(await js(check))) { if (Date.now() - t0 > ms) throw new Error(`等了 ${ms / 1000} 秒还没有：${show}`); await sleep(100); }
    },
    async click(sel) {
      await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('页面上没有 ' + ${JSON.stringify(sel)}); e.click(); })()`);
    },
    async key(key) {
      const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
      const vk = { Escape: 27, Enter: 13, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Space: 32 }[key] ?? 0;
      for (const type of ['keyDown', 'keyUp']) await S('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
    },
    async mouse(x, y) { await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); },
    async resize(width, height) { await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); },
    async shot() { return Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64'); },
    async close() { listeners.delete(on); try { await send('Target.closeTarget', { targetId }); } catch {} try { await send('Target.disposeBrowserContext', { browserContextId }); } catch {} },
  };
  return page;
}

// ── 跑
const report = [];
let failed = false;
try {
  await connect();
  if (config.setup) {
    try { project = (await config.setup()) ?? {}; }
    catch (e) { throw new Error(`场景表的 setup 出错：${e.message}（先单独起一次项目的服务看能不能起来）`); }
  }
  const base = project?.base ?? config.base ?? '';
  const full = (u, theme) => {
    const s = (u || '').replaceAll('{theme}', theme);
    if (/^[a-z][a-z0-9+.-]+:/i.test(s)) return s;
    if (!base) throw new Error(`场景 URL「${s}」是相对的，但场景表没给 base 或 setup`);
    return new URL(s, base).href;
  };
  // http(s) 地址先探一次（照 matrix.mjs）：打不开就别量 Chrome 的错误页
  const probed = new Set();
  for (const sc of scenes) {
    const u = full(sc.url, opt.themes[0]);
    const origin = /^https?:/.test(u) ? new URL(u).origin + '/' : null;
    if (!origin || probed.has(origin)) continue;
    probed.add(origin);
    try { await fetch(u, { signal: AbortSignal.timeout(8000) }); }
    catch (e) { throw new Error(`打不开 ${u}（${e.cause?.code || e.message}）：先把项目的服务起起来，或者检查端口`); }
  }
  const cells = scenes.reduce((n, sc) => n + sc.opt.SIZES.length * sc.opt.themes.length, 0);
  const differs = (sc) => ['sizes', 'themes', 'minFont', 'minContrast', 'minContrastLarge', 'minTarget', 'scope', 'full'].filter((k) => String(sc.opt[k]) !== String(opt[k]));
  console.log(`layout-check：${scenes.length} 个场景、${cells} 格（视口 × 配色）；阈值 字号 ${opt.minFont}px、对比度 ${opt.minContrast}:1（24px 以上 ${Math.min(opt.minContrast, opt.minContrastLarge)}:1）、可点 ${opt.minTarget}px${opt.skip.size ? `；不查 ${[...opt.skip].join(' ')}` : ''}${opt.reducedMotion ? '；减少动态效果' : ''}${opt.full ? '；量整页' : '；只量第一屏（整页加 --full）'}${opt.scope ? `；只查 ${opt.scope} 里面` : ''}`);
  const t0 = Date.now();
  for (const sc of scenes) {
    const o = sc.opt;
    const d = differs(sc);
    if (d.length) console.log(`  （${sc.name}：${d.map((k) => `${k} ${Array.isArray(o[k]) ? o[k].join(',') : o[k]}`).join('、')}）`);
    for (const [size, w, h] of o.SIZES)
      for (const theme of o.themes) {
        const tag = `${sc.name}-${size}-${theme}`;
        const init = typeof config.init === 'function' ? config.init({ theme, size, scene: sc.name }) : config.init;
        const page = await openPage(w, h, theme, init, o.reducedMotion);
        const stepErr = [];
        let got = null, png = null;
        try {
          await page.goto(full(sc.url, theme));
          await page.js('document.fonts.ready.then(() => 1)');
          if (sc.steps) {
            try { await sc.steps(Object.assign(Object.create(page), { theme, size, base, scene: sc.name })); }
            catch (e) { stepErr.push(`场景步骤出错：${e.message}`); }
          }
          // 「内容到了」：等不到也照量，量出来的多半是加载画面，报成 empty
          for (const wf of o.waitFor) {
            try { await page.waitFor(wf, typeof sc.def.waitMs === 'number' ? sc.def.waitMs : config.waitMs ?? 15000); }
            catch (e) { stepErr.push(`内容没到（waitFor）：${e.message}`); }
          }
          // 指针移到窗口外：停在边上会把「贴边才滑出」的页脚、侧栏拉出来，停在中间会打开悬停提示、高亮。
          // 移到 (-1,-1) 会清掉 :hover，页面也收不到 mousemove（实测）
          await page.mouse(-1, -1);
          await sleep(o.wait);
          const finish = `(document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }), document.fonts.ready.then(() => 1))`;
          await page.js(finish);
          if (o.full) {
            const sh = await page.js('Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)');
            if (sh > h + 1) { await page.resize(w, Math.min(sh, 16000)); await sleep(300); await page.js(finish); }
          }
          await sleep(80);
          got = await page.js(`(${scan})(${JSON.stringify({ ignore: o.ignore, minTarget: o.skip.has('target') ? 0 : o.minTarget, state: o.skip.has('nonfinite') ? '' : o.state, scope: o.scope })})`);
          png = await page.shot();
        } catch (e) {
          stepErr.push(e.message);
        }
        let found = got ? got.found.filter((f) => !o.skip.has(f.kind)) : [];
        let unknown = 0;
        if (got) {
          let img = null;
          try { img = png && decodePng(png); } catch {}
          const t = textFindings(got.rows, img, o);
          found.push(...t.found);
          unknown = t.unknown;
        }
        const errs = o.skip.has('error') ? stepErr : [...new Set([...stepErr, ...page.errors, ...(got?.errors ?? [])])];
        if (got && !got.instrumented) errs.push('记录脚本没装上（canvas 的字、页面报错这次没量）');
        const file = `${fileSafe(tag)}.png`;
        if (found.length || errs.length || cli.all) {
          try {
            if (found.length) await page.eval((list) => {
              for (const f of list) {
                if (!f.box[2] && !f.box[3]) continue;
                const b = document.createElement('div');
                b.style.cssText = `position:fixed;left:${f.box[0] - 1}px;top:${f.box[1] - 1}px;width:${f.box[2] + 2}px;height:${f.box[3] + 2}px;outline:2px solid red;z-index:2147483647;pointer-events:none`;
                document.documentElement.append(b);
              }
            }, found);
            writeFileSync(join(opt.out, file), await page.shot());
          } catch {}
        }
        await page.close();
        if (found.length || errs.length) failed = true;
        report.push({ scene: sc.name, size, theme, shot: found.length || errs.length || cli.all ? file : null, found, errors: errs, contrastNotAssessed: unknown });
        const order = (k) => KINDS.indexOf(k);
        const lines = found.sort((a, b) => order(a.kind) - order(b.kind)).map((f) => `    ${f.kind.padEnd(9)} ${f.a}${f.b ? `  ×  ${f.b}` : ''}${f.over ? `（出去 ${f.over}px）` : ''}${f.size ? `  ${f.size}` : ''}${f.box[2] || f.box[3] ? `  @${f.box.join(',')}` : ''}`);
        for (const e of errs) lines.push(`    ${'error'.padEnd(9)} ${e}`);
        console.log(`${found.length || errs.length ? '✗' : '✓'} ${tag}${lines.length ? `\n${lines.join('\n')}` : ''}`);
      }
  }
  const bad = report.filter((r) => r.found.length || r.errors.length);
  const count = {};
  for (const r of report) { for (const f of r.found) count[f.kind] = (count[f.kind] || 0) + 1; if (r.errors.length) count.error = (count.error || 0) + r.errors.length; }
  // 按 类 × 元素 合并：同一个东西在几格里都报，只算一行
  const groups = new Map();
  for (const r of report) {
    const cell = `${r.scene}-${r.size}-${r.theme}`;
    for (const f of [...r.found, ...r.errors.map((e) => ({ kind: 'error', a: e }))]) {
      const key = `${f.kind}\u0000${f.a}${f.b ? `  ×  ${f.b}` : ''}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { kind: f.kind, a: f.a, b: f.b, cells: [], sizes: new Set() }));
      g.cells.push(cell);
      if (f.size) g.sizes.add(f.size);
    }
  }
  const summary = [...groups.values()].map((g) => ({ kind: g.kind, a: g.a, b: g.b, count: g.cells.length, sizes: [...g.sizes].slice(0, 6), cells: g.cells }))
    .sort((x, y) => KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind) || y.count - x.count);
  if (cli.json) writeFileSync(join(opt.out, 'report.json'), JSON.stringify({ options: { ...opt, skip: [...opt.skip], SIZES: undefined }, summary, report }, null, 1));
  const na = report.reduce((n, r) => n + r.contrastNotAssessed, 0);
  if (summary.length) {
    const TOP = 8;
    const out = ['', '按 类 × 元素 汇总（几格里报了）：'];
    for (const k of KINDS) {
      const gs = summary.filter((g) => g.kind === k);
      if (!gs.length) continue;
      out.push(`  ${k}（${gs.length} 个元素，${count[k]} 条）`);
      for (const g of gs.slice(0, TOP)) out.push(`    ${String(g.count).padStart(3)}× ${g.a}${g.b ? `  ×  ${g.b}` : ''}${g.sizes.length ? `  ${g.sizes.slice(0, 3).join(' / ')}` : ''}`);
      if (gs.length > TOP) out.push(`    …还有 ${gs.length - TOP} 个（--json 的 summary 里全有）`);
    }
    console.log(out.join('\n'));
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  console.log(`\n${report.length} 格，有问题 ${bad.length} 格${Object.keys(count).length ? `（${KINDS.filter((k) => count[k]).map((k) => `${k} ${count[k]}`).join(' · ')}）` : ''}${na ? `；${na} 段字的对比度量不了（渐变字色等）` : ''}；用了 ${secs} 秒（每格约 ${(secs / Math.max(1, report.length)).toFixed(1)} 秒）`);
  console.log(`截图${cli.json ? '和 report.json ' : ''}在 ${opt.out}${bad.length ? '\n先看截图（问题框红）再改；有意的写进 --ignore（可以 kind:选择器），不要调阈值糊过去' : ''}`);
} catch (e) {
  console.error(`layout-check: ${e.message}`);
  process.exitCode = 2;
} finally {
  await cleanup();
  process.exit(process.exitCode || (failed ? 1 : 0));
}
