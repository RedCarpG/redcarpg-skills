#!/usr/bin/env python3
"""读 record.mjs --clock hook 存下的 trace.json，按列算最小、最大、首帧、末帧，几个变体并排比。

用法：
  python trace_stats.py frames/关/trace.json frames/开/trace.json
  python trace_stats.py frames                     # 帧的根目录：自动找 <变体>/trace.json
  python trace_stats.py frames --cols knee,shoulder --expect "knee<2" --expect "footSlide<0.001"
  python trace_stats.py --help

trace.json 是一行一帧的数组：[{"t": 0, "knee": 1.2, ...}, ...]，只统计数值列。
--expect "列<数" / "列>数" / "列~数"：对每个变体检查这一列的「最大值<数」「最小值>数」「末帧 |值|<数」（停下以后回到 0）。
有一条 expect 不满足就退出码 1，方便在改动前后各跑一遍。只用 Python 标准库。
"""
import argparse
import json
import re
import sys
from pathlib import Path


def load(path):
    rows = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(rows, dict) and "trace" in rows:
        rows = rows["trace"]
    if not isinstance(rows, list) or not rows:
        sys.exit(f"{path}：不是非空的数组")
    return rows


def stats(rows, cols):
    out = {}
    for c in cols:
        vals = [r.get(c) for r in rows]
        nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
        if not nums:
            continue
        out[c] = {"min": min(nums), "max": max(nums), "first": nums[0], "last": nums[-1], "n": len(nums)}
    return out


def main():
    ap = argparse.ArgumentParser(description="trace.json 逐列统计，几个变体并排比", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("paths", nargs="+", help="trace.json 文件，或 record.mjs 的输出根目录")
    ap.add_argument("--cols", help="只看这几列，逗号分隔")
    ap.add_argument("--expect", action="append", default=[], help='如 "knee<2"、"hip>-5"、"lift~0.01"')
    a = ap.parse_args()
    for stream in (sys.stdout, sys.stderr):  # Windows 控制台默认 GBK，中文会乱码
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    files = []
    for p in map(Path, a.paths):
        if p.is_dir():
            files += sorted(p.glob("*/trace.json"))
        else:
            files.append(p)
    if not files:
        sys.exit("没找到 trace.json")

    variants = {}
    for f in files:
        name = f.parent.name if f.name == "trace.json" else f.stem
        rows = load(f)
        cols = a.cols.split(",") if a.cols else [k for k in rows[0] if k != "t"]
        variants[name] = (stats(rows, cols), len(rows))

    allcols = []
    for st, _ in variants.values():
        allcols += [c for c in st if c not in allcols]
    print("变体帧数：" + "，".join(f"{k} {n}" for k, (_, n) in variants.items()))
    head = f"{'列':<16}" + "".join(f"{k:>40}" for k in variants)
    print(head)
    print(f"{'':<16}" + "".join(f"{'min / max / first / last':>40}" for _ in variants))
    for c in allcols:
        line = f"{c:<16}"
        for st, _ in variants.values():
            s = st.get(c)
            line += f"{'—':>40}" if not s else f" {s['min']:>9.4g} {s['max']:>9.4g} {s['first']:>9.4g} {s['last']:>9.4g}"
        print(line)

    bad = 0
    for e in a.expect:
        m = re.fullmatch(r"\s*([\w.$-]+)\s*([<>~])\s*(-?[\d.eE+-]+)\s*", e)
        if not m:
            sys.exit(f"看不懂 --expect {e!r}")
        col, op, lim = m.group(1), m.group(2), float(m.group(3))
        for name, (st, _) in variants.items():
            s = st.get(col)
            if not s:
                print(f"? {name}: 没有列 {col}")
                bad += 1
                continue
            ok = s["max"] < lim if op == "<" else s["min"] > lim if op == ">" else abs(s["last"]) < lim
            what = {"<": f"max {s['max']:.4g}", ">": f"min {s['min']:.4g}", "~": f"last {s['last']:.4g}"}[op]
            print(f"{'PASS' if ok else 'FAIL'} {name}: {col} {op} {lim:g}（{what}）")
            bad += not ok
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
