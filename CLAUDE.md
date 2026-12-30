# HUIYI

Free, open-source Hanzi trainer for heritage Mandarin speakers: people who understand spoken Mandarin but have difficulty reading characters. The goal is to connect familiar spoken language with written Chinese, not to teach Mandarin from scratch or follow an HSK exam sequence.

## Naming

- Product: HUIYI. Technical identifiers (repository, packages, user agents): `huiyi`.

## Architecture

- `pipeline/`: local Python data preparation; never deployed as part of the app.
- `api/`: planned TypeScript API for optional accounts and sync, replacing the earlier FastAPI plan. Hono, Better Auth and Cloudflare Workers are preferred candidates, reviewed when backend work begins. Not built yet.
- `web/`: React + Vite + TypeScript browser app. Progress stays on the device, in IndexedDB. Earlier localStorage progress is moved there when the app opens. Anonymous and offline learning remain fully supported.
- Database: Neon PostgreSQL planned for optional accounts and sync in the final stage of 1.0. Language data stays static; see `docs/roadmap.md#architecture-decisions`.
- Keep language data, learning algorithms, learner progress and presentation separate. Do not couple the API to pipeline-only dependencies such as Pillow or Kokoro.

## Project layout and commands

- `data/raw/`: downloaded source files. Never commit or edit by hand.
- `curation/`: reviewed language-data corrections and exceptions.
- `data/build/`: generated application data. Only scripts write here; generated JSON and build reports are git-ignored. License files remain tracked.
- `tests/`: pytest tests.
- `docs/defect-log.md`: defects, root causes, recurring patterns and process improvements.
- `docs/data-design.md`: current data design, implementation status, limitations and licensing requirements.

```bash
source .venv/bin/activate
pytest
python -m pipeline.build
python -m pipeline.mvp
```

The last command generates learner-facing data. Use scratch output for agent validation when writes to `data/` are restricted. Give me the command to run locally when needed. After an approved dependency installation, update `requirements.txt` as appropriate.

## Engineering and learning approach

HUIYI is both a product and a hands-on learning experience in AI-native software engineering. You may design and implement core algorithms, including phonetic families, visual similarity, learner modeling and scheduling. I want to understand and own the engineering decisions, not necessarily write every line of code myself.

- Before a new substantial phase, explain the learner-facing problem, proposed approach, meaningful alternatives and trade-offs, and concrete acceptance criteria. For significant algorithms, cover inputs, outputs, assumptions and relevant complexity. Wait for phase approval, not approval of every function.
- Once a phase is approved, work autonomously within its scope. Make routine decisions, implement, test, inspect results, fix defects and repeat until the acceptance criteria are met. A `/goal` or other autonomous workflow follows the same boundaries.
- Stop only when the goal is met, a material decision or permission requires my input, or a genuine blocker prevents further progress. Explain the blocker and the recommended next action. Do not endlessly retry, broaden the task or manufacture additional work.
- I own product direction and material architectural decisions. Ask about consequential changes to learner experience, architecture, licensing, security, cost or scope. Do not ask me to choose between routine implementation details.
- Explain important decisions with a concrete learner example first, then the technical mechanism. Teach me enough to explain, evaluate and maintain the implementation independently. When I ask to work through a problem myself, switch to hints and review rather than giving the solution immediately.
- Prefer simple, reliable algorithms over unnecessary AI or additional infrastructure. Use models or embeddings when they solve a real problem and can be evaluated against a meaningful baseline.
- When I ask how another product or dictionary works, verify the claim and cite the source rather than guessing.

## Code conventions

- Python 3; standard library first. Use NumPy or Pillow only where justified.
- Type hints and short, useful docstrings. Prefer small, pure functions with explicit inputs and outputs; keep I/O separate from core logic.
- Store pinyin with tone numbers (`qing3`); convert to tone marks for display. Preserve lexical readings separately from contextual tone changes and accepted display variants. Keep the MVP text-only. Preserve dictionary readings and pronunciation provenance for future use.
- Preserve simplified and traditional forms where available, including one-to-many mappings. Do not invent missing data.
- Use descriptive full names such as `simplified`, `traditional` and `definitions`.
- Reuse existing interfaces and data contracts. Do not introduce frameworks or dependencies without approval.

