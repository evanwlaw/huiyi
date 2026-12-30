# HUIYI · Codex instructions

Read and follow [CLAUDE.md](CLAUDE.md) as the shared project policy. Keep common
conventions there. This file explains how Codex applies them. Use the working
copy of [docs/roadmap.md](docs/roadmap.md) as the **single source of truth for
development progress**, step scope, acceptance checks and approval pauses.
Verify actual behavior in code and data. Flag material conflicts before acting.

## How to work

- Work on one requested step or task at a time. Check Git status, existing
  implementations, tests, generated examples and relevant decisions first.
  Preserve unrelated edits, including staged work. Leave `docs/design/` alone.
  Read-only investigations permit no edits or data rebuilds.
- Lead with the learner's problem and a concrete example. Challenge assumptions
  with evidence and recommend the simplest reliable approach. Before a new
  substantial phase, explain alternatives, trade-offs and acceptance criteria.
  For algorithms, include inputs, outputs, assumptions, cost and a baseline.
  Wait for phase approval unless already given. Resolve routine details yourself.
- Work autonomously within approval. Ask about material product, architecture,
  licensing, security, cost or scope decisions. Respect protected paths and
  permissions. If blocked, finish independent work and give the exact next action.
- Fix root causes. Reuse existing contracts and components. Avoid duplicate
  logic, speculative abstractions and unrelated cleanup. Obtain approval for
  new dependencies, frameworks, models and sources. Follow the naming, Python
  and teaching conventions in CLAUDE.md.
- After verification, update affected design sections within the authorized
  scope. Session E owns the roadmap, the defect log and the case study, as set
  out in CLAUDE.md. Unless they are delegated to you, report proposed changes and
  confirmed defects in your handoff. Split partial work and leave unverified items open.
  Keep history in the case study and current behavior in design docs.

## Delegation

The primary agent delegates these checks to the project agents in
`.codex/agents/`. Pass the current task, roadmap step and affected files.

- Before every authorized commit, ask `code-reviewer` to review the uncommitted
  changes, including staged, unstaged and untracked work, and run relevant tests.
- After interface changes, ask `ui-tester` to compare the changed screens with
  `docs/interface.md` and run the Chromium, WebKit and UI pinyin checks. Include
  the affected screens and how to reach them.

Both agents work read-only. Wait for their reports, verify findings and handle
fixes within the approved scope. Report unavailable agents, blocked checks and
coverage gaps. Delegation never authorizes a commit.

## What to preserve

**HUIYI** (`huiyi` in technical identifiers) connects familiar spoken Mandarin
to written Chinese for heritage speakers and returning learners. Someone may
know *yínháng* by ear and still struggle with 银行. Teach through frequent words
without assuming fluency or using HSK levels as the lesson sequence.

- **Architecture.** The local Python pipeline parses and merges sources,
  resolves readings and exports static lesson data. React, Vite and TypeScript
  in `web/` run the app. Keep `web/src/model/` independent of presentation.
  Progress replays from browser storage (IndexedDB from roadmap Step 3B), and
  anonymous, offline learning stays supported. Optional accounts and sync
  come last in 1.0 through a TypeScript API (Hono, Better Auth, Cloudflare
  Workers and Neon PostgreSQL preferred, reviewed then), replacing the
  FastAPI plan. Keep pipeline dependencies out of deployed code.
- **[Learning](docs/learning-design.md).** Separate character-reading choices,
  self-graded word recall and vocabulary reports. Never infer spoken familiarity
  or mastery from placement. Preserve the 30-minute exposure window, assistance
  captured at reveal, and independent transfer and pilot metrics. A pre-reveal
  lookup cannot earn independent credit. A later lookup cannot erase it.
  Preserve review dates, scheduler rules, lesson identity, paused sessions and
  old saves. Test migrations against real prior data. Keep unknowns unknown.
