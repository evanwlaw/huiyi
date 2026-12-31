"""The browser app's data: lessons and the records they use, from the export.

Reads the export written by `python -m pipeline.build` (words.json,
characters.json and hanzi_components.json) and the files in curation/, and writes to one folder
(data/build/mvp by default):

  lessons.json            one record per lesson, in teaching order
  lesson_words.json       every word a lesson uses: anchor, unlocked word or
                          "you say it in" example, with any reading it was
                          taught with before a correction
                          (curation/corrected_readings.tsv)
  lesson_characters.json  every taught character, with all its readings
  redirects.json          spellings that lead to a lesson word, for search
                          (自已 → 自己)
  spoken_senses.json      the senses a learner can mark as known by ear
                          (curation/spoken_senses.tsv)
  mvp_info.json           settings, counts, the dependency check, input and
                          output hashes

How lessons are built (docs/learning-design.md): go through the eligible words
in frequency order. A word with a character reading not yet taught becomes a
lesson that teaches those readings; a word with none is unlocked by the lesson
that taught the last reading it needs. Readings are specific: 不了 (bu4 le5)
needs 了 le5, which lesson 2 teaches; 了解 needs 了 liao3, taught later.

The export is not changed: words.json keeps every word, including those this
step leaves out (g2pW-dependent words with the default setting).

Run: python -m pipeline.mvp [--input DIR] [--output DIR] [--include-g2pw] [--top N]
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, NotRequired, TypedDict

from pipeline.build import CHANGED_TONES, OUTPUT_DIR, code_hash, sha256, to_json, write_outputs
from pipeline.families import SoundHint, sound_hints
from pipeline.lookalikes import LOOKALIKES_PATH, decompositions, parse_lookalikes, radicals_of, similar
from pipeline.pinyin import display_pinyin, number_to_tone_marks
from pipeline.resolve_pronunciations import REPOSITORY
from pipeline.senses import is_note, reference

MEANINGS_PATH = REPOSITORY / "curation" / "meanings.tsv"
MVP_DIR = OUTPUT_DIR / "mvp"
MEANINGS_HEADER = ["word", "pinyin", "traditional", "meaning", "source"]
SPOKEN_SENSES_PATH = REPOSITORY / "curation" / "spoken_senses.tsv"
SPOKEN_HEADER = ["word", "traditional", "pinyin", "category", "sense", "definition", "label", "group", "source"]
SPOKEN_CREDIT = "CC-CEDICT via MDBG · Shiberu 2026 · CC BY-SA 4.0 · HUIYI lookup adaptation"
CORRECTED_READINGS_PATH = REPOSITORY / "curation" / "corrected_readings.tsv"
CORRECTED_HEADER = ["word", "old_pinyin", "pinyin", "source"]
SAY_IT_IN_COUNT = 3
SAY_IT_IN_LENGTHS = (2, 3)


@dataclass(frozen=True)
class Settings:
    """What the app's data covers: words ranked 1..top, and whether words whose
    pronunciation depends on g2pW are left out."""

    top: int = 5_000
    exclude_g2pw: bool = True


Pair = tuple[str, str]  # (character, its reading in a word): ("行", "hang2")


class NewReading(TypedDict):
    character: str
    pinyin: str


class SayItIn(TypedDict):
    character: str
    pinyin: str
    words: list[str]


class Lesson(TypedDict):
    number: int
    word: str
    pinyin: str
    new: list[NewReading]
    say_it_in: list[SayItIn]
    unlocks: list[str]


class Entry(TypedDict):
    pinyin: str
    display: str
    traditional: str
    definitions: list[str]
    proper_name: bool
    is_surname: bool


class LessonWord(TypedDict):
    simplified: str
    traditional: str
    pinyin: str
    display: str
    meaning: str
    character_readings: list[str]
    frequency_rank: int | None
    depends_on_g2pw: bool
    entries: list[Entry]
    context: NotRequired[str]
    alternatives: NotRequired[list[str]]
    former_readings: NotRequired[list[str]]  # taught before a correction: saved progress may name them


class CharacterReadingRecord(TypedDict):
    pinyin: str
    display: str
    meaning: str
    lesson: int | None
    sound: NotRequired[SoundHint]  # the sound-component clue, if any (pipeline/families.py)


class LessonCharacter(TypedDict):
    simplified: str
    traditional: list[str]
    readings: list[CharacterReadingRecord]
    similar: list[str]  # taught characters that look alike, most alike first (pipeline/lookalikes.py)


# --- meanings -----------------------------------------------------------


class CuratedMeaning(TypedDict):
    meaning: str
    traditional: str  # the CC-CEDICT entry to teach ("" for the default choice)


def parse_meanings(text: str) -> dict[Pair, CuratedMeaning]:
    """curation/meanings.tsv text in; {(word, pinyin): curated meaning} out.

    Lines starting with # are comments. Raises ValueError on a wrong header,
    a wrong column count, an empty meaning or source, or a row listed twice.
    """
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    rows = list(csv.reader(io.StringIO("\n".join(lines)), delimiter="\t", quoting=csv.QUOTE_NONE))
    if not rows or rows[0] != MEANINGS_HEADER:
        raise ValueError(f"meanings.tsv: header must be {MEANINGS_HEADER}")
    meanings: dict[Pair, CuratedMeaning] = {}
    for number, row in enumerate(rows[1:], start=2):
        if len(row) != len(MEANINGS_HEADER):
            raise ValueError(f"meanings.tsv row {number}: expected {len(MEANINGS_HEADER)} columns, got {len(row)}")
        word, pinyin, traditional, meaning, source = (cell.strip() for cell in row)
        if not meaning or not source:
            raise ValueError(f"meanings.tsv row {number}: meaning and source are required")
        if (word, pinyin) in meanings:
            raise ValueError(f"meanings.tsv row {number}: {word} {pinyin} listed twice")
        meanings[(word, pinyin)] = {"meaning": meaning, "traditional": traditional}
    return meanings


# CC-CEDICT's inline cross-reference: 廣東省|广东省[Guang3 dong1 Sheng3] -> 广东省
INLINE_REFERENCE = re.compile(r"(?:[^\s|\[\]():]+\|)?([^\s|\[\]():]+)\[[A-Za-z0-9: ]+\]")


def clean_definition(definition: str) -> str:
    """A CC-CEDICT definition in; it without parenthetical notes out ("you
    (informal, as opposed to courteous 您[nin2])" -> "you"). If fewer than three
    letters would remain, the definition is kept, without its outer parentheses
    ("(completed action marker)" -> "completed action marker")."""
    definition = INLINE_REFERENCE.sub(r"\1", definition)
    cleaned = definition
    while True:
        shorter = re.sub(r"\s*\([^()]*\)", "", cleaned)
        if shorter == cleaned:
            break
        cleaned = shorter
    cleaned = cleaned.strip(" ;,")
    if len(re.sub(r"[^A-Za-z]", "", cleaned)) >= 3:
        return cleaned
    stripped = definition.strip()
    return stripped[1:-1] if stripped.startswith("(") and stripped.endswith(")") else stripped


# Usage tags that mark a sense as outside everyday modern Mandarin; such a
# sense is shown only when the reading has no other.
MARGINAL_TAGS = {"literary", "classical", "archaic", "old", "obsolete", "dialect", "tw", "taiwan", "cantonese", "onom."}
# Entries whose first sense is a note or carries one of these tags are taught
# only when no other entry has the same reading (当: 當 "to be", not 噹 "(onom.) dong").
MINOR_ENTRY_TAGS = {"onom.", "classical"}
# A first sense this short ("can", "moon") gets the next sense too, within MEANING_LIMIT characters.
SHORT_SENSE = 10
MEANING_LIMIT = 30


def usage_tags(definition: str) -> set[str]:
    """A CC-CEDICT definition in; the lower-case labels in its parentheses out
    ("(literary) to give" -> {"literary"}; "(Tw, coll.) x" -> {"tw", "coll."})."""
    return {
        label.strip().lower()
        for note in re.findall(r"\(([^()]*)\)", definition)
        for label in re.split(r"[,;]", note)
    }


def is_marginal(definition: str) -> bool:
    """A definition in; True if it is tagged literary, archaic, dialect or similar."""
    return bool(usage_tags(definition) & MARGINAL_TAGS)


def is_parenthetical(definition: str) -> bool:
    """A definition in; True if it is only a note in parentheses ("(used before a verb ...)")."""
    return len(re.sub(r"[^A-Za-z]", "", re.sub(r"\([^()]*\)", "", definition))) < 3


def short_meaning(definitions: list[str]) -> str:
    """A reading's definitions in; the one-line meaning for a card out ("" if
    there are no definitions).

    The first sense that is neither a note ("CL:個|个[ge4]") nor marginal
    ("(literary) ..."), cleaned. If it is very short, the next sense is added
    when it says something new and the line stays short: 月 "moon; month",
    能 "can; to be able to", but 去 "to go", not "to go; to go to"."""
    if not definitions:
        return ""
    senses = [d for d in definitions if not is_note(d) and not d.startswith(("Taiwan pr.", "used for "))] or definitions[:1]
    preferred = [definition for definition in senses if not is_marginal(definition)] or senses
    meaning = clean_definition(preferred[0])
    if len(meaning) <= SHORT_SENSE and len(preferred) > 1 and not is_parenthetical(preferred[1]):
        second = clean_definition(preferred[1])
        if not second.lower().startswith(meaning.lower()) and len(meaning) + 2 + len(second) <= MEANING_LIMIT:
            meaning = f"{meaning}; {second}"
    return meaning


# --- words --------------------------------------------------------------


def is_minor_entry(entry: dict[str, Any]) -> bool:
    """A CC-CEDICT reading in; True if its first sense is a note or an
    onomatopoeia or classical sense (家: 傢 "used in 傢伙"; 当: 噹 "(onom.) dong")."""
    definitions = entry["definitions"]
    return not definitions or is_note(definitions[0]) or bool(usage_tags(definitions[0]) & MINOR_ENTRY_TAGS)


def taught_entries(word: dict[str, Any], prefer: str = "") -> list[dict[str, Any]]:
    """An exported word and optionally a curated traditional form in; its
    CC-CEDICT readings with the default reading's syllables out, best first:
    the curated entry (后: 後 "after"), then common words before proper
    names, then non-surnames, then entries with a real meaning, then entries
    whose first sense is a real meaning, else in file order.
    和 he2: "and; together with" before the surname and before 咊 "old variant"."""
    default = (word["default_reading"] or "").lower()
    same = [reading for reading in word["readings"] if reading["pinyin"].lower() == default]

    def order(reading: dict[str, Any]) -> tuple[bool, bool, bool, bool, bool]:
        return (
            not (prefer and reading["traditional"] == prefer and reading["pinyin"] == default),
            reading["pinyin"] != reading["pinyin"].lower(),
            reading["is_surname"],
            all(is_note(definition) for definition in reading["definitions"]),
            is_minor_entry(reading),
        )

    return sorted(same, key=order)


def reading_pairs(word: dict[str, Any]) -> list[Pair]:
    """An exported word in; (character, reading) for each position of its taught
    reading out, without repeats (妈妈 -> [("妈", "ma1")]); [] if any position
    has no reading."""
    entries = taught_entries(word)
    if not entries:
        return []
    readings = entries[0]["character_readings"]
    if len(readings) != len(word["simplified"]) or not all(readings):
        return []
    return list(dict.fromkeys(zip(word["simplified"], (reading.lower() for reading in readings))))


def ineligible_reason(word: dict[str, Any], settings: Settings) -> str | None:
    """An exported word and the settings in; why it can't be used in lessons out
    (None if it can). Lessons need a frequent word that can be practiced alone,
    has a CC-CEDICT meaning and a known reading for every character."""
    rank = word["frequency_rank"]
    if rank is None or rank > settings.top:
        return "not in the top words"
    if word["learning_use"] != "standalone" or word["pronunciation_exercise"] != "standalone":
        return "not practiced alone"
    if not word["in_dictionary"]:
        return "not in CC-CEDICT"
    if not reading_pairs(word):
        return "a character has no matched reading"
    if settings.exclude_g2pw and word["depends_on_g2pw"]:
        return "depends on g2pW"
    return None


def curated(word: dict[str, Any], meanings: dict[Pair, CuratedMeaning]) -> CuratedMeaning | None:
    """An exported word and the curated meanings in; the row for its default reading, if any."""
    return meanings.get((word["simplified"], (word["default_reading"] or "").lower()))


def word_meaning(
    word: dict[str, Any], meanings: dict[Pair, CuratedMeaning], exported: dict[str, dict[str, Any]] | None = None
) -> str:
    """An exported word, the curated meanings and optionally every exported word
    in; the card's one-line meaning out. An entry that is only a pointer to
    another word ("see 广州市[Guang3 zhou1 Shi4]", "variant of 欸[ei1]") takes
    that word's meaning: 广州 "Guangzhou, sub-provincial city ...", 诶 "hey"."""
    row = curated(word, meanings)
    if row:
        return row["meaning"]
    entries = taught_entries(word)
    if not entries:
        return ""
    definitions = entries[0]["definitions"]
    if exported is not None and definitions and all(is_note(definition) for definition in definitions):
        target = reference(definitions[0])
        if target and target[0] != word["simplified"] and target[0] in exported:
            linked = [entry for entry in exported[target[0]]["readings"] if entry["pinyin"] == target[1]]
            if linked and not all(is_note(definition) for definition in linked[0]["definitions"]):
                return short_meaning(linked[0]["definitions"])
    return short_meaning(definitions)


