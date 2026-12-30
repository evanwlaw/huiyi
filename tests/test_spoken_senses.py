"""curation/spoken_senses.tsv and the spoken_senses.json built from it."""

from __future__ import annotations

from typing import Any

import pytest

from pipeline.mvp import SPOKEN_SENSES_PATH, parse_spoken_senses, spoken_senses_pack

HEADER = "word\ttraditional\tpinyin\tcategory\tsense\tdefinition\tlabel\tgroup\tsource\n"
SNAPSHOT = "a" * 64


def row(*cells: str) -> str:
    return "\t".join(cells) + "\n"


SCHOOL = row("学校", "學校", "xue2 xiao4", "entry", "school", "school", "school", "学", "test")
CLASSMATE = row("同学", "同學", "tong2 xue2", "entry", "classmate", "classmate", "classmate", "学", "test")


def word(simplified: str, traditional: str, pinyin: str, definitions: list[str], g2pw: bool = False) -> dict[str, Any]:
    return {
        "simplified": simplified,
        "traditional": traditional,
        "pinyin": pinyin,
        "depends_on_g2pw": g2pw,
        "entries": [{
            "pinyin": pinyin, "display": "shown " + simplified, "traditional": traditional or simplified,
            "definitions": definitions, "proper_name": False, "is_surname": False,
        }],
    }


WORDS = [
    word("学校", "學校", "xue2 xiao4", ["school"]),
    word("同学", "同學", "tong2 xue2", ["to study at the same school", "classmate"]),
]
LESSONS = [{"number": 1, "word": "学校", "pinyin": "xue2 xiao4"}]


def pack(text: str, words: list[dict[str, Any]] = WORDS) -> tuple[dict[str, Any], list[str]]:
    return spoken_senses_pack(parse_spoken_senses(HEADER + text), LESSONS, words, SNAPSHOT)


def test_pack_has_the_shape_the_app_reads() -> None:
    result, problems = pack(SCHOOL + CLASSMATE)
    assert problems == []
    assert result["snapshot"] == result["registry"]["snapshot"] == SNAPSHOT
    assert result["groups"] == ["学"]
    assert result["rows"][0] == {
        "head": "学校", "form": "學校", "pinyin": "xue2 xiao4", "category": "entry", "display": "shown 学校",
    }
    assert result["registry"]["bindings"][0] == {
        "ref": ["huiyi-lookup-v2", "学校", "學校", "xue2 xiao4", "entry", "school"],
        "target": {"word": "学校", "pinyin": "xue2 xiao4", "sense": "school"},
        "aliases": ["学校", "學校"],
        "legacy": ["huiyi-lookup-v1", "学校", "學校", "xue2 xiao4", "entry", "school"],
    }
    # Only the word that anchors a lesson with this reading is marked.
    assert [(s["label"], s["group"], s.get("lesson")) for s in result["senses"]] == [
        ("school", "学", True), ("classmate", "学", None),
    ]


@pytest.mark.parametrize(
    ("text", "words", "problem"),
    [
        (row("大学", "大學", "da4 xue2", "entry", "university", "university", "u", "学", "t"), WORDS, "not in the lesson data"),
        (row("学校", "学校", "xue2 xiao4", "entry", "school", "school", "school", "学", "t"), WORDS, "no entry written 学校"),
        (row("学校", "學校", "xue2 xiao4", "entry", "school", "a school", "school", "学", "t"), WORDS, "no definition"),
        (SCHOOL, [word("学校", "學校", "xue2 xiao4", ["school"], g2pw=True)], "depends on g2pW"),
        (row("学校", "學校", "xue2 xiao4", "entry", "school", "school", "school", "人", "t"), WORDS, "not in the word"),
    ],
)
def test_pack_rejects_a_row_the_lesson_data_does_not_support(text: str, words: list[dict[str, Any]], problem: str) -> None:
    _, problems = pack(text, words)
    assert len(problems) == 1 and problem in problems[0]


def test_tokens_are_unique_per_word_and_reading() -> None:
    with pytest.raises(ValueError, match="listed twice"):
        parse_spoken_senses(HEADER + SCHOOL + SCHOOL)
    with pytest.raises(ValueError, match="sense token"):
        parse_spoken_senses(HEADER + SCHOOL.replace("\tschool\tschool", "\ta school\tschool", 1))
    with pytest.raises(ValueError, match="header"):
        parse_spoken_senses(SCHOOL)


