# HUIYI interface

HUIYI uses warm porcelain surfaces, ink-blue type, Shanghai artwork and a
vermilion underline. This guide defines the shared application shell.
The [screens guide](#screens) covers practice cards and dictionary interactions.
The [learning design](learning-design.md) explains what each assessment measures.

The interface uses the existing curriculum, scheduler, placement rules and
learner event format. UI state and temporary exposure records are separate
from saved answers.

## Layout

HUIYI is a website in an ordinary browser tab. It draws no browser or phone
controls, scrolls as a normal page, and never fixes a bar over the
browser's own toolbars.

| CSS viewport width | Layout |
|---|---|
| Below 520 px | Full header and two-stroke menu button. Below the workspace, the statement stacks above the Shanghai illustration. |
| 520–767 px | The header stays above the workspace. The statement and artwork share a row below it. |
| 768–1,179 px | A 224 px sidebar replaces the header. The horizontal philosophy panel stays below the workspace. |
| 1,180 px and up | Sidebar, central workspace and vertical philosophy panel. The left and right columns are 224 and 256 px, increasing to 244 and 280 px from 1,440 px. |

Every route uses the same grid. The wide layout leaves at least 640 px
between the gutters for a practice card. The workspace grows to 960 px
and the card to 740 px. On wide screens at least 42 rem high, the panel
sticks 30 px from the top as the page scrolls. Its grid row ends above
the footer. Shorter windows scroll the whole panel with the document.
The illustration stays visible at every size. Below 520 px its panoramic
crop is 80–100 px tall. The intermediate horizontal banner uses a compact
statement beside an image up to 260 px wide. Both grow with wrapped text.

At 768 px and above the sidebar background spans every grid row, including
the footer. The navigation sticks to the top at exactly the dynamic viewport
height. Only a sidebar too short for its contents scrolls independently.

One navigation element serves the sidebar and phone menu. On phones the
menu opens in flow with two columns. The menu button becomes a close
button. Home keeps its English label in all three language modes, including
during practice. Word and character pages mark Search as current.

In landscape, the header, menu and sidebar account for the browser’s
horizontal safe-area insets so the notch stays clear of navigation
controls. The sidebar adds the left inset to its width and padding.

### Brand and footer

The header and sidebar always show the three-line lockup. The HUIYI
wordmark has a 2 px vermilion line under HUI only. Below it are 回忆 → 会意
and “From remembering to understanding”. The whole lockup links Home.

A single compact footer sits in the last grid row. It reaches the bottom
of the viewport on short pages and follows both content and artwork on
longer pages. Its lockup places 回忆 → 会意 beside the wordmark, with the
tagline underneath. About, Sources and Settings are the only other links, with Send feedback
beside them in builds that have a receiver.
On phones the links centre below the lockup. Brand links change colour
on hover and retain a visible keyboard focus ring. Either lockup pauses
active practice in the same way as Home in the menu.

### Philosophy

The small HUIYI / PHILOSOPHY label and a short vermilion accent precede
two left-aligned statements. The Chinese is 1.375 rem and the English
is 1 rem. Each first line uses `--text-primary`, each second line
`--action-warm` on `--surface-secondary`.

| Line | Chinese | English |
|---|---|---|
| First | 不止于回忆， | Not just remembering, |
| Second | 更在于会意。 | but understanding. |

The Chinese brand and statement follow the same answer safeguards as
the interface, including in English. Reserve their space if a character
choice requires suppressing the phrase. Keep the English text in place.

## Screens

| Screen | Design |
|---|---|
| Home | Shanghai skyline, a short first-visit explanation, daily lesson availability, reviews due and the two session actions, optional placement, progress, data controls and a link to Sources. |
| Home progress | Seven rows link to the corresponding lists, and an eighth, [Words you know by ear](#words-you-know-by-ear), when its word list has loaded. Each destination explains its own count, including when the list is empty. |
| Practice | One centred card, with the end action, keyboard help and progress above it. The collapsed dictionary follows the answer controls. |
| Search, word, character | Rows show the word, pinyin and meaning. The link back to Search keeps the query while browsing entries. |
| Placement | Tapped words have a dot and a tinted background. After tapping, Skip selected words is the main action and Quick check first the optional one. Back and Edit selection preserve choices. Revisited pinyin buttons show the saved answer with a border and pressed state. Discard and exit clears the tab draft. A paused session has a resume link without its counter. Only Apply placement warns that it ends that session. |
| Skipped words (`#/skipped`) | One row per word and reading. When spellings repeat, the row and Restore label include pinyin. An obsolete reading without a dictionary match uses its stored tone numbers. The last row of Progress always links here, even at zero. The empty list explains how to skip a word. A word's dictionary page has Skip this word or Restore. |
| Import (`#/import`) | Choose a file, then a preview of its answers, dates, lessons and words, how many are new and how many exist only here. Replacing asks again, says what is deleted and offers a backup. |
| Progress problems | One page in place of Home, for progress that does not answer (Try again), is damaged (download), or exists in two copies (choose, after seeing what is deleted). Practice is not offered on it. |
| About | Audience, philosophy, method, local progress, keyboard reference and a link to Sources. The last line gives the app's version and whether it opens [without a connection](offline.md) on this device. |
| Send feedback | A dialog over the current page, opened from the footer, the session header or a dictionary entry: what is wrong, an optional comment and a list of all that will be sent. Present only in builds with a receiver. See [Send feedback](feedback.md). |
| New version | A bar above the page with **Update**, never while a session is open. See [Opening without a connection](offline.md). |
| Sources (`#/sources`) | Visible editorial sections with prominent questions, warm source links, descriptions and muted attribution. Preserve original links, usage, notices, the GPLv3 statement for the combined data and the open g2pW question. Keep these aligned with the export LICENSE and provenance records. |
| Privacy (`#/privacy`) | Who runs HUIYI, a contact address, what stays on the device, what Cloudflare handles, what feedback stores and for how long, and the learner's rights. Linked from the footer, About and the feedback form, where it opens in another tab. A change to what is stored or sent changes this page and its date. |
| Settings | Language, pinyin above or below, appearance, keyboard controls and single-key shortcuts, with each affected key and its action listed. |

Quick Check counts questions before the cursor in the current sample. Back
rewinds the bar. Results fill it unless the sample was empty, when it is
omitted. The summary separates words from eligible lessons. Misses and
assisted words come first, with labelled choices, the correct reading, a
gloss and a named dictionary link. Correct answers expand on request.
When there is nothing to apply, start or resume practice, or edit an empty
selection.

Loading, missing-data, damaged-progress and save-failure messages use the
same layout and tokens as everything else. The damaged-progress page has a
download button, unless the browser blocks reading its storage. A failed save
keeps the answers and offers Try again.

### Study sessions

The navigation and preference controls remain available during practice.
The session header sits in the same column as the card.

- **End session** on the left (Esc) returns home. Each completed answer
  saves immediately. Finishing the queue shows a summary on Home.
- **Keyboard** on the right opens [keyboard help](#keyboard-and-focus).
  The button appears with keyboard hints. The H keycap also requires
  single-key shortcuts to be enabled.
- **Send feedback**, a flag beside it, reports a problem without showing
  or using up the open question.
- **Progress** shows completed and planned activities of the current kind.
  Learning uses persimmon for curriculum lessons, unlocked words and immediate
  reinforcement. Review uses steel blue for scheduled retrieval. Each count
  includes completed activities plus the remaining queue of that kind. A retry
  or unlock grows the Learning total. A disclosure hold removes a queued
  review from the Review total. Switching kinds recalls the corresponding count.

Home shows today's available lessons, the new words Start practice will open
for a first try and the scheduler's due count, for example
“10 lessons available · 6 new words to try · 1 review due”. The due count
includes reviews awaiting a later batch or a fresh sitting. Lessons and new
words are left out when there are none. A lesson is one curriculum unit. A new
word is one whose character readings have all been taught but which the learner
has not yet read, such as 但是. The count covers words already unlocked and
within today's limit. Lessons can unlock more during practice. With guided
practice paused, both counts cover the cards left in it. An unlocked word’s
first attempt contributes to Learning progress.
When no reviews are due and another is scheduled, the count becomes a
countdown such as “Next review in 2h 15m.” It rounds up to the next minute,
refreshes when the window regains focus and switches to the due count at
the deadline. With no scheduled reviews, the count stays at zero.

Below 620 px, both buttons span the banner’s content width. On wider
screens the pair is capped at 15.25 rem. “Resume practice” stays on one
line beside the optional Space keycap and arrow. Space starts or resumes
guided practice. Enter starts or resumes a pass through eligible due reviews.
A paused session owns its action until completion or explicit exit. The other
button is disabled, omits its keycap and shows the reason below the pair,
for example “Finish or end your current practice to start a review
session.” A keyboard-focused
control still receives normal Space and Enter activation.

The active card lives at `#/practice`. Following Home pauses it.
Other pages offer a return link with the whole session’s count.
Completing the queue opens the summary on Home. Its first-try figure counts
only new words asked without help. For 600 ms after a session ends or a button on
Home or the resume bar opens a card, mouse and touch presses do nothing: the
second tap of a double tap would otherwise use what appears there. After a key
press there is no pause.

React Activity keeps the card, selected option, checkbox and open
dictionary mounted while disconnecting effects, including shortcuts and
auto-advance. The unanswered card’s guard still applies to the dashboard,
footer and other pages. Reloading, losing the saving role or applying
placement ends the in-memory session. Reopening a practice URL without a
card returns home. The next session is planned from saved answers.

### Card identity

The activity is a semantic heading on a softly tinted rounded rectangle.
Use 1.125–1.25 rem type and 6 px of vertical padding. Keep the border
neutral. Lesson numbers remain available to the data and dictionary views.
Reserve the centre for the Hanzi and reading, then use left-aligned
sections for meaning, clues, examples and vocabulary. Grades follow the
centred self-assessment question.

| Activity | Label | Family |
|---|---|---|
| Lesson | New character or New characters | Sand and persimmon |
| Character choice | Character review | Sand and persimmon |
| First reading attempt | New word | Glacier and steel |
| Subsequent reading | Word review | Glacier and steel |
| Vocabulary | Meaning review | Glacier and steel |
| Placement | Quick check with the shared session progress bar | Glacier and steel |

Labels follow the card type and learning state, not the shape of the word:
a lesson for 的 is a new character although the word is one character long,
and a reading card for 好 is a word review. "New word" means the
learner's first attempt at a word built from characters they have learned;
it says nothing about whether the word itself is new to them, which is
what "New word to me" records.

### Pinyin over the characters

On a card's answer side the pinyin sits directly over each character, as
ruby, close enough to read as one unit: 不是 shows *bú* over 不 and *shì*
over 是. Above is the default; a learner who prefers below can choose it in
Settings, and a stored choice is kept. Every lesson word's reading splits
one syllable per character (all 4,792 words), so the per-character layout
always applies; a word that did not would show its pinyin as a line under
the characters instead.

On the question side the same slots are there but empty, so the characters
do not move when the answer appears: a browser test measures the word
before and after the reveal. The empty slots contain no text, so nothing
can be read from them. The meaning follows directly under the word, and
the choice card shows its given pinyin over the word in the same way, with
a dashed character-sized slot for the missing character.

Supporting words on an answer side use the same arrangement at a smaller
size: the words under “Also appears in”, the new readings of a
lesson, the sound clue's component and its earlier relatives, and the
characters listed on a word page. Each keeps its contextual reading (真的
*zhēn de*, with the taught 的 and its *de* in persimmon) and follows the
Above/Below setting. A word and its pinyin form one unbreakable unit, so a
narrow screen wraps between examples, never inside one. Dictionary reading
headings and other pinyin that stands alone, without characters beside it,
stay as plain text.

### Home headline

HUIYI is for heritage speakers and for people who studied Chinese before,
so the home page assumes neither spoken fluency nor a beginner. The
headline is "Chinese, revisited." (重拾中文。) until the learner has
finished a lesson, then "Your daily practice." (每日练习。). The switch
uses the same progress figure as the home page's "Lessons done", so it
follows the saved log: placing words or completing a lesson changes it;
visits and reloads do not. The placement offer appears under the same
condition. The tagline "From remembering to understanding" is unchanged.

Below the headline, a visitor with nothing saved reads “Learn to read the
Chinese you already understand.” (学会读你已经听得懂的中文。), the one line that
says what the app is for. The first saved answer or mark ends it. Whether it
shows is fixed while Home is open, so the page does not jump.

### Home progress

Each row has one keyboard stop. Its link covers the label, number and lesson
meter. Its accessible name includes the count. Open a row for its
[definition and members](learning-design.md#what-the-app-records). The six
learning lists show up to 40 members per page with the total in the heading.
Skipped words keeps its continuous list and Restore controls.

Choose a character reading to see current words with a supported match. For 行
*háng*, this includes 银行 and excludes 进行. These associated words link to
entries without giving the whole pronunciation. Word and lesson progress
rows give Hanzi, pinyin and a meaning. A missing or mismatched anchor keeps
its lesson number and spelling without a dictionary link or borrowed
meaning.

Use the lexical syllable at that position to check the character link.
A neutral tone can stand for a unique full tone or the documented 个
classifier reading in 一个. When several tones fit, omit the uncertain
association. For example, 头发 still appears under 头 *tóu*. The word
keeps its neutral *fa* and no longer appears under 发 *fā*. Word details
and lesson example dialogs use the same rule for character labels.
The same check determines which character reviews a preview can delay.
Seeing 头发 leaves 发 *fā* due and available. Seeing 发展 makes it wait.

Count the visible pinyin and meaning separately. A row edge or Restore
button alone reveals neither. Home explains when reviews are waiting
because an answer was visible in the last 30 minutes. Returning to a
paused question keeps the question intact.

The hash keeps the page and reading while the learner browses dictionary
entries. The link above the entry returns to the list. Browser Back returns
through individual visits. Returning to a list restores the scroll position
and focuses the originating row or paging control when available. Returning
from a list to Home focuses its progress link.

### Grade buttons

Every self-graded card uses the same order. No grade starts selected.

| Grade | Tone | Offered on |
|---|---|---|
| Missed | red tint | Lesson, reading and meaning cards |
| Close ("right sound, unsure tone") | neutral | Reading cards only |
| Got it | green tint | Lesson, reading and meaning cards |

An assisted anchor offers **Continue**. On a paused character or meaning
review, the feedback explains that an assisted correct answer leaves the
review due. **Missed** still counts. A lookup after choosing a character
or revealing a meaning leaves the original assessment intact.

Lesson and reading cards both ask "How did you read it?", since the grade is
about pronunciation. Meaning cards ask "Did you know what it means?". Lesson
and meaning cards offer only Missed and Got it: a lesson records whether
the learner could already read the word, and a meaning card whether they
knew it, and neither has a partial grade in the learner model. Reading
cards add Close, which counts as
remembered but brings the next review sooner (1.2 times the last interval
instead of a full step). The meaning card keeps its own Chinese labels (不知道 / 知道)
because it is not about reading.

"New word to me" asks about meaning, separately from the reading grade. It
is a full-width, neutral bordered checkbox above the grade question, with its
key beside the label and the explanation below. Ticking it adds the highlight
fill and a primary border.

### Example words

“Also appears in” is available only after reveal. Underlined words keep
their contextual reading and highlight the target character. The underline
is drawn on the hanzi themselves, here and on linked characters in the
dictionary, while the touch area around them stays at least 44 px. A border
on that larger area would run past a 20 px character and, once links wrap,
read as a rule between rows. Pointer hover
or keyboard focus shows the lesson meaning beside the example without
moving the card. The tip and the dialog count as seeing the word's
[meaning](learning-design.md#independent-reading-checks). Activate the word to open a centred, scrollable dictionary
dialog with matching definitions and a character breakdown. Escape, the
close button and a backdrop click return to the example. View full entry
opens the ordinary word page with a path back to practice.

Match definitions by lexical pinyin while displaying contextual tones.
When no definition matches, keep the curated meaning. An absent word
record leaves plain, non-interactive Hanzi. Exposure uses the same
[30-minute window](learning-design.md#independent-reading-checks) as practice.

### Spoken familiarity and recovery

On a mapped lesson, show the optional question only after reveal, below
Continue or the reading grades and above Dictionary. A report describes
one meaning the learner already knew by ear. Answering, correcting, undoing
or skipping it must leave the reading grade to the learner.

Keep the card still during a normal save. On failure, put recovery below
the card so a second tap cannot land on a grading control. Offer a download
and, when available, Try again or a confirmed discard. Keep unsaved answers
and pending spoken reports separate. A report from another history needs
its own download. Block Reset and Import while unsaved work needs recovery.

After a missed reading, a report can add one short [study prompt](learning-design.md#study-prompt-after-a-missed-reading)
directly under the meaning. It adds no step or button. A report made on the
open card does not add or change the prompt, so nothing moves under a second tap.

Show report counts and warnings in the import preview. When an operation
would discard saved reports, explain the loss and require an explicit
acknowledgment before proceeding. See [storage and backups](learning-design.md#spoken-familiarity-storage).

### Words you know by ear

Two pages share the name. The **list** (`#/known`) shows what the learner has
marked; the **marking page** (`#/familiar`) is where they answer.

Home shows them when the word list has loaded and progress uses the current
storage. A Progress row counts the words marked “I use it” or “I understand it”
and opens the list. Until any word has an answer, an offer above Progress,
styled like the placement offer, opens the marking page. Home waits up to three
seconds for the word list; if it arrives later, the row and offer are there the
next time Home opens. Whether they show is fixed while Home is open, so nothing
moves under a finger.

With at least one word marked, Home has a third action under Start practice and
Review only: **Read known words · 8**, with the number the session will ask
(key R). It is outlined, not filled. When it cannot be used it stays in place,
and a line below says why: when the words are ready, that none needs reading
now (with a link to mark more), or that another session is paused. While its
own session is paused it reads **Resume known words**. Under the Progress row,
a sentence says [how many of the marked words can be read](learning-design.md#words-you-can-read).

The list has the words marked “I use it”, then those marked “I understand it”,
in the look of the progress lists: characters, pinyin and short meaning, each
opening its dictionary entry, with Back returning to the list. “Add or change
answers” opens the marking page. “Sounds familiar” and “New to me” words are
not listed, and an empty list says so. Rows on screen count as seen, as in the
progress lists. The same sentence as on Home heads the list, and each row is
tagged **Can read**, **Still to practice**, **Not in practice yet** or
**Skipped words**, so the tags add up to the sentence. A row with a clip has an
icon-only Play button beside its link. A note above the rows says that the page
shows pinyin, so reading checks for these words wait 30 minutes.

The marking page shows one group at a time
(for 学: 学校, 学生, 大学, 同学), with “3 of N groups” and links to the
previous and next group. Each word has its pinyin, one short meaning, the four
spoken-familiarity answers and, after a change, Undo. One press answers;
another answer corrects it. Nothing is required. The last group ends with a
Done link to the list where Next group was.

Number keys 1–4 answer the numbered word, which is the focused one or else
the first unanswered one, and move to the next unanswered word. Left and
right arrows (A and D with WASD) change group, and Escape returns Home. The
single-key shortcuts setting turns the number keys off; like card movement,
A and D still work. Every row keeps room for the number keys, so moving
between rows changes no button's size or place.

Double taps do nothing extra. Mouse and touch presses on the answers are
ignored for 600 ms after a group appears, and on the whole page for 600 ms
after Done, after the Home row or offer, and after following a link on the list. A second Undo within 600 ms is ignored, here and in the
dictionary's familiarity prompt, because undoing an undo restores the answer.
Keyboard answers are immediate.

The page says that it shows pinyin. Only the group on screen is recorded as
seen, so reading checks and meaning reviews for those words wait 30 minutes
from the last time the group was shown.

“Words you already know with 学” on cards uses the same hover, focus and
dictionary preview as “Also appears in”. See
[which words it lists](learning-design.md#words-you-already-know).

### Play

A Play button sits under the word on an answered lesson or reading card and on
a dictionary entry, beside another reading of that entry, and at the end of a
row in the list of marked words. It is a labelled button with the app's sound
icon, at least 44 px, and P on cards and entries. It exists only when there is
a clip for that exact word and reading; see
[Hearing a word](learning-design.md#hearing-a-word).

- One clip plays at a time. Another Play, the next card or leaving the page
  stops it, including a clip still loading.
- The second tap of a double tap that brought the button on screen does nothing
  (600 ms).
- A clip made of joined syllables says “Syllables recorded one by one, not
  natural speech.” under the button. In a list row, which has no room, it says
  so in the fixed message while it plays.
- A fixed message, which moves no button, says “Loading the audio.” when a clip
  takes longer than 0.4 seconds, and “Audio is unavailable.” for four seconds
  when it fails.
- Whether a button exists is fixed when its place appears. A clip list arriving
  later adds nothing under a finger. Home therefore loads without waiting for
  the list, and a page opened by its address waits up to 2 seconds for it.

### Dictionary entries

**On a card.** The answer side shows one curated meaning prominently. The full CC-CEDICT
record sits below the grade buttons, collapsed, so opening it never moves
the buttons. The summary shows the Dictionary label and its E keycap on one
line. Any other readings sit on a separate line below, for example
"Other pronunciations: dī · dí · dì" on 的, so polyphones are visible without
opening it. Opened, entries are grouped by reading, the word's own reading
first, with each definition on its own numbered line and a tag for a
different traditional form (了 *liǎo* and 瞭) or a proper name. It is a
native `<details>` element, so it works by keyboard and screen reader
without extra code. It only appears once an answer is shown. A “View full
entry” link at the bottom opens the word’s page, and the card is kept for the
return.

**Full entry (`#/word/银行`).** Everything the dictionary says is on the page
without a tap. Nothing expands. From top to bottom:

1. The word with its pinyin, the meaning, a different traditional form, and
   the context cue when the course has one. Screen readers also get the
   pinyin as one phrase, since the ruby splits it by character.
2. The remaining definitions of that reading, as a compact list. A definition
   the meaning already gives is not repeated: 银行 “bank” lists only its
   measure words, and 尴尬 lists nothing.
3. “Other pronunciations”, each reading under its own heading with all its
   definitions (多少 *duō shǎo* “number; amount”).
4. Each character as a link, with the reading and meaning it has in this
   word. A reading the data does not support is left out: 头发 shows 发
   without *fā*. A character's own entry lists its look-alikes here instead.
5. The source of the definitions, linked to Sources.
6. “In the course”: the word and reading by name, its lesson, reading status,
   Skip or Restore and, for a multi-character word, any spoken familiarity prompt for its course reading.

A record with another traditional form (当 as 噹), a name or a surname is
tagged and comes after the ordinary senses. Missing fields are omitted. The
page has no E key: E belongs to the card's disclosure. A word outside the
course offers a search and links to any of its characters that the course
teaches.

**Dictionary notation.** CC-CEDICT text is shown as written except for its
notation: `個|个[ge4]` reads 个/個 gè, `[xing4]` reads xìng, and `CL:` reads
“measure word”. The data itself is unchanged.

**One character is one entry.** `#/word/行` and `#/character/行` show the
same page, and neither redirects to the other. Search lists a character that
is also a word once. The readings come in this order:

- **The reading the learner came from.** A character link on a word page
  carries that word's reading, so 行 opened from 银行 has the address
  `#/character/行?as=hang2` and starts with *háng*, also after a reload or
  Back. The link has no `as` where the data does not support a reading (发 in
  头发). An `as` the character does not have is ignored.
- **The course word**, the one reading taught as a word (行 *xíng*). It is
  first when there is no `as`.
- **The remaining readings.**

Each reading also shows up to eight course words that use it and its sound
clue. Look-alikes follow. “In the course” lists where every reading comes, or
“Outside the course”. For a word with a markable sense, each spoken
familiarity prompt appears with its matching reading and meaning on both
entry URLs. For 行, “line of business” belongs to háng and “to walk” to
xíng. Only the optional prompt expands. Definitions stay visible.
Status and Skip are about the course word only and sit under its name and reading, whichever reading leads. Order is
display only: it changes no lesson, grade or skip. A character taught only
inside words has no status or Skip.

**“Used in” readings.** Some readings exist only inside a word: the
dictionary says 行 *héng* is “used in 道行”. The entry adds that word's
pinyin and meaning where the data supports them (`web/src/references.ts`).
The pinyin comes from the character's own record, then the lesson word, then
any other definition naming the word. It must match the character's reading
and be the only match, otherwise only the characters are shown. Only a lesson
word with that reading is linked. The meaning of 道行 is an editorial gloss,
because the lesson data has no entry for it.

**What counts as seen.** Opening an entry counts as seeing every reading,
sound clue and meaning of its subject, and the pinyin written for other words
in its definitions. 银行 names its measure word 个 *gè*, so a reading check of
个 waits [30 minutes](learning-design.md#independent-reading-checks), but a
meaning check does not. Words listed without pinyin do not count. On a card,
the readings on the closed Dictionary line count as soon as the answer shows,
and the definitions count once the panel is opened.

## Appearance

The two themes are Porcelain Daylight
(light) and Cinematic Ultramarine (dark). Every component uses semantic
tokens such as `--surface`, `--text-secondary` and `--action-warm`, defined
once in `web/src/styles.css`. State colours (a right or wrong answer, a
tapped word) mix a status token into the surface, so they adapt to each
theme.

- **Choice:** Light, Dark or System, from the theme icon in the menu or from Settings. System is the default and follows the device as it changes.
- **Before the first paint:** a small script in `index.html` applies the stored choice before the app loads, so a dark page never flashes light. `color-scheme` follows the theme, so native controls match.
- **Primary actions:** buttons use `--primary` on `--on-primary`. The only warm action is Start, on the home banner, using the `--action-warm` pair.

### Measured contrast

Measured with the WCAG 2.2 formula on the token values, including the mixed
state colours. All pairs pass in both themes.

| Pair | Light | Dark | Needed |
|---|---|---|---|
| Body text on the page | 11.3 | 13.4 | 4.5 |
| Philosophy first line | 10.6 | 10.9 | 4.5 |
| Philosophy second line | 4.7 | 5.8 | 4.5 |
| Muted text on the rail | 4.9 | 6.0 | 4.5 |
| Muted text on a selected navigation item | 4.9 | 4.8 | 4.5 |
| Start: text on the warm action | 5.4 | 7.1 | 4.5 |
| Text on a right or wrong answer | 9.5 / 9.6 | 8.8 / 9.6 | 4.5 |
| New-character highlight on a card | 6.2 | 7.6 | 4.5 |
| Pinyin annotation on a surface | 5.4 | 6.6 | 4.5 |
| Control borders | 3.1 | 7.3 | 3.0 |
| Card label on its tint | 5.3 / 6.9 | 6.1 / 6.5 | 4.5 |
| Session progress: fill on its track | 3.8 | 3.6 | 3.0 |
| Session progress: fill on the page | 4.3 | 5.5 | 3.0 |
| Focus ring on the page | 11.3 | 10.4 | 3.0 |

The vermilion underlines and arrows are decorative: the arrow is hidden from
screen readers, and the underlines carry no information.

## Interface language and pinyin

The interface can be English, Simplified Chinese, or Chinese with pinyin, set
from EN / 中文 / 拼音 in the menu or English / 中文 / 中文 + 拼音 in Settings,
in that order everywhere. A first visit is always in English, whatever the
browser's language; after that the saved choice applies, before the first
paint. Each preference is stored
in its own key (`huiyi.language`, `huiyi.appearance`,
`huiyi.pinyin-position`, `huiyi.shortcuts`, `huiyi.controls`), so turning pinyin off keeps the chosen placement.
The page's `lang` follows the language.

**Only the interface is translated.** Lesson words, meanings, dictionary
entries and progress messages from the learning model stay as they are. The
interface messages and their alternative wordings live in `web/src/messages.ts`. Each has an English
template, a Chinese template and the pinyin for the Chinese template's own
characters.

**Pinyin is contextual and checked.** The pinyin shows the spoken tones:
导航 *dǎoháng*, 重置 *chóngzhì*, 一个 *yí gè*, 认识 *rènshi*.
`npm run ui-pinyin` checks all annotated characters against the
pipeline's CC-CEDICT and Unihan data. A syllable must be a dictionary reading
of its character, allowing the neutral tone and the tone changes of 一 and
不. Where characters form a dictionary word, the syllables must match one of
that word's readings.

The check found two problems, both resolved:

- CC-CEDICT reads 下载 ("download") as *xiàzǎi*. The button says 导出 ("export") instead.
- 都会 *dūhuì* ("metropolis") is a false word match in 每个词都会…, which is 都 + 会. It is recorded as a reviewed exception.

The script verifies readings against the dictionary. It is not a human
review of the translations.

**Values are never annotated.** A message such as "Sound clue: {character}
has {component}" annotates its own words but never the character filled in,
which is lesson content.

**Annotations are rendered with native `<ruby>`.** Each annotated run has a
visually hidden plain-text copy for screen readers and voice control.
Chromium gives a button or heading whose text is in `<ruby>` no accessible
name at all, and pinyin would otherwise be read out syllable by syllable.
The pinyin itself is hidden from assistive technology.

### Rules that protect the assessments

Pinyin stays on throughout the app, in sessions and placement too, so a
learner who relies on it is never left without it. It is withheld only
where it would give an answer away. While a question is open, the card
declares what it tests, and that applies to the whole page, header and card
text alike:

| Question | Pinyin withheld on | Also |
|---|---|---|
| Lesson or reading card, before the answer | Every character of the word being read | |
| Choice card, before a pick | The answer character | Choose wording without the target character |
| Placement grid and the choice between skipping and Quick Check | Every character of the words on screen | Includes explanatory text and navigation |
| Placement check | Every character of the word | |

For example, a placement screen showing 不 keeps *yí gè dōu … huì* on
一个都不会 ("None of these") while 不 shows bare. On a lesson for 的, the
word's own slot stays empty until the answer; then 的 gets its *de* back,
over the word and in interface text such as 不知道它的意思. The character
stays visible, and screen readers hear the same plain text either way.

For a character choice, check every surrounding label, including accessible
names, navigation, help and fixed brand lines. Use the first safe Chinese
variant in `ALTERNATIVES`. For example, 跳过已会的词 becomes 跳过熟词
when the missing character is 的. Suppress a conflicting line of the fixed
brand text. Use a shorter Chinese language label or a different sample character
where necessary. English remains a last resort for messages without a safe
variant, such as longer prose when visiting another page. A meaning card
includes the word's pinyin in its question and needs no withholding.

The guard is set before the browser paints, so withheld pinyin never
flashes on screen. Browser tests check real cards in all three languages
and fail if the guard is removed.

**Away from an open question.** If the learner leaves a card unanswered for
another page, its guard stays on there until the card is answered or the
session ends: with the 的 lesson open, Settings shows 的 bare in its own
text, and the menu follows the same rule. Learners can still use Search.
The app [tracks displayed pronunciations](learning-design.md#independent-reading-checks)
and determines whether a first read was independent when the answer is revealed.

## Keyboard and focus

When the keyboard selection moves, a status region announces the selected
button’s plain label and hint once. It uses the answer label’s language
when specified. In 中文 + 拼音 mode, visible ruby annotations and decorative
keycaps stay out of the announcement. For example, the grade and hint
read “差不多 声调不确定”.

Settings and the practice help dialog share one persistent preference,
`huiyi.controls`. Choose Arrow keys (default), WASD or Both. The keyboard
button opens help and H toggles it. A physical inverted T shows movement,
with Space below. Both shows the two clusters and compares N and Q in
the table. About has the full [mapping](learning-design.md#buttons-and-keyboard).
Changing the preference leaves the current card, selection, checkbox,
open dictionary and progress intact.

One hint beneath the activity groups each action with its keys. Keep each
group together when wrapping. Show left and right for a row, all four
directions for a grid and no directions for a single action. Show the
current Space action and include N or Q only while the checkbox is
available. In Both, start with arrows and N, then follow the last layout
used to move across options. The hint carries across cards until reload.
Both sets of keys remain active. If text resizing wraps options into
multiple rows, the available directions and the hints follow the rows.

Use the shared `Keycap` component. Each outlined key is 26 px tall at
default text size. Single keys are square so changing layouts holds the
line steady. Named keys widen with their label. Use centered 17 px SVG
arrows with accessible names, uppercase letters and title-case Space,
Esc, Tab and Enter. Use the same semantic text, highlight and control
border tokens in both themes.

Each activity begins with an empty selection. The candidate gets a ring and
a darker fill in the button's own colour (green for Got it, red for Missed,
neutral for plain buttons), separate from the keyboard focus outline, the green dot on
a checked placement word and the feedback after submission. Navigation
uses the rendered rows and moves to the nearest column vertically. On
first movement, left or down starts at the first option, right at the
end of the first row and up at the final option. Movement stops at edges.
Changing cards resets the cursor. Pausing preserves it.

Space confirms the highlighted option. Without one, Space can start,
reveal or continue, and cannot pick a grade, character or placement word.
Direct answer letters and numbers are inactive. The single-key shortcuts
setting controls N, Q, E, /, H, P (Play) and R (Read known words on Home).
Letter shortcuts work in either case.
Native Tab navigation and focused controls take priority. Ignore typing,
IME composition, held keys and system modifiers. Menus and dialogs own
their keys, including H to dismiss help. A 250 ms guard protects successive primary
actions. An explicit directional selection permits prompt confirmation.

Escape dismisses the active definition, dialog, theme picker or phone
menu first. Closing a dialog returns focus to its trigger. With no overlay,
Esc ends practice or returns to Home from a secondary page. Each page has
a skip link. A menu selection moves focus to the next page’s content.
The search box takes focus when it opens.

### Input-aware hints

Pointer capability and keyboard preference are independent. A narrow
desktop window with a fine, hovering primary pointer keeps its hints.
For a coarse primary pointer or a device reporting no primary hover,
CSS initially removes the Home keycap, practice help button, End session
keycap and the entire instruction beneath practice or placement controls
from layout and the accessibility tree. Keep End session, the checkbox,
the dictionary and all touch actions. Keep the selector in Settings and
the on-demand reference in About.

On touch-oriented devices, a browser-trusted keydown for Tab, Space,
Enter or an accepted shortcut reveals the hints. Ignore typing in editable
fields, IME composition, repeats, system modifiers and unrelated keys.
The first signal lasts for the current document across cards, navigation,
taps and mouse clicks. Reloading starts the capability check again.
Picking a layout by touch never opts the learner into keyboard prompts.

Browsers report pointer capabilities and keyboard events, not a reliable
inventory of connected keyboards. A touch-first hybrid can therefore
start with prompts hidden, and a mouse-first hybrid can start with them
visible. Assistive technology can generate equivalent key events.
Disconnecting a keyboard does not hide hints mid-session.

| Input check | Expected result |
|---|---|
| Fine pointer with hover, 390 and 1440 px | Hints and help immediately available |
| Touch only, 390 and 1024 px | No shortcut row, help button, keycaps or reserved space |
| Same touch sizes after keyboard input | Hints appear and stay visible during later taps |
| Touch, mouse and keyboard, 1366 px | Stable after the first keyboard action across input changes |

## Fonts, icons and artwork

**Fonts.** Keycaps use Geist Mono Medium (500, 13 px at default size).
The local Latin variable WOFF2 comes from `@fontsource-variable/geist-mono`
5.3.0. Its SIL Open Font License 1.1 ships beside the font in
`web/src/assets/fonts` and is linked from About. Other text uses Geist and
MiSans where installed, with platform fallbacks including PingFang SC,
Noto Sans CJK SC and Microsoft YaHei for Chinese.

**Icons.** HUIYI uses its own outline set, drawn for HUIYI in
`web/src/icons.tsx`: 24-unit grid, 1.75 stroke, `aria-hidden`, with the
accessible name on the control.

**Favicon.** A blue H (`#0a385d`) on white, in `web/src/assets/icon/`: an SVG, and
a 180 px PNG for browsers that do not take SVG and for iPhone bookmarks.

**Artwork.** The welcome banner and the philosophy panel show the Oriental
Pearl Tower across the Huangpu: a day scene in the light theme and a night
scene in the dark one, a horizontal composition for the banner and a
portrait one for the panel. They are artistic interpretations, not surveyed
views. The images contain no text, are hidden from screen readers, and the
page's text is live HTML separate from the images. The source PNGs (1672 × 941 and about
1087 × 1447 px) are kept outside the repository. The app builds directly
from the WebP files in `web/src/assets/art/`. Only regenerating those assets
with `web/scripts/convert_art.py` requires the original PNGs. The script
encodes each size from the original at quality 82.

| File | Width | Size | Shown |
|---|---|---|---|
| `hero-day` / `hero-night` | 800 px | 62 / 67 KB | Banner, 1x screens |
| `hero-day` / `hero-night` | 1,200 px | 118 / 129 KB | Banner, 2x and denser screens |
| `panel-day` / `panel-night` | 320 px | 29 / 30 KB | Panel, 1x screens, all layouts |
| `panel-day` / `panel-night` | 600 px | 86 / 86 KB | Panel, 2x screens, all layouts |

CSS backgrounds select the current theme and density with `image-set()`.
Home loads the banner and one panel image at every width (91–97 KB at
1x, 204–215 KB at 2x). Other pages use the panel image alone. A browser
without `image-set()` falls back to the 1x file. These
transfers are separate from the provisional 200 KiB JavaScript and CSS budget that `npm
run size` checks.

The banner stacks a 2∶1 image (up to 238 px high) above the copy in
narrow containers. At 580 px of available banner width the skyline sits
to the right with a fade at its left edge. Keep the antenna visible and
text on an opaque surface. The panel uses the original unfaded portrait beside or
below the statement. With a stored light theme, the light asset must win even when
the system prefers dark.

## Verification

Run the web checks from `web/`. Browser suites build a production bundle
and exercise the real lesson data.

| Check | Coverage |
|---|---|
| `npm test` and `npm run ui-pinyin` | Templates, alternatives for single-character collisions, dictionary readings, preferences, shortcut matching and learning logic |
| `npm run e2e` | Chromium learning flows, moving, skipping and importing progress, several tabs, placement, replay, focus, rapid keys and aliases, opt-out, composition events, menu and help, resume state, search history, credits, theme assets and responsive layout |
| `offline.spec.ts`, in both browser suites | Opening without a connection, new versions, broken updates, full storage, played clips and the switch-off build, on its own server with real 404s |
| `npm run e2e:webkit` | iPhone 13 emulation and the design suite in desktop WebKit |
| `npm run e2e:store` | The IndexedDB progress storage, moving progress to it and back, and imports, in desktop Chromium and WebKit. Needs no lesson data. |
| `npm run phones -- FILE` | Opening and answering on emulated phones with a slowed processor and a long history |
| Visual checks | Inspect all card types and compare Hanzi positions before and after reveal. Check 320, 390, 519, 520, 767, 768, 900, 1,179, 1,180, 1,440 and 1,920 px in both themes, all three languages and both pinyin positions. |
| Accessibility | Check heading structure, visible keyboard focus, contrast, reduced motion, screen reader names and isolation of the active assessment, including the philosophy panel and help. |

These are emulated checks. Nothing in this table was run on a real iPhone,
an Android phone or Safari itself. The following remain to be checked by
hand:

- Safari's toolbar layouts (Bottom, Compact, Top).
- Dynamic toolbars.
- The virtual keyboard and Chinese IME composition, in search and during a session.
- VoiceOver and TalkBack output.
- Real font rendering on each platform.

## Visual references and real content

Use the existing banner assets, grade choices and real lesson cues. Keep
Not yet available on new characters. The application is text-only and has
no playback action. Sources includes all nine current entries and links
the full notices. English and pinyin above the Hanzi remain the defaults.
The original art and fonts are described above.

## Known limitations

- **Reading questions.** Interface characters may remain visible without pinyin when testing pronunciation. Character-choice questions require the stronger exclusion described above.
- **Pinyin outside the question.** Pinyin mode shows readings of interface characters everywhere except on the open question, including on a previous card's answer side and on the home page. A learner who uses it may find reading checks of common interface characters (的, 会, 读) slightly easier. The learner model does not count this as exposure.
- **Machine-checked translations.** The Chinese interface text is agent-written. Its readings are machine-checked against the dictionary, but no fluent speaker has reviewed its wording.
- **Untranslated model messages.** Messages that come from the learning model, such as a damaged-log error, stay in English in every mode.
- **Annotation spacing.** Native ruby widens a character to fit a long syllable (程 *chéng*), so annotated lines are spaced unevenly. This is how browsers lay out ruby.
- **Artwork provenance.** The supplied README describes 1200 × 720 and 512 × 520 WebP files, but the files supplied are larger PNGs; the conversion uses the files as they are. The README calls the art artistic interpretations whose building placements are not verified.
