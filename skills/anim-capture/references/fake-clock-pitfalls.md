# 假时钟下的坑：页面卡死、等不到、截到一半

`record.mjs` 的 `shim` 和 Playwright 的 `page.clock.install()` + `pauseAt()` 都是「时间停着，我们拨才走」。页面里凡是假设时间自己会走的代码，在这里都会出事。下面的坑大多是在 Playwright 页面测试、截图脚本里踩到的；标了「Playwright」的只在 `page.clock` 下有，`shim` 已经处理了。（2026-11-24 从 lessons 收进来。）

## 页面卡死：只按时间切片、按时间限时的循环

- **症状：** 测试只表现为超时；截图脚本像卡住了；渲染进程一直 100% 占 CPU。
- **原因：** 「切成小段算、每段让出主线程」常写成 `const end = performance.now() + 10; while (performance.now() < end) step()`。一段里时间不动，while 永远不退。游戏 AI、搜索、分析按 `Date.now()` / `performance.now()` 限时，同理永远到不了截止时间。
- **改页面（推荐）：** 每段加一个步数上限：`let n = 0; while (++n <= 20000 && performance.now() < end)`。上限在真时钟下量一下一段实际走几步，取远高于它的数，平时碰不到。要限时的搜索，把因步数提前让出时没用掉的时间记下来补进它自己的钟，不然假时钟下永远算不到截止。
- **改不了页面：** 给页面留一个测试钩子，把这类后台计算停掉或不起。钩子要在**触发计算的那个回调里当场调**（比如落子回调里），在 `page.evaluate` 里事后再调赶不上：计算已经在同一个任务里开始了。录「我走一步」这类帧，先让对手 AI 停下（或者先装好它的应手），再拨时钟。
- **找卡在哪：** 用 CDP 的 `Debugger.pause` 直接拿到卡住时的调用栈。`record.mjs` 已经这么做：页面超过 `--stall` 秒（默认 30，0 是不限）没回应，就打出卡住时的调用栈和这一节的改法再退出。自己写脚本时注意 **`Debugger.enable` 要在页面卡住之前就发**：主线程被占住以后它排不上队，只有 `Debugger.pause` 能打断正在跑的脚本（2026-11-26 实测：卡住后才 enable，等到超时也没回）。

## 等不到：页面里的等待也归假时钟管

- **`page.waitForFunction`**（Playwright）在页面里用 `setTimeout` 轮询，假时钟换掉了 `setTimeout`，它永远等不到。改成 Node 这边每 100 毫秒 `page.evaluate` 问一次。`record.mjs --ready` 已经是这么做的。
- **`await new Promise(requestAnimationFrame)`** 在 `page.evaluate` 里会一直卡住：rAF 也归假时钟管，只能拨时钟（`page.clock.runFor()`）。
- **Web Animations 的 `finish()`**：调了以后，`finish` 事件也要拨一下时钟才触发。

## 只调 `install()`，时间还在跟着真时间走（Playwright）

- **经验：** `page.clock.install({ time })` 之后，假时间照真时间往前走，要再 `pauseAt()` 才停住。只 install 时，每帧 `runFor(40)` 中间的截图要几百毫秒，页面里 `performance.now()` 量出来的进度被截图拖着跑，录的动画早早就播完了，比如 1.5 秒的开场只录到 0.24 秒。
- **怎么用：** 录帧、页面测试都写成 `install({ time: t - 60s })`，再 `pauseAt(t)`，和 `shim` 一样「拨才走」。录到的动画比该有的短、不同次数结果不一样时，先在页面里打印两次 `runFor` 之间 `performance.now()` 的差：差比 `runFor` 的毫秒数大，就是没停住。
- 来源：Cirra 棋枰录开局墨雾的 GIF，2026-11-28。

## 截到一半：Playwright 的 `page.clock` 管不到 CSS 过渡

