"""Tests for pipeline/characters.py: real CC-CEDICT lines, Shiberu ranks, HSK and Make Me a Hanzi entries."""

from __future__ import annotations

from pipeline.characters import (
    add_word_readings,
    build_characters,
    character_frequencies,
    character_problems,
    unmatched_words,
    character_words,
    dictionary_readings,
    first_words,
    frequency_ranks,
    order_readings,
    readings_in_word,
    taught_reading,
    words_by_character,
)
from pipeline.learning_use import apply_learning_uses, parse_learning_uses
from pipeline.match_readings import dictionary_character_readings, match_readings
from pipeline.merge import WordRecord, build_words
from pipeline.parse_cedict import parse_cedict
from pipeline.parse_hsk import parse_hsk_characters
from pipeline.parse_mmah import parse_mmah
from pipeline.parse_shiberu import ShiberuWord
from pipeline.parse_unihan import parse_unihan
from pipeline.resolve_pronunciations import apply_correction

# Real CC-CEDICT lines (long definitions shortened).
CEDICT = parse_cedict(
    "了 了 [le5] /(completed action marker)/\n"
    "了 了 [liao3] /to finish/\n"
    "瞭 了 [liao3] /(bound form) clear in one's mind; to understand clearly/\n"
    "們 们 [men5] /plural marker for pronouns, and nouns referring to individuals/\n"
    "門 门 [Men2] /surname Men/\n"
    "門 门 [men2] /gate; door; doorway; gateway; opening (CL:扇[shan4])/\n"
    "行 行 [hang2] /(bound form) row; line/\n"
    "行 行 [heng2] /used in 道行[dao4 heng2]/\n"
    "行 行 [xing2] /(bound form) to walk; to go; to travel/\n"
    "長 长 [chang2] /long/\n"
    "長 长 [zhang3] /chief/head/elder/to grow/\n"
    "的 的 [de5] /of; ~'s (possessive particle)/\n"
    "的 的 [di2] /really and truly/\n"
    "釘 钉 [ding1] /nail/\n"
    "釘 钉 [ding4] /to nail/\n"
    "鑰 钥 [yue4] /key/also pr. [yao4]/\n"
    "為了 为了 [wei4 le5] /for; for the purpose of; in order to/\n"
    "了解 了解 [liao3 jie3] /to understand; to know about/\n"
    "我們 我们 [wo3 men5] /we; us; ourselves/\n"
    "門口 门口 [men2 kou3] /doorway/gate/\n"
    "不行 不行 [bu4 xing2] /won't do/\n"
    "銀行 银行 [yin2 hang2] /bank/\n"
    "道行 道行 [dao4 heng2] /skills acquired through religious practice/\n"
    "長期 长期 [chang2 qi1] /long-term/\n"
    "長大 长大 [zhang3 da4] /to grow up/\n"
    "的確 的确 [di2 que4] /really/indeed/\n"
    "板上釘釘 板上钉钉 [ban3 shang4 ding4 ding1] /that clinches it/\n"
    "鑰匙 钥匙 [yao4 shi5] /key/\n"
    "茄 茄 [jia1] /phonetic character used in loanwords for the sound jia/\n"
    "茄 茄 [qie2] /eggplant/\n"
    "番茄 番茄 [fan1 qie2] /tomato/\n"
    "雪茄 雪茄 [xue3 jia1] /(loanword) cigar/\n"
)
# Real Shiberu ranks and frequencies per million.
SHIBERU: list[ShiberuWord] = [
    {"word": "的", "rank": 1, "per_million": 57864.859},
    {"word": "了", "rank": 2, "per_million": 25237.616},
    {"word": "我们", "rank": 43, "per_million": 2525.713},
    {"word": "们", "rank": 172, "per_million": 606.502},
    {"word": "为了", "rank": 183, "per_million": 582.808},
    {"word": "行", "rank": 319, "per_million": 312.022},
    {"word": "了解", "rank": 332, "per_million": 301.203},
    {"word": "长", "rank": 342, "per_million": 291.353},
    {"word": "不行", "rank": 362, "per_million": 277.234},
    {"word": "银行", "rank": 769, "per_million": 143.681},
    {"word": "门", "rank": 834, "per_million": 133.293},
    {"word": "长期", "rank": 942, "per_million": 117.113},
    {"word": "长大", "rank": 1416, "per_million": 78.074},
    {"word": "的确", "rank": 1751, "per_million": 64.006},
    {"word": "门口", "rank": 2313, "per_million": 45.862},
    {"word": "钥匙", "rank": 3662, "per_million": 27.654},
    {"word": "的的", "rank": 4340, "per_million": 22.0},
    {"word": "了以", "rank": 6866, "per_million": 12.454},
    {"word": "行行", "rank": 40442, "per_million": 1.132},
    {"word": "的的确确", "rank": 60878, "per_million": 0.599},
    {"word": "道行", "rank": 40913, "per_million": 1.113},
    {"word": "板上钉钉", "rank": 45748, "per_million": 0.942},
    {"word": "番茄", "rank": 10714, "per_million": 6.961},
    {"word": "雪茄", "rank": 23045, "per_million": 2.513},
]
# Real rows of curation/fragments.tsv.
FRAGMENTS = (
    "word\trank\tkind\tvalid\tuse\tstandard_form\twhy\n"
    "的的\t4340\tdictionary word\tyes\treference\t\t汉典 dí dí 'clear, bright' (literary)\n"
    "了以\t6866\tsegmentation error\tno\texcluded\t\tcut across a word boundary\n"
)
# Real HSK 3.0 character list lines (level 1, and the first handwriting list).
HSK = parse_hsk_characters("一级汉字表\n129\t了\n148\t门\n149\t们\n253\t行\n初等手写字表\n132\t了\n")
# Real Unihan kHanyuPinlu lines (how often each reading was counted).
UNIHAN = parse_unihan(
    "U+884C\tkHanyuPinlu\txíng(2943) háng(218)\n"
    "U+957F\tkHanyuPinlu\tzhǎng(1879) cháng(1179)\n"
    "U+8304\tkHanyuPinlu\tjiā(10)\n"
)
# Real Make Me a Hanzi lines ("matches" dropped).
MMAH = parse_mmah(
    '{"character":"们","definition":"plural marker for pronouns and some nouns","pinyin":["men"],'
    '"decomposition":"⿰亻门","etymology":{"type":"pictophonetic","phonetic":"门","semantic":"亻",'
    '"hint":"people"},"radical":"亻"}\n'
    '{"character":"行","definition":"to go, to walk, to move; professional","pinyin":["xíng"],'
    '"decomposition":"⿰彳亍","etymology":{"type":"ideographic","hint":"To take small steps 亍 with '
    "one's feet 彳\"},\"radical\":\"行\"}\n"
)