# --- corrected readings -------------------------------------------------


class Correction(TypedDict):
    word: str
    old: str
    new: str


def parse_corrected_readings(text: str) -> list[Correction]:
    """curation/corrected_readings.tsv text in; its rows out, in file order.

    Lines starting with # are comments. Raises ValueError on a wrong header or
    column count, an empty cell, a malformed reading, a reading "corrected" to
    itself, or an old reading listed twice for a word.
    """
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    cells = list(csv.reader(io.StringIO("\n".join(lines)), delimiter="\t", quoting=csv.QUOTE_NONE))
    if not cells or cells[0] != CORRECTED_HEADER:
        raise ValueError(f"corrected_readings.tsv: header must be {CORRECTED_HEADER}")
    corrections: list[Correction] = []
    seen: set[Pair] = set()
    for number, line in enumerate(cells[1:], start=2):
        values = [cell.strip() for cell in line]
        if len(values) != len(CORRECTED_HEADER) or not all(values):
            raise ValueError(f"corrected_readings.tsv row {number}: every column is required")
        word, old, new, _source = values
        if not all(re.fullmatch(r"[a-zA-ZüÜ]+[1-5]( [a-zA-ZüÜ]+[1-5])*", reading) for reading in (old, new)):
            raise ValueError(f"corrected_readings.tsv row {number}: readings need tone numbers")
        if old == new:
            raise ValueError(f"corrected_readings.tsv row {number}: {word} {old} is not a change")
        if (word, old) in seen:
            raise ValueError(f"corrected_readings.tsv row {number}: {word} {old} listed twice")
        seen.add((word, old))
        corrections.append({"word": word, "old": old, "new": new})
    return corrections


