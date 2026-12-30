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
    ("今天", "今天", "jin1 tian1", "entry", "today"),
    ("明天", "明天", "ming2 tian1", "entry", "tomorrow"),
    ("昨天", "昨天", "zuo2 tian1", "entry", "yesterday"),
    ("天气", "天氣", "tian1 qi4", "entry", "weather"),
    ("每天", "每天", "mei3 tian1", "entry", "every-day"),
    ("孩子", "孩子", "hai2 zi5", "entry", "child"),
    ("儿子", "兒子", "er2 zi5", "entry", "son"),
    ("房子", "房子", "fang2 zi5", "entry", "home"),
    ("桌子", "桌子", "zhuo1 zi5", "entry", "table"),
    ("杯子", "杯子", "bei1 zi5", "entry", "cup"),
    ("开心", "開心", "kai1 xin1", "entry", "happy"),
    ("小心", "小心", "xiao3 xin1", "entry", "careful"),
    ("担心", "擔心", "dan1 xin1", "entry", "worry"),
    ("放心", "放心", "fang4 xin1", "entry", "at-ease"),
    ("什么", "什麼", "shen2 me5", "entry", "what"),
    ("怎么", "怎麼", "zen3 me5", "entry", "how"),
    ("这么", "這麼", "zhe4 me5", "entry", "so"),
    ("那么", "那麼", "na4 me5", "entry", "like-that"),
    ("为什么", "為什麼", "wei4 shen2 me5", "entry", "why"),
    ("哪里", "哪裏", "na3 li3", "entry", "where"),
    ("这里", "這裡", "zhe4 li3", "entry", "here"),
    ("那里", "那裏", "na4 li5", "entry", "there"),
    ("里面", "裡面", "li3 mian4", "entry", "inside"),
    ("外面", "外面", "wai4 mian4", "entry", "outside"),
    ("前面", "前面", "qian2 mian4", "entry", "front"),
    ("后面", "後面", "hou4 mian5", "entry", "behind"),
    ("见面", "見面", "jian4 mian4", "entry", "meet"),
    ("出去", "出去", "chu1 qu4", "entry", "go-out"),
    ("出来", "出來", "chu1 lai2", "entry", "come-out"),
    ("出门", "出門", "chu1 men2", "entry", "leave-home"),
    ("起来", "起來", "qi3 lai5", "entry", "get-up"),
    ("起床", "起床", "qi3 chuang2", "entry", "get-out-of-bed"),
    ("一起", "一起", "yi1 qi3", "entry", "together"),
    ("对不起", "對不起", "dui4 bu5 qi3", "entry", "sorry"),
    ("睡觉", "睡覺", "shui4 jiao4", "entry", "sleep"),
    ("觉得", "覺得", "jue2 de5", "entry", "think"),
    ("感觉", "感覺", "gan3 jue2", "entry", "feeling"),
    ("朋友", "朋友", "peng2 you5", "entry", "friend"),
    ("男朋友", "男朋友", "nan2 peng2 you5", "entry", "boyfriend"),
    ("女朋友", "女朋友", "nü3 peng2 you5", "entry", "girlfriend"),
    ("老师", "老師", "lao3 shi1", "entry", "teacher"),
    ("老板", "老闆", "lao3 ban3", "entry", "boss"),
    ("老公", "老公", "lao3 gong1", "entry", "husband"),
    ("老婆", "老婆", "lao3 po5", "entry", "wife"),
    ("开车", "開車", "kai1 che1", "entry", "drive"),
    ("汽车", "汽車", "qi4 che1", "entry", "car"),
    ("火车", "火車", "huo3 che1", "entry", "train"),
    ("下车", "下車", "xia4 che1", "entry", "get-off"),
    ("不要", "不要", "bu4 yao4", "entry", "dont"),
    ("不用", "不用", "bu4 yong4", "entry", "no-need"),
    ("不行", "不行", "bu4 xing2", "entry", "not-ok"),
    ("不是", "不是", "bu4 shi4", "entry", "is-not"),
    ("一点", "一點", "yi1 dian3", "entry", "a-bit"),
    ("有点", "有點", "you3 dian3", "entry", "somewhat"),
    ("快点", "快點", "kuai4 dian3", "entry", "hurry"),
    ("时候", "時候", "shi2 hou5", "entry", "moment"),
    ("小时", "小時", "xiao3 shi2", "entry", "hour"),
    ("时间", "時間", "shi2 jian1", "entry", "time"),
    ("吃饭", "吃飯", "chi1 fan4", "entry", "eat"),
    ("做饭", "做飯", "zuo4 fan4", "entry", "cook"),
    ("饭店", "飯店", "fan4 dian4", "entry", "restaurant"),
]


def test_every_shipped_word_keeps_the_identity_saved_answers_use() -> None:
    rows = parse_spoken_senses(SPOKEN_SENSES_PATH.read_text("utf-8"))
    current = {(r["word"], r["traditional"], r["pinyin"], r["category"], r["sense"]) for r in rows}
    assert set(SHIPPED) - current == set()
