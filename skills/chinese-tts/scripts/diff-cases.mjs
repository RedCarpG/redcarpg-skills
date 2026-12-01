#!/usr/bin/env node
// 对照用例和来源测试比一比：来源项目的 TN 规则变了以后，看 golden-cases.json 要补哪些、哪些已经过时。
//
// 用法：
//   node diff-cases.mjs <speech.test.ts> [更多测试文件…] [--cases ../references/golden-cases.json] [--json]
//   node diff-cases.mjs --help
//
// 做什么：从测试文件里抽出所有 ["原文", "念法"] 这种两个双引号字符串的数组（readNumbers 那组、流式那组都是这样写的），
// 和 golden-cases.json 的 whole、stream 比，按原文对齐，打出三类：
//   只在测试里   —— 新加的用例，挑要的补进 golden-cases.json（补时写上 group）；
//   只在用例里   —— 测试里删了或改了原文；带 note 的、改过链接的是故意不一样，看一眼就行；
//   念法不同     —— 原文一样、念法变了：规则改了，确认后改用例。
// 比较念法时和 check-tn.mjs 一样忽略空白和常见标点。只读，不改任何文件。
// 退出码：没有差别 0，有差别 1，用法错 2。
//
// 抽不到的写法：单引号、模板字符串、跨行的数组、字符串里有转义引号以外的转义。抽到的条数会打出来，和测试文件对一下。

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 17).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(args.length === 0 ? 2 : 0);
}
const here = dirname(fileURLToPath(import.meta.url));
let casesPath = resolve(here, "../references/golden-cases.json");
const files = [];
let asJson = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--cases") casesPath = resolve(args[++i]);
  else if (args[i] === "--json") asJson = true;
  else files.push(args[i]);
}

const squash = (s) => String(s).replace(/[\s，。、！？,.!?]/g, "");
const str = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const pairRe = new RegExp(String.raw`\[\s*${str}\s*,\s*${str}\s*\]`, "g");
const unescape = (s) => JSON.parse(`"${s}"`);

const fromTests = new Map();
for (const f of files) {
  const text = readFileSync(f, "utf8");
  let n = 0;
  for (const m of text.matchAll(pairRe)) {
    fromTests.set(unescape(m[1]), unescape(m[2]));
    n++;
  }
  if (!asJson) console.log(`${f}：抽到 ${n} 对`);
}

const cases = JSON.parse(readFileSync(casesPath, "utf8"));
// 同一句原文可能 whole、stream 各有一条，用列表不用 Map，免得少算
const golden = [];
for (const kind of ["whole", "stream"]) for (const c of cases[kind] ?? []) golden.push({ ...c, kind });
const goldenIns = new Set(golden.map((c) => c.in));

const onlyTests = [...fromTests].filter(([k]) => !goldenIns.has(k)).map(([input, out]) => ({ in: input, out }));
const onlyGolden = golden.filter((c) => !fromTests.has(c.in));
const changed = golden
  .filter((c) => fromTests.has(c.in) && squash(fromTests.get(c.in)) !== squash(c.out))
  .map((c) => ({ in: c.in, kind: c.kind, golden: c.out, test: fromTests.get(c.in) }));

if (asJson) {
  console.log(JSON.stringify({ onlyTests, onlyGolden, changed }, null, 1));
} else {
  console.log(`用例 ${golden.length} 条（${casesPath}）`);
  console.log(`\n只在测试里（${onlyTests.length}）：`);
  for (const c of onlyTests) console.log(`  ${c.in} → ${c.out}`);
  console.log(`\n只在用例里（${onlyGolden.length}）：`);
  for (const c of onlyGolden) console.log(`  [${c.kind}${c.group ? "·" + c.group : ""}] ${c.in} → ${c.out}${c.note ? "  （note）" : ""}`);
  console.log(`\n念法不同（${changed.length}）：`);
  for (const c of changed) console.log(`  ${c.in}\n    用例：${c.golden}\n    测试：${c.test}`);
}
process.exit(onlyTests.length + onlyGolden.length + changed.length ? 1 : 0);
