"""Tests for pipeline/parse_shiberu.py, using real rows from both Shiberu lists.

Real ranks are kept in parse_line tests. In the whole-file samples, ranks are
renumbered 1, 2, 3, ... because the parser requires an unbroken sequence.
"""

from __future__ import annotations

import pytest

from pipeline.parse_shiberu import ShiberuWord, parse_line, parse_shiberu

# Real rows from the simplified list, in their real order.
SIMPLIFIED_ROWS = [
    ("他", 5003.006),
    ("她", 3179.745),
    ("它", 952.54),
    ("们", 606.502),
    ("请", 440.535),
    ("行", 312.022),
    ("长", 291.353),
    ("不行", 277.234),
    ("银行", 143.681),
    ("门", 133.293),
    ("啥", 114.305),
    ("清", 52.936),
    ("青", 24.397),
]

# Real rows from the traditional (Taiwan) list, in their real order.
TRADITIONAL_ROWS = [
    ("他", 3863.387),
    ("她", 2215.547),
    ("請", 1100.723),
    ("它", 780.255),
    ("們", 682.476),
    ("長", 362.667),
    ("行", 168.014),
    ("銀行", 130.809),
    ("門", 116.782),
    ("不行", 100.664),
]


def make_tsv(rows: list[tuple[str, float]]) -> str:
    """Rows of (word, per_million) in, Shiberu TSV text out, ranked 1, 2, 3, ..."""
    body = "".join(
        f"{rank}\t{word}\t{per_million}\n"
        for rank, (word, per_million) in enumerate(rows, start=1)
    )
    return "rank\tlemma\tper_million\n" + body


def by_word(words: list[ShiberuWord]) -> dict[str, ShiberuWord]:
    """List of records in, the same records keyed by word out."""
    return {entry["word"]: entry for entry in words}


# --- parse_line ---------------------------------------------------------


def test_parse_line_real_row() -> None:
    assert parse_line("319\t行\t312.022") == {
        "word": "行",
        "rank": 319,
        "per_million": 312.022,
    }


def test_parse_line_multi_character_word() -> None:
    assert parse_line("769\t银行\t143.681")["word"] == "银行"


def test_parse_line_traditional_word() -> None:
    assert parse_line("854\t銀行\t130.809")["word"] == "銀行"


def test_parse_line_integer_frequency() -> None:
    assert parse_line("5\t长\t650")["per_million"] == 650.0


def test_parse_line_strips_crlf() -> None:
    assert parse_line("342\t长\t291.353\r\n")["per_million"] == 291.353


@pytest.mark.parametrize(
    ("line", "message"),
    [
        ("319\t行", "expected 3 columns"),
        ("319\t行\t312.022\textra", "expected 3 columns"),
        ("319 行 312.022", "expected 3 columns"),
        ("x\t行\t312.022", "positive whole number"),
        ("0\t行\t312.022", "positive whole number"),
        ("-1\t行\t312.022", "positive whole number"),
        ("319\t\t312.022", "empty word"),
        ("319\t行\tlots", "not a number"),
        ("319\t行\t-1", "negative"),
        ("319\t行\tNaN", "not finite"),
        ("319\t行\t1e999", "not finite"),
    ],
)
def test_parse_line_rejects_bad_rows(line: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        parse_line(line)


# --- parse_shiberu ------------------------------------------------------


def test_parse_shiberu_simplified_keeps_order() -> None:
    words = parse_shiberu(make_tsv(SIMPLIFIED_ROWS))
    assert [entry["word"] for entry in words] == [word for word, _ in SIMPLIFIED_ROWS]
    assert [entry["rank"] for entry in words] == list(range(1, 14))


def test_parse_shiberu_simplified_test_characters() -> None:
    words = by_word(parse_shiberu(make_tsv(SIMPLIFIED_ROWS)))
    assert set("们门请清青他她它行长") <= set(words)
    assert words["行"]["per_million"] == 312.022
    assert words["长"]["per_million"] == 291.353


def test_parse_shiberu_traditional_test_characters() -> None:
    words = by_word(parse_shiberu(make_tsv(TRADITIONAL_ROWS)))
    assert {"們", "門", "請", "長", "行", "銀行"} <= set(words)
    assert words["長"]["per_million"] == 362.667


def test_parse_shiberu_frequencies_never_increase() -> None:
    words = parse_shiberu(make_tsv(SIMPLIFIED_ROWS))
    frequencies = [entry["per_million"] for entry in words]
    assert frequencies == sorted(frequencies, reverse=True)


def test_parse_shiberu_has_no_numbers() -> None:
    # Shiberu leaves numbers out; 一 must not appear.
    assert "一" not in by_word(parse_shiberu(make_tsv(SIMPLIFIED_ROWS)))


def test_parse_shiberu_header_only() -> None:
    assert parse_shiberu("rank\tlemma\tper_million\n") == []


def test_parse_shiberu_handles_crlf_and_blank_lines() -> None:
    text = "rank\tlemma\tper_million\r\n1\t他\t5003.006\r\n\r\n2\t她\t3179.745\r\n"
    assert [entry["word"] for entry in parse_shiberu(text)] == ["他", "她"]


@pytest.mark.parametrize(
    "text",
    ["", "rank\tword\tper_million\n1\t他\t5003.006\n", "<html>404</html>"],
)
def test_parse_shiberu_rejects_bad_header(text: str) -> None:
    with pytest.raises(ValueError, match=r"^line 1: header"):
        parse_shiberu(text)


def test_parse_shiberu_rejects_rank_gap() -> None:
    text = "rank\tlemma\tper_million\n1\t他\t5003.006\n3\t她\t3179.745\n"
    with pytest.raises(ValueError, match=r"^line 3: rank 3, expected 2"):
        parse_shiberu(text)


def test_parse_shiberu_rejects_duplicate_word() -> None:
    text = "rank\tlemma\tper_million\n1\t行\t312.022\n2\t行\t100\n"
    with pytest.raises(ValueError, match=r"^line 3: 行 appears twice"):
        parse_shiberu(text)


def test_parse_shiberu_reports_line_number_of_bad_row() -> None:
    text = "rank\tlemma\tper_million\n1\t他\t5003.006\n2\t她\n"
    with pytest.raises(ValueError, match=r"^line 3: expected 3 columns"):
        parse_shiberu(text)
