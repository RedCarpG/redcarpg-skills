# 来源与维护（完整版）

SKILL.md 末尾是精简版；完整的来源、改法和历次更新记录在这里。新的更新记录照旧加在 SKILL.md。下面提到的 §3、§4 指 2026-11-20 前的 SKILL.md 编号，现在分别在 `headless-chrome.md`、`fonts.md`。

## 来源与维护

- **来源：** [ChroniQ](https://github.com/RedCarpG/ChroniQ)（PWA，2026-11）里反复做截图验证的经验：lessons 文件 [`lessons/frontend-verification.md`](https://github.com/RedCarpG/redcarpg-skills-private/blob/main/lessons/frontend-verification.md)（私人 repo）；旧脚本 `appshot.sh`（路径写死，已改写为通用的 `scripts/shot.sh`）。§3 里的坑和 `shot.mjs` 是 2026-11-10 做这个 skill 时在 Chrome 157 / Windows 11 上逐项实测得到的。
- **源头：** 开发源在 [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/frontend-verification/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills) 的同名目录。各 agent 的 skills 目录里是 bootstrap 建的链接，公开仓和 claude.ai 上的是发布出来的副本，都不要直接改。
- **怎么改**（在私人仓改，源头和副本见 SKILL.md）：改了 `shot.sh`、`shot.mjs`，用 `assets/probe.html` 重跑一遍（两个脚本各一次，看 `innerWidth`、配色、rAF 次数是否符合预期）；改了 `matrix.mjs`，对 `assets/probe.html` 跑一次默认组合（375 宽应标出溢出 632>375、退出码 1，1440 宽无标记），对一个不溢出的真实页面加 `--langs en-US,zh-TW` 跑一次（应退出码 0、语言列和给的一致），再对一个没起服务的端口跑一次（应直接退出 1）；改了坑或做法，同步改 lessons 文件。
- **更新记录：**
  - 2026-11-29（cirra-game-qiping）：`measure-dont-eyeball.md` 加「页面卡先量重画和强制排版」（`page.route` 改写给没导出的函数计时、`LayoutCount` ÷ N、PWA 要挡 service worker、推重复消息和量一块改一块两个大头）
  - 2026-11-26（cirra-game-qiping）：`measure-dont-eyeball.md` 加「改了表单样式，『要不要滚』量出来」（按测试的窗口和偏好量溢出；`> div` 子选择器把说明也排进栅格）
  - 2026-11-24 · skill 管理会话 · 1.1.0，收进 11-20 之后的 25 条经验：新增 `css-dom-pitfalls.md`、`measure-dont-eyeball.md`、`gpu-and-webgl.md`，`headless-chrome.md`、`tests-and-data.md`、`checklist.md` 补坑（来源多为 cirra-game-qiping、xhs-creator、style-recipes）
  - 2026-11-20 · skill 管理会话 · description 收短，正文细节移到 references/，SKILL.md 只留流程和索引（省 token）
  - 2026-11-10，ChroniQ：初版（`shot.sh`、`shot.mjs`、`raf-shim.js`、`probe.html`）；并入字体排查和整页截图空白两条。
  - 2026-11-12：1.0.0，搬进 redcarpg-skills 公开发布。改掉本机绝对路径，脚本路径改成相对这个 skill 的目录；内容不变。
  - 2026-11-10，ChroniQ：并入两条新经验：字体不显示时按 `document.fonts` 状态分流（§4，来自 lessons/frontend-verification.md 第 3 条）；整页截图里 `animation-timeline: view()` 区块空白（§3，来自 lessons/immersive-web-design.md 第 16 条，两种办法都用样例页实测过）。
  - 2026-11-10，ChroniQ：初版。`shot.sh`（无头 Chrome，PNG/DOM/PDF）、`shot.mjs`（CDP，真实时间、精确视口）、`assets/raf-shim.js`、`assets/probe.html`。
