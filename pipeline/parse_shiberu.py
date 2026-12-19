"""Parse a Shiberu word frequency list (TSV) into one record per word.

File format (UTF-8, tab-separated, one header row):

  rank	lemma	per_million
  1	的	57864.859
  319	行	312.022

The simplified list (mainland) and traditional list (Taiwan) share this
format, so one parser handles both. Shiberu calls the word a "lemma"; here it
is "word". Words are kept exactly as written.

Notes:
- Numbers (一, 二十三, 第一) are left out of the lists by Shiberu, so they
  have no frequency here.
- A single character's rank is for the character used alone (们 is 172);
  its frequency across all words (我们, 他们, ...) is summed in the merge step.
"""

from __future__ import annotations

import math
from typing import TypedDict

HEADER = ("rank", "lemma", "per_million")


class ShiberuWord(TypedDict):
    word: str
    rank: int
    per_million: float


def parse_frequency(text: str) -> float:
    """Accept only frequencies that can be represented in the JSON export."""
    try:
        frequency = float(text)
    except ValueError as error:
        raise ValueError(f"frequency is not a number: {text!r}") from error
    if not math.isfinite(frequency):
        raise ValueError(f"frequency is not finite: {text!r}")
    if frequency < 0:
        raise ValueError(f"frequency is negative: {text!r}")
    return frequency


def parse_line(line: str) -> ShiberuWord:
    """One data row ('319\\t行\\t312.022') in, one record out.

    Raises ValueError if the row doesn't have three tab-separated columns,
    the rank isn't a positive whole number, the word is empty, or the
    frequency isn't a non-negative number.
    """
    columns = line.rstrip("\r\n").split("\t")
    if len(columns) != 3:
        raise ValueError(f"expected 3 columns, got {len(columns)}: {line!r}")
    rank_text, word, per_million_text = columns
    if not rank_text.isdigit() or int(rank_text) < 1:
        raise ValueError(f"rank is not a positive whole number: {line!r}")
    if not word.strip():
        raise ValueError(f"empty word: {line!r}")
    return {"word": word, "rank": int(rank_text), "per_million": parse_frequency(per_million_text)}


def parse_shiberu(text: str) -> list[ShiberuWord]:
    """Whole Shiberu TSV text in, list of words out, most frequent first.

    Raises ValueError (with the line number) if the header is wrong, a row is
    malformed, ranks don't run 1, 2, 3, ..., or a word appears twice.
    """
    lines = text.splitlines()
    if not lines or tuple(lines[0].split("\t")) != HEADER:
        raise ValueError(f"line 1: header is not {chr(9).join(HEADER)!r}")
    words: list[ShiberuWord] = []
    seen: set[str] = set()
    for line_number, line in enumerate(lines[1:], start=2):
        if not line.strip():
            continue
        try:
            entry = parse_line(line)
        except ValueError as error:
            raise ValueError(f"line {line_number}: {error}") from error
        if entry["rank"] != len(words) + 1:
            raise ValueError(
                f"line {line_number}: rank {entry['rank']}, expected {len(words) + 1}"
            )
        if entry["word"] in seen:
            raise ValueError(f"line {line_number}: {entry['word']} appears twice")
        seen.add(entry["word"])
        words.append(entry)
    return words
