# HUIYI roadmap

HUIYI helps heritage speakers read words they already understand by ear. The browser app stores progress locally. The [MVP record](#mvp-record) preserves Phases 0–7 and their open targets.

**Now — Wave 7, put HUIYI online.** Approved 2026-12-30. The app work merged on 2026-12-31 in [PR #27](https://github.com/evanwlaw/huiyi/pull/27): recorded audio, opening without a connection, Send feedback and security headers. What remains of its [plan](#wave-7-plan) is publishing at `learn.projecthui.com`. Wave 6, “read the words you can already say”, merged on 2026-12-30 in [PR #26](https://github.com/evanwlaw/huiyi/pull/26): a learner marks a word known by ear, practices reading it, and sees how many marked words they can now read, for 100 everyday words. Steps 1–4 are complete. Nothing is publicly released.

## Product overview

HUIYI has working lessons, reviews, progress and a dictionary. What sets it apart for heritage speakers is learning built around words they already know by ear. It is in the ordinary app for 100 everyday words, and only the owner has tried it.

| Part of the product | Today | Steps |
|---|---|---|
| Lessons, reviews, optional Quick Check, saved progress, word lists | In the ordinary app. Not hosted | 1–4 |
| Dictionary of lesson words | In the ordinary app. Good enough for now, polish deferred | 12 |
| Saying which words you know by ear, and help that follows from it | In the ordinary app: 100 words in 26 groups, and study prompts on ten lessons. Text only | 6 |
| Learning characters through words you know | First version in the ordinary app, for the words a learner marks | 8 |
| Practicing words you understand but cannot read | In the ordinary app, for the words a learner marks | 9 |
| Personal reading progress | First version in the ordinary app: “You can read 1 of the 12 words you know by ear” | 10 |
| Audio, and checking listening separately from reading | Recorded-speech sources chosen for a later wave. Nothing in the app | 5, 7 |
| Wider dictionary, personal lists, slang, both scripts | Planned for 1.0, after the core | 11, 13–15 |
| Optional accounts and sync | Last part of 1.0 | [Architecture](#architecture-decisions) |

- **Waves.** Work is planned in waves, each with one outcome for the learner. Waves 1–6 are merged. Wave 7's app work is merged, and its launch remains. Waves 8 and 9 are the recommended order and are not yet approved.

| Wave | Outcome | Steps |
|---|---|---|
| 6, merged | The main idea works from start to finish: mark a word, practice reading it, see progress | 8, 9, 10 |
| 7, in progress | HUIYI is online at `learn.projecthui.com` for anyone to use, without an account, with recorded words to listen to and a way to report problems: [plan](#wave-7-plan), audio, [Send feedback](#send-feedback), known defects fixed, real phones, source licenses, hosting | 5, release checks |
| 8 | More to read: more words, personal lists, slang, both scripts, and a starting point based on listening as well as reading | 7, 11, 13–15 |
| 9 | Optional accounts, sync and the 1.0 release | [Architecture](#architecture-decisions) |

- **No pilot (owner decision, 2026-12-30).** There is no small-group test before release. Pilot tasks later in this document and in [pilot.md](pilot.md) are no longer planned or required for release. The safety, accessibility, licensing and device checks listed with them still apply. Until learners use the app, there is no evidence that it improves their reading, so HUIYI should not claim that it does.
- **Deferred.** Further dictionary polish, Step 16 and Step 17. Size optimization waits for loading times from real phones.

## Audit and scope

Checked the whole roadmap against `main` at `ee0482b` on 2026-12-29, after [PR #24](https://github.com/evanwlaw/huiyi/pull/24) merged Step 4, the Step 6 reports and study prompts, the Step 11 sense resolver and the Step 12 unified entries. Its three GitHub checks passed: Python tests, web types and unit tests, and storage in both engines. The full browser suites ran locally, with [current results in Step 6](#current-verification). Earlier, [PR #22](https://github.com/evanwlaw/huiyi/pull/22) delivered Step 3 and [PR #23](https://github.com/evanwlaw/huiyi/pull/23) merged all 12 audit fixes. The original audit at `7de8d2c` and its follow-up at `9d83960` provide the historical baseline. Paths start at the repository root. Model filenames refer to `web/src/model/`, UI files to `web/src/` and Python modules to `pipeline/`.

- **[x] Verified** means implemented and verified against source plus tests, generated records, direct queries or identified historical evidence. For research it means the finding was established. It does not imply learner validation.
- **[ ] Open** means not implemented unless labelled **Unverified** (implemented but unverified), **Conflict** (conflicting with existing functionality), or a pending verification task. **Superseded** denotes obsolete behavior or assumptions retained for context. **Partial** means partially implemented. Follow its separate checked and open requirements. Historical approvals and previous measurements are labelled explicitly.
- **Four separate kinds of done.** A checked item covers implementation and automated or agent-assisted verification only. Open items name what else is needed: **Production approval** (rights, hosting, reviewed data or a decision before learners get it), **Human validation** (learners, fluent speakers, physical devices) or **Deferred polish** (wanted, not scheduled, blocks nothing).
- **Original audit checks at 7de8d2c** — 586 Python tests and 149 Vitest tests in 18 files passed. TypeScript passed with `--noEmit`. Checked all four MVP output hashes against `mvp_info.json`, queried the real app indexes and reran order, family, lookalike, placement and scheduler evaluations. A direct replay confirmed the 费 schedule and transfer outcomes below. The compatibility run used the current export on both sides. It cannot certify an upgrade. No export regeneration, production build, fresh browser matrix, physical device, listener or learner study in that audit.
- [x] **Approved scope.** Prioritize the core heritage learning experience first. Keep the original step numbers. Steps 11–15 remain planned for 1.0, including wider lookup, personal collections, slang and improved traditional dictionary support.
- **Superseded by the no-pilot decision:** pilot the two-learner test on a reviewed subset with safe placement, familiarity reports, differentiated practice, independent reviews and progress. The text-only part works with synthetic learners on two lessons ([Step 6](#step-6-adapt-practice-to-words-learners-understand-by-sound)); no real learner has tried it. A local text-only trial can assess reading but cannot validate listening. Extended Step 7 testing, comprehensive Step 16 coverage and Step 17 traditional-first practice may follow 1.0.

## Wave 7 plan

**Approved by the owner on 2026-12-30, in progress.** Anyone can open `learn.projecthui.com` on a phone or computer, learn without an account, hear words and report mistakes.

1. **Licenses first.** Settled on 2026-12-30: see [license decisions](#license-decisions).
2. **App work.** Build [Send feedback](#send-feedback), opening the app without a connection, and the fixes below.
3. **Audio last.** Add recordings from the [chosen source](#step-5-evaluate-mandarin-voices-and-add-dictionary-audio) after the owner has listened to a sample. If audio is delayed, the launch goes ahead without it.
4. **Launch.** Complete [hosting](#public-hosting) and the [release check](#release-check), then publish with the owner's explicit approval.

**Merged on 2026-12-31, not published:** opening without a connection ([design](offline.md)), Send feedback ([design](feedback.md)), recorded audio, corrected pinyin that keeps progress, security headers and the license text. Two independent audits covered this work. On 2026-12-31 the owner tried version 0.7.0 on an iPhone at the [test address](hosting.md): Play, opening without a connection and Send feedback worked. Android has not been tried.

The [defects](defect-log.md) planned for this wave are closed. DEF-064 waits until the accuracy report is used and DEF-077 until sync. DEF-074 and DEF-101 are accepted.

**Known limit: Safari can delete progress.** Safari [removes what a site has saved](https://webkit.org/tracking-prevention/) after seven days of Safari use without a visit, which includes all HUIYI progress. The owner decided on 2026-12-30 not to add a Home Screen app, an iPhone tip or a backup reminder. Learners can still download their progress from Home. The lasting fix is saving progress on a server, planned with accounts in Wave 9. Until then, HUIYI must not say that progress is always safe on the device.

### License decisions

Decided by the owner on 2026-12-30, from the coordinator's reading of the licenses. This is not legal advice.

- **Combined word data: GPLv3.** The generated files mix data under CC BY-SA 4.0 and LGPL-3.0-or-later. Creative Commons lists GPLv3 as [compatible with CC BY-SA 4.0](https://creativecommons.org/compatible-licenses/), and LGPL-3.0 data can also be shared under GPLv3. Every source keeps its credit and notice. Others can reuse the data under the same license.
- **Audio** stays separate from the word data, under CC BY-SA 4.0 with credit to the speakers.
- **Shanghai artwork** was made by the owner with their own ChatGPT account. OpenAI's terms assign such output to the user.

## Public hosting

**Planned for Wave 7, not set up.** Owner decision, 2026-12-30: the working app is hosted at `learn.projecthui.com`. No account is needed, and progress stays in the learner's browser. A server for accounts and sync comes later, in Wave 9.

- [x] **Host, owner decision, 2026-12-31:** Cloudflare, uploaded with Wrangler as one Worker ([hosting](hosting.md)), the setup Cloudflare recommends for new sites in place of Pages. The word data and audio are not in Git, so merging never publishes. A release is a chosen commit with a version and a tag, tried at a preview address first. The first is 0.7; 1.0 comes with accounts and sync.
- [x] `info@projecthui.com`, the contact address on the privacy page, forwards to the owner. Tested on 2026-12-31.
- [ ] Connect the subdomain. The owner controls the domain's settings.
- [ ] Settle the address before launch. Browsers store progress separately for each address, so moving later would leave learners' progress behind unless they export and import it.
- [ ] Finish the source license and credit checks in the [release check](#release-check) before publishing.
- [ ] Verify the hosted copy on real phones: first load, offline use, updates that keep progress, export and import.

## Send feedback

**Built and merged in Wave 7 ([design](feedback.md)); hidden until a build turns it on.** Requested by the owner on 2026-12-30. A learner who sees a mistake can report it from the page they are on, without describing where they were.

- [x] Offer “Send feedback” on every page, and next to each word's details.
- [x] Let the learner choose what is wrong: pinyin, meaning, audio, something confusing, something broken, or other. A comment is optional.
- [x] Attach the page, the word with the pinyin and meaning shown, and the app version. Show the learner exactly what will be sent. Never attach learning progress.
- [x] Do not reveal an answer or count as an attempt when feedback is opened during practice.
- [x] Without a connection, say that the report was not sent and keep what the learner wrote.
- [x] **Owner decision, 2026-12-31:** reports go to a Cloudflare D1 database in the owner's account and are deleted after 12 months. The app's privacy page says so ([design](feedback.md)).

## Architecture decisions

Approved 2026-12-20. These choices set the platform for the rest of 1.0; the [persistence design](#persistence-design-review) applies them to learner progress.

- [x] **Frontend.** React, TypeScript and Vite remain the web app. A static single-page app suits a learner who studies offline, and server rendering would add nothing the lessons need.
- [x] **Language data.** The Python pipeline in `pipeline/` remains a build-time tool. It generates static lesson and dictionary files and is never deployed. No server or database serves language data.
- [x] **Local progress.** IndexedDB stores learner progress, behind an asynchronous storage interface. The earlier localStorage log is moved there when the app opens.
- [x] **Anonymous and offline learning stay fully supported.** An account is never required to learn, and every feature that works today keeps working without a network connection.
- [x] **Accounts and sync are optional and come last.** They arrive in the final stage of 1.0, after the local event log, import and export have proved themselves. Sync exchanges the same events that import merges, so the server adds transport, not new learning rules.
- [x] **Backend.** A future TypeScript API replaces the planned FastAPI backend, so the app, the API and the replay rules share one language and one copy of the merge code. The `api/` FastAPI plan is superseded.
- [ ] **Preferred candidates, reviewed when backend work begins.** Hono for the API, Better Auth for accounts, Cloudflare Workers for hosting and Neon PostgreSQL for accounts and synced events. None is adopted yet; each needs a cost, licensing, privacy and data-residency review at that point.
- [x] **Not now.** No backend, authentication, cloud sync or hosting infrastructure is built during Step 3.

### Security and privacy for accounts

**Owner requirement, 2026-12-30. Not built; accounts stay in Wave 9.** Authentication, privacy and security are designed across the whole stack before any account code is written, and the owner reviews that design first.

- [ ] **Threat model first.** List what is stored, who could want it, and how each part could be attacked or fail: browser, API, database, email, hosting, dependencies and the people with access.
- [ ] **Authentication.** Use an established library, not custom login code. Prefer methods that store no password. Cover session expiry, sign-out everywhere, account recovery and repeated login attempts.
- [ ] **Authorization.** Every request can reach only the signed-in learner's own data. Test this by trying to read and change another account's data.
- [ ] **Privacy.** Collect the least possible, say plainly what is stored, why and for how long, and let a learner download or delete everything. Learning without an account stays possible.
- [ ] **Age.** Ask for month and year of birth in a neutral way when an account is created, before collecting anything else, and do not hint at the cutoff. Thirteen is the United States threshold. In the EU, where processing relies on consent, a child needs a parent's consent below an age each country sets between 13 and 16. Decide the minimum age by country, keep only what is needed from the answer, and leave learning without an account open to everyone.
- [ ] **Data protection.** Encrypt in transit and at rest, keep secrets out of Git and the browser, limit who can reach the production database, and test restoring a backup.
- [ ] **Operations.** Rate limits, logs without personal details, dependency updates, and a written plan for a breach.
- [ ] **Independent security review** before accounts open to the public.

## Development order

Use this index for assignments. Check the individual requirements under each heading. Steps 1–2 are read-only reviews.

> **Assignment prompt**<br>
> Work only on step [number] from docs/roadmap.md. Follow the shared rules, check the implementation and report changes, verification and open issues. Follow the approval pause in step 5.

**Research only**

- [x] [Step 1. Audit the current app and learning data](#step-1-audit-the-current-app-and-learning-data)
- [x] [Step 2. Review dictionary design and data sources](#step-2-review-dictionary-design-and-data-sources)

**Home and navigation**

- [x] [Step 3. Make Quick Check optional and add Back](#step-3-make-quick-check-optional-and-add-back) — merged and verified. [Release checks](#3e-release-verification) on physical devices and other learners’ saves remain open.
- [x] [Step 4. Link Home progress headings to word lists](#step-4-link-home-progress-headings-to-word-lists) — merged and verified in emulated browsers. Physical devices remain release work.

**Heritage learning**

- [ ] [Step 5. Evaluate Mandarin voices and add dictionary audio](#step-5-evaluate-mandarin-voices-and-add-dictionary-audio) — two voices chosen for Settings and 16 private clips checked by Evan; independent review, default voice, rights and production open.
- [ ] [Step 6. Adapt practice to words learners understand by sound](#step-6-adapt-practice-to-words-learners-understand-by-sound) — reports for 100 everyday words and text-only study prompts on ten lessons in the ordinary app; audio, independent review of the meanings and learner checks open.
- [ ] [Step 7. Assess listening and reading separately during placement](#step-7-assess-listening-and-reading-separately-during-placement) — text-only sweep exists, listening open.
- [ ] [Step 8. Teach characters through familiar words](#step-8-teach-characters-through-familiar-words) — first version built on marked words; wider coverage and learner checks open.
- [ ] [Step 9. Add a dedicated practice mode for familiar words](#step-9-add-a-dedicated-practice-mode-for-familiar-words)
- [ ] [Step 10. Show personal literacy progress](#step-10-show-personal-literacy-progress)

**Dictionary and personal lessons for 1.0**

- [ ] [Step 11. Expand dictionary coverage beyond lessons](#step-11-expand-dictionary-coverage-beyond-lessons) — sense resolver merged, expanded lookup is a prototype; reviewed mappings and production open.
- [ ] [Step 12. Simplify dictionary entries and fix the Reading underline](#step-12-simplify-dictionary-entries-and-fix-the-reading-underline) — unified entries and underline fix merged; missing data open, further polish deferred.
- [ ] [Step 13. Turn dictionary entries into personal lessons](#step-13-turn-dictionary-entries-into-personal-lessons)
- [ ] [Step 14. Add common slang and internet vocabulary](#step-14-add-common-slang-and-internet-vocabulary)
- [ ] [Step 15. Support both scripts in dictionary search and display](#step-15-support-both-scripts-in-dictionary-search-and-display)

**Deferrable**

- [ ] [Step 16. Estimate vocabulary coverage of real-world texts](#step-16-estimate-vocabulary-coverage-of-real-world-texts)

**Planned for 1.1–1.2**

- [ ] [Step 17. Add traditional Chinese practice](#step-17-add-traditional-chinese-practice)

## Shared rules for every assignment

**Definition of Done.** Record defects and process findings in the [defect log](defect-log.md), not here. Verify the scoped acceptance criteria on the final code. Show regression evidence for defects, run relevant learner flows and automated checks, and resolve independent review findings. Record measured results, skipped checks and remaining limitations. Update the index, affected requirements and current design docs. For read-only work, hand off proposed edits. Check off only verified scope and distinguish local evidence, merge status, human validation and release approval.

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
- [x] `exposure.ts` replays the last 30 minutes of logged reveals across sessions. `web/src/previewExposure.ts` added per-tab `sessionStorage` previews with memory fallback at the time of this audit. Since [Step 4](#step-4-assistance-correction) they live in local storage and reach every tab. Word pages include alternate readings. Example previews, character readings and sound components count. Bare character-page links do not. Showing a word exposes its supported character readings without exposing every compound containing them.
- [x] `7de8d2c` changed `pages.tsx` to observe intersecting search results after a 500 ms input pause, including later scrolling. It supersedes recording transient matches on every keystroke. `cards.tsx` captures assistance at read reveal (`f231b82`). Opening a full entry afterwards cannot rewrite that attempt. Scheduled exposed readings are held when planning. If looked up mid-session, a primed scheduled “Got it” or “Close” leaves the check due, a miss still counts. Relearning and reinforcement are exempt. `pilot.ts` distinguishes primed evidence.
- [x] **Exposure boundary.** At the original audit, placement options were untracked. Step 3 now records the displayed target before any response, now in the shared cue storage from Step 4. A placed event itself still exposes nothing to `shownBy`. Preview visibility approximates attention. Lesson reveal checks recent placement prompts and, since Step 4, direct previews. Audible exposure remains open in Step 5.
- [x] **Historical Step 1 recommendation** (see the [Step 3 storage decision](#persistence-design-review) for the adopted design) — preserve `huiyi.events.v1`. `storage.ts` validates a closed lesson/vocab/review union. An unknown kind can invalidate a save on old clients. Start with separately versioned, validated learner preferences and evidence keyed to stable targets. Use a mapping from legacy simplified + reading to curated word/sense IDs, keep exact written form on reading evidence and keep script aliases separate from regional synonyms. Avoid mutable glosses, array offsets or lesson numbers as identity. Keep unresolved matches unknown. Only introduce sense IDs where distinctions require them.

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

**Implemented and merged.** Quick Check is optional. Learners can skip and restore words and import progress into IndexedDB. The automated checks below cover the 12 issues found after the initial merge. The release checks in 3E remain open.

- [x] `web/src/placement.tsx` supports editing the current grid, finishing the sweep early, a sampled check, results and confirmation. Only an offer to apply eligible lessons warns about ending an open session. `placement.ts` samples unfinished lesson anchors in lesson-number bands 1–100, 101–300, 301–600, 601–1000 and 1001+. Up to 30 grids of 12 rotate across bands. Fewer than 25% tapped closes a band early.
- [x] Up to 16 taps return as four-option pinyin questions. Known valid alternatives are excluded as distractors. Trust requires 75% per band, using overall accuracy for untested bands. Only tapped, trusted, non-failed lessons advance. Follow-up checks start on day three in groups of 20 lessons a day. **Superseded assumption** — no predictor promotes untapped words. With no checks the trust fallback is zero.
- [x] Back through grids and questions, including the first grid, first question and results. Return to selection, edit taps and choices and preserve unaffected earlier and later selections. See `web/src/placement.tsx` and [placement design](learning-design.md#placement).
- [x] `placementDraft.ts` reconstructs reachable screens and the sample from the saved seed. Track the cursor separately from the answers. Shuffle options by seed and lesson so shifting a question keeps its choices.
- [x] Keep initial and edited answers separate. An assisted answer or corrected miss cannot earn placement. Removed misses still constrain trust so deselecting them cannot promote the remaining taps. A removed success cannot help. Preserve the existing threshold, scheduling and placement event format.
- [x] Record the target's pronunciation and supported readings even for abandoned checks. Hold assisted practice for the existing 30-minute window. On an anchor lesson exposed by placement, offer study and Continue instead of self-credit. Preserve attempts revealed earlier. The original broad preview guard also caught ordinary lesson examples during testing. Step 4 separates ordinary examples from direct previews to preserve normal grading.
- [x] Recover unfinished work across same-tab navigation and reload with validated `huiyi.placement.v1` session storage. Confirmation alone applies results. Discard clears the draft without deleting exposures or changing learner progress. Invalid or stale drafts start over. Blocked storage limits recovery to the mounted page.
- [x] Regression checks in `placementDraft.test.ts` and `web/e2e/design.spec.ts` cover band changes, correction and deselection, retained choices, reload, empty results, existing progress, paused lessons before and after reveal, keyboard activation, pressed states, both themes and all language modes. No physical-device claim.
- [x] Initial Back and recovery verification — 586 Python and 153 Vitest tests, type check, production build, 321 UI messages, 73 Chromium and 128 WebKit tests passed. Size check reported 120 KB app and 556 KB lesson data gzipped. The unchanged [placement simulation](#5-placement) reproduced 111/111 recoveries over five seeds. It models the original no-edit path only.
- [x] Use the lesson and review header for Quick Check. Back rewinds the question position, edits rebuild the sample and results fill the bar. A paused session offers a separate resume link without a competing counter. Hide the meter for an empty sample.
- [x] `placementResults.tsx` distinguishes selected / shown words, checked words, unaided passes, words needing practice and eligible lessons. Show missed and assisted words first with original and changed choices, correct pinyin, gloss and a dictionary link. Expand correct answers on request. Displayed answers renew exposure without rewriting first responses.
- [x] Offer Apply placement only for eligible lessons. Otherwise start or resume practice, or edit an empty selection. Keep Back, Edit selection and Discard and exit accessible by keyboard.
- [x] Results verification — 153 Vitest, 75 Chromium and 132 WebKit tests passed, including mixed results, all misses, all correct, corrections, no selection, dictionary return and paused practice. Type check, production build, 328 UI messages and transfer budgets passed (121 KB app and 556 KB lesson data gzipped). Chromium axe checks found no WCAG A/AA violations under the placement container on an English check and 12 expanded result layouts (320 and 1280 px, light and dark, all three languages). A simulated reload after 31 minutes renewed exposure for 的 and blocked lesson self-credit. Physical devices and screen reader speech remain unverified.
- [x] **Approved diagnostic policy.** Quick Check is optional. A pass never silently requests a skip.
- [x] **Approved skip policy.** Only deliberate confirmation excludes a selected word/reading and its meaning reviews until manual restoration. Passing Quick Check never creates a permanent exclusion. No mastery credit or conversion of previous placements.

### Persistence design review

- [x] **Prerequisite loss measured.** Skipping 不 must not strand 不是. In the current MVP, 1,071 of 1,646 anchors introduce at least one reading used by another word, including 1,037 used by a non-anchor. 223 anchors introduce multiple readings. Replaying one synthetic `not_yet` lesson per anchor leaves 3,146 eligible first reads before session limits. Omitting only lesson 7 leaves 3,081. Omitting only lesson 2 leaves 3,140. This measures prerequisite loss, not learner outcomes.

**Behavior of the v1 storage before 3B to 3D (historical)** (paths under `web/src/`, see [learning design](learning-design.md#what-the-app-records))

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
| Explicit replacement | The browser retires its current history and starts a fresh writer generation that recognizes the imported names. |

| File compared with the store | Behavior |
|---|---|
| Store empty, as after Safari removes site data | Adopt after a preview |
| Same generation or already merged, including diverging copies from two devices | Merge by event ID after a preview. Importing the same file again reports nothing new. |
| A backup from before a reset (its generation was replaced) | Required choice: restore by replacing, add to current progress, or cancel. No default. |
| An unrelated generation | Required choice: combine, replace (download offered first) or cancel, with both histories summarized. The learner's other browser and someone else's file look alike. |
| Newer schema or rules, invalid events, a missing event (`requireComplete`), or a known ID with different content | Refuse the whole file and write nothing |

#### 3A. Event model and deterministic replay

**Integrated.** The app now uses the event model and replay rules below. Earlier 3A counts describe the model before the storage switch. See 3E for current verification.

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

**Implemented.** The app saves recorded events in IndexedDB and moves an earlier version's v1 log there when it opens. [Learning design](learning-design.md#moving-progress-to-the-database) describes how the storage and the move work. PRs #17, #18, #20 and #21 built the storage, the app's storage interface, the move and its safety pieces. The app switched in PR #22.

- [x] **The storage** (`model/eventStore.ts`): load, save, reset, import and raw reading, each in one transaction. Saving an ID again changes nothing if the content is the same and refuses the whole save if it differs. Tested in desktop Chromium and WebKit (`npm run e2e:store`) and on every pull request.
- [x] **The move** (`move` in `model/moveProgress.ts`). It checks that replay matches (`model/migrationCheck.ts`), copies in one transaction, reads the copy back, and only then replaces the v1 log with a marker that holds the original byte for byte. An interrupted move starts over from the v1 log. Tests: `moveProgress.spec.ts`, `progress.spec.ts` “the first visit moves progress”.
- [x] **A failed move.** The learner stays on the v1 log, is told so, and the move is tried again on the next visit. Test: `progress.spec.ts` “a move that cannot finish”.
- [x] **After the move, the original is never used again.** If the database does not answer within 10 seconds, the app shows an error and **Try again**. Test: `progress.spec.ts` “after the move, storage that never answers”, with an answer given after the move.
- [x] **Choosing between two copies.** Before the other copy is deleted, the page says how many answers exist only in it and offers its download. Test: `progress.spec.ts` “two copies that differ”.
- [x] **Undoing the switch.** A build with `VITE_STORAGE=old` (`src/config.ts`) runs `moveBack`. After a skip or an import from another device it keeps using the database, because the v1 log cannot hold them. Tests: `progress.spec.ts` “the undo build” and “after a skip, the undo build”.
- [x] **Background saving without losing an answer.** An answer reaches the database some milliseconds after the tap. Measured on emulated phones, a page closed right after the tap lost it (0 of 5 kept in Chromium, 1 of 5 in WebKit). Each answer is therefore also noted in local storage at the tap and saved from there when the app next opens (3 of 3 kept in every setup). Tests: `progress.spec.ts` “an answer survives a page closed right after the tap”, `journal.test.ts`.
- [x] **Failed saves** keep the answers, offer **Try again** and a download that includes them, and survive a reload. Tests: `progress.spec.ts` “answers that cannot be saved can be tried again”.
- [x] **Answers of a reset or replaced history** are offered as a download, never added to the new one. Tests: `journal.test.ts` “answers whose history another tab deleted”, `progressStore.spec.ts` “answers for progress that another tab reset”.
- [x] **Several tabs.** One tab writes under the `huiyi.writer` Web Lock. Others follow, and read the log again when they take over, even if no notification arrived. Without Web Locks the v1 log stays in use and a session ends when another tab saves. Tests: `progress.spec.ts` “one tab saves” and “without locks both tabs save”, `journal.test.ts` “two tabs open at once”.
- [x] **A missing event** is reported and practice goes on. Test: `progress.spec.ts` “a missing answer is said”.
- [x] **Newer versions.** A newer database or newer rules are refused and left alone. Test: `progress.spec.ts` “progress saved by a newer version”.
- [x] **`after`** is written on the first event after a move or an import, and a reset starts a new device ID. Tests: `progressStore.spec.ts` “two devices exchange files both ways”.
- [x] **Downloads** hold the new format, or for damaged progress the raw stored data. The browser is asked to keep site data after the first finished session.
- [x] **If the check of a move fails, the learner stays on the v1 log (decided 2026-12-24, confirmed when the switch was built).** The check stays strict. No real save has failed it. The one known cause is two tabs saving the same work in a browser without Web Locks. The v1 saving code can be removed only once no learner needs it.
- [x] **Speed on phones, on stand-ins.** `npm run phones -- FILE` compares both storages with 13,435 events (180 simulated days) on emulated phones with the processor slowed. No real phone was used.

| Emulated phone | Opening, v1 log | Opening, database | First opening, with the move | Next card after an answer, v1 log | Next card, database |
|---|---|---|---|---|---|
| Pixel 7, processor at 1/4 | 0.3 s | 1.6 s | 5.0 s | 140 ms | 31 ms |
| Pixel 7, processor at 1/6 | 0.4 s | 1.8 s | 5.4 s | 223 ms | 36 ms |
| iPhone 13 screen in Chromium, 1/6 | 0.4 s | 2.0 s | 5.3 s | 227 ms | 37 ms |
| iPhone 13 in WebKit, full speed | 0.1 s | 0.3 s | 2.5 s | 33 ms | 27 ms |

Openings and answers are medians (2–3 openings, 8–12 answers), the first opening a single time. The first answer after opening takes up to 0.4 s, as it replays everything once.

- [x] **Longer saves, on stand-ins.** `npm run learners` runs 11 simulated learners over 180 days through the app's own planning, replay, export and import, and compares every due date with a separate calculation. They stand in for saves from weeks of real use and from other learners. The move is part of two of them. `scripts/migration.ts` passes on both v1 saves (7,098 and 4,890 events) and on the one real save (67 events).
- [ ] **Known limitations.** None loses an answer that was reported as saved:
  - If a crash just after a move brings back the old log and the database then does not answer, the old progress is used. Answers given there and those in the database are both kept, and the learner is asked to choose.
  - A v1 log that comes back empty after a crash looks like a reset, and a copy holding only moved answers is dropped.
  - The day that a copy is kept after moving back is measured by the device's clock.
  - Crash behavior and the message after the browser closes the database are tested in Chromium only.

#### 3C. Import, export and recovery

**Implemented.** See [downloads and imports](learning-design.md#downloads-and-imports).

- [x] The generation table above, with a preview of the answers, dates, lessons and words in the file, how many are new and how many exist only here. The whole file is validated before anything is written. Tests: `transfer.test.ts`, `progress.spec.ts` “a download imports into another browser” and “a file of separate progress”.
- [x] A v1 backup is recognized after the move, with every answer and date. Tests: `transfer.test.ts` “of a backup from before the move”, `npm run try-app`.
- [x] Replacing states what is deleted and offers a backup first, and that backup can be imported again. Tests: `progress.spec.ts` “a file of separate progress”, `progressStore.spec.ts` “replacing puts the file in place”.
- [x] **Fast replay of devices that never met.** 20,000 events took over 16 s and must now take under 3 s. Test: `skips.test.ts` “two devices that never met”.
- [x] After an answer, only that answer is replayed. Test: `skips.test.ts` “adding answers one at a time”, compared with a full replay, also while a clock is wrong.
- [x] `pilot.ts` reads both formats and counts a lesson and a first attempt once per word, also when two devices recorded it. Test: `pilot.test.ts` “after two devices were combined”.
- [x] A file with this device's numbers that are gone here gives this browser a new device ID. Test: `progressStore.spec.ts` “importing a file with answers of this device”.
- [x] `exposure.ts` looks at the whole log, whatever its time order. Test: `skips.test.ts` “though an older answer follows it in the log”.
- [x] Damaged, truncated, incomplete and newer files are refused whole. Tests: `transfer.test.ts` “is refused whole”, `progress.spec.ts` “a damaged file”.

#### 3D. Reversible skips and optional Quick Check

**Implemented.** A dictionary action skips or restores any lesson word, with a list to restore from. If other words need a reading of a skipped word, only that reading is taught, as one of the day's lessons. Quick Check is optional. See [skipped words](learning-design.md#skipped-words). The table gives the approved behavior.

| Situation | Result |
|---|---|
| Confirm unseen target | Suppress that word's lesson prompt, unlocked read, reinforcement and meaning practice until restore. No lesson event, allowance use, mastery, exposure from the action alone or implicit evidence. Dictionary lookup remains available. |
| Prior history or overdue | Keep all events, grades, first attempts, vocabulary, lapses, daily counts and due instants. Remove read and meaning targets before queue limits, backlog throttling, due totals, countdowns and reminders. Preserve earned progress. Under Step 10 omit skipped words from both counts unless independently qualified. |
| Shared prerequisite | At the normal teaching point offer a reading-only introduction for missing readings needed elsewhere. Skip unused readings. Only explicit study introduces them and starts missing choice cards at the usual one-day interval. Preserve existing choice dates. No anchor read or vocabulary event. Use an eligible context or teach the character directly. Defer choices lacking a fair context and omit them from due counts. |
| Multiple readings | Excluding 银行 `yin2 hang2` leaves 进行 `jin4 xing2` untouched. Neither character card (行 háng or 行 xíng) is a word exclusion. Only one lexical reading per simplified spelling is currently indexed for practice. Do not manufacture alternate cards. |
| Restore months later | Remove only the exclusion. Old overdue cards return immediately subject to normal exposure, limits and retirement. Future dates stand. A never-studied word follows normal prerequisites. If all its readings were introduced separately, offer a first read even if its lesson counts as done. Keep restored anchors out of unlocked-word transfer metrics unless independently eligible. |
| Quick Check and sessions | Preserve the diagnostic's first-answer, assistance, trust and scheduling rules. Only an explicitly confirmed placement schedules eligible lessons. Skips never result from a score. Warn before ending a paused session for a confirmed placement or a skip that invalidates its queue. Preserve unrelated sessions, completed answers and reveal guards. Restore affects the next plan. |
| Export, import, reset | Download a complete portable save with skips and restores, omit drafts and previews, distinguish pending changes. Update pilot tooling for both formats. **Revised:** import merges compatible histories by event ID after a preview and asks for an informed choice otherwise (3C). Replacement is explicit and offers a backup first. Legacy files have no skips. Confirmed reset starts a new generation, empties history and skips together, invalidates drafts and previews across tabs and retains display preferences. |
| Multiple tabs | A Web Lock selects one writer. Readers refresh on change and takeover. Reset and import invalidate drafts and previews across tabs, including tabs that were away. Without Web Locks, tabs keep the v1 log and end an open session when another tab saves. They check the reset marker and log prefix before retrying. Simultaneous legacy writes still lack a transaction. |

A reading-only introduction needs explicit v2 replay semantics. For example, a later study of 不 could record `{"kind":"introduction","at":"2026-12-21T15:00:00Z","word":"不","pinyin":"bu4","readings":["不|bu4"]}`. Record only readings actually shown, count one study unit against the daily lesson allowance and record actual exposure. Reconcile taught keys independently of the anchor. Do not claim anchor recognition, add a word card, generate transfer evidence or count it as a normal lesson in pilot results. Distinguish prerequisite completion from word success. Keep skipped-only anchors out of planning without falsely marking them done. Compute demand from all non-excluded curriculum words, including later anchors, using positional readings. Re-evaluate after restoration. If a choice has only excluded contexts, retain its card and date without offering it. Filter contexts, examples, retries and both placement and practice plans using the same target rules. Do not suppress shared character learning globally.

Skip targets use the existing `wordKey`. Unmatched skips stay inactive and restorable. Never transfer a skip by lesson number, gloss, redirect, visual similarity or changed reading. Use the lexical word reading (一个 `yi1 ge5`), separate from mapped character readings (`一|yi1`, `个|ge4`). Build the skipped set once per committed change for constant-time checks. The UI records a skip only for a word that is not already skipped on that device. A restore names that device's active skip IDs. A skip that fails to save is shown as failed and is never saved silently with the next answer.

- [x] **Model.** Every lesson word skipped in turn, and five shares of them at once, on the full lesson data: each reading another word needs is still taught and nothing skipped is offered (`npm run skips`). `skips.test.ts` covers shared and unused readings, polyphony, words no longer taught, overdue cards, exposure, open sessions, restores of studied and unstudied words, and skips and restores on two devices.
- [x] **Interface.** Skip and restore in the dictionary, the list, “Skip selected words” as the main action and “Quick check first” as the optional one. Tests: `progress.spec.ts` “a skipped word is not asked”, “skipping the words selected” and “a skip that cannot be saved”, `design.spec.ts`.
- [x] **Placement simulations.** With the quick check, false claims come back: all 111 words placed wrongly over five seeds were asked again within seven days. A skipped word does not come back by itself. Only restoring it does, which the simulated learners do at random.

#### 3E. Release verification

**Audit corrections verified on 2026-12-26.** PR #23 merged the same day. Tests live under `web/src/model/` and `web/e2e/`.

- [x] **Recovery and deadlines (1–3).** Downloads keep the last snapshot and pending answers once each, including after a late commit and failed retry. Timed-out skips, restores, resets and imports abort or wait for the actual transaction result. The legacy fallback refuses to retry into reset or replaced histories. See `progressStore.spec.ts`, `eventStore.spec.ts`, `transfer.test.ts` and `journal.test.ts`.
- [x] **History integrity (4–6).** `transfer.test.ts` checks conflicting durable ordering, provisional downloads, a missing sequence despite an explicit predecessor and undo with a single foreign answer.
- [x] **Practice (7–10).** `progress.spec.ts` checks withheld readings before Quick Check, deferred restores, fair choices and the original context after a pause. `skips.test.ts` checks that an ambiguous question stays off the due list and keeps its date.
- [x] **Tabs and readings (11–12).** `progress.spec.ts` checks reset and import across tabs, a mounted legacy sweep and distinct Restore labels for 行. Separate browser probes checked the Quick Check decision screen for leaked pinyin, accessible labels and overflow in 32 combinations of engine, language, pinyin position, width and theme. `design.spec.ts` checks reload of the same history without losing selections or exposures.

- [x] **The 180-day learners.** No answer lost, no wrong due date, all copies agree, in 11 simulated learners: steady, moved from v1, moved and then skipping, skipping a lot, travelling, two devices with and without skips, two devices that never met until the end, a clock a week ahead, a clock a year back, and three devices of which one had a wrong clock. Where a clock was wrong by days, some dates differ from what a right clock would give, as [designed](learning-design.md#recorded-events-and-combined-logs), but none is later than its recorded times say. `npm run learners`.
- [x] **Two local backups.** `npm run try-app -- FILE` in isolated Chromium and WebKit preserved the current file’s 83 events and 89 card dates through import, reload and download. The legacy file’s 38 events and 28 card dates survived migration. The legacy checks also covered failed migration, choosing a copy, undo, skip, restore and import. Both source files stayed unchanged. These are two saves from one user.
- [x] **Full verification.** 315 unit tests, 113 Chromium app tests, 174 WebKit app tests and 245 storage tests passed. The WebKit run skips the Chromium-only site-clearing test. TypeScript, production build and UI pinyin passed (406 messages, 3,371 annotated characters). Gzipped transfers were 143 KB of 150 KB for the app and 556 KB of 1,024 KB for data.
- [ ] **Before public release**, repeat on a real iPhone and Android phone, and on consented saves from other learners when there are any. Stand-ins were used here: emulated phones and simulated learners cannot show Safari's own storage behavior or habits nobody thought to simulate.

**Superseded proposal (historical, reviewed before approval).** The review first compared four storage options:

| Option | Trade-off |
|---|---|
| Extend the v1 event array | Ordered, single write, easy audit. Existing validators reject new kinds and replay assumes the final branch is a review. Overloading a grade or `placed` changes scheduling. Repeated toggles grow the log. A new format would still be necessary. |
| Separate versioned keys | Simple independent preferences and readable legacy log, consistent with Step 1. Old clients ignore exclusions. Reset, import and related writes can split, requiring generation matching and repair. More failure cases and independent sync conflicts. |
| **One versioned document in the existing slot** | One replacement covers log and exclusions, one notification and one export. Keeps replay, validation and the current writer path. Old clients reject the object. Requires a compatible rollback build. Synchronous full-document cost grows with history. |
| IndexedDB | Transactions can protect concurrent updates across stores and allow incremental writes. Adds async startup, migrations, blocked upgrades, recovery and tab coordination. Revisit for measured browser stalls, storage pressure, large collections or required safe concurrent writers without locks. It cannot coordinate an old localStorage writer by itself. |

Use the existing key as a compatibility boundary. Keep the v1 array readable and unchanged until a confirmed operation needs v2. This **changes the Step 1 physical storage recommendation**, retaining separate logical concerns. A new key with an untouched live v1 log would allow old clients to write an invisible second history. A single [Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html) replacement avoids split keys but does not lock a read-modify-write sequence or guarantee recovery after device loss. Keep [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API). Reconsider [IndexedDB transactions](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology) if the constraints change.

It proposed one versioned document (`schema`, `generation`, `revision`, `events` and an `exclusions` snapshot) under `huiyi.events.v1`. The approved architecture above replaces that document, the snapshot and the revision counter.

**Later extensions, no new infrastructure now.** Keep correctable spoken familiarity by intended sense separate from vocabulary, listening and spelling ([built in Step 6](#step-6-adapt-practice-to-words-learners-understand-by-sound)). Missing reports remain unknown. Preserve first-read and assistance evidence against the actual form shown. Future collections reference shared targets, including an explicit registry for out-of-course entries. Removing membership never erases progress or restores a skip. Map to curated identities only when verified. Share meaning across verified script equivalents while distinguishing different written forms for reading. Event identity, ordering, reset and restore conflicts and duplicate handling are now defined above. Account deletion records and the sync protocol come with accounts at the end of 1.0.

## Step 4. Link Home progress headings to word lists

**Implemented and merged** in PR #24. Each label and number opens a list with its own explanation. See [Home progress](interface.md#home-progress) and [learning evidence](learning-design.md#what-the-app-records).

- [x] `web/src/home.tsx` uses the lengths of the lists from `session.ts` (`progressLists`) and `skips.ts` (`skippedWords`). In `session.test.ts`, seven introduced character readings and seven completed lessons yield eight introduced words and one mastered word.
- [x] `skips.test.ts` checks that a skip can reduce the lesson total. Completed lessons still count. An unfinished lesson with nothing left to teach drops out of the denominator.
- [x] Touch and keyboard users can open every row, including zero counts. The accessible link name includes the number. Skipped words moved from Your data to the last row of Progress.

| Destination in Home order | Verified membership |
|---|---|
| [x] Lessons done | Completed lessons or lessons whose new readings are all introduced. Show the lesson number and anchor. |
| [x] Introduced character readings | Each introduced character and reading after replay, including placement. Link to the words using that reading. |
| [x] Recognized character readings | Current choice cards at step 3 or higher, including retired cards. Open the words for that exact reading. |
| [x] Introduced words | Current reading cards, including placed words still awaiting a first check. |
| [x] Mastered words | Current self-graded reading cards at step 3 or higher. |
| [x] New vocabulary | Latest “new” responses for current word readings, even if a meaning card later retired. |
| [x] Skipped words | Each active word and reading once, including unmatched historical skips. Restore remains reading-specific. No mastery credit. |

- [x] `scheduler.ts` uses 1, 3, 7, 16, 35, 80, 180 days. The rung is neither time remaining nor a direct measure of retention. Mastered choice and meaning cards retire. Word reading continues. `97358f9` already replaces zero due with a live next-review countdown when scheduled.
- [x] `web/e2e/breakdowns.spec.ts` covers empty and populated counts, 500 placed lessons, missing or changed anchors, browser Back, scroll, focus and dictionary return. The character drill-down separates 行 *háng* in 银行 from *xíng* in 进行. Existing Home tests cover no scheduled reviews and the countdown.
- [x] Visible pronunciations use the existing 30-minute preview window. A paused review with a 31-minute visit before reveal stays assisted. A visit after reveal preserves independent credit. Offscreen rows stay unexposed.
- [x] On the full export, independent membership checks matched all six learning lists for three simulated 90-day histories. Both isolated engines showed 1,646 completed lessons and 1,870 introduced readings after placing all lessons, cleared all seven counts on reset and restored an unmatched 学费 skip after import. Layout checks covered 11 widths, both themes and all language and pinyin combinations. These are automated checks. Physical devices and human validation remain release work.

- [x] **Before the independent audit, 2026-12-27.** 319 unit tests, 120 Chromium and 181 WebKit app tests passed. Storage passed 245 checks with one Chromium-only check skipped in WebKit. TypeScript, production build, 415 interface messages, 11 simulated learners over 180 days and all 1,646 individual lesson skips passed. Gzipped transfer measured 145 KB for the app and 556 KB for lesson data.

### Step 4 audit corrections

- [x] Restoring 的 after seeing *de* uses the assisted lesson path for 30 minutes. Ordinary examples keep normal lesson grading.
- [x] Progress and dictionary links check the lexical syllable against the mapped reading. Across 4,792 words, 8,708 positions matched directly and 136 neutral positions had support, including eight classifier reductions. The display filter omitted 24 ambiguous positions including 发 in 头发 and 分 in 部分. Checking all 1,804 characters gave 8,800 of 8,823 distinct word and reading links. 看看 keeps its link through the first 看. Saved keys and generated files are unchanged.
- [x] Hold matching character and meaning reviews before planning and recheck queued reviews after each answer. Freeze help on the character pick or meaning reveal. Assisted successes leave the review due. Later lookups preserve independent answers.
- [x] Observe pinyin and meanings separately in progress and settled search results. The skipped list ignores visible padding and exact viewport contact. `web/e2e/audit.spec.ts` covers all five findings and adjacent controls in Chromium and WebKit.
- [x] **After corrections, 2026-12-27.** All 15 audit cases passed in both engines. Full runs passed 321 unit tests, 135 Chromium and 196 WebKit app checks, and 245 storage checks with the Chromium-only site clearing check skipped in WebKit. TypeScript, build, 417 interface messages, 11 simulated learners over 180 days and 1,646 individual skips passed. Gzipped transfers measured 146 KB for the app and 556 KB for data. Independent code and UI reviews reproduced all five defects on the earlier build and verified the fixes. The UI review also passed 1,584 layout checks in browser emulation.

- [x] **Character exposure.** `addWords` uses `linkedReading` for previews, queued cards and logged reveals. The full export check matched all 8,800 supported word and reading links across 4,792 words. Viewing 头发 leaves a due 发 *fā* choice available. 发展 holds it. A neutral 多少 preview leaves 少 *shǎo* available, while the full entry shows that alternate pronunciation explicitly.

- [x] **After the character exposure correction.** Both new regressions failed against the earlier implementation and passed in Chromium and WebKit. All 17 audit cases passed in each engine. The full suites passed 321 unit, 137 Chromium, 198 WebKit and 245 storage checks, with one expected WebKit storage skip. TypeScript, production build, UI pinyin, 11 simulated learners over 180 days and 1,646 individual lesson skips passed. App and data transfers were 146 KB and 556 KB gzipped. Independent review verified dictionary, Home progress and Search, including 42 adjacent exposure checks in both engines.

### Step 4 assistance correction

- [x] Pronunciation cues now live in local storage, scoped to the learner history, so a lookup in a second tab or a reload cannot be missed. Showing an answer records its own cue after that attempt's help is fixed and before the answer displays. The earlier audit corrections above remain as recorded; they described tab-local storage. See [learning-design.md](learning-design.md#what-the-app-records) for the design and its storage-failure limits.
- [x] `web/e2e/cues.spec.ts` seeds 尴尬 as a first success four days earlier, so its review is due on day 3. A second-tab lookup from the dictionary or from Progress before the reveal, and an abandoned reveal followed by a reload, each previously saved unaided credit (a retry on day 4 advanced it to day 11). They now save `primed: true` and keep day 3, or hold the still-due review for 30 minutes without inventing a grade. After expiry the same review grades as ordinary unaided credit. Controls cover the same tab, a lookup after the reveal, an unrelated word, two tabs previewing different words, reset and blocked storage.
- [x] Verification on this working tree, 2026-12-28. Against the earlier behavior the three core cases (second tab from the dictionary, second tab from Progress, abandoned reveal) failed in Chromium and WebKit, and the simultaneous-tab and reset cases also failed in WebKit; the same-tab, lookup-after-reveal, unrelated-word and blocked-storage controls passed. All 10 passed after the change in both engines. Full runs passed 326 unit tests, 147 Chromium and 208 WebKit app checks, and 245 storage checks (one expected skip). TypeScript, build and UI pinyin passed. Gzipped transfers: 146 KB app, 556 KB data. This is automated, agent-assisted evidence; independent verification is separate.

- [x] **Storage-failure follow-up, 2026-12-28.** `web/e2e/cuefailures.spec.ts` seeds the due 尴尬 review and reveals without grading while cue reads throw, writes throw, every store fails, a write fails only at the reveal and reads fail after a successful write. Before the fix, six of seven cases failed in Chromium and in WebKit (the intact-storage control passed): the retry saved an unaided success and advanced to step 2, day 11. After it all 17 cue cases pass in both engines and the retry is either held without a grade or saved `primed: true` at step 1, day 3. The suspected reset/import race is covered by a deterministic unit test: late cleanup of the replaced history leaves a new-history cue. Automated, agent-assisted evidence only.

- [x] **Second storage-failure follow-up, 2026-12-28.** Three further cases failed in Chromium and WebKit before the fix and pass after: a `localStorage` getter that throws after reads worked saved an unaided success (step 2, day 11) instead of `primed: true` at step 1, day 3; a failed-read window saved a relearning answer as `primed: true`, which replay ignores, leaving the card at step -1; and persistent read failures restarted the 30-minute window on every read. Relearning is now never primed, and one failure starts one window.

- [x] **Consolidated assistance correction, 2026-12-28.** Four changes complete the rules for when a shown answer counts as help. The current design, including its limits, is in [Independent reading checks](learning-design.md#independent-reading-checks).
  - A missed character choice or meaning is asked again at once, like a missed reading, both in the session and in a new one.
  - Showing a lesson's answer, by **Show answer** or **Not yet**, records it, so abandoning the lesson and reopening it cannot save "read correctly".
  - When storage cannot be read, each cue keeps its newest known time from memory, session storage, local storage or another tab's `storage` event. Uncertainty lasts at most 30 minutes per failure and ends when reads recover.
  - Combining a file with existing progress keeps the last 30 minutes' cues with their original times. Reset, replacement and import into empty progress still discard them, as described in the entries above.
- [x] Evidence for this correction: `web/e2e/assessment.spec.ts` has 47 cases covering the saved event, the replayed step and due date, or the absence of a grade. Before the change 19 failed in Chromium and 18 in WebKit (iPhone profile). S11 passed in that WebKit run only because of the order in which it lists stored items; with the order fixed, S11 failed in both engines in a separate run. After the change all 47 pass in both, as do 92 cases in the cue, storage-failure, audit, breakdown, progress and learning specs. 335 unit tests, TypeScript, build and UI pinyin pass. Gzipped transfers: 147 KB app, 556 KB data. Automated, agent-assisted evidence; physical devices, private browsing and real storage eviction are untested.
- [x] Independent full run of that correction (tree `bac520fb`), before the clock fix below: 335 unit tests, 204 Chromium and 265 WebKit checks (61 of them desktop design), and 245 storage checks with one expected skip passed, as did the simulated learners, skips, TypeScript, build, UI pinyin and size (147 KB app, 556 KB data). A separate probe in it found the clock defect.
- [x] **Clock set back, 2026-12-28.** 尴尬 was revealed, the clock went back five minutes and it was revealed again. The first time, now in the future, hid the second, so a retry within a minute saved an unaided success (step 2, day 11). A time still to come no longer replaces or hides one that has passed, and the review waits until exactly 30 minutes after the second reveal. The new case in `web/e2e/assessment.spec.ts` failed in Chromium and WebKit (iPhone profile) before the fix. Focused results after it: all 68 assessment, cue and storage-failure cases pass in each engine, with 338 unit tests, TypeScript, build and size (147 KB app, 556 KB data). The other browser suites were not rerun.
- [x] **Independent verification after the clock fix, 2026-12-28** (working tree `37028605`). Codex code and interface reviews found no release blocker. All 338 unit, 205 Chromium and 266 WebKit checks passed. Storage passed 245 checks with one expected WebKit skip for Chromium-only site clearing. TypeScript, build, UI pinyin (417 messages), 11 simulated learners over 180 days and skips passed. Gzipped sizes were 147 KB for the app and 556 KB for lessons. The final browser runs used emulation and did not repeat every Progress theme, language and width combination.
- **Clock limits.** Setting the clock forward again can shorten the hold. In a separate Node probe, rolling back five minutes and blocking a local storage write on the second reveal kept the review held five minutes longer than intended. No grade was awarded or saved due date changed in that probe.

## Step 5. Evaluate Mandarin voices and add dictionary audio

**Partial · offline experiment verified.** Evan chose two voices for Settings. The app has no audio. Open: independent pronunciation review before release (human validation), and the default voice, correction process, rights, hosting and integration (production approval).

- [x] **Superseded prototype** — `88ebeb9` used browser `zh-CN` speech for whole words. Historical `web/src/audio.ts` and `docs/learning-design.md` describe playing 真的 for 的 and 53 missing safe stand-ins. `99d9552` removed audio. Device variation and one answer leak were reported. The leak was not independently reproduced. There is no production voice, clip manifest or scored listening bank today.
- [x] Matched all 91 historical fixture defaults against current targets. The 4,792 taught words and 1,870 character readings yield 5,676 distinct practice pairs after overlap. Never substitute a different word for a missing recording.
- [ ] Before scoring, extend exposure to audible playback, including partial playback, previews, assessment and rapid navigation. Track the word and relevant readings, guard both lesson and read paths and freeze the first attempt before help. Test failed starts separately, muted or interrupted playback, replay after reveal, same-tab reload and the 30-minute boundary.

Steps 6, 7 and 9 require reviewed clips before piloting their audio features.

### Local experiment

- [x] Compared [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M) and [v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) locally. Reviewed alternative models, provenance and package terms. Public distribution rights remain unresolved.

- [x] Tested ordinary text and [phoneme input](https://github.com/hexgrad/kokoro/blob/main/kokoro/pipeline.py) across four voices and 50 targets. Of 400 combinations, 390 were playable from 226 recordings and 164 reuses. Withheld eight for 一天 pending independent pronunciation evidence and two for 哪儿 without verified control of the rhotic ending.
- [x] Verified offline playback, blind scoring, side-by-side replay, issue flags and score recovery in Chromium and WebKit. Measured generation time and compressed sizes and estimated pilot and library costs.
- [x] **Voice preference settled.** Private playback compared the two preferred Kokoro v1.1-zh voices on eight targets each. Evan wants both `zm_010` and `zf_001` available in Settings.
- [x] **Private pilot prepared.** A separate set has 16 clips, eight targets in each voice, and shares only 银行 and 我还没还钱。 with the preference comparison. All 16 link to their generation and quality records. 行 *háng* and 我还没还钱。 need controlled phoneme input, because ordinary text requested the wrong reading. 行走 is not a lesson word, so its clip has no lesson entry. Evan, the project's initial pronunciation reviewer, judged all 16 to sound right. That clears them for private development, not for release or scoring.
- [ ] **Human validation.** Before release, have independent fluent listeners review senses, tones, reductions, clipping and naturalness for the words and sentences below. Report whole-item accuracy out of 50 by voice and method, withheld counts and naturalness on correct items. Resolve disputed readings before approving any clip. The 16 pilot clips are the smallest first review and do not replace the 50 items.

| Listen for | Examples |
|---|---|
| Isolated syllables and four tones | 妈、麻、马、骂、吃、去 |
| Different readings of one character | 行 (xíng / háng)、长 (cháng / zhǎng)、还 (hái / huán) |
| Readings in context | 银行、行走、重新、重量 |
| Neutral tones and tone changes | 朋友、知道、你好、不是、一个、一天 |
| Everyday speech and slang | 尴尬、委屈、舍不得、破防、内卷 |
| Rhythm in a sentence | 你怎么又忘记带钥匙了？ |

- [ ] **Production approval.** Choose the default voice and approve the pronunciation approach, correction process and hosting plan. Resolve licensing, attribution and distribution before shipping clips.

**Owner decision, 2026-12-30.** Wave 6 ships without audio. Wave 7 adds recordings of real speakers from one collection, [audio-cmn](https://github.com/hugolpz/audio-cmn), instead of the Kokoro voices chosen earlier:

- Yue Tan's recordings for whole words. They cover 78 of the 100 markable words.
- Chen Wang's recordings for single syllables, about 1,700 in total.

Its README states CC BY-SA 4.0 for both. That requires credit and sharing changed clips under the same license. The original Shtooka collection's own notice has not been read. The AllSet Learning Pronunciation Wiki was considered and dropped: its footer forbids commercial use, so its clips would have to be removed if the app had ads. The owner listened to samples of both on 2026-12-30 and approved them. A word without a recording plays its joined syllables; if any syllable is missing, it has no play button.

By spelling, the collection has whole-word recordings for 3,537 of the 4,792 lesson words, so playback covers lessons and the dictionary, not only the markable words. Words with several readings need a check that the recording matches the reading shown.

Kokoro was dropped for single words because its tones were unreliable. On eight test words, the best of 99 measured voices matched the expected pitch shape on 12 of 16 syllables. The measurement is approximate and was not calibrated against listeners.

**Limits.** Keep the experiment outside production code. Leave the curriculum untouched. Do not generate the full library, commit, push, or deploy. Wait for the production approval above.

### Production integration after approval

- [ ] Preserve the static browser app. Include voice credits and distribution checks in the [pilot release gate](pilot.md#release-gate) before hosting clips. Keep unreviewed audio out of scored items.

- [ ] Generate reviewed pilot clips offline. Use a manifest mapping each entry and intended reading to a versioned clip. Give 行 separate recordings for xíng and háng. Generate whole words together to preserve natural speech.
- [ ] Keep the generator replaceable. Regenerate only changed items, preserve manual corrections, and fetch and cache clips on demand. Keep the full audio library out of the initial download.
- [ ] Use only approved recordings for scored listening items. If playback fails, offer retry or skip without recording a wrong answer. Confirm every scored pilot item has a reviewed clip before launch.

- [ ] Add an accessible play/replay control next to the relevant pronunciation in word and character entries. Play only on request. Use the correct reading for the selected sense, including words such as 银行 and 行走. Stop overlapping playback and handle unavailable audio without blocking lookup.

- [ ] **Verify** correct readings, repeated taps, keyboard use, missing audio, and navigation away during playback. Test playback before a reading attempt and after reveal. Keep the original attempt's credit intact.

## Step 6. Adapt practice to words learners understand by sound

**Partial · text-only version in the ordinary app.** Learners can mark 100 everyday words in 26 groups that share a character (`#/familiar`), correct or undo any answer, open a list of the words they know from Progress (`#/known`), and see a study prompt after missing one of ten lessons. A private pack is still supported for previews.

| What remains | Kind |
|---|---|
| Independent fluent review of the 100 meanings before release. Evan read the first 39 and skimmed the 61 added in Wave 6, and found none wrong. An agent compared all 100 with at least two independent dictionaries, found no wrong meaning and suggested seven wording changes, now applied | Human validation |
| Mappings for more words ([Step 11](#step-11-expand-dictionary-coverage-beyond-lessons)) | Production approval |
| Audio help before the meaning, which needs [Step 5](#step-5-evaluate-mandarin-voices-and-add-dictionary-audio) clips | Not built |
| Whether the wording and prompts work for real learners, and recovery on real devices | Human validation |

### Current verification

Local results for the Wave 6 application code (2026-12-30):

| Check | Passed | Skipped as expected |
|---|---:|---:|
| Python tests / unit tests | 601 / 460 | 0 |
| Ordinary build without audio, Chromium / WebKit | 401 / 462 | 64 / 64 |
| Playback and known-word practice with test clips, Chromium / WebKit | 17 / 17 | 0 |
| Build with the private pack, Chromium / WebKit | 407 / 468 | 58 / 58 |
| Storage, both engines | 295 | 1, Chromium-only command |

The app is 169 KB of 200 KB gzipped and the data 565 KB of 1,024 KB. Browser runs are emulation, on synthetic learners. Real phones have not been tested.

### Reports and storage

- [x] Both dictionary URLs offer separate reports for 行 *háng* and *xíng* when the local pack is enabled. The four direct and contextual paths passed in Chromium and iPhone WebKit. Reporting “line of business” kept “to walk” unanswered and added no learning event, also after a correction and undo.

- [x] The familiarity prototype passed 38 checks on each of the baseline and adapted Step 4 models. All 12 comparisons across three simulated histories (5,146 events) preserved original grades, dates, queues and evidence. Two learners who missed 尴尬 received different study prompts with identical review dates.
- [x] The adapted prototype reused Step 4 exposure rules across 6,780 word and single-character pairs. The old helper held 19 additional pairs. Keep 头发 separate from 发 *fā* while 发展 still exposes it.
- [x] [Separate familiarity storage](learning-design.md#spoken-familiarity-storage) preserves grade replay. Tests cover corrections, concurrent reports, undo, recovery and distinct-grade imports in both orders. All 12 stale-writer cases passed after the reconnect fix. At that stage (Wave 2) the local run passed 396 unit, 205 Chromium, 266 WebKit and 295 storage checks with one expected WebKit skip. The app used 153,417 of 153,600 gzip bytes.
- [x] Show recovery and loss warnings, handle pending and orphaned downloads, and verify that discarding one queue preserves the other. Both engines passed the discard, Reset and Import checks.
- [ ] **Human validation.** Check older-client export limits with learners and verify recovery on physical devices before release.

### Practice

- [x] `cards.tsx` has lesson recognition, reading self-grades, a new-word toggle and meaning review. 尴尬 is anchor 1226 (`gan1 ga4`). Tests cover both its lesson and a later read.
- [x] **Text-only help after “Not yet”.** The attempt is fixed at reveal, before any help shows. The answer appears without asking the learner to claim they understood, and the prompt cannot turn the attempt into an independent success. Help before the meaning needs audio and is the open item below.
- [x] Reports leave the [Step 3 event log](#3a-event-model-and-deterministic-replay) and Step 4 lesson guards intact. Each report names its exact sense, and **Skip** keeps the earlier report.
- [x] **Approved familiarity policy.** Voluntary, correctable reports from dictionary entries and lessons stay separate from vocabulary knowledge, listening scores and reading mastery. A correct reading does not prove comprehension. Scored listening is [Step 7](#step-7-assess-listening-and-reading-separately-during-placement) and does not exist yet.
- [x] Mapped senses offer “I use it,” “I understand it,” “Sounds familiar,” “New to me” and **Skip**, in the dictionary and after a lesson's reveal. Learners can correct or undo a report without changing grades.
- [x] The question asks about the use in spoken Mandarin, “even if you know a similar word in another language”.
- [ ] **Human validation.** Verify with learners that they make that distinction, for example between Mandarin and a related home language.
- [ ] Provide a way to report an unfamiliar pronunciation. Not built.
- [x] Every place a practice card was found to show another word’s pinyin now [counts as seen](learning-design.md#independent-reading-checks): the open Dictionary panel (银行 names 个 *gè*), its closed line of other readings (多少 names 少 *shǎo*), example pop-ups, sound clues, and meaning or choice cards left unanswered. Before the fix, reviewing 个 ten minutes after seeing it in 银行 saved an unaided success and moved it 7 days. Tests in both engines cover the 30-minute boundary and keep 发 *fā* independent of 头发.
- [x] A guard test requires every reading on representative cards to be recorded, and a unit test fails when a screen records in any way but the shared one. The 30 minutes run from when something left the screen, not from when it opened.

- [ ] After an unsuccessful unaided reading attempt, offer audio before showing the meaning. Capture the attempt before playback, give no independent credit for the assisted response, and keep earlier reports if playback fails. Ask “Did you already know this word when you heard it?” only when the answer adds information. Needs approved Step 5 clips.

- [x] **Unknown stays unknown.** Practice is ordinary with no report, an undone or conflicting one, a retired sense, a report on another sense of the word, or no pack. On the older progress storage, reporting is unavailable and grades are unchanged. “Sounds familiar” does not count as comprehension: its prompt starts from the meaning.
- [x] After a missed reading of 尴尬 or 银行, a [text-only study prompt](learning-design.md#study-prompt-after-a-missed-reading) follows the learner’s report. “I use it” and “I understand it” link the sound to the characters. “Sounds familiar” and “New to me” start from the meaning and, on the 银行 lesson, its existing examples.
- [x] Extend the prompts beyond two lessons and include them in the ordinary build: ten lessons now have them.

- [x] **Verified with synthetic learners.** Two learners who miss 尴尬 get different prompts. Five runs (no report and each of the four answers) with identical grades produced the same questions, card order, saved events and due dates. A corrected report survives reload, changes the next retry and leaves review dates alone.
- [ ] **Human validation.** Check with real learners that the prompts help.
- [ ] Once audio exists, verify that it gives neither learner independent reading credit and that unavailable audio leaves familiarity unknown.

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

**Partial · first version built in Wave 5, now for the 100 words a learner can mark.** After the answer on a lesson or an anchor word’s review, and on an introduction, “Words you already know with 学” lists up to four words the learner marked “I use it” or “I understand it”. See the [design](learning-design.md).

- [x] `pipeline/mvp.py` supplies up to three generic `say_it_in` words per taught pair. `lookup.ts` (`wordsByReading`) scans positional `character_readings` and orders by rank. `pipeline/families.py` groups phonetic components, `lookalikes.py` ranks visual confusables and `evidence.ts` measures transfer. None establishes that a learner understands a word.
- [x] Check neutral tones, sound changes and ambiguous matches such as 头发 before using a group. Use the current scan at MVP scale and measure before adding a reverse index. Log displayed pronunciations even when the learner never opens a link.
- [ ] **Fixture gap** — 免费 (684) and 浪费 (925) ship now. 学费 (rank 5,501) and 电费 (18,793) occur only in the full data. Use 免费 and 浪费 for a real MVP test and a controlled fixture or approved extension for the exact example below.

- [x] On a character introduction and after answer reveal, show up to four words the learner already understands by sound that contain the target character. The dictionary does not show them: Evan tried it there and preferred one page listing every marked word (`#/known`).

> **费 · You know this sound from**<br>
> 浪费 làngfèi · 免费 miǎnfèi · 学费 xuéfèi · 电费 diànfèi

- [x] Prefer confirmed familiar words with the same pronunciation of the target character. Exclude the current word, duplicates, and unrelated readings. Reuse the positional grouping where validated.
- [x] Hide the section if there are no matches. If showing generic examples elsewhere, label them as examples. Never claim the learner knows them.
- [x] Keep examples out of unanswered tests. Opening a related word follows existing exposure rules. Leave curriculum reordering for a separate decision.

- [x] **Verified with synthetic learners.** One who marked only 学校 and 学生 sees exactly those two for 学. Tests cover 行 and 发, a learner who marked nothing, and nothing showing before the answer. An independent audit found the same lesson order, saved answers and due dates with and without marks.
- [ ] Extend to 费: 免费 and 浪费 are not markable yet.
- [ ] **Human validation.** Whether the lists help real learners. Evan tried the feature and found the list after an answer right.

## Step 9. Add a dedicated practice mode for familiar words

**Partial · built in Wave 6, without audio.** Home offers “Read known words” with the number of words the session will ask. See the [design](learning-design.md).

- [x] Ask words marked “I use it” or “I understand it”, up to ten in a session, without waiting for lessons to teach their characters. Never pull a future review forward, and respect skips and the 30-minute wait after an answer was seen.
- [x] Start with the characters alone. Shorter words come before longer ones that contain them, so 女朋友 does not give away 朋友.
- [x] Use the existing scheduler and review history. Opening this mode changes nothing for a learner who does not use it: 152 saved events over four simulated study days matched the previous version.
- [x] Pausing keeps the session for Resume. When no word is ready, Home says when the next one will be, or offers to mark more words.
- [ ] **Decision needed:** a lesson answered “Not yet” leaves an earlier by-ear review date unchanged (DEF-090).
- [ ] Offer audio after the answer, once [Step 5](#step-5-evaluate-mandarin-voices-and-add-dictionary-audio) has clips. The playback code exists and stays hidden until then.

## Step 10. Show personal literacy progress

**Partial · first version built in Wave 6.** Home and the list of known words say, for example, “You can read 1 of the 12 words you know by ear.” The list shows the status of each word.

- [x] **What counts as “can read”.** The learner read the word right without help on two different days, and the most recent such day was right. Only the first attempt of a day counts, and a right answer straight after a miss does not. See the [full rule](learning-design.md#words-you-can-read).
- [x] Scheduling and mastery are unchanged.
- [x] Skipped words are left out of both numbers unless they already count. A reading the course does not teach, such as 行 *háng*, stays in the total and is labeled.
- [x] No percentage or estimate is made from a placement sample, and nothing is shown before a learner marks a word.
- [ ] Reading is graded by the learner, so the count describes what they judged, not a measured skill.
- [ ] Monthly gains are not shown. Add them only if saved history can support them.

## Step 11. Expand dictionary coverage beyond lessons

**Partial · sense resolver merged, expanded lookup is an isolated prototype.** The ordinary build ships no sense mappings and no added words. Open: the lookup export and its integration, fluent review of the mappings (human validation), and rights and data approval (production approval).

- [x] The local trial added 500 compounds in an optional 25,386-byte gzipped file. 帖子, 贴子 and `tie3zi5` reach the same outside-course entry. English search found 帖子 last among 17 results for “post”. No new practice targets were created.
- [x] The proposed versioned identity contract passed 73 cases with the Step 6 prototype. Ten reviewed sense bindings cover nine course uses and one optional use. No fluent-speaker review is recorded. Rewording a definition preserves identity. A redirect alone grants no familiarity.
- [x] The Step 11 resolver in `web/src/model/dictionaryIdentity.ts` passed 49 unit tests, 73 published cases and 296,564 comparisons with the prototype. Only an active sense yields a report target. A malformed retired reading fails validation. The optional local familiarity pack uses the resolver with a matching registry and catalog snapshot. The ordinary build ships no registry.
- [x] `familiarityPack.ts` checks the registry and catalog snapshot together, and every row against the loaded course. A mismatch, duplicate or retired sense rejects the pack, so no question appears and saved reports are kept. Tests in the app cover a missing pack, a mismatched one that later returns, and a retired sense.
- [x] The resolver leaves ambiguous, malformed and unknown references unresolved. Its unit tests cover aliases, retirement, missing packs and legacy references.
- [ ] Exercise aliases and legacy references through the app once a feature uses them. Today the pack accepts only current, exact references.
- [ ] **Human validation.** Review the mappings with fluent speakers.
- [ ] **Production approval.** Approve the reviewed mappings, their source and notices for the ordinary build.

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

**Partial · unified entries merged and part of the ordinary build.** Open: fields the data does not have yet (parts of speech, example sentences, audio) and dark-theme checks of the full entry. Further polish is deferred and blocks nothing.

- [x] **Current verification.** The [full Wave 4 run](#current-verification) includes the dictionary suites in both engines, with and without the pack, and passed without failures.
- [x] **Wave 3 record.** Local checks passed 423 unit tests, 289 ordinary Chromium checks, 350 ordinary WebKit checks and 295 storage checks with one expected skip. With the private pack, 326 Chromium checks passed. WebKit passed 386 with one timing failure comparing entries before and after the pack loaded. After waiting for both prompts, that test passed 10 times per engine per build. The complete enabled WebKit suite was not repeated then. Wave 4 repeated it: 434 passed, none failed.

- [x] Keep both dictionary URLs. Group visible definitions by reading, with *háng* first from 银行 and *xíng* first from 行动. Skip and reading status stay with the course reading.

- [x] **Baseline.** `023fd76` added grouped readings and example previews. `examples.tsx` selects matching pinyin with fallback. `components.tsx` shares dictionary controls across contexts. `wordStatus` only describes reading. No reviewed sense-level POS field or translated sentence corpus exists. Name flags and gloss annotations are insufficient. The full entry now renders its definitions directly in `pages.tsx`; the collapsible `Entries` panel remains on practice cards.
- [x] **Underline fixed.** The oversized line was reproduced on the 我国 character links and the lesson 3 example, then moved from the padded touch area to the text. `dictionary.spec.ts` measures the painted line at 320 px, with pinyin above and below and text at 100% and 200%: it is no wider than its own hanzi and stays close beneath it. It checks 我国, the wrapped look-alikes of 国 and the lesson examples, in the light theme.
- [ ] **Human validation.** Confirm the fix on the screen where the problem was first reported.
- [x] The entry leaves out what it has no data for. Context cues appear where the course has one and are not presented as example sentences. Other pronunciations are listed with their definitions.

- [x] Remove the redundant Dictionary label and E keycap inside the full dictionary. Scope the shortcut to the appropriate context and test it with shortcuts disabled.
- [x] In practice, `.entries-action` already groups the label and E keycap separately from `.entries-also`. Preserve the compact preview and reserve detail for the full entry.

- [x] The entry shows the headword, pinyin, meaning and a different traditional form first, and omits missing fields.
- [ ] Add part of speech per sense and, for individual characters, grammatical roles, only from reviewed data. Add audio after Step 5 approval.
- [x] Characters in a word are tappable. The entry shows reading status, **Skip** or **Restore** and where the course teaches the word. A character entry links words that use each reading.
- [ ] Add a natural example from reviewed sentences, which need source approval.
- [ ] **Deferred polish.** Make the lesson position a link, show related words on word entries and offer a direct practice action.
- [x] All pronunciations and definitions stay visible without a tap.
- [ ] **Deferred polish.** Add etymology, detailed frequency and stroke order as expandable reference material, if data is approved.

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

- [ ] For a word outside the curriculum, replace the lesson position with “Add to my lessons”. Waits for [Step 13](#step-13-turn-dictionary-entries-into-personal-lessons).

- [x] **Verified** in both engines: 我国 with text at 200%, wrapped links, every language mode with pinyin above and below, entries with several readings and definitions such as 行, words without progress, the full entry at 320, 390 and 1440 px, and the compact preview.
- [ ] **Verify** the full entry in the dark theme. The dictionary tests do not set it, and Step 4's theme checks predate the unified entries. Check a character without a part of speech once that field exists.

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
- [ ] Confirm approved audio, distribution terms, attribution and hosted notices for every shipped source, including derived files. Meet the [pilot gate](pilot.md#release-gate) before any hosted preview. Compare initial transfers with [Phase 7](#7-interface-design) and the provisional 200 KiB app budget, which still needs loading times from real phones, and report deferred dictionary and audio costs separately.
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

- [x] Implemented the [original sweep and checks](learning-design.md#placement). A learner can also report reading an individual lesson correctly. This creates a quick check. Step 3 added a separate, reversible skip that requires confirmation.
- [x] Reran `web/scripts/placement.ts` with five seeds. Honest profiles placed no unknown anchors. Scattered food knowledge averaged 22 known, one known shown and zero placed. This is weak coverage of uneven knowledge. The strong profile placed 287 of 1,193 known on average.
- [x] At a 60% false tap rate, an over-claimer averaged 22.2 wrong placements among 56 placed. Over seven simulated days all 111 across seeds returned, zero after a same-sitting logged pronunciation, 36 after earlier exposure, all asked again after a reported miss. Recovery depends on self-grading. These results apply only to the original placement path.
- [ ] **Unverified** — validate timing, missed known words, agreement with placement and willingness to report misses with real learners. No under-five-minute guarantee.

### 6. MVP completion and pilot

- [x] Local text-only build includes search, redirects, word and character pages, About, Sources, credits, progress download, [pilot guide](pilot.md) and `web/scripts/pilot.ts`. The historical phone check included 390 px. See Phase 7 for budgets.
- [x] License copies exist in `data/build/mvp/`. Keep g2pW excluded while training provenance remains unresolved. See [data design](data-design.md) and [README](../README.md).
- [ ] **Hosting blocked** — resolve combined CC BY-SA dictionary and frequency, LGPL Make Me a Hanzi and Unicode Unihan terms, and check HSK provenance and notices. The inspected `data/build/LICENSE` and MVP copy describe parsing but omit the derived sound clues and lookalikes requested in the [release gate](pilot.md#release-gate). Verify actual deployed files and Sources against the approved build.
- **Superseded by the no-pilot decision:** run the two-week pilot with 3–6 consenting adult heritage speakers at different reading levels. Check pinyin and reload on each device. Explain exports and withdrawal, agree on private transfer and deletion, use participant codes and keep identifiable data out of Git. Collect weekly exports and feedback.
- [ ] Report review accuracy, sessions completed, new characters per day, independent first reads, later checks, assisted results, fit and examples of transfer. Keep evidence descriptive and disclose self-grading and sample limits.

### 7. Interface design

- [x] [Responsive Chinese Solar Futurism interface](interface.md), Shanghai day/night artwork, navigation, full branding, compact footer, philosophy panel moving right at 1,180 px, Settings and Sources. English, Chinese and Chinese with pinyin have assessment guards. See `9e845b6`, `463efde`, `f24f431`.
- [x] Arrow and WASD controls, accessible button labels, in-app resume, review only, example previews, responsive Home actions and next-due behavior are already part of the app. Preserve landscape safe areas and one-line Resume. See `controls.tsx`, `keyboard.tsx`, `styles.css`, `home.tsx` and `web/e2e/design.spec.ts`.
- [x] Historical checks include Chromium and WebKit, keyboard sessions, touch emulation, accessibility scans, UI reading checks and layouts in both themes with both pinyin positions. At Phase 7, before the later budget increases, `npm run size` reported **116 KB / 150 KB** code and styles and **556 KB / 1 MB** lesson data, gzipped. Artwork and the 23 KB keycap font transfer separately.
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
