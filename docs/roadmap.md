# HUIYI roadmap

HUIYI helps heritage speakers read words they already understand by ear. The browser app stores progress locally. The [MVP record](#mvp-record) preserves Phases 0–7 and their open targets.

**Next — switch the app to the new storage ([3B](#3b-indexeddb-storage-migration-and-export), pull request 5 of 5).** The event model and replay (3A), the IndexedDB storage, the app's storage interface, the move and choosing a copy are built. The app still saves the v1 log. Editing and same-tab recovery are complete. Persistent skips and optional Quick Check remain open (3D).

## Audit and scope

Rechecked main at `9d83960`. Since the original `7de8d2c` audit, `2b2ac2d` added the working agreements and roadmap, PR #12 merged and the README gained the lesson screenshot. No intervening app, pipeline or test changes completed further steps. Paths start at the repository root. Model filenames refer to `web/src/model/`, UI files to `web/src/` and Python modules to `pipeline/`.

- **[x] Verified** means implemented and verified against source plus tests, generated records, direct queries or identified historical evidence. For research it means the finding was established. It does not imply learner validation.
- **[ ] Open** means not implemented unless labelled **Unverified** (implemented but unverified), **Conflict** (conflicting with existing functionality), or a pending verification task. **Superseded** denotes obsolete behavior or assumptions retained for context. **Partial** means partially implemented. Follow its separate checked and open requirements. Historical approvals and previous measurements are labelled explicitly.
- **Original audit checks at 7de8d2c** — 586 Python tests and 149 Vitest tests in 18 files passed. TypeScript passed with `--noEmit`. Checked all four MVP output hashes against `mvp_info.json`, queried the real app indexes and reran order, family, lookalike, placement and scheduler evaluations. A direct replay confirmed the 费 schedule and transfer outcomes below. The compatibility run used the current export on both sides. It cannot certify an upgrade. No export regeneration, production build, fresh browser matrix, physical device, listener or learner study in that audit.
- [x] **Approved scope.** Prioritize the core heritage learning experience for the pilot. Keep the original step numbers. Steps 11–15 remain planned for 1.0, including wider lookup, personal collections, slang and improved traditional dictionary support.
- [ ] Pilot the two-learner test on a reviewed subset with safe placement, familiarity reports, differentiated practice, independent reviews and progress. A local text-only trial can assess reading but cannot validate listening. Extended Step 7 testing, comprehensive Step 16 coverage and Step 17 traditional-first practice may follow 1.0.

## Architecture decisions

Approved 2026-12-20. These choices set the platform for the rest of 1.0; the [persistence design](#persistence-design-review) applies them to learner progress.

- [x] **Frontend.** React, TypeScript and Vite remain the web app. A static single-page app suits a learner who studies offline, and server rendering would add nothing the lessons need.
- [x] **Language data.** The Python pipeline in `pipeline/` remains a build-time tool. It generates static lesson and dictionary files and is never deployed. No server or database serves language data.
- [x] **Local progress.** IndexedDB will store learner progress from Step 3B, behind an asynchronous storage interface. localStorage holds the v1 log until then.
- [x] **Anonymous and offline learning stay fully supported.** An account is never required to learn, and every feature that works today keeps working without a network connection.
- [x] **Accounts and sync are optional and come last.** They arrive in the final stage of 1.0, after the local event log, import and export have proved themselves. Sync exchanges the same events that import merges, so the server adds transport, not new learning rules.
- [x] **Backend.** A future TypeScript API replaces the planned FastAPI backend, so the app, the API and the replay rules share one language and one copy of the merge code. The `api/` FastAPI plan is superseded.
- [ ] **Preferred candidates, reviewed when backend work begins.** Hono for the API, Better Auth for accounts, Cloudflare Workers for hosting and Neon PostgreSQL for accounts and synced events. None is adopted yet; each needs a cost, licensing, privacy and data-residency review at that point.
- [x] **Not now.** No backend, authentication, cloud sync or hosting infrastructure is built during Step 3.

## Development order

Use this index for assignments. Check the individual requirements under each heading. Steps 1–2 are read-only reviews.

> **Assignment prompt**<br>
> Work only on step [number] from docs/roadmap.md. Follow the shared rules, check the implementation and report changes, verification and open issues. Follow the approval pause in step 5.

**Research only**

- [x] [Step 1. Audit the current app and learning data](#step-1-audit-the-current-app-and-learning-data)
- [x] [Step 2. Review dictionary design and data sources](#step-2-review-dictionary-design-and-data-sources)

**Home and navigation**

- [ ] [Step 3. Make Quick Check optional and add Back](#step-3-make-quick-check-optional-and-add-back) — partial, Back and results verified, persistence architecture approved, 3A (event model and replay) complete, 3B in progress (4 of 5 pull requests built). Remaining: switching the app to the new storage, import and recovery, skips with optional Quick Check, release checks.
- [ ] [Step 4. Link Home progress headings to word lists](#step-4-link-home-progress-headings-to-word-lists)

**Heritage learning**

- [ ] [Step 5. Evaluate Mandarin voices and add dictionary audio](#step-5-evaluate-mandarin-voices-and-add-dictionary-audio)
- [ ] [Step 6. Adapt practice to words learners understand by sound](#step-6-adapt-practice-to-words-learners-understand-by-sound)
- [ ] [Step 7. Assess listening and reading separately during placement](#step-7-assess-listening-and-reading-separately-during-placement)
- [ ] [Step 8. Teach characters through familiar words](#step-8-teach-characters-through-familiar-words)
- [ ] [Step 9. Add a dedicated practice mode for familiar words](#step-9-add-a-dedicated-practice-mode-for-familiar-words)
- [ ] [Step 10. Show personal literacy progress](#step-10-show-personal-literacy-progress)

**Dictionary and personal lessons for 1.0**

- [ ] [Step 11. Expand dictionary coverage beyond lessons](#step-11-expand-dictionary-coverage-beyond-lessons)
- [ ] [Step 12. Simplify dictionary entries and fix the Reading underline](#step-12-simplify-dictionary-entries-and-fix-the-reading-underline)
- [ ] [Step 13. Turn dictionary entries into personal lessons](#step-13-turn-dictionary-entries-into-personal-lessons)
- [ ] [Step 14. Add common slang and internet vocabulary](#step-14-add-common-slang-and-internet-vocabulary)
- [ ] [Step 15. Support both scripts in dictionary search and display](#step-15-support-both-scripts-in-dictionary-search-and-display)

**Deferrable**

- [ ] [Step 16. Estimate vocabulary coverage of real-world texts](#step-16-estimate-vocabulary-coverage-of-real-world-texts)

**Planned for 1.1–1.2**

- [ ] [Step 17. Add traditional Chinese practice](#step-17-add-traditional-chinese-practice)

## Shared rules for every assignment

- Updating the roadmap after verification is part of the definition of done for every development assignment. Update both the index and the affected requirements. Check off a step only after verification. For read-only reviews, report the findings and leave the file unchanged until a documentation update is authorized. Step 5 stays open through voice approval and production integration.
- Inspect the repository and existing work before editing. Reuse the scheduler, placement logic, data pipeline, and UI components where they fit. This brief describes desired behavior. Verify implementation details in the current checkout.
- Work only on the requested step. If a dependency is missing, identify the smallest prerequisite and finish any independent work. Avoid unrelated cleanup or changes to generated datasets.
- Preserve saved progress, paused sessions, lesson IDs, and existing review dates. Test migrations against an old save. Unknown information stays unknown. Keep the data model compatible with simplified and traditional forms even if script support ships later.
- Keep self-reports, placement estimates, assisted attempts, and independent reading results distinct. Seeing or hearing an answer before a reading attempt must not earn independent credit. Looking it up after reveal must not cancel an earlier unaided attempt.
- For UI work, check narrow and wide layouts, both themes, supported language modes, keyboard navigation, and accessible names. Test the affected behavior and report any checks you could not run.
- Leave design archives and unrelated documentation untouched. Do not commit, push, or deploy unless requested. Before each authorized commit, update the existing case study with the problem, decisions, what went wrong, lessons learned, and verified results. If the case study is unavailable, provide a handoff and flag the missing update before committing.

**Product test** — Give two learners the same reading result for 尴尬. One immediately understands it when they hear gāngà. The other has never heard the word. Their next exercises should differ. Both should eventually have to read 尴尬 without help.

## Step 1. Audit the current app and learning data

**Verified · research complete.** The following findings are the baseline for all later steps.

### What ships

- [x] Traced `pipeline/download.py`, `parse_cedict.py`, `merge.py`, `resolve_pronunciations.py`, `build.py` and `mvp.py` through `data/build/` to `web/vite.config.ts` and `web/src/App.tsx`. Vite publishes the MVP directory by default (`HUIYI_DATA` can change it). The app loads lessons, lesson words, lesson characters and redirects. Files copied from this directory can be public even if the app never requests them.
- [x] Full `words.json` has 80,050 simplified records, 83,888 reading rows, 50,614 records flagged `in_dictionary` and 29,436 without that flag. Includes ranked items without definitions. The full build is neither a complete CC-CEDICT mirror nor a ready-to-ship dictionary. `characters.json` has 5,147 records.
- [x] Of 4,999 ranked records within the top-5,000 cutoff, 204 lack dictionary coverage and three more are excluded by the standalone-use filter. 186 depend on g2pW within that cutoff, overlapping other exclusions. Across the full file 27,271 are flagged. The default MVP has **zero** flagged words. Keep `exclude_g2pw` and the failing dependency test. Passing this check alone grants no publication rights.
- [x] `data/build/mvp/` has **1,646 anchors + 3,146 unlocked words = 4,792 searchable words**, 5,647 dictionary rows, 2,586 words with a different primary traditional form, and 12 redirects (15 in the full build). All shipped words have entries. There are 1,804 characters, 2,190 displayed character readings, 1,870 taught once each and 320 without a teaching lesson. See Steps 8, 11, 15 and 16 for relationships, costs, variants and frequency.

### A learner's path through the app

- [x] **费** is ranked 2,963. The source distinguishes surname `Fei4` from `fei4` and supplies 費. Placement can sample **消费**, the anchor of lesson 672. Trusting its tap records a placed lesson, introduces `费|fei4`, and schedules read and choice checks starting on day three. It creates no vocabulary answer. Teaching it normally gives 免费, 费用 and 消费者 as examples. 费 itself is a separate unlocked word.
- [x] If the learner sees 免费 with pinyin before a first 费 read in the same window, the shared single-character reading primes it. Given a fresh card, “Got it” then starts at one day and contributes no transfer evidence. An independent “Got it” starts at three days and contributes a try and success. Replay creates `read|费|fei4` in either case. Home counts an introduced word in both cases. Neither reaches mastery yet. See `learner.ts`, `evidence.ts`, `session.ts` and `recall.test.ts`.
- [x] **发** has 發 `fa1` and 髮 `fa4`. Lesson 148 发展 unlocks 发 as `fa1`. Lookup includes the other sense without a second taught card. **Data risk** — 头发 / 頭髮 has word reading `tou2 fa5` but positional keys `tou2 fa1`. A raw match could use “hair” to teach 發. Audit neutral-tone mappings against sense before personalized hints, audio or script transfer. Do not change historical keys implicitly.

### Evidence boundaries and persistence

- [x] `learner.ts` stores self-graded word reading, app-graded character choice and meaning practice separately. `vocab` is the latest `known` or `new` keyed by simplified word and lexical numbered pinyin. Leaving “New word to me” unchecked can record known. New creates a meaning card. None of that establishes spoken comprehension. `curriculum.ts` rematches lessons by anchor and reading, filters obsolete readings and discards legacy placement-generated known answers with matching timestamp and target.
- [x] `exposure.ts` replays the last 30 minutes of logged reveals across sessions. `web/src/previewExposure.ts` adds per-tab `sessionStorage` previews with memory fallback. Word pages include alternate readings. Example previews, character readings and sound components count. Bare character-page links do not. Showing a word also exposes each mapped single-character reading, without exposing every compound containing it.
- [x] `7de8d2c` changed `pages.tsx` to observe intersecting search results after a 500 ms input pause, including later scrolling. It supersedes recording transient matches on every keystroke. `cards.tsx` captures assistance at read reveal (`f231b82`). Opening a full entry afterwards cannot rewrite that attempt. Scheduled exposed readings are held when planning. If looked up mid-session, a primed scheduled “Got it” or “Close” leaves the check due, a miss still counts. Relearning and reinforcement are exempt. `pilot.ts` distinguishes primed evidence.
- [x] **Exposure boundary.** At the original audit, placement options were untracked. Step 3 now records the displayed target in tab-local preview storage before any response. A placed event itself still exposes nothing to `shownBy`. Preview visibility approximates attention. Lesson reveal now checks recent placement prompts. General dictionary assistance on lesson self-ratings and future audio remain separate work in Steps 5–8.
- [x] **Step 1 recommendation** (see [Step 3 trade-offs](#persistence-design-review) before choosing storage) — preserve `huiyi.events.v1`. `storage.ts` validates a closed lesson/vocab/review union. An unknown kind can invalidate a save on old clients. Start with separately versioned, validated learner preferences and evidence keyed to stable targets. Use a mapping from legacy simplified + reading to curated word/sense IDs, keep exact written form on reading evidence and keep script aliases separate from regional synonyms. Avoid mutable glosses, array offsets or lesson numbers as identity. Keep unresolved matches unknown. Only introduce sense IDs where distinctions require them.

## Step 2. Review dictionary design and data sources

**Research complete · sentence list, contextual links and multi-sense layout verified from saved pages.** No datasets imported. Later production checks do not count toward this research milestone.

- [x] `web/src/examples.tsx`, `pages.tsx` and `components.tsx` provide a compact reading-specific preview and full entry. 球队 is already anchor 587. [Dong's 球队 page](https://www.dong-chinese.com/wiki/%E7%90%83%E9%98%9F) connects definitions, usage, related words and frequency. [Pleco](https://www.pleco.com/) connects lookup to recordings and flashcards. [Du Chinese](https://duchinese.net/) puts words in graded stories. These are public-page comparisons. Installed app behavior was not tested.
- [x] On the public 球队 page the noun sense includes a linked Chinese example, syllable readings and an English translation together. HUIYI has the same short gloss and reading, without structured POS or a parallel sentence. Use one reviewed example per selected sense with a learner-controlled translation.
- [x] **[Dong’s 球队 Sentences tab](https://www.dong-chinese.com/wiki/%E7%90%83%E9%98%9F/sentences)** — verified from the supplied screenshot and saved HTML. The page reports 170 sentences over nine pages. All 20 rows inspected on page one show Chinese with pinyin beneath, English alongside, aligned highlights, a sentence text-to-speech control and a source credit. English is visible without a reveal action in this view. The first page credits CCMatrix (16), OpenSubtitles (3) and Tatoeba (1). These credits alone do not establish reuse rights.
- [x] **Context links.** Both the highlighted hanzi and pinyin link to Definitions with a sense ID and sentence ID. All 20 球队 pairs use sense 18636 with distinct sentence IDs. Other tokens such as 要 link to different senses across examples. For HUIYI, preserve the selected sense and example when opening a full entry. Translation on demand remains a HUIYI proposal.
- [x] **[Linked 球队 definition](https://www.dong-chinese.com/wiki/%E7%90%83%E9%98%9F/definitions?sense=18636&sentence=203318).** The earlier live request returned HTTP 403. The supplied Definitions HTML marks the single noun sense 18636 (“sports team”) as targeted. Requested sentence 203318 appears first, followed by 188206. Both show Chinese, pinyin and English together. The snapshot establishes the resulting order only.
- [x] **Playback.** The learner reports that Play starts audio on the live page. The saved page links directly to MP3s in a new tab (`target="_blank"`). It has a separate headword control and a text-to-speech control for each sentence. Keep playback in context as a reference for Step 5. No audio imported.
- [x] **Multi-sense layout.** The saved [的 definition](https://www.dong-chinese.com/wiki/%E7%9A%84/definitions?sense=277036&sentence=203318) lists 13 senses together under four readings (de, dì, dí, dī). The first de sense (277036, linking a description to a noun) is marked as the target. Sentence 203318 appears first, preserving the same example as 球队. The possessive sense (40) has its own example below. Eight of nine de senses show nine sentences in total, each with English visible. The saved markup and styles show no sense switch or translation toggle to operate. This resolves the layout question without assuming a live transition was tested. For HUIYI, distinguish senses even within one reading and allow entries without examples.
- [x] The [Dong wiki](https://www.dong-chinese.com/wiki) offers **character** JSONL under CC BY-SA 4.0. The [dump index](https://www.dong-chinese.com/api/dictionary/dumps) lists a 2026-12-02 snapshot with 103,115 rows. The first 24,001 bytes included variant lists, pinyin and frequency fields, components, verification flags and script-specific stroke fields, with nulls and non-character records. Row count cannot establish usable coverage. HUIYI already has character structure, readings and variants. Measure incremental matches on gaps before adding another source.
- [x] [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) requires appropriate credit, a license link and identification of changes. Share adaptations under applicable ShareAlike terms and impose no additional restrictions. A character grant does not establish rights to compounds, examples, recordings or the UI. The [pilot gate](pilot.md#release-gate) still applies.
- [x] **Source comparison** — prefer extending the existing local snapshot. No new source approved. The following figures measure different units and cannot be added.

| Candidate | Incremental value, limits and redistribution |
|---|---|
| [CC-CEDICT via MDBG](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) | Local 2026-12-15 snapshot, 3,991,418 bytes gzip, 125,591 rows and 121,815 simplified spellings. 71,201 spellings absent from full words.json, 3,142 with multiple rows in source. Conversely 29,436 full records lack definitions. Recover reviewed compound and slang senses here first. Compare reading, script and meaning before merging (发, 头发, Step 1). No uniform POS. Credit CC-CEDICT and MDBG, retain changes and CC BY-SA 4.0. Pin dates and hashes, no fixed refresh guarantee verified. |
| [Dong index](https://www.dong-chinese.com/api/dictionary/dumps) | Full and differential releases on Nov 29 and Dec 2, 2026, with 399 rows in the latter diff. No guaranteed cadence or complete gap count verified. Useful for missing component and variant evidence only after comparison. Do not assume the wiki's character terms extend to word-page content. |
| [Kaikki Chinese](https://kaikki.org/dictionary/Chinese/) | Wiktextract supplies POS and usage tags. 308,751 distinct words on the listing include redirects and forms. The 1.1 GB postprocessed download is deprecated. [Raw releases](https://kaikki.org/dictionary/rawdata.html) usually refresh at least weekly. The 2026-10-01 English Wiktionary snapshot covering many languages lists 24.8 GB raw / 2.9 GB gzip. Check [Wiktionary terms](https://en.wiktionary.org/wiki/Wiktionary:Copyrights), revision links, author attribution, CC BY-SA obligations, quotations and media separately. POS cannot be joined by spelling alone. Prefer reviewed labels for gaps. |
| [Tatoeba](https://tatoeba.org/en/downloads) | Candidate bilingual pairs. Preserve source IDs and authors for each side and check direct translation, register and target sense. Default [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/) requires credit and license notice. Some sentences are CC0. Audio rights depend on contributor, exclude unclear or incompatible clips. Scheduled bulk exports refresh Saturdays at 06:30 UTC. Mandarin subset size unverified. |
| [Kokoro weights](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 weights alone do not verify voice, training or clip redistribution rights. Follow Step 5 before generating production audio. Prefer authored and reviewed examples and slang notes with recorded provenance. |

- [x] **Local performance baseline** — Node 24.6.0 with forced GC, heap delta about 6.0 MiB for indexed MVP and redirects versus another 69.6 MiB for parsed full words alone. Current search median 0.16 ms, p95 1.44 ms for 300 warm calls (50 rounds after five warmups, 球队, 電話, 发, yin2 hang2, team and 不存在的查询). Excludes rendering and network. See Step 11 for compressed sizes. Avoid eager expansion.
- [ ] **Production validation in Steps 5, 11–15** — before adopting a candidate, pin the exact artifact, verify rights and refresh terms, measure usable nonduplicates, missing fields and conflicts on aligned entries, then benchmark its actual compressed shards, cold/warm lookup and peak memory on phones. No external dataset was ingested or benchmarked. This does not block navigation work.

- [x] **Proposed mobile layout** — show the selected form, alternate, sound, replay and one sense first. Follow with one reviewed example, translation on demand, learner state and one action (resume, practice or save). Put character links, related words and relevant lessons below. Collapse other readings, frequency, strokes and etymology. Keep practice previews short. Omit unsupported fields and avoid copying a reference app's layout or importing an entire character dump for a few gaps.

## Step 3. Make Quick Check optional and add Back

**Partial · navigation, recovery and results verified. Persistence architecture approved; 3A complete, 3B in progress.** The sampled diagnostic is still required for selected words. Placement still creates scheduled checks. Permanent skips are approved for later implementation.

- [x] `web/src/placement.tsx` supports editing the current grid, finishing the sweep early, a sampled check, results and confirmation. Only an offer to apply eligible lessons warns about ending an open session. `placement.ts` samples unfinished lesson anchors in lesson-number bands 1–100, 101–300, 301–600, 601–1000 and 1001+. Up to 30 grids of 12 rotate across bands. Fewer than 25% tapped closes a band early.
- [x] Up to 16 taps return as four-option pinyin questions. Known valid alternatives are excluded as distractors. Trust requires 75% per band, using overall accuracy for untested bands. Only tapped, trusted, non-failed lessons advance. Follow-up checks start on day three in groups of 20 lessons a day. **Superseded assumption** — no predictor promotes untapped words. With no checks the trust fallback is zero.
- [x] Back through grids and questions, including the first grid, first question and results. Return to selection, edit taps and choices and preserve unaffected earlier and later selections. See `web/src/placement.tsx` and [placement design](learning-design.md#placement).
- [x] `placementDraft.ts` reconstructs reachable screens and the sample from the saved seed. Track the cursor separately from the answers. Shuffle options by seed and lesson so shifting a question keeps its choices.
- [x] Keep initial and edited answers separate. An assisted answer or corrected miss cannot earn placement. Removed misses still constrain trust so deselecting them cannot promote the remaining taps. A removed success cannot help. Preserve the existing threshold, scheduling and placement event format.
- [x] Record the target's pronunciation and mapped readings even for abandoned checks. Hold assisted practice for the existing 30-minute window. On an anchor lesson exposed by placement, offer study and Continue instead of self-credit. Preserve attempts revealed earlier. The original broad preview guard also caught ordinary lesson examples during testing. Restricting the new lesson guard to placement preserved normal grading.
- [x] Recover unfinished work across same-tab navigation and reload with validated `huiyi.placement.v1` session storage. Confirmation alone applies results. Discard clears the draft without deleting exposures or changing learner progress. Invalid or stale drafts start over. Blocked storage limits recovery to the mounted page.
- [x] Regression checks in `placementDraft.test.ts` and `web/e2e/design.spec.ts` cover band changes, correction and deselection, retained choices, reload, empty results, existing progress, paused lessons before and after reveal, keyboard activation, pressed states, both themes and all language modes. No physical-device claim.
- [x] Initial Back and recovery verification — 586 Python and 153 Vitest tests, type check, production build, 321 UI messages, 73 Chromium and 128 WebKit tests passed. Size check reported 120 KB app and 556 KB lesson data gzipped. The unchanged [placement simulation](#5-placement) reproduced 111/111 recoveries over five seeds. It models the original no-edit path only.
- [x] Use the lesson and review header for Quick Check. Back rewinds the question position, edits rebuild the sample and results fill the bar. A paused session offers a separate resume link without a competing counter. Hide the meter for an empty sample.
- [x] `placementResults.tsx` distinguishes selected / shown words, checked words, unaided passes, words needing practice and eligible lessons. Show missed and assisted words first with original and changed choices, correct pinyin, gloss and a dictionary link. Expand correct answers on request. Displayed answers renew exposure without rewriting first responses.
- [x] Offer Apply placement only for eligible lessons. Otherwise start or resume practice, or edit an empty selection. Keep Back, Edit selection and Discard and exit accessible by keyboard.
- [x] Results verification — 153 Vitest, 75 Chromium and 132 WebKit tests passed, including mixed results, all misses, all correct, corrections, no selection, dictionary return and paused practice. Type check, production build, 328 UI messages and transfer budgets passed (121 KB app and 556 KB lesson data gzipped). Chromium axe checks found no WCAG A/AA violations under the placement container on an English check and 12 expanded result layouts (320 and 1280 px, light and dark, all three languages). A simulated reload after 31 minutes renewed exposure for 的 and blocked lesson self-credit. Physical devices and screen reader speech remain unverified.
- [x] **Approved diagnostic policy.** Quick Check will be optional. A pass never silently requests a skip.
- [x] **Approved skip policy.** Only deliberate confirmation excludes a selected word/reading and its meaning reviews until manual restoration. Passing Quick Check never creates a permanent exclusion. No mastery credit or conversion of previous placements.

### Persistence design review

- [x] **Prerequisite loss measured.** Skipping 不 must not strand 不是. In the current MVP, 1,071 of 1,646 anchors introduce at least one reading used by another word, including 1,037 used by a non-anchor. 223 anchors introduce multiple readings. Replaying one synthetic `not_yet` lesson per anchor leaves 3,146 eligible first reads before session limits. Omitting only lesson 7 leaves 3,081. Omitting only lesson 2 leaves 3,140. This measures prerequisite loss, not learner outcomes.

**Verified current behavior (v1 storage, unchanged by 3A)** (paths under `web/src/`, see [learning design](learning-design.md#what-the-app-records))

- `model/storage.ts` validates the entire `huiyi.events.v1` localStorage array. Unknown kinds and object envelopes fail. `App.tsx` stamps batches. `model/journal.ts` rereads and rewrites the full log, combining stored and pending events for display and Home download. A non-null result from App's `record` can still mean an in-memory save with an error. Current placement can clear its draft and end practice in that case. Reload loses pending changes. Home resets by writing `[]` before clearing local state. There is no progress import UI. `web/scripts/pilot.ts` expects an event array.
- `model/curriculum.ts` remaps lessons by anchor and lexical reading, filters obsolete introductions and suppresses legacy placement-generated vocabulary on replay. Preserve raw events and order. `model/learner.ts` derives cards, introductions, daily counts, vocabulary and first attempts. `model/scheduler.ts` applies the 1/3/7/16/35/80/180-day ladder. `placed` creates cards and introduces readings. It cannot represent a skip.
- `model/session.ts` checks currency and scheduling separately from temporary exposure. It computes due items, backlog allowances, unlocked first reads, lessons, retries and Home totals. Lessons count as done by recorded completion **or** all new readings introduced. `model/choices.ts` can fall back to the anchor or any matching word. `model/placement.ts` samples unfinished anchors only. That sweep cannot select every existing or overdue word.
- Practice queues live in memory. `placementDraft.ts` validates tab-local `huiyi.placement.v1` against a pool fingerprint, seed, grids, choices and cursor. `previewExposure.ts` supplements logged exposure with tab-local previews for 30 minutes. Neither is a durable learner preference. Browser storage notifications reload the log and end stale sessions. The `huiyi.writer` Web Lock serializes cooperating writers. Missing or failed locks allow racing writes. Refresh retains pending answers. An in-memory journal reproduction saved a pending 了 after an intervening reset and a new 的 answer.
- **Compatibility baseline.** 153 Vitest tests passed. The writer from `99d9552` serialized six synthetic lesson events using historical `fixtures/previous.json` records. Current replay preserved the stored bytes, remapped 推荐 407 → 406 and treated five anchors as obsolete. This is neither a real learner save nor a v2 migration. A 1,646-event synthetic log was 243,277 UTF-8 bytes. In Node 24.6, in-memory load/validate, stringify, reconcile, replay and progress took about 3.3 ms median and 5.1 ms p95 over 50 runs after five warmups. No browser writes, rendering, long-term review load or mobile timings included.

**Approved architecture (2026-12-20).** Progress becomes an append-only log of recorded events, stored in IndexedDB and combinable across devices. It replaces the single localStorage document proposed below and prepares for optional accounts and sync at the end of 1.0 ([architecture](#architecture-decisions)). How the model works is described in [learning design](learning-design.md#what-the-app-records).

- [x] **Events.** An event is never changed or deleted, except by a confirmed reset, an explicit replacement or a future account deletion. Learner state is replayed from the events, the curriculum and the rules each event was recorded under. Each event carries `id` (a random UUID, or for v1 events an ID derived from the old log), `device` (one browser's storage), `sequence` (1, 2, 3… per device), `at` (the device clock, never adjusted), `localDate` and `rulesVersion`. `after` names the events directly before it where the sequence cannot show them. The storage schema version belongs to the store and export envelope (3B), separate from `rulesVersion`.
- [x] **Skips and restores are events** with the existing `wordKey` targets (`银行|yin2 hang2`). A restore names the skip IDs its device had seen. A word stays skipped while any of its skips is not restored, so clocks play no part. Supersedes the `exclusions` snapshot.
- [x] **Order.** An event follows its device's previous event, or the events named in `after`. Among events where neither is known to come first, the earliest trusted time goes first, then device ID, sequence and event ID. Times that contradict a device's own order are rejected (A1 10:10, A2 10:00, B1 10:05 replays A1, A2, B1, trusting the earlier time). The same events give the same order whatever order they arrived in.
- [x] **Overlapping offline work.** Four replay rules: a lesson anchor counts once, and a repeat adds only readings not yet introduced; a repeated lesson that failed ("read wrong" or "not yet") is a miss of the word's reading card when it happened, whether the word was placed or taught before, but not a second lesson; only the earliest first attempt at a word is a first attempt; "Got it" or "Close" does not move a scheduled card before it is due, unless its device is known to have seen everything that moved the card. A miss always counts. On one device only the first three can apply, if a lesson was repeated or two tabs saved overlapping work. A fifth rule, for rejected times, is under causal order.
- [x] **Causal order.** **Revised 2026-12-24:** an event names what came before it (`after`) where its sequence number cannot, and a time that contradicts a device's own order is rejected for both order and due dates. The original decision ordered devices by their clocks alone and accepted inversions "within clock skew", because tests with clocks a few minutes slow showed only conservative results. The Step 3A review showed that the error has no such bound: one answer stamped a year ahead held back everything its device did next, and 不是 came back on day 1 instead of day 27. Correcting only the order would have left a word answered under that clock hidden for a year. A correction never makes a word due later than leaving its time uncorrected; matching a right clock exactly cannot be promised. `after` was added now because what a device had seen cannot be recovered later. A 10-minute adjustment of recorded times remains rejected: `at` is always the device's clock. See [wrong clocks](learning-design.md#recorded-events-and-combined-logs) for the rule, its cost and its limits.
- [x] **Local dates.** New events record the learner's calendar date (`localDate`), so a learner who flies from Toronto to Shanghai keeps yesterday's lessons on yesterday. v1 events have no date. Replay infers it from `at` in the device's current time zone, exactly as the app does today. Migration must not add one: the IDs of migrated events then match on every device, and daily counts stay as they are. Dates matter only for today's lesson and new-word allowances and for pilot day counts, so an inferred date affects at most the day of migration.
- [x] **Rules versions.** `rulesVersion` (absent means 1) versions only how an event changes learner state, not session planning. A deliberate change to scheduling takes a new version and keeps the old rules for old events. A fix for wrong behavior may change a version in place, with a `compat.ts` and `simulate.ts` report of the cards it moves. Curriculum changes are not rules changes: `curriculum.ts` rematches lessons by anchor and reading. An event from newer rules is refused, never replayed by other rules.
- [x] **Storage.** IndexedDB from 3B, behind an asynchronous store. The new format needs about 249 bytes per event against 127 in v1. localStorage would hold roughly 10,600–21,300 events, depending on how the browser counts its 5 MiB, or 3–6 months for a simulated learner averaging 111 events per active day. One migration replaces two. IndexedDB does not prevent Safari's seven-day removal of site data. Import and, at 1.0, accounts address that.
- [x] **Retention.** Keep the full history by default, locally and in any future account, for as long as it exists. Never delete events only to save space or replay time. Keep events deletable per account and per generation, carrying no names or email addresses. Snapshots, if ever needed, are caches only. Deletion timing, any grace period after reset and backup expiry are decided with accounts.
- [x] **Superseded parts of the original proposal.** Import now merges compatible histories instead of always replacing (3C). Cross-device order uses the recorded time, made safe by the replay rules, instead of avoiding wall-clock time. A per-device sequence replaces the document `revision`. IndexedDB moves from a later option to 3B.

Illustrative recorded events from two devices:

```json
{"id": "6f1c…", "device": "9f2a…", "sequence": 41, "at": "2027-03-28T04:00:00.000Z", "localDate": "2027-03-28", "rulesVersion": 1,
 "kind": "review", "card": "read", "word": "不是", "pinyin": "bu4 shi4", "answer": "got", "first": false}
{"id": "e03d…", "device": "9f2a…", "sequence": 42, "at": "2027-03-28T04:01:00.000Z", "localDate": "2027-03-28", "rulesVersion": 1,
 "kind": "skip", "word": "银行", "pinyin": "yin2 hang2"}
{"id": "51aa…", "device": "77c0…", "sequence": 9, "at": "2027-03-29T11:20:00.000Z", "localDate": "2027-03-29", "rulesVersion": 1,
 "kind": "restore", "word": "银行", "pinyin": "yin2 hang2", "skips": ["e03d…"]}
```

**Generations and import (approved semantics, implemented in 3C).** A generation identifies one learner history. A store has its current generation, plus the generations it replaced and those merged into it.

| Event | Generation |
|---|---|
| First event in an empty store | New |
| Migrated v1 log | New. The v1 log's identity, from its first event, is kept beside it (`copied.line`), so its earlier downloads are recognized. **Revised 2026-12-24:** the identity is not the generation itself, so a tab still using an earlier copy is refused. |
| Confirmed reset | Current one marked replaced. A new one starts. Events are cleared after the existing confirmation offers a download. |
| Merge import | Unchanged. The file's generation is recorded as merged. |
| Explicit replacement | Current one marked replaced. The file's generation is adopted. |

| File compared with the store | Behavior |
|---|---|
| Store empty, as after Safari removes site data | Adopt after a preview |
| Same generation or already merged, including diverging copies from two devices | Merge by event ID after a preview. Importing the same file again reports nothing new. |
| A backup from before a reset (its generation was replaced) | Required choice: restore by replacing, add to current progress, or cancel. No default. |
| An unrelated generation | Required choice: combine, replace (download offered first) or cancel, with both histories summarized. The learner's other browser and someone else's file look alike. |
| Newer schema or rules, invalid events, a missing event (`requireComplete`), or a known ID with different content | Refuse the whole file and write nothing |

#### 3A. Event model and deterministic replay

**Complete · model only.** Production storage, UI and learning behavior are unchanged. The app does not use these modules until the switch in 3B. Rechecked on main on 2026-12-24: the modules match this section, their 106 tests pass, and 12 simulated learners over 180 days on full MVP data (185,422 events, 1,440 placed lessons) replay with 0 differences. The timings and the defect-detection checks below were not repeated.

- [x] `model/events.ts` defines recorded events, validation, recording with honest times and v1 conversion. A v1 event's ID comes from its key-sorted content and the ID before it, which it names in `after`. Repeated events with identical content stay separate, copies that diverged share only the IDs before that point, an earlier download of the same log gets the same IDs, and migrating twice is identical byte for byte.
- [x] `model/merge.ts` combines events by ID, refuses two different events with one ID, applies the five replay rules and derives active skips. `model/history.ts` orders events, rejects contradictory times and finds missing events. `learner.ts` (`eventDay`) uses a recorded `localDate` and otherwise infers it as before. `simulate.ts` accepts an initial log, such as a placement batch.
- [x] `model/events.test.ts` (18), `model/merge.test.ts` (83) and `model/migrationCheck.test.ts` (5) cover idempotent and repeated delivery, conflicting IDs, cloned storage, the cycle example, backward clock corrections, equal timestamps, a slow clock against a synced miss, midnight and a Toronto-to-Shanghai flight, two-device reviews, first attempts, lessons and overlapping placement batches in every arrival order, observed-remove skips, rules versions and 24 randomized multi-device scenarios with offline overlap and slow clocks. A further 60 random two-device histories are compared with a separately computed schedule, because agreeing for every arrival order does not show that the result is right.
- [x] **Single-device compatibility.** Migrated simulated learners replay to a state identical to today's, with and without a placement batch, on the sample tests and on full MVP data. Full data covered 12 simulated learners over 180 days, 183,845 events including 1,440 placed lessons. There were 0 differences. The simulator never sets its clock back. About 142 ms per learner for conversion and replay (Node 24.6, Apple M4). Logs with several lessons no longer taught, and a missed card relearned after a clock was set back, also match.
- [x] **Tests detect defects.** Removing or weakening each behavior failed at least one test: the replay rules, including early "Close" answers and meaning and choice cards, misses always counting, the order of events, restores' word scope (two variants), conflict refusal, chaining and key order in v1 IDs, recorded dates and the newer-rules refusal.
- [x] **Checks run.** 259 Vitest tests in 22 files, type check, production build, size (121 KB app and 556 KB lesson data gzipped) 75 Chromium and 132 WebKit tests passed.
- [x] `node scripts/migration.ts FILES` (in `web/`) checks private v1 downloads without writing anything. It confirms that each converts, keeps every event, converts identically twice and replays to the state the app shows. If times were rejected, it lists them and every changed due date, and fails on any other difference. Run it on consented exports, never check them in.
- [x] **Review corrections (2026-12-24).** A review reproduced eight problems the tests had missed. Fixed: a repeated lesson lost readings only it taught; an early answer could still promote a card when the same offline device had moved it last, or in two copies of one v1 log; a placement hid a later failed lesson; newer skips and unknown newer kinds were not refused; times without a time zone were accepted (`parseEvents` now checks all of a file). Single-device replay is unchanged on full MVP data: 12 simulated learners over 180 days, 185,483 events, 0 differences.
- [x] **Order under wrong clocks (2026-12-24).** `after`, chained v1 IDs and rejected times, as described above. An answer with a rejected time and no known earliest time (a device's first, or one stamped before the trusted time ahead of it) makes the cards it creates due at once without a step. Single-device replay is identical to the app's on full MVP data: 12 simulated learners over 180 days, 185,483 events, 0 differences, no times rejected. For 15,690 events, replay took a median 108 ms and the one-time conversion 328 ms (Node 24.6, Apple M4). Removing or weakening each of 32 new behaviors failed at least one test.

#### 3B. IndexedDB storage, migration and export

**In progress · 4 of 5 pull requests built.** Replaces the v1 localStorage log with recorded events in IndexedDB. The app does not use the new storage yet.

Five pull requests. Only the last one touches a learner's progress.

1. **The new storage** (merged, PR #17), `model/eventStore.ts`, tested in real browsers and not connected to the app.
2. **Prepare the app** (merged, PR #18). The app saves through one interface, `model/progressStore.ts`, still to the v1 log and byte for byte as before. The only visible change is a download button on the damaged-progress page.
3. **Build the move, unconnected** (merged, PR #20). `model/moveProgress.ts` moves progress to the new storage and back, and `npm run try-move -- FILE` tries both on a downloaded copy in temporary browsers. The app does not load either (`model/unconnected.test.ts`).
4. **Safety pieces, unconnected** (implemented). A time limit on every database request, reading progress without moving it (`look`), and choosing a copy (`compareCopies`, `chooseCopy`). Separate from the switch because choosing a copy deletes the other one.
5. **The switch** (next). Connect the app, running `move` each time a tab becomes the writer, not only when it opens. Save with the `generation` that `move` returned. If a save is refused as `replaced`, run `move` again, and check whether the answer is already there before saving it again. Then add the messages, downloads, `pilot.ts` support for the new format and handling of several tabs. Open the database through `withTimeLimit`. When progress has moved but cannot be reached (`unreachable`), show an error with a way to try again, never the original kept in the marker. Add the page for choosing a copy (below). Include a tested one-line setting that runs `moveBack` instead of `move`, to undo the switch, and `npm run try-app -- FILE`, which opens the app on a copy of a learner's progress in a temporary browser. Nothing run from the switch's folder may use port 5173, where a learner's real progress may be. Measure how long a save takes on a real phone. If closing a tab could realistically lose an answer, propose the simplest fix. The phone checks must pass before public release but do not block the merge.

**Which copy is the real one.** Until the marker is written, the old progress is. After that, the new one is. If anything fails before the marker, the learner keeps practising on the old progress, is offered a download, and the move is tried again the next time the app opens.

- [x] **The storage** (`model/eventStore.ts`): load, save, reset and raw reading. A save is one transaction and reports success only once the browser has completed it. Saving an ID again changes nothing if the content is the same and refuses the whole save if it differs. When a newer version upgrades the database, a tab closes its connection and says it needs a reload. No new dependency, and no in-memory version unless the switch needs one. Tested in desktop Chromium and WebKit (`npm run e2e:store`) and on every pull request.
- [ ] **Known limitations of the storage.** None loses a saved answer:
  - If something outside the app lowers the last answer number while a tab is open, later saves can hide that damage from `load`.
  - `openStore` needs HTTPS or localhost, so testing on a phone over a local network address needs HTTPS.
  - A v1 log that is empty, or that starts with a different answer, looks like a reset, and a database copy holding only copied answers is dropped. A crash just after a move could cause this by bringing back an earlier empty log, or by losing the v1 entry if an old version of the app then saves an answer.
  - The day that the copy is kept after moving back is measured by the device's clock.
  - The message after the browser closes the database, as when site data is cleared, is tested in Chromium only.
- [ ] **Background saving.** The journal saves in the background (done, `model/journal.ts`): `record` adds events to pending at once, and a failed save keeps them pending with the existing error and download. The v1 log is still written before `record` returns, so nothing changes yet. With IndexedDB, a tab killed in the milliseconds before a save commits can lose that answer, unlike today's synchronous write.
- [x] **A database request that never finishes** (`withTimeLimit` in `model/eventStore.ts`). After 10 seconds it is refused as `slow`, and whatever asked stops there. A move that ran out of time therefore cannot write its marker later.
  - Not moved yet: the learner stays on the old progress, and a copy that is written late is replaced by the next try.
  - Already moved: `move` returns `unreachable`, never the original in the marker, which lacks every answer given since.
  - A save may still complete after it was refused. Saving the answer again with the same ID stores it once.
  - **Limitation:** the marker is what says that progress has moved. If a crash just after a move brings back the old log, or it is still unclear which copy is right, and the database then does not answer, the old progress is used. Answers given there and those in the database are both kept, and the learner is asked to choose.
- [x] **If `checkMigration` fails, the learner stays on the old storage (decided 2026-12-24).** The check stays strict, nothing is changed, and a download is offered. Some learners may therefore stay on the v1 log for good: their history does not change, so it fails every time. The app must keep the v1 saving code for them, and they cannot use what the v1 log cannot hold, such as skips and imported histories.
  - **Known cause:** two tabs saved the same work, possible only in a browser without Web Locks. If both saved the first read of 不是, even both right, today's app counts two new words that day and two first attempts, and replay counts one. The due date is the same unless the second read came within 30 minutes of seeing the pinyin (a `primed` answer): then replay also gives 不是 a different date. If both saved the lesson for 不, the day's lesson count differs, and a failed second time also changes the card, because replay counts a miss. Reproduced with small synthetic logs. No real save has failed.
  - **Revisit the rule** when the first real save fails the check, or before 3C or 3D ships, whichever comes first. Decide then whether differences only in counts, with every due date the same, may pass. The old saving code can be removed only once no learner needs it.
- [x] The first event after a migration names the last v1 event in `after`. A reset starts a new device ID.
- [ ] Write `after` on the first event after an import (this device's last event and the last imported ones) (3C).
- [ ] If saved progress is missing an event (`Replayed.missing`), open the app, warn the learner and offer a download.
- [x] Sequence numbers are assigned and the store's generation is checked inside the save transaction. Each event is its own record, keyed by ID, so no save rewrites existing events and a retried save cannot duplicate a grade. A save planned under an older generation, after a reset or replacement, is refused.
- [ ] Offer the answers of a refused save as a download, never reattached.
- [ ] Keep the `huiyi.writer` Web Lock: one tab grades and places. Use BroadcastChannel only to tell other tabs to reload. Correctness must not depend on a notification arriving before another tab commits. Without Web Locks keep the existing fallback: every tab writes, and a session open in one tab ends when another saves. Test simultaneous grading of the same card in two tabs, with and without Web Locks, and with notifications delayed or lost.
- [x] **The move** (`move` in `model/moveProgress.ts`). It converts the log in memory and verifies that replay matches (`model/migrationCheck.ts`, which allows only due dates changed by rejected times). It then writes the converted events in one transaction, reads them back, checks that the v1 log has not changed, and replaces it with a marker that holds the original byte for byte. Old builds refuse the marker and stop saving. The original stays outside the database, so damage there does not take it too. A reset deletes it.
- [x] **Interrupted move (revised 2026-12-24).** A move cut short is not continued or merged: the next try copies the v1 log again. A copy is replaced or removed only if one of these holds, and only if its contents are still the ones checked (tested in the same transaction):
  - every answer in it is in the v1 log, in order. This covers an unfinished move, also if the learner went on with the old log, and an unfinished move back, which therefore finishes by itself;
  - it holds copied answers only, and the v1 log was reset since.
- [x] **Two copies that differ.** If the marker is gone but the v1 log is exactly what was copied, the marker is written again. If a v1 log deleted by a reset reappears, it is not brought back. In every other case the move stops as `unclear` and changes nothing: for example, the database has answers recorded there and the v1 log has others.
- [x] **Choosing a copy** (`compareCopies` and `chooseCopy` in `model/moveProgress.ts`). For each copy: the number of answers, the latest one, how many only it has (a lesson or answer and its "new word" mark count as one), and its exact text for a download. A copy that has every answer of the other is suggested. The choice is one step, so a closed tab leaves it done or both copies still there. It is refused if either copy changed since it was shown. If one copy is damaged, only the other can be chosen, and what would be lost cannot be counted. A database from a newer version, or one that does not answer, is never offered for deletion.
- [ ] **The page for choosing (the switch).** Before deleting the other copy, say how many answers exist only in it, or that they cannot be counted, and offer its download there. After the choice, run `move` and go to Home.
- [ ] Old and new versions: a newer database version asks older tabs to reload, and events from newer rules make a tab read-only. No automatic downgrade.
- [x] **Moving back** (`moveBack`). To undo the switch, release a prepared version that calls it. It writes every answer in the v1 format, including those given after the switch. The database keeps a copy for a day, because a browser crash can undo the last seconds of local storage but not of the database (reproduced by killing Chromium; not tested in WebKit). Call it on every start, under the writer lock, so that it also removes that copy. Reverting the code is not enough: the old app shows an error at the marker. Two things the v1 log has no place for are lost: event IDs, and the recorded local date, which is worked out from the time again. If a wrong clock was corrected in the move, the old dates return. This stops being possible once skips or imports ship.
- [ ] Download the new format and, on any read failure, the raw stored data. Never silently replace corrupt data or load an older copy. Ask the browser to keep site data after the first completed session.
- [ ] **Verify.** Absent data, current and unknown schema and rules versions, failed reads, quota denial, interrupted migration before and after the commit (including an old tab that appends, resets or replaces), blocked locks, simultaneous tabs, takeover, suspended tabs, delayed notifications, reset with pending data, repeated confirmations and mixed app versions. Chromium and WebKit, then a real iPhone (Safari) and Android phone (Chrome). Measure save and replay on long logs on phones against v1.
- [ ] **Check a longer real save** before the switch reaches learners. One real save has passed `scripts/migration.ts` twice on 2026-12-24, first at 38 events and then, after more practice, at 67. No differences and no rejected times. This is still one short history: one device, used on two dates (December 19 and 24). Run the check on a save from weeks of use, and on consented downloads from other learners.

#### 3C. Import, export and recovery

**Open.**

- [ ] Implement the generation table above with a preview: new and duplicate events, date range, lessons and words. Validate the whole file before writing anything.
- [ ] **Make replay of unsynced histories fast before import ships.** Two devices that never synced, with 31,233 events, took 16 s to replay on an Apple M4, and three with 46,918 took 31 s: `history.ts` (`knownOrder`) searches back through the history for each early answer. Stopping at the oldest event looked for cut this to 4 s and 7 s in a trial, which is not enough. One device's history (15,626 events) takes 0.2 s.
- [ ] `pilot.ts` reads both formats and takes first attempts from replay, not the raw `first` flag. Two devices can record a first attempt at the same word.
- [ ] When the same device and sequence arrive with a different event ID (copied browser storage), keep both and switch this store to a new device ID for future events.
- [ ] `exposure.ts` (`recentExposure`) stops at the first event older than 30 minutes, which assumes time order. Make it hold for merged logs whose times are out of order.
- [ ] **Verify** every row of both tables, importing the same file twice, a v1 download of a migrated log, a pre-reset backup, an unrelated file, explicit recovery from a backup, truncated JSON, invalid fields, duplicate targets and orphaned readings.

#### 3D. Reversible skips and optional Quick Check

**Open · product decisions pending.** Decide reading-only teaching and its daily accounting, and how learners select already-studied words outside the sweep (proposed: a dictionary action with a restore list).

| Situation | Result |
|---|---|
| Confirm unseen target | Suppress that word's lesson prompt, unlocked read, reinforcement and meaning practice until restore. No lesson event, allowance use, mastery, exposure from the action alone or implicit evidence. Dictionary lookup remains available. |
| Prior history or overdue | Keep all events, grades, first attempts, vocabulary, lapses, daily counts and due instants. Remove read and meaning targets before queue limits, backlog throttling, due totals, countdowns and reminders. Preserve earned progress. Under Step 10 omit skipped words from both counts unless independently qualified. |
| Shared prerequisite | At the normal teaching point offer a reading-only introduction for missing readings needed elsewhere. Skip unused readings. Only explicit study introduces them and starts missing choice cards at the usual one-day interval. Preserve existing choice dates. No anchor read or vocabulary event. Use an eligible context or teach the character directly. Defer choices lacking a fair context and omit them from due counts. |
| Multiple readings | Excluding 银行 `yin2 hang2` leaves 进行 `jin4 xing2` untouched. Neither character card (行 háng or 行 xíng) is a word exclusion. Only one lexical reading per simplified spelling is currently indexed for practice. Do not manufacture alternate cards. |
| Restore months later | Remove only the exclusion. Old overdue cards return immediately subject to normal exposure, limits and retirement. Future dates stand. A never-studied word follows normal prerequisites. If all its readings were introduced separately, offer a first read even if its lesson counts as done. Keep restored anchors out of unlocked-word transfer metrics unless independently eligible. |
| Quick Check and sessions | Preserve the diagnostic's first-answer, assistance, trust and scheduling rules. Only an explicitly confirmed placement schedules eligible lessons. Skips never result from a score. Warn before ending a paused session for a confirmed placement or a skip that invalidates its queue. Preserve unrelated sessions, completed answers and reveal guards. Restore affects the next plan. |
| Export, import, reset | Download a complete portable save with skips and restores, omit drafts and previews, distinguish pending changes. Update pilot tooling for both formats. **Revised:** import merges compatible histories by event ID after a preview and asks for an informed choice otherwise (3C). Replacement is explicit and offers a backup first. Legacy files have no skips. Confirmed reset starts a new generation, empties history and skips together, invalidates drafts and previews across tabs and retains display preferences. |
| Multiple tabs | Only the lock holder writes. Readers refresh on change and reread on takeover. Revalidate plan, draft and save generation before confirmation. Ignore an already-applied draft after a crash between the durable write and tab cleanup. Refuse stale operations and offer reload or recovery. **Revised:** IndexedDB transactions assign sequence numbers and check the generation, so concurrent saves cannot lose events even without Web Locks (3B). Without a lock, keep the existing fallback: every tab writes, and a session open in one tab ends when another saves. |

A reading-only introduction needs explicit v2 replay semantics. For example, a later study of 不 could record `{"kind":"introduction","at":"2026-12-21T15:00:00Z","word":"不","pinyin":"bu4","readings":["不|bu4"]}`. Record only readings actually shown, count one study unit against the daily lesson allowance and record actual exposure. Reconcile taught keys independently of the anchor. Do not claim anchor recognition, add a word card, generate transfer evidence or count it as a normal lesson in pilot results. Distinguish prerequisite completion from word success. Keep skipped-only anchors out of planning without falsely marking them done. Compute demand from all non-excluded curriculum words, including later anchors, using positional readings. Re-evaluate after restoration. If a choice has only excluded contexts, retain its card and date without offering it. Filter contexts, examples, retries and both placement and practice plans using the same target rules. Do not suppress shared character learning globally.

Skip targets use the existing `wordKey`. Unmatched skips stay inactive and restorable. Never transfer a skip by lesson number, gloss, redirect, visual similarity or changed reading. Use the lexical word reading (一个 `yi1 ge5`), separate from mapped character readings (`一|yi1`, `个|ge4`). Build the skipped set once per committed change for constant-time checks. The UI records a skip only for a word that is not already skipped on that device. A restore names that device's active skip IDs. A skip that fails to save is shown as failed and is never saved silently with the next answer.

- [ ] **Prove eligibility and recovery in model tests.** Test the behavior matrix with all anchors, shared and unused readings, mixed anchors, polyphony, changed curricula, overdue and retired cards, exposure before and after reveal, active sessions, empty queues and draft recovery. Bind drafts to the current generation and effective eligible pool, preserving compatible edits. Include concurrent skip and restore from two devices. Verify export round trips, reset and pilot compatibility.
- [ ] **Only after compatibility and model gates pass**, connect reversible exclusions and the restore list to the interface. Then make “Skip selected words” primary and “Quick check” optional with separate explanations and confirmations. Keep revision controls. Verify keyboard, translations, accessibility, both themes, mobile and desktop, reminders and counts. Rerun [Phase 5](#5-placement) simulations with and without the diagnostic. Separate false claims, later recovery and manual restores. A permanent exclusion cannot recover through a scheduled check.

#### 3E. Release verification

**Open.** Each stage has its own checks. This is the final pass before the pilot uses the new storage.

- [ ] Run `scripts/migration.ts` on consented pre-upgrade exports and compare raw events, card keys, steps, due dates, daily counts, vocabulary, independent evidence, pilot metrics and pending exports. Never check in private files.
- [ ] Repeat the 3B device checks on the release build. Rerun the full applicable suite, simulations and `compat.ts`, and confirm a rollback build reads the new store.

**Superseded proposal (historical, reviewed before approval).** The review first compared four storage options:

| Option | Trade-off |
|---|---|
| Extend the v1 event array | Ordered, single write, easy audit. Existing validators reject new kinds and replay assumes the final branch is a review. Overloading a grade or `placed` changes scheduling. Repeated toggles grow the log. A new format would still be necessary. |
| Separate versioned keys | Simple independent preferences and readable legacy log, consistent with Step 1. Old clients ignore exclusions. Reset, import and related writes can split, requiring generation matching and repair. More failure cases and independent sync conflicts. |
| **One versioned document in the existing slot** | One replacement covers log and exclusions, one notification and one export. Keeps replay, validation and the current writer path. Old clients reject the object. Requires a compatible rollback build. Synchronous full-document cost grows with history. |
| IndexedDB | Transactions can protect concurrent updates across stores and allow incremental writes. Adds async startup, migrations, blocked upgrades, recovery and tab coordination. Revisit for measured browser stalls, storage pressure, large collections or required safe concurrent writers without locks. It cannot coordinate an old localStorage writer by itself. |

Use the existing key as a compatibility boundary. Keep the v1 array readable and unchanged until a confirmed operation needs v2. This **changes the Step 1 physical storage recommendation**, retaining separate logical concerns. A new key with an untouched live v1 log would allow old clients to write an invisible second history. A single [Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html) replacement avoids split keys but does not lock a read-modify-write sequence or guarantee recovery after device loss. Keep [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API). Reconsider [IndexedDB transactions](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology) if the constraints change.

It proposed one versioned document (`schema`, `generation`, `revision`, `events` and an `exclusions` snapshot) under `huiyi.events.v1`. The approved architecture above replaces that document, the snapshot and the revision counter.

**Later extensions, no new infrastructure now.** Keep correctable spoken familiarity by intended sense separate from vocabulary, listening and spelling. Missing reports remain unknown. Preserve first-read and assistance evidence against the actual form shown. Future collections reference shared targets, including an explicit registry for out-of-course entries. Removing membership never erases progress or restores a skip. Map to curated identities only when verified. Share meaning across verified script equivalents while distinguishing different written forms for reading. Event identity, ordering, reset and restore conflicts and duplicate handling are now defined above. Account deletion records and the sync protocol come with accounts at the end of 1.0.

## Step 4. Link Home progress headings to word lists

**Partial · counts exist. Destinations and individual explanations are open.**

- [x] Verified `web/src/home.tsx` and `session.ts` (`progress`). The five figures and lesson total use different units.
- [ ] Replace the combined note with touch- and keyboard-accessible explanations. Derive each list and count from the same filter.

| Destination still to build | Verified membership and proposed explanation |
|---|---|
| [ ] Introduced character readings | Each introduced character + reading, including placement. Link to words using that reading. |
| [ ] Recognized character readings | Current choice cards at step 3 or higher. You reached the 16-day rung for choosing this character by reading. |
| [ ] Introduced words | Current reading cards, including placed words still awaiting a first check. |
| [ ] Mastered words | Current reading cards at step 3 or higher. Your self-graded reading reached the 16-day rung. |
| [ ] New vocabulary | Latest “new” responses for current word readings, even if a meaning card later retired. |
| [ ] Lessons done | Completed lessons or lessons whose new readings are all introduced. Show the lesson and anchor. |

- [x] `scheduler.ts` uses 1, 3, 7, 16, 35, 80, 180 days. The rung is neither time remaining nor a direct measure of retention. Mastered choice and meaning cards retire. Word reading continues. `97358f9` already replaces zero due with a live next-review countdown when scheduled.
- [ ] **Conflict** — a flat word list cannot explain a character-reading total. Link each heading and number to its actual unit, then offer word drill-down. Check empty states, count parity, browser Back, focus, long translations and no scheduled reviews. Keep the scheduler unchanged.

## Step 5. Evaluate Mandarin voices and add dictionary audio

**Open · audio integration absent.**

- [x] **Superseded prototype** — `88ebeb9` used browser `zh-CN` speech for whole words. Historical `web/src/audio.ts` and `docs/learning-design.md` describe playing 真的 for 的 and 53 missing safe stand-ins. `99d9552` removed audio. Device variation and one answer leak were reported. The leak was not independently reproduced. There is no production voice, clip manifest or scored listening bank today.
- [ ] Check historical fixtures against today's targets. Never substitute a different word. Use the Step 1 baseline and distinguish unique recordings from dictionary rows.
- [ ] Before scoring, extend exposure to audible playback, including partial playback, previews, assessment and rapid navigation. Track the word and relevant readings, guard both lesson and read paths and freeze the first attempt before help. Test failed starts separately, muted or interrupted playback, replay after reveal, same-tab reload and the 30-minute boundary.

**Start with a local listening test. Stop for voice approval before production work.** Steps 6, 7, and 9 will reuse the same audio. Have reviewed clips ready before piloting those features.

### Local experiment

> Claude, run only the local experiment in step 5. Give me the listening page and your findings, then wait for my decision.

- [ ] Compare [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M) and [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh). Check whether another local model offers better Mandarin pronunciation or control. Document model and voice versions, training data provenance, dependency licenses, and terms for distributing generated clips. Cite primary sources and flag unresolved questions.
- [ ] Compare ordinary text input with explicit pronunciation control. Test converting HUIYI’s verified pinyin into the model’s [phoneme input](https://github.com/hexgrad/kokoro/blob/main/kokoro/pipeline.py). Listen to the result. Correct input alone cannot verify the recording.
- [ ] Shortlist several male and female voices. Generate the same roughly 50 items per voice on the Mac. Include complete words and short sentences so listeners can hear natural tone changes.

| Listen for | Examples |
|---|---|
| Isolated syllables and four tones | 妈、麻、马、骂、吃、去 |
| Different readings of one character | 行 (xíng / háng)、长 (cháng / zhǎng)、还 (hái / huán) |
| Readings in context | 银行、行走、重新、重量 |
| Neutral tones and tone changes | 朋友、知道、你好、不是、一个、一天 |
| Everyday speech and slang | 尴尬、委屈、舍不得、破防、内卷 |
| Rhythm in a sentence | 你怎么又忘记带钥匙了？ |

- [ ] **Deliver** a temporary local listening page with each item’s hanzi, intended pinyin, and side-by-side replay buttons. Let the reviewer flag wrong readings, tone errors, clipped syllables, and unnatural delivery. Rank accuracy first and naturalness second. Separate measured results from judgments awaiting a fluent listener.

- [ ] Count unique character readings, words, and assessment prompts in the available data. Measure generation speed and compressed clip sizes. Estimate total generation time and storage for the pilot and full library. Recommend a voice and a plan for hosting and correcting clips.

**Pause here.** Keep the experiment outside production code. Leave the curriculum untouched. Do not generate the full library, commit, push, or deploy. Wait for approval of the voice and approach.

### Production integration after approval

- [ ] Preserve the static browser app. Include voice credits and distribution checks in the [pilot release gate](pilot.md#release-gate) before hosting clips. Keep unreviewed audio out of scored items.

- [ ] Generate reviewed pilot clips offline. Use a manifest mapping each entry and intended reading to a versioned clip. Give 行 separate recordings for xíng and háng. Generate whole words together to preserve natural speech.
- [ ] Keep the generator replaceable. Regenerate only changed items, preserve manual corrections, and fetch and cache clips on demand. Keep the full audio library out of the initial download.
- [ ] Use only approved recordings for scored listening items. If playback fails, offer retry or skip without recording a wrong answer. Confirm every scored pilot item has a reviewed clip before launch.

- [ ] Add an accessible play/replay control next to the relevant pronunciation in word and character entries. Play only on request. Use the correct reading for the selected sense, including words such as 银行 and 行走. Stop overlapping playback and handle unavailable audio without blocking lookup.

- [ ] **Verify** correct readings, repeated taps, keyboard use, missing audio, and navigation away during playback. Test playback before a reading attempt and after reveal. Keep the original attempt's credit intact.

## Step 6. Adapt practice to words learners understand by sound

**Partial · reuse vocabulary and review replay. Spoken familiarity is new.**

- [x] `cards.tsx` already has lesson recognition, reading self-grades, a new-word toggle and meaning review. 尴尬 is anchor 1226 (`gan1 ga4`). Test both a lesson and a later read.
- [ ] **Conflict** — “Not yet” already shows the answer and ordinary self-grading follows reveal. Add a pre-meaning help or “can't read” branch. Capture the original attempt before playback and avoid awarding an independent success from the assisted response. Do not require learners to claim they understood before they can see the answer.
- [ ] Extend replay with separate, correctable evidence using Step 1’s identity rules and the approved storage format once chosen. Keep existing meaning answers and due dates. Guard lesson self-ratings against dictionary exposure before reveal. Preserve a prior report on skip or playback failure. Avoid deriving a scored listening response from self-report.
- [x] **Approved familiarity policy.** Voluntary, correctable reports from dictionary entries and lessons stay separate from vocabulary knowledge, listening scores and reading mastery.
- [ ] Add both entry points. Distinguish the intended Mandarin sense from a related home-language expression. Keep a text-only route and a way to report an unfamiliar pronunciation.

- [ ] After an unsuccessful unaided reading attempt, offer audio before showing the meaning. Ask “Did you already know this word when you heard it?” only when the answer adds information.

- [ ] Offer “I use it,” “I understand it,” “Sounds familiar,” “New to me,” and Skip. Let learners correct their answer later. Avoid asking again on every review.
- [ ] Store the answer separately from reading progress. Without an earlier report, skip, unavailable audio or an old save leaves familiarity unknown. “Sounds familiar” alone does not establish comprehension.
- [ ] For “I use it” or “I understand it,” focus on linking the sound to the written word. For tentative or new vocabulary, include a short meaning and example. Preserve ordinary practice when unknown.
- [ ] Keep the distinction between a learner's report and a scored listening exercise. A correct reading does not automatically prove comprehension.

- [ ] **Verify** two learners who miss 尴尬 get different follow-ups. Neither gets independent reading credit from audio. An edited answer survives reload, changes future practice, and leaves existing review dates intact.

## Step 7. Assess listening and reading separately during placement

**Partial · the current sweep tests claims and pinyin selection.**

- [x] Reuse `placement.ts` sampling and the no-vocabulary rule. Four pinyin choices can reward romanization skill or guessing. The simulation estimates 1.7–12.1 minutes before adding audio, using 20 seconds per screen and eight per check. It contains no human timings.
- [ ] Cap the short path by task count and measure completion with heritage speakers, including learners who cannot read pinyin. Keep the longer test optional. Reuse Step 3's draft state and Step 5's reviewed clips. Use separate items or counterbalanced sets and track cues across retakes. Never expose meaning through an accessible label on an unanswered test.

- [x] Step 3 provides same-tab resumption of the text-only sweep and checks.
- [ ] Extend resumption to listening exercises and allow skipping them. Aim for an initial check under five minutes. Extended assessment is deferrable.

- [ ] Check unaided reading with hanzi only. Record character recognition separately from reading a word aloud. Label self-rated pronunciation clearly.
- [ ] Check listening with audio and a meaning choice that requires no Chinese reading. Include “I don't know.” If playback fails, let the learner retry or skip.
- [ ] **Deferrable** — compare understanding of spoken and written sentences using comparable examples. Avoid giving away a later answer through earlier audio, pinyin, translations, or feedback.
- [ ] Show which skills were sampled and how the results change the next lesson. Use broad descriptions for small samples. Keep an inferred vocabulary estimate separate from individual word records.

- [ ] Store listening results separately from the word-level vocabulary log. Preserve the existing rule that placement answers alone do not establish vocabulary knowledge.

- [ ] **Verify** learners with matching reading scores but different listening results receive different starting practice. Test partial completion, unavailable audio, returning learners, and retakes. Never promote untested words to mastered or confirmed familiar.

## Step 8. Teach characters through familiar words

**Partial · reuse reading groups. Personal filtering is new.**

- [x] `pipeline/mvp.py` supplies up to three generic `say_it_in` words per taught pair. `lookup.ts` (`wordsByReading`) scans positional `character_readings` and orders by rank. `pipeline/families.py` groups phonetic components, `lookalikes.py` ranks visual confusables and `evidence.ts` measures transfer. None establishes that a learner understands a word.
- [ ] Check neutral tones, sound changes and ambiguous matches such as 头发 before using a group. Use the current scan at MVP scale and measure before adding a reverse index. Log displayed pronunciations even when the learner never opens a link.
- [ ] **Fixture gap** — 免费 (684) and 浪费 (925) ship now. 学费 (rank 5,501) and 电费 (18,793) occur only in the full data. Use 免费 and 浪费 for a real MVP test and a controlled fixture or approved extension for the exact example below.

- [ ] On a character introduction, after answer reveal, and in the dictionary, show up to four words the learner already understands by sound that contain the target character.

> **费 · You know this sound from**<br>
> 浪费 làngfèi · 免费 miǎnfèi · 学费 xuéfèi · 电费 diànfèi

- [ ] Prefer confirmed familiar words with the same pronunciation of the target character. Exclude the current word, duplicates, and unrelated readings. Reuse the positional grouping where validated.
- [ ] Hide the section if there are no matches. If showing generic examples elsewhere, label them as examples. Never claim the learner knows them.
- [ ] Keep examples out of unanswered tests. Opening a related word follows existing exposure rules. Leave curriculum reordering for a separate decision.

- [ ] **Verify** a learner familiar with only 免费 and 学费 sees exactly those two. Test a character with multiple readings, an empty profile, and an attempted reading before reveal.

## Step 9. Add a dedicated practice mode for familiar words

**Open · no dedicated mode.**

- [x] `session.ts`, `App.tsx` and `home.tsx` provide guided and review-only planning, held readings, reinforcement, review dates and in-app resume (`5ea488b`, `33c23e9`). The active session is React state. Reload replays saved events without restoring the exact pending queue.
- [ ] Derive a filtered queue and its count together. Distinguish due from askable after exposure holds. Decide which unintroduced targets can start without prerequisites. Never pull a future review forward. Excluding mastered words here must leave normal scheduled reads active.
- [ ] Specify refresh semantics. Reconstruct safely from saved grades or version a draft if the exact position must survive. Revalidate target, day, lock and exposure on resume. A grade yields one review event, with separate vocabulary evidence if requested.

- [ ] Add a distinct Home action, provisionally “Practice familiar words,” beside the existing practice and review choices. Explain it with “Read words you already understand when you hear them.”

- [ ] Include words marked “I use it” or “I understand it” that still need reading practice. Respect explicit skips, mastery, due dates, and existing exposure safeguards. Do not infer eligibility from a placement estimate.
- [ ] Start with an independent hanzi-only attempt. Offer audio as help, then show the written form alongside the familiar pronunciation. Use the existing scheduler for eligible results. Do not create a second review history.
- [ ] If a session is paused, preserve Resume practice and explain how to switch. If no words qualify, explain whether the learner needs to identify familiar words or has finished eligible practice. Show the next due time when useful.

- [ ] **Verify** a mixed queue with a due word, a future review, a skipped word, a mastered word, and an unknown word. Test pause, refresh, resume, and completion. Check that a single grade cannot be saved twice.

## Step 10. Show personal literacy progress

**Open · existing progress is not a personal literacy denominator.**

- [x] `firstAttempts` covers unlocked first reads only. `isMastered` tests current ladder position. Neither is a full history of independently demonstrated word knowledge.
- [x] **Approved measurement policy.** Keep scheduler and mastery calculations unchanged. Track independent reading separately. Insufficient historical evidence stays unknown.
- [ ] Before implementing Step 10, propose exact qualification criteria including recency, repeat successes, lapses, assistance, placement and legacy records. The ladder alone cannot justify “can read”.
- [ ] Reuse Step 4 filters, Step 6 reports and Step 9 eligibility. Count distinct words marked “I use it” or “I understand it”, retaining the intended sense and grouping aliases. Define how multiple readings qualify before aggregation. Distinguish remaining words from those askable now.

- [ ] Retain the existing progress headings and add a compact Home summary that links to the underlying word lists and the dedicated practice mode.

> **You can read 24 of the 40 words you marked familiar by sound.**<br>
> 16 still need reading practice. 5 are ready today.

- [ ] Use the approved numerator and explain the evidence in the details. The example above is illustrative pending qualification criteria.
- [ ] Exclude self-skipped words from both counts unless they independently meet the reading criterion. Explain exclusions in the breakdown. Show the eligible queue count separately.
- [ ] Never divide by zero or extrapolate from a placement sample. With no data, explain how to identify familiar words. Only show monthly gains if history can substantiate them.

- [ ] **Verify** the example above, an empty profile, changed familiarity, duplicates across scripts, and scheduled words that are not due. Counts must reconcile with their linked lists.

## Step 11. Expand dictionary coverage beyond lessons

**Partial · expand the searchable export independently of teaching eligibility.**

- [x] `search.ts` handles simplified, redirects, traditional matches, tone-number pinyin, folded diacritics and English short meanings. It scans records, ranks, deduplicates by simplified spelling and limits results to 50. It does not index every gloss and alternate pronunciation. `lookup.ts` (`wordLessons`) returns a single anchor or unlock role. Example occurrences can span multiple lessons, as with 男朋友.
- [x] Local raw / gzip level 6 bytes for `lesson_words.json` are 2,035,528 / 412,086. Full `words.json` is 47,335,157 / 5,663,460 and `characters.json` is 8,947,985 / 1,464,327. These are file measurements, excluding runtime indexes. Loading them eagerly would exceed the Phase 7 data budget.
- [ ] Build an allowlisted lookup export with stable reading/sense references, independent of practice eligibility. Start with reviewed records outside the cutoff. Verify gaps in character mappings (including 暖和 and 小作坊) before practice. Keep unknown fields absent. Fetch small indexes or shards on demand and measure phone memory, cold/warm latency and payload. Avoid changing `data.words` semantics just to expand lookup.
- [ ] Preserve every relevant role, including examples, via a one-to-many link. Use a genuine outside-course state instead of falling back to “example”. Check public files as well as rendered results.

- [ ] Index all supported entries in approved sources independently of the curriculum. A lookup must work without a lesson ID.

- [ ] For entries without lessons, keep definitions, pronunciation, and search fully usable. Connect the add action when personal lessons are available.
- [ ] Preserve distinct meanings and pronunciations. Deduplicate repeated source records without merging unrelated senses. Retain source attribution.
- [ ] Measure entry coverage, missing fields, search latency, and initial download size before and after. Avoid loading the full dictionary on Home.

- [ ] Apply the build’s pronunciation exclusions and source restrictions to every shipped entry, including search results, indexes and associated audio. Test an excluded word through each path, including redirects, snippets, related links, cached clips and manifests.

- [ ] **Verify** a character, a compound outside lessons, a word appearing in multiple lessons, alternate-script search where supported, and an unknown query. Report coverage limits explicitly.

## Step 12. Simplify dictionary entries and fix the Reading underline

**Partial · preserve existing previews, answers and character links.**

- [x] `023fd76` added grouped readings and example previews. `examples.tsx` selects matching pinyin with fallback. `pages.tsx` renders headword, answer, course role, reading status, tappable characters and open `Entries`. `components.tsx` shares dictionary controls across contexts. `wordStatus` only describes reading. No reviewed sense-level POS field or translated sentence corpus exists. Name flags and gloss annotations are insufficient.
- [ ] **Reported issue to reproduce** — 我国 is unlocked by lesson 54 中国. Inspect wrapping on the reported Reading surface before choosing a fix. Compare `.example`, `.hanzi-link` and `.reading-words a` in `web/src/styles.css`. A border on a padded or minimum-width control can exceed the glyph. Keep the touch area while drawing the mark on the glyph. The symptom and its cause remain unconfirmed.
- [ ] Gate the extended entry on available data. Reuse current context cues for ambiguous readings without treating them as a reviewed example corpus. Keep other pronunciations discoverable. This UI work can begin on existing entries.

- [ ] Remove the redundant Dictionary label and E keycap inside the full dictionary. Scope the shortcut to the appropriate context and test it with shortcuts disabled.
- [x] In practice, `.entries-action` already groups the label and E keycap separately from `.entries-also`. Preserve the compact preview and reserve detail for the full entry.

- [ ] Show the headword, alternate script when available, pinyin, audio when available, part of speech per sense, and a concise meaning first. For individual characters, show grammatical roles only when supported. Omit missing fields.
- [ ] Follow with a natural example, learner status, and the most useful practice action. Make individual characters tappable. Show related words and lesson links when available.
- [ ] Keep etymology, detailed frequency, secondary pronunciations, stroke order, and other reference material expandable. Keep the current sense's pronunciation visible.
- [ ] In Reading, reproduce the underline issue with 我国 (wǒguó). Keep the mark close to its own hanzi and no wider than that character. It must remain clear which row it belongs to when text wraps.

### Example full entry

Illustrative content only. Render real learner state and lesson links, and hide unsupported actions until available.

> **尴尬　尷尬**<br>
> gāngà　[Play audio]<br>
> *Adjective* · awkward, embarrassing<br>
>
> 昨天见到他的时候，我觉得特别尴尬。<br>
> [Show translation]<br>
>
> **Your progress**<br>
> You understand it by sound and recognize it in writing.<br>
> You're practicing reading it aloud without help.<br>
>
> **Characters**　[尴]　[尬]<br>
> **Related**　[难为情]　[不好意思]<br>
> **Lesson**　[Open linked lesson] · Next review in 3 days<br>
>
> [Add to collection]　[More details]

- [ ] For a word outside the curriculum, replace the lesson link with “Add to my lessons” when personal lessons are available.

- [ ] **Verify** 我国 across two rows, zoomed text, pinyin mode, a multi-sense entry, a character without a part of speech, and a word without progress. Check both themes and the compact and full views.

## Step 13. Turn dictionary entries into personal lessons

**Open · no persistent collections or out-of-course practice.**

- [x] Reuse the existing `wordKey`, card history and journal. `session.ts` (`isCurrentCard`) excludes unrecognized word readings and untaught choice targets. `curriculum.ts` remaps built-in lessons by anchor and reading.
- [ ] **Conflict** — an arbitrary dictionary record will not survive ordinary eligibility checks as a practice target. Add a validated personal target registry independent of lesson numbering and a shared eligibility check. Deduplicate built-in targets, preserve orphaned history and verify pronunciations and distractors before enabling assessment. Start with a saved list before creating a separate lesson authoring system.

- [ ] From a word or character entry, allow “Add to my lessons.” Let learners create a collection or choose one, select the intended reading when necessary, and start practice from the saved list. Include words outside the curriculum.

- [ ] **Verify** adding twice, reloading, removing a word, deleting a collection, and practicing a word that also occurs in a built-in lesson. Share progress for the same learning target. Removing a collection must preserve learning history and built-in lessons. Respect the same exposure and paused-session rules as ordinary practice.

## Step 14. Add common slang and internet vocabulary

**Partial · source entries exist outside the browser.**

- [x] Full `words.json` contains 破防 (#74,521, gaming and emotional senses), 摆烂 (#65,710, slang and sport), 内卷 (#47,326, embryology and competitive pressure) and 离谱 (#7,215, impropriety). None ships in the current lookup. No new feed is required to begin editorial review.
- [ ] Check modern nuance with fluent speakers, especially conversational 离谱. Use a dated, source-linked overlay if needed. Keep a refresh and correction path. Dictionary inclusion need not imply scored practice.

- [ ] Start with a reviewed set of expressions such as 破防, 摆烂, 内卷, and 离谱. Include contemporary senses, pronunciation, register, examples, and regional or usage notes where supported. Preserve literal meanings alongside newer ones. Record sources and review dates.

- [ ] **Verify** search, sense selection, and personal practice when available. Report coverage and how future entries can be refreshed.

## Step 15. Support both scripts in dictionary search and display

**Partial · planned for 1.0.**

- [x] Queried `search.ts` with live MVP data. 电话 and 電話 reach 电话. 頭髮, 發展, 後面 and unchanged 皇后 resolve to their simplified words. Exact traditional matching includes alternate entry forms. Substring matching uses the primary forms. Answers already show distinct traditional spellings.
- [ ] Add display preference, sense-aware disambiguation, variant indexing and tests on existing entries first. Interface language and pinyin position in `prefs.ts` are separate concerns. No full dictionary expansion is required for these tests. Apply the same policy to Step 11 additions.

- [ ] **Planned for 1.0.** Extend existing two-script lookup and display to expanded entries. Keep familiar spoken vocabulary attached to the same word and meaning. Preserve which written form was actually read.

- [ ] Show the preferred script first and the alternative beside it when different. Preserve the 电话 / 電話 regression case.
- [ ] Resolve variants by word and sense. Test 头发 → 頭髮, 发展 → 發展, 后面 → 後面, and 皇后 → 皇后. If a form is ambiguous, show the choices rather than silently choosing one.
- [ ] Preserve existing links and progress. Avoid duplicating words in search, lessons, or statistics. If full support requires a large migration, document the minimum safe change and defer the rest.

- [ ] **Verify** both directions of lookup, unchanged forms, multiple valid variants, and an existing simplified-only save.

## Step 16. Estimate vocabulary coverage of real-world texts

**Partial · the offline baseline exists. A personal text chart is deferred.**

- [x] `pipeline/parse_shiberu.py` and the 80k/60k lists provide ranks and per-million weights. `pipeline/evaluate_order.py` sums token mass for words whose character readings have been introduced, with eligible and all-ranked denominators. See [Phase 2](#2-curriculum-quality). These inputs contain no representative connected texts for scoring a learner. A dictionary match, taught pair or known sound cannot stand in for a demonstrated read.
- [ ] Obtain an appropriately licensed, representative corpus and define the learner evidence, script policy and treatment of ambiguous segmentations. Do not ship a chart from the rank baseline alone.

- [ ] **Deferrable.** Start with one category supported by representative data, such as subtitles. Document the corpus, segmentation, handling of names and unknown tokens, and whether repeated occurrences count. Show one manually checked example. Label this as vocabulary coverage. Do not claim a comprehension score. Keep the chart deferred until representative texts are available.

## Step 17. Add traditional Chinese practice

**Open · 1.1–1.2.**

- [x] Alternate spellings exist. Today's `read` key uses simplified spelling and lexical pinyin. Neither lookup nor displaying a traditional answer records a traditional attempt.
- [ ] **Conflict** — reusing the same reading key for distinct written forms would grant unearned credit. Require reviewed mappings and Step 1's migration checks. Share sense-level evidence where appropriate. No listening score or complete audio library is technically necessary to store separate written results.

- [ ] **Target 1.1–1.2.** Plan around Step 15 mappings and Step 6 shared familiarity. Pull forward only if the data and migration are ready. Introduce a practice script preference, then separate reading evidence for forms that differ. Share vocabulary meaning and spoken familiarity. Practice differences such as 认识 / 認識 without reteaching the definition. Keep regional vocabulary differences separate.

- [ ] **Verify** switching scripts preserves each form's reading history and shared meaning. A learner who reads 电话 gets no automatic reading credit for 電話. Identical forms should not require duplicate practice.

## Release check

**Open.** Run pilot safety, consent, accessibility, core experience and distribution checks before enrollment (Phase 6). Repeat the full release checks through Step 15 for 1.0, including any deferred features pulled forward.

- [ ] Run applicable pipeline tests and reproducibility checks, TypeScript, Vitest, production build, size, UI pinyin and Chromium/WebKit suites. For curriculum or scheduler changes compare old-save replay, placement and session simulations against the MVP record. Explain changes.
- [ ] Check narrow and wide layouts, both themes, English, 中文 and 中文 + 拼音 above and below, keyboard, focus, touch, zoom, Chinese input and accessible names. Separate emulation from the physical checks in Phase 7.
- [ ] Demonstrate 尴尬 end to end. Show placement, distinct follow-ups, an independent later review, matching Home lists and queue, a skip and restore. Test lookup and playback before and after reveal, modes, interrupted sessions and delayed reviews. Reconcile independent, assisted and self-reported metrics in exports.
- [ ] Confirm approved audio, distribution terms, attribution and hosted notices for every shipped source, including derived files. Meet the [pilot gate](pilot.md#release-gate) before any hosted preview. Compare initial transfers with [Phase 7](#7-interface-design) and report deferred dictionary and audio costs separately.
- [ ] Complete outstanding device, wording, placement and learner checks below. Record build, data versions, features tested, exclusions and outstanding issues. A text-only pilot cannot validate listening.

## MVP record

These phases preserve historical acceptance and evaluation results. Open items feed the steps and release check above. They are not a second development sequence.

### Decisions and learning model

- [x] Static browser app with local scheduling and exportable log. No MVP account, server or database. Keep the log portable for a possible later API. No server upload has been verified.
- [x] Simplified first. Show different traditional spellings on answers and accept traditional lookup where indexed. Retain the full local build and guard the smaller public export against g2pW dependence.
- [x] Knowing 银 and 行 does not establish reading or understanding 银行. Recognition is an app-graded character-reading choice in context. Pronunciation recall is a self-graded word reading. Vocabulary uses the learner's report and meaning reviews for new words. A first unlocked read can inform transfer evidence without establishing vocabulary knowledge.
- [x] Original dependency order was design → prototype → curriculum, learner model and supporting algorithms, then placement using the learner model, MVP completion and interface design. Phase 7 retained the interval ladder and progress format. Later exposure fixes changed which attempts advance.
- [x] Numerical targets compare engineering behavior. Simulations, agent reviews and a small pilot cannot establish teaching effectiveness.

### 0. Learning design

- [x] Historical approval of the [learning design](learning-design.md), learner experience, card types, sessions, data formats and first ten lessons. See the separate first-30 review below.

### 1. End-to-end prototype

- [x] Approved prototype `88ebeb9`. `pipeline/mvp.py` implements frequency-ordered anchor lessons, default reading and meaning selection and g2pW checks. `tests/test_mvp.py` covers export and rejection of dependencies. The current manifest and generated records pass the default exclusion.
- [x] Introductions, later reading and meaning reviews, the simple ladder and local replay still exist. `web/e2e/learning.spec.ts` covers the first 30 lessons on real data across days. Storage and scheduler unit tests passed.
- [x] Common readings take precedence over same-sound name glosses (苹果 “apple”). Preserve names in dictionary detail. Scope the rule to eligible entries within the cutoff.
- [x] Repeated the production-browser first-30-lesson flow with progress across reloads in Chromium and WebKit during Step 3.
- [x] **Superseded** — browser speech was removed in `99d9552`. See Step 5 for the controlled replacement experiment.

### 2. Curriculum quality

- [x] Verified unique introduction of all 1,870 eligible readings, including distinct readings of 行, 长 and 了. Preserve the historical byte-identical two-run result. This audit checked hashes against the manifest, which is a different check.
- [x] `pipeline/senses.py`, `mvp.py` and `curation/meanings.tsv` prioritize everyday meanings, bypass variant and classifier noise, support overrides such as 在 and prefer “but, however” for 不过. Keep blank, damaged and inconsistent gloss checks, context cues and valid alternative distractor exclusions.
- [x] [Agent-assisted review](curriculum-review.md) covers lessons 1–30, contextual exceptions and limitations. Historical review examined all 76 flagged glosses, aligned character and word selection, corrected seven everyday readings with sources (便宜 piányi, 结果 jiéguǒ) and kept bound readings from becoming defaults (似 sì).
- [x] Reran `python -m pipeline.evaluate_order`. Each value is weighted token share after **k character readings**, using [the original comparison](learning-design.md#lessons). At 300 the eligible gap is 1.5 percentage points and the all-ranked gap is 1.8. The earlier universal 1.5-point statement needs that denominator.

| Order and denominator | 10 | 30 | 100 | 300 | 1,000 | 1,870 |
|---|---:|---:|---:|---:|---:|---:|
| HUIYI, eligible | 23.4% | 34.4% | 52.9% | 71.5% | 94.6% | 100% |
| Frequency, eligible | 22.0% | 33.5% | 52.6% | 73.0% | 95.1% | 100% |
| HUIYI, all ranked | 18.9% | 27.9% | 43.5% | 60.2% | 85.8% | 95.5% |
| Frequency, all ranked | 17.8% | 27.3% | 43.4% | 62.0% | 87.1% | 95.5% |

- [ ] Evaluate conversational fit and transfer with learners. The order comparison does not measure comprehension.

### 3. Learner model and scheduler

- [x] `learner.ts`, `choices.ts`, `session.ts` and `evidence.ts` implement separate states, replay, learned distractors with visual and frequency preferences, transfer evidence and daily limits. Preserve retirement rules in Step 4 and independent-attempt safeguards in Step 1.
- [x] `journal.ts`, `storage.ts`, `curriculum.ts` and their tests cover validation, Web Locks when available, retry after save failure and remapping obsolete lessons and vocabulary. External changes can end a session. Keep one tab on insecure phone HTTP without Web Locks. Previous curriculum replay was historically checked with `web/scripts/compat.ts`. Repeat against actual previous data for migrations.
- [x] Reran `web/scripts/simulate.ts` for 120 days and five seeds against a 20-minute daily target. Typical, struggling and strong ladder means were 13.7, 15.2 and 12.6 minutes, longest 18.7, 22.8 and 17.1. Ease means were 13.5, 15.1 and 12.6. The adaptive comparison showed no consistent advantage. Keep the [ladder decision](learning-design.md#scheduler).
- [ ] **Open question: a “Learn 5 more” option after the daily lessons?** A learner who finishes the day's 10 lessons and still has time must wait until tomorrow. Extra lessons would serve them, but each one adds reviews on later days, and the 10-a-day limit was simulated without extras. Before deciding, simulate the added review time, choose whether extras also raise the limit of 10 new words a day, and ask pilot learners whether they run out. Not approved or built.

### 4. Supporting algorithms

- [x] **4a sound families** — `pipeline/families.py` labels modern pronunciation similarity (青 → 请 清 情 晴 精 睛) and suppresses weak hints (也 → 地 池). Original provisional acceptance was 48/50. Corrected export has 406 clues and 98 reliable families. `pipeline.evaluate_families` reports 50/50, above the 90% agent-assisted target. Conservative second review scored 48/50 because of questionable Make Me a Hanzi labels for 继 (米) and 袭 (衣). Retain those [limitations](curriculum-review.md). Neither is human validation.
- [x] **4b lookalikes** — `pipeline/lookalikes.py` combines decomposition with curated simple pairs (己 已, 未 末, 人 入). 1,780 characters have suggestions. `pipeline.evaluate_lookalikes` reports 75.2% recall at five in both directions on 123 pairs, 79.7% in at least one direction, versus 0.0% nearest lesson and 0.3% random.
- [ ] Review the evaluation set with a person and improve [lookalike ranking](learning-design.md#lookalikes) to at least 80% top-five recall. Do not count the weaker one-direction metric as a pass.

### 5. Placement

- [x] Implemented the [original sweep and checks](learning-design.md#placement). A learner can also report reading an individual lesson correctly. This creates a quick check. See Step 3 for the proposed exclusion.
- [x] Reran `web/scripts/placement.ts` with five seeds. Honest profiles placed no unknown anchors. Scattered food knowledge averaged 22 known, one known shown and zero placed. This is weak coverage of uneven knowledge. The strong profile placed 287 of 1,193 known on average.
- [x] At a 60% false tap rate, an over-claimer averaged 22.2 wrong placements among 56 placed. Over seven simulated days all 111 across seeds returned, zero after a same-sitting logged pronunciation, 36 after earlier exposure, all asked again after a reported miss. Recovery depends on self-grading. These results apply only to the original placement path.
- [ ] **Unverified** — validate timing, missed known words, agreement with placement and willingness to report misses with real learners. No under-five-minute guarantee.

### 6. MVP completion and pilot

- [x] Local text-only build includes search, redirects, word and character pages, About, Sources, credits, progress download, [pilot guide](pilot.md) and `web/scripts/pilot.ts`. The historical phone check included 390 px. See Phase 7 for budgets.
- [x] License copies exist in `data/build/mvp/`. Keep g2pW excluded while training provenance remains unresolved. See [data design](data-design.md) and [README](../README.md).
- [ ] **Hosting blocked** — resolve combined CC BY-SA dictionary and frequency, LGPL Make Me a Hanzi and Unicode Unihan terms, and check HSK provenance and notices. The inspected `data/build/LICENSE` and MVP copy describe parsing but omit the derived sound clues and lookalikes requested in the [release gate](pilot.md#release-gate). Verify actual deployed files and Sources against the approved build.
- [ ] Run the two-week pilot with 3–6 consenting adult heritage speakers at different reading levels. Check pinyin and reload on each device. Explain exports and withdrawal, agree on private transfer and deletion, use participant codes and keep identifiable data out of Git. Collect weekly exports and feedback.
- [ ] Report review accuracy, sessions completed, new characters per day, independent first reads, later checks, assisted results, fit and examples of transfer. Keep evidence descriptive and disclose self-grading and sample limits.

### 7. Interface design

- [x] [Responsive Chinese Solar Futurism interface](interface.md), Shanghai day/night artwork, navigation, full branding, compact footer, philosophy panel moving right at 1,180 px, Settings and Sources. English, Chinese and Chinese with pinyin have assessment guards. See `9e845b6`, `463efde`, `f24f431`.
- [x] Arrow and WASD controls, accessible button labels, in-app resume, review only, example previews, responsive Home actions and next-due behavior are already part of the app. Preserve landscape safe areas and one-line Resume. See `controls.tsx`, `keyboard.tsx`, `styles.css`, `home.tsx` and `web/e2e/design.spec.ts`.
- [x] Historical checks include Chromium and WebKit, keyboard sessions, touch emulation, accessibility scans, UI reading checks and layouts in both themes with both pinyin positions. Phase 7 `npm run size` reported **116 KB / 150 KB** code and styles and **556 KB / 1 MB** lesson data, gzipped. Artwork and the 23 KB keycap font transfer separately.
- [x] During Step 3 the mobile menu passed five extra repetitions on each WebKit profile (10/10). The test waits for the reopened menu and clicks `.welcome-art` because the menu shifts the page. No intermittency observed in these runs.
- [ ] **Unverified** — test real iPhone and Android, landscape notch and Safari toolbar layouts, Chinese IME search, VoiceOver and Android screen reading. Obtain fluent review of Chinese interface wording. Browser emulation and accessible-name tests cannot verify speech output.

## Not in the MVP

Historical exclusions remain documented here. Steps 5, 7, 12, 15 and 17 revisit selected items.

- [ ] Accounts and cross-device sync. **Superseded plan:** FastAPI. Now planned as optional accounts in the final stage of 1.0 with a TypeScript API and Neon PostgreSQL ([architecture](#architecture-decisions)).
- [ ] Production audio playback, controls, voice settings and listening audits.
- [ ] Reviewed example sentences and the words that need them.
- [ ] Traditional-first mode.
- [ ] Handwriting.
- [ ] Ads.
- [ ] Training the scheduler on a learner's own review history.