- `page.clock` 只接管 JS 计时器和 `performance.now()`。CSS transition / animation 照真时间走：截「动作之前」那一帧时，刚收起的面板还在过渡中，是糊的。只 `runFor()` 没用。没显卡（SwiftShader）时页面更慢，过渡要拖很久。（`shim` 会把 CSS / WAAPI 动画停住拨到同一时刻，没这个问题。）
- **办法一：** 截静帧时注入 `* { transition: none !important }`。要录过渡本身的另外处理（换 `record.mjs` 的 `shim`）。
- **办法二：** Node 这边每 100 毫秒轮询一次，为 false 就截（设个上限）：
  ```js
  await page.evaluate(() => document.getAnimations().some(a => a.playState === "running" && a instanceof CSSTransition))
  ```
  比固定真等几百毫秒稳。
- **页面测试断言动画走到哪（WAAPI、CSS 动画）：** 同理，动画时间轴照真时间走。「拨 200 毫秒，棋盘还停着」「拨 1200 毫秒，动画没了」这类断言在本机快的时候碰巧过，CI 慢了测的那一刻落在动画的别的段，就红。Chromium 里先用 CDP 停住整页的动画时间轴，再自己拨：
  ```js
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
  // 要看中途：a.pause(); a.currentTime = delay + duration * 0.5；要看结束：a.finish()
  ```
  流程本身（动画完了才轮到下一步）别等 `animation.finished`，用 `setTimeout` 按时长算：假时钟下 `finished` 不来，页面藏着时也不来。**本机复现「CI 慢才红」**：同一个测试文件同时起三份跑（`for k in 1 2 3; do (vitest run x.test.ts) & done; wait`），机器一挤就红；修好后同样三份跑两轮都绿才算。来源：Cirra 棋枰开局棋盘滑动的页面测试，2026-12-07（CI 红了一次才发现，三份并跑 3/3 复现）。
- **音频：** `AudioContext.currentTime` 照真时间走（`shim` 也不管）。断言「跳到最后时还没响的声音不再补响」这类，机器快慢会改变哪几声已经响过：断言留余量（「至少跳过那一声」），或者看声音层自己的计数，别拿音频时钟和假时钟对齐。

## 画面不对：会整块重画的 DOM、分层的效果

- **整块重画的 DOM：** 往侧边栏这种状态一变就整块重画的地方做动画（比如东西飞进某一格），重画那一下会直接闪成最后的样子。让重画的代码调一个钩子，照动画此刻的样子画（比如这一格先按动画进度画淡一点）。
- **底层藏、上层画：** 底层同步重画时先不画「被拿起」的东西，上面的效果层要等下一个 rAF 才画第一帧，中间空一帧，东西闪一下。真机 16 毫秒常常看不出来，但会被说「有点跳」。起效果的函数里**同步画第一帧**再挂 rAF。录 GIF / 静帧时一定看 t=0 那一帧（触发之后、还没拨时钟就截），东西在不在。
- **假时钟录到的一帧「跳到终点」不一定是真的：** 用 `shim` 逐帧录 WAAPI 动画，动画起头那一帧可能截到元素已经在最后的位置（时间轴、`fill` 和截图的先后对不上），真机上并没有。分不清是页面的毛病还是录法的毛病时，用 CDP 的 `Page.startScreencast` 按真时间录一遍（拿的是真正画到屏幕上的帧）对照；真录没有就不是页面的问题。页面这边给 `animate()` 加 `fill: "backwards"`（有 `delay` 时等的那一段停在起点）也没坏处。来源：Cirra 棋枰开局棋盘滑动，2026-12-07。

## 写脚本的小坑

- **vitest 改写 `import()`：** 在 vitest 里写 `page.evaluate(() => import("/x.js"))`，函数里的 `import()` 会被改成 `__vite_ssr_dynamic_import__`，到浏览器里报错。把整段当字符串传：`page.evaluate('import("/x.js").then(m => window.__m = m)')`。
- **没显卡时截 WebGL 页面很慢：** 慢在每一帧都要在 CPU 上把整张大画布合成一遍，不在着色器。拨 1.5–3 秒、约 60 帧/秒，一张静帧要 30 秒到 1 分钟。自己写的截图脚本默认走显卡（`--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`，`record.mjs` 默认就是），留一个软件渲染的开关给 CI 或要逐机器一致的场合；1 倍像素、只截动的那一块、用 `finish()` 跳到要的帧。实测一张静帧 35 秒 → 4 秒，逐帧对比 75 秒 → 7 秒。带大 WebGL 画布的无头浏览器一个约 0.7–2 GB，本机页面测试用 `--maxWorkers=1`。
