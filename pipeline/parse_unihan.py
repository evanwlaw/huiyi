"""Parse Unihan_Readings.txt into one record of Mandarin readings per character.

File format (UTF-8, tab-separated, '#' comment lines):

  U+884C	kHanyuPinlu	xíng(2943) háng(218)
  U+884C	kHanyuPinyin	20811.060:háng,xìng,xíng,hàng,héng
  U+884C	kMandarin	xíng
  U+884C	kXHC1983	0442.080:háng 0443.050:hàng 0460.010:héng 1290.030:xíng

Only four fields are kept (see https://www.unicode.org/reports/tr38/):
- kHanyuPinlu: readings with how often each was seen in the
  Xiandai Hanyu Pinlu Cidian (a frequency dictionary). 个 gè(11693) ge(1891) gě(18).
  A reading with no tone mark (ge) is the neutral tone.
- kXHC1983: readings in the Xiandai Hanyu Cidian (1983). Each entry is
  'page.position:reading'; positions can be comma-separated (0324.040,0324.071:fèn).
- kHanyuPinyin: readings in the Hanyu Da Zidian. Each entry is
  'location:reading,reading'.
- kMandarin: the most customary reading. A second value, if any, is the one
  preferred in Taiwan.

All readings are converted to tone numbers (xíng -> xing2, ge -> ge5).

Known exception: kMandarin gives 瓲 (an old unit, "ton-tile") the two-syllable
reading 'túnwǎ'. It is skipped. Any other reading with two tone marks still
raises, so a new case gets noticed.
"""

from __future__ import annotations

import re
from typing import TypedDict

from pipeline.pinyin import tone_marks_to_number

# kHanyuPinlu entry: reading(count)
PINLU_ENTRY = re.compile(r"^(\S+)\((\d+)\)$")
# Two-syllable readings given to one character; skipped (see module docstring).
MULTI_SYLLABLE_READINGS = ("túnwǎ",)


class UnihanEntry(TypedDict):
    character: str
    mandarin: list[str]
    reading_counts: dict[str, int]
    xiandai_readings: list[str]
    hanyu_da_zidian_readings: list[str]


def code_point_to_character(code_point: str) -> str:
    """Unihan code point ('U+884C') in, the character ('行') out.

    Raises ValueError if it isn't 'U+' followed by hex digits.
    """
    if not re.fullmatch(r"U\+[0-9A-F]{4,6}", code_point):
        raise ValueError(f"not a code point: {code_point!r}")
    return chr(int(code_point[2:], 16))


def parse_reading_counts(value: str) -> dict[str, int]:
    """kHanyuPinlu value ('gè(11693) ge(1891)') in, {'ge4': 11693, 'ge5': 1891} out."""
    counts: dict[str, int] = {}
    for entry in value.split():
        match = PINLU_ENTRY.match(entry)
        if not match:
            raise ValueError(f"kHanyuPinlu entry is malformed: {entry!r}")
        reading = tone_marks_to_number(match.group(1))
        counts[reading] = counts.get(reading, 0) + int(match.group(2))
    return counts


def parse_located_readings(value: str) -> list[str]:
    """kXHC1983 or kHanyuPinyin value ('0373.090:gě 0373.120:gè') in, ['ge3', 'ge4'] out.

    Each space-separated entry is 'location:reading[,reading...]'.
    """
    readings: list[str] = []
    for entry in value.split():
        _location, colon, reading_list = entry.partition(":")
        if not colon or not reading_list:
            raise ValueError(f"reading entry has no 'location:reading': {entry!r}")
        readings += [tone_marks_to_number(reading) for reading in reading_list.split(",")]
    return list(dict.fromkeys(readings))


def empty_entry(character: str) -> UnihanEntry:
    """A character in, a record with no readings yet out."""
    return {
        "character": character,
        "mandarin": [],
        "reading_counts": {},
        "xiandai_readings": [],
        "hanyu_da_zidian_readings": [],
    }


def parse_unihan(text: str) -> dict[str, UnihanEntry]:
    """Whole Unihan_Readings.txt text in, {character: readings} out.

    Characters with none of the four fields are left out. Raises ValueError
    (with the line number) if a line or a value is malformed.
    """
    entries: dict[str, UnihanEntry] = {}
    for line_number, line in enumerate(text.splitlines(), start=1):
        if not line.strip() or line.startswith("#"):
            continue
        try:
            columns = line.split("\t")
            if len(columns) != 3:
                raise ValueError(f"expected 3 tab-separated columns: {line!r}")
            code_point, field, value = columns
            if field not in ("kHanyuPinlu", "kXHC1983", "kHanyuPinyin", "kMandarin"):
                continue
            character = code_point_to_character(code_point)
            entry = entries.setdefault(character, empty_entry(character))
            if field == "kHanyuPinlu":
                entry["reading_counts"] = parse_reading_counts(value)
            elif field == "kXHC1983":
                entry["xiandai_readings"] = parse_located_readings(value)
            elif field == "kHanyuPinyin":
                entry["hanyu_da_zidian_readings"] = parse_located_readings(value)
            else:
                entry["mandarin"] = [
                    tone_marks_to_number(reading)
                    for reading in value.split()
                    if reading not in MULTI_SYLLABLE_READINGS
                ]
        except ValueError as error:
            raise ValueError(f"line {line_number}: {error}") from error
    return entries