## Interface

- Never use emojis in the application UI. Use consistent, accessible SVG icons instead: one icon set, one stroke style, `aria-hidden` on the SVG and an accessible label on its control.
- Keep a clean, minimalist visual style with consistent typography, spacing and controls. Prioritize usability over comprehensive visual polish.
- Minimize button presses without weakening learning assessments, and give every frequent action a keyboard shortcut.

## Testing and completion

- Test meaningful behavior, edge cases and regressions. Use real characters and known answers, including 们, 门, 请, 清, 青, 他, 她, 它 and polyphonic characters such as 行 and 长 wherever relevant.
- For learning algorithms, define what a useful result looks like, compare against a simple baseline where appropriate, and inspect representative real-data outputs. Test ambiguous readings, missing metadata and simplified/traditional variants when relevant.
- Verify the actual learner-facing behavior, not just intermediate records or passing tests. For data changes, check reproducibility and preserve source provenance and existing eligibility rules.
- Before declaring a phase complete, review the diff, run the relevant tests and full suite when practical, validate against real data where applicable, and update affected documentation. Report what was verified, what remains uncertain and any action I must take.
- Learn from defects. Before substantial work, read the recurring patterns in `docs/defect-log.md` and apply the ones that fit. In the handoff, list each confirmed defect once with its impact, root cause, why tests or reviews missed it, and whether it is new or inherited.
- Do not weaken tests, delete data or hide errors to make a build pass. When a test fails, find the cause before changing it. Stop when acceptance criteria are met; do not reopen settled work without material new evidence.

For the pre-pilot curriculum check, document an agent-assisted review of the first 30 generated lessons and flagged meanings. Check the current sample of 50 distinct reliable sound families against the 90% target, including visible components and useful readings. Label the evidence as agent-assisted and never claim human validation. See [curriculum review](docs/curriculum-review.md). Evaluate conversational fit and learning effectiveness with pilot participants. Keep the hosted-release licensing checks separate.

## Data and licenses

- Current language sources and licenses are documented in `README.md`, `docs/data-design.md` and `data/build/LICENSE`. Consult those rather than maintaining a duplicate source inventory here.
- Before adding a source, model or dataset, explain its license, provenance, redistribution obligations and suitability for a potentially ad-supported public app. Obtain approval first. Kokoro TTS and Tatoeba are candidates for future features, not preapproved additions.
- Preserve pronunciation provenance, regional alternatives, learning eligibility, spelling redirects and source-specific notices. Mainland Mandarin is the teaching default; legitimate Taiwan readings remain valid alternatives where supported.
- Keep the unresolved g2pW training-data and combined-database licensing questions documented. Do not present uncertainty as a legal prohibition or as confirmed clearance. Resolve material release questions before distributing affected data; they do not prevent local development.

## Documentation and case study

- Follow the global `~/.claude/CLAUDE.md` documentation and communication guidelines. Keep project documentation focused on the current design, with planned behavior and limitations clearly distinguished. Avoid repeating the development history in design docs.
- Session E, the coordinator, owns `docs/roadmap.md`, `docs/defect-log.md` and the case study. Its standing instructions and current status are in `~/.claude/coordination/huiyi.md`; read that file first when acting as coordinator. Other sessions propose changes to them in their handoffs unless the update is explicitly delegated to them.
- Whenever you prepare a commit message for me, the case study `~/.claude/case-studies/huiyi.md` must be updated first, by Session E or its delegate, with significant decisions, reasons, problems, lessons, evidence and timeline. This is source material for my portfolio case study.

## Operational boundaries

- Follow existing permission settings. Never bypass blocked commands or protected paths, including writes to `data/`.
- Do not commit, push, deploy or perform destructive operations without authorization; if blocked, give me the exact command to run.
- Keep changes within the approved task. Do not reopen completed phases, unrelated investigations or documentation rewrites unless new evidence reveals a material issue.
