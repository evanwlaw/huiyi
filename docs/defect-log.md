# Defect log

What has gone wrong while building HUIYI, why it was not caught sooner, and whether changes to how we work reduce it. The coordinator maintains this file. Product progress is in the [roadmap](roadmap.md), and intended behavior is in the design docs.

## Current quality summary

Updated on 2026-12-31 during Wave 7, covering 2026-12-19 to 2026-12-31.

- **113 defects recorded.** 85 are fixed in `main` and 28 are open. 31 were high severity, 40 medium and 42 low. Three open defects are high severity, all in audio that is not published: DEF-080, DEF-106 and DEF-107.
- **100 are product or data defects,** 9 are test defects and 4 are errors in measures or project records.
- **24 of 113 share one theme:** the app showed an answer without recording it, or recorded one the learner had not seen. It appeared in every build period except the Wave 2 storage work.
- **46 were found after the code was committed or the work was handed over,** 63 in review before commit and 4 during the build.
- **9 came from, or were widened by, an earlier fix:** DEF-003, DEF-013, DEF-033, DEF-034, DEF-036, DEF-037, DEF-046, DEF-058, DEF-074.
- The app has not been released. Almost all of these were found with synthetic learners, so they show what could go wrong, not harm to real learners.

| Period | Defects | High | Found after commit |
|---|---:|---:|---:|
| Phase 7 | 9 | 2 | 3 |
| Step 3 | 20 | 12 | 17 |
| Step 4 | 10 | 5 | 4 |
| Steps 6 and 11, storage (Wave 2) | 9 | 3 | 0 |
| Steps 6 and 12 (Wave 3) | 6 | 1 | 1 |
| Step 6 (Wave 4) | 9 | 4 | 7 |
| Wave 5 | 15 | 0 | 5 |
| Wave 6 | 17 | 2 | 6 |
| Wave 7, in progress | 18 | 0 | 3 |

**Do not rank periods, models or waves by these counts.** Tasks differed in size and risk, and later work was audited harder. A thorough audit finds more, including old defects: DEF-053 to DEF-057 were found in Wave 4 but written earlier.

### What the baseline leaves out

- **Before 2026-12-19.** The first MVP review confirmed ten findings, and its follow-up found five fixes incomplete. They included answer leaks and lost saves. Their individual records are not complete enough to list here.
- **Step 3 replay review.** It found eight problems. Four are listed (DEF-009 to DEF-012); the surviving record does not describe the others separately.
- **Defects fixed during a build** were rarely written down, so “during the build” is undercounted.
- **Origins** come from handoffs. Commits do not record a session or model. “Unknown” means no evidence was found. A reviewer’s model is the one assigned to that session; actual use was not always recorded.
- **Reopened defects and hours spent** were never tracked.

### How entries work

Entries are added or updated at checkpoints during a wave. Totals, patterns and improvement verdicts are reviewed once, when the wave ends. A serious problem that affects several parts of the app is dealt with at once.

One entry per root cause, not per symptom or failed check. **High** means false learning credit, lost progress, a hidden word or a locked app in plausible use. **Medium** means a limited effect, a workaround, or a serious result that needs unusual steps. **Low** means a small effect or a very rare one. *After commit* also covers records and data already in use. Suspected issues, limits and product decisions are listed separately and not counted.

## Open defects

DEF-063, DEF-066 to DEF-073, DEF-075, DEF-076 and DEF-078 were fixed in Wave 5 and closed when it merged in PR #25. DEF-081, DEF-083, DEF-084, DEF-086 to DEF-089, DEF-091, DEF-092, DEF-094 and DEF-095 closed when Wave 6 merged in PR #26.

| ID | Defect | Severity | Blocks | Next action |
|---|---|---|---|---|
| DEF-064 | Pilot review accuracy includes immediate retries | Medium | Using the accuracy report | Separate retries before the report is used |
| DEF-065 | “First try” summary includes helped attempts | Low | Nothing | Close when Wave 7 merges |
| DEF-074 | Another tab can mark a word as seen after a Reset or replacing import | Low | Nothing | Accepted. Fix if it is seen in real use |
| DEF-077 | A word with conflicting answers from two devices leaves the known-words list unexplained | Low | Nothing | Explain it on the list, before sync is built. “I use it” against “I understand it” also counts as a conflict, though both mean the word is known |
| DEF-079 | Word cards show the first dictionary meaning, which can miss the everyday one | Medium | Nothing | Close when Wave 7 merges |
| DEF-080 | Some audio clips have the wrong tone shape | High | Any audio in the app | Close when Wave 7 merges |
| DEF-082 | Correcting a word’s pinyin restarts the learner’s progress on that word | Medium | Release | Close when Wave 7 merges |
| DEF-085 | A timing test fails on a busy computer | Low | Nothing | Close when Wave 7 merges |
| DEF-090 | A lesson miss is ignored for a word already read by ear | Low | Nothing | Close when Wave 7 merges |
| DEF-093 | A double tap on the last grade can press something on Home | Low | Nothing | Close when Wave 7 merges |
| DEF-096 | Replaying a long history does far more work than it needs to | Low | Nothing | Close when Wave 7 merges |
| DEF-097 | A double tap on Start practice shows the first answer | Medium | Release | Close when Wave 7 merges |
| DEF-098 | A replaced recording keeps playing the old sound | Medium | Audio in the app | Close when Wave 7 merges |
| DEF-099 | A tab still says it works offline after offline use is switched off | Low | Nothing | Close when Wave 7 merges |
| DEF-100 | After a rollback, the app copy an open tab is using is deleted | Low | Nothing | Close when Wave 7 merges |
| DEF-101 | Turning offline use back on takes extra page loads when an old tab is open | Low | Nothing | Accepted, listed as a known limit |
| DEF-102 | After a forced reload, About wrongly says HUIYI needs a connection | Low | Nothing | Close when Wave 7 merges |
| DEF-103 | Two readings of a word could swap recordings on macOS | Medium | Audio in the app | Close when Wave 7 merges |
| DEF-104 | A Play button pushed an entry 0.1 px off the first iPhone screen | Low | Nothing | Close when Wave 7 merges |
| DEF-105 | The app opened offline had no security headers | Medium | Release | Close when Wave 7 merges |
| DEF-106 | 血 is shown as xuè but the recording says xuě | High | Audio in the app | Close when Wave 7 merges |
| DEF-107 | 因为, 曲线 and 成绩 play a tone other than the one shown | High | Audio in the app | Close when Wave 7 merges |
| DEF-108 | Holding Enter on Play restarts the clip | Low | Nothing | Close when Wave 7 merges |
| DEF-109 | The check of the published site misses absent audio files | Low | Release | Close when Wave 7 merges |
| DEF-110 | A build with audio can ship a license file that does not credit the speakers | Low | Release | Close when Wave 7 merges |
| DEF-111 | The license file leaves out a CC-CEDICT copyright line | Low | Release | Close when Wave 7 merges |
| DEF-112 | The license file does not say that lesson data avoids the unresolved source, g2pW | Low | Release | Close when Wave 7 merges |
| DEF-113 | A new Home test fails in the private preview build | Low | Nothing | Close when Wave 7 merges |