- **[Data](docs/data-design.md).** Never hand-edit or commit `data/raw/`.
  Put reviewed corrections in `curation/`. Only scripts generate `data/build/`.
  Preserve tracked notices, eligibility, redirects, provenance, script variants
  and regional alternatives. Store lexical pinyin with tone numbers and keep
  contextual tones and display forms separate. Mainland Mandarin is the default.
- **[Distribution](docs/pilot.md#release-gate).** Check [README](README.md) and
  [data licenses](data/build/LICENSE) separately from the code license. Review
  provenance, redistribution and ad-supported use before adoption. Keep g2pW
  exclusions and combined-database questions open until resolved. The MVP is
  text-only. Step 5 requires a local experiment and explicit voice and approach
  approval before production integration. Keep pilot files private.
- **[Interface](docs/interface.md).** Preserve artwork, typography, spacing and
  assessment guards. Use consistent decorative SVGs with labelled controls,
  no emoji. Check frequent-action shortcuts, focus, accessible names, touch,
  safe areas, narrow and wide layouts, both themes, English, 中文 and 中文 + 拼音
  with pinyin above and below. Check for answer leaks in accessible labels too.

## Verification

Choose checks by impact. Reproduce bugs and add regression tests for meaningful
changes. Test real learner flows, ambiguous readings, missing data and variants.
Compare algorithm changes against the baseline and inspect real outputs. Never
weaken tests, discard data or hide errors. Run the full applicable suite when practical.

| From repository root after `source .venv/bin/activate` | Command |
|---|---|
| Python tests | `python -m pytest` |
| Regenerate exports only when authorized | `python -m pipeline.build && python -m pipeline.mvp` |
| Curriculum and algorithm checks | `python -m pipeline.evaluate_order`, `python -m pipeline.evaluate_families`, `python -m pipeline.evaluate_lookalikes` |

Use permitted scratch output for restricted builds (`--output`, then MVP
`--input` and `--output`). Check reproducibility and exclusions. Follow the
[curriculum review](docs/curriculum-review.md) for the first 30 lessons,
flagged meanings and 50-family sample with its 90% target.

| From `web/` | Command |
|---|---|
| Local app | `npm run dev` |
| Unit tests and type check | `npm test`, `./node_modules/.bin/tsc --noEmit` |
| Production build and transfer budgets | `npm run build && npm run size` |
| Interface readings and browser flows | `npm run ui-pinyin`, `npm run e2e`, `npm run e2e:webkit` |
| Scheduler and placement simulations | `node scripts/simulate.ts`, `node scripts/placement.ts` |
| Prior curriculum replay | `node scripts/compat.ts OLD_MVP_FOLDER` |
| Authorized pilot analysis | `npm run pilot -- FILES` |

Replace placeholders with actual paths. Review the diff and run `git diff --check`.
Report measured results, coverage, limitations and outstanding decisions. Separate
simulations, agent reviews and browser emulation from human and device evidence.

## Case study and Git

- When preparing a commit message and **before every authorized commit**, Session E
  or its delegate reads and updates the existing
  `~/.claude/case-studies/huiyi.md`. Keep it outside Git.
  Update the relevant narrative, last-updated line and dated Timeline in
  chronological order. Maintain Gaps and Next as needed. Extend existing entries
  without duplicating work or erasing earlier decisions.
- Capture significant problems, discovery, root causes, alternatives, trade-offs,
  solutions, lessons and measured outcomes with scope, denominators and evidence.
  Never invent motives, failed attempts, metrics, hashes or history. If unavailable
  or unwritable, provide a handoff and flag the missing update before committing.
- Inspect staged, unstaged and untracked changes. Stage only intended files or
  hunks. Group implementation and tests into cohesive, buildable Conventional
  Commits such as `fix(practice): keep looked-up reviews due`. Use an imperative
  subject and explain consequential behavior in the body. Exclude secrets,
  private exports, caches and generated artifacts.
- Never commit, push, deploy, rewrite history or perform destructive operations
  without explicit authorization for that action. Verify history and working
  tree after authorized commits.