def correction_problems(
    corrections: list[Correction], exported: dict[str, dict[str, Any]], characters: dict[str, dict[str, Any]],
    spoken: list[dict[str, str]],
) -> list[str]:
    """The corrections, exported words, character records and curated senses in;
    one message per correction that would give a learner credit for something
    they did not show.

    The new reading must be the one taught now. The old one may still be in
    the dictionary only as another way to say the same thing: 老婆 lao3 po2 and
    lao3 po5 have the same entry. 行 xing2 and hang2 do not, so progress on one
    says nothing about the other. A single character's old reading may not be
    one the character has elsewhere, nor may a markable sense still use it.
    """
    problems = []
    for correction in corrections:
        word, old, new = correction["word"], correction["old"], correction["new"]
        label = f"corrected_readings.tsv: {word} {old} -> {new}"
        if word not in exported:
            problems.append(f"{label}: {word} is not exported")
            continue
        if exported[word]["default_reading"] != new:
            problems.append(f"{label}: {word} is taught as {exported[word]['default_reading']}")
            continue

        def meanings_of(pinyin: str) -> set[tuple[Any, ...]]:
            return {
                (reading["traditional"], reading["is_surname"], tuple(reading["definitions"]))
                for reading in exported[word]["readings"] if reading["pinyin"].lower() == pinyin.lower()
            }

        before = meanings_of(old)
        if before - meanings_of(new):
            problems.append(f"{label}: these are two readings with different meanings")
        elif not before and old.lower() in {reading["pinyin"] for reading in characters.get(word, {}).get("readings", [])}:
            problems.append(f"{label}: {old} is another reading of the character")
        if any(row["word"] == word and row["pinyin"].lower() == old.lower() for row in spoken):
            problems.append(f"{label}: spoken_senses.tsv still lists {old}")
    return problems


def add_former_readings(words: list[LessonWord], corrections: list[Correction]) -> list[LessonWord]:
    """The app's words and the corrections in; the words with the readings they were taught with before."""
    former: dict[str, list[str]] = {}
    for correction in corrections:
        former.setdefault(correction["word"], []).append(correction["old"])
    return [{**word, "former_readings": former[word["simplified"]]} if word["simplified"] in former else word for word in words]