### Suspected issues, gaps and accepted limits

| Item | Kind |
|---|---|
| A tap on Settings was once lost while the WebKit menu opened. It passed 12 of 12 reruns, with no cause found | Suspected |
| The redesigned dictionary entry has no dark-theme test | Coverage gap |
| Browser suites run locally, not on GitHub, and `main` does not require passing checks | Process gap |
| A reading answer shows a word’s meaning, and its meaning review can follow at once as unaided. This is the documented design, but that grade measures memory from moments ago | Product decision, before the pilot |
| After a reload, **Not yet** cannot be told apart from an assisted answer, so practice is ordinary | Accepted limit |
| Setting the clock forward can shorten a hold. A reveal that no storage accepts is lost on reload | Accepted limit |

Environment failures, such as port clashes between browser suites, are not counted.

## Recurring patterns

| Pattern | Defects | High | IDs |
|---|---:|---:|---|
| Answer exposure | 24 | 13 | 001, 003, 004, 023, 029, 030, 031, 032, 033, 034, 035, 036, 049, 053, 054, 055, 056, 057, 058, 070, 071, 074, 086, 089 |
| Failure and recovery | 19 | 7 | 014, 015, 017, 018, 019, 027, 039, 040, 041, 042, 043, 044, 045, 046, 048, 082, 098, 100, 101 |
| Order across devices and clocks | 8 | 6 | 009, 010, 011, 012, 020, 021, 022, 037 |
| Change during an attempt | 7 | 1 | 002, 024, 025, 026, 047, 059, 069 |
| Interface | 21 | 0 | 005, 006, 007, 008, 028, 066, 067, 068, 072, 073, 083, 084, 088, 091, 093, 095, 097, 099, 102, 104, 108 |
| Test reliability | 10 | 1 | 013, 051, 052, 060, 075, 076, 078, 085, 096, 113 |
| Measurement and records | 7 | 0 | 061, 062, 064, 065, 092, 111, 112 |
| Integration between parts | 9 | 0 | 016, 050, 077, 087, 090, 094, 105, 109, 110 |
| Language data checks | 8 | 1 | 038, 063, 079, 080, 081, 103, 106, 107 |

### Answer exposure

**What repeats.** A new or forgotten surface shows pinyin and nothing records it, so the next check earns credit it should not. Fixes then sometimes hold back too much (DEF-003, DEF-034, DEF-058).

**Why it keeps escaping.** The rule was known from Phase 7, but every screen has to remember to apply it. Each correction fixed the screens someone had found. In Wave 4 the open panel, the closed line, the pop-up and the sound clue were found one after another. Tests asked about known screens, so they could not find unknown ones.

**Repeated passes in Step 4.** The assistance rules took six corrections after the first audit. Storage failures were fixed one at a time until an audit listed the causes together. The combined pass closed those, and one case outside its list, a clock change, was found afterwards.

**Wave 5.** The pattern returned in a new form. Screens recorded pinyin on opening but not on leaving, so a long look was forgotten (DEF-070). The guard test missed it because it checks first display only. One shared rule now covers every screen, and a unit test fails when a screen records in any other way.

**Wave 6.** No new screen forgot to record what it showed. The two new defects were rules that did not reach far enough: a right answer after a miss counted as evidence (DEF-086), and a word inside a longer word was not treated as shown (DEF-089).

### Failure and recovery

**What repeats.** The normal path works. A refused save, stale tab, deleted history or older app version loses work or leaves no way out. This appeared in Step 3 and again in Step 6, built by different models.

**Why it keeps escaping.** Requirements described success. Two test habits hid failures: reading a value back in the same session (DEF-014) and reloading before the next step (DEF-048). DEF-046 needed a refused report followed by a grade, a sequence no test had.

### Order across devices and clocks

Mostly Step 3. Tests checked that different arrival orders gave the same answer, which can be the same wrong answer. Worked two-device examples found what random tests missed.

### Change during an attempt

Something moves or changes while a question is open: evidence, context, or the button under a finger. Both DEF-002 and DEF-059 come from recording a fact at the wrong moment.

### Interface

Wave 5 added five. Three share a cause: something changed under a finger or mouse between two moments of one press, or between two taps (DEF-067, DEF-068, DEF-073). DEF-069 did the same on a card when data arrived late. Tests pressed instantly, once, with all data loaded, on a phone profile.

### Test reliability

Tests failed for reasons unrelated to the app, or passed when they should not have. DEF-013 is the most serious: the test was right and was loosened.

### Integration between parts

Few defects, but each passed every separate test. DEF-050 would have reached the combined app if a reviewer had not compared the two branches.

### Measurement and records

The plan, handoffs and measures drifted from the truth because no one owned them and finishing did not include them.

### What the evidence says about AI-made mistakes

- **Every period was AI-built, so there is no human-written comparison.** Nothing here shows AI makes more or fewer mistakes than people.
- **No model is clear of them.** Claude built Step 3, where Codex found 12 defects. Codex built the Wave 2 storage, where Claude Opus found eight. Fixes by both also caused new defects: Claude in DEF-013 and DEF-058, Codex in DEF-003 and DEF-046. This matches who built and who reviewed, not which model is better.
- **What went wrong looks similar across models:** a sound rule applied to the known cases only, and “tests pass” read as “correct”.
- **Reviews are fallible too.** The first storage audit missed an earlier form of DEF-046.
- **Use of the app still matters.** The owner found DEF-008, DEF-016, DEF-061 and DEF-062. The first two passed every test.

## Improvements and whether they work

*In use* does not mean proven. Each is judged at the end of a wave.