# Saved answers name these. Add rows, but never change or remove one: the
# learner's answer would be lost. Labels, definitions and groups may change.
SHIPPED = [
    ("尴尬", "尷尬", "gan1 ga4", "entry", "awkward"),
    ("后", "後", "hou4", "entry", "after"),
    ("后", "后", "hou4", "entry", "queen"),
    ("行", "行", "hang2", "entry", "business"),
    ("行", "行", "xing2", "entry", "walk"),
    ("发", "發", "fa1", "entry", "send"),
    ("发", "髮", "fa4", "entry", "hair"),
    ("头发", "頭髮", "tou2 fa5", "entry", "hair"),
    ("银行", "銀行", "yin2 hang2", "entry", "bank"),
    ("没有", "沒有", "mei2 you3", "entry", "not-have"),
    ("有钱", "有錢", "you3 qian2", "entry", "rich"),
    ("有时候", "有時候", "you3 shi2 hou5", "entry", "sometimes"),
    ("有意思", "有意思", "you3 yi4 si5", "entry", "interesting"),
    ("别人", "別人", "bie2 ren5", "entry", "others"),
    ("男人", "男人", "nan2 ren2", "entry", "man"),
    ("女人", "女人", "nü3 ren2", "entry", "woman"),
    ("老人", "老人", "lao3 ren2", "entry", "elderly"),
    ("说话", "說話", "shuo1 hua4", "entry", "speak"),
    ("听说", "聽說", "ting1 shuo1", "entry", "hear-say"),
    ("小说", "小說", "xiao3 shuo1", "entry", "novel"),
    ("说实话", "說實話", "shuo1 shi2 hua4", "entry", "truth"),
    ("你好", "你好", "ni3 hao3", "entry", "hello"),
    ("好吃", "好吃", "hao3 chi1", "entry", "tasty"),
    ("好看", "好看", "hao3 kan4", "entry", "good-looking"),
    ("好玩", "好玩", "hao3 wan2", "entry", "fun"),
    ("晚上", "晚上", "wan3 shang5", "entry", "evening"),
    ("早上", "早上", "zao3 shang5", "entry", "morning"),
    ("上班", "上班", "shang4 ban1", "entry", "go-to-work"),
    ("上学", "上學", "shang4 xue2", "entry", "go-to-school"),
    ("今年", "今年", "jin1 nian2", "entry", "this-year"),
    ("去年", "去年", "qu4 nian2", "entry", "last-year"),
    ("明年", "明年", "ming2 nian2", "entry", "next-year"),
    ("过年", "過年", "guo4 nian2", "entry", "new-year"),
    ("电话", "電話", "dian4 hua4", "entry", "telephone"),
    ("笑话", "笑話", "xiao4 hua5", "entry", "joke"),
    ("打电话", "打電話", "da3 dian4 hua4", "entry", "call"),
    ("没事", "沒事", "mei2 shi4", "entry", "never-mind"),
    ("故事", "故事", "gu4 shi5", "entry", "story"),
    ("同事", "同事", "tong2 shi4", "entry", "colleague"),
    ("事情", "事情", "shi4 qing5", "entry", "matter"),
    ("大家", "大家", "da4 jia1", "entry", "everyone"),
    ("回家", "回家", "hui2 jia1", "entry", "return-home"),
    ("家里", "家裡", "jia1 li3", "entry", "at-home"),
    ("家人", "家人", "jia1 ren2", "entry", "family"),
    ("学校", "學校", "xue2 xiao4", "entry", "school"),
    ("学生", "學生", "xue2 sheng5", "entry", "student"),
    ("大学", "大學", "da4 xue2", "entry", "university"),
    ("同学", "同學", "tong2 xue2", "entry", "classmate"),
]


def test_every_shipped_word_keeps_the_identity_saved_answers_use() -> None:
    rows = parse_spoken_senses(SPOKEN_SENSES_PATH.read_text("utf-8"))
    current = {(r["word"], r["traditional"], r["pinyin"], r["category"], r["sense"]) for r in rows}
    assert set(SHIPPED) - current == set()