# --- lessons ------------------------------------------------------------


def build_lessons(words: list[dict[str, Any]]) -> list[Lesson]:
    """Eligible words in frequency order in; lessons out, each with the readings
    it teaches and the words it unlocks (say_it_in is filled by add_examples)."""
    taught: dict[Pair, int] = {}
    lessons: list[Lesson] = []
    for word in words:
        pairs = reading_pairs(word)
        new = [pair for pair in pairs if pair not in taught]
        if new:
            number = len(lessons) + 1
            lessons.append(
                {
                    "number": number,
                    "word": word["simplified"],
                    "pinyin": word["default_reading"],
                    "new": [{"character": character, "pinyin": pinyin} for character, pinyin in new],
                    "say_it_in": [],
                    "unlocks": [],
                }
            )
            for pair in new:
                taught[pair] = number
        else:
            lessons[max(taught[pair] for pair in pairs) - 1]["unlocks"].append(word["simplified"])
    return lessons


def examples_by_pair(words: list[dict[str, Any]]) -> dict[Pair, list[str]]:
    """Eligible words in frequency order in; for each (character, reading), the
    two- and three-character words using it, most frequent first."""
    examples: dict[Pair, list[str]] = {}
    for word in words:
        if len(word["simplified"]) in SAY_IT_IN_LENGTHS:
            for pair in reading_pairs(word):
                examples.setdefault(pair, []).append(word["simplified"])
    return examples


# Favor familiar contexts when the highest-ranked compounds obscure the taught use.
# Every suggestion must still qualify for this exact character reading.
PREFERRED_EXAMPLES = {
    ("了", "le5"): ("太好了", "算了", "不了"),
    ("一", "yi1"): ("一下", "一起", "一样"),
    ("会", "hui4"): ("不会", "学会", "机会"),
    ("给", "gei3"): ("交给", "送给", "带给"),
    ("对", "dui4"): ("不对", "对了", "对于"),
}


def add_examples(lessons: list[Lesson], examples: dict[Pair, list[str]]) -> list[Lesson]:
    """Lessons and the examples in; the lessons with up to three "you say it in"
    words per new reading, never the lesson's own word (在 -> 现在, 存在, 正在)."""
    result: list[Lesson] = []
    for lesson in lessons:
        say_it_in: list[SayItIn] = []
        for new in lesson["new"]:
            words = [word for word in examples.get((new["character"], new["pinyin"]), []) if word != lesson["word"]]
            preferred = PREFERRED_EXAMPLES.get((new["character"], new["pinyin"]), ())
            words = [word for word in preferred if word in words] + [word for word in words if word not in preferred]
            say_it_in.append({"character": new["character"], "pinyin": new["pinyin"], "words": words[:SAY_IT_IN_COUNT]})
        result.append({**lesson, "say_it_in": say_it_in})
    return result


# Brief unpronounced cues for everyday contrasts. These are not additional
# study words. Use the spelling AND reading so a new default cannot inherit
# another sense's prompt. Keep same-sense variants separate from other senses.
READING_CONTEXTS = {
    ("的", "de5"): "我的", ("了", "le5"): "吃了", ("和", "he2"): "我和你",
    ("都", "dou1"): "我们都去", ("说", "shuo1"): "说话", ("吧", "ba5"): "走吧",
    ("好", "hao3"): "你好", ("会", "hui4"): "我会游泳", ("中", "zhong1"): "中心",
    ("为", "wei4"): "为了你", ("给", "gei3"): "给我", ("要", "yao4"): "我要去",
    ("与", "yu3"): "我与你", ("还", "hai2"): "还有", ("没", "mei2"): "没有",
    ("不了", "bu4 le5"): "不了，谢谢", ("不是", "bu4 shi4"): "不是我",
    ("个", "ge4"): "个数", ("着", "zhe5"): "看着我", ("得", "de5"): "跑得快",
    ("过", "guo4"): "过年", ("看", "kan4"): "看书", ("地", "de5"): "慢慢地走",
    ("只", "zhi3"): "只有", ("当", "dang1"): "当时", ("干", "gan4"): "干活",
    ("行", "xing2"): "行不行", ("长", "zhang3"): "长大", ("分", "fen1"): "分开",
    ("重", "zhong4"): "很重", ("乐", "le4"): "快乐", ("种", "zhong3"): "种类",
    ("数", "shu4"): "数学", ("教", "jiao4"): "教育", ("发", "fa1"): "发现",
    ("系", "xi4"): "系统", ("处", "chu4"): "到处", ("传", "chuan2"): "传说",
    ("东西", "dong1 xi5"): "买东西", ("看好", "kan1 hao3"): "看好孩子",
    ("结果", "jie2 guo3"): "考试结果", ("教会", "jiao1 hui4"): "教会我",
}

# CC-CEDICT: 这/那 before classifiers, 谁, 一会(儿), 血 and 垃圾.
# These spellings are for self-grading and placement only, never new reading keys.
ACCEPTED_VARIANTS = {
    ("这", "zhe4"): ["zhèi"], ("这个", "zhe4 ge5"): ["zhèi ge"],
    ("那", "na4"): ["nèi"], ("那个", "na4 ge5"): ["nèi ge"],
    ("谁", "shei2"): ["shuí"], ("一会", "yi1 hui4"): ["yì huǐ"],
    ("一会儿", "yi1 hui4 r5"): ["yì huǐ r"], ("血", "xue4"): ["xiě", "xuě"],
    ("垃圾", "la1 ji1"): ["lè sè"],
}


