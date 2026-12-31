"""Every source in the built data is credited to the people who receive it."""

from pathlib import Path

import pytest

from pipeline.build import FIELD_SOURCES

REPOSITORY = Path(__file__).resolve().parent.parent
# What each source is recognized by, in the data LICENSE and on the app's Sources page.
CREDIT = {
    "cc-cedict": "https://www.mdbg.net/chinese/dictionary?page=cedict",
    "shiberu-simplified": "https://shiberu.app/chinese-frequency-list",
    "shiberu-traditional": "https://shiberu.app/traditional-chinese-frequency-list",
    "hsk30-words": "https://github.com/elkmovie/hsk30",
    "hsk30-characters": "https://github.com/elkmovie/hsk30",
    "makemeahanzi-dictionary": "https://github.com/skishore/makemeahanzi",
    "unihan-readings": "https://www.unicode.org/reports/tr38/",
    "shenyin-1985": "https://zh.wikisource.org/w/index.php?oldid=2550568",
    "g2pw-readings": "https://huggingface.co/YC-Chen/g2pW",
}
OWN = ("curation", "derived")


@pytest.mark.parametrize("place", ["data/build/LICENSE", "web/src/pages.tsx"])
def test_every_source_of_the_data_is_credited(place):
    used = {source for fields in FIELD_SOURCES.values() for sources in fields.values() for source in sources}
    text = (REPOSITORY / place).read_text(encoding="utf-8")
    without = [source for source in sorted(used) if not source.startswith(OWN) and CREDIT.get(source, "no link known") not in text]
    assert without == []
