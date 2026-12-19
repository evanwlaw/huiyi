"""Merge step 5: write the learner-facing JSON and a build report.

Runs steps 1-4 in memory and writes, to one folder (data/build by default):

  words.json              every visible word (not excluded), vocabulary order
  characters.json         one record per character, without Make Me a Hanzi fields
  hanzi_components.json   decomposition, radical and etymology (Make Me a Hanzi)
  redirects.json          {spelling: standard form}, hidden misspellings included
  build_info.json         inputs (with SHA-256 hashes), fields and their sources
  build_report.txt        the checks below, counts and known gaps

The license and notice files already in data/build (LICENSE, GPL-3.0.txt,
LGPL-3.0.txt, MIT-hsk30.txt, Unicode-License-v3.txt) are copied when writing
anywhere else. Keeping Make Me a Hanzi's fields in their own file makes them
identifiable; it doesn't by itself establish license compliance (see
docs/data-design.md, "Step 5 export checks").

Output is deterministic: the same inputs and code give byte-identical files.
build_info.json records hashes of the inputs and of the pipeline code, never
the time of the build or the state of git.

What the export adds to the internal records:

  default_reading         the reading taught by default. A one-character word
                          follows its character's teaching order (还 hai2, not
                          the surname Huan2 CC-CEDICT lists first); other words
                          take their first reading. Which reading a sentence
                          needs is decided in
                          context by the app, not here.
  pronunciation_exercise  none, in a sentence, or standalone (learning_use.py)
  reference_kind          the curated kind of a reference word (proper name,
                          dictionary word, spelling variant, slang), for its label
  depends_on_g2pw         True where the reading's status rests on g2pW's
                          prediction: sources g2pw, consensus (agreement with
                          g2pW) and shenyin-1985 (a table ruling that matched
                          one of two candidates, one of them g2pW's)

A "dictionary word" (的的, 时会) exports no frequency rank, rate or
traditional frequency: its corpus count belongs to the string, mostly pieces
of other words, not to the dictionary sense.

Run: python -m pipeline.build [--output DIR]
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import shutil
import sys
from pathlib import Path
from typing import Any, TypedDict

from pipeline.characters import (
    CharacterReading,
    CharacterRecord,
    CharacterWord,
    Etymology,
    build_characters,
    character_problems,
    unmatched_words,
)
from pipeline.download import RAW_DIR, save_atomic, sha256_hex as sha256
from pipeline.learning_use import (
    ExerciseUse,
    LearningRow,
    parse_learning_uses,
    pronunciation_exercise,
    spelling_redirects,
)
from pipeline.merge import (
    LearningUse,
    PronunciationSource,
    PronunciationStatus,
    TraditionalFrequency,
    WordReading,
    WordRecord,
    unique_in_order,
)
from pipeline.parse_cedict import parse_cedict
from pipeline.parse_hsk import parse_hsk_characters
from pipeline.parse_mmah import parse_mmah
from pipeline.parse_unihan import parse_unihan
from pipeline.senses import is_bound_entry
from pipeline.resolve_pronunciations import (
    CORRECTIONS_PATH,
    LEARNING_PATH,
    REPOSITORY,
    settle_words,
    unmapped_readings,
)

OUTPUT_DIR = REPOSITORY / "data" / "build"
PIPELINE_DIR = REPOSITORY / "pipeline"
# Written by hand, kept in data/build; copied when building anywhere else.
LICENSE_FILES = ("LICENSE", "GPL-3.0.txt", "LGPL-3.0.txt", "MIT-hsk30.txt", "Unicode-License-v3.txt")
# Kinds whose corpus frequency belongs to the string, not to the word's sense.
WITHHELD_FREQUENCY_KINDS = {"dictionary word"}
G2PW_SOURCES = {"g2pw", "consensus", "shenyin-1985"}
# The app's default "Common words" settings, used only to check the export.
COMMON_WORD_CUTOFF = 5_000
COMMON_WORD_CAP = 20
# Spoken tone changes that must never be stored (一段 yi2, 不对 bu2).
CHANGED_TONES = {"一": {"yi2", "yi4"}, "不": {"bu2"}}

# Which sources each exported field comes from (ids as in data/raw/sources.json;
# "curation" is HUIYI's hand-made files in curation/; "derived" is computed
# by the pipeline from the other fields).
FIELD_SOURCES: dict[str, dict[str, list[str]]] = {
    "words.json": {
        "simplified": ["shiberu-simplified", "hsk30-words"],
        "traditional, readings.traditional, readings.definitions, readings.is_surname, in_dictionary": ["cc-cedict"],
        "readings.pinyin": ["cc-cedict", "unihan-readings", "g2pw-readings", "shenyin-1985", "curation"],
        "readings.character_readings": ["cc-cedict", "unihan-readings"],
        "pronunciation_status, pronunciation_source, depends_on_g2pw": ["derived"],
        "default_reading": ["cc-cedict", "unihan-readings", "shiberu-simplified"],
        "frequency_rank, per_million": ["shiberu-simplified"],
        "traditional_frequency": ["shiberu-traditional"],
        "hsk_level": ["hsk30-words"],
        "learning_use, standard_form, reference_kind": ["curation"],
        "pronunciation_exercise": ["derived"],
    },
    "characters.json": {
        "simplified": ["shiberu-simplified", "hsk30-characters"],
        "traditional, readings.definitions, readings.is_surname": ["cc-cedict"],
        "readings.pinyin": ["cc-cedict", "unihan-readings"],
        "readings order": ["unihan-readings", "shiberu-simplified"],
        "readings.first_word, words": ["derived from words.json"],
        "frequency_rank, estimated_per_million": ["shiberu-simplified"],
        "hsk_level, handwriting": ["hsk30-characters"],
    },
    "hanzi_components.json": {
        "decomposition, radical, etymology": ["makemeahanzi-dictionary"],
    },
    "redirects.json": {
        "spelling, standard form": ["curation", "shiberu-simplified"],
    },
}
LICENSE_NOTE = (
    "LICENSE in this folder gives each source's license, credit and changes. "
    "The files are split so Make Me a Hanzi data (hanzi_components.json, LGPL-3.0-or-later) "
    "stays identifiable; that split does not by itself establish compliance. "
    "Unresolved before public release: whether CC BY-SA 4.0 covers the combined database, "
    "and the terms of g2pW's training data (see LICENSE, section 7)."
)


class ExportWord(TypedDict):
    simplified: str
    traditional: list[str]
    readings: list[WordReading]
    default_reading: str | None
    frequency_rank: int | None
    per_million: float | None
    traditional_frequency: list[TraditionalFrequency]
    hsk_level: int | None
    in_dictionary: bool
    pronunciation_status: PronunciationStatus
    pronunciation_source: PronunciationSource | None
    depends_on_g2pw: bool
    learning_use: LearningUse
    reference_kind: str | None
    standard_form: str | None
    pronunciation_exercise: ExerciseUse


class ExportCharacter(TypedDict):
    simplified: str
    traditional: list[str]
    frequency_rank: int | None
    estimated_per_million: float | None
    hsk_level: int | None
    handwriting: str | None
    readings: list[CharacterReading]
    words: list[CharacterWord]


class Components(TypedDict):
    simplified: str
    decomposition: str | None
    radical: str | None
    etymology: Etymology | None


# --- records ------------------------------------------------------------


def default_reading(word: WordRecord, character: CharacterRecord | None) -> str | None:
    """A word and, for a one-character word, its character record in; the pinyin
    taught by default out (None if the word has no reading).

    还 (Huan2, hai2, huan2) with 还's teaching order hai2, huan2 -> "hai2": the
    first character reading the word has, spelled as the word spells it
    (lower case preferred), skipping a reading whose entries are all bound
    (似 alone is si4 "to seem", not shi4 "used in 似的"). A hand-checked word
    (curation/pronunciations.tsv) keeps its checked order instead. Longer words: their first reading, except that a
    capitalized proper-name reading gives way to a common-word reading with the
    same syllables (苹果: Ping2 guo3 "Apple (American tech company)" and
    ping2 guo3 "apple" -> "ping2 guo3"). The proper-name reading stays in the
    word's readings.
    """
    if not word["readings"]:
        return None
    if len(word["simplified"]) == 1 and character is not None and word["pronunciation_status"] != "verified":
        # Each character reading the word has, in teaching order, spelled as
        # the word spells it, and whether all of its entries are bound.
        choices: list[tuple[str, bool]] = []
        for reading in character["readings"]:
            entries = [each for each in word["readings"] if each["pinyin"].lower() == reading["pinyin"]]
            if entries:
                spellings = [each["pinyin"] for each in entries]
                spelling = reading["pinyin"] if reading["pinyin"] in spellings else spellings[0]
                choices.append((spelling, all(is_bound_entry(each) for each in entries)))
        if choices:
            return next((spelling for spelling, bound in choices if not bound), choices[0][0])
    first = word["readings"][0]["pinyin"]
    if first != first.lower() and any(reading["pinyin"] == first.lower() for reading in word["readings"]):
        return first.lower()
    return first


def export_word(word: WordRecord, row: LearningRow | None, character: CharacterRecord | None) -> ExportWord:
    """A settled word, its learning-use row (None if unlisted) and, for a
    one-character word, its character record in; its exported record out."""
    withheld = row is not None and row["kind"] in WITHHELD_FREQUENCY_KINDS
    return {
        "simplified": word["simplified"],
        "traditional": word["traditional"],
        "readings": word["readings"],
        "default_reading": default_reading(word, character),
        "frequency_rank": None if withheld else word["frequency_rank"],
        "per_million": None if withheld else word["per_million"],
        "traditional_frequency": [] if withheld else word["traditional_frequency"],
        "hsk_level": word["hsk_level"],
        "in_dictionary": word["in_dictionary"],
        "pronunciation_status": word["pronunciation_status"],
        "pronunciation_source": word["pronunciation_source"],
        "depends_on_g2pw": word["pronunciation_source"] in G2PW_SOURCES,
        "learning_use": word["learning_use"],
        "reference_kind": row["kind"] if row is not None and word["learning_use"] == "reference" else None,
        "standard_form": word["standard_form"],
        "pronunciation_exercise": pronunciation_exercise(word),
    }


def export_words(
    words: list[WordRecord], rows: dict[str, LearningRow], characters: list[CharacterRecord]
) -> list[ExportWord]:
    """Settled words, learning-use rows and character records in; exported records
    of the visible (not excluded) words out, in vocabulary order."""
    by_character = {record["simplified"]: record for record in characters}
    return [
        export_word(word, rows.get(word["simplified"]), by_character.get(word["simplified"]))
        for word in words
        if word["learning_use"] != "excluded"
    ]


def export_character(record: CharacterRecord) -> ExportCharacter:
    """A character record in, the record without Make Me a Hanzi's fields out."""
    return {
        "simplified": record["simplified"],
        "traditional": record["traditional"],
        "frequency_rank": record["frequency_rank"],
        "estimated_per_million": record["estimated_per_million"],
        "hsk_level": record["hsk_level"],
        "handwriting": record["handwriting"],
        "readings": record["readings"],
        "words": record["words"],
    }


