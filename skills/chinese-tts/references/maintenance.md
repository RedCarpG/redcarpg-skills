# 来源与维护（完整版）

SKILL.md 末尾是精简版，新的更新记录加在那里；这里是完整的来源文件、改法和更早的更新记录。

## 来源

Cirra（AI 桌宠，[RedCarpG/cirra-deskpet](https://github.com/RedCarpG/cirra-deskpet)）和它的语音服务 cirra-voice，2026-10 至 2026-11。

- 代码：`sidecar/src/tts/speech/`（`numbers.ts`、`units.ts`、`links.ts`、`filter.ts`、`overrides.ts`、`speech.test.ts`）、`sidecar/src/tts/splitter.ts`、`sidecar/src/tts/pronunciations.ts`。
- 文档：`docs/speech.md`、`docs/speech-tn.md`（119 句三方对照）、`docs/tts.md`、`docs/voices.md`、`docs/voice-chat.md`、`docs/voice-chat-2.md`、`docs/voice-install.md`、`docs/perf-checkup.md`。
- 经验：私人 repo 的 [`lessons/chinese-tts.md`](https://github.com/RedCarpG/redcarpg-skills-private/blob/main/lessons/chinese-tts.md)。

`references/golden-cases.json` 是 2026-11-10 从 Cirra 的 `speech.test.ts` 用脚本抽出来的（`readNumbers` 那组和「流式」那组的 `[原文, 念法]`），两边不会自动同步。

## 怎么改

- 在私人仓改（源头和副本见 SKILL.md）。先看 `lessons/chinese-tts.md` 有没有新条目可以收进来。
- **Cirra 的 TN 规则有变化时同步用例：**
  ```bash
  node scripts/diff-cases.mjs <cirra-deskpet>/sidecar/src/tts/speech/speech.test.ts
  ```
  它按原文对齐，列出「只在测试里」「只在用例里」「念法不同」三类（忽略空白和常见标点）。挑要的补进 `golden-cases.json`（写上 `group`），念法不同的确认后改用例。已知噪音（2026-11-30 对 Cirra 实跑：抽到 156 对，只在测试里 20、只在用例里 3、念法不同 0，全是下面这些）：`readInt` 那组（纯数字）没收进用例；`toEqual([...])` 里的两段切句结果也会被当成一对；流式用例在测试里写成 `stream("…")`、抽不到，会出现在「只在用例里」；带 `note`、链接改成 `owner/my-app` 的几条是故意不一样。然后用 Cirra 编好的 `sidecar/dist/tts/` 接一个适配模块跑 `check-tn.mjs`，应该全过。
- 引擎的数字（延迟、实时率、显存）是 2026-10 在一台 8 GB 显存、CPU 没有 VNNI 的电脑上量的，换了硬件要重新量。

## 更早的更新记录

- 2026-11-12 · 1.0.0，搬进 redcarpg-skills 公开发布。改掉本机绝对路径，来源项目写成链接；内容不变。
- 2026-11-10 · Cirra · 初版：流程和顺序、流式边界、规则速查和细则、念错排查、引擎工程；139 条对照用例和 `check-tn.mjs`（用 Cirra 的实现跑过，全过）；`evals/` 里两个测试提示。