def settled_words() -> list[WordRecord]:
    """The sample as step 3 leaves it: readings matched, learning uses applied,
    的的, 的的确确 and 行行 given their hand-checked readings."""
    words, _ = match_readings(build_words(SHIBERU, [], CEDICT, []), CEDICT, {})
    words = apply_learning_uses(words, parse_learning_uses(FRAGMENTS))
    readings = dictionary_character_readings(CEDICT)
    corrections = {"的的": ["di2 di2"], "的的确确": ["di2 di2 que4 que4"], "行行": ["hang2 hang2"]}
    return [
        apply_correction(word, corrections[word["simplified"]], readings, {}, {})
        if word["simplified"] in corrections
        else word
        for word in words
    ]


def by_word() -> dict[str, WordRecord]:
    return {word["simplified"]: word for word in settled_words()}


def records() -> dict[str, dict]:
    return {record["simplified"]: record for record in build_characters(settled_words(), CEDICT, MMAH, HSK, UNIHAN)}


# --- frequency ----------------------------------------------------------


def test_character_frequency_sums_words_and_counts_repeats() -> None:
    frequencies = character_frequencies(settled_words())
    # 行 + 不行 + 银行 + 道行 + 行行 twice (行 occurs twice in it)
    assert frequencies["行"] == round(312.022 + 277.234 + 143.681 + 1.113 + 2 * 1.132, 3)
    # 钉 occurs twice in 板上钉钉
    assert frequencies["钉"] == round(2 * 0.942, 3)


