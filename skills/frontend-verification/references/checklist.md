# 核对清单和取证

原 SKILL.md §7–§8，2026-11-20 移来。

## 核对清单

每次界面改动都过一遍，哪一项不适用就写明“不适用”，不要静默跳过：

| 项 | 怎么做 |
|---|---|
| 桌面 1440×900 | `shot.mjs out.png 1440x900 URL`，或预览里默认尺寸 |
| 手机 375 宽 | `shot.mjs m.png 375x812 URL`，看 `scrollWidth` 是否大于 `innerWidth`（横向溢出）；加 `--mobile` 可模拟触屏，溢出时 `innerWidth` 会被撑大 |
| 英文界面 | 应用有语言开关就用 `--pre` 设它的 localStorage；没有就 `--lang en-US` |
| 繁體（如有） | 同上，`--lang zh-TW` 或应用自己的设置 |
| 深色、浅色 | `--dark`、`--light` 各一张，看对比度、边框、阴影；深色里禁用、悬停、选中状态也各截一张（深色规则常盖掉它们，见 `css-dom-pitfalls.md`） |
| 弹窗、表单（如有） | 除了点按钮，在输入框里按一次回车，确认数据真存上了 |
| 打印 | `shot.sh print.pdf 1000x700 URL` 然后读 PDF，或 `shot.mjs --print`；装饰性的层、背景、动画不应出现，正文不被截断 |

要批量截，用 `scripts/matrix.mjs`：视口 × 配色 × 语言各一张，文件名带上组合，`--` 后面的参数原样交给每次 `shot.mjs`，最后打一张表，标出溢出（`scrollWidth > innerWidth`）、视口/配色/语言不是要的那组、截图失败，有标出的退出码 1。http 地址打不开（没起服务、404）时先退出，不去截 Chrome 的错误页。打印不在里面，按上表单独截。

```bash
node $S/matrix.mjs http://localhost:5173/ shots --langs en-US,zh-TW -- --wait-for "#app .loaded"
node $S/matrix.mjs URL shots --sizes 1440x900,768x1024,375x812 --themes dark --name settings
```

8 张（2 视口 × 2 配色 × 2 语言）约 1 分钟。

## 取证

交给用户的证据，是**截图，或者读出来的 DOM 和文字**，不是一句“我看过了”。

- 截完先自己看一遍图（读取 PNG），并看脚本打印的尺寸、配色是不是你要的那组；
- 给出文件的完整路径，让用户能点开；能用工具把图发给用户就发；
- 用 DOM 当证据时，贴出具体的数值或片段（“12 个格子里 12 个带 `lit` class”），不要只写“已确认”；
- 写清楚覆盖了什么、没覆盖什么（“没有在 Safari 上看过”“动画只验证了最终状态”）；
- 改动之后再截，不要拿改动前的旧图当证据；
- 临时文件（测试页、截图脚本的产物）清理掉，`git status` 里只剩真正的改动。
