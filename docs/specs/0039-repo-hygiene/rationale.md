# 0039. Repo hygiene: rationale

The decision record behind [index.md](index.md).

## Context

- **Duplicated skills.** The first commit added the 8 third party skills twice, in `.agents/skills/` and `.claude/skills/` (byte identical today). The 9 workflow skills exist only in `.claude/skills/`. `skills-lock.json` pins all 17 by source. On Windows, `core.symlinks` is `false`, so a git symlink checks out as a plain text file and can't keep two folders in step. Any update to one copy silently leaves the other stale, and the three `AGENTS.md` files link to `.agents/skills/`, the copy Claude Code does not load.
- **Workflow skills also exist per user.** The workflow skills are also installed in the engineer's `~/.claude/skills/`. Today the project copy of `develop` matches it, but the two can drift.
- **Root clutter.** Eight tracked debug captures (`.home.html`, `.search.html`, `.negroni.html`, `.noimg.html`, `.noimg2.html`, `.popular.html`, `.404.html`, `.sitemap.xml`) and an empty stray `--version/` folder (from a mistyped command) sit at the root. Nothing stops new captures from being committed.
- **No CI, no base branch.** `AGENTS.md` promises CI running lint, typecheck, and test on every push, but no `.github/` exists. No `main` branch exists locally or on GitHub (a dormant local only `master` sits at an early tooling commit, `4767c19`); the GitHub default branch is `feat/user-profile-and-nav-badge`. History is one straight line, and `7200f44` (tip of `feat/recipe-page-performance`) contains every commit. No test reads env vars, so CI needs no secrets. Node 20 (the current `engines` floor) reached end of life in April 2026.

## Options considered

### Option 1: `.claude/skills/` as the only home
Delete `.agents/skills/`, ignore `.agents/`, repoint the `AGENTS.md` links.
**Pros**: Claude Code loads it with no setup; it already holds all 17 skills; one copy to update.
**Cons**: Agents that only scan `.agents/skills/` (some non Claude tools) won't auto discover skills; they must follow the `AGENTS.md` links.

### Option 2: `.agents/skills/` as the only home
Move everything there, ignore `.claude/skills/`.
**Pros**: Tool neutral location.
**Cons**: Claude Code (the tool this project actually uses) sees nothing until each person copies the skills locally, which brings the duplication back on every machine.

### Option 3: Keep both, add a CI drift check
A script compares the shared 8 and fails CI on any difference.
**Pros**: Least disruptive; both tool conventions keep working.
**Cons**: Still two copies to edit on every update; the check only catches drift after someone already caused it.

## Rationale

Symlinks are off on Windows, so any two folder setup means two real copies; drift is guaranteed, and a check only reports it after the fact. Claude Code is the agent this project runs, and `.claude/skills/` is the only folder it loads without extra setup, and it already holds the full set. Keeping the workflow skills in the repo (not only per user) means teammates and cloud sessions get the exact workflow the project was built with. Ignoring `.agents/` makes the rule self enforcing: if a skills installer writes there again, git never sees it.

CI runs exactly what `AGENTS.md` promises and the pre commit hook already runs (lint, typecheck, test), so local and CI agree and no secrets are needed. Format check and build were left out by choice: the pre commit hook already formats staged files, and a web build would need public env vars at build time. Node 24 is the current Active LTS (as of this writing, verify) and Node 20 is end of life; `.nvmrc` keeps local and CI on one version. `main` is created at the tip because history is linear and unfinished features are already tracked as `in-progress` in the scope.