| ID | Change and cause addressed | Defects | Status, since | Expected result and measure | Evidence so far | Decision |
|---|---|---|---|---|---|---|
| IMP-001 | **Guard test:** read all pinyin on the page and require each reading to be recorded, instead of listing known screens | Answer exposure | In use, 2026-12-29. Extended 2026-12-30 to meanings and pop-ups of example and familiar words | No new surface ships without it. Count exposure defects found after a builder reports done, per new surface | Partly effective. In Wave 5 it covered first display on the new screens, but two exposure defects (DEF-070, DEF-071) were still found after the builder reported done | Keep, together with IMP-009 |
| IMP-002 | **Failure table before building** anything that saves: refused save, reload, second tab, deleted or replaced history, older version, clock change | Failure and recovery, Order | In use for fixes, 2026-12-28. Not yet used before a first build | Fewer corrective passes. Baseline: six in Step 4, two in Step 6 storage | Mixed: one defect was still found after each combined table (DEF-037, DEF-046) | Keep, and use it at the start |
| IMP-003 | **Independent audit before the full test run,** by a session that did not write the code | All | In use, 2026-12-29 | Defects found before commit, and no repeated full runs | Effective so far. Wave 4: four defects. Wave 5: seven after the builder reported done, and one in the recheck, all before commit. The full suites ran once each wave Wave 6: nine before commit, one of them high severity. | Keep |
| IMP-004 | **One named learner journey across parallel work,** tested on the combined code | Integration | Introduced 2026-12-30 | No defect found only after joining work. Baseline: one in Wave 3 | None yet. Wave 5 has a single builder, so the next parallel build is the test | New |
| IMP-005 | **Never loosen a failing test** until its cause is found and explained | Test reliability | In use, 2026-12-24 | No loosened test later found to hide a defect | None recorded since. In DEF-051 the page was proved correct before the tests changed | Keep |
| IMP-006 | **Clean-copy run before a pull request,** plus a source fingerprint for each result | Test reliability | Clean run repeated 2026-12-29 | No check that passes only on one computer | Confirmed DEF-060 before the push. A fingerprint also caught stray files in Wave 3 | Keep |
| IMP-007 | **Finishing includes the records:** roadmap, defect log, case study and status | Measurement and records | Introduced 2026-12-30 | Record errors the owner finds after a wave. Baseline: two | None yet | New |
| IMP-008 | **Pinyin records itself:** one shared component shows and records it | Answer exposure | Retired 2026-12-30, never built | – | – | Replaced by IMP-009, which gets most of the benefit without a wide refactor |
| IMP-009 | **One way to record what is on screen:** a shared rule that records on appearing, leaving and reload, and a unit test that fails when a screen does it differently | Answer exposure | Introduced 2026-12-30 | No new screen forgets a long look. Count exposure defects per new surface, as in IMP-001 | Its test fails on a deliberate violation. The next screen that shows pinyin is the first real test Wave 6: no screen forgot a long look. | New |
| IMP-010 | **Press tests for every new screen with buttons:** a held mouse press, a double tap into and out of it, and data that arrives late | Interface, Change during an attempt | Introduced 2026-12-30, for the next brief | No moved or doubled press found after a builder reports done. Baseline: four in Wave 5 | None yet Wave 6: did not work alone. The builder reported that a double-tap test was impossible, and the audit then found DEF-088. Audits now try the double tap themselves. | New |
| IMP-011 | **Every new test must be seen to fail** for the defect it claims to catch, before the fix or by breaking the app on purpose. No tests that assert nothing or repeat another | Test reliability | Introduced 2026-12-30 by the owner | No test later found unable to fail. Baseline in Wave 5: one test that checked the wrong page, four that missed a deliberate break and two that asserted nothing | First use found those seven. Three deliberate breaks were then each caught Wave 6: two new tests did not catch their own defect at first and were rewritten. The audit broke the app 17 ways: all ten breaks in claimed coverage were caught, and seven showed missing tests. | New |
| IMP-012 | **Check what the learner will meet, not what was requested:** listen to audio, look at the screen, and do what the owner asked before trying anything else | Language data checks | Introduced 2026-12-30 | No faulty clip reaches the owner after a check has passed. Baseline: four rejected sets in Wave 6 (DEF-080) | None yet. The audio wave is the first test | New |

**What we measure each wave:** defects by severity and pattern, how many were found after “done” and after commit, corrective passes before acceptance, how many fixes caused another defect, and any repeat of a pattern an improvement was meant to stop. Exposure defects are compared per new surface that shows pinyin. Small samples are reported as counts, not percentages or trends.

## Historical register

Dates are 2026, discovery dates. *Origin* names a session or model only where a handoff or the project record does. Fixes and dates of resolution are in the named commit. The wave records with full reproductions are kept privately outside the repository.

### Phase 7

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-001 | 12-19 | Searching 点 or opening a character page showed *diǎn* and recorded nothing. The next review counted as unaided. | High | Unknown | Claude review, before commit | Each screen had to remember to record what it showed. Docs already claimed lookups were covered. | `f231b82`; browser test reads the saved event | Answer exposure |
| DEF-002 | 12-19 | Reading 不了 unaided, revealing it, then opening its entry marked the attempt as helped. Credit was lost. | Medium | Unknown | Claude review, before commit | “Was this helped?” was recalculated until the grade instead of being fixed at reveal. | `f231b82`; three lookup orders tested | Change during an attempt |
| DEF-003 | 12-20 | Typing `yinhang` marked 87 words as just seen, so reviews were held needlessly. | Medium | Codex, fix for DEF-001 | Claude, writing the case study, after commit | The fix was not checked for the opposite error or with realistic typing. | `7de8d2c`; steady typing now records one word | Answer exposure |
| DEF-004 | 12-20 | Looking a word up during an open review, then pressing Got it, moved the schedule as a normal success. | High | Unknown | Claude, writing the case study, after commit | The helped flag existed only for first attempts. | `7de8d2c`; test failed on old code | Answer exposure |
| DEF-005 | 12-19 | A style cleanup made 24 of 156 compared screens taller and changed the font on 4. | Low | Codex cleanup | Codex, screenshot comparison, during build | Functional tests do not check appearance. The comparison tool was later deleted. | All 156 matched after two fixes; no lasting test | Interface |
| DEF-006 | 12-19 | Screen readers heard characters interleaved with pinyin, then repeated. | Medium | Unknown | Claude review, before commit | The announcement read decorative text. | Decoration excluded; tested | Interface |
| DEF-007 | 12-19 | The menu could sit under an iPhone notch in landscape. | Low | Unknown | Claude review, before commit | Browser emulation reports no notch, so no test could fail. | Test supplies a 47 px inset; no physical check | Interface |
| DEF-008 | 12-19 | The reason Review only was disabled was invisible to sighted users. | Low | Unknown | Owner, using the app, before commit | The test checked the accessible text, not whether it could be seen. | Made visible | Interface |
| DEF-065 | by 12-29 | The end-of-session line “new words right on the first try” includes helped attempts. | Low | Unknown | Noted in the project record, confirmed in code 12-30, after commit | The pilot report separates them, the screen does not. | Fix before release Corrected in the Wave 7 branch: helped words no longer count as first tries. Not merged **Open** | Measurement and records |