def lesson_word(
    word: dict[str, Any],
    meanings: dict[Pair, CuratedMeaning],
    exported: dict[str, dict[str, Any]] | None = None,
) -> LessonWord:
    """An exported word and what it needs in; the app's record for it out. Every
    CC-CEDICT reading is kept in entries, proper names included (苹果's "Apple
    (American tech company)"), for browsing; the card shows the taught reading."""
    row = curated(word, meanings)
    entry = taught_entries(word, row["traditional"] if row else "")[0]
    simplified, pinyin = word["simplified"], word["default_reading"]
    record: LessonWord = {
        "simplified": simplified,
        "traditional": entry["traditional"] if entry["traditional"] != simplified else "",
        "pinyin": pinyin,
        "display": display_pinyin(simplified, pinyin, entry["character_readings"]),
        "meaning": word_meaning(word, meanings, exported),
        "character_readings": [reading.lower() for reading in entry["character_readings"]],
        "frequency_rank": word["frequency_rank"],
        "depends_on_g2pw": word["depends_on_g2pw"],
        "entries": [
            {
                "pinyin": reading["pinyin"],
                "display": display_pinyin(simplified, reading["pinyin"], reading["character_readings"]),
                "traditional": reading["traditional"],
                "definitions": reading["definitions"],
                "proper_name": reading["pinyin"] != reading["pinyin"].lower(),
                "is_surname": reading["is_surname"],
            }
            for reading in word["readings"]
        ],
    }
    pair = (simplified, pinyin)
    if pair in READING_CONTEXTS:
        record["context"] = READING_CONTEXTS[pair]
    if pair in ACCEPTED_VARIANTS:
        record["alternatives"] = ACCEPTED_VARIANTS[pair]
    return record


def character_meaning(
    character: str, reading: dict[str, Any], meanings: dict[Pair, CuratedMeaning], exported: dict[str, dict[str, Any]]
) -> str:
    """Prefer an individual dictionary entry. Aggregated definitions lose name and spelling boundaries."""
    pinyin = reading["pinyin"]
    override = meanings.get((character, pinyin))
    if override:
        return override["meaning"]
    if character in exported:
        word = {**exported[character], "default_reading": pinyin}
        if taught_entries(word):
            return word_meaning(word, meanings, exported)
    # A reading attested only inside a compound may have no independent entry.
    return short_meaning(reading["definitions"])


def lesson_character(
    record: dict[str, Any], lessons_by_pair: dict[Pair, int], meanings: dict[Pair, CuratedMeaning],
    exported: dict[str, dict[str, Any]],
) -> LessonCharacter:
    """A character record, the lesson teaching each reading and the curated
    meanings in; the app's record for the character out."""
    return {
        "simplified": record["simplified"],
        "traditional": record["traditional"],
        "similar": [],
        "readings": [
            {
                "pinyin": reading["pinyin"],
                "display": number_to_tone_marks(reading["pinyin"]),
                "meaning": character_meaning(record["simplified"], reading, meanings, exported),
                "lesson": lessons_by_pair.get((record["simplified"], reading["pinyin"])),
            }
            for reading in record["readings"]
        ],
    }


def lesson_words_used(lessons: list[Lesson]) -> list[str]:
    """Lessons in; every word they use (anchors, unlocks, examples), without repeats, in lesson order."""
    used: list[str] = []
    for lesson in lessons:
        used.append(lesson["word"])
        used.extend(lesson["unlocks"])
        for entry in lesson["say_it_in"]:
            used.extend(entry["words"])
    return list(dict.fromkeys(used))


# --- checks -------------------------------------------------------------


def g2pw_problems(words: list[LessonWord], settings: Settings) -> list[str]:
    """The app's words and the settings in; one message per word that depends on
    g2pW although the settings exclude it."""
    if not settings.exclude_g2pw:
        return []
    return [f"{word['simplified']}: depends on g2pW but g2pW is excluded" for word in words if word["depends_on_g2pw"]]


def mvp_problems(
    lessons: list[Lesson],
    words: list[LessonWord],
    characters: list[LessonCharacter],
    exported: dict[str, dict[str, Any]],
    settings: Settings,
) -> list[str]:
    """The app's data, the exported words and the settings in; one message per
    broken rule out. Any message stops the step.

    Every word used is eligible and present, with no g2pW dependence when
    excluded; each reading is taught exactly once, by a lesson whose word uses
    it; each unlocked word becomes readable exactly at its lesson; no proper-name reading is taught where a common word
    has the same syllables; stored pinyin keeps dictionary tones; every taught
    reading is on its character's record.
    """
    problems = g2pw_problems(words, settings)
    by_word = {word["simplified"]: word for word in words}
    for name in lesson_words_used(lessons):
        if name not in by_word:
            problems.append(f"{name}: used by a lesson but missing from lesson_words")
        reason = ineligible_reason(exported[name], settings) if name in exported else "not exported"
        if reason:
            problems.append(f"{name}: used by a lesson but {reason}")
    taught: set[Pair] = set()
    for lesson in lessons:
        new = {(entry["character"], entry["pinyin"]) for entry in lesson["new"]}
        if not new:
            problems.append(f"lesson {lesson['number']} {lesson['word']}: teaches nothing")
        if new & taught:
            problems.append(f"lesson {lesson['number']} {lesson['word']}: teaches {sorted(new & taught)} again")
        before = set(taught)
        taught |= new
        anchor = exported.get(lesson["word"])
        if anchor is not None and not new <= set(reading_pairs(anchor)) <= taught:
            problems.append(f"lesson {lesson['number']} {lesson['word']}: its word doesn't match what it teaches")
        for name in lesson["unlocks"]:
            pairs = set(reading_pairs(exported[name])) if name in exported else set()
            if not pairs <= taught or pairs <= before:
                problems.append(f"lesson {lesson['number']}: {name} isn't unlocked exactly here")

    def check_gloss(label: str, meaning: str) -> None:
        if not meaning or not meaning.strip() or re.search(r"[|\[\]]|^(?:see |(?:old )?variant of |CL:)|Taiwan pr\.", meaning, re.I):
            problems.append(f"{label}: empty or unresolved short meaning {meaning!r}")

    for record in characters:
        character = record["simplified"]
        for reading in record["readings"]:
            pinyin = reading["pinyin"]
            if (character, pinyin) not in taught:
                continue
            check_gloss(f"{character} {pinyin}", reading.get("meaning", ""))
            standalone = by_word.get(character)
            if standalone and standalone["pinyin"].lower() == pinyin and reading.get("meaning") != standalone.get("meaning"):
                problems.append(f"{character} {pinyin}: character and standalone meanings disagree")
    for word in words:
        check_gloss(word["simplified"], word.get("meaning", ""))
        if "context" in word and (word["simplified"] not in word["context"] or re.search(r"[a-zA-Z0-9]", word["context"])):
            problems.append(f"{word['simplified']}: invalid written reading cue")
        if any(entry["pinyin"] == word["pinyin"].lower() and word["pinyin"] != word["pinyin"].lower() for entry in word["entries"]):
            problems.append(f"{word['simplified']}: teaches the proper name {word['pinyin']} over a common word")
        for character, syllable in zip(word["simplified"], word["pinyin"].split()):
            if syllable.lower() in CHANGED_TONES.get(character, set()):
                problems.append(f"{word['simplified']}: stores the spoken tone {character} {syllable}")
    readings = {(record["simplified"], reading["pinyin"]) for record in characters for reading in record["readings"]}
    for pair in sorted(taught - readings):
        problems.append(f"{pair[0]} {pair[1]}: taught but not on the character's record")
    return problems


