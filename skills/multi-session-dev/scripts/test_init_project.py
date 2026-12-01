#!/usr/bin/env python3
"""init_project.py 的回归测试：在临时目录里跑 references/maintenance.md 列的六种情况。

用法：
    python test_init_project.py          # 全过打印 RESULT PASS，退出码 0；否则列出失败的情况，退出码 1
    python test_init_project.py --help

六种情况：
  1. 空目录：四个模板都建出来
  2. 已有文件的目录连跑两次：不覆盖已有文件；第二次全部跳过
  3. 只有脚本、没有模板（模板包不完整）：报「模板包缺文件」，什么都不写，退出码 1
  4. docs/tasks 是文件：报路径冲突，什么都不写
  5. PLAN.md 是目录：报路径冲突，什么都不写
  6. 生成的 .md 里没有断链（相对链接都指向存在的文件）
只用 Python 标准库，跨平台。改了 init_project.py 或 assets/templates/ 之后跑。
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "init_project.py"
TEMPLATES = HERE.parent / "assets" / "templates"
FILES = ["PROJECT.md", "PLAN.md", "docs/tasks/TASK-000-template.md", "docs/contracts/CONTRACT-000-template.md"]


def run(script, target):
    # 子进程按 UTF-8 输出：Windows 中文系统默认 GBK，不设的话读回来解码失败
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
    r = subprocess.run([sys.executable, str(script), str(target)], capture_output=True, text=True, encoding="utf-8", errors="replace", env=env)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def snapshot(d):
    return sorted(str(p.relative_to(d)) for p in d.rglob("*"))


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if "--help" in sys.argv or "-h" in sys.argv:
        print(__doc__)
        return 0
    fails = []

    def check(name, cond, detail=""):
        print(f"{'PASS' if cond else 'FAIL'} {name}" + (f"：{detail}" if detail and not cond else ""))
        if not cond:
            fails.append(name)

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)

        # 1. 空目录
        t = tmp / "empty"; t.mkdir()
        code, out = run(SCRIPT, t)
        check("1 空目录", code == 0 and all((t / f).is_file() for f in FILES), out)

        # 2. 已有文件的目录连跑两次
        t = tmp / "existing"; t.mkdir()
        (t / "PROJECT.md").write_text("我自己的\n", encoding="utf-8")
        (t / "CLAUDE.md").write_text("x\n", encoding="utf-8")
        code1, out1 = run(SCRIPT, t)
        kept = (t / "PROJECT.md").read_text(encoding="utf-8") == "我自己的\n"
        code2, out2 = run(SCRIPT, t)
        check("2 已有文件、连跑两次", code1 == 0 and code2 == 0 and kept and "新建 0 个" in out2 and all((t / f).is_file() for f in FILES), out1 + out2)

        # 3. 只有脚本、没有模板
        lone = tmp / "lone" / "scripts"; lone.mkdir(parents=True)
        shutil.copy2(SCRIPT, lone / "init_project.py")
        t = tmp / "t3"; t.mkdir()
        code, out = run(lone / "init_project.py", t)
        check("3 只有脚本、没有模板", code == 1 and "模板包缺文件" in out and snapshot(t) == [], out)

        # 4. docs/tasks 是文件
        t = tmp / "t4"; (t / "docs").mkdir(parents=True); (t / "docs" / "tasks").write_text("", encoding="utf-8")
        before = snapshot(t)
        code, out = run(SCRIPT, t)
        check("4 docs/tasks 是文件", code == 1 and "路径冲突" in out and snapshot(t) == before, out)

        # 5. PLAN.md 是目录
        t = tmp / "t5"; (t / "PLAN.md").mkdir(parents=True)
        before = snapshot(t)
        code, out = run(SCRIPT, t)
        check("5 PLAN.md 是目录", code == 1 and "路径冲突" in out and snapshot(t) == before, out)

        # 6. 生成的文件里没有断链
        t = tmp / "empty"
        broken = []
        for md in t.rglob("*.md"):
            text = re.sub(r"<!--.*?-->", "", md.read_text(encoding="utf-8"), flags=re.S)
            for link in re.findall(r"\]\(([^)\s]+)\)", text):
                if re.match(r"^[a-z]+:|^#", link):
                    continue
                if not (md.parent / link.split("#")[0]).exists():
                    broken.append(f"{md.relative_to(t)} → {link}")
        check("6 生成的文件里没有断链", not broken, "；".join(broken))

    print("RESULT " + ("PASS" if not fails else "FAIL " + "、".join(fails)))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
