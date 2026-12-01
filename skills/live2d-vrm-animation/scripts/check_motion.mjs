#!/usr/bin/env node
// check_motion.mjs — 按 references/ai-motion.md 的校验规则检查 AI 回的动作 / 表情 JSON。不用依赖，只读。
//
// 用法：
//   node check_motion.mjs out.json --kind live2d [--model 角色.model3.json | --params params.json]
//   node check_motion.mjs out.json --kind vrm [--moods happy,sleepy] [--shapes flat,relaxed,fist] [--targets mouth,chin]
//   node check_motion.mjs --help
//
// out.json：AI 回的一个 JSON
//   动作 { "kind"?: "motion", "duration": 秒, "curves": { "<参数或 骨头.轴>": [[t, v], …] }, "face"?, "hands"?, "reach"? }
//   表情 { "kind": "expression", "params": { "<参数>": 目标值 } }（≤ 40 个，只有 Live2D）
//   做不到 { "unsupported": true, "reason": "…" }：打出原因、退出码 3（这种不重试，直接告诉用户）
//   也接受 { "<名字>": 动作, … } 一整包，逐个查。
// --model（Live2D）：从 model3.json 找 cdi3（有哪些参数）和 physics3（哪些是物理输出、该改写哪个输入）。不知道范围，不查超范围。
// --params（Live2D）：{ "<参数>": { "min", "max", "default", "physicsOutput"?: true, "input"?: "该写的输入" } }，
//   或工作台发给 AI 的目录 { "params": [{ id, min, max, default }], "blocked": [{ id, to? }] }。两个都不给只查结构。
// --moods / --shapes / --targets（VRM）：列给 AI 的状态名、手型、手要碰的目标；不给就不查名字。
//
// 规则（数字和 ai-motion.md 一致）：
//   共同   duration 0.2–20 秒；曲线 1–24 条；每条 ≤ 60 帧；相邻关键帧 ≥ 0.05 秒、时间递增、都在 0–duration
//   Live2D 参数存在；物理输出不能写（提示改写哪个输入）；超范围会被截断（NOTE）；首末帧不是默认值会被补（NOTE）
//   VRM    face.mood 在列表里；face.beats ≤ 12 个，表情是 VRM 标准表情，权重 0–1，同一表情两点隔 ≥ 0.05 秒，
//          blink ≥ 0.8 一段最长 2 秒，每个表情最后不是 0 的会补 0（NOTE）；hands 只有 left、right，每只手 1–12 个点；
//          reach 最多 4 个，hand 是 left / right，0 ≤ from < until ≤ duration
// 输出：ERROR（要发回给 AI 重试，可原样拼进「请修正」的回复）和 NOTE（程序会自己补或截断）。有 ERROR 退出码 1。

import { readFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
if (!argv.length || argv.includes('-h') || argv.includes('--help')) {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split(/\r?\n/).slice(1);
  console.log(lines.slice(0, lines.findIndex(l => !l.startsWith('//'))).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(argv.length ? 0 : 2);
}
const opt = { kind: 'vrm' };
const pos = [];
for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? (opt[argv[i].slice(2)] = argv[++i]) : pos.push(argv[i]);
if (!['vrm', 'live2d'].includes(opt.kind)) { console.error('--kind 只能是 vrm 或 live2d'); process.exit(2); }
const readJson = f => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''));
const list = s => (s ? s.split(',').map(x => x.trim()).filter(Boolean) : null);
const num = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// 参数表：{ id: { min?, max?, default?, physicsOutput?, input? } }
function loadParams() {
  if (opt.params) {
    const raw = readJson(opt.params);
    if (!Array.isArray(raw.params)) return raw;
    const out = {};
    for (const p of raw.params) out[p.id] = p;
    for (const b of raw.blocked ?? []) out[b.id] = { physicsOutput: true, input: b.to };
    return out;
  }
  if (!opt.model) return null;
  let file = opt.model;
  if (statSync(file).isDirectory()) file = join(file, readdirSync(file).find(f => f.endsWith('.model3.json')) ?? '');
  const refs = readJson(file).FileReferences ?? {};
  const out = {};
  if (refs.DisplayInfo) for (const p of readJson(join(dirname(file), refs.DisplayInfo)).Parameters ?? []) out[p.Id] = { name: p.Name };
  if (refs.Physics) for (const s of readJson(join(dirname(file), refs.Physics)).PhysicsSettings ?? []) {
    const top = [...(s.Input ?? [])].sort((a, b) => (b.Weight ?? 0) - (a.Weight ?? 0))[0]?.Source?.Id;
    for (const o of s.Output ?? []) out[o.Destination.Id] = { ...out[o.Destination.Id], physicsOutput: true, input: top };
  }
  if (!refs.DisplayInfo) console.log('NOTE  model3.json 没有 DisplayInfo（cdi3），不查参数存不存在');
  return refs.DisplayInfo ? out : Object.fromEntries(Object.entries(out).filter(([, p]) => p.physicsOutput));
}
const params = opt.kind === 'live2d' ? loadParams() : null;
const strictNames = !!(opt.params || (opt.model && params && Object.values(params).some(p => !p.physicsOutput)));