### Step 3

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-009 | 12-24 | One answer stamped a year ahead put 不是 due on day 1 instead of 27, or could hide it for a year. | High | Claude, replay | Claude review; second AI on the plan, after commit | Random tests checked that orderings agreed, not that the order was right. The plan listed the flaw as a limitation. | `0e5c049`; several wrong times in a row tested | Order across devices and clocks |
| DEF-010 | 12-24 | With two versions of the 一个 lesson, one was dropped and 个 was never introduced. | High | Claude, replay | Claude review, after commit | Tests used matching lessons only. | `6da6835`; regression test | Order across devices and clocks |
| DEF-011 | 12-24 | Two copies of one old log moved 不是 to 80 days instead of 35. | High | Claude, replay | Claude review, after commit | The rule against this was written but its case was incomplete. | `6da6835`; regression test | Order across devices and clocks |
| DEF-012 | 12-24 | A failed lesson could be ignored for a word already placed or taught elsewhere. | High | Claude, replay | Claude review, after commit | The requirement was undecided. The owner set the rule: a failed lesson is always a miss. | `a11a31d`; 不 comes back next day | Order across devices and clocks |
| DEF-013 | 12-24 | A strict test failed on 3 of 517 checks and was loosened. The hidden bug kept 37 words in 14 of 60 simulated logs hidden for up to a year. | High | Claude, fix for DEF-009 | Claude review, before commit | One failing example was explained away instead of finding its cause. | Original strict test restored and passing | Test reliability |
| DEF-014 | 12-24 | Moving back to the old storage could lose the last answers if the browser closed. | High | Claude, migration | Claude review, then killing Chromium, before commit | “Saved” was assumed to mean on disk. Tests read the value back in the same session. | `beb65b9`; five answers survive kills at 0, 2 and 8 s. Not tested in WebKit | Failure and recovery |
| DEF-015 | 12-24 | A tab left open during a move could save into the wrong copy. | High | Claude, migration | Claude review, before commit | Copies had no identity of their own. | Each copy gets one and stale tabs are refused | Failure and recovery |
| DEF-016 | 12-24 | Home said “0 lessons available” while practice had 6 new words. | Medium | Unknown | Owner, using the app, after commit | Home and practice counted separately. 270 unit and 215 browser tests passed with the bug. | `e16bb09`; both use one queue | Integration between parts |
| DEF-017 | 12-26 | After a failed reconnect, a backup held only the unsaved answers. | High | Claude, Step 3 | Codex audit, after commit | The reconnect failure path was untested. | `5437cea`; `progressStore.spec.ts` | Failure and recovery |
| DEF-018 | 12-26 | The app said a skip failed while the database still saved it. | Medium | Claude, Step 3 | Codex audit, after commit | A timeout was treated as a result. | `5437cea`; waits for the real outcome | Failure and recovery |
| DEF-019 | 12-26 | A retry on the older storage could write into reset or replaced progress. | High | Claude, Step 3 | Codex audit, after commit | The retry did not check which history it belonged to. | `5437cea`; `journal.test.ts` | Failure and recovery |
| DEF-020 | 12-26 | Two copies with the same 不 answer in a different order passed as identical, with reviews five days apart. | High | Claude, Step 3 | Codex audit, after commit | Identity left out order. | `5437cea`; `transfer.test.ts` | Order across devices and clocks |
| DEF-021 | 12-26 | A missing answer in an imported file could be accepted. | High | Claude, Step 3 | Codex audit, after commit | A named predecessor hid the gap in the sequence. | `5437cea`; `transfer.test.ts` | Order across devices and clocks |
| DEF-022 | 12-26 | Undoing an import could treat another device’s single answer as local. | Medium | Claude, Step 3 | Codex audit, after commit | Ownership was checked after sorting, which one event skipped. | `5437cea`; `transfer.test.ts` | Order across devices and clocks |
| DEF-023 | 12-26 | The Quick Check summary showed *de* above 的 before asking how to read it. | High | Claude, Step 3 | Codex audit, after commit | A new screen was not checked for what it reveals. | `7526bcd`; `progress.spec.ts` | Answer exposure |
| DEF-024 | 12-26 | Restoring a word could turn a paused introduction into a graded lesson. | Medium | Claude, Step 3 | Codex audit, after commit | State changed under an open question. | `7526bcd`; `progress.spec.ts` | Change during an attempt |
| DEF-025 | 12-26 | After skipping 他, 他们 could have two fair answers but accept one. | Medium | Claude, Step 3 | Codex audit, after commit | Skips were not combined with question building. | `7526bcd`; `skips.test.ts` | Change during an attempt |
| DEF-026 | 12-26 | An open question could change its context while the learner was away. | Medium | Claude, Step 3 | Codex audit, after commit | The open question was rebuilt instead of kept. | `7526bcd`; `progress.spec.ts` | Change during an attempt |
| DEF-027 | 12-26 | Drafts and lookups survived a reset or import made in another tab. | Medium | Claude, Step 3 | Codex audit, after commit | Invalidation covered one tab. The first fix then lost drafts on reload, caught before completion. | `5437cea`, `7526bcd`; `progress.spec.ts` | Failure and recovery |
| DEF-028 | 12-26 | Two readings of 行 had identical Restore labels. | Low | Claude, Step 3 | Codex audit, after commit | Labels were tested with single-reading words. | `7526bcd`; `progress.spec.ts` | Interface |

### Step 4

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-029 | 12-27 | Pinyin seen in progress lists could earn unaided credit, and rows never on screen could delay reviews. | High | Step 4 build | Independent audit, before commit | Exposure meant “rendered”, not “visible when it mattered”. | `7be06be`; `audit.spec.ts` | Answer exposure |
| DEF-030 | 12-27 | Restoring 的 from the skipped list showed *de*, then allowed an unaided grade. | High | Step 4 build | Independent audit, before commit | The departing row was not recorded. | `7be06be`; `audit.spec.ts` | Answer exposure |
| DEF-031 | 12-27 | Seeing 头发 held back 发 *fā*, a different reading. | Medium | Earlier code, second path missed | Independent audit, after commit | One path excluded the doubtful link, another copied it. | `7be06be`; 8,800 links compared | Answer exposure |
| DEF-032 | 12-28 | A lookup in a second tab, or a reveal then a reload, moved 尴尬 from day 3 to 11. | High | Earlier tab-only memory | Step 4 follow-up, after commit | Tests used one tab without reloading. | `7be06be`; `cues.spec.ts` | Answer exposure |
| DEF-033 | 12-28 | When storage could not be read, missing evidence counted as no help. | Medium | Fix for DEF-032 | Independent verification, before commit | Failed reads looked like empty storage. Fixed case by case over three passes. | `7be06be`; `cuefailures.spec.ts`, `assessment.spec.ts` | Answer exposure |
| DEF-034 | 12-28 | Missing 他 blocked its own planned retry. | High | Fix for DEF-032 | Independent audit, before commit | The fix did not separate a card’s own answer from outside help. | `7be06be`; `assessment.spec.ts` | Answer exposure |
| DEF-035 | 12-28 | Reveal the 的 lesson, reload, reveal again: saved as read correctly. | High | Earlier code | Independent audit, after commit | Lesson reveals were never recorded. | `7be06be`; `assessment.spec.ts` | Answer exposure |
| DEF-036 | 12-28 | Combining a file forgot recent reveals and allowed unaided credit. | Medium | Fix for DEF-032 | Independent audit, before commit | Combine was handled like Reset. | `7be06be`; `assessment.spec.ts` | Answer exposure |
| DEF-037 | 12-28 | Setting the clock back five minutes hid a new reveal. | Low | Fix for DEF-032 | Independent verification, before commit | A future time was treated as newest. The 13-case matrix had no clock change. | `7be06be`; `assessment.spec.ts` | Order across devices and clocks |
| DEF-064 | by 12-28 | Pilot review accuracy counts immediate retries of words just missed, so it does not measure recall alone. | Medium | Unknown | Noted during Step 4 work, confirmed in code 12-30, after commit | Retries are not marked, and `pilot.ts` counts them as ordinary reviews. | Fix before any pilot result is used **Open** | Measurement and records |

