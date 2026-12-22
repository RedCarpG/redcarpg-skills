---
name: ui-verification
description: 改完网页界面（CSS、布局、响应式、深色模式、动画、打印）后渲染出来验证并拿出截图或 DOM 证据：内置预览优先，覆盖不到用无头 Chrome（附 shot.sh / shot.mjs）；含 rAF 动画停在第一帧、375 宽被撑成 500 等坑和多视口清单。Verify UI changes with screenshots, viewports, dark mode.
---

# 前端改动验证

界面改动的错误大多只有看到才发现：溢出、深色下看不清、动画没动、手机上挤在一起。改完不要凭代码推断「应该没问题」，要把页面真的渲染出来，看过，再把证据交给用户。

## 流程

1. **选工具。** 有内置预览的环境（Claude 桌面版；云端会话、Codex、DSH 没有这些工具，直接用无头 Chrome）优先用 Claude Code 自带的浏览器预览（`preview_start`、`read_page`、截图、`resize_window` 的 mobile 预设、`colorScheme`）。覆盖不到时用无头 Chrome：预览面板被隐藏（`tabs_context` 会说 hidden；rAF 不跑，截图会骗人）、批量截多个视口/主题/语言、要先进入某个状态再截、要拿 DOM 或文字、看打印、只有一个 HTML 文件。
2. **截。** 拿不准用 `scripts/shot.mjs`（真实时间、精确视口）；只要一行命令、不依赖 Node 时用 `scripts/shot.sh`（虚拟时间，rAF 不跑）。
   ```bash
   S=<这个 skill 的目录>/scripts
   node $S/shot.mjs out.png 375x812 http://localhost:5173/ --wait-for "#app .loaded" --dark
   bash $S/shot.sh  out.png 1440x900 http://localhost:5173/ 8000 --dark
   ```
   PowerShell 里直接 `node` 调 `shot.mjs`，不要用那里的 `bash` 跑 `shot.sh`（可能是 WSL 的）。
3. **读脚本打印的那一行**（实际尺寸、`innerWidth`、`scrollWidth`、配色、语言），确认截到的是你以为的环境；再自己看一遍图，确认不是白屏或加载中。
4. **过核对清单**：项目 `DESIGN.md` 或自己的取证规范定了截哪几档就照它的（Cirra 定的是只截改动那一块、一个视口；棋枰是宽、中两档；Ledgerloom 是 1440 / 1000 / 390）。没定时用这组：桌面 1440×900、手机 375 宽（看横向溢出）、深色和浅色；英文、繁體、打印是 ChroniQ（三语、可打印）的验收面，项目有才查。不适用的写明「不适用」，不要静默跳过。视口 × 配色 × 语言一次截完用 `node $S/matrix.mjs URL 输出目录 --langs en-US,zh-TW -- --wait 2500`，表里标出溢出和环境不对的（有就退出码 1）；表只证明环境对，图还要自己看。
5. **交证据**：截图或读出的 DOM/文字（贴具体数值），给完整路径；写清覆盖了什么、没覆盖什么；改动之后再截；临时测试页和产物清掉，`git status` 只剩真正的改动。

## 硬规则（常见的假阳性）

- 动画停在第一帧，多半是验证环境的问题（隐藏面板、`shot.sh` 的虚拟时间里 rAF 不跑），不是 bug。
- `headless=new` 把布局宽度钳到至少 500：要精确 375 宽用 `shot.mjs`。
- 深浅色默认跟系统：总是显式指定 `--dark` / `--light`。
- 整页截图里 `animation-timeline: view()` 区块是空白的：滚到那里截，或临时关动画。
- 中文变宋体多半是字体还没加载完，不是 CSS 错；先在真浏览器确认。
- vitest 要排除 `.claude/**`（别的会话的 worktree）。
- 页面上的数据（日期、金额、排序；ChroniQ 是排盘）用独立确定的来源脚本比对，不靠眼睛。

## 什么情况读哪里

