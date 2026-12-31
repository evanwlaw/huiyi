"""Tests for pipeline/mvp.py, on real export records (tests/fixtures/mvp_export.json)."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from pipeline.mvp import (
    CORRECTED_HEADER,
    CORRECTED_READINGS_PATH,
    MEANINGS_PATH,
    SPOKEN_HEADER,
    Settings,
    build_mvp,
    clean_definition,
    character_meaning,
    correction_problems,
    g2pw_problems,
    ineligible_reason,
    main,
    mvp_problems,
    parse_corrected_readings,
    parse_meanings,
    reading_pairs,
    short_meaning,
    taught_entries,
    usage_tags,
    word_meaning,
)

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "mvp_export.json").read_text("utf-8"))
WORDS: list[dict] = FIXTURE["words"]
CHARACTERS: list[dict] = FIXTURE["characters"]
BY_WORD = {word["simplified"]: word for word in WORDS}
BY_CHARACTER = {record["simplified"]: record for record in CHARACTERS}
MEANINGS = parse_meanings(MEANINGS_PATH.read_text("utf-8"))
# The curated rows for words in the fixture: the others name words it doesn't have.
FIXTURE_MEANINGS_TEXT = "".join(
    line
    for line in MEANINGS_PATH.read_text("utf-8").splitlines(keepends=True)
    if line.startswith(("#", "word\t")) or line.split("\t")[0] in BY_WORD
)
FIXTURE_MEANINGS = parse_meanings(FIXTURE_MEANINGS_TEXT)
MERGED = {
    word["simplified"]: word
    for word in json.loads((Path(__file__).parent / "fixtures" / "merged_entries.json").read_text("utf-8"))["words"]
}


def built(words: list[dict] = WORDS, settings: Settings = Settings()) -> tuple:
    return build_mvp(words, CHARACTERS, FIXTURE_MEANINGS, settings)


def lessons_by_word(words: list[dict] = WORDS, settings: Settings = Settings()) -> dict[str, dict]:
    return {lesson["word"]: lesson for lesson in built(words, settings)[0]}


# --- meanings -----------------------------------------------------------


def test_parse_meanings_reads_the_curated_file() -> None:
    assert MEANINGS[("的", "de5")]["meaning"].startswith("particle marking possession or description")
    assert MEANINGS[("后", "hou4")] == {"meaning": "after; behind; later", "traditional": "後"}
    assert MEANINGS[("在", "zai4")]["traditional"] == ""


@pytest.mark.parametrize(
    "text",
    [
        "word\tpinyin\tmeaning\tsource\n的\tde5\tx\ty\n",  # old header, no traditional column
        "word\tpinyin\ttraditional\tmeaning\tsource\n的\tde5\tx\ty\n",  # missing column
        "word\tpinyin\ttraditional\tmeaning\tsource\n的\tde5\t\tx\t\n",  # no source
        "word\tpinyin\ttraditional\tmeaning\tsource\n的\tde5\t\tx\ty\n的\tde5\t\tz\ty\n",  # twice
    ],
)
def test_parse_meanings_rejects_malformed_rows(text: str) -> None:
    with pytest.raises(ValueError):
        parse_meanings(text)


@pytest.mark.parametrize(
    ("definition", "cleaned"),
    [
        ("you (informal, as opposed to courteous 您[nin2])", "you"),
        ("to be (followed by substantives only)", "to be"),
        ("(completed action marker)", "completed action marker"),  # nothing would remain
        ("(joining two nouns) and; together with; with (Taiwan pr. [han4])", "and; together with; with"),
        ("bank", "bank"),
    ],
)
def test_clean_definition(definition: str, cleaned: str) -> None:
    assert clean_definition(definition) == cleaned


def test_short_meaning_skips_notes() -> None:
    assert short_meaning(["old variant of 和[he2]", "harmony"]) == "harmony"
    assert short_meaning(["CL:個|个[ge4]"]) == "CL:个"  # only notes: keep one rather than nothing, references simplified
    assert short_meaning([]) == ""


def test_usage_tags() -> None:
    assert usage_tags("(literary) to give") == {"literary"}
    assert usage_tags("(Tw, coll.) x (y)") == {"tw", "coll.", "y"}


@pytest.mark.parametrize(
    ("definitions", "meaning"),
    [
        (["(literary) particle having functions similar to 啊", "also; too"], "also; too"),  # marginal sense skipped
        (["(literary) to call out"], "to call out"),  # only marginal senses: kept
        (["moon", "month", "monthly"], "moon; month"),  # 月: a very short first sense gets the next
        (["to go", "to go to (a place)"], "to go"),  # 去: the next sense repeats the first
        (["to come", "(used as a substitute for a more specific verb)"], "to come"),  # 来: only a note follows
        (["to think (about)", "to think of; to devise"], "to think"),
        (["to speak; to talk; to say", "to explain"], "to speak; to talk; to say"),  # long enough alone
        (["can", "to be able to", "might possibly"], "can; to be able to"),  # 能
    ],
)
def test_short_meaning_rule(definitions: list[str], meaning: str) -> None:
    assert short_meaning(definitions) == meaning


def test_short_meaning_on_real_entries() -> None:
    assert word_meaning(MERGED["月"], {}) == "moon; month"
    assert word_meaning(MERGED["去"], {}) == "to go"
    assert word_meaning(MERGED["来"], {}) == "to come"


# --- words --------------------------------------------------------------


def test_taught_entries_put_the_common_meaning_first() -> None:
    """和 he2: CC-CEDICT lists 咊 "old variant" and the surname before "and"."""
    first = taught_entries(BY_WORD["和"])[0]
    assert first["traditional"] == "和" and first["definitions"][0].startswith("(joining two nouns) and")


def test_entries_whose_first_sense_is_a_note_or_onomatopoeia_come_last() -> None:
    """家: 傢 "used in 傢伙" is listed before 家 "home"; 当: 噹 "(onom.) dong" before 當 "to be"."""
    assert taught_entries(MERGED["家"])[0]["traditional"] == "家"
    assert taught_entries(MERGED["当"])[0]["traditional"] == "當"


def test_a_meaning_that_only_points_to_another_word_takes_that_words_meaning() -> None:
    """广州 is only "see 廣州市|广州市[...]"; 诶 ei1 only "variant of 欸[ei1]"."""
    assert word_meaning(MERGED["广州"], {}, MERGED) == "Guangzhou, sub-provincial city and capital of Guangdong Province 广东省"
    assert word_meaning(MERGED["诶"], {}, MERGED) == "hey"
    assert word_meaning(MERGED["广州"], {}).startswith("see ")  # without the other words, the note is shown


def test_a_curated_traditional_form_chooses_the_entry() -> None:
    """后 hou4: CC-CEDICT lists 后 "empress" before 後 "after"; only curation can tell them apart."""
    assert taught_entries(MERGED["后"])[0]["traditional"] == "后"
    assert taught_entries(MERGED["后"], "後")[0]["traditional"] == "後"
    assert word_meaning(MERGED["后"], MEANINGS) == "after; behind; later"


def test_reading_pairs_are_specific_to_the_word() -> None:
    """不了 uses 了 le5; 了解 uses 了 liao3."""
    assert reading_pairs(BY_WORD["不了"]) == [("不", "bu4"), ("了", "le5")]
    assert reading_pairs(BY_WORD["了解"]) == [("了", "liao3"), ("解", "jie3")]


def test_ineligible_reasons() -> None:
    assert ineligible_reason(BY_WORD["很多"], Settings()) == "not in CC-CEDICT"
    assert ineligible_reason(BY_WORD["一"], Settings()) == "not in the top words"  # Shiberu has no rank for 一
    assert ineligible_reason(BY_WORD["苹果"], Settings(top=1000)) == "not in the top words"
    assert ineligible_reason(BY_WORD["苹果"], Settings()) is None
    flagged = {**BY_WORD["苹果"], "depends_on_g2pw": True}
    assert ineligible_reason(flagged, Settings()) == "depends on g2pW"
    assert ineligible_reason(flagged, Settings(exclude_g2pw=False)) is None


# --- lessons ------------------------------------------------------------


def test_lessons_follow_frequency_and_teach_each_reading_once() -> None:
    lessons = built()[0]
    assert [lesson["word"] for lesson in lessons[:5]] == ["的", "了", "是", "在", "不"]
    taught = [(new["character"], new["pinyin"]) for lesson in lessons for new in lesson["new"]]
    assert len(taught) == len(set(taught))


def test_unlocks_use_specific_readings() -> None:
    """不了 (了 le5) unlocks with 不; 了解 needs 了 liao3, so it is a lesson of its own."""
    lessons = lessons_by_word()
    assert lessons["不"]["unlocks"] == ["不是", "是不是", "不了"]
    assert {(new["character"], new["pinyin"]) for new in lessons["了解"]["new"]} == {("了", "liao3"), ("解", "jie3")}
    assert all("了解" not in lesson["unlocks"] for lesson in lessons.values())


def test_a_lesson_can_teach_two_readings_and_unlock_words_needing_earlier_lessons() -> None:
    """一个 teaches 一 yi1 and 个 ge4; 这个 also needs 这 (taught earlier), so 一个 unlocks it."""
    lesson = lessons_by_word()["一个"]
    assert lesson["new"] == [{"character": "一", "pinyin": "yi1"}, {"character": "个", "pinyin": "ge4"}]
    assert lesson["unlocks"] == ["这个", "个", "个人"]


def test_say_it_in_lists_other_words_with_the_same_reading() -> None:
    lessons = lessons_by_word()
    assert lessons["的"]["say_it_in"] == [{"character": "的", "pinyin": "de5", "words": ["真的"]}]
    assert lessons["进行"]["say_it_in"][1] == {"character": "行", "pinyin": "xing2", "words": []}  # 进行 itself is excluded


# --- records ------------------------------------------------------------


def test_lesson_word_teaches_the_common_word_and_keeps_proper_names_for_browsing() -> None:
    words = {word["simplified"]: word for word in built()[1]}
    apple = words["苹果"]
    assert (apple["pinyin"], apple["display"], apple["meaning"], apple["traditional"]) == (
        "ping2 guo3",
        "píng guǒ",
        "apple",
        "蘋果",
    )
    assert [(entry["pinyin"], entry["proper_name"]) for entry in apple["entries"]] == [
        ("Ping2 guo3", True),
        ("ping2 guo3", False),
    ]
    assert apple["entries"][0]["definitions"] == ["Apple (American tech company)"]


def test_lesson_word_display_shows_spoken_tones_but_stores_dictionary_tones() -> None:
    words = {word["simplified"]: word for word in built()[1]}
    assert (words["不是"]["pinyin"], words["不是"]["display"]) == ("bu4 shi4", "bú shì")
    assert (words["一个"]["pinyin"], words["一个"]["display"]) == ("yi1 ge5", "yí ge")
    assert words["和"]["traditional"] == ""  # same as simplified: no line on the card


def test_curated_meaning_applies_to_word_and_character_reading() -> None:
    _, words, characters, _, _ = built()
    的_word = next(word for word in words if word["simplified"] == "的")
    的_reading = next(reading for record in characters if record["simplified"] == "的" for reading in record["readings"] if reading["pinyin"] == "de5")
    assert 的_word["meaning"] == 的_reading["meaning"] == MEANINGS[("的", "de5")]["meaning"]
    assert 的_reading["lesson"] == 1


# --- checks -------------------------------------------------------------


def test_real_records_pass_every_check() -> None:
    assert built()[4] == []


def test_g2pw_setting_and_check() -> None:
    """With g2pW excluded, a g2pW-dependent word is left out, and the check
    catches one that gets in anyway; --include-g2pw lets it in."""
    flagged = [{**word, "depends_on_g2pw": word["simplified"] == "苹果"} for word in WORDS]
    excluded = built(flagged)
    assert "苹果" not in {word["simplified"] for word in excluded[1]}
    assert excluded[3]["left_out_by_reason"]["depends on g2pW"] == 1
    included = built(flagged, Settings(exclude_g2pw=False))
    assert "苹果" in {word["simplified"] for word in included[1]} and included[4] == []
    problems = g2pw_problems(included[1], Settings())
    assert problems == ["苹果: depends on g2pW but g2pW is excluded"]
    assert problems[0] in mvp_problems(included[0], included[1], included[2], {w["simplified"]: w for w in flagged}, Settings())


def test_checks_catch_a_misplaced_unlock_and_a_proper_name_reading() -> None:
    lessons, words, characters, _, _ = built()
    exported = {word["simplified"]: word for word in WORDS}
    broken = copy.deepcopy(lessons)
    broken[0]["unlocks"].append("不是")  # 不是 isn't readable after lesson 1
    assert "lesson 1: 不是 isn't unlocked exactly here" in mvp_problems(broken, words, characters, exported, Settings())
    renamed = [{**word, "pinyin": "Ping2 guo3"} if word["simplified"] == "苹果" else word for word in words]
    assert "苹果: teaches the proper name Ping2 guo3 over a common word" in mvp_problems(
        lessons, renamed, characters, exported, Settings()
    )


def test_main_writes_reproducible_files(tmp_path: Path) -> None:
    source = tmp_path / "export"
    source.mkdir()
    (source / "words.json").write_text(json.dumps(WORDS, ensure_ascii=False), "utf-8")
    (source / "characters.json").write_text(json.dumps(CHARACTERS, ensure_ascii=False), "utf-8")
    (source / "meanings.tsv").write_text(FIXTURE_MEANINGS_TEXT, "utf-8")
    components = [{"simplified": "们", "decomposition": "⿰亻门", "radical": "亻", "etymology": {"type": "pictophonetic", "phonetic": "门", "semantic": "亻", "hint": "people"}}]
    (source / "hanzi_components.json").write_text(json.dumps(components, ensure_ascii=False), "utf-8")
    (source / "redirects.json").write_text(json.dumps({"甚么": "什么", "銀行": "银行"}, ensure_ascii=False), "utf-8")
    # The curated spoken senses name real lesson words; the fixture has none of them.
    (source / "spoken.tsv").write_text("\t".join(SPOKEN_HEADER) + "\n", "utf-8")
    (source / "corrected.tsv").write_text("\t".join(CORRECTED_HEADER) + "\n了解\tliao3 jie2\tliao3 jie3\ttest\n", "utf-8")
    for run in ("first", "second"):
        assert main(["--input", str(source), "--output", str(tmp_path / run), "--meanings", str(source / "meanings.tsv"),
                     "--spoken", str(source / "spoken.tsv"), "--corrected", str(source / "corrected.tsv")]) == 0
    for name in ("lessons.json", "lesson_words.json", "lesson_characters.json", "spoken_senses.json", "mvp_info.json", "LICENSE"):
        assert (tmp_path / "first" / name).read_bytes() == (tmp_path / "second" / name).read_bytes()
    info = json.loads((tmp_path / "first" / "mvp_info.json").read_text("utf-8"))
    assert info["settings"] == {"top": 5000, "exclude_g2pw": True}
    assert info["counts"]["lesson_words_depending_on_g2pw"] == 0
    assert "hanzi_components.json" in info["inputs"]
    written = json.loads((tmp_path / "first" / "lesson_words.json").read_text("utf-8"))
    assert [(word["simplified"], word["former_readings"]) for word in written if "former_readings" in word] == [("了解", ["liao3 jie2"])]
    redirects = json.loads((tmp_path / "first" / "redirects.json").read_text("utf-8"))
    assert redirects == {"銀行": "银行"}  # 什么 is not a lesson word in the fixture


def test_curated_meaning_must_match_a_real_reading() -> None:
    from pipeline.mvp import meaning_problems

    at = {"meaning": "at", "traditional": ""}
    assert meaning_problems({("在", "zai4"): at}, BY_WORD, BY_CHARACTER) == []
    assert meaning_problems({("在", "zai3"): at}, BY_WORD, BY_CHARACTER) == [
        "meanings.tsv: 在 zai3 matches no reading of a word or character"
    ]
    assert meaning_problems({("后", "hou4"): {"meaning": "after", "traditional": "後"}}, MERGED, {}) == []
    assert meaning_problems({("后", "hou4"): {"meaning": "after", "traditional": "厚"}}, MERGED, {}) == [
        "meanings.tsv: 后 hou4 has no CC-CEDICT entry written 厚"
    ]


@pytest.mark.parametrize(
    ("character", "pinyin", "name", "common", "expected"),
    [
        ("以", "yi3", "abbr. for Israel", "to use", "to use"),
        ("保", "bao3", "Bulgaria", "to defend", "to defend"),
        ("清", "qing1", "Qing dynasty", "clear", "clear"),
        ("商", "shang1", "Shang Dynasty", "commerce", "commerce"),
    ],
)
def test_character_gloss_uses_individual_entries_for_the_requested_reading(
    character: str, pinyin: str, name: str, common: str, expected: str
) -> None:
    def entry(py: str, meaning: str) -> dict:
        return {"pinyin": py, "traditional": character, "is_surname": False, "definitions": [meaning]}

    reading = {"pinyin": pinyin, "definitions": [name, common]}
    word = {"simplified": character, "default_reading": None,
            "readings": [entry(pinyin.capitalize(), name), entry(pinyin, common)]}
    assert character_meaning(character, reading, {}, {character: word}) == expected
    assert word["default_reading"] is None
    word["readings"].pop()
    assert character_meaning(character, reading, {}, {character: word}) == name


def test_reviewed_glosses_and_dictionary_notes() -> None:
    assert short_meaning(["ton (loanword)", "Taiwan pr. [dun4]"]) == "ton"
    assert short_meaning(["used for 師傅|师傅 (in Taiwan)", "master"]) == "master"
    assert "Jiangsu" in MEANINGS[("苏", "su1")]["meaning"]
    assert "Ji River" in MEANINGS[("济", "ji3")]["meaning"]
    assert "should" in MEANINGS[("应", "ying1")]["meaning"]
    assert "none left" in MEANINGS[("没了", "mei2 le5")]["meaning"]
    assert "Do you have" in MEANINGS[("有没有", "you3 mei2 you3")]["meaning"]
    assert character_meaning("钥", {"pinyin": "yao4", "definitions": []}, MEANINGS, {}).startswith("key")


@pytest.mark.parametrize("bad", ["", "  ", "師傅|师傅", "Taiwan pr. [Ying4]", "see 玻璃", "variant of 欸"])
def test_invalid_glosses_stop_export(bad: str) -> None:
    lessons, words, characters, _, _ = built()
    words[0]["meaning"] = bad
    reading = next(r for c in characters for r in c["readings"] if r["lesson"])
    reading["meaning"] = bad
    problems = mvp_problems(lessons, words, characters, BY_WORD, Settings())
    assert sum("unresolved short meaning" in problem for problem in problems) == 2


def test_text_only_export_keeps_entries_and_reading_specific_context() -> None:
    lessons, words, characters, counts, problems = built()
    assert not problems
    assert not any(key.startswith("audio") for record in [*words, counts] for key in record)
    records = {w["simplified"]: w for w in words}
    assert records["了"]["context"] == "吃了"
    assert records["了"]["entries"]
    taught = next(r for c in characters if c["simplified"] == "的" for r in c["readings"] if r["lesson"])
    taught["meaning"] = "wrong sense"
    assert any("meanings disagree" in p for p in mvp_problems(lessons, words, characters, BY_WORD, Settings()))


# --- corrected readings -------------------------------------------------


def correction(word: str, old: str, new: str) -> list[dict]:
    return parse_corrected_readings("\t".join(CORRECTED_HEADER) + f"\n{word}\t{old}\t{new}\ttest\n")


def laopo(second_meaning: str = "(coll.) wife") -> dict:
    """老婆 as exported: one CC-CEDICT entry under both readings."""
    def entry(pinyin: str, meaning: str) -> dict:
        return {"pinyin": pinyin, "traditional": "老婆", "is_surname": False, "definitions": [meaning]}

    return {"老婆": {"default_reading": "lao3 po5", "readings": [entry("lao3 po5", "(coll.) wife"), entry("lao3 po2", second_meaning)]}}


def test_a_correction_joins_two_ways_to_say_one_meaning() -> None:
    assert correction_problems(correction("老婆", "lao3 po2", "lao3 po5"), laopo(), {}, []) == []


@pytest.mark.parametrize(
    ("word", "old", "new", "exported", "reason"),
    [
        ("行", "hang2", "xing2", BY_WORD, "two readings with different meanings"),  # a row, and OK
        ("不是", "bu4 shi5", "bu4 shi4", BY_WORD, "two readings with different meanings"),  # a fault, and is not
        ("老婆", "lao3 po2", "lao3 po5", laopo("old woman"), "two readings with different meanings"),
        ("老婆", "lao3 po5", "lao3 po2", laopo(), "taught as lao3 po5"),  # the wrong way round
        ("为", "wei2", "wei4", {"为": {"default_reading": "wei4", "readings": []}}, "another reading of the character"),
        ("门", "men5", "men2", BY_WORD, "not exported"),
    ],
)
def test_a_correction_never_joins_two_real_readings(word: str, old: str, new: str, exported: dict, reason: str) -> None:
    problems = correction_problems(correction(word, old, new), exported, BY_CHARACTER, [])
    assert len(problems) == 1 and reason in problems[0]


def test_a_correction_is_refused_while_a_markable_sense_uses_the_old_reading() -> None:
    spoken = [{"word": "老婆", "pinyin": "lao3 po2"}]
    assert "still lists" in correction_problems(correction("老婆", "lao3 po2", "lao3 po5"), laopo(), {}, spoken)[0]


def test_build_stops_at_an_unsafe_correction() -> None:
    problems = build_mvp(WORDS, CHARACTERS, FIXTURE_MEANINGS, Settings(), corrections=correction("行", "hang2", "xing2"))[-1]
    assert any("different meanings" in problem for problem in problems)


@pytest.mark.parametrize(
    "rows",
    [
        "老婆\tlao3 po2\tlao3 po5\t",  # no source
        "老婆\tlǎo pó\tlao3 po5\tx",  # tone marks
        "老婆\tlao3 po5\tlao3 po5\tx",  # no change
        "老婆\tlao3 po2\tlao3 po5\tx\n老婆\tlao3 po2\tlao3 po4\tx",  # one old reading, two new ones
    ],
)
def test_parse_corrected_readings_rejects_malformed_rows(rows: str) -> None:
    with pytest.raises(ValueError):
        parse_corrected_readings("\t".join(CORRECTED_HEADER) + "\n" + rows + "\n")


def test_the_readings_taught_before_release_are_listed() -> None:
    # What the app taught until 0e034f5: removing a row would restart these words for anyone who practiced them.
    listed = {(row["word"], row["old"]) for row in parse_corrected_readings(CORRECTED_READINGS_PATH.read_text("utf-8"))}
    assert {("老婆", "lao3 po2"), ("打算", "da3 suan4"), ("队伍", "dui4 wu3")} <= listed
