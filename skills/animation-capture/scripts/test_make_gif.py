"""make_gif.py 的回归测试：三种合成素材，看 GIF 帧数、相同帧提示、颜色有没有保住。

用法：python test_make_gif.py（不用参数，在临时目录里跑，要 Pillow）。改了 make_gif.py 跑一次，最后一行是 PASS。
"""
import subprocess, sys, shutil, tempfile
from pathlib import Path
from PIL import Image, ImageDraw

script = Path(__file__).with_name("make_gif.py")
base = Path(tempfile.mkdtemp(prefix="make_gif_test_"))

def case(name, make, n):
    root = base / name
    shutil.rmtree(root, ignore_errors=True)
    for v in ("before", "after"):
        (root / v).mkdir(parents=True)
        for i in range(n):
            make(i).save(root / v / f"{i:03d}.png")
    out = base / f"{name}.gif"
    r = subprocess.run([sys.executable, "-I", str(script), str(root), "--out", str(out)], capture_output=True)
    if r.returncode:
        sys.exit(r.stderr.decode("utf-8", "replace"))
    try:
        stdout = r.stdout.decode("utf-8")
    except UnicodeDecodeError:  # -I 会忽略 PYTHONIOENCODING，中文 Windows 上子进程按 GBK 输出
        stdout = r.stdout.decode("gbk", "replace")
    with Image.open(out) as g:
        kept = g.n_frames
        # 每帧取左格中间一个像素，看颜色有没有保住
        cols = []
        for k in range(kept):
            g.seek(k)
            rgb = g.convert("RGB")
            cols.append(rgb.getpixel((rgb.width // 4, rgb.height // 2 + 10)))
    warned = "注意" in stdout
    print(f"{name}: 原始 {n} 帧 -> GIF {kept} 帧, 提示={warned}, 颜色={cols[:6]}")
    return kept, warned

# 1. 每帧一种不同的颜色（旧版会量化成 1 帧）
k1, w1 = case("distinct-colors", lambda i: Image.new("RGB", (60, 60), (40 + i * 50, 20, 200 - i * 40)), 4)
# 2. 有真重复帧：3 种画面共 8 帧
cols = [(255, 0, 0)] * 3 + [(0, 0, 255)] * 3 + [(0, 255, 0)] * 2
k2, w2 = case("real-duplicates", lambda i: Image.new("RGB", (60, 60), cols[i]), 8)
# 3. 颜色相同、位置在动，帧数多于 8（走抽帧分支）
def moving(i):
    im = Image.new("RGB", (120, 60), (255, 255, 255))
    ImageDraw.Draw(im).rectangle([i * 5, 20, i * 5 + 12, 34], fill=(200, 30, 30))
    return im
k3, w3 = case("moving-20", moving, 20)

ok = (k1, w1) == (4, False) and (k2, w2) == (3, True) and (k3, w3) == (20, False)
print("PASS" if ok else "FAIL")
shutil.rmtree(base, ignore_errors=True)
sys.exit(0 if ok else 1)