### Steps 6 and 11, storage (Wave 2)

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-038 | 12-28 | Retired dictionary readings accepted invalid pinyin. | Low | Claude Opus (reported) | Independent review, before commit | Validation covered active readings only. | `0683f48`; three failing cases first | Language data checks |
| DEF-039 | 12-28 | One damaged grade plus a saved report left no way back into the app. | High | Codex Sol, storage | Claude Opus audit, before commit | Protection had no confirmed exit. | `c2b6bef`; recovery tests F1 | Failure and recovery |
| DEF-040 | 12-28 | Discarding a stuck report also deleted an unsaved grade. | High | Codex Sol, storage | Claude Opus audit, before commit | One action cleared two queues. | `c2b6bef`; recovery tests F2 | Failure and recovery |
| DEF-041 | 12-28 | Reset dropped a report held only in the open tab. | Medium | Codex Sol, storage | Claude Opus audit, before commit | The check looked at stored reports only. | `c2b6bef`; recovery tests F3 | Failure and recovery |
| DEF-042 | 12-28 | An older app version erased an unsaved report. | Medium | Codex Sol, storage | Claude Opus audit, before commit | New data shared the old version’s key. | `c2b6bef`; real older writer in the test | Failure and recovery |
| DEF-043 | 12-28 | A backup could silently omit an unsaved report. | Medium | Codex Sol, storage | Claude Opus audit, before commit | A mismatch was skipped, not signalled. | `c2b6bef`; recovery tests F5 | Failure and recovery |
| DEF-044 | 12-28 | A report made against outdated data could never be saved or dismissed. | Low | Codex Sol, storage | Claude Opus audit, before commit | The conflict had no exit. | `c2b6bef`; recovery tests F6 | Failure and recovery |
| DEF-045 | 12-28 | A damaged author field blocked all reports with the wrong message. | Low | Codex Sol, storage | Claude Opus audit, before commit | Local details were not validated. | `c2b6bef`; recovery tests F7 | Failure and recovery |
| DEF-046 | 12-28 | After a refused report, a grade from deleted progress entered the new progress. | High | Codex Sol, storage; widened by the DEF-043 fix | Claude Opus audit, second pass, before commit | Reconnecting adopted the new history before refusing. 283 passing storage tests and the first audit missed it. | `c2b6bef`; 20 of 20 probes | Failure and recovery |

### Steps 6 and 12 (Wave 3)

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-047 | 12-29 | Double-tapping an answer about 尴尬 saved a false reading grade in 4 of 18 WebKit cases. | High | Codex Sol, familiarity screens | Claude Opus audit, before commit | A recovery banner moved the buttons during a normal save. Tests did not tap twice. | `a232916`; 0 of 40 on recheck | Change during an attempt |
| DEF-048 | 12-29 | After discarding a stuck report, Reset and Import failed until reload. | Medium | Codex Sol, familiarity screens | Claude Opus audit, before commit | The builder’s test reloaded first, which hid it. | `a232916`; `familiarity-corrections.spec.ts` | Failure and recovery |
| DEF-049 | 12-29 | Importing only reports made a word just seen count as unseen. | Medium | Earlier rule, new route | Claude Opus audit, after commit | “Empty progress” was treated as a new learner. | `a232916`; checked at 29:59.999 and 30:00 | Answer exposure |
| DEF-050 | 12-29 | Joining two finished features would put the *háng* question under *xíng* and lose it on one page. | Medium | Two parallel branches | Claude Opus audit, comparing branches, before commit | Each branch passed alone. No shared test covered 行. | `a232916`; four failing tests first | Integration between parts |
| DEF-051 | 12-29 | 17 browser checks per engine failed on a correct page. | Low | Dictionary tests | Independent verification, before commit | Tests assumed the optional questions were absent. | Tests narrowed; 43 of 43 in four configurations | Test reliability |
| DEF-052 | 12-29 | A test compared a page before and after its word pack loaded, so it failed sometimes. | Low | Dictionary tests | Commit review, before commit | No wait for the expected state. | 40 of 40 repeats; later full run clean | Test reliability |

### Step 6 (Wave 4)

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-053 | 12-29 | The open Dictionary panel on 银行 showed 个 *gè* and recorded nothing. 个 moved 7 days. | High | Earlier code | Reviewer’s suspicion, confirmed by the builder, after commit | Pinyin inside definitions was not considered. | `af1cb62`; `panel-exposure.spec.ts` | Answer exposure |
| DEF-054 | 12-29 | The closed Dictionary line on 多少 showed *shǎo* unrecorded. | High | Earlier code | Builder’s probe, after commit | The panel fix covered only the open state. | `af1cb62`; guard test | Answer exposure |
| DEF-055 | 12-29 | The 机会 pop-up showed 个 *gè* unrecorded. | High | Earlier code | Coordinator’s probe, after commit | Listed by the builder as an estimate, then reproduced. | `af1cb62`; `panel-exposure.spec.ts`. Outside the guard test | Answer exposure |
| DEF-056 | 12-29 | The sound clue on 请 named 情 *qíng* unrecorded. Up to 211 of 1,646 lessons have the pattern (reach, not confirmed errors). | High | Earlier code | Claude Opus audit, after commit | Two passes fixed known screens without listing all of them. | `af1cb62`; guard test | Answer exposure |
| DEF-057 | 12-29 | Meaning and choice cards left unanswered had shown pinyin unrecorded. | Medium | Earlier code | Claude Opus audit, after commit | Only the saved answer was recorded. | `af1cb62`; guard test | Answer exposure |
| DEF-058 | 12-29 | After 多少, a 多 question was held for no reason. | Low | Claude Sonnet, fix for DEF-054 | Claude Opus audit, before commit | The fix recorded a syllable the answer already showed. | `af1cb62`; unit and browser tests | Answer exposure |
| DEF-059 | 12-29 | A Not yet that was never saved could bring up study help later. | Low | Claude Opus, first build | Claude Opus audit, before commit | The marker was set at the press, not the save. | `af1cb62`; `practice-help.spec.ts` | Change during an attempt |
| DEF-060 | 12-29 | One storage test failed in both engines wherever a neighbouring folder was missing. | Medium | Storage tests, Wave 2 | Independent verification, after commit | It only ever ran on one computer layout. | `64a5e68`; clean clone and GitHub checks passed | Test reliability |
| DEF-061 | 12-29 | After Wave 4 was reported finished, the roadmap still showed done work as open and old test counts. | Medium | Claude coordinator | Owner, after commit | Updating records was not part of finishing. Items mixed code with human approval. | Roadmap reconciled 12-30 | Measurement and records |