def test_character_frequency_counts_excluded_words() -> None:
    """了以 is a word-splitter error, but its 了 is real text."""
    assert character_frequencies(settled_words())["了"] == round(25237.616 + 582.808 + 301.203 + 12.454, 3)


def test_frequency_ranks_skip_zero_and_keep_ties_in_order() -> None:
    assert frequency_ranks({"们": 5.0, "门": 9.0, "他": 5.0, "她": 0.0}, ["们", "门", "他", "她", "它"]) == {
        "门": 1,
        "们": 2,
        "他": 3,
    }


# --- readings -----------------------------------------------------------


def test_dictionary_readings_merge_surname_case() -> None:
    """门 Men2 (surname) and men2 (door) are one reading, as in step 2's matching."""
    门 = [entry for entry in CEDICT if entry["simplified"] == "门"]
    assert dictionary_readings(门) == [
        {
            "pinyin": "men2",
            "is_surname": True,
            "definitions": ["surname Men", "gate; door; doorway; gateway; opening (CL:扇[shan4])"],
            "first_word": None,
        }
    ]


def test_dictionary_readings_keep_every_reading() -> None:
    行 = [entry for entry in CEDICT if entry["simplified"] == "行"]
    assert [reading["pinyin"] for reading in dictionary_readings(行)] == ["hang2", "heng2", "xing2"]


def test_add_word_readings_appends_a_reading_cedict_lacks() -> None:
    """钥匙 yao4 shi5: CC-CEDICT's 钥 entry has only yue4 (yao4 is in a note)."""
    钥 = dictionary_readings([entry for entry in CEDICT if entry["simplified"] == "钥"])
    added = add_word_readings(钥, ["yao4", None, "yue4"])
    assert [(reading["pinyin"], reading["definitions"]) for reading in added] == [("yue4", ["key", "also pr. [yao4]"]), ("yao4", [])]


def test_readings_in_word_repeated_character_with_two_readings() -> None:
    """板上钉钉 ban3 shang4 ding4 ding1: the same character, two readings."""
    assert readings_in_word(by_word()["板上钉钉"], "钉") == ["ding4", "ding1"]


def test_readings_in_word_repeated_character_same_reading() -> None:
    assert readings_in_word(by_word()["行行"], "行") == ["hang2"]


def test_readings_in_word_single_character_with_several_readings() -> None:
    words = by_word()
    assert readings_in_word(words["行"], "行") == ["hang2", "heng2", "xing2"]
    assert readings_in_word(words["长"], "长") == ["chang2", "zhang3"]


def test_readings_in_word_unmatched_character() -> None:
    word = {**by_word()["门口"], "readings": [{**by_word()["门口"]["readings"][0], "character_readings": [None, "kou3"]}]}
    assert readings_in_word(word, "门") == [None]  # type: ignore[arg-type]


# --- teaching order -----------------------------------------------------


def test_taught_reading() -> None:
    words = by_word()
    assert taught_reading(words["银行"], "行") == "hang2"
    assert taught_reading(words["不行"], "行") == "xing2"
    # several readings: its frequency can't be credited to one of them
    assert taught_reading(words["行"], "行") is None
    assert taught_reading(words["了"], "了") is None
    assert taught_reading(words["板上钉钉"], "钉") is None
    # reference and excluded words never teach a reading
    assert taught_reading(words["的的"], "的") is None
    assert taught_reading(words["了以"], "了") is None
    # an unverified reading doesn't either
    assert taught_reading({**words["银行"], "pronunciation_status": "unverified"}, "行") is None


def test_first_words_ignore_the_character_alone() -> None:
    """行 alone (rank 319) lists hang2 first in CC-CEDICT; it must not become
    háng's example. 不行 (362) teaches xíng, 银行 (769) háng."""
    firsts = first_words("行", words_by_character(settled_words())["行"])
    assert {reading: word["simplified"] for reading, word in firsts.items()} == {
        "xing2": "不行",
        "hang2": "银行",
        "heng2": "道行",
    }


