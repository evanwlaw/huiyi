"""Tests for pipeline/download.py. No test touches the network."""

from __future__ import annotations

import dataclasses
import gzip
import io
import json
import os
import zipfile
from pathlib import Path
from typing import Any

import pytest

from pipeline import download

CEDICT_SAMPLE = """\
# CC-CEDICT
#! version=1
#! format=ts
#! charset=UTF-8
#! entries=12
#! date=2026-12-14T02:06:03Z
們 们 [men5] /plural marker for pronouns/
門 门 [men2] /gate/door/
請 请 [qing3] /to ask/to invite/please/
清 清 [qing1] /clear/distinct/
青 青 [qing1] /green or blue/
他 他 [ta1] /he or him/
她 她 [ta1] /she/
它 它 [ta1] /it/
行 行 [hang2] /row/line/profession/
行 行 [xing2] /to walk/to go/capable/
長 长 [chang2] /length/long/
長 长 [zhang3] /chief/to grow/
"""

MMAH_SAMPLE = "\n".join(
    json.dumps(entry, ensure_ascii=False)
    for entry in [
        {"character": "们", "pinyin": ["men"]},
        {"character": "请", "pinyin": ["qǐng"]},
        {"character": "行", "pinyin": ["xíng", "háng"]},
        {"character": "长", "pinyin": ["cháng", "zhǎng"]},
    ]
) + "\n"

# Real lines from Unihan_Readings.txt (Unicode 18.0.0), header shortened.
UNIHAN_SAMPLE = """\
# Unihan_Readings.txt
# Date: 2026-07-31 00:00:00 GMT [KL]
# Unicode Version 18.0.0
#
U+4E2A\tkHanyuPinlu\tgè(11693) ge(1891) gě(18)
U+4E2A\tkHanyuPinyin\t10103.010:gè,gàn
U+4E2A\tkMandarin\tgè
U+4E2A\tkXHC1983\t0373.090:gě 0373.120:gè
U+4EEC\tkHanyuPinlu\tmen(14950)
U+4EEC\tkMandarin\tmen
U+4EEC\tkXHC1983\t0777.030:men
U+884C\tkHanyuPinlu\txíng(2943) háng(218)
U+884C\tkHanyuPinyin\t20811.060:háng,xìng,xíng,hàng,héng
U+884C\tkMandarin\txíng
U+884C\tkXHC1983\t0442.080:háng 0443.050:hàng 0460.010:héng 1290.030:xíng
U+957F\tkHanyuPinlu\tzhǎng(1879) cháng(1179)
U+957F\tkMandarin\tzhǎng
U+957F\tkXHC1983\t0121.040:cháng 1456.020:zhǎng
"""
UNIHAN_FEW = dict.fromkeys(download.UNIHAN_FIELDS, 1)

# Real lines of the 1985 审音表 on Wikisource (revision 2550568), header shortened.
SHENYIN_SAMPLE = """\
{{Header
| title = 普通话异读词审音表
| year = 1985 | month = 12
}}

==C==
场（一）chǎng<br />
　～合　～所　冷～　捧～<br />
　（二）cháng<br />
　外～　-{zh-hans:圩;zh-hant:墟}-～　～院　一～雨<br />
==Q==
期 qī（统读）<br />
==X==
行 xíng<br />
　操～　德～　发～　品～<br />

{{PD-CN}}
[[Category:中华人民共和国政府文件]]
"""


