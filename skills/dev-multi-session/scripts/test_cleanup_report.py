#!/usr/bin/env python3
"""cleanup_report.py 的回归测试：在临时目录建裸仓库当远端，摆出几种分支状态，看分栏对不对。

用法：python test_cleanup_report.py    全过打 RESULT PASS
不连 GitHub（远端是本地裸仓库，PR 那部分会写进「说明」）。只用标准库和 git。
"""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "cleanup_report.py"
ENV = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
       "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def sh(cwd, *cmd, env=None):
    subprocess.run(cmd, cwd=cwd, check=True, capture_output=True, env=env or ENV)


def commit(repo, name, text, when=None):
    (repo / name).write_text(text, encoding="utf-8")
    sh(repo, "git", "add", name)
    env = dict(ENV)
    if when:
        env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = f"@{int(when)} +0000"
    sh(repo, "git", "commit", "-qm", f"add {name}", env=env)


def report(repo, *extra):
    r = subprocess.run([sys.executable, str(SCRIPT), str(repo), "--json", *extra],
                       capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(r.stdout)[0]


def has(items, *words):
    return any(all(w in x for w in words) for x in items)


def main():
    fails = []
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        sh(d, "git", "init", "-q", "--bare", "-b", "main", "remote.git")
        sh(d, "git", "clone", "-q", "remote.git", "work")
        w = d / "work"
        sh(w, "git", "checkout", "-qb", "main")
        commit(w, "a.txt", "a")
        sh(w, "git", "push", "-qu", "origin", "main")
        sh(w, "git", "remote", "set-head", "origin", "main")

        # squash 合并过的远端分支 -> 等你确认删
        sh(w, "git", "checkout", "-qb", "squashed")
        commit(w, "s1.txt", "1")
        commit(w, "s2.txt", "2")
        sh(w, "git", "push", "-q", "origin", "squashed")
        sh(w, "git", "checkout", "-q", "main")
        sh(w, "git", "merge", "-q", "--squash", "squashed")
        sh(w, "git", "commit", "-qm", "squash")
        sh(w, "git", "push", "-q", "origin", "main")
        # 有独有提交、很久没动 -> 不能清
        sh(w, "git", "checkout", "-qb", "stale")
        commit(w, "old.txt", "old", when=time.time() - 30 * 86400)
        sh(w, "git", "push", "-q", "origin", "stale")
        # 有独有提交、刚动过 -> 进行中
        sh(w, "git", "checkout", "-q", "main")
        sh(w, "git", "checkout", "-qb", "fresh")
        commit(w, "new.txt", "new")
        sh(w, "git", "push", "-q", "origin", "fresh")
        # 只在本机 -> 不能清
        sh(w, "git", "checkout", "-q", "main")
        sh(w, "git", "checkout", "-qb", "local-only")
        commit(w, "l.txt", "l")
        sh(w, "git", "checkout", "-q", "main")

        r = report(w, "--fetch")
        checks = [
            ("squash 合并的远端分支进第 4 栏", has(r["confirm"], "`squashed`", "内容已全在")),
            ("很久没动的独有分支进第 3 栏", has(r["blocked"], "`stale`", "没开 PR")),
            ("刚动过的独有分支进第 2 栏", has(r["doing"], "`fresh`")),
            ("只在本机的分支进第 3 栏", has(r["blocked"], "`local-only`", "只在本机")),
            ("squashed 本地分支提示可删", has(r["blocked"], "本地分支 `squashed`", "可以删")),
            ("stale 不在第 4 栏", not has(r["confirm"], "`stale`")),
        ]
        r2 = report(w, "--apply")
        out = subprocess.run(["git", "-C", str(w), "branch", "--list", "squashed"], capture_output=True, text=True).stdout
        checks += [
            ("--apply 删了已在 main 的本地分支并记进第 1 栏", has(r2["done"], "删了本地分支 `squashed`") and not out.strip()),
            ("--apply 没删独有的本地分支", "local-only" in subprocess.run(["git", "-C", str(w), "branch"], capture_output=True, text=True).stdout),
        ]
        (w / "dirty.txt").write_text("x", encoding="utf-8")
        r3 = report(w)
        checks.append(("主检出有改动进第 3 栏", has(r3["blocked"], "主检出", "没提交")))
        (w / "dirty.txt").unlink()
        # 本地 main 有没推的提交、分离 HEAD 的 worktree 有独有提交 -> 不能清
        commit(w, "unpushed.txt", "u")
        sh(w, "git", "worktree", "add", "-q", "--detach", str(d / "wt"), "origin/main")
        commit(d / "wt", "det.txt", "d")
        r4 = report(w)
        checks += [
            ("本地 main 没推的提交进第 3 栏", has(r4["blocked"], "本地 `main`", "没推")),
            ("分离 HEAD 的独有提交进第 3 栏", has(r4["blocked"], "分离 HEAD", "不在任何分支")),
        ]
        # GitHub 仓库但 PR 查不到 -> 不进「等你确认删」
        sh(w, "git", "remote", "set-url", "origin", "https://github.com/example-none/none.git")
        old_path = os.environ["PATH"]
        fake = d / "bin"
        fake.mkdir()
        for n in ("gh", "gh.cmd"):
            (fake / n).write_text("@exit /b 1\n" if n.endswith("cmd") else "#!/bin/sh\necho 502 >&2\nexit 1\n", encoding="utf-8")
            (fake / n).chmod(0o755)
        os.environ["PATH"] = str(fake) + os.pathsep + old_path
        r5 = report(w)
        os.environ["PATH"] = old_path
        checks.append(("PR 没查到时已合入的远端分支不进第 4 栏", not r5["confirm"] and has(r5["blocked"], "`squashed`", "PR 没查到")))
        md = subprocess.run([sys.executable, str(SCRIPT), str(w)], capture_output=True, text=True, encoding="utf-8").stdout
        checks.append(("Markdown 四栏都在", all(t in md for t in ("1. 已完成", "2. 进行中", "3. 不能清", "4. 等你确认删"))))

    for i, (name, good) in enumerate(checks, 1):
        print(f"{'PASS' if good else 'FAIL'} {i} {name}")
        if not good:
            fails.append(i)
    print("RESULT", "PASS" if not fails else f"FAIL {' '.join(map(str, fails))}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
