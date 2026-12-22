# GitHub 规则集模板

模板在本 skill 的 `assets/github-rulesets/`。新仓库照这两份设保护（Settings → Rules → Rulesets → New ruleset → **Import a ruleset**，选 JSON 文件，导入后照下表改，再 Create）。云端会话改不了仓库设置，只能用户在网页上点。

| 文件 | 管什么 | 套在哪 |
|---|---|---|
| `main-pr-ci.json`（`main: PR + CI required`） | 只能走 PR、只许一种合并方式、必需的 CI 检查过了才能合 | 只套集成分支（`main`，或 `DEV`） |
| `keep-branches.json`（`long-lived branches: no delete, no force push`） | 禁止删除、禁止强推 | 集成分支 + 自动发布的分支（`gh-pages`） |

为什么分两份：发布用的分支（`gh-pages`）由 Actions 直接推，不能要求 PR 和 CI，但要防误删；套错了 Pages 和 PR 预览一推就被拒（GH013「Changes must be made through a pull request」，ArtLoom 2026-12-02 踩过）。

## 导入后要改的

- **分支名写死，不用 `~DEFAULT_BRANCH`**：换默认分支时保护会跟着跑（实际出过：默认分支从 `main` 换成 `DEV` 后，`DEV` 突然要求走 PR、`main` 反而没了保护）。集成分支叫 `DEV` 的仓库两份都把 `refs/heads/main` 改成 `refs/heads/DEV`。没有 Pages 的去掉 `refs/heads/gh-pages`。
- **合并方式**：默认只许 squash（ArtLoom 这类一件事一个 PR 的）。要保留分支历史的（Cirra 系列：功能分支合进 `DEV`）改成 `["merge"]`。
- **必需检查**：模板里是占位的 `CI result`，改成这个仓库 CI 真实的检查名（PR 页面 Checks 里显示的名字；`integration_id` 15368 是 GitHub Actions）。CI 有好几个作业、按改动跳过的，建议加一个汇总作业当唯一的必需检查，改作业名时不用回来改规则集。改了 CI 的作业名，规则集里的检查名要跟着改，不然 PR 一直等。私有仓库没 Actions 分钟数、不跑 CI 的，删掉 `required_status_checks` 这一条。
- **审批人数 0**：一个人用的仓库，要求审批只会卡住自己。
- **没有绕过的人**（`bypass_actors` 空）：管理员也得走 PR。真要紧急改，先把规则集临时改成 Disabled，改完再开。

## 套用过的仓库

- ArtLoom（RedCarpG/artloom-style-recipes，2026-12-02）：`main` 只许 squash，必需检查是三个 CI 作业名；第二份带 `gh-pages`。Pages 发布用 `force: false` 推，套上禁止强推后重跑成功；PR 预览（rossjrw/pr-preview-action v1）也推得上去（PR #12 验证）。