def components(characters: list[CharacterRecord]) -> list[Components]:
    """Character records in; Make Me a Hanzi's fields for each character that has any out."""
    return [
        {
            "simplified": record["simplified"],
            "decomposition": record["decomposition"],
            "radical": record["radical"],
            "etymology": record["etymology"],
        }
        for record in characters
        if record["decomposition"] is not None or record["radical"] is not None or record["etymology"] is not None
    ]


def common_words(record: ExportCharacter, words: dict[str, ExportWord]) -> list[str]:
    """A character and the exported words in; what the app's default "Common words"
    shows out: up to COMMON_WORD_CAP non-reference words ranked within
    COMMON_WORD_CUTOFF, by rank; if none qualify, the first non-reference word.
    Used to check the export; the app owns the real setting.
    """
    listed = unique_in_order(entry["word"] for entry in record["words"])
    eligible = [word for word in listed if words[word]["learning_use"] != "reference"]
    ranked = [
        word
        for word in eligible
        if words[word]["frequency_rank"] is not None and words[word]["frequency_rank"] <= COMMON_WORD_CUTOFF  # type: ignore[operator]
    ]
    ranked.sort(key=lambda word: words[word]["frequency_rank"])  # type: ignore[arg-type, return-value]
    return ranked[:COMMON_WORD_CAP] or eligible[:1]