def meaning_problems(
    meanings: dict[Pair, CuratedMeaning], exported: dict[str, dict[str, Any]], characters: dict[str, dict[str, Any]]
) -> list[str]:
    """The curated meanings, exported words and character records in; one message
    per row whose spelling and pinyin match no word reading or character reading,
    or whose traditional form matches no CC-CEDICT entry with that reading."""
    problems = []
    for (word, pinyin), row in meanings.items():
        readings = exported.get(word, {}).get("readings", [])
        word_readings = {reading["pinyin"].lower() for reading in readings}
        character_readings = {reading["pinyin"] for reading in characters.get(word, {}).get("readings", [])}
        if pinyin not in word_readings | character_readings:
            problems.append(f"meanings.tsv: {word} {pinyin} matches no reading of a word or character")
        elif row["traditional"] and not any(
            reading["pinyin"].lower() == pinyin and reading["traditional"] == row["traditional"] for reading in readings
        ):
            problems.append(f"meanings.tsv: {word} {pinyin} has no CC-CEDICT entry written {row['traditional']}")
    return problems


# --- spoken senses ------------------------------------------------------


def parse_spoken_senses(text: str) -> list[dict[str, str]]:
    """curation/spoken_senses.tsv text in; its rows out, in file order.

    Lines starting with # are comments. Raises ValueError on a wrong header or
    column count, an empty cell (only `group` may be), an unknown category, a
    malformed sense token, or a token listed twice for a word and reading.
    """
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    cells = list(csv.reader(io.StringIO("\n".join(lines)), delimiter="\t", quoting=csv.QUOTE_NONE))
    if not cells or cells[0] != SPOKEN_HEADER:
        raise ValueError(f"spoken_senses.tsv: header must be {SPOKEN_HEADER}")
    rows: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for number, line in enumerate(cells[1:], start=2):
        if len(line) != len(SPOKEN_HEADER):
            raise ValueError(f"spoken_senses.tsv row {number}: expected {len(SPOKEN_HEADER)} columns, got {len(line)}")
        row = dict(zip(SPOKEN_HEADER, (cell.strip() for cell in line)))
        empty = [name for name in SPOKEN_HEADER if name != "group" and not row[name]]
        if empty:
            raise ValueError(f"spoken_senses.tsv row {number}: {', '.join(empty)} required")
        if row["category"] not in ("entry", "surname"):
            raise ValueError(f"spoken_senses.tsv row {number}: category must be entry or surname")
        if not re.fullmatch(r"[a-z0-9-]{1,64}", row["sense"]):
            raise ValueError(f"spoken_senses.tsv row {number}: malformed sense token {row['sense']!r}")
        key = (row["word"], row["pinyin"], row["sense"])
        if key in seen:
            raise ValueError(f"spoken_senses.tsv row {number}: {' '.join(key)} listed twice")
        seen.add(key)
        rows.append(row)
    return rows


