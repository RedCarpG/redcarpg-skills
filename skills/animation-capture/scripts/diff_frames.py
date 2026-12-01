#!/usr/bin/env python3
"""逐帧比两组 PNG（record.mjs 录的两个文件夹）：同一变体录两次应逐字节相同，两个变体应该只在要比的地方不同。

用法：
  python diff_frames.py frames-run1/开 frames-run2/开            # 复现性：期望全部相同
  python diff_frames.py frames/关 frames/开 --first-same          # 变体：期望第 0 帧相同（起点对齐）
  python diff_frames.py A B --tolerance 2                         # 每个通道差 ≤2 的像素不算不同
  python diff_frames.py --help

按文件名配对（0000.png、0001.png…），打出：帧数、相同的帧数、第一处不同的帧，以及每个不同帧的不同像素数和外接框
（x0,y0–x1,y1），帮你确认「不同」只出现在该不同的那块。
退出码：默认要求全部相同；加 --first-same 时只要求第 0 帧相同；不满足就 1。只要 Pillow（make_gif.py 已经在用）。
"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageChops


def main():
    ap = argparse.ArgumentParser(description="逐帧比两组 PNG", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("a")
    ap.add_argument("b")
    ap.add_argument("--tolerance", type=int, default=0, help="每个通道差不超过它的像素当作相同（默认 0：逐字节）")
    ap.add_argument("--first-same", action="store_true", help="只要求第 0 帧相同（比两个变体时用）")
    ap.add_argument("--show", type=int, default=10, help="最多列出几个不同的帧（默认 10）")
    a = ap.parse_args()
    for stream in (sys.stdout, sys.stderr):  # Windows 控制台默认 GBK，中文会乱码
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    fa = {p.name: p for p in sorted(Path(a.a).glob("*.png"))}
    fb = {p.name: p for p in sorted(Path(a.b).glob("*.png"))}
    names = sorted(set(fa) & set(fb))
    if not names:
        sys.exit("两边没有同名的 PNG")
    if set(fa) ^ set(fb):
        print(f"帧数不同：{a.a} {len(fa)}，{a.b} {len(fb)}；只比共同的 {len(names)} 帧")

    same, diffs = 0, []
    for n in names:
        ia, ib = Image.open(fa[n]).convert("RGBA"), Image.open(fb[n]).convert("RGBA")
        if ia.size != ib.size:
            diffs.append((n, f"尺寸不同 {ia.size} vs {ib.size}"))
            continue
        r, g, b, al = ImageChops.difference(ia, ib).split()
        d = ImageChops.lighter(ImageChops.lighter(r, g), ImageChops.lighter(b, al))  # 每个像素四个通道里差得最多的
        mask = d.point(lambda v: 255 if v > a.tolerance else 0)
        box = mask.getbbox()
        if box is None:
            same += 1
        else:
            count = mask.histogram()[255]
            diffs.append((n, f"{count} 像素不同，范围 {box[0]},{box[1]}–{box[2]},{box[3]}"))

    print(f"{len(names)} 帧，相同 {same}，不同 {len(diffs)}" + (f"（容差 {a.tolerance}）" if a.tolerance else ""))
    for n, msg in diffs[: a.show]:
        print(f"  {n}: {msg}")
    if len(diffs) > a.show:
        print(f"  …还有 {len(diffs) - a.show} 帧")
    first_ok = names[0] not in {n for n, _ in diffs}
    if a.first_same:
        print("第 0 帧" + ("相同" if first_ok else "不同：两个变体起点没对齐（看 --ready / --wait）"))
        sys.exit(0 if first_ok else 1)
    sys.exit(0 if not diffs else 1)


if __name__ == "__main__":
    main()
