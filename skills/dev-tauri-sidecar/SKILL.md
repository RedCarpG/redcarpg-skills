---
name: dev-tauri-sidecar
description: 做「桌面壳 + 网页前端 + 后台进程（sidecar）」的桌面应用（Tauri 2 + Node 为主，Electron 也适用）：透明窗口鼠标穿透、三方约定和架构测试、NDJSON 管道、JSON 原子写入和数据迁移、进程级和打包测试、插件宿主。问到 externalBin、set_ignore_cursor_events、sidecar 改了不生效时用。Also for Tauri/Electron apps with a Node sidecar.
---

# Tauri + sidecar 桌面应用

这个 skill 来自一个天天在用的 Windows 桌宠（见文末「来源与维护」）：Tauri 2 的 Rust 壳，Vite/TS/PixiJS 前端，Node sidecar 跑 AI 和数据，插件放在另一个仓库。下面的做法都实现过、测过，或者在真机上踩过。

一句话原则：**约定只放一份，能用工具卡的都卡住。** 只改一边的话编译都能过，用的时候才坏。规则不写成「大家注意」，写成 CI 会红的测试，红的那条告诉人为什么、怎么改。

## 结构

```
 前端窗口（浏览器里跑）
   │ ① IPC 命令（ipc.ts 包一层 → Rust 命令）   ② 事件（Rust → 窗口、窗口 ↔ 窗口）
 Rust 壳：窗口、托盘、鼠标穿透、读系统、转发
   │ ③ 一行一个 JSON（stdin / stdout），Rust 只按 type 转发，不解析业务字段
 sidecar（Node）：AI、通知、数据
   │ ④ 本机 HTTP 端口（只绑 127.0.0.1，带 token）← 外部程序的 hook
 外部服务
```

前端和 sidecar 共用的消息类型、设置描述、常量放在一个**纯 TS 文件夹**（例如 `sidecar/src/shared/`）：不引 Node、不引包，两边都直接 import。Rust 那边没法共用的，用测试把两边读出来对比。

## 什么时候读哪里

| 要做的事 | 读 |
|---|---|
| 新项目定结构、加架构测试和 lint、开工清单 | `references/architecture-rules.md`，再看 `references/testing.md` 第 1 节 |
| 查一个已有项目的接线 | `node scripts/check-wiring.mjs <项目根>`：「有问题」是确定的错，「要人看」对着项目的名单判断 |
| 写新功能（文件夹怎么分、接线怎么写、修接线 bug） | `references/architecture-rules.md` 第 2 节 |
| 透明窗口要点得穿、角色身上要点得到 | `references/click-through.md`，代码在 `references/code/` |
| 存数据文件、坏了 / 新版本 / 读不了怎么办、下架存档里的东西、从旧位置搬数据 | `references/storage.md`，代码在 `references/code/` |
| 写进程级测试、测打包后的版本 | `references/testing.md` |
| 做插件系统、把内置功能搬成插件 | `references/plugin-host.md` |
| 碰到怪事：sidecar 改了不生效、两边卡死、菜单闪、自动播放没声音 | `references/pitfalls.md` |

**硬规则**七条连同理由和破例的办法，在 `references/architecture-rules.md` 第 1 节，动手写代码前先看。

## 来源与维护

- **来源：** Cirra（AI 桌宠，[RedCarpG/cirra-deskpet](https://github.com/RedCarpG/cirra-deskpet)），2026-10 至 2026-11。
  - 代码：`scripts/architecture.test.ts`、`eslint.config.js`、`src-tauri/src/click_through.rs`、`src-tauri/src/sidecar.rs`、`src/pet/hit-mask.ts`、`sidecar/src/core/json-store.ts`、`sidecar/src/core/write-file.ts`、`sidecar/src/core/data-dir.ts`、`sidecar/src/e2e/harness.ts`、`scripts/stage-release.mjs`、`sidecar/src/plugins/`、`sidecar/src/shared/plugin-api.ts`。
  - 文档：`docs/architecture.md`、`docs/storage-files.md`、`docs/data-dir.md`、`docs/testing.md`、`docs/release-build.md`、`docs/plugins.md`、`docs/custom-menu.md`、`docs/debug-mode.md`、`docs/characters.md`。
  - 经验：私人 repo 的 [`lessons/tauri-sidecar-desktop.md`](https://github.com/RedCarpG/redcarpg-skills-private/blob/main/lessons/tauri-sidecar-desktop.md)、`lessons/plugin-host-design.md`、`lessons/windows-dev-pitfalls.md`。
- **源头：** 开发源在 [RedCarpG/redcarpg-skills-private](https://github.com/RedCarpG/redcarpg-skills-private) 的 `skills/dev-tauri-sidecar/`，每周发版到 [RedCarpG/redcarpg-skills](https://github.com/RedCarpG/redcarpg-skills) 的同名目录。各 agent 的 skills 目录里是 bootstrap 建的链接，公开仓和 claude.ai 上的是发布出来的副本，都不要直接改。`references/code/` 里的代码是从 Cirra 改写成不依赖 Cirra 的版本，两边不会自动同步。
- **怎么改：**
  - 在私人仓 `skills/dev-tauri-sidecar/` 改，直接推 `main`（见私人仓 `AGENTS.md`）；发版时由维护会话升 `manifest.json` 版本、发到公开仓。先看上面三个 lessons 文件有没有新条目可以收进来。
  - 改了 `references/code/` 里的 TS 文件，至少用 `npx tsc --noEmit --strict` 过一遍。
  - 改了 `scripts/check-wiring.mjs`，对 Cirra（cirra-deskpet）跑应全「通过」、行数那项只列它架构测试名单里的文件；对一个故意改坏的小样例跑五项都要报。
  - Tauri 大版本升级后，对一遍 `set_ignore_cursor_events`、capabilities、sidecar 的写法。
  - 某条做法在别的项目上被推翻了，就改掉它，并在更新记录里写明。
- **更新记录：**（更早的记录见 `references/maintenance.md`）
  - 2026-12-22 · 发 2.0.0，按 skill 命名规范改名（只改名，旧 tag 留着） · 改名 `tauri-sidecar-desktop` → `dev-tauri-sidecar`
  - 2026-12-18 · 用户（排查口语化和人设字眼） · 插件状态「出错了」改「出错」；「在她身上画框」改「在角色身上画框」，storage 的出处去掉卡名「她话少」（通用 skill 不带某个产品的人设）
  - 2026-11-30 · skill 管理会话（移植 11-20 云端分支） · 新 `scripts/check-wiring.mjs`（查命令四处对齐、eslint 规则、shared 纯不纯、端口绑定、文件行数；行数不算测试文件），开工清单标出它能查的项并改成指向各篇；硬规则只在 `architecture-rules.md` 写一份
  - 2026-11-30 · Cirra（云端管理会话） · `references/testing.md` 第 2 节：进程级测试只在出过事的平台（Windows）串行、别的平台并行；产品里写死的等待做成测试能调的环境变量或构造参数，不用假时钟（cirra-deskpet PR #117、#118、#119）
  - 2026-11-29 · 棋枰（云端管理会话） · `references/storage.md` 第 3 节：新版本写的、读不了的文件不当坏文件（不挪走、这一回不存），索引读不出来从数据文件重建；新第 4 节「下架存档里已有的东西」；`references/code/json-store.ts` 加 `version` 选项和读不了时先不存（`tsc --strict` 过了，跑过新版本、坏文件两种情况）