# --- checks -------------------------------------------------------------


def export_problems(
    words: list[ExportWord],
    characters: list[ExportCharacter],
    redirects: dict[str, str],
    vocabulary: set[str],
) -> list[str]:
    """The exported data and every word in the vocabulary (excluded ones too) in;
    one message per broken rule out. Any message fails the build.

    Checks the acceptance rules in docs/data-design.md: excluded words appear
    nowhere but their redirects stay; contextual words are practiced only in a
    sentence; unverified and reference words are never graded; misleading
    frequencies are withheld; reference words never reach Common words;
    default readings are real readings; 一 and 不 keep dictionary tones.
    """
    by_word = {word["simplified"]: word for word in words}
    problems: list[str] = []
    for spelling, target in redirects.items():
        if spelling not in vocabulary:
            problems.append(f"redirect {spelling}: not in the vocabulary")
        if target not in by_word:
            problems.append(f"redirect {spelling} -> {target}: target not exported")
    for word in words:
        name, exercise = word["simplified"], word["pronunciation_exercise"]
        if word["learning_use"] == "excluded":
            problems.append(f"{name}: excluded word exported")
        if word["learning_use"] == "contextual" and exercise == "standalone":
            problems.append(f"{name}: contextual word practiced alone")
        if (word["learning_use"] == "reference" or word["pronunciation_status"] == "unverified") and exercise != "none":
            problems.append(f"{name}: graded although {word['learning_use']}, {word['pronunciation_status']}")
        if word["reference_kind"] in WITHHELD_FREQUENCY_KINDS and (
            word["frequency_rank"] is not None or word["per_million"] is not None or word["traditional_frequency"]
        ):
            problems.append(f"{name}: misleading frequency exported")
        if word["readings"] and word["default_reading"] not in {reading["pinyin"] for reading in word["readings"]}:
            problems.append(f"{name}: default reading {word['default_reading']} is not one of its readings")
        for reading in word["readings"]:
            for character, syllable in zip(name, reading["pinyin"].split()):
                if syllable.lower() in CHANGED_TONES.get(character, set()):
                    problems.append(f"{name}: stores the spoken tone {character} {syllable}")
    for record in characters:
        for entry in record["words"]:
            if entry["word"] not in by_word:
                problems.append(f"{record['simplified']}: lists {entry['word']}, which is not exported")
        if all(entry["word"] in by_word for entry in record["words"]):
            for word in common_words(record, by_word):
                if by_word[word]["learning_use"] == "reference":
                    problems.append(f"{record['simplified']}: reference word {word} in Common words")
    return problems


