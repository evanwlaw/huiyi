# HUIYI pilot

> **Not planned.** The owner decided on 2026-12-30 to release without a pilot. This guide is kept in case one is run later. Hosting, licenses and release checks are in the [roadmap](roadmap.md#wave-7-plan).

A small pilot: a few heritage Mandarin speakers use HUIYI for two weeks,
then report how it went. The goal is to find what gets in their way and
whether the daily routine is sustainable. A handful of learners cannot
show how well HUIYI teaches, and the report should not claim that.

## Before the pilot

### Release gate

Participants need the app on their own devices for two weeks, which means
a hosted copy of the app and its data. Distributing the data is the step
the licensing questions block:

1. **Combined-database terms.** Decide how the export's parts are
   combined and which terms cover the whole: CC BY-SA 4.0 dictionary and
   frequency data, LGPL-3.0-or-later Make Me a Hanzi data, and the
   Unicode-licensed Unihan data. See "Step 5 export checks" in
   [data-design.md](data-design.md).
2. **g2pW.** The MVP export leaves out every word whose reading depends
   on g2pW (`exclude_g2pw`, the default), and the build fails if one slips
   through. Keep that setting for the pilot unless the training-data
   question in the [README](../README.md) is resolved.
3. **Credits and notices.** Check that the deployed copy serves the
   license files from `data/build/mvp`, and that the Sources page and
   `data/build/LICENSE` describe the export as built. The MVP export adds
   sound clues and lookalikes derived from Make Me a Hanzi; the LICENSE
   file's change notice should say so.

Until these are settled, the app can still be tried locally: `npm run dev
-- --host` serves it to phones on the same Wi-Fi network for a sitting,
but not for a two-week pilot. Served that way (plain HTTP, not
localhost), the browser offers no Web Locks, so HUIYI keeps progress in the
earlier format, cannot stop two tabs from saving over each other (keep one tab
open) and offers neither skipping nor importing.

### Curriculum evidence

Use the [agent-assisted evaluation](curriculum-review.md) for the first 30 lessons and the current sound-family sample. It covers linguistic consistency and pedagogical judgments. No mandatory pre-pilot human sign-off applies to either review. On each device, check that pinyin renders and progress survives a reload.

The pilot investigates conversational familiarity and early signs of learning. Compare independent first attempts with later reading checks and ask for examples of transfer to new words. Interpret these observations alongside self-grading and the small sample size.

## Participants

Three to six adults who understand spoken Mandarin well and read little:
for example, someone who follows family conversation but cannot read a
menu. Include at least one who already reads some words, so placement is
exercised, and one who reads almost nothing.

## Consent and privacy

Before enrollment, explain the two-week schedule, what the weekly export
contains and who will review it. The file includes practice timestamps,
words, placement decisions, answers and self-grades. Ask for consent
before collecting exports or feedback. Give participants a contact for
questions and withdrawal requests.

- Agree on a private transfer method and a deletion date before collecting
  files. Participants choose when to send an export. The app does not
  transmit it automatically.
- Use a participant code for each file. Store contact information separately
  and limit access to the pilot team. Keep exports, feedback and reports
  with individual results outside version control. The repository ignores
  `pilot/` at its root and files named `huiyi-progress.json`. Renamed
  exports elsewhere are easy to commit accidentally.
- Explain how to withdraw and when results will be aggregated. On withdrawal,
  delete the participant’s identifiable records and exclude them from
  future analysis. Explain any limits on removing contributions from
  previously published aggregate results.
- Delete individual files, notes and the contact list on the agreed date.
  Share only summaries that avoid identifying people in this small group.

## What participants do

1. Open HUIYI on the device they will keep using. Progress is stored in
   that browser only: a different browser, a private window or clearing
   site data starts again from nothing, unless they import a download.
2. If they can read some words, use "Skip the words you know" before the
   first session, and choose **Quick check first** rather than **Skip
   selected words**, so that a word tapped by mistake comes back.
3. Do one session a day for 14 days. The default is up to 10 new lessons
   and 10 new words a day. The scheduler simulation estimates 13–15
   minutes on a typical day once reviews build up; real sessions may
   differ.
4. At the end of each week, on Home, choose **Download progress** and
   send the file (`huiyi-progress.json`) through the agreed private channel.
   The export preserves a record for analysis.
5. Answer the feedback questions below.

## Results

Put each participant’s latest export in the repository’s ignored `pilot/`
folder. Use the participant code as the filename. From the repository
root, run the report locally.

```bash
cd web
npm run pilot -- ../pilot/p01.json ../pilot/p02.json
```

The report has one row per learner, tab-separated, so it can be pasted
into a spreadsheet.

| Column | Meaning |
|---|---|
| first day, last day | Local dates of the first and last answer |
| active days | Dates with at least one answer |
| activity clusters | Runs of recorded events with no gap over 30 minutes. The log has no session records, so these are clusters of activity, not sessions the app started: a session left early and resumed within 30 minutes counts once |
| study sessions | Activity clusters with at least one card answered or lesson done; placement alone is not one |
| median min | Median time from a study session's first answer to its last. It leaves out the time spent on the first card, so it understates the time spent |
| lessons | Lessons done in sessions |
| placed | Lessons placed by the placement check |
| reading only | Short lessons that taught only a character reading, because the learner skipped the word |
| words skipped | Words skipped at any time, restored since or not. Their first tries are left out, since the learner chose them |
| readings/day | Character readings introduced by lessons, per active day |
| review acc. | Share of scheduled reviews answered "Got it", all card kinds. Reading checks looked up before the answer are left out |
| read, choose, meaning | The same share by card: reading a word aloud (self-graded), picking the missing character (graded by the app), recalling the meaning (self-graded) |
| first tries | Share of independent first attempts at words unlocked by known characters that were right |
| primed first tries | The same for attempts at words a card had shown with their pinyin in the previous 30 minutes ("You say 不 in: 不是 *bú shì*"): a recent reminder, not independent evidence |
| by-ear first tries | The same for first reads of words the learner knows by ear, asked before every character in them had been taught. Not evidence of reading new combinations |
| looked-up reviews | Number of scheduled reading checks where the learner had seen the pronunciation, usually in the dictionary, before showing the answer. They do not move the schedule unless missed |
| marked new | Words the learner marked "New word to me" |

These numbers describe the pilot. Read cards are self-graded, so their
accuracy shows how participants judged themselves, not a measured skill.
The choice cards are the only answers graded by the app.

### Feedback questions

Ask in a short conversation or a form:

1. On a typical day, how long did a session take? Was that sustainable?
2. Were there days you skipped? What got in the way?
3. Did the lessons start at the right level? If you used placement, did
   it skip words you didn't know, or keep words you did?
4. Which cards felt useful, and which felt like busywork?
5. Was any pronunciation or meaning wrong? Which word?
6. Did the sound clues ("请 has 青 qīng, like 情 清") help you guess new
   characters?
7. Was anything confusing about the buttons or the keyboard shortcuts?
8. Which examples would you actually say at home? Which words felt unusually formal or unfamiliar?
9. Can you give an example of a word you could read later without help?
10. Would you keep using it? What would make you stop?

## Report

For each participant: the figures above, the answers to the questions,
and any words reported wrong (add confirmed corrections to `curation/`).
Then summarise across participants: what to fix before a wider release,
and what to watch. Say how many participants each observation comes
from.