def test_reading_order_without_counts_follows_first_words() -> None:
    words = words_by_character(settled_words())["行"]
    readings = dictionary_readings([entry for entry in CEDICT if entry["simplified"] == "行"])
    ordered = order_readings(readings, first_words("行", words), {})
    assert [reading["pinyin"] for reading in ordered] == ["xing2", "hang2", "heng2"]


def test_reading_order_counts_come_first() -> None:
    """长: 长期 (chang2, rank 942) outranks 长大 (zhang3, 1416), but Unihan counts
    zhǎng 1,879 and cháng 1,179, so zhǎng comes first. The examples don't change."""
    assert [(reading["pinyin"], reading["first_word"]) for reading in records()["长"]["readings"]] == [
        ("zhang3", "长大"),
        ("chang2", "长期"),
    ]


def test_reading_order_uncounted_reading_after_counted_ones() -> None:
    """行 héng has no count: it follows xíng (2,943) and háng (218)."""
    assert [(reading["pinyin"], reading["first_word"]) for reading in records()["行"]["readings"]] == [
        ("xing2", "不行"),
        ("hang2", "银行"),
        ("heng2", "道行"),
    ]


def test_reading_order_small_count_does_not_beat_a_missing_one() -> None:
    """茄: Unihan counts jiā 10 and has no count for qié. A missing count isn't
    zero and 10 is too small to decide, so the examples decide: 番茄 qié
    (rank 10,714) before 雪茄 jiā (23,045)."""
    assert [(reading["pinyin"], reading["first_word"]) for reading in records()["茄"]["readings"]] == [
        ("qie2", "番茄"),
        ("jia1", "雪茄"),
    ]


def test_reading_order_conclusive_count_beats_a_better_ranked_example() -> None:
    """A count at the threshold outranks an uncounted reading with a more
    frequent example; just below it, it doesn't."""
    words = words_by_character(settled_words())["茄"]
    readings = dictionary_readings([entry for entry in CEDICT if entry["simplified"] == "茄"])
    firsts = first_words("茄", words)
    assert [reading["pinyin"] for reading in order_readings(readings, firsts, {"jia1": 50})] == ["jia1", "qie2"]
    assert [reading["pinyin"] for reading in order_readings(readings, firsts, {"jia1": 49})] == ["qie2", "jia1"]


def test_reading_no_word_teaches_comes_last() -> None:
    """In this sample only 的 alone has de5, and it is ambiguous (de5 or di2),
    so de5 has no first word and comes after di2 (的确)."""
    readings = records()["的"]["readings"]
    assert [(reading["pinyin"], reading["first_word"]) for reading in readings] == [("di2", "的确"), ("de5", None)]


def test_reference_word_never_decides_a_first_word() -> None:
    """Only 的 (ambiguous) and the reference word 的的 have di2: no first word."""
    words = [word for word in words_by_character(settled_words())["的"] if word["simplified"] in ("的", "的的")]
    assert "di2" not in first_words("的", words)


# --- words under a character -------------------------------------------


def test_words_listed_once_per_reading_most_frequent_first() -> None:
    assert character_words("钉", words_by_character(settled_words())["钉"]) == [
        {"word": "板上钉钉", "reading": "ding4"},
        {"word": "板上钉钉", "reading": "ding1"},
    ]
    assert character_words("行", words_by_character(settled_words())["行"]) == [
        {"word": "行", "reading": "hang2"},
        {"word": "行", "reading": "heng2"},
        {"word": "行", "reading": "xing2"},
        {"word": "不行", "reading": "xing2"},
        {"word": "银行", "reading": "hang2"},
        {"word": "行行", "reading": "hang2"},
        {"word": "道行", "reading": "heng2"},
    ]


def test_reference_words_come_last_whatever_their_rank() -> None:
    """的的 ranks 4,340, but its count is mostly doubled 的: it goes after
    的的确确 (rank 60,878), a standalone word."""
    listed = [entry["word"] for entry in records()["的"]["words"]]
    assert listed[-1] == "的的"
    assert listed.index("的的确确") < listed.index("的的")


