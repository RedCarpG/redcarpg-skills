#!/usr/bin/env python3
"""收工清理的第一步：扫一遍仓库，打出固定四栏的清理报告（Markdown）。

用法：
    python cleanup_report.py [仓库目录 ...] [--fetch] [--apply] [--since-hours 24] [--active-days 3] [--json]

不给目录就扫当前目录。每个仓库查：
  - 远端分支：内容是不是已全在集成分支（真合一次比树，squash 合并也认得出）、最新提交和日期、有没有开着的 PR
  - 开着的 PR、最近 --since-hours 小时合并的 PR（用 `gh api`，查不到就在报告里说）
  - 本地分支：内容已在集成分支的、只在本机没推的、比远端多出没推的提交
  - worktree 和主检出：没提交的改动
  - `<项目>/inbox/*.md`：叫不醒管理会话的子会话留下的结束报告
默认只读（--fetch 会先 `git fetch --prune`）。--apply 只做能撤回的一件事：删内容已在集成分支、
没被 worktree 签出的本地分支（提交还在 reflog，`git branch <名> <提交>` 能找回），删了的写进第 1 栏。
远端分支、Artifact、线程一律不动：远端分支列进第 4 栏等用户确认；线程、后台任务、页面脚本看不到，
报告末尾列出要管理会话用自己的工具补进四栏的项目。

分栏规则：
  1 已完成、已归档：最近合并的 PR；--apply 删掉的本地分支
  2 进行中：开着的 PR；有独有提交、--active-days 天内动过的分支；有没提交改动的 worktree
  3 不能清（附原因）：有独有提交但很久没动、没开 PR 的远端分支；只在本机的分支；没推的提交；
    主检出有没提交的改动；inbox 里没处理的结束报告
  4 等你确认删：内容已在集成分支、没有开着的 PR 的远端分支（附提交和日期）
只用 Python 标准库、git 和 gh 命令。
"""
import argparse
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path


def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.returncode, r.stdout.strip(), r.stderr.strip()


def git(repo, *args):
    return run(["git", "-C", str(repo), *args])


def ok(repo, *args):
    return git(repo, *args)[0] == 0


def out(repo, *args):
    return git(repo, *args)[1]


def base_branch(repo):
    code, ref, _ = git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
    if code == 0 and ref:
        return ref.split("/", 1)[1]
    for b in ("main", "master", "DEV"):
        if ok(repo, "rev-parse", "--verify", "--quiet", f"origin/{b}^{{commit}}"):
            return b
    return None


def content_in(repo, ref, base):
    """把 ref 合进 base 后树不变 = ref 的内容已全在 base（squash、rebase、普通合并都认得出）。"""
    code, tree, _ = git(repo, "merge-tree", "--write-tree", base, ref)
    if code == 0 and tree:
        return tree.splitlines()[0] == out(repo, "rev-parse", f"{base}^{{tree}}")
    if code == 1:  # 有冲突，肯定有 base 没有的东西
        return False
    # 老版本 git 没有 --write-tree，或命令出错：只认祖先关系（squash 过的会算「没合入」，宁可少删）
    return ok(repo, "merge-base", "--is-ancestor", ref, base)


def info(repo, ref):
    sha, ts, subject = (out(repo, "log", "-1", "--format=%h%x09%ct%x09%s", ref).split("\t") + ["", "", ""])[:3]
    return sha, int(ts or 0), subject


def days_ago(ts):
    return (time.time() - ts) / 86400


def when(ts):
    d = days_ago(ts)
    if d < 1 / 24:
        return "不到 1 小时前"
    if d < 1:
        return f"{int(d * 24)} 小时前"
    return f"{int(d)} 天前"


def slug_of(repo):
    url = out(repo, "remote", "get-url", "origin")
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?/?$", url) or re.search(r"/git/([^/]+/[^/]+?)(?:\.git)?/?$", url)
    return m.group(1) if m else None


def gh_json(path):
    code, text, err = run(["gh", "api", path])
    if code:
        return None, (err or text).splitlines()[-1:] or ["gh api 失败"]
    try:
        return json.loads(text), None
    except json.JSONDecodeError:
        return None, ["gh api 返回的不是 JSON"]