# --- files --------------------------------------------------------------


def to_json(records: Any) -> bytes:
    """Records (a list or a dict) in; UTF-8 JSON out, one record per line, so
    files diff line by line. Key order is kept as built: deterministic."""
    dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))  # noqa: E731
    if isinstance(records, dict):
        lines = [f"{dump(key)}:{dump(value)}" for key, value in records.items()]
        return ("{\n" + ",\n".join(lines) + "\n}\n").encode("utf-8")
    return ("[\n" + ",\n".join(dump(record) for record in records) + "\n]\n").encode("utf-8")


def code_hash(files: list[Path]) -> str:
    """Source files in; one SHA-256 over their names and contents (sorted by name) out."""
    digest = hashlib.sha256()
    for path in sorted(files, key=lambda path: path.name):
        digest.update(path.name.encode("utf-8") + b"\0" + path.read_bytes() + b"\0")
    return digest.hexdigest()


def build_info(
    manifest: dict[str, Any],
    curation: dict[str, bytes],
    pipeline_hash: str,
    words: list[ExportWord],
    outputs: dict[str, bytes],
) -> dict[str, Any]:
    """The download manifest (data/raw/sources.json), the curation files' bytes, the
    pipeline code hash, the exported words and the output files in; build_info.json's
    content out. Nothing depends on the clock or on git.
    """
    sources = collections.Counter(str(word["pronunciation_source"]) for word in words)
    return {
        "inputs": {
            "sources": manifest,
            "curation": {name: sha256(data) for name, data in sorted(curation.items())},
            "pipeline_sha256": pipeline_hash,
        },
        "outputs": {name: sha256(data) for name, data in outputs.items()},
        "fields": FIELD_SOURCES,
        "pronunciation_sources": dict(sorted(sources.items())),
        "words_depending_on_g2pw": sum(word["depends_on_g2pw"] for word in words),
        "license": LICENSE_NOTE,
    }