def make_zip(files: dict[str, str]) -> bytes:
    """File names and texts in, the bytes of a zip archive holding them out."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buffer.getvalue()


UNIHAN_ZIP = make_zip(
    {"Unihan_Readings.txt": UNIHAN_SAMPLE, "Unihan_Variants.txt": "# not needed\n"}
)


# --- fetch ---------------------------------------------------------------


class FakeResponse:
    def __init__(self, content: bytes, status: int = 200) -> None:
        self.content = content
        self.status = status

    def raise_for_status(self) -> None:
        if self.status >= 400:
            raise download.requests.HTTPError(f"status {self.status}")


def test_fetch_returns_body_and_sends_user_agent(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    def fake_get(url: str, headers: dict[str, str], timeout: int) -> FakeResponse:
        seen.update(url=url, headers=headers, timeout=timeout)
        return FakeResponse("行".encode())

    monkeypatch.setattr(download.requests, "get", fake_get)
    assert download.fetch("https://example.test/x") == "行".encode()
    assert seen["headers"]["User-Agent"] == download.USER_AGENT
    assert seen["timeout"] == download.TIMEOUT_SECONDS


def test_fetch_raises_on_http_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        download.requests, "get", lambda url, headers, timeout: FakeResponse(b"", 404)
    )
    with pytest.raises(download.requests.HTTPError):
        download.fetch("https://example.test/missing")


# --- gunzip / sha256_hex ------------------------------------------------


def test_gunzip_round_trip() -> None:
    raw = CEDICT_SAMPLE.encode("utf-8")
    assert download.gunzip(gzip.compress(raw)) == raw


def test_gunzip_rejects_non_gzip() -> None:
    with pytest.raises(gzip.BadGzipFile):
        download.gunzip(b"not gzip")


def test_sha256_hex_known_value() -> None:
    assert download.sha256_hex(b"") == (
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    )


# --- check_cedict -------------------------------------------------------


def test_check_cedict_returns_header() -> None:
    header = download.check_cedict(CEDICT_SAMPLE, min_entries=12)
    assert header["date"] == "2026-12-14T02:06:03Z"
    assert header["entries"] == "12"


def test_check_cedict_counts_both_readings_of_xing_and_chang() -> None:
    # 行 and 长 each have two lines; all 12 must count, so 13 is too many.
    with pytest.raises(ValueError, match="12 entries"):
        download.check_cedict(CEDICT_SAMPLE, min_entries=13)


def test_check_cedict_rejects_malformed_line() -> None:
    bad = CEDICT_SAMPLE + "行 行 xing2 /missing brackets/\n"
    with pytest.raises(ValueError, match="malformed"):
        download.check_cedict(bad, min_entries=1)


def test_check_cedict_requires_date() -> None:
    no_date = CEDICT_SAMPLE.replace("#! date=2026-12-14T02:06:03Z\n", "")
    with pytest.raises(ValueError, match="date"):
        download.check_cedict(no_date, min_entries=1)


# --- check_mmah ---------------------------------------------------------


def test_check_mmah_counts_entries() -> None:
    assert download.check_mmah(MMAH_SAMPLE, min_entries=4) == 4


def test_check_mmah_rejects_bad_json() -> None:
    with pytest.raises(ValueError, match="not JSON"):
        download.check_mmah(MMAH_SAMPLE + "{oops\n", min_entries=1)


def test_check_mmah_rejects_missing_character() -> None:
    with pytest.raises(ValueError, match="character"):
        download.check_mmah('{"pinyin": ["qīng"]}\n', min_entries=1)


def test_check_mmah_rejects_too_few() -> None:
    with pytest.raises(ValueError, match="4 entries"):
        download.check_mmah(MMAH_SAMPLE, min_entries=5)


# --- save_atomic --------------------------------------------------------


def test_save_atomic_writes_and_overwrites(tmp_path: Path) -> None:
    dest = tmp_path / "sub" / "file.txt"
    download.save_atomic("清".encode(), dest)
    assert dest.read_bytes() == "清".encode()
    download.save_atomic("青".encode(), dest)
    assert dest.read_bytes() == "青".encode()
    assert [p.name for p in dest.parent.iterdir()] == ["file.txt"]


def test_save_atomic_failure_keeps_old_file_and_cleans_up(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dest = tmp_path / "file.txt"
    dest.write_bytes(b"old")

    def broken_replace(src: Any, dst: Any) -> None:
        raise OSError("simulated crash before rename")

    monkeypatch.setattr(download.os, "replace", broken_replace)
    with pytest.raises(OSError):
        download.save_atomic(b"new", dest)
    assert dest.read_bytes() == b"old"
    assert os.listdir(tmp_path) == ["file.txt"]


# --- make_record --------------------------------------------------------


def test_make_record() -> None:
    record = download.make_record("https://x", b"", "2026-12-14T00:00:00+00:00", {"a": 1})
    assert record == {
        "url": "https://x",
        "retrieved_at": "2026-12-14T00:00:00+00:00",
        "sha256": download.sha256_hex(b""),
        "bytes": 0,
        "a": 1,
    }


# --- check_hsk ----------------------------------------------------------

# Real lines from elkmovie/hsk30 (a few per level; levels 2-6 shortened).
HSK_WORDS_SAMPLE = """\
# HSK 3.0 word list
# OCR'ed but not extensively proofread (yet)
# Copyright (c) 2021 Pleco Inc.
# Distributed under MIT license, see https://github.com/elkmovie/hsk30/ for details