### Wave 5

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-062 | 12-30 | The owner was asked for a listening review already given. | Low | Handoff, repeated by the Claude coordinator | Owner, after commit | The verdict was in one brief, while the audio record said none existed. | Verdict recorded in roadmap Step 5 | Measurement and records |
| DEF-063 | 12-30 | The 同学 card says “to study at the same school” instead of “classmate”. | Medium | Automatic first-meaning rule | Coordinator, choosing Wave 5 words, after commit | The review covered the first 30 lessons and flagged meanings only. | Fixed in Wave 5. Merged in PR #25 | Language data checks |
| DEF-066 | 12-30 | Leaving the marking page or changing group crashed the app. | Medium | Claude, Wave 5 builder | Builder’s browser test, during the build | A browser scroll call returned a value React treated as cleanup code. Type checks and unit tests cannot see it. | Fixed in the Wave 5 build. Browser test. Merged in PR #25 | Interface |
| DEF-067 | 12-30 | On a computer, answer buttons on the marking page move as the mouse is pressed. “New to me” is lost, and a second click saves “Sounds familiar”. | Medium | Claude, Wave 5 builder | Claude Opus audit, before commit | Only the current row shows key hints, so focus resizes its buttons. Marking tests used a phone profile, never a mouse. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Interface |
| DEF-068 | 12-30 | Double-tapping “Next group” or the Home link can mark a word on the page that opens. | Medium | Claude, Wave 5 builder | Claude Opus audit, before commit | Answers are live as soon as a group appears. No double-tap test covered this page. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Interface |
| DEF-069 | 12-30 | A word list that loads after the answer moves “Got it”, and the tap ticks “New word to me”. | Medium | Claude, Wave 5 builder | Claude Opus audit, before commit | The list is not fixed at reveal, though practice help is. Tests had the list present or absent throughout. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Change during an attempt |
| DEF-070 | 12-30 | Pinyin or a meaning on screen for over 30 minutes was forgotten on leaving, so the next review counted as unaided. It affected dictionary entries, revealed answers, sound clues, search rows, skip checks, example words and the new familiar words. An introduction card left early recorded nothing. | Medium | Inherited; Wave 5 added new surfaces | Claude Opus audit, then builder and coordinator reading code; after commit for the inherited surfaces | Each screen recorded in its own way, most only on opening. Tests never combined a long stay with leaving. | Fixed. One shared rule in the build, plus a check that fails when a screen skips it. Failing tests first; recheck passed. Merged in PR #25 | Answer exposure |
| DEF-071 | 12-30 | A word’s pop-up shows its meaning without recording it, so a due meaning review counts as unaided. | Medium | Inherited, example words; Wave 5 extended it | Claude Opus audit, after commit | The pop-up records pinyin only. The guard test reads pinyin, not meanings, and skips pop-ups. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Answer exposure |
| DEF-072 | 12-30 | With WASD and single-key shortcuts off, the marking page advertises keys that do nothing. | Low | Claude, Wave 5 builder | Claude Opus audit, before commit | The hint ignores the setting. That combination was untested. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Interface |
| DEF-073 | 12-30 | Double-tapping Undo brings the answer back. | Low | Inherited, familiarity control | Claude Opus audit, after commit | A second Undo reverses the first. No double-tap test. | Fixed with tests that failed first; recheck passed. Merged in PR #25 | Interface |
| DEF-074 | 12-30 | After a Reset or a replacing import, another tab still showing a word can mark it as seen in the new progress. That adds up to 30 minutes of help or waiting, never credit. | Low | Fix for DEF-070 | Claude Opus recheck, before commit | A record made on leaving uses whichever progress is current then. Reset tests made their records before the Reset only. | **Open**, accepted for now. Listed as a known limit in the learning design | Answer exposure |
| DEF-075 | 12-30 | One browser test failed in about 2 of 10 runs although the app was correct. | Low | Claude, Wave 5 builder | Full Chromium run, before commit | A test helper was still reading a response when the page moved on. The builder’s runs happened to pass. | Fixed: the helper reads the file from disk. 30 of 30 repeats pass. Merged in PR #25 | Test reliability |
| DEF-076 | 12-30 | The test that the marking page fits a small phone in pinyin asked for a language that does not exist, so it checked English and passed. | Low | Claude, Wave 5 builder | Coordinator, checking tests against the owner’s new testing rule, before commit | The app falls back to English without an error, and the test never checked which language it showed. | Fixed: it now confirms the language first. The page does fit. Merged in PR #25 | Test reliability |
| DEF-077 | 12-30 | After combining two devices that disagree about a word, the word leaves the list of known words without explanation. If it was the only one, Home offers to mark words again. Saved answers are intact. | Low | Claude, Wave 5 builder | Claude Opus audit, before commit | The new list treats a conflict as unanswered. No list test had conflicting answers. | **Open**. Choosing an answer brings the word back. Fix: explain it on the list | Integration between parts |
| DEF-078 | 12-30 | A Home test expected the “Words you know by ear” row in the private-preview version too, where a pack without word groups has none. The app was correct. | Low | Claude, Wave 5 builder | Full run of the preview version, before commit | The expected count was updated for the ordinary version, and the builder ran only selected tests on the preview version. | Fixed: the test expects the right count for each version. Merged in PR #25 | Test reliability |

