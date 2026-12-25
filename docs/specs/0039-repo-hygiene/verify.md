# Verify: Repo hygiene · spec 0039 · updated 2026-12-20
_Steps derived from spec 0039 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Built on `feat/repo-hygiene`, fresh from `main` at `382fd64`._

## GitHub (needs you, the build had no `gh` CLI and no push)
- [ ] GitHub, Settings, General, Default branch shows `main`; `git branch --list master` returns nothing → AC-6
- [ ] `git push -u origin feat/repo-hygiene --force-with-lease` (the remote branch still holds the old November build, so a plain push is rejected) → the Actions tab shows a CI run on `feat/repo-hygiene`: install, lint, typecheck, test, all green → AC-7
- [ ] Check the action versions resolve on that run (`actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`) and setup-node reports Node 24 from `.nvmrc` → AC-7
- [ ] Push a throwaway branch with an unused variable in `packages/shared` (or a failing assertion) → the run goes red; then delete the branch locally and on origin → AC-8
- [ ] Open a pull request from `feat/repo-hygiene` into `main` → CI also runs for the pull request → AC-7

## Commands (run in a clean checkout of the branch)
- [ ] `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` → all pass (on Windows with `core.autocrlf=true`, 58 `locale.test.ts` checks fail on CRLF endings; Linux CI is unaffected) → AC-7
- [ ] `git ls-files | grep -E '^\.[a-z0-9]+\.(html|xml)$'` returns nothing; no `--version/` folder at the root → AC-1
- [ ] Create `.debug/a.html`, `/.b.html`, `/.c.xml`; `git status --short --untracked-files=all` lists none → AC-2
- [ ] `git ls-files .agents` returns nothing; every name in `skills-lock.json` has `.claude/skills/<name>/SKILL.md` (19 of 19) → AC-3
- [ ] Create `.agents/skills/x/SKILL.md`; `git status` does not list it → AC-4
- [ ] Every skill link in root, `apps/web`, `apps/mobile`, and `supabase` `AGENTS.md` resolves to a folder relative to its file; root `AGENTS.md` states `.claude/skills/` is the single skills home → AC-5
- [ ] `cat .nvmrc` prints `24`; root `package.json` `engines.node` is `>=22` → AC-9

## Value sourcing
- [ ] Change `.nvmrc` to `22` on a scratch branch → the CI log shows Node 22 → Node version source
- [ ] CI log shows pnpm `12.3.4`, read from `packageManager`, with no `version:` in the workflow → pnpm version source
- [ ] The CI steps run exactly `pnpm lint`, `pnpm typecheck`, `pnpm test` from root `package.json` → commands source
- [ ] A pull request into a branch other than `main` gets no `pull_request` run (only its push run) → base branch source
- [ ] `skills-lock.json` diff against `main` touches only the `playwright-best-practices` and `eas-workflows` entries → skill list source

## Acceptance criteria coverage
- AC-1: commands 2 · AC-2: commands 3 · AC-3: commands 4 · AC-4: commands 5 · AC-5: commands 6 · AC-6: GitHub 1 · AC-7: GitHub 2, 3, 5, commands 1 · AC-8: GitHub 4 · AC-9: commands 7