const PRESETS = ['aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'blinkLeft', 'blinkRight', 'happy', 'angry', 'sad', 'relaxed', 'surprised'];
const moods = list(opt.moods), shapes = list(opt.shapes), targets = list(opt.targets);

function checkParam(name, E) {
  if (!params) return null;
  const p = params[name];
  if (p?.physicsOutput) { E(`${name} 是物理的输出，写了会被盖掉${p.input ? `，要动它写 ${p.input}` : '，不能写'}`); return false; }
  if (!p) { if (strictNames) { E(`${name}：模型没有这个参数`); return false; } return null; }
  return p;
}

function check(m) {
  const errors = [], notes = [];
  const E = s => errors.push(s), N = s => notes.push(s);
  if (!isObj(m)) return { errors: ['要回一个 JSON 对象'], notes, curves: 0 };
  if (m.unsupported) return { unsupported: typeof m.reason === 'string' ? m.reason : typeof m.unsupported === 'string' ? m.unsupported : '（没写原因）' };

  if (m.kind === 'expression') {
    if (!isObj(m.params) || !Object.keys(m.params).length) E('"params" 要是 { 参数: 目标值 }，至少一个');
    else {
      const ids = Object.keys(m.params);
      if (ids.length > 40) E(`"params" 最多 40 个，现在 ${ids.length} 个`);
      for (const id of ids) {
        const v = m.params[id];
        if (!num(v)) { E(`${id} 的值要是有限的数字`); continue; }
        const p = checkParam(id, E);
        if (p && ((num(p.min) && v < p.min) || (num(p.max) && v > p.max))) N(`${id}：${v} 超出 ${p.min}–${p.max}，会被截断`);
      }
    }
    return { errors, notes, curves: 0 };
  }

  const dur = m.duration;
  if (!num(dur) || dur < 0.2 || dur > 20) E(`duration 要在 0.2–20 秒之间，现在是 ${dur}`);
  const D = num(dur) ? dur : Infinity;
  const curves = isObj(m.curves) ? m.curves : (E('缺少 curves 对象：{ 参数: [[秒, 值], …] }'), {});
  const names = Object.keys(curves);
  if (isObj(m.curves) && !names.length) E('curves 至少要有一条');
  if (names.length > 24) E(`曲线最多 24 条，现在 ${names.length} 条`);
  for (const name of names) {
    const pts = curves[name];
    if (!Array.isArray(pts) || !pts.length || !pts.every(p => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]))) { E(`${name}：要写成 [[时间, 值], …]`); continue; }
    if (pts.length > 60) E(`${name}：每条最多 60 帧，现在 ${pts.length}`);
    for (let i = 0; i < pts.length; i++) {
      const t = pts[i][0];
      if (t < 0 || t > D + 1e-9) E(`${name}：第 ${i + 1} 帧时间 ${t} 不在 0–${dur}`);
      if (i && t - pts[i - 1][0] < 0.05 - 1e-9) E(`${name}：第 ${i} 和第 ${i + 1} 帧隔 ${(t - pts[i - 1][0]).toFixed(3)} 秒，要 ≥ 0.05 且递增`);
    }
    if (opt.kind === 'live2d') {
      const p = checkParam(name, E);
      if (!p) continue;
      const out = pts.filter(([, v]) => (num(p.min) && v < p.min) || (num(p.max) && v > p.max));
      if (out.length) N(`${name}：${out.length} 个值超出 ${p.min}–${p.max}，会被截断`);
      if (num(p.default) && (pts[0][1] !== p.default || pts.at(-1)[1] !== p.default)) N(`${name}：首帧或末帧不是默认值 ${p.default}，会自动补成默认姿势`);
    }
  }

  if (m.face !== undefined) {
    if (!isObj(m.face)) E('face 要是 { mood?, beats? }');
    else {
      if (m.face.mood !== undefined && moods && !moods.includes(m.face.mood)) E(`face.mood「${m.face.mood}」不在给你的状态里：${moods.join('、')}`);
      const beats = m.face.beats ?? [];
      if (!Array.isArray(beats)) E('face.beats 要是 [[秒, 表情, 权重], …]');
      else {
        if (beats.length > 12) E(`face.beats 最多 12 个，现在 ${beats.length}`);
        const byExp = {};
        for (const b of beats) {
          if (!Array.isArray(b) || b.length !== 3 || !num(b[0]) || typeof b[1] !== 'string' || !num(b[2])) { E(`face.beats 每项写成 [时间, 表情, 权重]：${JSON.stringify(b)}`); continue; }
          const [t, ex, w] = b;
          if (!PRESETS.includes(ex)) { E(`face.beats：表情只能是 ${PRESETS.join('、')}（「${ex}」不行）`); continue; }
          if (w < 0 || w > 1) N(`face.beats：${ex} 权重 ${w} 会截到 0–1`);
          if (t < 0 || t > D + 1e-9) E(`face.beats：${ex} 的时间 ${t} 不在 0–${dur}`);
          (byExp[ex] ??= []).push([t, Math.min(1, Math.max(0, w))]);
        }
        for (const [ex, pts] of Object.entries(byExp)) {
          pts.sort((a, b) => a[0] - b[0]);
          for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] < 0.05 - 1e-9) E(`face.beats：${ex} 两点隔 ${(pts[i][0] - pts[i - 1][0]).toFixed(3)} 秒，要 ≥ 0.05`);
          if (pts.at(-1)[1] !== 0) N(`face.beats：${ex} 最后不是 0，会补一个 0`);
          if (ex === 'blink') {
            let start = null;
            for (const [t, w] of pts) {
              if (w >= 0.8) start ??= t;
              else if (start != null) { if (t - start > 2 + 1e-9) E(`face.beats：blink ≥ 0.8 从 ${start} 到 ${t} 秒，一段最长 2 秒`); start = null; }
            }
            if (start != null && pts.at(-1)[0] - start > 2 + 1e-9) E(`face.beats：blink ≥ 0.8 从 ${start} 秒起没睁开，一段最长 2 秒`);
          }
        }
      }
    }
  }
  if (m.hands !== undefined) {
    if (!isObj(m.hands)) E('hands 要是 { left?: [[秒, 手型], …], right?: … }');
    else for (const [hand, pts] of Object.entries(m.hands)) {
      if (!['left', 'right'].includes(hand)) { E(`hands：只能是 left、right，不能是「${hand}」`); continue; }
      if (!Array.isArray(pts) || pts.length < 1 || pts.length > 12) E(`hands.${hand}：要 1–12 个点`);
      for (const p of Array.isArray(pts) ? pts : []) {
        if (!Array.isArray(p) || p.length !== 2 || !num(p[0]) || typeof p[1] !== 'string') { E(`hands.${hand} 每项写成 [时间, 手型]：${JSON.stringify(p)}`); continue; }
        if (shapes && !shapes.includes(p[1])) E(`hands.${hand}：手型「${p[1]}」不在给你的手型里：${shapes.join('、')}`);
        if (p[0] < 0 || p[0] > D + 1e-9) E(`hands.${hand}：时间 ${p[0]} 不在 0–${dur}`);
      }
    }
  }
  if (m.reach !== undefined) {
    if (!Array.isArray(m.reach)) E('reach 要是 [{ hand, to, from, until }, …]');
    else {
      if (m.reach.length > 4) E(`reach 最多 4 个，现在 ${m.reach.length}`);
      for (const r of m.reach) {
        const o = isObj(r) ? r : {};
        if (!['left', 'right'].includes(o.hand)) E(`reach：hand 只能是 left、right，现在是「${o.hand}」`);
        if (targets && !targets.includes(o.to)) E(`reach：to「${o.to}」不在给你的目标里：${targets.join('、')}`);
        if (!num(o.from) || !num(o.until) || !(o.from < o.until) || o.from < 0 || o.until > D + 1e-9) E(`reach：要 0 ≤ from < until ≤ ${dur}，现在 from ${o.from}、until ${o.until}`);
      }
    }
  }
  return { errors, notes, curves: names.length };
}

if (!pos[0]) { console.error('要给一个 JSON 文件'); process.exit(2); }
const input = readJson(pos[0]);
const single = !isObj(input) || 'curves' in input || 'duration' in input || 'kind' in input || 'unsupported' in input || 'params' in input;
const items = single ? [[null, input]] : Object.entries(input);
let errCount = 0, unsupported = 0;
for (const [label, m] of items) {
  const r = check(m);
  const tag = label ? `[${label}] ` : '';
  if (r.unsupported !== undefined) { console.log(`${tag}unsupported：${r.unsupported}（不重试，直接告诉用户）`); unsupported++; continue; }
  for (const e of r.errors) console.log(`${tag}ERROR ${e}`);
  for (const n of r.notes) console.log(`${tag}NOTE  ${n}`);
  console.log(`${tag}${r.curves} 条曲线，${r.errors.length} 个错误，${r.notes.length} 个提示`);
  errCount += r.errors.length;
}
process.exit(errCount ? 1 : unsupported === items.length ? 3 : 0);