一级词汇表
238 门
241 们（朋友们）
296 请
354 他
356 她
416 行
55 长

二级词汇表
515 它

三级词汇表
600 青

四级词汇表
283 行

五级词汇表
662 清

六级词汇表
1 爸爸｜爸

七一九级词汇表
1043 长（秘书长）
"""

HSK_CHARACTERS_SAMPLE = """\
# HSK 3.0 character list
# OCR'ed but not extensively proofread (yet)
# Copyright (c) 2021 Pleco Inc.
# Distributed under MIT license, see https://github.com/elkmovie/hsk30/ for details

一级汉字表
1\t门
二级汉字表
2\t青
三级汉字表
3\t清
四级汉字表
4\t请
五级汉字表
5\t们
六级汉字表
6\t他
七一九级汉字表
7\t她
初等手写字表
8\t行
中等手写字表
9\t长
高等手写字表
10\t它
"""


def test_check_hsk_words_counts_entries() -> None:
    count = download.check_hsk(HSK_WORDS_SAMPLE, download.HSK_WORDS.headings, 13)
    assert count == 13


def test_check_hsk_characters_counts_entries() -> None:
    count = download.check_hsk(
        HSK_CHARACTERS_SAMPLE, download.HSK_CHARACTERS.headings, 10
    )
    assert count == 10


def test_check_hsk_rejects_missing_heading() -> None:
    no_level_6 = HSK_WORDS_SAMPLE.replace("六级词汇表\n", "")
    # Without its heading, "1 爸爸｜爸" still counts, but 六级 is reported missing.
    with pytest.raises(ValueError, match="六级词汇表"):
        download.check_hsk(no_level_6, download.HSK_WORDS.headings, 1)


def test_check_hsk_rejects_malformed_line() -> None:
    with pytest.raises(ValueError, match="malformed"):
        download.check_hsk(HSK_WORDS_SAMPLE + "门 238\n", download.HSK_WORDS.headings, 1)


def test_check_hsk_rejects_too_few() -> None:
    with pytest.raises(ValueError, match="13 entries"):
        download.check_hsk(HSK_WORDS_SAMPLE, download.HSK_WORDS.headings, 14)


def test_check_hsk_rejects_html_error_page() -> None:
    with pytest.raises(ValueError, match="malformed"):
        download.check_hsk("<html>404: Not Found</html>", download.HSK_WORDS.headings, 1)


# --- check_shiberu ------------------------------------------------------

# First rows of the real simplified list, plus 行/长/们 rows (ranks renumbered).
SHIBERU_SAMPLE = """\
rank\tlemma\tper_million
1\t的\t57864.859
2\t了\t25237.616
3\t我\t20945.199
4\t们\t1500.5
5\t行\t900.25
6\t长\t650
7\t银行\t120.75
"""

SHIBERU_README = b"""\
Shiberu Chinese (Mandarin) Word Frequency List 2026
Licence
CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)
"""


def test_check_shiberu_counts_words() -> None:
    assert download.check_shiberu(SHIBERU_SAMPLE, min_entries=7) == 7


def test_check_shiberu_rejects_wrong_header() -> None:
    with pytest.raises(ValueError, match="header"):
        download.check_shiberu(SHIBERU_SAMPLE.replace("lemma", "word"), 1)


def test_check_shiberu_rejects_missing_column() -> None:
    with pytest.raises(ValueError, match="line 3 is malformed"):
        download.check_shiberu(SHIBERU_SAMPLE.replace("2\t了\t25237.616", "2\t了"), 1)


def test_check_shiberu_rejects_ranks_out_of_order() -> None:
    with pytest.raises(ValueError, match="out of order"):
        download.check_shiberu(SHIBERU_SAMPLE.replace("5\t行", "9\t行"), 1)


def test_check_shiberu_rejects_non_numeric_frequency() -> None:
    with pytest.raises(ValueError, match="not a number"):
        download.check_shiberu(SHIBERU_SAMPLE.replace("650", "lots"), 1)


@pytest.mark.parametrize("frequency", ["-1", "nan", "inf"])
def test_check_shiberu_rejects_invalid_frequency(frequency: str) -> None:
    with pytest.raises(ValueError, match="line 3: frequency"):
        download.check_shiberu(SHIBERU_SAMPLE.replace("25237.616", frequency), 1)


def test_check_shiberu_rejects_too_few() -> None:
    with pytest.raises(ValueError, match="7 words"):
        download.check_shiberu(SHIBERU_SAMPLE, min_entries=8)


def test_check_shiberu_rejects_html_error_page() -> None:
    with pytest.raises(ValueError, match="header"):
        download.check_shiberu("<html>404</html>", 1)


# --- check_unihan / unzip_member ----------------------------------------


def test_check_unihan_counts_needed_fields() -> None:
    counts = download.check_unihan(UNIHAN_SAMPLE, fields=UNIHAN_FEW)
    assert counts == {"kHanyuPinlu": 4, "kHanyuPinyin": 2, "kMandarin": 4, "kXHC1983": 4}


def test_check_unihan_rejects_other_version() -> None:
    with pytest.raises(ValueError, match="18.0.0"):
        download.check_unihan(UNIHAN_SAMPLE.replace("18.0.0", "17.0.0"), fields=UNIHAN_FEW)


def test_check_unihan_rejects_malformed_line() -> None:
    broken = UNIHAN_SAMPLE.replace("U+884C\tkMandarin\txíng", "U+884C kMandarin xíng")
    with pytest.raises(ValueError, match="malformed"):
        download.check_unihan(broken, fields=UNIHAN_FEW)


def test_check_unihan_rejects_missing_field() -> None:
    no_pinlu = "\n".join(
        line for line in UNIHAN_SAMPLE.splitlines() if "kHanyuPinlu" not in line
    )
    with pytest.raises(ValueError, match="kHanyuPinlu"):
        download.check_unihan(no_pinlu, fields=UNIHAN_FEW)


def test_check_unihan_rejects_too_few() -> None:
    with pytest.raises(ValueError, match="too few"):
        download.check_unihan(UNIHAN_SAMPLE, fields={**UNIHAN_FEW, "kMandarin": 5})


def test_check_unihan_rejects_html_error_page() -> None:
    with pytest.raises(ValueError):
        download.check_unihan("<html>404</html>", fields=UNIHAN_FEW)


def test_check_shenyin_counts_entries() -> None:
    assert download.check_shenyin(SHENYIN_SAMPLE, min_entries=1) == 3


def test_check_shenyin_rejects_2016_draft() -> None:
    draft = SHENYIN_SAMPLE.replace("year = 1985", "year = 2016")
    with pytest.raises(ValueError, match="not the 1985 table"):
        download.check_shenyin(draft, min_entries=1)


def test_check_shenyin_rejects_missing_license_mark() -> None:
    with pytest.raises(ValueError, match="license"):
        download.check_shenyin(SHENYIN_SAMPLE.replace("{{PD-CN}}", ""), min_entries=1)


def test_check_shenyin_rejects_too_few() -> None:
    with pytest.raises(ValueError, match="expected at least 4"):
        download.check_shenyin(SHENYIN_SAMPLE, min_entries=4)


def test_check_shenyin_rejects_html_error_page() -> None:
    with pytest.raises(ValueError):
        download.check_shenyin("<html>404</html>", min_entries=1)


def test_unzip_member_reads_one_file() -> None:
    data = download.unzip_member(UNIHAN_ZIP, "Unihan_Readings.txt")
    assert data.decode("utf-8") == UNIHAN_SAMPLE


def test_unzip_member_missing_file_raises() -> None:
    with pytest.raises(KeyError):
        download.unzip_member(UNIHAN_ZIP, "Unihan_Nope.txt")


# --- prepare_cedict / download_mmah / download_hsk / main ---------------


@pytest.fixture
def small_minimums(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(download, "CEDICT_MIN_ENTRIES", 1)
    monkeypatch.setattr(download, "MMAH_MIN_ENTRIES", 1)
    # Defaults were bound at def time, so patch the checkers too.
    real_cedict, real_mmah = download.check_cedict, download.check_mmah
    monkeypatch.setattr(download, "check_cedict", lambda t: real_cedict(t, 1))
    monkeypatch.setattr(download, "check_mmah", lambda t: real_mmah(t, 1))
    real_unihan = download.check_unihan
    monkeypatch.setattr(download, "check_unihan", lambda t: real_unihan(t, fields=UNIHAN_FEW))
    real_shenyin = download.check_shenyin
    monkeypatch.setattr(download, "check_shenyin", lambda t: real_shenyin(t, 1))
    for name in ("HSK_WORDS", "HSK_CHARACTERS", "SHIBERU_SIMPLIFIED", "SHIBERU_TRADITIONAL"):
        small = dataclasses.replace(getattr(download, name), min_entries=1)
        monkeypatch.setattr(download, name, small)
    monkeypatch.setattr(download, "AUDIO_MIN_FILES", {"64k/hsk": 2, "64k/syllabs": 4})
    monkeypatch.setattr(download, "fetch_commit", lambda *_: fake_recordings(_[-1]))


def fake_recordings(folder: Path, readme: str = "* Audio-CMN (CCBYSA-4.0, 2015), Chen Wang, Yue Tan", syllables: str = "xing2 hang2 chang2 zhang3") -> None:
    """audio-cmn in small: words named by spelling, syllables by pinyin."""
    for part, names in {"64k/hsk": "行 长", "64k/syllabs": syllables}.items():
        (folder / part).mkdir(parents=True)
        for name in names.split():
            (folder / part / f"cmn-{name}.mp3").write_bytes(name.encode("utf-8"))
    (folder / "README.md").write_text(readme, "utf-8")


def fake_fetch(url: str) -> bytes:
    """Return the sample file that matches a source URL."""
    if url == download.MMAH_URL:
        return MMAH_SAMPLE.encode("utf-8")
    if url.endswith("/wordlist.txt"):
        return HSK_WORDS_SAMPLE.encode("utf-8")
    if url.endswith("/charlist.txt"):
        return HSK_CHARACTERS_SAMPLE.encode("utf-8")
    if url.startswith(download.SHIBERU_BASE_URL) and url.endswith(".tsv.gz"):
        return gzip.compress(SHIBERU_SAMPLE.encode("utf-8"))
    if url.startswith(download.SHIBERU_BASE_URL) and url.endswith("-README.txt"):
        return SHIBERU_README
    if url == download.UNIHAN_URL:
        return UNIHAN_ZIP
    if url == download.SHENYIN_URL:
        return SHENYIN_SAMPLE.encode("utf-8")
    raise AssertionError(f"unexpected URL {url}")


def test_prepare_cedict_missing_gz_returns_none(tmp_path: Path) -> None:
    assert download.prepare_cedict(tmp_path, force=False, now="t") is None
    assert not (tmp_path / download.CEDICT_OUT_NAME).exists()


def test_prepare_cedict_unzips(tmp_path: Path, small_minimums: None) -> None:
    (tmp_path / download.CEDICT_GZ_NAME).write_bytes(
        gzip.compress(CEDICT_SAMPLE.encode("utf-8"))
    )
    record = download.prepare_cedict(tmp_path, force=False, now="t")
    assert record is not None
    assert record["cedict_date"] == "2026-12-14T02:06:03Z"
    assert (tmp_path / download.CEDICT_OUT_NAME).read_text("utf-8") == CEDICT_SAMPLE


def test_download_mmah_skips_existing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / download.MMAH_OUT_NAME).write_text("existing")

    def no_network(url: str) -> bytes:
        raise AssertionError("should not fetch")

    monkeypatch.setattr(download, "fetch", no_network)
    assert download.download_mmah(tmp_path, force=False, now="t") is None


def test_download_mmah_fetches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    monkeypatch.setattr(download, "fetch", lambda url: MMAH_SAMPLE.encode("utf-8"))
    record = download.download_mmah(tmp_path, force=False, now="t")
    assert record is not None
    assert record["entries"] == 4
    assert record["commit"] == download.MMAH_COMMIT


def test_download_hsk_fetches_pinned_commit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    seen: list[str] = []

    def recording_fetch(url: str) -> bytes:
        seen.append(url)
        return fake_fetch(url)

    monkeypatch.setattr(download, "fetch", recording_fetch)
    record = download.download_hsk(download.HSK_WORDS, tmp_path, force=False, now="t")
    assert record is not None
    assert seen == [
        "https://raw.githubusercontent.com/elkmovie/hsk30/"
        "7f3d4fdcfcb6e826001df062747c943d1fa8160e/wordlist.txt"
    ]
    assert record["entries"] == 13
    assert record["commit"] == download.HSK30_COMMIT
    assert record["license"] == "MIT, (c) 2021 Pleco Inc."
    saved = (tmp_path / "hsk30_wordlist.txt").read_text("utf-8")
    assert saved == HSK_WORDS_SAMPLE


def test_download_hsk_skips_existing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / download.HSK_CHARACTERS.out_name).write_text("existing")

    def no_network(url: str) -> bytes:
        raise AssertionError("should not fetch")

    monkeypatch.setattr(download, "fetch", no_network)
    assert (
        download.download_hsk(download.HSK_CHARACTERS, tmp_path, force=False, now="t")
        is None
    )


def test_download_hsk_bad_file_is_not_saved(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(download, "fetch", lambda url: b"<html>404</html>")
    with pytest.raises(ValueError):
        download.download_hsk(download.HSK_WORDS, tmp_path, force=False, now="t")
    assert not (tmp_path / download.HSK_WORDS.out_name).exists()


def test_download_shiberu_fetches_versioned_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    seen: list[str] = []

    def recording_fetch(url: str) -> bytes:
        seen.append(url)
        return fake_fetch(url)

    monkeypatch.setattr(download, "fetch", recording_fetch)
    record = download.download_shiberu(
        download.SHIBERU_TRADITIONAL, tmp_path, force=False, now="t"
    )
    assert record is not None
    assert seen == [
        "https://shiberu.app/data/frequency/zh-hant-frequency-2026.tsv.gz",
        "https://shiberu.app/data/frequency/zh-hant-frequency-2026-README.txt",
    ]
    assert record["entries"] == 7
    assert record["license"] == "CC BY-SA 4.0"
    assert record["readme_sha256"] == download.sha256_hex(SHIBERU_README)
    # The list is saved unzipped; the README is saved next to it.
    saved = (tmp_path / "shiberu_zh_hant_frequency_2026.tsv").read_text("utf-8")
    assert saved == SHIBERU_SAMPLE
    readme = (tmp_path / "shiberu_zh_hant_frequency_2026_README.txt").read_bytes()
    assert readme == SHIBERU_README


def test_download_shiberu_never_uses_latest_links(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    seen: list[str] = []
    monkeypatch.setattr(download, "fetch", lambda url: seen.append(url) or fake_fetch(url))
    download.download_shiberu(download.SHIBERU_SIMPLIFIED, tmp_path, force=False, now="t")
    assert seen and not any("latest" in url for url in seen)


def test_download_shiberu_skips_when_both_files_exist(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / download.SHIBERU_SIMPLIFIED.out_name).write_text("existing")
    (tmp_path / download.SHIBERU_SIMPLIFIED.readme_out_name).write_text("existing")

    def no_network(url: str) -> bytes:
        raise AssertionError("should not fetch")

    monkeypatch.setattr(download, "fetch", no_network)
    assert (
        download.download_shiberu(download.SHIBERU_SIMPLIFIED, tmp_path, False, "t")
        is None
    )


def test_download_shiberu_refetches_when_readme_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    (tmp_path / download.SHIBERU_SIMPLIFIED.out_name).write_text("existing")
    monkeypatch.setattr(download, "fetch", fake_fetch)
    record = download.download_shiberu(
        download.SHIBERU_SIMPLIFIED, tmp_path, force=False, now="t"
    )
    assert record is not None
    assert (tmp_path / download.SHIBERU_SIMPLIFIED.readme_out_name).exists()


def test_download_shiberu_stops_if_license_changed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    def changed_license(url: str) -> bytes:
        if url.endswith("-README.txt"):
            return b"Licence: all rights reserved"
        return fake_fetch(url)

    monkeypatch.setattr(download, "fetch", changed_license)
    with pytest.raises(ValueError, match="CC BY-SA 4.0"):
        download.download_shiberu(download.SHIBERU_SIMPLIFIED, tmp_path, False, "t")
    assert not (tmp_path / download.SHIBERU_SIMPLIFIED.out_name).exists()
    assert not (tmp_path / download.SHIBERU_SIMPLIFIED.readme_out_name).exists()


def test_download_unihan_fetches_pinned_version(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    seen: list[str] = []
    monkeypatch.setattr(download, "fetch", lambda url: seen.append(url) or fake_fetch(url))
    record = download.download_unihan(tmp_path, force=False, now="t")
    assert record is not None
    assert seen == ["https://www.unicode.org/Public/18.0.0/ucd/Unihan.zip"]
    assert record["unicode_version"] == "18.0.0"
    assert record["license"] == "Unicode License v3"
    assert record["zip_sha256"] == download.sha256_hex(UNIHAN_ZIP)
    assert record["field_lines"]["kHanyuPinlu"] == 4
    # Only the readings file is kept, unzipped.
    assert (tmp_path / "unihan_readings.txt").read_text("utf-8") == UNIHAN_SAMPLE
    assert [path.name for path in tmp_path.iterdir()] == ["unihan_readings.txt"]


def test_download_unihan_skips_existing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / download.UNIHAN_OUT_NAME).write_text("existing")

    def no_network(url: str) -> bytes:
        raise AssertionError("should not fetch")

    monkeypatch.setattr(download, "fetch", no_network)
    assert download.download_unihan(tmp_path, force=False, now="t") is None


def test_download_unihan_wrong_version_is_not_saved(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    old = make_zip({"Unihan_Readings.txt": UNIHAN_SAMPLE.replace("18.0.0", "17.0.0")})
    monkeypatch.setattr(download, "fetch", lambda url: old)
    with pytest.raises(ValueError):
        download.download_unihan(tmp_path, force=False, now="t")
    assert not (tmp_path / download.UNIHAN_OUT_NAME).exists()


def test_download_shenyin_fetches_pinned_revision(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    seen: list[str] = []
    monkeypatch.setattr(download, "fetch", lambda url: seen.append(url) or fake_fetch(url))
    record = download.download_shenyin(tmp_path, force=False, now="t")
    assert record is not None
    assert seen == ["https://zh.wikisource.org/w/index.php?oldid=2550568&action=raw"]
    assert record["wikisource_revision"] == 2550568
    assert record["license"].startswith("Public domain")
    assert record["entries"] == 3
    assert (tmp_path / "shenyin_1985.txt").read_text("utf-8") == SHENYIN_SAMPLE


def test_download_shenyin_skips_existing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / download.SHENYIN_OUT_NAME).write_text("existing")

    def no_network(url: str) -> bytes:
        raise AssertionError("should not fetch")

    monkeypatch.setattr(download, "fetch", no_network)
    assert download.download_shenyin(tmp_path, force=False, now="t") is None


def test_download_shenyin_without_license_mark_is_not_saved(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    unmarked = SHENYIN_SAMPLE.replace("{{PD-CN}}", "").encode("utf-8")
    monkeypatch.setattr(download, "fetch", lambda url: unmarked)
    with pytest.raises(ValueError):
        download.download_shenyin(tmp_path, force=False, now="t")
    assert not (tmp_path / download.SHENYIN_OUT_NAME).exists()


def test_main_records_earlier_sources_when_a_later_one_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    def characters_broken(url: str) -> bytes:
        if url.endswith("/charlist.txt"):
            return b"<html>404</html>"
        return fake_fetch(url)

    monkeypatch.setattr(download, "fetch", characters_broken)
    with pytest.raises(ValueError):
        download.main([], raw_dir=tmp_path)
    manifest = json.loads((tmp_path / download.MANIFEST_NAME).read_text("utf-8"))
    assert set(manifest) == {"makemeahanzi-dictionary", "hsk30-words"}


def test_main_writes_files_and_manifest(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    (tmp_path / download.CEDICT_GZ_NAME).write_bytes(
        gzip.compress(CEDICT_SAMPLE.encode("utf-8"))
    )
    monkeypatch.setattr(download, "fetch", fake_fetch)
    assert download.main([], raw_dir=tmp_path) == 0
    manifest = json.loads((tmp_path / download.MANIFEST_NAME).read_text("utf-8"))
    assert set(manifest) == {
        "cc-cedict",
        "makemeahanzi-dictionary",
        "hsk30-words",
        "hsk30-characters",
        "shiberu-simplified",
        "shiberu-traditional",
        "unihan-readings",
        "shenyin-1985",
        "audio-cmn",
    }
    assert (manifest["audio-cmn"]["commit"], manifest["audio-cmn"]["recordings"]) == (download.AUDIO_COMMIT, {"64k/hsk": 2, "64k/syllabs": 4})


@pytest.mark.parametrize("change", [{"readme": "CC-by-nc"}, {"syllables": "xing2 hang2 chang2"}, {"syllables": "xing2 xing3 chang2 zhang3"}])
def test_recordings_with_another_license_or_missing_files_are_not_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None, change: dict[str, str]
) -> None:
    monkeypatch.setattr(download, "fetch_commit", lambda *_: fake_recordings(_[-1], **change))
    with pytest.raises(ValueError):
        download.download_audio(tmp_path, force=False, now="t")
    assert list(tmp_path.iterdir()) == []


def test_main_returns_1_when_cedict_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, small_minimums: None
) -> None:
    monkeypatch.setattr(download, "fetch", fake_fetch)
    assert download.main([], raw_dir=tmp_path) == 1
    assert (tmp_path / download.MMAH_OUT_NAME).exists()
    assert (tmp_path / download.HSK_WORDS.out_name).exists()
