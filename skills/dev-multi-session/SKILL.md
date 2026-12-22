---
name: dev-multi-session
description: 用多个 AI 编码会话并行开发时的分工和交接：管理会话做决策和集成，开发会话各用分支和 worktree，子代理做短任务，云端会话在用户不在时推进；含派工前检查、任务简报、验收证据、结束报告。用户说「开子会话」「派个任务」「subagent 还是独立 session」「谁合并谁推送」，或让管理会话「清理」「归档」「收工」（跑 cleanup_report.py 出四栏清理报告）时用。Parallel coding-agent sessions.
---

# Multi-Session Dev：几个 AI 会话一起开发

> **会话负责思考和执行，worktree 负责隔离，文件负责共享状态，Git 和 PR 负责交付和验收。**
> 会话随时可以重建；任务定义、接口契约、提交和测试证据必须不依赖任何一个会话的记忆而存在。

正文和具体工具无关；某个工具怎么开会话、派子代理、开 worktree，看 `references/tools.md`。

## 先读项目档案

每个项目要有一份**项目档案**（通常是 `CLAUDE.md` / `AGENTS.md` 里的一节）：分支流程、谁验收/合并/推送、worktree 怎么开、哪些资源只有一份、快速检查、验收分档、云端走哪条分支、哪些事只有用户能做。**项目规则优先于本 skill。** 没有就和用户按 `references/project-profile.md` 填一份；新项目用 `scripts/init_project.py <项目目录>` 拷入起步模板。

## 角色和谁来做

- **用户** 定方向、验收、做只有本人能做的事（登录、授权、付款、真机）。
- **管理会话** 拆任务、写简报、开开发会话、核对结果再告诉用户、协调契约和合入顺序、推送；不写成块的功能代码，不替别的会话越过权限确认。管理会话是项目的负责人：出了问题自己追查，主动提建设性意见和后续计划，用户的意见觉得不对也直说并给依据；用户审核、给方向，口味和风格由用户判，改不回的事先问。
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
   最后一节写「可记录的经验」，没有写「无」，由管理会话代记进经验库。结束报告是给管理会话核对的；**给用户看的总结**（要你做的、替你做的决定、没做完的）和截图放哪，按 `dev-result-page`「给用户的总结」「谁出图、图放哪」写，这里不另定格式。有图的改动由开发会话自己做查看页、路径写进结束报告，管理会话直接转交，不读图。发不了消息给管理会话的（本机会话、项目外的云端会话），结束报告和查看页链接写进 PR 描述，没有 PR 的写进素材仓的 `<项目>/inbox/<日期>-<任务>.md`，管理会话巡检和收工清理时扫。