### Wave 6

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-079 | 12-30 | Word cards for 22 everyday words showed a stiff, partial or misleading meaning, such as 睡觉 “to go to bed” instead of “to sleep”. | Medium | Automatic first-meaning rule | Wave 6 word worker, applying the lesson of DEF-063, after commit | Earlier meaning review covered the first 30 lessons and flagged meanings only. | Corrected for those 22 in PR #26. On 12-31 the coordinator read the meanings of the 650 most common multi-character lesson words and prepared 49 more corrections, such as 意思 “meaning” instead of “idea; opinion”. Rarer words and single characters are not checked. **Open** | Language data checks |
| DEF-080 | 12-30 | Private audio clips say some tones wrongly. In 每天, 天 falls at the end instead of staying high and level, so a learner would hear the wrong tone. | High | Kokoro voices reading single words, Wave 6 word worker | Evan, listening to the new clips, before commit | Checks confirmed which tones were requested, never the pitch that came out. The coordinator passed the clips on with that gap stated but untested. | Corrected in the Wave 7 branch: the AI clips were dropped, and recorded speech is used instead. Not merged **Open**. Clips are not in the app. Pitch measurements confirm it in both voices. A second attempt, cutting words out of sentences, left the next word’s first sound on the end (Evan heard 今天 as 今天的). The coordinator measured pitch but did not check where the clip ended. A third attempt gave single words a melody taken from a sentence and added a sound at the start (Evan heard “a-jintian”). Evan had asked for each word to be generated alone. Changing the voices’ settings then added sounds too (“wo-jintian”), which the coordinator’s check missed. Generated plainly, the clips are clean, but no voice of this model gets enough tones right on single words: the best of 99 measured 12 of 16. Evan decided to ship Wave 6 without audio and use recorded speech in a later wave, so these clips will not be used | Language data checks |
| DEF-081 | 12-30 | 老婆 is shown as lǎo pó. The mainland light-tone list gives lǎopo. | Medium | CC-CEDICT reading, kept by the first curation | Coordinator, checking the dictionary agent’s report against the data, after commit | The word was never compared with a mainland light-tone list. The agent’s report misstated our reading and called it correct. | Corrected in the Wave 6 branch. All lesson words were then compared with the list, and 打算 and 队伍 corrected too. Merged in PR #26 | Language data checks |
| DEF-082 | 12-30 | Correcting a word’s pinyin drops the learner’s reading progress, known/new answer and skip for that word. The saved history stays, but the word starts again. | Medium | Inherited, progress is stored under word and pinyin | Wave 6 word worker, asked what the 老婆 correction does to saved progress, after commit | No test corrected a reading that already had saved progress. | Corrected in the Wave 7 branch: progress follows a corrected reading. Not merged **Open**. Affects only 老婆, 打算 and 队伍 now, before any release | Failure and recovery |
| DEF-083 | 12-30 | When practice for known words is waiting, the button’s description said “ready in  minutes” with no number. | Low | Claude, Wave 6 builder | Builder’s own check, before commit | The message was shown without its value, and tests read only the visible line. | Corrected in the Wave 6 branch with a test. Merged in PR #26 | Interface |
| DEF-084 | 12-30 | Practice for known words called them “New word” and said “You’ve learned every character in this word”, which was untrue. | Low | Claude, Wave 6 builder | Builder, looking at screenshots, before commit | The card’s wording assumed words unlocked by lessons. Tests checked behavior, not wording. | Corrected in the Wave 6 branch with a test. Merged in PR #26 | Interface |
| DEF-085 | 12-30 | A unit test that replays 20,000 answers has a three-second limit and fails on a busy computer although the app is correct. | Low | Inherited | Wave 6 builder, during its runs, after commit | It measures time on whatever else is running. | Corrected in the Wave 7 branch: the two tests count work instead of time. Not merged **Open** | Test reliability |
| DEF-086 | 12-30 | A learner misses a word, ends the session, sees its pinyin the next day and then presses Got it. After doing this twice, Home says they can read the word, with no unaided right answer. | High | Claude, Wave 6 builder; the exemption for missed words is inherited | Claude Opus audit, before commit | Missed words skip the check for a recently shown answer, and the new count relied on that check. Tests retried only minutes later on the same day. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Answer exposure |
| DEF-087 | 12-30 | After marking all four 学 words, the button says 4 words but the session ends after one. 8 of 26 word groups are affected when marked alone. | Medium | Claude, Wave 6 builder | Claude Opus audit, before commit | The answer side lists the learner’s other known words with pinyin, so they are correctly held back. The browser test never finished its first card. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Integration between parts |
| DEF-088 | 12-30 | On a phone-sized screen, a double tap on “Resume known words” saves a “Close” grade the learner never gave. On “Read known words” it can reveal the answer. | Medium | Claude, Wave 6 builder | Claude Opus audit, before commit | The new button lacks the existing double-tap guard. Only the unscrolled start button was measured, and the handoff said no test was possible. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Interface |
| DEF-089 | 12-30 | 女朋友 shows how 朋友 is read, and 朋友 can then count as read unaided. Five pairs of markable words are affected. | Medium | Inherited; Wave 6 gathers related words in one session | Claude Opus audit, after commit | The rule checks single characters inside a shown word, not shorter words. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Answer exposure |
| DEF-090 | 12-30 | A learner reads 学校 right by ear, then answers “Not yet” in its lesson. The word keeps its old review date and is not repeated in the session. | Low | Claude, Wave 6 builder | Claude Opus audit, before commit | Practice before the lesson was not possible until Wave 6, and a lesson leaves an existing review card unchanged. The test checked only for double counting. | Corrected in the Wave 7 branch: a missed lesson counts as a missed review of a word already read by ear. Not merged **Open** | Integration between parts |
| DEF-091 | 12-30 | Opening the list of known words delays practice by 30 minutes without saying so. | Low | Claude, Wave 6 builder | Claude Opus audit, before commit | The marking page has the warning; the list was not given one. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Interface |
| DEF-092 | 12-30 | A right answer in Shanghai followed an hour later by a wrong one in Toronto still counts as readable. | Low | Claude, Wave 6 builder | Claude Opus audit, before commit | Days are ordered by calendar date, not by time. No test crossed time zones. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Measurement and records |
| DEF-093 | 12-30 | A double tap on the last grade of a session can press something on Home. | Low | Inherited | Claude Opus audit, after commit | No test double-tapped the last grade. | Corrected in the Wave 7 branch: a second tap within 0.6 s does nothing. Not merged **Open** | Interface |
| DEF-094 | 12-30 | Without audio, every start still requests a list of clips. It causes a console error, and if the request hangs the app opens after about 2.3 seconds instead of 0.1. | Low | Claude, Wave 6 builder | Claude Opus audit, before commit | The app was designed to expect clips. The builder’s preview server hid the missing file. | Fixed in the Wave 6 branch with tests that failed first. Merged in PR #26 | Integration between parts |
| DEF-095 | 12-30 | The list of known words says “Still to practise”, while the rest of the app uses the American spelling “practice”. | Low | Claude, Wave 6 builder | Evan, trying the preview, before commit | The builder, auditor and coordinator all looked at this screen and missed it. No check covers spelling style. | Corrected in the Wave 6 branch. Merged in PR #26 | Interface |

### Wave 7