def spoken_senses_pack(
    rows: list[dict[str, str]], lessons: list[Lesson], words: list[LessonWord], snapshot: str
) -> tuple[dict[str, Any], list[str]]:
    """The curated senses, the app's lessons and words and the words' hash in;
    (spoken_senses.json's content, one message per unsupported row) out.

    Each row must name exactly one dictionary entry of a lesson word that does
    not depend on g2pW, and quote one of its definitions. The content is what
    readFamiliarityPack (web/src/familiarityPack.ts) accepts, plus the marking
    page's groups. A sense is marked `lesson` when its entry is the word and
    reading a lesson is built on. Pure.
    """
    by_word = {word["simplified"]: word for word in words}
    anchors = {(lesson["word"], lesson["pinyin"]) for lesson in lessons}
    catalog: dict[tuple[str, str, str, str], dict[str, str]] = {}
    bindings: list[dict[str, Any]] = []
    senses: list[dict[str, Any]] = []
    marked: set[str] = set()
    problems: list[str] = []
    for row in rows:
        head, form, pinyin, category = row["word"], row["traditional"], row["pinyin"], row["category"]
        label = f"spoken_senses.tsv: {head} {pinyin} {row['sense']}"
        word = by_word.get(head)
        if word is None:
            problems.append(f"{label}: {head} is not in the lesson data")
            continue
        if word["depends_on_g2pw"]:
            problems.append(f"{label}: {head} depends on g2pW")
            continue
        entries = [
            entry for entry in word["entries"]
            if entry["traditional"] == form and entry["pinyin"] == pinyin
            and ("surname" if entry["is_surname"] else "entry") == category
        ]
        if len(entries) != 1:
            problems.append(f"{label}: no entry written {form} with this reading and category, or more than one")
            continue
        if row["definition"] not in entries[0]["definitions"]:
            problems.append(f"{label}: no definition {row['definition']!r}")
            continue
        if row["group"] and (len(row["group"]) != 1 or row["group"] not in head):
            problems.append(f"{label}: group {row['group']} is not in the word")
            continue
        catalog[head, form, pinyin, category] = {
            "head": head, "form": form, "pinyin": pinyin, "category": category, "display": entries[0]["display"],
        }
        location = [head, form, pinyin, category]
        ref = ["huiyi-lookup-v2", *location, row["sense"]]
        bindings.append({
            "ref": ref,
            "target": {"word": head, "pinyin": pinyin, "sense": row["sense"]},
            "aliases": list(dict.fromkeys((head, form))),
            "legacy": ["huiyi-lookup-v1", *location, row["definition"]],
        })
        sense: dict[str, Any] = {"ref": ref, "label": row["label"]}
        if row["group"]:
            sense["group"] = row["group"]
        if category == "entry" and (head, pinyin) in anchors and word["pinyin"] == pinyin and (word["traditional"] or head) == form:
            if head in marked:
                problems.append(f"{label}: a second sense for the lesson on {head}")
            marked.add(head)
            sense["lesson"] = True
        senses.append(sense)
    pack = {
        "snapshot": snapshot,
        "registry": {
            "format": "huiyi-lookup-v2", "snapshot": snapshot, "credit": SPOKEN_CREDIT,
            "bindings": bindings, "retired": [], "searchOnly": [],
        },
        "rows": list(catalog.values()),
        "senses": senses,
        "groups": list(dict.fromkeys(row["group"] for row in rows if row["group"])),
    }
    return pack, problems


# --- run ----------------------------------------------------------------


def add_sound_hints(
    lesson_characters: list[LessonCharacter],
    components: dict[str, dict[str, Any]],
    characters: dict[str, dict[str, Any]],
) -> list[LessonCharacter]:
    """The app's character records, hanzi_components.json and characters.json
    (keyed by simplified form) in; the records with each linked reading's
    sound clue added."""
    hints = sound_hints(lesson_characters, components, characters)  # type: ignore[arg-type]
    for record in lesson_characters:
        for reading in record["readings"]:
            hint = hints.get((record["simplified"], reading["pinyin"]))
            if hint is not None:
                reading["sound"] = hint
    return lesson_characters


def add_lookalikes(
    lesson_characters: list[LessonCharacter],
    components: dict[str, dict[str, Any]],
    curated: list[tuple[str, str]],
) -> list[LessonCharacter]:
    """The app's character records (in teaching order), hanzi_components.json
    keyed by simplified form and the curated lookalike pairs in; the records
    with their lookalikes among the other taught characters added."""
    ranked = similar(
        [record["simplified"] for record in lesson_characters],
        decompositions(components),
        curated,
        radicals=radicals_of(components),
    )
    for record in lesson_characters:
        record["similar"] = ranked.get(record["simplified"], [])
    return lesson_characters


def lesson_redirects(redirects: dict[str, str], words: list[LessonWord]) -> dict[str, str]:
    """The export's redirects ({spelling: standard form}) and the app's words
    in; the redirects to a word the app has, sorted by spelling."""
    names = {word["simplified"] for word in words}
    return {spelling: target for spelling, target in sorted(redirects.items()) if target in names and spelling not in names}


def build_mvp(
    exported_words: list[dict[str, Any]],
    exported_characters: list[dict[str, Any]],
    meanings: dict[Pair, CuratedMeaning],
    settings: Settings,
    components: dict[str, dict[str, Any]] | None = None,
    lookalikes: list[tuple[str, str]] | None = None,
    corrections: list[Correction] | None = None,
    spoken: list[dict[str, str]] | None = None,
) -> tuple[list[Lesson], list[LessonWord], list[LessonCharacter], dict[str, Any], list[str]]:
    """The export, the curated meanings, the settings, the character
    components (hanzi_components.json keyed by simplified form; none means
    no sound clues or lookalikes), the curated lookalike pairs, the corrected
    readings and the curated senses in; (lessons, words, characters, counts,
    problems) out. Pure: reads and writes nothing."""
    exported = {word["simplified"]: word for word in exported_words}
    characters = {record["simplified"]: record for record in exported_characters}
    ranked = sorted(
        (word for word in exported_words if word["frequency_rank"] is not None),
        key=lambda word: word["frequency_rank"],
    )
    reasons = {word["simplified"]: ineligible_reason(word, settings) for word in ranked}
    eligible = [word for word in ranked if reasons[word["simplified"]] is None]
    examples = examples_by_pair(eligible)
    lessons = add_examples(build_lessons(eligible), examples)
    words = add_former_readings([lesson_word(word, meanings, exported) for word in eligible], corrections or [])
    lessons_by_pair = {(new["character"], new["pinyin"]): lesson["number"] for lesson in lessons for new in lesson["new"]}
    taught_characters = list(dict.fromkeys(character for character, _ in lessons_by_pair))
    lesson_characters = [lesson_character(characters[name], lessons_by_pair, meanings, exported) for name in taught_characters if name in characters]
    lesson_characters = add_sound_hints(lesson_characters, components or {}, characters)
    lesson_characters = add_lookalikes(lesson_characters, components or {}, lookalikes or [])
    problems = mvp_problems(lessons, words, lesson_characters, exported, settings)
    problems += meaning_problems(meanings, exported, characters)
    problems += correction_problems(corrections or [], exported, characters, spoken or [])
    in_top = [word for word in ranked if word["frequency_rank"] <= settings.top]
    counts = {
        "lessons": len(lessons),
        "readings_taught": len(lessons_by_pair),
        "lesson_words": len(words),
        "eligible_words": len(eligible),
        "unlocked_words": sum(len(lesson["unlocks"]) for lesson in lessons),
        "lesson_characters": len(lesson_characters),
        "readings_with_sound_clue": sum("sound" in reading for record in lesson_characters for reading in record["readings"]),
        "characters_with_lookalikes": sum(bool(record["similar"]) for record in lesson_characters),
        "top_words": len(in_top),
        "left_out_by_reason": dict(
            sorted(
                {
                    reason: sum(1 for word in in_top if reasons[word["simplified"]] == reason)
                    for reason in {reasons[word["simplified"]] for word in in_top} - {None}
                }.items()  # type: ignore[arg-type]
            )
        ),
        "top_words_depending_on_g2pw": sum(word["depends_on_g2pw"] for word in in_top),
        "lesson_words_depending_on_g2pw": sum(word["depends_on_g2pw"] for word in words),
    }
    return lessons, words, lesson_characters, counts, problems