6. **子会话的报告不是证据**：管理会话告诉用户「完成」前先看 Git（提交、合入、worktree、PR；前三项和第一句的前两段用 `python scripts/check_branch.py [分支] [--into 集成分支] [--repo 目录]` 一次读出，开发会话写报告前也可跑）。推送前先同步远端；判断冲突先在临时 worktree 里真合一次。核对完已合入、worktree 已清理的线，把它的会话列进「可以归档」一次问用户（守则第 9 条）。
7. 接手顺序：项目指令 → 任务入口 → 最新交接 → Git 现场；不符时以 Git 为准。开场、接手看多个仓库的现场时，装了 [CodeAtlas](https://github.com/RedCarpG/codeatlas-repo-map)（或它的 skill）就先跑它的 `status --fetch`，不手敲一串 git 命令；单条线的细节再用 `check_branch.py`。
8. **不要过度设计**：任务索引、交接文件、专门集成角色、编排器，等真出了问题再加。

## 什么情况读哪里

| 情况 | 读 |
|---|---|
| 档案、角色表、两种合入配置、谁来做、选模型和推理强度（原 §0–§2） | `references/roles.md` |
| 派工前检查、并行数量、简报字段、开发会话的七步、验收分档和 CI 不可用时（原 §3–§6） | `references/dispatch.md` |
| 每条验收标准归脚本、AI 还是用户；派不派独立的验收 agent（看代码的、不看代码的）、怎么隔离、花费上限 | `references/acceptance.md` |
| 结束报告、持久交接、接手顺序、记录放哪、管理会话九条守则（原 §7–§8） | `references/handoff.md` |
| 本地/云端/远程遥控怎么分、云端分支和常开集成 PR、新项目起步模板（原 §9–§10） | `references/local-and-cloud.md` |
| 简报、结束报告、交接、各会话开场指令的模板 | `references/templates.md` |
| 项目档案要回答的问题和例子 | `references/project-profile.md` |
| 私有仓库 CI 分钟数怎么省 | `references/ci-cost.md` |
| 新仓库的 GitHub 规则集：集成分支只走 PR + CI、长期分支不许删不许强推（导入用的 JSON 在 `assets/github-rulesets/`） | `references/github-rulesets.md` |
| 私有开发仓库 + 只放代码的公开镜像：分支、同步、预览、先进 `DEV` 再验收 | `references/private-public-mirror.md` |
| Claude Code、claude.ai、Codex、DSH 各自的做法，项目 skill 放哪 | `references/tools.md` |
| 用户不在时让 AI 自己往下做（全自动、有空来看）：计划页、挑活、替用户做决定、成果页 | `dev-autopilot` skill |
| 用户说「清理」「归档」「收工」、每天傍晚收拾项目、自动开发开工前后：先跑 `scripts/cleanup_report.py` 扫分支和 PR（没有仓库的入口会话开线程跑，带回四栏），补上线程，能撤回的直接做，改不回的列出来一次确认，对话里给完整四栏报告 | `references/cleanup.md` |
| 实际出过的问题 | `references/pitfalls.md` |
| 完整来源、改法（改了脚本怎么测：`scripts/test_init_project.py`、`check_branch.py` 的几种状态）、更早的更新记录 | `references/maintenance.md` |

## 来源与维护

- **来源：** [Cirra](https://github.com/RedCarpG/cirra-deskpet)（三个仓库，2026-10 至 2026-11）与 [ChroniQ](https://github.com/RedCarpG/ChroniQ) 的多会话开发实践；Claude 与 Codex 三轮评审；作者经验库里的 `multi-session-pr-workflow`（私人仓库）。细节见 `references/maintenance.md`。
- **源头：** [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/dev-multi-session/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills)。各 agent 的 skills 目录、公开仓、claude.ai 上的都是副本，不要直接改。
- **没公开的 skill：** 正文里提到的 `dev-result-page`、`dev-autopilot` 是作者自用、还没公开的，没装就跳过那一句，不影响别的步骤。「素材仓」是单独放截图和 GIF 的仓库，没有就放项目外的文件夹。
- **怎么改：** 正文保持和工具无关（工具相关写进 `references/tools.md`，项目专属写进项目档案）；改了做法同步 `multi-session-pr-workflow` 经验；改了 `scripts/` 按 `references/maintenance.md` 测；版本号由维护会话发版时升；下面加一行更新记录。
- **更新记录：**（更早的记录见 `references/maintenance.md`）
  - 2026-12-22（Redcarpg Skills，发版审查）：`cleanup_report.py` 修四处：PR 查不到时不再写「没有开着的 PR」、报出本地集成分支没推的提交和分离 HEAD 的独有提交、老版本 git 上不误判「已合入」、删不成会写出来；测试加三条。
  - 2026-12-22 · 发 2.0.0，按 skill 命名规范改名（只改名，旧 tag 留着） · 改名 `multi-session-dev` → `dev-multi-session`
  - 2026-12-22（Redcarpg Skills，用户问能不能自动验收又不浪费 token）：加 `references/acceptance.md`（每条标准归脚本、AI 还是用户，按改动大小派看代码或不看代码的验收员，隔离、花费上限，附 Ledgerloom 试跑数据）；`templates.md` 加两种验收员的提示词，简报「验收」一行加归属；`dispatch.md` §6 指过去。整套标「未验证」。
  - 2026-12-20 · Redcarpg Skills 项目 · 入口会话（claude.ai 项目聊天）通过插件只拿到说明文字、没有仓库，跑不了脚本：`cleanup.md` 第一步和本文路由表加一句「开线程去跑、把结果带回，不要凭印象写」（用户同意）。
  - 2026-12-20（Redcarpg Skills，用户反馈别的项目说「清理」后没给完整分栏汇报）：加 `scripts/cleanup_report.py`（扫远端和本地分支、PR、worktree、inbox，打固定四栏；`--apply` 只删已在集成分支的本地分支）和 `scripts/test_cleanup_report.py`；description 加「清理」「归档」「收工」；`cleanup.md` 第一步跑脚本，对话里的回复改成完整四栏（原来写「只写一句数字」）。
  - 2026-12-20（Redcarpg Skills，用户重申「能用脚本的先写脚本」）：`references/templates.md` 任务简报加一行「脚本」：通用流程先查有没有现成脚本，没有先写。
  - 2026-12-20（Ledgerloom 交来的经验，私有仓 #19、#20、#21、#31、#32、#33、#36、#38）：`dispatch.md` §3 第 2 项加「版本号合入那一刻才定」「新占的名字开工前 grep」，§4 简报加要新占的名字，§5 加先查现有的能不能接、合完查重复定义、JSON 版本记录冲突怎么解；`handoff.md` 加交接文档设上限、分两步的事写清第二步；`roles.md` §2 加带图改三轮以上交给设计子会话；`project-profile.md` 加「开工先加载哪些 skill」。
  - 2026-12-20（Redcarpg Skills）：加 `references/cleanup.md`「收工清理」（用户要求：说「归档清理一下」就收拾到干净状态并出清理报告，远端分支只列不删、一次确认）；夜间开发改名 `dev-autopilot`；硬规则第 5 条加：子会话叫不醒管理会话时，结束报告和查看页链接写进 PR 描述或素材仓的 `<项目>/inbox/`。
  - 2026-12-20（Redcarpg Skills）：给用户看的总结和截图放哪改成指向 `dev-result-page`（硬规则第 5 条、`handoff.md` 守则第 5 条、`dispatch.md` §6），不在这里另写一份。
  - 2026-12-20（Redcarpg Skills）：「读哪里」表加一行指向新的 `dev-autopilot`（夜间无人值守开发）。
  - 2026-12-20（skill 管理会话）：「角色和谁来做」管理会话加一句：是项目负责人，主动追问题、提计划、审用户的意见，口味交给用户（用户要求各项目的管理会话都这样）。
  - 2026-12-13（skill 管理会话）：`references/templates.md` 任务简报加「原设计」一行：发现原有设计或定位本身有问题，停下来指出并给修改提议（用户要求）。
  - 2026-12-11（Ledgerloom）：`references/pitfalls.md` 加第 23 条：交接出去的任务，新会话写不进原会话手开的 worktree，先 `EnterWorktree` 带 `path` 切进去。
  - 2026-12-03（ArtLoom）：第 7 条加「多仓库看现场先跑 CodeAtlas `status --fetch`」（管理会话开场手敲 git、没用上已装的 codeatlas skill）。
  - 2026-12-02（ArtLoom）：加 `references/github-rulesets.md` 和 `assets/github-rulesets/` 两份规则集模板（集成分支 PR + CI、长期分支不许删不许强推；发布分支 `gh-pages` 不能套「只走 PR」）。
  - 2026-12-01 · skill 管理会话 · `pitfalls.md` 第 18–22 条、`local-and-cloud.md` 第 9 节的案例去掉私有项目的分支名、版本号、计数，只留项目名和日期（原文移到 lessons `multi-session-pr-workflow.md`）
  - 2026-11-30 · skill 管理会话（移植 11-20 云端分支） · 加 `scripts/check_branch.py`（读出一条线的提交、合入、推送、worktree 和结束报告第一句的前两段）、`scripts/test_init_project.py`（init_project.py 六种情况的回归测试）；ci-cost.md、tools.md 去掉和别处重复的段落；maintenance.md 的改法改成私人仓流程并写怎么测脚本
  - 2026-11-30（Cirra 棋枰）：加 `references/private-public-mirror.md`（私有开发仓库 + 公开镜像：私有只留 `DEV`、公开 `main`/`DEV` 两条线和 `/dev/` 预览、同步脚本、看得见的改动先进 `DEV` 标「（待看）」再验收）；`references/pitfalls.md` 加第 21、22 条。
  - 2026-11-29（Cirra）：`references/pitfalls.md` 加第 20 条：并行子代理共用一个仓库、一个临时文件夹时互相带走暂存、覆盖脚本。
  - 2026-11-29（Cirra 棋枰）：`references/local-and-cloud.md` 第 9 节加「云端会话发版：分支推得上去，标签、Release 不一定」（只做得了前半截的发布别推、把本机步骤交给用户）
