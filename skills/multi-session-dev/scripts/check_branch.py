#!/usr/bin/env python3
"""从 Git 读出一条开发线的真实状态，并给出结束报告第一句的前两段。

用法：
    python check_branch.py [<分支>] [--into main] [--repo 仓库目录] [--remote origin] [--fetch]
    python check_branch.py --help

管理会话告诉用户「完成」之前、开发会话写结束报告之前跑：子会话的报告不是证据，Git 才是。
不给分支就查 --repo 当前签出的分支。
它只读（加 --fetch 才会先 git fetch，那一步要写 .git），打出：
  - 分支的提交（短 sha、标题）
  - 是否已合入本地集成分支（--into，不给就按 DEV、main、master 的顺序取第一个存在的）、是否已在远端集成分支上
  - 远端有没有这条分支、领先 / 落后几个提交
  - 哪个 worktree 签出了它，那里有几个没提交的改动
  - 结束报告第一句：<仓库>/<分支> @ <提交>｜<已合入 / 已推送 / 都没有>｜<在等谁、等什么>（最后一段自己填）
远端状态以上次 fetch 为准，报告里写明。PR 状态不在这里：用 gh pr list --head <分支> 看。
按「分支的提交是不是集成分支的祖先」判断合入：rebase 后快进推送、普通 merge 都认得出；
squash 合并认不出（会报「没合入」），要自己对内容。分支推进去后已经删掉的，直接查集成分支的 log。
只用 Python 标准库和 git 命令。
"""
import argparse
import subprocess
import time
import sys
from pathlib import Path


def git(repo, *args, check=False):
    r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode:
        sys.exit(f"git {' '.join(args)} 失败：{r.stderr.strip()}")
    return r.returncode, r.stdout.strip()


def exists(repo, ref):
    return git(repo, "rev-parse", "--verify", "--quiet", ref + "^{commit}")[0] == 0


def is_ancestor(repo, a, b):
    return git(repo, "merge-base", "--is-ancestor", a, b)[0] == 0


def _same(repo, a, b):
    return git(repo, "rev-parse", a)[1] == git(repo, "rev-parse", b)[1]


def main():
    for stream in (sys.stdout, sys.stderr):  # Windows 管道默认 GBK，统一 UTF-8
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="读一条开发线在 Git 里的真实状态", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("branch", nargs="?", help="分支名（不给就用当前签出的分支）")
    ap.add_argument("--into", help="集成分支（不给就按 DEV、main、master 取第一个存在的）")
    ap.add_argument("--repo", default=".")
    ap.add_argument("--remote", default="origin")
    ap.add_argument("--fetch", action="store_true", help="先 git fetch 远端（会写 .git）")
    a = ap.parse_args()

    code, top = git(a.repo, "rev-parse", "--show-toplevel")
    if code:
        sys.exit(f"{a.repo} 不是 git 仓库")
    # worktree 里 show-toplevel 是 worktree 自己；仓库名取主仓库（common dir 的上一级）
    _, common = git(a.repo, "rev-parse", "--path-format=absolute", "--git-common-dir")
    name = Path(common).parent.name if common.endswith(".git") else Path(top).name
    if a.fetch:
        git(a.repo, "fetch", "--quiet", a.remote, check=True)

    br = a.branch
    if not br:
        code, br = git(a.repo, "symbolic-ref", "--short", "HEAD")
        if code:
            sys.exit("当前是分离的 HEAD，要给出分支名")
    if not exists(a.repo, br):
        sys.exit(f"没有本地分支 {br}")
    into = a.into or next((b for b in ("DEV", "main", "master") if exists(a.repo, b) and b != br), None)
    if into == br:
        into = None  # 查的就是集成分支本身：只看它和远端的差别
    _, sha = git(a.repo, "rev-parse", "--short", br)
    _, subject = git(a.repo, "log", "-1", "--format=%s", br)
    print(f"分支      {br} @ {sha}  {subject}")

    merged_local = into and exists(a.repo, into) and is_ancestor(a.repo, br, into)
    rinto = f"{a.remote}/{into}" if into else None
    merged_remote = rinto and exists(a.repo, rinto) and is_ancestor(a.repo, br, rinto)
    if into:
        print(f"集成分支  本地 {into}：{'已合入' if merged_local else '没合入'}；"
              + (f"{rinto}：{'已在上面' if merged_remote else '不在上面'}" if exists(a.repo, rinto) else f"没有 {rinto}"))

    rbr = f"{a.remote}/{br}"
    pushed_equal = False
    if exists(a.repo, rbr):
        _, counts = git(a.repo, "rev-list", "--left-right", "--count", f"{br}...{rbr}")
        ahead, behind = (int(x) for x in counts.split())
        pushed_equal = ahead == 0
        print(f"远端分支  {rbr}：本地领先 {ahead}、落后 {behind}" + ("（已推送）" if pushed_equal and not behind else ""))
    else:
        print(f"远端分支  没有 {rbr}")
    # 上次 fetch 的时间看 FETCH_HEAD 文件的修改时间（worktree 里 fetch 写自己的，主 checkout 里 fetch 写共用的，取新的）
    _, own = git(a.repo, "rev-parse", "--path-format=absolute", "--git-path", "FETCH_HEAD")
    stamps = [p.stat().st_mtime for p in {Path(own), Path(common) / "FETCH_HEAD"} if p.is_file()]
    fetched = f"{int((time.time() - max(stamps)) // 60)} 分钟前" if stamps else "没有 fetch 记录"
    print(f"          远端状态以上次 fetch 为准（{fetched}）；要最新的加 --fetch")

    _, wt = git(a.repo, "worktree", "list", "--porcelain")
    path = None
    for block in wt.split("\n\n"):
        lines = dict(l.split(" ", 1) for l in block.splitlines() if " " in l)
        if lines.get("branch") == f"refs/heads/{br}":
            path = lines.get("worktree")
    if path:
        _, st = git(path, "status", "--porcelain")
        n = len([l for l in st.splitlines() if l.strip()])
        print(f"worktree  {path}：{n} 个没提交的改动" + ("（交付前要提交或说明）" if n else ""))
    else:
        print("worktree  没有签出这条分支的 worktree")

    own_commits = int(git(a.repo, "rev-list", "--count", f"{into}..{br}")[1] or 0) if into else None
    dirty = path and n
    if own_commits == 0 and dirty:
        state = f"都没有（分支上还没有自己的提交，{n} 个改动没提交）"
    elif merged_remote:
        state = f"已推送（在 {rinto}）"
    elif merged_local:
        state = f"已合入 {into}（{rinto} 上还没有）"
    elif pushed_equal:
        state = f"分支已推送（没合入 {into}）" if into else "分支已推送"
    else:
        state = "都没有"
    if own_commits == 0 and not dirty and _same(a.repo, br, into):
        print(f"注意      分支和 {into} 是同一个提交：要么已快进合入，要么还没开始提交，对一下 log 再写第一句")
    print(f"\n结束报告第一句：\n{name}/{br} @ {sha}｜{state}｜<在等谁、等什么；没有就写下一步>")
    return 0


if __name__ == "__main__":
    sys.exit(main())