def scan(repo, args):
    repo = Path(repo).resolve()
    name = repo.name
    r = {"repo": name, "done": [], "doing": [], "blocked": [], "confirm": [], "notes": []}
    if not ok(repo, "rev-parse", "--git-dir"):
        r["notes"].append(f"{repo} 不是 git 仓库，跳过")
        return r
    if args.fetch:
        code, _, err = git(repo, "fetch", "--prune", "--quiet", "origin")
        if code:
            r["notes"].append(f"git fetch 失败，远端状态按上次 fetch：{err.splitlines()[-1] if err else ''}")
    else:
        r["notes"].append("没加 --fetch，远端状态按上次 fetch")
    if ok(repo, "rev-parse", "--is-shallow-repository") and out(repo, "rev-parse", "--is-shallow-repository") == "true":
        r["notes"].append("浅克隆：先 `git fetch --unshallow`，否则「已在集成分支」可能判错")
    base = base_branch(repo)
    if not base:
        r["notes"].append("找不到 origin 的集成分支（main/master/DEV），跳过分支检查")
        return r
    obase = f"origin/{base}"
    r["base"] = base

    # PR
    slug = slug_of(repo)
    pr_by_head, prs_known = {}, False
    if slug:
        data, err = gh_json(f"repos/{slug}/pulls?state=open&per_page=100")
        if data is None:
            r["notes"].append(f"开着的 PR 没查到（{err[0]}），去 GitHub 上看一眼")
        else:
            prs_known = True
            for p in data:
                pr_by_head[p["head"]["ref"]] = p
                draft = "草稿，" if p.get("draft") else ""
                age = when(datetime.fromisoformat(p["updated_at"].replace("Z", "+00:00")).timestamp())
                r["doing"].append(f"PR #{p['number']} {p['title']}（{draft}分支 `{p['head']['ref']}`，{age}更新）{p['html_url']}")
        data, err = gh_json(f"repos/{slug}/pulls?state=closed&sort=updated&direction=desc&per_page=50")
        if data is not None:
            cutoff = time.time() - args.since_hours * 3600
            for p in data:
                if p.get("merged_at") and datetime.fromisoformat(p["merged_at"].replace("Z", "+00:00")).timestamp() >= cutoff:
                    r["done"].append(f"PR #{p['number']} {p['title']}（已合并）{p['html_url']}")
    else:
        r["notes"].append("origin 不是 GitHub 仓库，PR 没查")

    # 远端分支
    for ref in out(repo, "for-each-ref", "--format=%(refname:short)", "refs/remotes/origin").splitlines():
        b = ref.split("/", 1)[1] if "/" in ref else ref
        if b in (base, "HEAD") or ref == "origin":
            continue
        sha, ts, subject = info(repo, ref)
        tag = f"`{b}` @ {sha}（{when(ts)}：{subject}）"
        if b in pr_by_head:
            continue  # 已在「进行中」的 PR 里
        if content_in(repo, ref, obase):
            if prs_known:
                r["confirm"].append(f"远端分支 {tag}：内容已全在 `{base}`，没有开着的 PR")
            elif slug:
                r["blocked"].append(f"远端分支 {tag}：内容已全在 `{base}`，但 PR 没查到，先确认没有开着的 PR 再删")
            else:
                r["confirm"].append(f"远端分支 {tag}：内容已全在 `{base}`（不是 GitHub 仓库，PR 没查）")
        elif days_ago(ts) <= args.active_days:
            r["doing"].append(f"远端分支 {tag}：有 `{base}` 没有的提交，{args.active_days} 天内动过，可能有会话在做")
        else:
            r["blocked"].append(f"远端分支 {tag}：有 `{base}` 没有的提交、没开 PR、{int(days_ago(ts))} 天没动。要先决定合进来、开 PR 还是打存档标签后删")

    # worktree
    wt_by_branch, wts = {}, []
    cur = {}
    for line in out(repo, "worktree", "list", "--porcelain").splitlines() + [""]:
        if not line:
            if cur:
                wts.append(cur)
            cur = {}
        elif line.startswith("worktree "):
            cur["path"] = line[9:]
        elif line.startswith("HEAD "):
            cur["head"] = line[5:]
        elif line.startswith("branch "):
            cur["branch"] = line[7:].replace("refs/heads/", "")
    for i, w in enumerate(wts):
        if w.get("branch"):
            wt_by_branch[w["branch"]] = w
        dirty = [l for l in out(w["path"], "status", "--porcelain").splitlines() if l.strip()] if Path(w["path"]).exists() else []
        label = "主检出" if i == 0 else f"worktree `{Path(w['path']).name}`"
        if not w.get("branch") and w.get("head") and not out(repo, "for-each-ref", "--contains", w["head"], "--count=1") \
                and not content_in(repo, w["head"], obase):
            r["blocked"].append(f"{label}（分离 HEAD @ {w['head'][:7]}）：有不在任何分支上的提交，先开个分支留住")
        if dirty:
            line = f"{label}（分支 `{w.get('branch', '分离')}`）有 {len(dirty)} 个没提交的改动"
            (r["blocked"] if i == 0 else r["doing"]).append(line + ("：主检出不该留改动，先问是谁留下的" if i == 0 else "：可能有会话在用，别动"))

    # 本地分支
    apply_done = []
    for b in out(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads").splitlines():
        if b == base:
            ahead = out(repo, "rev-list", "--count", f"{obase}..{b}")
            if ahead and ahead != "0":
                r["blocked"].append(f"本地 `{b}`：比 `{obase}` 多 {ahead} 个没推的提交")
            continue
        sha, ts, subject = info(repo, b)
        tag = f"`{b}` @ {sha}（{when(ts)}）"
        if content_in(repo, b, obase):
            if b in wt_by_branch:
                w = wt_by_branch[b]
                if w is not wts[0]:
                    r["blocked"].append(f"本地分支 {tag}：内容已在 `{base}`，但被 worktree `{Path(w['path']).name}` 签出；没改动就 `git worktree remove` 后再删")
            elif args.apply:
                if ok(repo, "branch", "-D", b):
                    apply_done.append(f"删了本地分支 {tag}（内容已在 `{base}`；找回：`git branch {b} {sha}`）")
                else:
                    r["blocked"].append(f"本地分支 {tag}：内容已在 `{base}`，但没删成，手动看一下")
            else:
                r["blocked"].append(f"本地分支 {tag}：内容已在 `{base}`，可以删（加 --apply 自动删，能找回）")
            continue
        up = f"origin/{b}"
        if not ok(repo, "rev-parse", "--verify", "--quiet", up):
            r["blocked"].append(f"本地分支 {tag}：只在本机、没推，有 `{base}` 没有的提交")
            continue
        ahead = out(repo, "rev-list", "--count", f"{up}..{b}")
        if ahead and ahead != "0":
            r["blocked"].append(f"本地分支 {tag}：比远端多 {ahead} 个没推的提交")
    r["done"] = apply_done + r["done"]

    # inbox
    for f in sorted(repo.glob("*/inbox/*.md")):
        r["blocked"].append(f"`{f.relative_to(repo).as_posix()}`：子会话留下的结束报告，管理会话处理完再删")
    return r


SECTIONS = [
    ("done", "1. 已完成、已归档"),
    ("doing", "2. 进行中"),
    ("blocked", "3. 不能清（附原因）"),
    ("confirm", "4. 等你确认删"),
]

MANUAL = [
    "线程和会话：做完的标完成或归档，进第 1 栏；在做的进第 2 栏（谁在做、下一步）；等用户验收或回答的进第 3 栏",
    "还在跑的后台任务、开发服务、定时提醒：停掉自己起的进第 1 栏，别人的进第 2 栏",
    "已验收的查看页、成果页（Artifact）：进第 4 栏，附对应的 PR 已合",
]


def render(results):
    lines = [f"# 清理报告（{datetime.now().astimezone().strftime('%Y-%m-%d %H:%M')}）", ""]
    multi = len(results) > 1
    for key, title in SECTIONS:
        lines.append(f"## {title}")
        items = [(r["repo"], x) for r in results for x in r[key]]
        if not items:
            lines.append("- 无")
        for repo, x in items:
            lines.append(f"- **{repo}**：{x}" if multi else f"- {x}")
        lines.append("")
    notes = [(r["repo"], x) for r in results for x in r["notes"]]
    if notes:
        lines.append("## 说明")
        lines += [f"- {repo}：{x}" for repo, x in notes]
        lines.append("")
    lines.append("## 脚本看不到、管理会话要补进上面四栏的")
    lines += [f"- [ ] {x}" for x in MANUAL]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description="收工清理：扫仓库，打出固定四栏的清理报告")
    ap.add_argument("repos", nargs="*", default=["."], help="仓库目录，默认当前目录")
    ap.add_argument("--fetch", action="store_true", help="先 git fetch --prune")
    ap.add_argument("--apply", action="store_true", help="删内容已在集成分支、没被签出的本地分支（能找回）")
    ap.add_argument("--since-hours", type=float, default=24, help="多少小时内合并的 PR 算「已完成」，默认 24")
    ap.add_argument("--active-days", type=float, default=3, help="几天内动过的分支算「进行中」，默认 3")
    ap.add_argument("--json", action="store_true", help="输出 JSON")
    args = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    results = [scan(p, args) for p in args.repos]
    print(json.dumps(results, ensure_ascii=False, indent=2) if args.json else render(results))


if __name__ == "__main__":
    main()