def test_excluded_words_are_not_listed() -> None:
    assert "了以" not in [entry["word"] for entry in records()["了"]["words"]]


# --- whole records ------------------------------------------------------


def test_build_character_record() -> None:
    assert records()["行"] == {
        "simplified": "行",
        "traditional": ["行"],
        "frequency_rank": 5,  # after 的 了 们 我
        "estimated_per_million": round(312.022 + 277.234 + 143.681 + 1.113 + 2 * 1.132, 3),
        "hsk_level": 1,
        "handwriting": None,
        "readings": [
            {"pinyin": "xing2", "is_surname": False, "definitions": ["(bound form) to walk; to go; to travel"], "first_word": "不行"},
            {"pinyin": "hang2", "is_surname": False, "definitions": ["(bound form) row; line"], "first_word": "银行"},
            {"pinyin": "heng2", "is_surname": False, "definitions": ["used in 道行[dao4 heng2]"], "first_word": "道行"},
        ],
        "decomposition": "⿰彳亍",
        "radical": "行",
        "etymology": {"type": "ideographic", "phonetic": None, "semantic": None, "hint": "To take small steps 亍 with one's feet 彳"},
        "words": character_words("行", words_by_character(settled_words())["行"]),
    }


def test_build_character_record_sources() -> None:
    characters = records()
    们 = characters["们"]
    assert (们["traditional"], 们["hsk_level"], 们["radical"]) == (["們"], 1, "亻")
    assert 们["etymology"] == {"type": "pictophonetic", "phonetic": "门", "semantic": "亻", "hint": "people"}
    assert [entry["word"] for entry in 们["words"]] == ["我们", "们"]
    了 = characters["了"]
    assert (了["traditional"], 了["handwriting"]) == (["了", "瞭"], "elementary")
    # no Make Me a Hanzi entry in the sample
    assert (了["decomposition"], 了["radical"], 了["etymology"]) == (None, None, None)


def test_build_characters_order_and_hsk_only_characters() -> None:
    hsk = parse_hsk_characters("一级汉字表\n129\t了\n148\t门\n149\t们\n253\t行\n280\t他\n")
    characters = build_characters(settled_words(), CEDICT, MMAH, hsk, UNIHAN)
    order = [record["simplified"] for record in characters]
    assert order[:3] == ["的", "了", "们"]
    # 他 is in the HSK list but in no word: kept, unranked, last
    assert order[-1] == "他"
    assert (characters[-1]["frequency_rank"], characters[-1]["estimated_per_million"], characters[-1]["words"]) == (
        None,
        None,
        [],
    )
    # 以 occurs only in the excluded 了以: it counts toward 了's frequency but gets no record
    assert "以" not in order


# --- build checks -------------------------------------------------------


def test_character_problems_none_on_a_correct_build() -> None:
    assert character_problems(list(records().values()), settled_words()) == []


def test_character_problems_finds_broken_rules() -> None:
    words = settled_words()
    行 = records()["行"]
    broken = {
        **行,
        "readings": 行["readings"][:2],  # drop heng2, which 道行 uses
        "words": [{"word": "了以", "reading": "liao3"}, {"word": "的的", "reading": "di2"}, *行["words"]],
    }
    problems = character_problems([broken], words)  # type: ignore[list-item]
    assert "行: excluded word 了以 is listed" in problems
    assert "行: 了以 has no reading for 行 (liao3)" in problems
    assert "行: 道行 has no reading for 行 (heng2)" in problems
    assert "行: 行 comes after a reference word" in problems


def test_unmatched_words_are_warnings_not_problems() -> None:
    """暖和 nuan3 huo5: 和 has no huo5 reading in CC-CEDICT, so it is listed with no reading."""
    门 = records()["门"]
    gap = {**门, "words": [*门["words"], {"word": "门口", "reading": None}]}
    assert character_problems([gap], settled_words()) == []  # type: ignore[list-item]
    assert unmatched_words([gap]) == ["门: 门口 has no reading for 门"]  # type: ignore[list-item]