def mvp_info(settings: Settings, inputs: dict[str, bytes], counts: dict[str, Any], outputs: dict[str, bytes]) -> dict[str, Any]:
    """The settings, input files' bytes, counts and output files in; mvp_info.json's
    content out. Nothing depends on the clock or on git."""
    return {
        "settings": asdict(settings),
        "inputs": {name: sha256(data) for name, data in sorted(inputs.items())},
        "code_sha256": code_hash([Path(__file__), Path(__file__).with_name("pinyin.py"), Path(__file__).with_name("families.py"), Path(__file__).with_name("lookalikes.py"), Path(__file__).with_name("senses.py")]),
        "outputs": {name: sha256(data) for name, data in outputs.items()},
        "counts": counts,
        "dependency_check": (
            "passed: no word in these files depends on g2pW"
            if settings.exclude_g2pw
            else "off: g2pW-dependent words allowed (--include-g2pw)"
        ),
    }


def main(argv: list[str] | None = None) -> int:
    """Command-line arguments in; exit code out (1 if any check fails: nothing is written)."""
    parser = argparse.ArgumentParser(description="Write the browser app's lesson data from HUIYI's export.")
    parser.add_argument("--input", type=Path, default=OUTPUT_DIR, help="folder with words.json and characters.json (default data/build)")
    parser.add_argument("--output", type=Path, default=MVP_DIR, help="folder to write (default data/build/mvp)")
    parser.add_argument("--include-g2pw", action="store_true", help="allow words whose pronunciation depends on g2pW")
    parser.add_argument("--top", type=int, default=Settings.top, help="use words ranked 1..TOP (default 5000)")
    parser.add_argument("--meanings", type=Path, default=MEANINGS_PATH, help="curated meanings (default curation/meanings.tsv)")
    parser.add_argument("--spoken", type=Path, default=SPOKEN_SENSES_PATH, help="markable senses (default curation/spoken_senses.tsv)")
    parser.add_argument("--corrected", type=Path, default=CORRECTED_READINGS_PATH, help="corrected readings (default curation/corrected_readings.tsv)")
    arguments = parser.parse_args(argv)
    settings = Settings(top=arguments.top, exclude_g2pw=not arguments.include_g2pw)
    inputs = {
        "words.json": (arguments.input / "words.json").read_bytes(),
        "characters.json": (arguments.input / "characters.json").read_bytes(),
        "hanzi_components.json": (arguments.input / "hanzi_components.json").read_bytes(),
        "redirects.json": (arguments.input / "redirects.json").read_bytes(),
        "meanings.tsv": arguments.meanings.read_bytes(),
        "lookalikes.tsv": LOOKALIKES_PATH.read_bytes(),
        "spoken_senses.tsv": arguments.spoken.read_bytes(),
        "corrected_readings.tsv": arguments.corrected.read_bytes(),
    }
    spoken_rows = parse_spoken_senses(inputs["spoken_senses.tsv"].decode("utf-8"))
    lessons, words, characters, counts, problems = build_mvp(
        json.loads(inputs["words.json"]),
        json.loads(inputs["characters.json"]),
        parse_meanings(inputs["meanings.tsv"].decode("utf-8")),
        settings,
        {record["simplified"]: record for record in json.loads(inputs["hanzi_components.json"])},
        parse_lookalikes(inputs["lookalikes.tsv"].decode("utf-8")),
        parse_corrected_readings(inputs["corrected_readings.tsv"].decode("utf-8")),
        spoken_rows,
    )
    lesson_words = to_json(words)
    spoken, spoken_problems = spoken_senses_pack(
        spoken_rows, lessons, words, sha256(lesson_words)
    )
    problems += spoken_problems
    if problems:
        for problem in problems:
            print(f"error  {problem}")
        print(f"{len(problems)} problems: nothing written")
        return 1
    outputs = {
        "lessons.json": to_json(lessons),
        "lesson_words.json": lesson_words,
        "lesson_characters.json": to_json(characters),
        "redirects.json": to_json(lesson_redirects(json.loads(inputs["redirects.json"]), words)),  # type: ignore[arg-type]
        "spoken_senses.json": to_json(spoken),
    }
    outputs["mvp_info.json"] = (json.dumps(mvp_info(settings, inputs, counts, outputs), ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    write_outputs(outputs, arguments.output)
    print(json.dumps(counts, ensure_ascii=False, indent=2))
    print(f"ok    wrote {', '.join(outputs)} to {arguments.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