| ID | Found | Defect and impact | Severity | Origin | Found by, when | Cause, and why it escaped | Fix and check | Pattern |
|---|---|---|---|---|---|---|---|---|
| DEF-096 | 12-30 | Opening the app with a long history was slower than it needed to be: ten times the answers took 45 times the work. | Low | Inherited, replay of combined histories | Wave 7 builder, replacing the flaky timing test (DEF-085), after commit | Each early answer copied the list of every event that had moved its card. The old test measured seconds with a generous limit, so it hid this. | Corrected in the Wave 7 branch: ten times the answers now take ten times the work, not merged **Open** | Test reliability |
| DEF-097 | 12-30 | On a phone, a double tap on “Start practice” also presses “Show answer”, so the learner loses the first unaided try. | Medium | Inherited | Wave 7 builder, following the warning about DEF-088, after commit | “Show answer” appears where “Start practice” was. The pause added for DEF-088 covered only the new button, and other tests press once. | Corrected in the Wave 7 branch: every Home button that opens a card ignores a second tap for 0.6 s; keys do not wait. Not merged **Open** | Interface |
| DEF-098 | 12-30 | If a wrong recording is replaced under the same file name, a learner who already played it keeps hearing the old one. No audio is in the app yet. | Medium | Claude, Wave 7 builder | Claude Opus audit, before commit | Played clips are kept by address and never replaced. Tests used the same clip in every version. | Corrected in the Wave 7 branch: each clip’s file name contains a hash of its content. Not merged **Open** | Failure and recovery |
| DEF-099 | 12-30 | After offline use is switched off for everyone, an open tab still says HUIYI opens without a connection. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | The switch-off tells open pages nothing. The test reloads before reading the message. | Corrected in the Wave 7 branch: open tabs are told, and stop saying it. Not merged **Open** | Interface |
| DEF-100 | 12-30 | After publishing version A, then B, then A again, the next version deletes the copy that an open tab is using. The tab may miss a picture; progress is safe. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | The app keeps the copy created last, not the one used last. No test publishes an earlier version again. | Corrected in the Wave 7 branch: the version last in use is kept. Not merged **Open** | Failure and recovery |
| DEF-101 | 12-30 | In Chromium, turning offline use back on takes about three page loads if another old tab is open. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | Probably the browser reviving the removed worker for the old tab. Turning it on again had no test. | **Open**, accepted as a known limit | Failure and recovery |
| DEF-102 | 12-30 | After a forced reload, About says HUIYI needs a connection although a complete copy is on the device. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | The page asks only the worker controlling it, and a forced reload has none. No test did a forced reload. | Corrected in the Wave 7 branch: the page asks the active worker. Not merged **Open** | Interface |
| DEF-103 | 12-30 | Two spellings that differ only in capitals, such as `He2` and `he2`, shared one file while clips were built, so one reading could get the other’s sound. The build crashed before any clip was used. | Medium | Claude, Wave 7 builder | Wave 7 builder, before commit | macOS treats the two names as one file. Drafts were named by word and reading. | Corrected in the Wave 7 branch with a test, not merged **Open** | Language data checks |
| DEF-104 | 12-30 | The new Play button moved the character row of 银行 0.1 px below the first iPhone screen. | Low | Claude, Wave 7 builder | Wave 7 builder, before commit | The button added height. An existing Safari-engine test caught it. | Corrected in the Wave 7 branch with a test, not merged **Open** | Interface |
| DEF-105 | 12-30 | The copy of the app kept for offline use had lost its security headers, so a page opened from the device would have run without that protection. Never published. | Medium | Claude, Wave 7 builder | Wave 7 builder, before commit | The offline copy stored only each file’s type, and the headers were added later. | Corrected in the Wave 7 branch with a test, not merged **Open** | Integration between parts |
| DEF-106 | 12-30 | The Play button for 血 shows xuè but plays xuě, so it teaches the wrong tone. Not published. | High | Claude, coordinator’s list of words with two readings and Wave 7 builder’s clip rules | Claude Opus audit, before commit | The check for a second reading compared separate dictionary entries. This one is only a note inside the entry: “colloquial pr. [xie3] or [xue3]”. | Corrected in the Wave 7 branch: 血 plays the syllable xuè, and a recording whose entry notes another pronunciation waits until someone confirms it. Pitch measured separately by the auditor, builder and coordinator; a test uses the real entry. Not merged **Open** | Language data checks |
| DEF-107 | 12-31 | 因为 shows yīn wèi but plays yīn wéi, 曲线 shows qū xiàn but plays qǔ xiàn, and 成绩 shows chéng jì but plays chéng jī, the Taiwan reading. Not published. | High | Source recordings; Claude, Wave 7 builder’s clip rules | Claude Opus audit, before commit | The speaker says a reading that our dictionary does not mention, so no check of dictionary entries can find it. Nobody had compared the measured tones with the pinyin shown. | Corrected in the Wave 7 branch: the three words play joined syllables with the tones shown; every whole-word recording’s pitch was measured, and the owner confirmed 39 doubtful ones by ear. Not merged **Open** | Language data checks |
| DEF-108 | 12-31 | Holding Enter on a focused Play button restarts the clip 3 to 10 times. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | Only the P shortcut ignored repeats. No test held a key on the button. | Corrected in the Wave 7 branch: a held key acts once. Not merged **Open** | Interface |
| DEF-109 | 12-31 | The script that checks the published site reports “Every file arrives as built” when an audio file is missing, so some Play buttons could fail unnoticed. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | It checks the app’s listed files, and audio is not in that list. No test removed a clip. | Corrected in the Wave 7 branch: the check asks for every clip and compares 20 in full. Not merged **Open** | Integration between parts |
| DEF-110 | 12-31 | A build with audio can be made while the license file has no credit for the speakers, and nothing fails. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | The new license file is put in place by hand, and the credits test covers word data only. | Corrected in the Wave 7 branch: such a build is refused. Not merged **Open** | Integration between parts |
| DEF-111 | 12-31 | The license file omits the line “CEDICT - Copyright (C) 1997, 1998 Paul Andrew Denisowski”. The Sources page has it. | Low | Inherited | Claude Opus audit, after commit | The credits test looks for the link only. | Corrected in the Wave 7 branch: the line is in the proposed license file. Not merged **Open** | Measurement and records |
| DEF-112 | 12-31 | The license file says the g2pW question must be resolved before release, but not that the lesson data contains no g2pW readings. Published, the site would seem to break its own rule. | Low | Claude, Wave 7 builder | Claude Opus audit, before commit | Nobody had read the text as it would appear on the live site. | Corrected in the Wave 7 branch: the proposed license file says so. Not merged **Open** | Measurement and records |
| DEF-113 | 12-31 | A new test of the Home line fails in the private preview build, although the app is correct. | Low | Claude, Wave 7 builder | Claude, coordinator’s full run, before commit | That build uses its own word list, which does not have 学校. The builder’s last run covered only some test files in that build. | Corrected in the Wave 7 branch: the test skips that build, as five other files do. Not merged **Open** | Test reliability |
