---
name: multi-session-dev
description: 用多个 AI 编码会话并行开发时的分工和交接：管理会话做决策和集成，开发会话各用分支和 worktree，子代理做短任务，云端会话在用户不在时推进；含派工前检查、任务简报、验收证据、结束报告。用户说「开子会话」「派个任务」「subagent 还是独立 session」「谁合并谁推送」时用。Parallel coding-agent sessions.
---

# Multi-Session Dev：几个 AI 会话一起开发

> **会话负责思考和执行，worktree 负责隔离，文件负责共享状态，Git 和 PR 负责交付和验收。**
> 会话随时可以重建；任务定义、接口契约、提交和测试证据必须不依赖任何一个会话的记忆而存在。

正文和具体工具无关；某个工具怎么开会话、派子代理、开 worktree，看 `references/tools.md`。

## 先读项目档案

每个项目要有一份**项目档案**（通常是 `CLAUDE.md` / `AGENTS.md` 里的一节）：分支流程、谁验收/合并/推送、worktree 怎么开、哪些资源只有一份、快速检查、验收分档、云端走哪条分支、哪些事只有用户能做。**项目规则优先于本 skill。** 没有就和用户按 `references/project-profile.md` 填一份；新项目用 `scripts/init_project.py <项目目录>` 拷入起步模板。

## 角色和谁来做

- **用户** 定方向、验收、做只有本人能做的事（登录、授权、付款、真机）。
- **管理会话** 拆任务、写简报、开开发会话、核对结果再告诉用户、协调契约和合入顺序、推送；不写成块的功能代码，不替别的会话越过权限确认。
- **开发会话** 每个任务一个，有自己的分支和 worktree；不改写入边界以外的文件。**云端会话** 同开发会话，但只碰得到远端和 CI。**子代理** 一次性调研、审查，审查者只报问题不改代码。
- 几次工具调用能完成的自己做；这一轮要结果的调研、审查给子代理；能独立交付、跨多轮的开新开发会话；用户不在、不需要真机的给云端。不要把流程建在多层子代理嵌套上。
- 合入有两种配置，档案里选一种：A. 开发会话提 PR、集成者合；B. 开发会话经用户验收后合入本地集成分支、管理会话统一推送。

## 硬规则

1. **派工前四项检查**，任一项不过就重新切分或串行：写入边界不重叠；共享契约、版本号、锁文件、入口文件只能一人改（改契约前先合对方最新的）；只有一份的运行资源（桌面实例、端口、数据目录）写明谁占用；等用户处理的事约 3 件时先汇总再派。
2. **简报**必须有：目标和验收条件、仓库/基线/写入边界、契约和环境、验收方式、需要用户亲手做的步骤（一开始一次问完）、谁验收合入推送。
3. 改了共享类型、接口或版本号，跑所有消费者的测试（含别的仓库）。
4. **按改动挑验收证据**：静态检查和测试 → 无头截图或录屏 → 真机 → 发布环境；能截图验收就不占桌面实例。结果写 `PASS` / `FAIL` / `未运行` / `不适用`。**本地结果不能代替项目的合并门禁。**
5. **结束报告第一句**固定：
   ```text
   <仓库>/<分支> @ <提交>｜<已合入 / 已推送 / 都没有>｜<在等谁、等什么；没有就写下一步>
   ```
   最后一节写「可记录的经验」，没有写「无」，由管理会话代记进经验库。
6. **子会话的报告不是证据**：管理会话告诉用户「完成」前先看 Git（提交、合入、worktree、PR；前三项和第一句的前两段用 `python scripts/check_branch.py [分支] [--into 集成分支] [--repo 目录]` 一次读出，开发会话写报告前也可跑）。推送前先同步远端；判断冲突先在临时 worktree 里真合一次。核对完已合入、worktree 已清理的线，把它的会话列进「可以归档」一次问用户（守则第 9 条）。
7. 接手顺序：项目指令 → 任务入口 → 最新交接 → Git 现场；不符时以 Git 为准。
8. **不要过度设计**：任务索引、交接文件、专门集成角色、编排器，等真出了问题再加。

## 什么情况读哪里

| 情况 | 读 |
|---|---|
| 档案、角色表、两种合入配置、谁来做、选模型和推理强度（原 §0–§2） | `references/roles.md` |
| 派工前检查、并行数量、简报字段、开发会话的七步、验收分档和 CI 不可用时（原 §3–§6） | `references/dispatch.md` |
| 结束报告、持久交接、接手顺序、记录放哪、管理会话九条守则（原 §7–§8） | `references/handoff.md` |
| 本地/云端/远程遥控怎么分、云端分支和常开集成 PR、新项目起步模板（原 §9–§10） | `references/local-and-cloud.md` |
| 简报、结束报告、交接、各会话开场指令的模板 | `references/templates.md` |
| 项目档案要回答的问题和例子 | `references/project-profile.md` |
| 私有仓库 CI 分钟数怎么省 | `references/ci-cost.md` |
| 私有开发仓库 + 只放代码的公开镜像：分支、同步、预览、先进 `DEV` 再验收 | `references/private-public-mirror.md` |
| Claude Code、claude.ai、Codex、DSH 各自的做法，项目 skill 放哪 | `references/tools.md` |
| 实际出过的问题 | `references/pitfalls.md` |
| 完整来源、改法（改了脚本怎么测：`scripts/test_init_project.py`、`check_branch.py` 的几种状态）、更早的更新记录 | `references/maintenance.md` |

## 来源与维护

- **来源：** [Cirra](https://github.com/RedCarpG/cirra-deskpet)（三个仓库，2026-10 至 2026-11）与 [ChroniQ](https://github.com/RedCarpG/ChroniQ) 的多会话开发实践；Claude 与 Codex 三轮评审；作者经验库里的 `multi-session-pr-workflow`（私人仓库）。细节见 `references/maintenance.md`。
- **源头：** [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/multi-session-dev/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills)。各 agent 的 skills 目录、公开仓、claude.ai 上的都是副本，不要直接改。
- **怎么改：** 正文保持和工具无关（工具相关写进 `references/tools.md`，项目专属写进项目档案）；改了做法同步 `multi-session-pr-workflow` 经验；改了 `scripts/` 按 `references/maintenance.md` 测；版本号由维护会话发版时升；下面加一行更新记录。
- **更新记录：**（更早的记录见 `references/maintenance.md`）
  - 2026-11-30 · skill 管理会话（移植 11-20 云端分支） · 加 `scripts/check_branch.py`（读出一条线的提交、合入、推送、worktree 和结束报告第一句的前两段）、`scripts/test_init_project.py`（init_project.py 六种情况的回归测试）；ci-cost.md、tools.md 去掉和别处重复的段落；maintenance.md 的改法改成私人仓流程并写怎么测脚本
  - 2026-11-30（Cirra 棋枰）：加 `references/private-public-mirror.md`（私有开发仓库 + 公开镜像：私有只留 `DEV`、公开 `main`/`DEV` 两条线和 `/dev/` 预览、同步脚本、看得见的改动先进 `DEV` 标「（待看）」再验收）；`references/pitfalls.md` 加第 21、22 条。
  - 2026-11-29（Cirra）：`references/pitfalls.md` 加第 20 条：并行子代理共用一个仓库、一个临时文件夹时互相带走暂存、覆盖脚本。
  - 2026-11-29（Cirra 棋枰）：`references/local-and-cloud.md` 第 9 节加「云端会话发版：分支推得上去，标签、Release 不一定」（只做得了前半截的发布别推、把本机步骤交给用户）
