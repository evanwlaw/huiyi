# HUIYI data design

HUIYI helps heritage speakers read Mandarin they know by ear. A learner
who knows *yínháng* (“bank”) can connect it to 银行 and learn how to read
行 in other words.

| Record | Purpose | Example |
|---|---|---|
| Word | Link a spelling to its meanings, pronunciations and permitted exercises. | 银行 uses 行 *háng* and can be practiced alone. |
| Character | Group words by reading and select an example to teach each one. | 行 links to 银行 under *háng* and 不行 under *xíng*. |

The local Python pipeline builds both records, determines practice
eligibility, writes pronunciation review files and exports learner-facing
JSON. Lessons, cards, search and the app's pages are described in
the [learning design](learning-design.md). Fuller word pages over the
whole export are [planned](#planned-app-behavior).

[Technical reference](#technical-reference) · [Record fields](#record-fields) ·
[Export files](#export-files) · [JSON examples](#json-examples) ·
[Coverage calculations](#coverage-calculations) · [Pronunciation rules](#pronunciation-rules) ·
[Review checks](#review-checks) · [Licenses](#licenses-and-risks)

## Curriculum

HUIYI prioritizes frequent words because heritage speakers may know them
in conversation long before they can read them. HSK 3.0 levels are
optional labels.

The initial curriculum targets the **3,000–5,000 most frequent words**.
Before filtering for lessons, the top 5,000 account for **82.3% of the
total estimated word frequency** in Shiberu's simplified list. They use
**1,810 distinct Han characters**, including 22 outside HSK.

| Measure | What it tells us | Example |
|---|---|---|
| Word frequency | Shiberu's estimated rate for a spelling as a whole word | 行 on its own |
| Character frequency | Estimated rate for a character across all listed words | 行 on its own and in 银行, 进行 and other words |
| Character reading order | Which pronunciation to introduce first for one character | *xíng* before *háng* for 行 |

The 1,810 characters in the top 5,000 words account for 97.1% of the list's
estimated Han character frequency. Ranking characters independently
and taking the top 2,000 gives 98.2%.

[Coverage](#coverage-calculations) measures a share of estimated frequency
within Shiberu's dataset. **Vocabulary knowledge** means knowing words and
their meanings. A learner might recognize 银 and 行 without knowing 银行.
**Reading comprehension** also requires understanding how the words fit
together in a passage. The percentages measure neither skill.

## Search and practice rules

Some words need a sentence to make an exercise fair. Both readings of
一场 are verified. The next word tells the learner which one to use in
一场雨 (*cháng*) or 一场比赛 (*chǎng*).

| `learning_use` | Search and browsing | Exercises | Example |
|---|---|---|---|
| `standalone` (default) | Visible | Alone or in context | 银行 |
| `contextual` | Visible | In a sentence only | 一场 |
| `reference` | Visible | None | 什麽, a variant of 什么 |
| `excluded` | Hidden | None | 自已, a typo for 自己 |

**Graded pronunciation also requires a reliable reading.**
[`pronunciation_exercise`](../pipeline/learning_use.py) returns `none` for
any `unverified` word, even when its general use is `standalone`.

[Curated exceptions](../curation/fragments.tsv) record the entry's kind,
validity, permitted use and reason. Only misspellings and word boundary
errors can be hidden. CC-CEDICT entries must remain visible. Spelling
variants and typos keep separate records. A redirect must point to a
visible word, so searching for 自已 can still lead to 自己.

**Frequency applies to a spelling.** 的的 can span a word boundary, as in
目的 / 的. Shiberu publishes rates without the original sentences, so we
can't tell how often 的的 has its literary meaning. HUIYI keeps it for
reference only and never assigns the spelling's rank to that meaning: the
export gives these entries no rank, rate or traditional frequency.

## Pronunciation

**Mainland Mandarin is the default.** HUIYI retains documented Taiwanese
readings as valid alternatives. For example, 长堤 lists *cháng dī* first
and *cháng tí* as an alternative. The pipeline checks the sources below
in order. Word frequency plays no part in choosing a word's pronunciation.

| `pronunciation_status` | When it applies | `pronunciation_source` |
|---|---|---|
| `verified` | A reviewer supplied readings in the intended order. | `manual` |
| `dictionary` | CC-CEDICT lists the word. Keep its entries in file order. | `cc-cedict` |
| `inferred` | A dictionary-based guess and the g2pW model agree, or the 1985 pronunciation standard resolves every difference. | `consensus`, `shenyin-1985` |
| `unverified` | A guess remains unresolved or no reading is available. | `g2pw`, `dictionary-guess`, `null` |

A word's pronunciation and its character links serve different purposes.
老婆 is taught as *lǎopo* (`lao3 po5`), following the mainland Putonghua test's
[light-tone list](https://www.cjpt.edu.cn/yywz/2024_03/22_17/content-18158.html),
and keeps CC-CEDICT's `lao3 po2` as a variant. 打算 (`da3 suan5`) and 队伍
(`dui4 wu5`) follow the same list.

In 一个, 个 has a neutral tone in the word (`ge5`). The character page
groups it under the full tone *gè* (`ge4`). Displaying the character reading alone
would lose that distinction.

The app checks this link before displaying it in progress and dictionary
lookups. It compares the lexical syllable at the same position, ignoring
case. For a neutral syllable mapped to a full tone, it accepts a single
matching citation reading or the classifier reduction above. When several
tones could fit, the export’s positional key alone cannot settle the
choice. For example, 头发 (*tóu fa*, 頭髮) has a positional `fa1` key,
but 发 has both `fa1` and `fa4`. Omit that association and keep the
supported 头 link. The app uses the same rule to infer which character
readings a word has shown. Explicit dictionary pronunciations still
count. The export and historical learner keys stay intact.

Agreement can still produce errors. See [pronunciation rules](#pronunciation-rules)
and [review checks](#review-checks). An `inferred` reading still depends on
g2pW: `consensus` means agreement with its prediction, and a
`shenyin-1985` ruling chose between two candidates, one of them g2pW's.
The export marks these, and `g2pw` readings, with `depends_on_g2pw`.

## Character reading order

HUIYI uses **Unihan reading counts** to choose which pronunciation to
teach first. The counts come from a historical frequency dictionary. They
guide teaching order but can't establish which reading is most common
today. When the counts are inconclusive, the builder falls back to the
frequency of each reading's first unambiguous example word.

For example, Unihan records *dōu* far more often than *dū* for 都. That
puts *dōu* first even though 成都 (*dū*) ranks above 全都 (*dōu*) in
Shiberu. For 茄, Unihan counts only *jiā*, and only 10 times, which is too
few to decide. The fallback puts *qié* (番茄, "tomato") first.
[Reading order and example words](#reading-order-and-example-words) gives
the exact rule.

Order and examples are chosen separately. Each reading can have its own
teaching example: for 行, 进行 illustrates *xíng*, 银行 illustrates *háng*
and 道行 illustrates *héng*.

## Planned app behavior

The MVP's search, word pages and character pages cover only the 4,792
lesson words in the MVP export, plus the spelling redirects that lead to
them (see the [learning design](learning-design.md#pages)). The export
preserves the full set of visible word links; using them is planned, as
below.

| Feature | Intended behavior |
|---|---|
| Word page | Show simplified and traditional forms, highlight each character's reading in this word and link to its other readings. Mark unverified guesses. |
| Common words | Show up to 20 non-reference words from the top 5,000 by rank. If none qualify, show the first available non-reference word. |
| More compounds | Group remaining words by reading. Put reference entries last within each group and label them using `reference_kind`. |
| Search | Preserve spelling redirects even when the source spelling is hidden. |
| Readings in context | Use `default_reading` when a word is taught on its own; in a sentence, choose the reading the context needs (一场雨 *cháng*, 一场比赛 *chǎng*). Lessons show contextual pinyin; see the [learning design](learning-design.md#text-shown-on-cards). |

## Technical reference

### Pipeline

Build words first so characters can link to them without copying definitions.
The review command runs steps 1–3. The build command runs steps 1–5 and
writes nothing unless every export check passes.

1. [Merge](../pipeline/merge.py) 80,000 simplified Shiberu entries by rank,
   then append 174 additional HSK words in HSK order. Expand alternative
   and optional forms, skip grammar patterns and keep the lowest word
   level. Level 7 represents levels 7–9.
2. [Match readings](../pipeline/match_readings.py) to character positions
   and generate a dictionary-based guess for missing phrases.
3. Apply [practice rules](../pipeline/learning_use.py), then
   [resolve pronunciations](../pipeline/resolve_pronunciations.py)
   and generate the review reports.
4. [Build characters](../pipeline/characters.py) from the resulting words,
   CC-CEDICT, Make Me a Hanzi, HSK and Unihan's reading counts. Include
   each Han character in visible words plus every HSK character, currently
   5,147 in total.
5. [Export](../pipeline/build.py) learner-facing JSON for the
   [app](#planned-app-behavior) with `python -m pipeline.build`, by default
   into `data/build/` (`--output DIR` writes elsewhere). See
   [export files](#export-files). Check the
   [export structure and redistribution terms](#step-5-export-checks)
   before sharing the data.

### Record fields

A single spelling such as 行 can have both a word record and a character
record. Each uses `simplified` as its key. `traditional` lists distinct
CC-CEDICT forms (发 → 發, 髮). Each record has its own nullable
`frequency_rank` and `hsk_level`. Here `null` represents Python `None`.

| Word fields | Contract |
|---|---|
| `in_dictionary` | Whether CC-CEDICT lists this spelling |
| `per_million` | Simplified word rate or `null` |
| `traditional_frequency` | One `{traditional, rank, per_million}` per matching form in Shiberu's Taiwan list |
| `readings` | Each stores `pinyin`, `traditional`, `definitions`, `is_surname` and `character_readings`. |
| `pronunciation_status`, `pronunciation_source` | [Evidence for the word's readings](#pronunciation) |
| `learning_use`, `standard_form` | [Practice policy and optional redirect](#search-and-practice-rules) |

When `in_dictionary` is false, `traditional` is empty. Each reading has an
empty traditional string and empty definitions. This affects 29,555
Shiberu entries (208 in the top 5,000) and 27 HSK words, with overlap.
The HSK transcription was only partly proofread.

| Character fields | Contract |
|---|---|
| `estimated_per_million` | Estimated occurrences per million words or `null` |
| `readings` | Each stores lowercase `pinyin`, `definitions`, `is_surname` and nullable `first_word`. |
| `words` | One `{word, reading}` per distinct match across all positions and pronunciations. Keep one null reading if none match. |
| `handwriting` | Optional HSK handwriting stage |
| `decomposition`, `radical`, `etymology` | Nullable Make Me a Hanzi fields. Etymology contains `type`, `phonetic`, `semantic`, `hint`. |

**Character readings.** A CC-CEDICT definition beginning with `surname `
sets `is_surname`. Character records merge definitions by lowercase pinyin,
so 门 `men2` includes “door” and the surname `Men2`. A reading found only
through a visible word gets empty definitions.

### Export files

The build writes one JSON array or object per file, one record per line,
in vocabulary or character-rank order. The same inputs and code give
byte-identical files: `build_info.json` records SHA-256 hashes of the
inputs, the curation files, the pipeline code and each output, never the
build time or git state.

| File | Contents |
|---|---|
| `words.json` | Every visible word: the word fields above plus the export fields below. Excluded words are absent. |
| `characters.json` | Character records without the Make Me a Hanzi fields |
| `hanzi_components.json` | `{simplified, decomposition, radical, etymology}` for each character Make Me a Hanzi covers |
| `redirects.json` | `{spelling: standard_form}`, including hidden misspellings (自已 → 自己) |
| `build_info.json` | Input hashes, the sources behind each exported field, pronunciation source counts and the license note |
| `build_report.txt` | Counts, checks passed and known gaps |

`python -m pipeline.mvp` adds `spoken_senses.json` to the app's files from
`curation/spoken_senses.tsv`, the senses a learner can mark as known by ear.
Each row names a lesson word's dictionary entry, a permanent sense token, the
current CC-CEDICT definition that locates it and a short label. Saved reports
name the word, pinyin and token, so a token is never changed or reused. The
labels adapt CC-CEDICT definitions and are part of the combined data.
The rows are agent-reviewed. 100 words are grouped for marking. The product
owner read the first 39 in the app and found no wrong meaning; six of their
meanings have since been reworded. The other 61 have had agent review only, and
independent fluent review is open for all of them.
Where the card's first-meaning rule missed the everyday spoken sense (睡觉 "to go
to bed" instead of "to sleep"), `curation/meanings.tsv` corrects the card. The
file's `snapshot` is the SHA-256 of `lesson_words.json`.

### Pronunciation clips

The clips are human recordings from [audio-cmn](https://github.com/hugolpz/audio-cmn),
at a pinned commit: 8,596 words and phrases spoken by Yue Tan and 1,707 single
syllables spoken by Chen Wang. `python -m pipeline.clips` builds one clip for
each word and reading it can be sure of.

**The risk is the wrong reading.** The word recordings are named by spelling
only: `cmn-东西.mp3` could be dōngxi "thing" or dōngxī "east and west". The
syllables are named by pinyin (`cmn-hang2.mp3`), so they are certain. For each
reading, in this order:

| Case | Clip |
|---|---|
| Recorded, and the dictionary gives no other pronunciation of the word (surnames and cross-references aside), or [recordings.tsv](../curation/recordings.tsv) says someone heard this reading | The whole recording |
| Not recorded, or another pronunciation exists (行, 长, 教授, 血), and every syllable has a file | The syllables, joined |
| Anything else | None, and no Play button |

Another pronunciation can be a separate entry (行 xíng and háng) or only a note
inside one: 血 xuè has "colloquial pr. [xie3] or [xue3]", and its recording does
say xuě. Both hold the recording back until `recordings.tsv` has an answer for
it. "Taiwan pr." notes do not. Some differences are in no dictionary: the
recording of 因为 says yīn wéi. Only listening or measuring the pitch finds
those, and an answer of `no` then keeps the recording out. Where a recording
follows Taiwan and the lesson the mainland (成绩 chéng jī and chéng jì), the
mainland reading decides.

A joined word is played with the tone changes a speaker makes: 你好 as ní hǎo,
不是 as bú shì, 一样 as yí yàng. The stored pinyin does not change. Three third
tones in a row get no clip, because the change depends on how the word divides.
No syllable has a light tone: the source's few files so named (`ba5`) hold
seconds of talk and are never used. So a word with a light tone has a clip only
if it was recorded whole.

With the current lesson data, 4,716 of 4,792 lesson words have a clip: 3,339
recorded whole, 254 single syllables and 1,123 joined. Of the 1,000 most
frequent, 972 do.

**What is done to the sound.** Silence, background noise and separate clicks at
both ends are cut, the volume is evened out and syllables are joined. Pitch,
speed and tone are never changed.

**Mostly not checked by ear.** The build cannot tell which reading or tone a
recording has. Evan listened to 56 whole recordings that are in use and heard
the reading shown; three more (里面, 前面, 父亲) fit it by measured pitch. The
rest rely on the dictionary having no other pronunciation. 196 words taught with
a light tone use a whole recording, and 164 of those have not been heard: they
may have a full tone. An answer in `recordings.tsv` settles one word: `yes` uses
its recording, `no` never does.

The build needs ffmpeg. It writes `data/build/mvp/audio`, which Git ignores:
`manifest.json` (version 2: the source commit, then a file name for each
"word pinyin", joined ones apart) and `clips/<hash of the file>.mp3`, 48 MB in
all. `pipeline/audio.py` first checks every file and name against the lesson
words. Rebuilding the lesson data leaves the folder in place; build the clips
again afterwards, so that new words get theirs. The web build copies the
folder, so a published build includes the clips.

The license files in `data/build/` are copied alongside when building
anywhere else.

| Export word fields | Contract |
|---|---|
| `default_reading` | The reading taught when the word stands alone. A one-character word follows its character's [reading order](#reading-order-and-example-words) (还 `hai2`, though CC-CEDICT lists `Huan2` first). A reading whose entries are all bound forms ("used in 似的") is skipped unless the word is verified (似 `si4`). Other words take their first reading, except that a capitalized proper-name reading gives way to a common-word reading with the same syllables (苹果 `ping2 guo3` "apple", not `Ping2 guo3` "Apple (American tech company)"; 356 words, 31 in the top 5,000). Proper-name readings stay in `readings`. The MVP keeps lexical and displayed readings separate. |
| `pronunciation_exercise` | `none`, `in a sentence` or `standalone`, from [practice rules](#search-and-practice-rules) |
| `reference_kind` | The curated kind of a reference word (`proper name`, `dictionary word`, `spelling variant`, `slang`), for its label; otherwise `null` |
| `depends_on_g2pw` | True for `consensus`, `shenyin-1985` and `g2pw` readings (27,271 words in the current build) |

A `dictionary word` (的的, 时会) exports `frequency_rank` and
`per_million` as `null` and `traditional_frequency` as empty.

### JSON examples

These are complete records from steps 3 and 4, serialized as JSON.
The word 钥匙 (“key”) links to 钥 under `yao4`. CC-CEDICT mentions *yào*
in a note on *yuè*, so the separate `yao4` reading has no definitions.

<details>
<summary>Word record for 钥匙</summary>

```json
{
  "simplified": "钥匙",
  "traditional": ["鑰匙"],
  "readings": [
    {
      "pinyin": "yao4 shi5",
      "traditional": "鑰匙",
      "definitions": ["key", "CL:把[ba3]"],
      "is_surname": false,
      "character_readings": ["yao4", "shi5"]
    }
  ],
  "frequency_rank": 3662,
  "per_million": 27.654,
  "traditional_frequency": [
    {"traditional": "鑰匙", "rank": 4528, "per_million": 20.79}
  ],
  "hsk_level": 7,
  "in_dictionary": true,
  "pronunciation_status": "dictionary",
  "pronunciation_source": "cc-cedict",
  "learning_use": "standalone",
  "standard_form": null
}
```

</details>

<details>
<summary>Character record for 钥</summary>

```json
{
  "simplified": "钥",
  "traditional": ["鑰"],
  "frequency_rank": 2127,
  "estimated_per_million": 35.726,
  "hsk_level": 7,
  "handwriting": null,
  "readings": [
    {
      "pinyin": "yao4",
      "is_surname": false,
      "definitions": [],
      "first_word": "钥匙"
    },
    {
      "pinyin": "yue4",
      "is_surname": false,
      "definitions": ["key", "also pr. [yao4]"],
      "first_word": "钥"
    }
  ],
  "decomposition": "⿰钅月",
  "radical": "钅",
  "etymology": {
    "type": "pictophonetic",
    "phonetic": "月",
    "semantic": "钅",
    "hint": "metal"
  },
  "words": [
    {"word": "钥匙", "reading": "yao4"},
    {"word": "密钥", "reading": "yao4"},
    {"word": "密钥", "reading": "yue4"},
    {"word": "私钥", "reading": "yao4"},
    {"word": "公钥", "reading": "yao4"},
    {"word": "钥匙扣", "reading": "yao4"},
    {"word": "万能钥匙", "reading": "yao4"},
    {"word": "金钥匙", "reading": "yao4"},
    {"word": "钥", "reading": "yue4"}
  ]
}
```

</details>

**Reading check for 钥.** CC-CEDICT gives all three words below with
`yao4` only. The 1985 审音表 gives 钥匙 and 锁钥 as examples, but doesn't
specify these three words.

| Word | Current build | Evidence for alternatives |
|---|---|---|
| 密钥 | `mi4 yao4 \| mi4 yue4` (`verified`) | [《现代汉语词典》, 7th ed., as cited by 新华日报](https://www.xwpx.com/article/2025/0423/article_71980.html) and [《中日辞典》](https://kotobank.jp/zhjaword/密钥) give `mi4 yue4` and conversational `mi4 yao4`. |
| 私钥 | `si1 yao4` | [360百科](https://baike.so.com/doc/5284811-5519118.html) lists `si1 yue4`. |
| 公钥 | `gong1 yao4` | [杨新安](https://blog.sina.com.cn/s/blog_502595370102w49e.html) gives `gong1 yue4` as a formal reading. |

A [manual correction](../curation/pronunciations.tsv) keeps both
pronunciations of 密钥, conversational `mi4 yao4` first, so the character
record links it under both `yao4` and `yue4`. 私钥 and 公钥 keep
CC-CEDICT's `yao4`: the evidence for `yue4` is weaker, and the sources
don't establish the same distinction between formal and conversational
usage for those words.

### Reading order and example words

**Order.** [Unihan's `kHanyuPinlu`](https://www.unicode.org/reports/tr38/#kHanyuPinlu)
draws on 《现代汉语频率词典》 (first published in 1986). The
[parser](../pipeline/parse_unihan.py) reads 5,680 occurrences of `dou1`
and 93 of `du1` for 都. These counts are independent of Shiberu's word rates.
An absent count doesn't rule out a reading. For 钥, only `yao4` has a
count, while Unihan's `kXHC1983` lists both `yao4` and `yue4`.

[`order_readings()`](../pipeline/characters.py) sorts a character's
readings in three groups:

1. Readings counted at least 50 times (`CONCLUSIVE_COUNT`), highest count
   first: 都 `dou1` (5,680) before `du1` (93); 吧 `ba5` (2,073) before
   `ba1`, which has no count.
2. Every other reading, whether its count is small or absent, by the rank
   of its `first_word`: 茄 `qie2` (番茄, rank 10,714) before `jia1` (雪茄,
   rank 23,045, counted 10 times).
3. Readings with no `first_word`, in CC-CEDICT order.

A count below 50 is too small to show that an uncounted reading is rarer,
so it doesn't outrank one. The threshold is a tunable constant. On the
current data, the order puts *dōu*, *ba*, *ne*, *gěi* and *gèng* first for
都, 吧, 呢, 给 and 更, where the fallback alone put *dū*, *bā*, *ní*, *jǐ*
and *gēng* first.

A single-character *word* keeps CC-CEDICT's file order in its readings
(还 lists the surname *Huán* first). The export's `default_reading`
follows the character's order instead, so 还 is taught as *hái*. It skips
a character reading whose dictionary entries are all bound forms, those
whose first definition begins "used in" or "see" ([`is_bound_entry()`](../pipeline/senses.py)):
似 is taught as *sì* "to seem", not *shì*, which CC-CEDICT gives only as
"used in 似的". Surnames and variant entries are not bound forms, so 冯
stays *Féng* rather than *píng*. A [verified](#pronunciation) word keeps
its reviewed order instead. Longer
words take their first reading, or the common-word reading with the same
syllables when the first is a proper name. CC-CEDICT's file order can put a rare
sense first: of the 50 multi-reading CC-CEDICT words in the top 5,000, 26
list a full-tone reading before a neutral one. Each was reviewed for its
everyday meaning, not for tone:

- 13 are reordered in `curation/pronunciations.tsv`, everyday sense first,
  with the other reading and its definitions kept: 东西 *dōngxi* "thing"
  before *dōng xī* "east and west", and likewise 地方, 多少, 告诉, 故事,
  人家, 妻子, 好处, 小子, 说法, 生意, 本事 and 孙子. Each row cites
  CC-CEDICT and 汉典's 国语辞典 or Wiktionary.
- 7 further corrections, reviewed against 汉典 entries cited in the file,
  put the everyday reading first: 结果 *jiéguǒ*, 重点 *zhòngdiǎn*, 教授
  *jiàoshòu*, 教学 *jiàoxué*, 便宜 *piányi*, 佛 *fó* and 甚 *shèn*. A
  correction keeps every dictionary entry of each listed reading (佛 keeps
  all three *fú* entries).
- 13 keep CC-CEDICT's order because their first reading already carries
  the everyday sense: 不是 *bù shì* "is not", 出来, 起来 *qǐ lai* "to get
  up", 过去, 女人, 过来, 精神, 土地, 老公, 说道, 地下, 分子 and 开通.

**Words and examples.** The builder lists ranked words first, then
unranked words by HSK level. Reference words come last, sorted the same
way. Excluded words never appear.

To select `first_word`, scan the standalone and contextual words in that
order. Skip unverified pronunciations and take the first word with exactly
one distinct matched reading for the character. 板上钉钉 links to both
*dìng* and *dīng* for 钉, so it introduces neither. The example doesn't
affect a reading's position in group 1.

### Coverage calculations

Both tables use all 80,000 entries in Shiberu's 2026 simplified list
before lesson filtering. Each percentage is a share of the list's estimated
frequency. The source sentences are unavailable for measuring actual text
coverage.

Shiberu combines rates from mainland web pages, forums, subtitles and
Wikipedia using a weighted median for each word. Each `per_million` is a
blended rate per million word occurrences. These rates needn't sum to a
million. Shiberu omits some forms, including 一 and 第一.

**Word coverage** is the selected words' share of total listed word
frequency. For the top 5,000, divide their combined rate (787,582.434)
by the sum for all 80,000 words (957,203.866) to get 82.3%.
The character columns count each distinct Han character once,
using [`is_chinese`](../pipeline/match_readings.py) to exclude letters like
T in T恤.

| Word ranks | Share of total estimated word frequency in the list | Distinct Han characters in these words | Of those, absent from HSK's character list |
|---|---:|---:|---:|
| 1–1,000 | 64.5% | 690 | 2 |
| 1–3,000 | 77.0% | 1,376 | 9 |
| 1–5,000 | 82.3% | 1,810 | 22 |
| 1–10,000 | 88.4% | 2,555 | 121 |

**Character coverage** is the selected characters' share of total estimated
Han character frequency. Divide the sum of their estimates by 1,547,815.695,
the sum across all Han characters in the list.

[`character_frequencies`](../pipeline/characters.py) adds a word's rate
once per Han character position. 妈妈 contributes twice to 妈. The estimate
includes hidden spellings because a suspected word boundary error still
contains Han characters. Words without rates contribute nothing.

The builder rounds character estimates to three decimals and ranks positive
values highest first. Unranked characters follow ranked ones. Both tables round
percentages to one decimal place.

| Selection method | Han characters selected | Share of total estimated Han character frequency in the list |
|---|---:|---:|
| Character ranks 1–1,000 | 1,000 | 91.6% |
| Distinct characters in word ranks 1–5,000 | 1,810 | 97.1% |
| Character ranks 1–2,000 | 2,000 | 98.2% |
| Character ranks 1–3,000 | 3,000 | 99.6% |
| HSK character list | 3,000 | 99.3% |

### Pronunciation rules

Store space-separated pinyin with tone numbers (`yin2 hang2`). Tone 5
marks a neutral syllable. Keep dictionary tones for 一 and 不 when their
pronunciation changes predictably in speech.

**Phrases missing from CC-CEDICT.** The matcher takes the longest dictionary
compound from the left, preferring lowercase readings over names. For each
remaining single character it tries Unihan's main reading, then CC-CEDICT.
Taking the first eligible pronunciation can select the wrong sense of 结果
in 结果显示.

The resolver reverses predictable tone changes for 一 and 不 in g2pW's
predictions before comparison. For each disagreement it applies these
rules in order.

1. Accept a uniform (统读) ruling from the 1985 审音表 if it matches either
   candidate. Skip neutral versus full tone, rules with exceptions,
   example-only entries and the rulings revised in the 2016 draft for 荫,
   粳 and 剽.
2. Keep the dictionary guess if g2pW has no answer or supplies its documented
   Taiwan counterpart. Ignore regional notes on capitalized entries and
   Taiwan readings also listed as mainland readings.
3. Otherwise use the model syllable. Any use of rule 2 or 3 leaves the
   entire phrase `unverified`.

**Character matching.** `character_readings` has one slot per written
position. Try an exact CC-CEDICT match, then a unique match ignoring tone.
If several tones fit, Unihan's reading counts must have a single winner.
If the sound is absent, Unihan can supply a reading such as 钥 `yao4`.
When rematching disputed or corrected words, a unique mainland equivalent
can take priority over a new or unmatched Taiwan reading.

Letters and unmatched positions get `null`. A syllable count mismatch
leaves every slot `null`.

**Correcting a reading the app already teaches** also needs a row in
[corrected_readings.tsv](../curation/corrected_readings.tsv), or learners who
practiced the word start it again. See
[Corrected readings](learning-design.md#corrected-readings).

**Manual corrections.** In [pronunciations.tsv](../curation/pronunciations.tsv),
separate alternatives with `|` and supply one syllable per position. The
build rejects unknown words, unsupported sounds and dropped dictionary
pronunciations. The last two checks ignore tone. Tone-only changes can
retain definitions.

For potential complements such as 睡不着, list neutral `bu5` first and
retain `bu4`. This convention doesn't extend to questions like 行不行.
Repeated verbs take a neutral second syllable where documented. Adjectives
such as 清清楚楚 generally retain full tones.

### Review checks

Run `python -m pipeline.resolve_pronunciations` to refresh the two reports
in `data/review/`. Edit the curation files for corrections.
`python -m pipeline.build` writes `build_report.txt` with the export
checks and known gaps; any failed check stops the build.

| Check | What to look for in the current data |
|---|---|
| `pronunciation_queue.tsv` | 15 unresolved non-excluded words, most frequent first. |
| `inferred_sample.tsv` | Reproducible spot checks by source and frequency band. Overall accuracy remains unmeasured. |
| `unmapped_readings()` | 小作坊's reviewed `fang5` has no match for 坊. Its alternative `fang1` still provides a link. |
| `unmatched_words()` | Nine visible words, including 暖和 and 作坊, lack a matched reading for a character. Listed as known gaps; they don't stop the build. |
| `character_problems()`, `export_problems()` | None in the current build. They stop it if an excluded word is exported, a contextual word is practiced alone, an unverified or reference word is graded, a misleading frequency is exported, a reference word reaches Common words, a default reading isn't a real reading, or a spoken tone change of 一 or 不 is stored. |
| Character metadata | 琍 and 碁 have empty reading lists. Make Me a Hanzi lacks entries for 76 characters. |

Review evidence varies. 结结实实 follows an analogy, while 规规矩矩 and
漂漂亮亮 rely on Wiktionary alone. The correction notes record the evidence.

### Licenses and risks

The [g2pW model weights](https://huggingface.co/YC-Chen/g2pW),
[code](https://github.com/GitYCC/g2pW) and tokenizer are licensed under
[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), which permits
commercial use.

**Potential licensing risk.** The g2pW paper describes training on MPB,
a private dataset with no published license. The training data and its
license remain unverified for the exact checkpoint HUIYI uses. Whether
those terms affect use of the predictions is unknown.

Run [g2pW](../pipeline/predict_g2pw.py) in its separate environment.
Only predictions from `data/raw/g2pw_readings.json` enter the merge.
HUIYI does not redistribute the model.

**The combined word data is published under GPLv3.** This is the owner's
decision, from a reading of the licenses, not legal advice. The generated files
mix data under CC BY-SA 4.0 and LGPL-3.0-or-later. GPLv3 can cover both:
Creative Commons lists it as [compatible with CC BY-SA 4.0](https://creativecommons.org/compatible-licenses/),
and LGPL-3.0 data may also be shared under it. Someone reusing the combined
files follows GPLv3. Someone who takes one source from its own publisher
follows that source's license.

AGPL-3.0 covers project code only. When redistributing generated data, include
[data/build/LICENSE](../data/build/LICENSE) and the applicable notices
below. The [README](../README.md#data-sources) lists the downloads.

| Source | What to preserve when sharing data |
|---|---|
| [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) | Credit CC-CEDICT and MDBG. Retain the source header's CEDICT credit to Paul Andrew Denisowski (© 1997, 1998). Download manually from MDBG. |
| Shiberu | Credit the 2026 [simplified](https://shiberu.app/chinese-frequency-list) and [traditional](https://shiberu.app/traditional-chinese-frequency-list) lists by name. Keep both links and the upstream credits in `data/build/LICENSE`. |
| [Make Me a Hanzi](https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/COPYING) | The app's sound clues and lookalikes are derived from `dictionary.txt`, as are the decomposition fields. Retain notices, identify changes and dates, include [LGPLv3](../data/build/LGPL-3.0.txt) and [GPLv3](../data/build/GPL-3.0.txt), and provide corresponding source for non-source distributions. Stroke graphics are excluded. |
| HSK | Include [Pleco's copyright and MIT notice](../data/build/MIT-hsk30.txt) with copies or substantial portions of its transcription. The official lists have no stated license. |
| Unihan | Include the [Unicode License v3 copyright and permission notice](../data/build/Unicode-License-v3.txt) with the data or its documentation. |
| audio-cmn | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as its README states. The clips keep that license, apart from the GPLv3 word data. Give its full citation on the Sources page, link it and state the changes. The 2013 syllable files still carry a CC BY-SA 3.0 tag. |
| 1985 审音表 | [Wikisource](https://zh.wikisource.org/wiki/普通话异读词审音表) marks the official document as public domain in mainland China. The build records revision 2550568. |

For **CC-CEDICT and both Shiberu lists**, retain source and license links,
note changes and say that the adaptation is under GPLv3, the compatible license
HUIYI applies.

Taiwan's [Ministry of Education dictionaries](https://language.moe.gov.tw/001/Upload/Files/site_content/M0001/respub/index.html) restrict adaptation and
simplified conversion. Some pypinyin phrase data has unclear reuse terms.
Neither source feeds the pipeline.

#### Step 5 export checks

The build keeps Make Me a Hanzi's own fields in a separate file, lists the
sources behind each exported field in `build_info.json` and copies the license
files. Before distributing an export:

- Trace each exported field to its sources, so that every source is credited.
  `tests/test_credits.py` fails if a source in the build has no credit in the
  data LICENSE or on the Sources page.
- Verify the actual download includes the credits, change notices and
  license texts listed above, and that the data can be had in the form HUIYI
  edits it: the curation files and pipeline in the public repository, as
  [GPLv3](../data/build/GPL-3.0.txt) requires.