| 情况 | 读 |
|---|---|
| 两个脚本的完整对比、全部命令示例、临时根页面、Chrome 参数、时间预算、找 Chrome | `references/headless-chrome.md` |
| 截图和预期不符（rAF、375 宽、视口小一圈、深浅色取值、整页空白、localStorage），用 `assets/probe.html` 探测 | `references/headless-chrome.md`「无头 Chrome 的几个坑」 |
| 字体像宋体、不显示，按 `document.fonts` 状态分流 | `references/fonts.md` |
| 数据核对、vitest 排除和写法、负载下不稳定的测试、`textContent`、`page.click` 等页面测试的坑 | `references/tests-and-data.md` |
| `[hidden]` 露出来、手机页被撑宽、深色盖掉禁用态、弹窗回车或 close 不来 | `references/css-dom-pitfalls.md` |
| 量对比度、按钮宽度、拖动区；改前改后的像素对比；页面卡时量重画和强制排版 | `references/measure-dont-eyeball.md` |
| 改完界面查排版底线：内容没到（卡在加载中、白屏）、字压字、掉出框、被裁、省略号格子挤得只剩一两个字、出窗口、被盖住、字太小、对比度低、可点区域太小、页面报错——跑 `node $S/layout-check.mjs URL`（几个页面或状态写成场景表 `--config scenes.mjs`，每个场景可以有自己的 `waitFor`、`sizes`、`minTarget`；视口 × 深浅色一次跑完，有问题退出码 1、截图框红，末尾按 类 × 元素 汇总）。默认只量第一屏（整页加 `--full`）、模拟减少动态效果；只查页面主体用 `--scope main`。报的先看图再改，有意的写进 `--ignore`。命令行的 `--sizes`、`--min-target` 会盖过场景里写的值，按窗口分场景就别再在命令行给。假数据跑出 0 问题，先看页面是不是真画出了内容：数据少了页面要的标记（比如只画 `basic` 项的简易页），什么都没画也是 0 | `scripts/layout-check.mjs --help` |
| WebGL、显卡或 swiftshader、量画一帧多久、第一次画卡几百毫秒、量内存 | `references/gpu-and-webgl.md` |
| 核对清单每项怎么截（含打印）、`matrix.mjs` 批量截、取证要求 | `references/checklist.md` |
| 完整来源、改法、更早的更新记录 | `references/maintenance.md` |

录动画对比 GIF（假时钟逐帧）用 `anim-capture`。

## 来源与维护