def report(
    words: list[ExportWord],
    characters: list[ExportCharacter],
    redirects: dict[str, str],
    warnings: list[str],
) -> str:
    """The export and the known gaps in, build_report.txt's text out (no problems:
    a build with problems writes nothing)."""
    uses = collections.Counter(word["learning_use"] for word in words)
    exercises = collections.Counter(word["pronunciation_exercise"] for word in words)
    withheld = [word["simplified"] for word in words if word["reference_kind"] in WITHHELD_FREQUENCY_KINDS]
    lines = [
        "HUIYI build report",
        "",
        f"words.json       {len(words):,} visible words",
        "                 " + ", ".join(f"{use} {count:,}" for use, count in sorted(uses.items())),
        "                 exercises: " + ", ".join(f"{use} {count:,}" for use, count in sorted(exercises.items())),
        f"                 frequency withheld: {', '.join(withheld)}",
        f"                 readings depending on g2pW: {sum(word['depends_on_g2pw'] for word in words):,}",
        f"characters.json  {len(characters):,} characters",
        f"redirects.json   {len(redirects):,} spellings",
        "",
        "All checks passed (pipeline/build.py, export_problems).",
        "",
        f"Known gaps ({len(warnings)}):",
        *(f"  {warning}" for warning in warnings),
    ]
    return "\n".join(lines) + "\n"


# --- run ----------------------------------------------------------------


def build(
    raw_dir: Path = RAW_DIR,
    corrections_path: Path = CORRECTIONS_PATH,
    learning_path: Path = LEARNING_PATH,
) -> tuple[dict[str, bytes], list[str]]:
    """The raw folder and curation files in; ({file name: bytes}, problems) out.
    Writes nothing."""

    def read(name: str) -> str:
        return (raw_dir / name).read_text("utf-8")

    cedict = parse_cedict(read("cedict_ts.u8"))
    unihan = parse_unihan(read("unihan_readings.txt"))
    settled, _ = settle_words(raw_dir, corrections_path, learning_path, cedict, unihan)
    rows = parse_learning_uses(learning_path.read_text("utf-8"))
    characters = build_characters(
        settled,
        cedict,
        parse_mmah(read("makemeahanzi_dictionary.txt")),
        parse_hsk_characters(read("hsk30_charlist.txt")),
        unihan,
    )
    words = export_words(settled, rows, characters)
    exported_characters = [export_character(record) for record in characters]
    redirects = spelling_redirects(settled)

    problems = character_problems(characters, settled) + export_problems(
        words, exported_characters, redirects, {word["simplified"] for word in settled}
    )
    warnings = unmatched_words(characters) + [
        f"not on its character's page: {message}" for message in unmapped_readings(settled)
    ]
    outputs = {
        "words.json": to_json(words),
        "characters.json": to_json(exported_characters),
        "hanzi_components.json": to_json(components(characters)),
        "redirects.json": to_json(redirects),
    }
    outputs["build_report.txt"] = report(words, exported_characters, redirects, warnings).encode("utf-8")
    info = build_info(
        json.loads(read("sources.json")),
        {path.name: path.read_bytes() for path in (corrections_path, learning_path)},
        code_hash(list(PIPELINE_DIR.glob("*.py"))),
        words,
        outputs,
    )
    outputs["build_info.json"] = (json.dumps(info, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    return outputs, problems


def write_outputs(outputs: dict[str, bytes], output_dir: Path, license_dir: Path = OUTPUT_DIR) -> None:
    """Built files and a folder in; the files written there (atomically), with the
    license files copied from license_dir if it is a different folder."""
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, data in outputs.items():
        save_atomic(data, output_dir / name)
    if output_dir.resolve() != license_dir.resolve():
        for name in LICENSE_FILES:
            shutil.copyfile(license_dir / name, output_dir / name)


def main(argv: list[str] | None = None) -> int:
    """Command-line arguments in; exit code out (1 if any check fails: nothing is written)."""
    parser = argparse.ArgumentParser(description="Write HUIYI's learner-facing JSON.")
    parser.add_argument("--output", type=Path, default=OUTPUT_DIR, help="folder to write (default data/build)")
    arguments = parser.parse_args(argv)
    outputs, problems = build()
    if problems:
        for problem in problems:
            print(f"error  {problem}")
        print(f"{len(problems)} problems: nothing written")
        return 1
    write_outputs(outputs, arguments.output)
    print(outputs["build_report.txt"].decode("utf-8"), end="")
    print(f"ok    wrote {', '.join(outputs)} to {arguments.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
