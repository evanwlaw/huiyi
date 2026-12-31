# HUIYI learning design

HUIYI is for people coming back to Chinese: heritage speakers who already
say *wǒmen* and *bù shì*, and learners who studied the language before.
It shows them how familiar words are written and checks whether they can
read them. It introduces one or more character readings through a common
word the learner may already know. Reading is then tested on words they have not
practiced yet.

This document describes lessons, cards, sessions, what the app records and
the data it uses. The [roadmap](roadmap.md) gives the build order and the
status of each phase, and the [data design](data-design.md) describes the
underlying word and character records. The browser app in `web/` implements
everything described here.

## A session

1. **Reviews due now**: the most overdue (up to the session limit), then
   in assessment order: every reading card first, single characters before
   longer words, then meaning cards, then choice cards. Meaning and choice
   cards show a word's pinyin, and 一点 *yìdiǎn* shows how 点 is read, so a
   reading card after them would test short-term memory rather than
   recall. A placed word's quick check is therefore read before its choice
   card shows *de* under 的. A reading check is also **held back** to a
   later sitting when its pronunciation was shown in the last 30 minutes,
   or would be by an earlier card of the same session (see [Independent
   reading checks](#independent-reading-checks)). Direct previews of character
   answers and word meanings also hold their matching reviews. A card of any
   kind that is being relearned stays available.
2. **Words unlocked earlier but not yet tried**, if a previous session
   stopped at its daily limit.
3. **New lessons.** Each lesson introduces one or more character readings
   through an anchor word, for example 们 through 我们.
4. **Unlocked words.** Right after a lesson, the learner tries each word
   they can now read for the first time. After learning 不, they meet 不是,
   是不是 and 不了. 不是 was just shown with its pinyin under "不 also
   appears in", so its attempt is recorded as *primed*, as is any word shown
   earlier in the sitting (see [What the app records](#what-the-app-records)).
5. **Relearning.** A word the learner missed, or an anchor they could not
   read, comes back three cards later.
6. **Summary.** The number of lessons done and words read correctly. It
   does not claim that any word is known.

| Setting | Default | Rule |
|---|---|---|
| New lessons a day | 10 | Full allowance up to 30 due reviews, proportionally fewer above that, none from 100 (65 due → 5 lessons) |
| Unlocked words tried a day | 10 | Same backlog rule as lessons. Words beyond the limit wait for a later session. |
| Reviews in one session | 120 | After days away, the most overdue 120 come first; starting again gives the next ones. The home screen says how many are waiting. |

These defaults are starting values, checked with the simulation under
[Scheduler](#scheduler), not measured optima.

### Guided practice and review only

Start practice uses the daily queue, including eligible reviews, curriculum
lessons, first attempts and immediate reinforcement. Review only takes one
pass through the eligible scheduled cards in the same assessment order and
with the same session cap and exposure checks. Grades go through the usual
scheduler. A missed review is due immediately and remains eligible for a
subsequent session. Review only adds no curriculum units or unlocked words.
These modes and [reading known words](#reading-the-words-you-know-by-ear)
share one active session. Home pauses it, and returning to the card restores
its state.

Home counts all due reviews, including those held for a later sitting.
When none are due, it shows the time to the earliest future review that
the scheduler can ask. This excludes retired cards, obsolete readings and
character choices without a possible distractor. If nothing is scheduled,
Home shows “0 reviews due”.

### Buttons and keyboard

Choose Arrow keys (default), WASD or Both in Settings or session help.
Both accepts either column immediately. Letters work in either case.
Changing the layout does not enable [keyboard hints](interface.md#input-aware-hints)
on a touch-only device. Touch actions remain available in all modes.

| Action | Arrow keys | WASD |
|---|---|---|
| Navigate left, right, up, down without answering | ← → ↑ ↓ | A D W S |
| Start or resume guided practice, reveal, confirm or continue | Space | Space |
| Start or resume Review only from Home | Enter | Enter |
| Toggle “New word to me” when available | N | Q |
| Toggle the dictionary on an answer or word page | E | E |
| Open or close session keyboard help | H | H |
| Search from Home | / | / |
| Dismiss the innermost overlay, end practice or return home | Esc | Esc |
| Move keyboard focus | Tab | Tab |

No grade or choice is preselected. Move first and confirm with Space.
In placement, Space toggles the current word. Move below the grid to
reach the advance and stop controls. On a return visit the saved pinyin choice is marked, but
the keyboard cursor starts empty. Tab reaches Back, Edit selection and
Discard and exit. Clicks and taps activate an option directly. Native
focus and activation remain available. The optional single-key shortcuts
setting controls N, Q, E, / and H. See [Keyboard and focus](interface.md#keyboard-and-focus).

Icons are SVG, never emoji, and every icon
button has a text label for screen readers. The visual design, themes and
interface languages are described in [interface](interface.md).

## Lessons

**Order.** Go through the eligible words in frequency order:
- A word that uses a character reading not yet taught becomes a lesson and
  teaches those readings.
- A word that uses no new reading is unlocked by the lesson that taught the
  last reading it needs.

Readings are specific:
- 不了 (*bù le*) needs 了 *le*, taught in lesson 2, so lesson 7 (不)
  unlocks it.
- 了解 needs 了 *liǎo*, which nothing has taught by then, so 了解 is lesson
  247 and teaches 了 *liǎo* and 解 *jiě*.
- 一个 teaches two readings at once: 一 *yī* and 个 *gè*.
- Other polyphonic characters get separate lessons in the same way: 行
  *xíng* in lesson 88 (进行) and *háng* in lesson 489 (银行); 长 *zhǎng* in
  lesson 252 and *cháng* in lesson 567 (长期).

**How the order compares.** `python -m pipeline.evaluate_order` measures,
after k character readings are taught, the share of word tokens in the
frequency corpus whose every character reading has been taught. The
baseline teaches readings in character-frequency order, weighted by the
tokens that use each one. This is the usual character-frequency order, a
reference point rather than an optimum: a word only counts once all its
readings are taught, which is why HUIYI's word-by-word order is ahead at
the first checkpoints.

| Readings taught (k) | 10 | 30 | 100 | 300 | 1,000 |
|---|---|---|---|---|---|
| HUIYI order | 23.4% | 34.4% | 52.9% | 71.5% | 94.6% |
| Character-frequency order | 22.0% | 33.5% | 52.6% | 73.0% | 95.1% |

The denominator is the tokens of the 4,792 lesson words. Over every ranked
word, both orders reach 95.5% once all 1,870 readings are taught. HUIYI is
within 1.5 percentage points of the baseline at every checkpoint while
anchoring each reading in a word the learner already says, so the simpler
rule stays. The measure counts tokens of readable words; it does not show
that a learner can read them, and it ignores sentence context.

**Eligible words** must meet all of these conditions:
- Be among the top 5,000 by frequency.
- Be practisable alone.
- Be listed in CC-CEDICT, so there is a meaning to show.
- Have a matched reading for every character.
- Not depend on g2pW, while the default setting is on.

Current data gives **4,792 words, 1,646 lessons and 1,870 character
readings**; 3,146 words are unlocked rather than taught as lessons. Of the
top 5,000 words, 204 are left out because CC-CEDICT doesn't list them and 3
because they need a sentence.

## Cards

### Lesson card: introduces a character reading

The prompt asks the learner to read the anchor. For selected ambiguous words,
a short written construction identifies the intended use, such as 还有 for
还 or 不了，谢谢 for 不了. There is no pinyin until the answer. Reading cards
and placement checks use the same cues. Meaning and character-choice
questions omit them. The cues have no cards or progress of their own.

| Learner's path | Presses | Recorded as | Next review of the anchor word |
|---|---|---|---|
| Says it aloud → **Show answer** → "How did you read it?" **Got it** | 2 | read correctly | Quick check in 3 days; not mastered |
| Same, but **Missed** | 2 | read wrongly | Again later in this session |
| **Not yet** → answer shown → **Continue** | 2 | not yet | Again later in this session |
| **Show answer** after seeing the reading in placement → **Continue** | 2 | not yet, marked `primed` | Again later in this session |

**A word read before its lesson.** A learner can read 学校 by ear before the
lesson that teaches 学, so the word may already have a review date. The lesson
then changes it only if it shows something new:

| In the lesson | The existing reading card |
|---|---|
| **Got it** | Unchanged: the learner could read the word already |
| **Missed** or **Not yet** | A missed review: again later in this session |
| **Show answer** just after seeing the reading | Unchanged, as for a review looked up first: it says nothing either way |

Lessons saved before `primed` was recorded cannot be told apart from **Not
yet** and count as missed. The cost is one extra review.

The answer side shows:
- The pinyin and any reviewed same-sense alternatives. A learner who says *zhèi ge* for 这个 can count it as correct. The event keeps the original reading key.
- The meaning, plus the traditional form if it differs.
- For a multi-character anchor, each new character with its own reading and
  meaning, and the new characters highlighted in the word.
- “Also appears in” shows examples such as 现在 · 存在 · 正在 for 在.
  Hover or focus for the meaning, then open the word for a dictionary
  preview or its full entry. These are up to three frequent
  two- or three-character words with the same reading. They are shown for
  recognition and don't count as learned. A short preference list prioritizes
  familiar uses of 了, 一, 会, 给 and 对 among eligible examples with the same reading.
- A sound clue, when the character's sound component is a reliable guide
  (see [Sound clues](#sound-clues)).
- A **New word to me** checkbox ("I didn't know what it means"), unticked by
  default. Ticking it records the word as new vocabulary and adds a
  meaning card; leaving it records the word as known. Recognition
  and vocabulary are recorded as separate events.

Anchor words are among the most frequent in the language, so most learners
already know them and the common case costs no extra press.

At **Show answer**, check the last 30 minutes of placement prompts and
direct pronunciation previews from progress, search and dictionary pages,
and an earlier reveal of this lesson that was not finished.
For example, seeing *de* in Skipped words and restoring 的 leads to study
and **Continue**. The lesson records `not_yet`. A later lookup cannot
change an already revealed attempt. Ordinary lesson examples still prime
reading and transfer checks without changing lesson self-ratings.

An unassisted lesson card offers **Missed** and **Got it** but no **Close**: its
question is whether the learner could already read the word before seeing
it, which has a yes-or-no answer, and the recorded recognition has no
partial value. The anchor word returns as a reading card, where **Close**
applies.

### Words you already know

Someone who says *xuéshēng* every day can use it to remember how 学 reads.
The learner marks everyday words on [Words you know by ear](interface.md#words-you-know-by-ear),
which also lists what they marked, and cards then list the marked words under “Words you already know with 学”.

A list appears once nothing is being asked: after the answer on a lesson, on
an introduction card, after the answer on a reading review of a word that
anchors a lesson. Character entries do not repeat it: their own related words
already include these, without a cap that could leave one out. A card fixes its list when the
answer is shown (an introduction card, when it opens), so a word list that
loads later or a report saved in another tab moves no button. There is one list per taught
character reading, with up to four words (`model/familiarWords.ts`):

- Only words reported **I use it** or **I understand it**. “Sounds familiar”,
  “New to me”, skipped questions, undone and conflicting reports do not count.
- The word must have the character with that reading, using the same
  [pronunciation check as the dictionary](data-design.md#pronunciation).
  头发 *tóu fa* does not support 发 *fā*, and 银行 does not support 行 *xíng*.
- Words that keep the tone come first. Words that say the syllable neutral,
  such as 笑话 for 话 *huà*, come last. Each group is ordered by frequency.
- The card's own word and repeats are left out. A listed word is removed
  from “Also appears in”.

With no match the card shows nothing extra. Listed pinyin is recorded as
seen, like lesson examples.
Reports change no grade, due date, order or event.

### Reading the words you know by ear

A learner marks 学生 “I understand it”. Home then offers **Read known words**,
a short session that shows 学生 without pinyin on the usual reading card. No
lesson is needed first: most markable words do not anchor a lesson, and the
point is to connect speech the learner already has with its written form.

A marked word (**I use it** or **I understand it**) is asked when:

- the course teaches that reading of the spelling (行 *háng* has no card),
  and the word is not skipped;
- it has a reading card that is due, or none yet; a card is never asked before
  its date;
- its pinyin was not shown in the last 30 minutes, which includes having just
  marked it. A word being relearned is the exception, as elsewhere.

Due words come first, most overdue first, then words without a card, most
frequent first. A session holds at most 10, asked shortest first, so that
朋友 comes before 女朋友 shows it. Home's count and the queue come from the same function
(`heardSession`, `model/session.ts`). When every candidate is waiting, Home
says in how many minutes the first is free.

A word without a card records the ordinary first read
(`kind: review, card: read, first: true`), and from then on follows the
[scheduler](#scheduler) and appears in ordinary reviews. It teaches no
character: 学 stays untaught, a later lesson that uses 学生 keeps its card, and
the word is not unlocked a second time. It does count towards the day's
allowance of unlocked words, because it adds one card to review. A missed word
returns three cards later. The card does not ask “New word to me”, and calls
itself a word known by ear, not a new word. Its answer side does not list the
learner's other known words, as lessons and ordinary reviews do: their pinyin
would hold them back from the session that promised to ask them.

A mark undone while the session is paused takes its word out of the queue.
A word whose pinyin is shown during the session is left for later.

### Words you can read

Home and the list of marked words say “You can read 1 of the 12 words you know
by ear.” A word counts when the learner's first unaided attempt of the day was
right on at least two different days, and the most recent such day was right
(`model/canRead.ts`). Attempts are reading cards and the word's own lesson.

- Only **Got it** is right. **Close** and **Missed** are not.
- Only the first attempt of a day counts. The day is the local date saved with
  the answer.
- A right answer straight after a miss (**Close**, **Missed**) or **Not yet**
  does not count, even on a later day: the learner may have looked at the
  answer in between, and a missed word is asked without the 30-minute check.
  A right retry in the same session uses up that rule, so a learner who
  finishes the session loses nothing: a later day's right answer counts.
- A looked-up (primed) attempt, **Not yet**, placement and skips never count.
  After **Not yet** or a looked-up miss, nothing later that day counts either.
- The most recent day is decided by when the attempts happened, not by their
  dates, which can run backwards after travel.

The denominator is the marked words, one per spelling and reading. A skipped
word is left out of both numbers unless it already counts. A reading the course
does not teach stays in the denominator and is listed as “Not in practice yet”.
This describes self-graded reading of particular words. It is not a measure of
learning gains or of the characters in them.

### Hearing a word

The app plays recordings of real speakers where it has one for the exact
spelling and reading on screen. With none there is no button, and no other word
or reading stands in. [Pronunciation clips](data-design.md#pronunciation-clips)
explains which words have one. Some are single syllables joined together, and
the app says so: a learner should not take them for natural speech.

Whether there are clips is fixed when the app is built (or the dev server
started), by `audio/manifest.json` beside its data files. Without it the app
never asks for clips, shows no Play buttons and is otherwise the same.

**Play appears only where the reading is already printed and no answer is being
asked for:** after the answer on lesson and reading cards, on dictionary
entries, and in the list of marked words. There is no autoplay, and no clip is
fetched before Play is pressed.

Hearing counts as seeing. The pronunciation is recorded when sound starts, and
again when it ends, is stopped or the page is left, so the 30-minute wait runs
from the last time it was heard. A clip that fails to start records nothing.
It changes no attempt already graded and saves no event.

### Reading card: pronunciation recall

The learner sees the word, reads it aloud, then presses **Show answer**
and grades themselves:
- **Missed**.
- **Close**: right sound, unsure tone.
- **Got it**.

The card tests the word's taught reading, and each card is keyed by word
and reading (`read|不是|bu4 shi4`).

The first time the learner meets an unlocked word, the card is labelled
"New word" and says "You've learned every character in this word", and
the answer side has the same **New word to me** checkbox. Later reading
cards are labelled "Word review" (see [interface](interface.md#card-identity)).

### Meaning card: vocabulary

This card exists only for words marked new. It shows the word with its
pinyin and asks "What does it mean?" After **Show meaning**, it asks
"Did you know what it means?", and the learner answers **Missed** or
**Got it**. Knowing a meaning approximately has no separate grade.

### Choice card: character recognition

The app grades this card. It shows a word the learner has met with one
character blanked, its pinyin and meaning, and four characters to
choose from:

```
  不 __      bú shì     "no; is not"
  [有]  [是]  [在]  [就]
```

- **Right**: the character fills the blank and the next card follows on
  its own after 0.7 seconds. One press.
- **Wrong**: the right option and the wrong pick are marked, the word is
  shown whole, and **Continue** moves on.

Each character reading taught by a lesson gets a choice card, first due
the next day. The details:
- **The word** is one the learner already has a reading card for, two to
  four characters long, most frequent first; the card rotates among the
  top three. Until such a word exists, it uses the lesson's anchor word.
- **Nothing gives the answer away** while the card is open:
  - every occurrence of the character in the word is blank (好好 shows
    ＿＿, not ＿好);
  - the meaning blanks it wherever it quotes it (的 in 我＿).
  Browser tests check visible text and accessible labels.
- **Wrong options** are introduced characters only: the character's
  lookalikes first (see [Lookalikes](#lookalikes); characters that share
  a sound component usually look alike too, as 他 也 她 do), then
  characters taught in nearby lessons, which have similar frequency. An option is
  excluded if substituting it would make another word with the same
  pinyin: 她 is never offered for 他们, because 她们 is also *tāmen*. For
  a one-character word, where only the meaning separates them, 她 is a fair
  wrong answer for 他.
- The card is not asked until at least two characters have been
  introduced, so there is something to choose between.

### Text shown on cards

- **Pinyin** uses tone marks and shows neutral tones unmarked. It includes
  the regular spoken tone changes:
  - 不 before a fourth tone: 不是 *bú shì*.
  - 一 before a fourth tone: 一个 *yí ge*.
  - 一 before other tones: 一起 *yì qǐ*.

  一 keeps *yī* at the end of a word, in counting and ordinals, and in dates
  (统一, 一一, 第一次, 一号). Ordinal uses such as 一楼 "first floor" are
  not detected. The stored reading stays lexical (`yi1 ge5`).
- **Traditional** appears as one small line on the answer side, only when
  the taught entry's form differs (银行 → 銀行, but not 和). Where several
  traditional entries share the reading, the everyday one is chosen (后 →
  後, not the "empress" entry 后; 家 → 家, not 傢).
- **Meaning** comes from the CC-CEDICT entry for the taught reading:
  - New character readings use the same selection as standalone words, with
    the requested reading instead of the default. Original entries keep
    name, spelling and sense boundaries that merged character definitions lose.
    Only readings without an entry fall back to the character record.
  - **Which entry.** A common-word entry comes before a proper name or
    surname with the same sound, and before entries that are only notes
    ("old variant of 和") or only onomatopoeic or classical senses.
    苹果 teaches "apple", not "Apple (American tech company)". An entry
    that only refers elsewhere ("see 似的", "variant of 欸") takes its
    meaning from the entry it names.
  - **Which senses.** The first sense that is not a note and not marked
    literary, classical, archaic, dialect, Taiwan or Cantonese. If that
    sense is 10 characters or shorter, the next sense is added, unless it
    is a parenthetical note, repeats the first, or is longer than 30
    characters: 是 "to be; correct; right; true".
  - Parenthetical notes are removed. If nothing would remain, the note is
    kept ("completed action marker"). Inline references are reduced to
    the simplified word (广东省, not 廣東省|广东省[Guang3 dong1 sheng3]).
  - [`curation/meanings.tsv`](../curation/meanings.tsv) replaces
    misleading senses for specific word and reading pairs, each row citing the CC-CEDICT
    senses it draws on. 的 shows "particle marking possession or
    description, as in 我的 'my' and 新的 'the new one'". 在 shows "at;
    in; (before a verb) in the middle of doing" instead of "to exist; to
    be alive". A row can also name the traditional form, which picks the
    entry (后 → 後 "after; behind; later").
- **All dictionary entries**, collapsed by default, lists every CC-CEDICT
  reading, proper names and surnames included and labelled.

## What the app records

Three kinds of knowledge are kept apart. None is inferred from another.

| Knowledge | Unit | Evidence |
|---|---|---|
| Pronunciation recall | Word and reading (不是 *bú shì*) | Lesson recognition; reading cards |
| Vocabulary | Word and reading | The "New word to me" checkbox; meaning cards |
| Character recognition | Character and reading (了 *le*) | Choice cards. First attempts at unlocked words are kept as further evidence. |

A word made of introduced characters is not treated as known. It needs its
own card and its own correct answers. A first attempt that is right tells
the app the learner can probably read its characters in new words; the
app keeps it as evidence for each of its character readings
(`transferEvidence`), and starts the word's card with a quick check in 3
days rather than tomorrow.

That holds only for an independent attempt. A first attempt is marked
`"primed": true` when any card in the last 30 minutes showed its
pronunciation, by the same rule as for reading checks (see [Independent
reading checks](#independent-reading-checks)): the lesson that unlocks it
("不 also appears in: 不是 *bú shì*"), an earlier lesson of the sitting (不了 is
an example of lesson 2 and unlocked by lesson 7), a longer shown word that
contains it with the same syllables,
or, for a single character, a shown word that uses its reading (们 after
lesson 41 shows 我们 *wǒmen*). A primed attempt counts neither as transfer
evidence nor for the quick-check start, and the pilot report lists it
separately. In the current lessons, 1,917 of the 3,146 unlocked words are
primed by the lesson that unlocks them: 1,427 appear among its examples,
and the other 490 are all the single-character words, whose reading the
lesson has just shown. A single character is therefore never transfer
evidence when tried straight after its lesson.

A first read of a word known by ear can involve characters never taught. It is
not evidence of reading a new combination, so the pilot report counts it apart
(“by-ear first tries”).

### Independent reading checks

A reading check asks whether the learner can say a word unaided. Every
card shows some pronunciations once answered (`model/exposure.ts`):

| Card | Shows |
|---|---|
| Lesson | Its word and the “Also appears in” examples, with pinyin, and the readings in its sound clues (请 names 青 *qīng* and 情 *qíng*). A placed lesson shows nothing. |
| Reading, meaning | The word with its pinyin |
| Play (where offered) | The word it says |
| Choice | The word the character was asked in (logged as `context`), and the character's reading (看 *kàn* in 好看) |

The learner may view examples and leave before grading. The app therefore
tracks pronunciations shown outside graded cards, even without a submission.

**The rule.** Anything that shows pinyin or a meaning records it when it
appears, when it goes away and when the page is left (`pagehide`, which a
reload or a new address fires without any other cleanup). The 30 minutes run
from the last look: an entry left open for 35 minutes still counts when the
learner leaves it. Components do this only through `useShownRecord`, and a test
fails on a record made any other way. Lists that scroll use `observeAnswers`,
which counts the rows on screen. Recording again never changes an attempt
already revealed, whose help was fixed first.

One exception: a revealed lesson, reading or choice answer also shows the
word's meaning, but records only its reading or character. A meaning review can
therefore follow at once and count as unaided.

One known limit: after a Reset or a replacing import, another tab still showing
a word can mark it as seen in the new progress. That can add help or a wait of
up to 30 minutes for the word. It never gives credit.

What each surface counts:

- Lesson examples and mini entries expose the displayed words and their
  taught readings. An example's hover or focus tip and its mini entry also
  expose that word's meaning; a word that is only listed does not. An opened
  mini entry also exposes the pinyin its definitions give for other words:
  机会 names 个 *gè*.
- An introduction card exposes the readings it introduces, like a clue,
  whether or not it is continued.
- A sound clue exposes its component and the related characters it names.
  Like an example, it can hold a reading check but not a character choice.
- A meaning or choice card prints pinyin as part of its question, so the
  word's reading counts as seen when the card appears, even if the learner
  leaves without answering. The card's own grade is unaffected.
- The Dictionary line on an answered card exposes the other readings it
  names, even while closed: 多少 names *duō shǎo*, so 少 *shǎo* counts as
  seen. A syllable the answer already shows is left out. Opening the panel
  also exposes the pinyin its definitions give for other words, but not
  those words' meanings.
- Search results do the same, but only the rows on screen once typing has
  paused for half a second, and rows scrolled to after that. Typing
  *yinhang* passes through 50 results for "yi"; those do not count.
  Opening a result is optional.
- A placement question exposes the target word and its character readings
  when its pinyin options appear, even if the learner leaves without
  answering. Distractors are not attributed to other words. Returning to
  that same diagnostic does not count its own prompts against it.
- Home progress lists expose the character readings visible on screen,
  including the reading above a list of associated words. Word, lesson
  and skipped rows track pinyin and meanings separately, as do settled
  search results. A label must occupy positive area inside the viewport.
  Padding and edge contact do not count. A visible pronunciation exposes
  the word and its supported character readings. Leaving view counts as
  going away. Associated words give their meanings without further
  pronunciation.
- A full entry also exposes the dictionary’s alternative readings, and the
  pinyin its definitions give for other words, but not those words' meanings.
- A character's entry exposes its readings, the sound components and the
  “used in” words it shows with pinyin. Links that show only Hanzi leave the
  linked words unprimed.
- “Words you already know with …” shows pinyin beside each listed word, like a
  lesson example. The list of marked words (`#/known`) shows pinyin and
  meaning, like a progress list.
- Words you know by ear (`#/familiar`) shows the pinyin and meaning of the
  group on screen. It counts for reading checks and meaning reviews of those
  words only.

Seeing 头发 (*tóu fa*) exposes that word and 头 *tóu*. It leaves a due
发 *fā* review available. Seeing 发展 (*fā zhǎn*) holds that review.
When deriving character readings from words, previews, scheduled cards
and replayed reveals use the [same pronunciation check as the dictionary](data-design.md#pronunciation).
An ambiguous neutral syllable cannot establish a full tone by itself.
An explicitly shown alternate reading still counts. For example, the
full entry for 多少 includes *duō shǎo* alongside *duō shao*.

The app keeps a timestamped key for each word, character reading and meaning
it shows. These keys are called cues. A cue counts for 30 minutes from the last
time its answer was on screen. It confers no progress, creates no grade event
and is never part of the saved or downloadable history. The completed lesson
still supplies its normal exposures through the saved event log.

Each reveal is also a cue. When the learner shows an answer, the card first
fixes this attempt's help from the existing cues, then records the reveal, then
displays the answer, and the rule above records it again while it stays. A
reading card records the word and its readings, a
meaning card the meaning, and a character choice the character with its
reading. A lesson records its word and readings from both **Show answer** and
**Not yet**. A later attempt within 30 minutes therefore counts as assisted,
even after a reload with no grade: planning holds a review that is still due,
and an abandoned lesson can only be finished as "Not yet". A lookup after the
original reveal cannot change that earlier attempt.

**Where cues are kept.** Each cue belongs to the learner history that was open
when it was made, and is written separately to three places:

| Place | Name | Who can read it |
|---|---|---|
| Local storage | `huiyi.cue.<history key>/<cue>` | Every tab, also after a reload |
| Session storage | `huiyi.tabcue.<history key>/<cue>` | This tab, also after a reload |
| Page memory | | This page, until it is reloaded or closed |

When another tab shows an answer, the browser delivers that cue in a `storage`
event, which arrives even while this page cannot read local storage. The page
keeps it in its memory and session storage. A check uses the newest time it can
find for each cue, so one failing store, or one unreadable item, neither hides
the others nor shortens a cue. A write is attempted even when reading fails.
Only a reveal happening now may replace a time that cannot be read.

**When cues cannot be read.** A failed read is not an empty store: another tab
may have shown an answer that this page cannot see. From the first failed read,
including the first one after opening, there is an *evidence gap* of at most 30
minutes. During it, ordinary reading, meaning, character and lesson attempts
and Quick Check answers count as assisted. Nothing is held back on that
account, so study goes on. A right answer leaves the card's step and due date
unchanged; a miss still counts as a miss. The gap ends as soon as every local
cue of this history can be read. A failure that lasts does not start another
gap, and session storage remembers the start across reloads. A new failure
after a recovery starts a new gap. The end of a gap never expires a known cue:
an answer shown at minute 29 of a gap still counts until minute 59. If neither
store accepts a write when the page loads, the first 30 minutes after loading
are treated the same way.

**Reset and import.** Cues never cross from one learner history to another. A
reset, a replacing import and an import into empty progress leave the old cues
unreadable in every tab, and the tab that did it deletes them. If that tab is
closed before it can, the old entries stay in local storage, still unread, until
a later look at an answer clears those older than 30 minutes. A cue already
made under the new history is never erased by that cleanup. A successful
**Combine both** or **Add** into existing progress keeps cues for the same
learner. In an empty browser, **Import** also keeps cues when the combined file
contains only spoken familiarity reports and its learning event stream is empty.
A file with learning events follows the regular rules even if it has zero graded
answers. Explicit Replace still clears the old cues. When cues continue, the app
writes a link from the new history key to the previous one. Every tab can then
read the previous key's cues with their original times, including after reload.
The link expires like a cue. Cues are never read from a file.

**Limits.** The app cannot count an answer it has no record of:

- If both the local reads and session storage fail, nothing remembers when the
  gap began, so each reload starts another 30-minute gap. Study continues, but
  attempts in it earn no unaided credit.
- If a tab cannot write to local storage, other tabs receive no event and
  cannot know about its reveal.
- If every store refuses a reveal and works again before the page reloads, the
  retry looks unaided.
- If another tab shows an answer late in a gap and its event is not received,
  as when this tab was closed, an attempt after the gap looks unaided while
  reads keep failing.
- If the device clock is set back, an answer shown before the change does not
  count until the clock passes its time. Showing the same answer again counts
  from the new time, which replaces the earlier one: if the clock is then
  corrected, only the second reveal is remembered.

A word counts as shown when the word itself was, or, for a single
character, when a shown word used that reading of it. A word also counts as
shown inside a longer one when both the characters and their syllables match
at that place (朋友 *péng you* in 女朋友 *nǚ péng you*, but not 大夫 *dài fu* in
士大夫 *shì dà fū*). The session uses
this in four ways:

- **Within a session**, reading cards come first, single characters
  before longer words, so 点 is asked before 一点 shows it. A reading card
  that an earlier reading card of the session would reveal waits for a later sitting.
  After grading, the same check also holds scheduled readings exposed by
  a dictionary visit since the session was planned. Pausing alone leaves
  the queue unchanged.
- **Across sessions in one sitting**, a reading check whose pronunciation
  was shown in the last 30 minutes waits. A backlog split over two
  sessions can end the first on a choice card for 看; starting again at
  once no longer begins with "read 看". A written cue without pinyin does not prime other words in that cue.
- **First attempts** use the exposure history at the moment the learner
  selects **Show answer**. A lookup before reveal can prime the attempt.
  Opening **View full entry** after reveal leaves that judgment intact,
  even if the learner has yet to grade the card. The lookup still counts
  toward later checks.
- **An open scheduled check** uses the same moment. If the learner looked
  the word up before **Show answer**, the review is saved with
  `"primed": true`. "Got it" and "Close" then leave the card's schedule
  unchanged: it stays due and is asked again in a later sitting, as if it
  had been held back. "Missed" still counts as a miss. The pilot report
  leaves these reviews out of review accuracy and counts them separately.

**Character and meaning reviews.** Before filling the session and after
each answer, defer a choice when a direct preview paired the character
with that reading. Defer a meaning review when the preview showed that
word’s meaning. Pinyin alone leaves the meaning review eligible. A paused
question keeps its options and context. Capture help when the learner
picks a character or presses **Show meaning**. An assisted success
finishes the prompt without a review event, so the card keeps its due
date. A miss still records a lapse. Looking up the answer after that
decision leaves the original attempt intact.

Held-back checks stay due and come back in the next sitting. The home
screen says how many are waiting. A card being relearned (a missed reading,
meaning or character choice, or a lesson answered "Not yet") is never held back
or counted as assisted, whether it returns later in the session or in a new one:
repeating an answer just seen is its purpose. The miss has already lowered its
step, and a right answer moves it up by the ordinary rules. Thirty minutes is a heuristic for "the same sitting", the
gap the pilot report also uses; a pronunciation seen earlier in the day,
or on an earlier day, counts as spaced exposure, which the design accepts.

**Vocabulary is asked, never inferred.** The reading card asks "New word to
me" whenever the learner has not yet answered it for that word: on first
attempts, and on the first quick check of a placed word, since placement
says nothing about whether the learner knows the word by ear. Logs from
an earlier version of placement contain a "known" answer for every placed
word, written by the app in the same batch as the placed lesson. Replay
leaves out a "known" answer with the same time stamp, word and reading as
a placed lesson, so the next check asks; an answer the learner gave later
is kept.

**Home progress.** `progressLists` in `model/session.ts` derives six learning
lists from the replayed state and current lessons. `skippedWords` in
`model/skips.ts` supplies the separate skip list. Each Home number is the
length of its list.

| List | What counts |
|---|---|
| Lessons done | Each recorded completion and any other lesson whose new readings have all been introduced. Each row names the lesson and its anchor word. |
| Character readings introduced | Each character and reading in the introduced set after replay, including placement and reading-only lessons. 行 *háng* and 行 *xíng* count separately. |
| Character readings recognized | Current choice cards at step 3 or higher, including retired cards. |
| Words introduced | Current word reading cards, including placed words awaiting their first check. |
| Words mastered | Current word reading cards at step 3 or higher, based on self-grades. |
| Words new to you | The latest vocabulary report for the current word reading says “new”, even after the meaning card retires. |
| Skipped words | One row per word and reading with an active skip, even if it no longer matches a lesson. Skipping adds no evidence of mastery. |

Step 3 is the 16-day interval on the review ladder. It says nothing about
the time remaining until a review or how long the learner will remember.
A skip keeps existing evidence. It removes an unfinished lesson from the
denominator only when the lesson has nothing left to teach.

**Retirement.** Once mastered, a choice card or meaning card is not
reviewed again: the character and the word keep being met on reading
cards, which stay on the schedule for good.

**The review log** is the only source of truth. It is a list of events in
the browser's database (IndexedDB, `huiyi`), one record per event:

```json
{"id": "6f1c…", "device": "9f2a…", "sequence": 1, "at": "2027-03-28T04:00:00.000Z", "localDate": "2027-03-28", "rulesVersion": 1, "kind": "lesson", "lesson": 7, "word": "不", "pinyin": "bu4", "readings": ["不|bu4"], "recognition": "not_yet"}
{"id": "0b7e…", "device": "9f2a…", "sequence": 2, "at": "2027-03-28T04:00:00.000Z", "localDate": "2027-03-28", "rulesVersion": 1, "kind": "vocab", "word": "不", "pinyin": "bu4", "answer": "known"}
{"id": "c41d…", "device": "9f2a…", "sequence": 3, "at": "2027-03-28T04:00:17.000Z", "localDate": "2027-03-28", "rulesVersion": 1, "kind": "review", "card": "read", "word": "不是", "pinyin": "bu4 shi4", "answer": "got", "first": true}
```

All state is rebuilt by replaying the log, so the scheduler can change
without losing history, and two devices' logs can be combined.
[Recorded events](#recorded-events-and-combined-logs) explains the fields.

Earlier versions kept an array of events, without IDs, in local storage
(`huiyi.events.v1`, the *v1 log*). The app [moves it](#moving-progress-to-the-database)
when it opens. It keeps using the v1 log only where the database cannot be
used: a page without HTTPS (the `--host` Wi-Fi setup), a browser without Web
Locks, or a move that failed, until a later try succeeds. Skipping words and importing
files need the database.

- **One interface to storage** (`model/progressStore.ts`). The app loads,
  adds to, resets, exports and imports progress only through it, one
  request at a time.
- **Validation.** Before replay, every event is checked: its kind and
  fields, a lesson number that is a positive whole number, words and
  pinyin of the right form, and character readings written as `行|hang2`.
  Damaged progress is reported and left untouched, never replaced. The page
  offers a download of what is stored, exactly as it is, except for a
  database from a newer version of the app, which only that version can open. If an event is
  missing, the app opens, says so and offers a download.
- **One tab saves** (`model/journal.ts`). Two tabs could grade the same due
  card, so one tab holds a Web Lock (`navigator.locks`) and is the only one
  that can start sessions, place words, skip, import or reset. Other tabs
  show "HUIYI is open in another tab", follow the saved log, and take over
  when the writing tab closes (the browser releases its lock, even after a
  crash). A tab taking over reads the log again first, so it does not
  depend on having been told of a change. On the v1 log without Web Locks,
  every tab writes, a session open in one tab ends when another saves, and
  saves made at the same moment can still overwrite each other. Before retrying
  a pending answer, the tab checks the legacy reset marker and verifies that
  its earlier log is still the beginning of the current one.
- **An answer is never only in memory.** It counts at once and is written to
  the database in the background, which takes some milliseconds. Closing the
  page in that time would lose it, so at the tap it is also noted in local
  storage (`huiyi.unsaved.v1`). The note is deleted once the answer is
  stored. An answer still noted when the app next opens is saved then, also
  if that version moves progress back. It is never counted twice.
- **Failed saves.** If the browser refuses to save (storage full or
  blocked), the page says so and keeps the answers. They are saved with the
  next answer, with **Try again**, or when the app next opens, and are
  included in a download. If local storage is full as well, closing the page
  loses them, and the browser asks before it closes.
- **Progress deleted elsewhere.** Answers that belong to progress another tab
  reset or replaced are never added to the new progress. The page offers
  them as a file, which can be imported.
- **Curriculum revisions.** A rebuilt curriculum can renumber lessons or
  correct a reading: fixing 结果 from *jiē* to *jié* shifted 277 lesson
  numbers between two builds. The log is never rewritten. Before replay,
  each lesson event is matched to the current lesson with the same anchor
  word and reading, and keeps only the character readings still taught
  (`model/curriculum.ts`). A lesson also counts as done when every reading
  it teaches has been introduced. Cards for readings no longer taught stay
  in the state but are never asked or counted. `node scripts/compat.ts OLD
  NEW` (in `web/`) replays a learner who did every lesson of an earlier
  export. Against the pre-correction export, all 1,646 lessons replay without repeats and every due choice can be shown.

### Study prompt after a missed reading

Two learners can both miss 尴尬 for different reasons. One already says
*gāngà* and needs to connect it to the characters. The other has never heard
it and needs the meaning first. When a learner has reported their
[spoken familiarity](interface.md#spoken-familiarity-and-recovery) with the
lesson's exact sense, the answer side adds one line of advice
(`practiceHelp.ts`):

| Report | Prompt |
|---|---|
| I use it, I understand it | Say the word slowly and point to the character for each syllable |
| Sounds familiar, New to me | Start with the meaning, then look for the character in the lesson's examples, or say the word again if the card has none |
| None, undone, conflicting, retired or for another sense | Nothing |

“Sounds familiar” does not show that the learner knows the meaning, so it is
treated like a new word. The prompt appears after **Not yet** on a lesson, and
on a retry once its answer is shown if the last reading is known to have failed.
**Show answer** alone is not a miss. The prompt is fixed at reveal, so a report
made on an open card applies from the next attempt. It never changes a grade,
due date, card order or saved event.

**Coverage.** A lesson has a mapping when its anchor word is one of the
[markable senses](#spoken-familiarity-storage): 尴尬, 银行, 后, 没有, 男人,
女人, 晚上, 上班, 故事 and 学校. Other lessons show no prompt.

**Limit.** The saved event `not_yet` covers both **Not yet** and **Continue**
after an assisted answer. Only the open page remembers which was pressed, so
after a reload the retry of a **Not yet** lesson is ordinary.

### Spoken familiarity storage

The model keeps voluntary reports in a separate section of the existing
IndexedDB `about` record. They never enter grade replay. A report preserves
the spelling, numbered reading and sense. Only an active mapping can
supply familiarity. Concurrent answers that disagree leave the result
unknown until a correction covers both. A skipped question adds no report.

Pending reports use `huiyi.unsaved-reports.v1`. Discarding one queue leaves
the other intact. A refused reconnect preserves the writer’s old snapshot
so an answer cannot follow a reset into a different history.

Grade-only backups retain schema 1. Backups with reports use schema 2.
Older clients cannot read these files and omit reports from their own
exports. The model can isolate invalid reports while retaining valid
grades. The IndexedDB version supports report imports with recovery and loss warnings.
Creating a report requires a verified sense in `spoken_senses.json`, which
`curation/spoken_senses.tsv` lists: 39 everyday words for the marking page and
nine dictionary senses. All are agent-reviewed, not reviewed by a fluent
speaker. A local preview can replace the file with `VITE_HUIYI_FAMILIARITY_URL`.
If the file is missing or invalid, the app offers no reporting and leaves
saved reports untouched. Older progress storage offers none either.
A draft from another history needs a separate download.

### Downloads and imports

Home downloads the log as one file (`model/transfer.ts`), with skips,
answers not yet saved and the names of the histories in it. **Import
progress** (`#/import`) reads such a file, or one downloaded by an earlier
version. Nothing is written before the learner has seen what the file holds
and chosen.

Suppose a phone and a laptop each have 不 and have since been used apart.
Importing the phone's file on the laptop shows how many answers are new,
then adds only those. Importing it a second time reports nothing new.

| The file, compared with this browser | What the learner is offered |
|---|---|
| This browser has no progress | Import |
| The same history, or one combined with it before | Add the new answers. If there are none, the page says so. |
| Progress that was reset or replaced here | Combine both or replace, no default |
| Another history | Combine both or replace, no default |
| The same answers under other IDs, as after moving progress back and forth | Replace only: combining would count them twice |
| From a newer version, damaged, or with answers missing | Refused as a whole. Nothing is written. |

Replacing says how many answers exist only in this browser and offers a
backup first. Importing the backup brings them back. An import is refused if an
answer was saved since the preview, and is one database transaction, so a closed
tab leaves it done or not done.

A failed reopen keeps the last readable snapshot available to Download.
If a pending answer has already reached the database, the file keeps its
stored copy once. Two stored copies of an ID must agree on device, sequence
and predecessors. A download taken before saving can still receive its
permanent numbering. An explicit predecessor does not excuse a sequence gap.

After any reset or import each tab clears its placement draft and selection when
it sees the new history key, including on return. Answers shown in the last 30
minutes stop counting too, except after combining with existing progress or
combining a report-only file into empty progress (see
[Independent reading checks](#independent-reading-checks)). A merge changes the
history key even though it keeps the writer generation. Recopying a continuing v1
log preserves the key even though the writer generation changes.

Every history has a random name, its *generation*. The file carries it and the
names combined into it, which is how a file is recognized. If a file has an event
with this device's number that this browser does not have, as after site data
was restored, the browser takes a new device ID for later answers.

### Recorded events and combined logs

A learner can combine the history of a phone and a laptop without losing or
doubling answers. `model/events.ts` defines the events, `model/history.ts`
their order, `model/merge.ts` the replay and `model/eventStore.ts` the
database.

**Recorded events.** Each event keeps its v1 fields and gains:

- `id`, a random UUID that identifies the event wherever it is copied;
- `device`, an ID for one browser's storage;
- `sequence`, 1, 2, 3… per device, the order that device recorded;
- `after`, only where the sequence cannot show what came before: the IDs
  of the events directly before this one;
- `localDate`, the learner's calendar day when it was recorded, used for
  daily counts instead of recomputing the day from `at`;
- `rulesVersion`, the replay rules it was recorded under (absent means 1).
  An event of any kind from a newer version than the app knows stops
  replay with a request to update the app.

`at` is the device clock exactly as recorded, never adjusted, and always
in UTC (`2027-03-01T10:00:00.000Z`): a time without a zone would mean a
different moment on each device.

**What came before.** Normally an event follows its device's previous
sequence number, and `after` is absent. Three kinds of event need it:

- the first answer after a v1 log is moved, which names the log's last
  event;
- the first answer after an import or sync, which names this device's
  last event and the last imported ones;
- every migrated v1 event, which names the one before it, because copies
  of one log share a device ID and sequence numbers.

For example, the first answer after a move:

```json
{"id": "6f1c…", "device": "9f2a…", "sequence": 1, "after": ["v1-83be…"],
 "at": "2027-03-28T04:00:00.000Z", "localDate": "2027-03-28", "rulesVersion": 1,
 "kind": "review", "card": "read", "word": "不是", "pinyin": "bu4 shi4", "answer": "got", "first": false}
```

If an event that should be there is missing, named or a gap in a device's
numbering, an import is refused whole. Saved progress still replays without
it, and the replay lists what is missing so the app can warn the learner
and offer a download.

**v1 logs.** An old log gets deterministic IDs instead of random ones:
each event's ID hashes its content and the ID before it, and the log's
identity is a hash of its first event. Converting the same download twice,
or a longer download of the same log, gives the same IDs, so importing both
doubles nothing; two identical answers in a row stay two answers. Two
copies that diverged share IDs up to that point and none after it. v1
events have no `localDate`. Their day is inferred from their time in the
time zone of the device doing the replay, which is what the app does today:
an answer at 23:30 in Toronto replayed in Shanghai counts on the next day.

**Order.** Combined events are deduplicated by ID; two different events
with the same ID are refused rather than guessed. An event always comes
after the ones it follows. Between events where neither is known to have
come first, the earlier time goes first, with device, sequence and ID
breaking ties, so every input gives exactly one order.

**Wrong clocks.** Along the chain of events that follow each other, times
should never go backwards. Where they do, the largest set of times that
agrees with the chain is trusted and the rest are rejected; on a tie, the
earlier times are trusted. In days 0, 365, 0.01, 0.02, the 365 is
rejected. Two devices that never synced need this: nothing but clocks can
order them, and one wrong time would otherwise hold back everything its
device did next.

A rejected answer counts from the last trusted time before it, for due
dates as well as order. Its recorded `at` never changes. Correcting only
the order would hide words: here the phone teaches 不 on day 0 and the
learner reads 不是 right on day 1, but the answer is stamped a year off. A
laptop that never synced gets 不是 right on days 4 and 11.

| 不是 is next due on | Recorded time kept for due dates | Corrected time (used) | Right clock |
|---|---|---|---|
| Clock a year ahead, phone only | day 369 | day 4 | day 4 |
| Clock a year ahead, phone and laptop | day 369, laptop's answers ignored | day 27 | day 27 |
| Clock a year behind, phone only | day −361, so at once | at once | day 4 |
| Clock a year behind, phone and laptop | day 27 | day 18 | day 27 |

The trade-off is extra reviews. A corrected time is an estimate, and the
earliest one possible, so a word may come back sooner than it should, or a
right answer may not count and be asked again. After a clock was set back
5 minutes during a session, that cost at most one extra review of each word
in 300 random sessions (`merge.test.ts`). Replay on one device then no
longer matches the v1 app exactly. `scripts/migration.ts` lists each
rejected answer and each due date that changed.

**When the earliest time is not known.** This happens in two cases:

- A device's first answers have no trusted time before them. Borrowing the
  next answer's time would put words off: a first answer on day 0,
  followed by one on day 10, would move a three-day check from day 3 to
  day 13.
- The answer's own time is earlier than the trusted one before it, so
  either could be wrong. If 他 and 我们 are stamped day 365, the clock is
  fixed, 不是 is read right on day 1 and one more answer is stamped day
  366, the right time looks like the odd one out. Counting 不是 from day
  365 would hide it until day 368.

A card that such an answer creates is due at once, without the step it
would have earned, so reading it again gives the usual 3 days. If the word
already has a card, a right answer leaves its step as it is. It leaves the
date too, so another device's 35-day schedule stands, unless the answer's
own device had seen every change to the card. Then that date may itself
come from the wrong clock, and the word is due no later than the answer's
recorded time. A miss counts as a miss.

**What a correction guarantees.** A correction never makes a word due later
than leaving its time uncorrected (`merge.test.ts` checks this with several
sessions on a wrong clock). It cannot promise the date a right
clock would have given, because the trusted time before it can itself be
wrong without anything showing it. In 12,000 random histories with one
session 8 days fast, 20 of 991 corrected words came back later than with
the right clock, by up to 8 days, where the wrong session's times ran
exactly up to those of the next one. With the session 8 days slow, or 30 or
365 days fast, none did.

Simulated histories of one word with one answer a year off, compared with
the same history under a right clock. Each device asks the word only when
it looks due there:

| Wrong time on | Histories | Word due later than with the right clock |
|---|---|---|
| One device, its first answer | 20,000 | 27, all already due when the error came to light |
| One device, a later answer | 14,756 | 0 |
| Two unsynced devices, the phone's first answer | 20,000 | 776 (3.9%), by up to 21 days |
| Two unsynced devices, a later answer of the phone's | 14,835 | 822 (5.5%), by up to 29 days |

With two unsynced devices the later date nearly always comes from another
right answer, given at a trusted time, that would have been too early to
count had the wrong time been known. These figures come from one-off
simulations of random histories, not learners. They show what can happen,
not how often, and other assumptions give other rates.

**Limits.** Wrong times cannot be fully corrected when:

1. **Nothing contradicts it yet.** A wrong time is found only when the
   same device records another answer that disagrees with it. Until then
   it is used as recorded. A first time in the past, such as 2020, is
   never contradicted; its words are simply due at once.
2. **Most of a device's times are wrong.** The right ones then look like
   the odd ones out until enough of them follow. Their words are due at
   once, or keep their recorded dates if nothing trusted follows yet, and
   their right answers earn no steps. The wrong times count as recorded. A
   placement counts as many times, one for each lesson it places: 360
   lessons placed on a clock 5 days fast outweighed 297 later answers in
   one simulated learner. Nothing is lost or hidden, but the learner
   repeats reviews.
3. **Browser storage was copied.** The copies share a device ID and
   numbering, so which copy recorded an event is not known. Events after
   that point replay by their recorded times, and none is corrected. If
   one copy then imports a history, the other's later events may replay
   after it although they are unrelated.

**Rules for overlapping work.** A learner who studies on one device at a
time replays exactly as before. These rules change the result when two devices
worked offline on the same cards. On one device only the first three can
apply, if a lesson was repeated or two tabs saved overlapping work:

1. **A lesson counts once.** If both devices studied lesson 7, the
   second completion adds nothing, unless it taught readings the first
   did not, as when the devices had different versions of the lesson.
   Those readings are introduced, each with its choice card. A repeat
   that failed also tells us about the word: see rule 2.
2. **A repeated lesson that failed is a miss.** "Read wrong" or "not
   yet" shows the learner could not read the word then, whether it had
   been placed or taught. If the phone has 不 due on day 26 and the
   offline laptop records "not yet" on day 11, 不 is relearned on day 11
   and back on day 12. Only the word's reading card moves; its choice
   cards keep their dates. The repeat is still not a second lesson.
   After a placement, which does not count towards a day's lessons, it
   counts as the first. A lesson whose reading had just been seen (`primed`)
   is no failure. A failure from before the other lesson does not
   undo later progress. The cost is an extra review after a slip.
3. **Only the earliest first attempt is first.** A later "first" answer
   on a card that already exists becomes an ordinary review, so pilot
   first-attempt figures are not inflated.
4. **An early correct answer counts only if its device had seen the
   card's last change.** The app asks a card only once it is due by the
   device's clock, so an early answer normally means the device had not
   seen another's review. If the phone moved 不是 to 35 days and the
   laptop, not knowing, answers it correctly before it is due, the
   laptop's answer does not promote it again to 80 days. A clock set back
   during a session can also stamp an answer just before its card was
   due. Then the order of events shows that the device had seen the last
   change, and the answer counts as usual. A miss always counts, in a
   review or a lesson, so a forgotten word is never hidden.

**Known limitation.** Whether an answer was unaided is what the recording
device knew. If the phone teaches 不, whose examples show 不是 with its
pinyin, and the learner reads 不是 minutes later on an offline laptop, the
answer still counts as unaided.

Before devices sync, clocks can still invert cause and effect: a relearning
answer on a device whose clock is a few minutes slow can sort before the
miss it followed. Tests show the result is conservative (the card stays in
relearning and is due no later than in the true order). An answer recorded
after a sync names what it followed, so its order no longer depends on
clocks.

**Speed.** Replay of one device's history, or of devices that sync daily,
takes 0.1–0.2 seconds for about 15,600 events on an Apple M4, and two
devices that never exchanged files, with 20,000 events between them, take
under a second. Tests count the work instead of the time: ten times the
events may take at most 15 times the work. Each event knows how far along every
device's history it had seen, so rule 4 does not search back.

After an answer the app does not replay everything. If the answer simply
follows the last one, on the same device and no earlier by its clock, only it
is added (`Replayed.extend`), with the same result. While the device's clock
contradicts earlier times, every answer needs a full replay.

**Skips and restores** are events too. A restore names the skip IDs it
undoes for that word, and a word stays skipped while any of its skips is
unrestored, so the outcome does not depend on clocks or arrival order.
[Skipped words](#skipped-words) describes what a skip does.

`node scripts/migration.ts FILES` (in `web/`) converts downloaded v1
logs and checks that the converted log replays to the same state. Where
times were rejected it lists them and the changed due dates, and fails on
any difference they do not explain.

### Corrected readings

Saved progress names a word by its spelling and pinyin. When the pinyin the
app teaches turns out to be wrong and is corrected, progress saved under the
old pinyin must stay with the word. 老婆, for example, was taught as `lao3 po2`
and is now `lao3 po5`: someone who has practiced it keeps their review
date, their known or new answer, their skip and their by-ear mark.

A correction is a reviewed row in `curation/corrected_readings.tsv`. The build
ships it on the word as `former_readings`, so the word and its correction
always arrive together. The app applies it whenever it replays events
(`withCurrentReadings` in `model/curriculum.ts`):

- **Saved events are never rewritten.** Replay sees the corrected pinyin;
  storage, downloads and imports keep what was recorded, so copies of one
  event on two devices still match.
- **Answers under both readings are one history.** They are replayed in the
  order they happened, under the
  [rules for overlapping work](#recorded-events-and-combined-logs). A lesson
  done again after the correction is not a second lesson.
- **Choice cards are untouched.** They are about a character's own reading:
  婆 is still `po2`.
- **By-ear marks and pinyin just seen follow too.** A mark saved under the old
  reading keeps its answer and undo history. A word shown with its old
  pinyin just before the update still waits 30 minutes for a reading check.

**A correction must never merge two real readings.** 行 is `xing2` (OK) and
`hang2` (a row), and progress on one says nothing about the other. The build
stops unless every dictionary meaning of the old reading is also a meaning
of the new one, with the same traditional form. It also stops if the new
reading is not the one taught, if a single character's old reading is
taught in its own right, or if a by-ear sense still uses the old reading.

**Limits.** The build cannot tell that a taught reading changed and no
row was added; whoever corrects a reading must add it. A device still
running a version from before the correction does not know it: it shows both
histories separately until it updates, and a skip undone elsewhere stays
in force there until then.

### Moving progress to the database

`model/moveProgress.ts` moves a v1 log when the app opens. The v1 entry in local storage says which copy is real: the log until the
move is complete, then a marker that names the database's history and keeps
the original log inside it.

Suppose 不是 is due in 7 days. The move converts the log in memory, checks
that 不是 and every other card keep their dates, writes the copy in one
transaction, reads it back, and only then writes the marker. If the tab
closes before that, the log is still the real one: the learner can go on
answering, and the next try copies it again. If the browser refuses any
step, the same holds.

A copy is replaced only when nothing in it can be lost: every answer in it
is in the log, or it holds copied answers only and the learner has reset the
log since.

Moving back writes every answer as a v1 log. It does not empty the database
straight away: a browser writes local storage to disk some seconds after it
reports it as saved, but the database at once. In a test that killed
Chromium 2 seconds after moving back, the log was gone and the old marker
was back. So the database keeps a copy of the log for a day, then drops it,
or sooner if the learner resets the log. If the tab closes at any point, the
next try finishes. A tab that was still using the database can no longer
save there. After a crash the answers are in the database, but in rare cases
the app stops because it cannot tell which copy is right.

When both copies have answers the other lacks, the move changes nothing and
the app shows both, with the number of answers in each and the latest one. The
learner chooses, after seeing how many answers exist only in the other copy, and
can download it there. If the database
has 不是 from day 10 and the old log has 他 and 她 from later days, choosing the
database deletes two answers that exist nowhere else, so `compareCopies` counts
them first. `chooseCopy` keeps the chosen copy and deletes the other in one
step, and refuses if either has changed since the learner saw it.

The browser has 10 seconds to respond. For skips, restores, resets and imports,
the app asks IndexedDB to abort at the deadline. If commit has begun, it waits
for the result. Background answers can be retried by ID. If the progress has
not moved, the learner stays on the old log. If it has, the app shows an
error and **Try again**: the original kept in the marker is never used
instead, because it lacks every answer given since the move.

`npm run try-move -- FILE` (in `web/`)
tries the move and the way back on a downloaded v1 log in temporary
browsers. `npm run try-app -- FILE` does the same with the whole app: the move,
a move that cannot finish, a database that stops answering, choosing a copy,
moving back, skipping, a download and an import. For a current-format file it
compares every recorded event and card date after import, reload and export.

**Undoing the move.** A build with `VITE_STORAGE=old` (`src/config.ts`) moves
progress back instead. It cannot do so once a word was skipped or another
device's answers were imported, because the v1 log has no place for them.
Then it goes on using the database.

## Scheduler

A fixed ladder of intervals:

| Answer | Next review |
|---|---|
| Got it | Next step: 1 → 3 → 7 → 16 → 35 → 80 → 180 days |
| Close | Same step again, at least 1 day |
| Missed | Back to learning, shown again later in the session |

An anchor read correctly in its lesson, or an unlocked word read correctly
at an independent first attempt, starts at the second step (3 days).

**Comparison with an adaptive scheduler.** `node scripts/simulate.ts`
(in `web/`) runs simulated learners through the real session code on the
real lessons for 120 days. Each card has a memory strength that decays
between reviews and grows with spaced successes. The learner profiles,
memory model and seconds per card are assumptions, not measurements, so
the figures compare schedulers and settings; they do not predict real
learners. The alternative scheduler is SM-2-like: each card has its own
ease, lowered by Close and Missed, which multiplies its interval. The
simulated learner answers as the app allows: Close only on reading cards,
and a vocabulary answer with every first attempt.

Mean of 5 seeds; "steady" figures are the mean over study days in the last
30 days. Review accuracy is the share of scheduled reviews (relearning
included, first attempts excluded) answered **Got it**; Close counts as not
right, as in the pilot report.

| Learner | Scheduler | Lessons done | Readings recognized | Words mastered | Review accuracy | Steady minutes a day | Steady lessons a day | Longest day (minutes) |
|---|---|---|---|---|---|---|---|---|
| Typical | Ladder | 477 | 508 | 819 | 83.1% | 13.7 | 3.9 | 18.7 |
| Typical | Adaptive | 479 | 498 | 759 | 83.4% | 13.5 | 4.1 | 18.1 |
| Struggling | Ladder | 348 | 360 | 549 | 76.4% | 15.2 | 3.6 | 22.8 |
| Struggling | Adaptive | 324 | 333 | 452 | 77.5% | 15.1 | 3.4 | 21.3 |
| Strong | Ladder | 580 | 615 | 1,015 | 87.0% | 12.6 | 4.4 | 17.1 |
| Strong | Adaptive | 576 | 602 | 972 | 86.7% | 12.6 | 4.3 | 17.5 |

The profiles study on 85%, 70% and 95% of days respectively. Both schedulers
meet the 20-minute steady-state target. The ladder remains simpler and
produces more simulated mastered words for all three profiles. The longest
ladder day was 22.8 minutes. Actual session times remain a pilot question.

## Sound clues

Most characters combine a part that hints at the meaning with a part that
gives the sound. 请, 清, 情 and 晴 all contain 青 *qīng* and are still
read *qing* in some tone, so a learner who knows 青 can guess most of
请's sound. In others the link has worn away: 地 *dì* and 池 *chí*
contain 也 *yě*, which says nothing about their sound today.

A lesson's answer side shows, for each new character with a useful link:

```
请 has 青 qīng (same syllable, other tone), like 情 清 taught earlier
```

**How it works** (`pipeline/families.py`):
- The sound component comes from Make Me a Hanzi's etymology, which marks
  a character as pictophonetic and names its phonetic part. A component
  the export has no reading for (佥) gives no clue.
- Each taught reading is labelled by how close it is to the component's
  nearest reading: **same** (syllable and tone), **tone** (same syllable,
  other tone: 们 *men* for 门 *mén*), **rhyme** (same final, other
  initial: 精 *jīng* for 青 *qīng*) or **none**. Spelling conventions are
  undone first, so *ye* and *de* don't rhyme (y is spelling, the finals
  are *ie* and *e*), nor *zhi* and *ji* (the *i* after zh, ch, sh, r, z,
  c and s is a different vowel).
- A family is **reliable** when it has at least two taught members and at
  least half of them are labelled same or tone. A same or tone link always
  gets a clue (认 *rèn* from 人 *rén*, in a family of one); a rhyme gets one
  only in a reliable family. The 也 family gets none.
- The siblings listed are the family's other members, already taught,
  with a useful link to the component reading the clue shows, labelled
  against that reading. 若 has two readings: a clue for 惹 shows 若 *rě*,
  so 诺 *nuò*, which rhymes with 若 *ruò*, is not listed with it.

A phonetic must also appear in the simplified decomposition. For example,
票 is visible in 標 but absent from 标. The source etymology remains intact.
The clue generator excludes readings supported only by variants, references
or missing definitions, plus reviewed obscure uses such as 甬 *tǒng*.
It then recomputes reliability, labels and siblings.

406 of the 1,870 readings have clues. The [agent-assisted evaluation](curriculum-review.md)
records the provisional 48/50 on the original sample, and on a fresh
seeded sample from 98 reliable families the corrected 50/50 with a
conservative second review of 48/50 (继 and 袭 judged wrong; see
Limitations). Neither constitutes human validation.
The pre-pilot target is at least 45 correct families in 50 distinct, fully
judged rows. Each requires correct labels and useful visible sound links.
Run `python -m pipeline.evaluate_families` to summarize the recorded sample.

## Lookalikes

Choice cards are only a test of reading if the wrong options are
plausible: telling 已 from 很 is easy, telling 已 from 己 is not. Each
taught character has up to six lookalikes, ranked from Make Me a Hanzi's
decompositions (`pipeline/lookalikes.py`):

- Each character is split into its immediate parts (晴 = 日 + 青). Parts
  are weighted by size, with two exceptions. A radical beside or above
  the other part counts for less (讠 in 请), because the eye goes to the
  larger, distinctive part: 根 and 银 are confused, 根 and 树 are not. An
  enclosing frame counts for more than what it encloses (门 in 问).
- Two characters score by the weighted overlap of their parts. Identical
  structures with one part swapped score high (晴 睛), as does one
  character containing the other plus a single stroke (大 太).
- 22 simple pairs that decompositions cannot rank, such as 己 已 and 未 末,
  are listed by hand in [`curation/lookalikes.tsv`](../curation/lookalikes.tsv)
  and come first.

**Evaluation** (`python -m pipeline.evaluate_lookalikes`). A separate set of
123 commonly confused pairs, taken from 形近字 teaching lists and never
read by the build, is tested in both directions: does the second
character appear in the first's top 5?

| Ranking | Pairs found in the top 5 (both directions, 246 trials) |
|---|---|
| HUIYI lookalikes | 75.2% (pair found in at least one direction: 79.7%) |
| Nearest lessons (the earlier rule) | 0.0% |
| Random taught characters | 0.3% |

This is below the 80% target. Most misses are pairs that differ by a
stroke inside a part (汤 场), ties broken by teaching order, and
characters whose Make Me a Hanzi decomposition is incomplete (经 轻). The
evaluation set was assembled by Claude from published lists and has not
been checked by a person.

## Placement

Heritage knowledge is uneven: a learner may read 饺子 but not 的确, so
placement never assigns a level or infers one word from another. Home
offers it as "Skip the words you know" before the first lesson, and later
as a link at the bottom. After tapping, the learner chooses: **Skip selected
words** leaves them out until restored ([skipped words](#skipped-words)), and the
optional **Quick check first** tests them and schedules a later check.

1. **Tap.** Screens of 12 lesson words, each screen from one frequency band
   (lessons 1–100, 101–300, 301–600, 601–1,000, beyond), the bands in
   turn and the words within a band in random order. The learner taps
   the words they can read aloud. A band closes when fewer than a quarter
   of a screen's words are tapped; tapping ends when every band is
   closed, after 30 screens, or when the learner stops.
2. **Check** (optional). Up to 16 tapped words, spread over the bands, come back as
   "How do you read it?" with four pinyin options, graded by the app.
   Wrong options have as many syllables and differ only in tone where
   possible. The alternatives in dictionary entries, character records and
   reviewed same-sense variants are excluded from the wrong answers. A
   word answered wrongly is never placed, and a band with
   under 75% of its checks right is not trusted: none of its taps are
   used.
3. **Place.** Each remaining tapped word's lesson is recorded as placed
   (`"recognition": "placed"`): its readings are introduced and its cards
   start with a quick check, as for an anchor read correctly. Quick checks
   are spread at 20 a day from day 3. Placed lessons don't use the day's
   lesson allowance, and untapped words stay ordinary lessons. Nothing is
   recorded about vocabulary: the first quick check asks "New word to me".

**Editing and recovery.** Back goes to the preceding question or grid,
including the introduction from the first grid. Edit selection returns to
the last grid. Replaying the seeded sweep applies the changed band cutoffs.
Only reachable taps participate. Checks are resampled from that selection.
The option shuffle uses the draft seed plus lesson number, keeping options
stable when the question moves. First and current choices stay keyed by
lesson, including those that temporarily leave the sample.

The first response and the current choice must both be correct to earn
credit. An outside preview or logged exposure in the window at first answer
also rules out credit. Removing a failed check cannot improve band trust.
A removed success no longer helps. The displayed tally counts checked words
still selected. A prior miss can therefore still hold back a band even when
every remaining answer is correct. Placement supplies no independent recall
or vocabulary evidence.

The progress bar follows the current sample. The results summary can
include additional answers retained across selection edits. Needs practice
counts checked words that did not pass, including assisted or corrected
answers. Eligible lessons can include unchecked taps in trusted bands.
Showing feedback renews the 30-minute exposure window for those words and
their readings. Collapsed correct rows do not renew it until opened.
Dictionary links use the normal full-entry exposure rules. Revisiting an
answer preserves the original response and its assistance status.

The tab keeps a separate `huiyi.placement.v1` draft in session storage.
A reload or visit to another page preserves it when storage works. A
changed lesson pool or invalid draft starts over. Discarding clears the
draft but keeps recent exposure. Only explicit application writes placement
events and ends a paused session. The quick check never skips a word: a skip
is always the learner's own choice, never the result of a score.

A placed word is not skipped for good. Missing its quick check sends it
back to learning like any other card. Answering **Got it** to "Did you read
it right?" on a lesson card does the same for one word at a time.

**Simulation** (`node scripts/placement.ts` in `web/`). Simulated learners
know a set of lesson words; they tap a known word 97% of the time, pick
its pinyin correctly 95% of the time, and guess the pinyin of a word they
don't know (1 in 4). The over-claimer also taps 60% of the words they
don't know. Mean of 5 seeds on the real lessons; minutes assume 20
seconds a screen and 8 a check.

| Learner | Words known | Words shown | Known words shown | Placed | Placed but not known | Minutes |
|---|---|---|---|---|---|---|
| Beginner | 0 | 60 | 0 | 0 | 0 | 1.7 |
| Knows only food words | 22 | 60 | 1 | 0 | 0 | 1.7 |
| Uneven, fading with rarity | 446 | 352 | 223 | 216 | 0 | 12.1 |
| Strong | 1,193 | 360 | 296 | 287 | 0 | 12.1 |
| Gaps in common words | 872 | 360 | 227 | 184 | 0 | 12.1 |
| Over-claimer | 137 | 360 | 53 | 56 | 22 | 12.1 |

Honest learners have no unknown word placed. The over-claimer has 22
words placed that they cannot read, down from 44 with 12 checks.

**Recovery.** The same script then runs seven days of real sessions after
placement, studied daily. The learner misses the first reading card of
each word placed wrongly and answers everything else right. Over the five
seeds, all 111 wrongly placed words came back within the seven days, and
all 111 were asked again after the miss. None came back within 30 minutes
of any card (lesson, reading, meaning or choice) showing its pronunciation. 36 had been shown on an earlier
day (the simulated learner studies once a day): spaced exposure, which
the design accepts, not a just-revealed answer. Recovery still depends on the learner admitting
the miss: reading cards are self-graded. A learner whose knowledge is scattered thinly (the food
words) places almost nothing: sampling cannot find 22 words among 1,646,
and those lessons are passed with one **Got it** each when they come up.
Placement covers only what it shows, at most 360 words; a strong
learner's remaining known words are found the same way, one lesson at a
time. **Awaiting a try-out** by a person (roadmap Phase 5).

## Skipped words

A learner who already reads 不 should not have to practice it. **Skip this
word** on a lesson word's dictionary page, or **Skip selected words** after tapping words in
placement, leaves a word out until it is restored. **Skipped words** at the end of Home progress lists
them, each with **Restore**.

| Situation | What happens |
|---|---|
| A word not taught yet | No lesson, first try, review or example uses it. Nothing counts as learned. |
| A word already practiced | Its cards are not asked or counted as due. Its answers, steps and dates stay. |
| 不 is skipped, but 不是 needs the reading *bù* | At its place in the order, a short lesson teaches only that reading and starts its choice card. It counts as one of the day's lessons. Readings no other word needs are left out. |
| 银行 is skipped | 进行 is not affected: 行 is *háng* in one and *xíng* in the other. |
| Restored | The next plan uses the original due dates. A paused reading-only introduction stays ungraded. A word never taught gets its lesson, or, if its readings were taught on their own, a first try. |
| Skipped during a session | Future prompts omit it. A character question already shown keeps its context, options and recorded answer. |
| No fair distractor | Try another unskipped context. If none works, keep the card and its date out of the queue and due counts until a fair question is possible. |
| Skipped on two devices, restored on one | It stays skipped until the other skip is restored too. |

Skips and restores are [recorded events](#recorded-events-and-combined-logs), so
they are in downloads and survive an import. They name a word with its
reading (`不|bu4`). A skip whose word or reading is no longer taught does
nothing and can still be restored. `model/skips.ts` decides what remains to be
taught.

A reading-only lesson is an event of its own,
`{"kind": "introduction", "word": "不", "pinyin": "bu4", "readings": ["不|bu4"]}`.
It makes no claim that the learner read 不, and the pilot report counts it
apart from lessons.

`npm run skips` checks this on the full lesson data. Skipping each of the 1,646
lesson words on its own leaves 1,071 with a reading still to teach and
575 with nothing. In every case each reading another word needs is still taught.

A skip is trusted. Someone who skips a word they cannot read will not be asked it
again, unlike a word passed in the quick check, whose later check brings a mistake
back. Only the learner can bring it back, from the list or the word's
dictionary page.

## Pages

Besides sessions, the app has pages reached by their address, so it stays
a set of static files. Every page sits in the same frame: the HUIYI
lockup and navigation (a menu on phones, a side rail from 768 px wide) and
the HUIYI philosophy.

| Page | Address | Contents |
|---|---|---|
| Home | `#/` | Daily plan, Start or Resume practice, placement, progress and data controls |
| Home progress | `#/progress/wordsIntroduced` and the other five lists | Individual explanation and members. A character reading opens its associated words. |
| Practice | `#/practice` | Current in-memory card. Home pauses it, End session finishes it and a reload returns home with saved answers intact. |
| Search | `#/search?q=` | Words by characters, traditional form, a common misspelling (自已 → 自己, from the export's redirects), pinyin with or without tones (*yinhang*, *yin2hang2*) or a whole English word in the meaning |
| Word | `#/word/银行` | The word's pinyin, meaning and entries; the lesson that teaches or unlocks it; the learner's status; each character, linked |
| Character | `#/character/行` | The same entry as `#/word/行`: every reading with its meaning, lesson and words; sound clue; lookalikes. `?as=hang2` puts one reading first |
| About | `#/about` | Audience, philosophy, learning approach, progress, keyboard shortcuts and link to Sources |
| Sources | `#/sources` | Sources, authors, usage, licenses, reference materials, build tools and distribution caveats |
| Placement | `#/placement` | See [Placement](#placement) |
| Skipped words | `#/skipped` | Words the learner skipped, each with Restore |
| Import | `#/import` | See [Downloads and imports](#downloads-and-imports) |
| Words you know by ear | `#/known` (list); `#/familiar`, `?group=` (marking) | See [Words you already know](#words-you-already-know) and [Words you can read](#words-you-can-read) |
| Settings | `#/settings` | Interface language, pinyin placement, appearance, keyboard controls and optional shortcuts (see [interface](interface.md)) |

## Data for the app

`python -m pipeline.mvp` reads the export (`words.json`,
`characters.json`, `hanzi_components.json`, `redirects.json`) and the
curation files (`meanings.tsv`, `lookalikes.tsv`, `spoken_senses.tsv`,
`corrected_readings.tsv`), and writes to `data/build/mvp/` together with the license files:

| File | Contents |
|---|---|
| `lessons.json` | For each lesson: its number, anchor word and reading, new character readings, "you say it in" words and unlocked words |
| `lesson_words.json` | Forms, lexical and display pinyin, meaning, dictionary entries, character readings, rank, `depends_on_g2pw`, optional unpronounced `context`, accepted `alternatives` and `former_readings` (taught before a [correction](#corrected-readings)) |
| `lesson_characters.json` | Each taught character, with every reading, its meaning, the lesson that teaches it and its sound clue (`sound`), and the character's lookalikes (`similar`) |
| `redirects.json` | Misspellings that lead to a lesson word, for search (自已 → 自己) |
| `spoken_senses.json` | The senses a learner can mark, their identity registry and the marking page's groups |
| `mvp_info.json` | Settings, counts (including why top words were left out), the dependency check result, and hashes of inputs, code and outputs |

The output is reproducible: the same inputs and code give byte-identical
files.

**g2pW setting.** `--include-g2pw` turns off the default exclusion. The
step stops if any word in its files depends on g2pW while g2pW is excluded.
Current lesson words must be in CC-CEDICT, and none of the 186
g2pW-dependent top words are, so the setting removes nothing extra today.
It guards every other way a word could get into these files. `words.json`
itself is never filtered.

The check covers all anchors, examples and unlocks in `lesson_words.json`.

**Redirect spellings** (`redirects.json`) map a spelling to the word it
stands for, with no pronunciation. One of them, 着名, also coincides with
a g2pW-dependent export word.

**Other checks**, any of which stops the step:
- Every word used is eligible.
- Each reading is taught once, by a lesson whose word uses it.
- Each unlocked word becomes readable exactly at its lesson.
- Every word and taught character reading has a nonempty short gloss free of unresolved reference notation. A character taught separately and in a word has consistent glosses for the same reading.
- No proper-name reading is taught where a common word has the same sound.
- Stored pinyin keeps dictionary tones.
- Every curated meaning matches a real reading, and its traditional form,
  if given, matches an entry.
- A corrected reading never joins two readings with different meanings.
- Every markable sense names one dictionary entry of a lesson word that does
  not depend on g2pW, quotes one of its definitions and has a token unique to
  that word and reading.

## First 30 lessons

See the [agent-assisted review of each generated lesson](curriculum-review.md#opening-lessons).
Written frequency is a proxy for familiarity. Ask pilot participants which
examples they use in conversation, particularly 与, and which constructions
help them read unfamiliar words.

## Limitations

- **Meanings.** Automated checks verify form and consistency. A valid dictionary sense can still be wrong in context. The review targeted the opening lessons and flagged glosses, so errors may remain in the long tail.
- **Reading variants.** Selected ambiguous words have written cues and selected colloquial or regional readings are acknowledged. Dictionary coverage is incomplete. The app relies on self-grading for spoken answers.
- **Sound clues** trust Make Me a Hanzi's phonetic labels. Two sampled
  clues rest on labels the historical forms do not support: 继 *jì* with
  米 *mǐ* (米 comes from the simplified 㡭 of 繼) and 袭 *xí* with 衣 *yī*
  (衣 is the meaning component of 襲). The rhymes are real but
  coincidental. The rules are unchanged; other such labels may exist
  outside the sample.
- **Lookalikes** find 75% of the evaluation pairs in the top 5, below the
  80% target; a choice card's wrong options are then partly ordinary
  characters of similar frequency, which makes it easier.
- **Placement** relies on the learner's honesty in tapping. Its check
  catches heavy over-claiming, but not all of it. The quick checks that
  follow are self-graded, so they catch the rest only if the learner
  reports a miss.
- **Independent reading checks** rest on a 30-minute window: a
  pronunciation seen earlier counts as spaced exposure, though the
  learner may remember it. A multi-character word counts as shown only
  when the word itself was, not when each of its characters was shown in
  other words. Choice cards logged before `context` was recorded count as
  showing only the character's reading.
- **Two tabs** are kept from overwriting each other only where the browser
  has Web Locks (HTTPS or localhost). Answers that failed to save are
  lost if the page is closed before a later save succeeds.
- **Self-grading:** reading and meaning cards rely on honest
  self-assessment. Only choice cards are graded by the app.
- **Session-length figures** come from a simulation with assumed learner
  behaviour and seconds per card. The pilot will show real figures.
- **Progress is stored per browser.** Clearing site data deletes it unless
  it has been downloaded first.
- **Sentence-only words** such as 一场 are not taught until HUIYI has
  example sentences.
