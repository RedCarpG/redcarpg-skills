# 来源与维护（完整版）

SKILL.md 末尾是精简版；完整的来源、改法和历次更新记录在这里。新的更新记录照旧加在 SKILL.md。

## 来源与维护

- **来源**：[Cirra](https://github.com/RedCarpG/cirra-deskpet)（桌面应用主线、插件仓库、语音服务三个仓库，2026-10 至 2026-11）与 [ChroniQ](https://github.com/RedCarpG/ChroniQ) 的多会话开发实践；Claude 与 Codex 对这份 skill 的三轮评审（评审记录未公开）；作者在 claude.ai 上的 `dev-multi-session` 早期草案（被本版替换）；作者经验库里的 `multi-session-pr-workflow` 一篇（私人仓库）。
- **源头**：开发源在 [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/dev-multi-session/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills) 的同名目录。各 agent 的 skills 目录里是 bootstrap 建的链接，公开仓和 claude.ai 上的是发布出来的副本，都不要直接改。
- **怎么改**：
  - 在私人仓改，推 `main`；`manifest.json` 的版本由维护会话每周发版时按 semver 升。
  - 正文保持和工具无关：工具相关的写进 `references/tools.md`；项目专属的规则不进本 skill，写进那个项目的档案。
  - 改了做法或坑，同步改私人仓库里的 `multi-session-pr-workflow` 经验。
  - 改了 `scripts/init_project.py` 或 `assets/templates/`，跑 `python scripts/test_init_project.py`：在临时目录里测六种情况（空目录；已有文件的目录连跑两次；只有脚本、没有模板；`docs/tasks` 是文件；`PLAN.md` 是目录；生成的文件里没有断链），要打出 `RESULT PASS`。改测试本身时，拿一份故意改坏的副本（不跳过已有文件、不查路径冲突、模板里加一条断链）跑，应报 FAIL 2、4、6。
  - 改了 `scripts/cleanup_report.py`：跑 `python scripts/test_cleanup_report.py`（本地裸仓库摆出 squash 合并、很久没动、刚动过、只在本机、主检出有改动几种状态，看分栏和 `--apply`），要打出 `RESULT PASS`；再对真实项目的几个仓库只读跑一次（加 `--fetch`）。
  - 改了 `scripts/check_branch.py`：建一个裸仓库当远端、克隆，在 worktree 开短分支，依次在「没提交」「提交了没推」「rebase 后 `git push origin HEAD:main`」「合入本地 `DEV`、推了分支」「推了 `DEV`」「squash 合入」几个状态下跑，第一句应分别是「都没有（还没有自己的提交…）」「都没有」「已推送（在 origin/main）」「已合入 DEV（origin/DEV 上还没有）」「已推送（在 origin/DEV）」「都没有」（squash 认不出，脚本说明里写了）；分支和集成分支是同一个提交时要多打一行「注意」。再对一个真实项目的分支只读跑一次。
- **更新记录**：
  - 2026-11-27（图像配方库）：`references/pitfalls.md` 加第 19 条：共用文件夹被开发会话切到它的分支，管理会话往 `main` 合要开临时 worktree。
  - 2026-11-26（Cirra 棋枰）：`references/pitfalls.md` 加第 18 条：做到一半集成分支上的规矩改了（版本号三改），合并前先 diff 规矩文件。
  - 2026-11-23（图像配方库）：`references/pitfalls.md` 加第 17 条：两个会话共用一个文件夹、都用 `git add -A` 提交，互相带走对方的半成品。同日补：同一文件两边都改时只暂存自己的段落。
  - 2026-11-22（Cirra）：1.4.0。管理会话守则加第 9 条「做完的会话提议归档」（为什么、什么时候不列、归档前看工作目录），硬规则第 6 条指过去；`references/tools.md` 的 Claude Code 一节加归档会话的做法。用户发现管理会话常常不主动归档做完的会话后提出。
  - 2026-11-20 · skill 管理会话 · description 收短，正文细节移到 references/，SKILL.md 只留流程和索引（省 token）
  - 2026-11-17（Cirra）：1.3.1。project-profile 的 Cirra 例子改成云端一件事一条短分支。
  - 2026-11-16（Cirra）：1.3.0 加 DSH；1.2.0 按任务选模型和推理强度。
  - 2026-11-12 至 2026-11-13：合并草案和 Codex 试用稿、Codex 复核修订、1.0.0 收进 redcarpg-skills、1.1.0 加「可记录的经验」。
  - 2026-11-17（Cirra）：1.3.1。`references/project-profile.md` 的 Cirra 例子：云端会话从常驻 `DEV-cloud` 改成一件事一条短分支、草稿 PR 进 `DEV`，写明撤掉的原因。
  - 2026-11-16（Cirra）：1.3.0。`references/tools.md` 加 DeepSeek Harness（DSH）一列和一节（指令文件、开会话、四种子代理、在 `cordis.patch.yml` 打开挑模型并给出分档、`create_worktree`、无云端会话）和「DSH 的实际经验」（workspace-write 下写 `.git` 要批准、用草稿目录改别的仓库）；表格加「项目 skill 放哪」一行，三种工具都填，并写跨工具放 skill 的做法；Codex 一节补上项目 skill 目录。
  - 2026-11-16（Cirra）：1.2.0。管理会话按任务选择模型和推理强度，补充 Codex 派工方式和开发会话简报字段。`references/tools.md` 的「云端会话」一行写明云端只加载 claude.ai 里启用的 skill 和仓库 `.claude/skills/`；Claude Code 部分加上桌面应用里挑模型和推理强度的限制（子会话开的时候只能同级或更便宜、`effort` 不高于管理会话，要更高就用 `set_session_model` / `set_session_effort` 升级、由用户确认；子代理按次给 `model`）和用户确认过的 Haiku / Sonnet / Opus / Fable 分档，来自私人仓库经验 `multi-session-pr-workflow` 第 23 条。
  - 2026-11-12（Cirra）：合并 claude.ai 草案与 Codex 的 `development-coordination` 试用稿；加入项目档案、两种合入配置、派工前四项检查、用户注意力上限、验收分档、结束报告第一句、管理会话守则、本地和云端分工、CI 成本。
  - 2026-11-12（Codex 复核后）：本地检查不能代替合并门禁，省 CI 前先核对门禁；审查子代理只给真正只读的工具；验收、同步、云端分支、快速检查都改由项目档案决定；交付确认后再清理 worktree；初始化脚本先校验再写入；CI 测量改用作业时间，加自托管 runner 的信任边界；PLAN 模板不再带断链。
  - 2026-11-12：1.0.0 收进 redcarpg-skills，「来源与维护」改为指向本仓库。
  - 2026-11-13（Cirra）：1.1.0。结束报告最后加「可记录的经验」，管理会话代记（守则第 8 条）；简报的写入边界后面跟一句「边界外的停下来说明」；pitfalls 加三条：云端子会话开场没挂齐仓库、作业一两秒就失败是额度问题、云端拿不到第三方文档。
