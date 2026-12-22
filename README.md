<div align="center">

# redcarpg-skills

**在真项目里踩过、量过的 Agent Skills。**

Field-tested agent skills for Claude Code, Cursor, Codex and other AI coding agents.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
[![Skills](https://img.shields.io/badge/skills-9-orange?style=flat-square)](#skills)
[![Spec](https://img.shields.io/badge/spec-SKILL.md-black?style=flat-square)](https://agentskills.io)

</div>

---

这里的每个 skill 都来自我自己在做的项目：一个命理历法 PWA（[ChroniQ](https://github.com/RedCarpG/ChroniQ)）和一个 AI 桌宠（[Cirra](https://github.com/RedCarpG/cirra-deskpet)）。开发过程中踩了坑、量了数、找到了可靠的做法，就整理成 skill。

所以它们有几个共同点：

- **每条规则都有出处。** 哪个项目、哪次改动、量出来的数字是多少，写在每个 skill 末尾的「来源与维护」里。
- **带脚本，不只带建议。** 能自动化的检查都做成了能直接跑的脚本。
- **带测试用例。** `evals/` 里是用来检验 skill 是否真的有用的任务和评分标准。

<a id="skills"></a>

## Skills

### 前端

| Skill | 做什么 |
|---|---|
| [`ui-verification`](./skills/ui-verification) | 改完界面拿出证据：先用内置浏览器预览，覆盖不到时用无头 Chrome 截多个视口、深浅色、打印，或者读 DOM。收录了实测过的坑（375 宽被撑成 500、rAF 动画冻住、深色模式跟随系统）和一份核对清单。附 `layout-check.mjs`：自动查字压字、被裁、出窗口、对比度低、按钮太小 |
| [`anim-capture`](./skills/anim-capture) | 用假时钟把动画逐帧录下来，做成并排对比的 GIF，两次录制逐字节相同。适用于 CSS、WAAPI、rAF、canvas、three.js / VRM、PixiJS / Live2D |

### 虚拟角色

| Skill | 做什么 |
|---|---|
| [`anim-live2d-vrm`](./skills/anim-live2d-vrm) | 让 Live2D 和 VRM 角色自然地动起来：程序层和动作片段的覆盖顺序、物理前叠加、VTube Studio 模型补齐、程序「带动层」、AI 生成动作的数据格式 |
| [`anim-vrm-convert`](./skills/anim-vrm-convert) | 在 Blender 后台把 FBX、PMX、glTF、.blend 转成 VRM 1.0：骨骼自动对应、表情烘焙、加弹簧骨和碰撞体、MToon。附参数化的 `vrm_kit.py` 和不需要 Blender 的检查脚本 |

### AI 应用

| Skill | 做什么 |
|---|---|
| [`ai-tool-safety`](./skills/ai-tool-safety) | 给 LLM 开工具时的权限设计、提示词注入防护、插件隔离，以及把 Claude Agent SDK 嵌进自己应用时必须改的默认值 |
| [`audio-tts-zh`](./skills/audio-tts-zh) | 中文 TTS 的文本规范化（数字、年份、电话、单位怎么念，流式边界怎么处理）和本机引擎工程。附 139 条对照用例和检查脚本 |
| [`dev-tauri-sidecar`](./skills/dev-tauri-sidecar) | Tauri 2 + Node sidecar 桌面应用：透明窗口的鼠标穿透、用架构测试卡住三方约定、NDJSON 通信、原子写入、sidecar 测试、插件宿主 |

### 开发流程

| Skill | 做什么 |
|---|---|
| [`dev-multi-session`](./skills/dev-multi-session) | 几个 AI 会话一起开发一个项目：一个管理会话决策和集成，每个任务一个开发会话、各有 worktree。项目档案、任务简报、派工前四项检查（写入边界、串行契约、只有一份的资源、等你的事）、验收分档、结束报告和交接、CI 分钟数。和工具无关，附初始化脚本和收工清理脚本 |

### 领域

| Skill | 做什么 |
|---|---|
| [`mingli-chart-reading`](./skills/mingli-chart-reading) | 用自带的离线脚本排八字、紫微、西洋星盘、七政四余、黄历和天象，再照盘解读。构建自 ChroniQ 的 chroniq-core |

## 安装

### `skills` CLI（任何 agent）

```bash
# 全部
npx skills add RedCarpG/redcarpg-skills
# 只装一个
npx skills add RedCarpG/redcarpg-skills -s ui-verification
# 钉在某个发布版本
npx skills add RedCarpG/redcarpg-skills/tree/ui-verification-v2.0.0/skills/ui-verification
```

### Claude Code 插件市场

```bash
/plugin marketplace add RedCarpG/redcarpg-skills
/plugin install frontend-skills@redcarpg-skills
```

| 插件包 | 包含 |
|---|---|
| `frontend-skills` | `ui-verification`、`anim-capture` |
| `avatar-skills` | `anim-live2d-vrm`、`anim-vrm-convert` |
| `ai-app-skills` | `ai-tool-safety`、`audio-tts-zh`、`dev-tauri-sidecar` |
| `mingli-skills` | `mingli-chart-reading` |
| `workflow-skills` | `dev-multi-session` |

### 手动

把 `skills/<name>/` 整个文件夹复制到 agent 扫描的目录：Claude Code 是 `~/.claude/skills/`（所有项目可用）或项目里的 `.claude/skills/`。

## 版本和发布

skill 每周发布一次。每个 skill 各有版本号（见它的 `manifest.json`），发布时打 tag `<name>-v<version>`，上面「钉在某个发布版本」的例子就指向这样的 tag。固定版本要用已经存在的 tag，把示例里的版本号换成实际发布的版本。

### 2026-12-22 改名

skill 名字统一成 `<类>-<对象>`，八个 skill 从 2.0.0 起用新名字，旧名字的 tag 都还在。更新时卸掉旧名字、装新名字：

| 旧名 | 新名 |
|---|---|
| `ai-assistant-tool-safety` | `ai-tool-safety` |
| `animation-capture` | `anim-capture` |
| `chinese-tts` | `audio-tts-zh` |
| `frontend-verification` | `ui-verification` |
| `live2d-vrm-animation` | `anim-live2d-vrm` |
| `multi-session-dev` | `dev-multi-session` |
| `tauri-sidecar-desktop` | `dev-tauri-sidecar` |
| `vrm-model-conversion` | `anim-vrm-convert` |

`immersive-cultural-ui` 已撤下，最后一版是 `immersive-cultural-ui-v1.1.0`。

## 仓库结构

```text
skills/<name>/
├── SKILL.md        给 agent 读：什么时候用、怎么做；末尾是「来源与维护」
├── README.md       给人读
├── manifest.json   版本号、简介
├── scripts/        能直接跑的脚本
├── references/     agent 按需读的长文档
├── assets/         模板、探针页
└── evals/          测试用例和评分标准
```

`node scripts/validate.mjs` 检查每个 skill 的 frontmatter、manifest、插件包，并扫描本机路径和密钥。CI 在每个 PR 上都会跑这个检查。

## License

[MIT](./LICENSE) © RedCarpG。`mingli-chart-reading` 打包了 chroniq-core（MIT，见它的 [LICENSE](./skills/mingli-chart-reading/LICENSE)）和 7 个 MIT 开源库，见它的 [THIRD_PARTY_NOTICES.md](./skills/mingli-chart-reading/THIRD_PARTY_NOTICES.md)。
