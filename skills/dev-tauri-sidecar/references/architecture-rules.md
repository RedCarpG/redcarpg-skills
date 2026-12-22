# 架构规则、写新功能、开工清单

原则见 SKILL.md 开头；每条规则的测试怎么写见 `testing.md` 第 1 节。

## 1. 规则（都用测试或 lint 卡住）

| 规则 | 为什么 |
|---|---|
| 前端只能从 sidecar 引 shared；shared 是纯的；sidecar 不引前端 | 前端跑在浏览器，引了别的就把 Node 代码拖进来 |
| 入口文件谁都不能引；入口只接线，行数上限写在 eslint 里，只许往下调 | 引了入口就是把一整个窗口拖进来；入口一长就没人敢拆 |
| Rust 命令四处对齐：`build.rs` 声明、`main.rs` 注册、capabilities 给了窗口、前端 `ipc.ts` 包了一层 | 少一处，编译过、运行时报「命令不存在」或「没权限」 |
| Rust 转发、接住的消息类型在协议里都有；跨语言常量值一样 | 同上 |
| 数据文件只用 `dataPath()` + `JsonStore`，不用相对源码目录的路径 | 不然数据写回源码目录，`git clean`、换 worktree 就丢 |
| TS 文件 ≤ 600 行，Rust ≤ 800 行；超了的老文件进名单，只许变短 | 文件太长一次读不完（AI 助手尤其吃亏），合并老冲突 |
| 不许没接住的 Promise、漏分支的 `switch`、应用代码里的 `any` | 没接住的 Promise 让 sidecar 整个退出（`pitfalls.md`）；新消息类型漏处理不会报错 |

**破例写在明面上：** 改测试里的名单，旁边写一句为什么。不要为了让测试过把规则改松。

## 2. 写新功能时
- 一个功能一个文件夹；入口里只接一两行。
- 算东西的（不碰 DOM、不碰文件）单独一个文件，好测；接线的写成 `wireX(deps)` 或一个类，依赖从参数传，不放模块级全局变量。
- 文件快到上限就拆，别等。
- 修「接线」类 bug（消息没转、存了没读回来），先写一个能复现的进程级测试再修。

## 3. 开工检查清单

★ 的项，已有代码时 `node scripts/check-wiring.mjs <项目根>`（skill 目录下）能查出一部分；它只看文本，代替不了项目里的架构测试。

- [ ] ★ shared 文件夹建好，前后端的消息类型都在里面；sidecar 的消息路由用联合类型 + 穷尽 `switch`。
- [ ] ★ 架构测试：`testing.md` 第 1 节那几项（引用方向、Rust 命令四处对齐、消息类型、跨语言常量、文件长度名单、数据路径）。
- [ ] ★ eslint：`no-floating-promises`、`no-misused-promises`、`switch-exhaustiveness-check`、`no-explicit-any`、入口文件 `max-lines`。
- [ ] 数据目录、每个路径能用环境变量改、原子写入、坏文件放一边：`storage.md` 第 1–3 节。
- [ ] ★ 本机端口只绑 127.0.0.1，带 token，校验 Host。
- [ ] 进程级测试 harness 和「源码目录没被写」的防线：`testing.md` 第 2 节。
- [ ] 打包到仓库外面、CI 用打包好的 node 再跑一遍：`testing.md` 第 4 节。
- [ ] 「重启后台」菜单项：`pitfalls.md` 第一条。
- [ ] 调试面板放单独小窗：`click-through.md`「调试」。