- **来源：** [ChroniQ](https://github.com/RedCarpG/ChroniQ)（PWA，2026-11）反复做截图验证的经验，lessons 文件 [`lessons/frontend-verification.md`](https://github.com/RedCarpG/redcarpg-skills-private/blob/main/lessons/frontend-verification.md)；坑和 `shot.mjs` 在 Chrome 157 / Windows 11 上实测。细节见 `references/maintenance.md`。
- **源头：** [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/ui-verification/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills)。各 agent 的 skills 目录、公开仓、claude.ai 上的都是副本，不要直接改。
- **没公开的 skill：** 正文里提到的 `ui-text-on-image` 是作者自用、还没公开的，没装就跳过那一句，不影响别的步骤。
- **怎么改：** 改了脚本，按 `references/maintenance.md` 用 `assets/probe.html` 重跑；改了坑或做法同步 lessons；发版时 `manifest.json` 升版本；下面加一行更新记录。
- **更新记录：**（更早的记录见 `references/maintenance.md`）
  - 2026-12-22 · 发 2.0.0，按 skill 命名规范改名（只改名，旧 tag 留着） · 改名 `frontend-verification` → `ui-verification`
  - 2026-12-20 · Ledgerloom 交来的经验（私有仓 #19、#25、#27、#29、#30、#32、#33、#35、#36、#37、#44、#47） · `checklist.md` 核对清单加怪数据、横向容器单独量宽、刚打开时浮层不盖读数三行，加「做静帧」一节；`css-dom-pitfalls.md` 加截弹窗等动画、通用按钮样式别写 `display`；`measure-dont-eyeball.md` 加在每种底色上量对比度；`tests-and-data.md` 加改布局先搜有假设的测试、夹具照页面的路造、造一次复制和并行、单行代码插注释。都是 Ledgerloom 实测过的，没改脚本
  - 2026-12-19 · 第四轮盲测的子代理反馈 · `shot.mjs`、`layout-check.mjs` 在 Linux 上以 root 运行时（云端容器）给 Chrome 加 `--no-sandbox`，以前起不来要自己包一层；云端 root 下两个脚本各实跑一次通过，没用 `assets/probe.html` 重跑整套
  - 2026-12-19 · 用户定 · `layout-check.mjs` 默认视口从棋枰窗口的 1200x780、900x640、380x620 改成 1440x900、375x812（和 `matrix.mjs` 一样）；对比度默认从一律 3:1 改成正文 4.5:1、24px 以上 3:1（新选项 `--min-contrast-large`）；字号下限 12px 保留。在一张自造的页面上测过：14px、3.45:1 的字报 low，30px 同色的不报，`--min-contrast 3` 时都不报。靠默认值跑的项目结果会变，要照旧就传 `--sizes`、`--min-contrast 3`
  - 2026-12-18 · 用户要求的通用性审计 · 只标范围和出处：核对清单写明先照项目定的档位，英文、繁體、打印是 ChroniQ 的验收面；内置预览限定到 Claude 桌面版；`layout-check.mjs`、`matrix.mjs` 帮助里写明默认视口和阈值各自从哪个项目来（默认值没改）；`measure-dont-eyeball.md` 的字色修法指到 `ui-text-on-image`
  - 2026-12-15 · 项目会话（Ledgerloom 浏览器测试修不稳） · `references/tests-and-data.md`「跑测试」加两条：量版面的测试先确认量的是落定状态（CDP 放慢 CPU 复现）；定高 flex 列会悄悄把一行挤成 0 高
  - 2026-12-10 · 项目会话（Ledgerloom 本机接手） · `references/tests-and-data.md`「跑测试」加一条：云端过、本机稳定超时的页面测试先找没等的后台重读
  - 2026-12-07 · 项目会话（Cirra 设置页场景表换新版） · layout-check 一行补两条：命令行尺寸参数盖过场景值；假数据 0 问题先确认真画出了内容
  - 2026-12-06 · 项目会话（ChroniQ AI 解读术语标签） · layout-check 的 `target`：句子里的行内按钮（button / role=button，`display:inline` 或 `inline-block`：Chrome 把 display:inline 的 `<button>` 算成 inline-block）也按 WCAG 2.5.8 的「在句子里」例外不算，和行内链接一样；按钮要紧挨着句子里的字（前后是有字的文本节点；外面包着的行内元素，如弹出框外壳 span，往外跳一层再看），SVG 里的不算，一排按钮、图上的 `<g role=button>` 照旧报。改前 ChroniQ 抽屉里点词看解释的 44 个行内按钮全被报成 target
  - 2026-12-06 · 项目会话（layout-check 修误报，四个项目试跑后） · 误报：CSS `zoom` 下裁切框统一成屏幕坐标、`clip-path: inset(50%)` / `clip: rect(0 0 0 0)` / 裁切的 ≤1px 盒子当看不见、斜着的 SVG 字按四边形比字压字、整块调淡又标着 `.off` / `aria-disabled` 的不量对比度、可点尺寸显示一位小数、指针移出窗口（不再把贴底页脚拉出来，也不留悬停提示）、默认模拟减少动态效果；新类：`empty`（白屏、「正在读…」、aria-busy、waitFor 等不到）、`squeezed`；新选项 `--full`、`--scope`、`--reduced-motion`，`--only` 收逗号分隔、名字一样的优先；场景表加顶层和场景各自的 `waitFor`、场景各自的 `sizes`/`themes`/`minTarget`/`ignore`/`scope`/`full`；`p.waitFor` 收函数、返回 DOM 节点不再报错；截图名换掉 `:` 等；报告末尾按 类 × 元素 汇总，`report.json` 加 `summary`；`--help` 写清 report.json 结构和要跑多久。在 ArtLoom、棋枰、Cirra、ChroniQ 重跑过
  - 2026-12-06 · 项目会话（界面底线） · 加 `scripts/layout-check.mjs`：合并棋枰 `shoot-overlap.mjs`/`scanLayout`（字压字、掉框、裁切、出窗口、被盖）和 Cirra 插件工具包 `playcheck.mjs`（字号含 canvas、对比度、报错、NaN），补可点区域下限 32px；纯 CDP，不用 Playwright；比原 scanLayout 多修四处：黑色边框被当成透明、字直接在 overflow:hidden 元素里被裁漏查、收起的 `<details>` 里的字当成看得见、整页上下滚的页面把折线下的字报成 off。在棋枰、ArtLoom 实跑过
  - 2026-11-30 · skill 管理会话（移植 11-20 云端分支） · 加 `scripts/matrix.mjs`（视口×配色×语言批量截并标出溢出、环境不对；补了地址打不开时先退出）；checklist.md 的手写循环换成它
  - 2026-11-30（Cirra）：`headless-chrome.md`「无头截图的做法」加第 9、10 条：项目自己写的截图脚本收成一个保证关浏览器的 `withBrowser`；假宿主对不认识的命令要警告，并加测试对命令名单（cirra-deskpet PR #120、#121）
  - 2026-11-29（cirra-game-qiping）：`tests-and-data.md` 加「Linux 没设 `LANG` 时无头 Chromium 把中文下载文件名改成 `download`」
