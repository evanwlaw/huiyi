"""Fetch raw source data into data/raw/ and record where it came from.

Sources:
- CC-CEDICT (CC BY-SA 4.0). MDBG prohibits scripted access, so you download
  the .gz by hand into data/raw/. This script checks it and unzips it.
- Make Me a Hanzi dictionary.txt, fetched from GitHub at a pinned commit.
- HSK 3.0 word and character lists (elkmovie/hsk30, MIT, (c) 2021 Pleco Inc.),
  fetched from GitHub at a pinned commit. OCR'd from the official Ministry of
  Education standard GF0025-2021.
- Shiberu word frequency lists 2026 (CC BY-SA 4.0): simplified (mainland) and
  traditional (Taiwan). The versioned .tsv.gz is unzipped; each list's README
  is saved next to it, because it holds the source credits the license asks
  to keep with copies.
- Unihan (Unicode License v3), pinned to Unicode 18.0.0. Only
  Unihan_Readings.txt is kept from the zip: character readings and how often
  each reading is used.
- 普通话异读词审音表 (1985, public domain as a Chinese government document),
  Wikisource's transcription at a pinned revision. The official ruling on
  mainland readings of characters with disputed pronunciations.
- audio-cmn (CC BY-SA 4.0), human recordings of words and syllables, from
  GitHub at a pinned commit. Needs git. About 123 MB.

Usage: python -m pipeline.download [--force]
"""

from __future__ import annotations

import argparse
import datetime
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

import requests

from pipeline.parse_shiberu import HEADER as SHIBERU_COLUMNS, parse_frequency

RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw"
MANIFEST_NAME = "sources.json"
USER_AGENT = "huiyi-data-pipeline/0.1"
TIMEOUT_SECONDS = 60

CEDICT_PAGE = "https://www.mdbg.net/chinese/dictionary?page=cedict"
CEDICT_URL = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz"
CEDICT_GZ_NAME = "cedict_1_0_ts_utf-8_mdbg.txt.gz"
CEDICT_OUT_NAME = "cedict_ts.u8"
CEDICT_MIN_ENTRIES = 100_000

MMAH_COMMIT = "bddc96d41bef78427ed0e034e9f7e31d71fd1b92"
MMAH_URL = (
    "https://raw.githubusercontent.com/skishore/makemeahanzi/"
    f"{MMAH_COMMIT}/dictionary.txt"
)
MMAH_OUT_NAME = "makemeahanzi_dictionary.txt"
MMAH_MIN_ENTRIES = 9_000

HSK30_COMMIT = "7f3d4fdcfcb6e826001df062747c943d1fa8160e"
HSK30_BASE_URL = f"https://raw.githubusercontent.com/elkmovie/hsk30/{HSK30_COMMIT}/"


@dataclass(frozen=True)
class HskFile:
    """One HSK 3.0 list: where it lives, where it goes, and what it must contain."""

    remote_name: str
    out_name: str
    headings: tuple[str, ...]
    min_entries: int


# Levels 7-9 are one combined group in the official standard ("七一九级").
HSK_WORDS = HskFile(
    remote_name="wordlist.txt",
    out_name="hsk30_wordlist.txt",
    headings=(
        "一级词汇表", "二级词汇表", "三级词汇表",
        "四级词汇表", "五级词汇表", "六级词汇表", "七一九级词汇表",
    ),
    min_entries=11_000,
)
# The character list ends with three handwriting lists: characters learners
# should be able to write by hand at the elementary, intermediate and advanced
# stages (初等 / 中等 / 高等手写字表).
HSK_CHARACTERS = HskFile(
    remote_name="charlist.txt",
    out_name="hsk30_charlist.txt",
    headings=(
        "一级汉字表", "二级汉字表", "三级汉字表",
        "四级汉字表", "五级汉字表", "六级汉字表", "七一九级汉字表",
        "初等手写字表", "中等手写字表", "高等手写字表",
    ),
    min_entries=4_000,
)

SHIBERU_BASE_URL = "https://shiberu.app/data/frequency/"
SHIBERU_HEADER = "\t".join(SHIBERU_COLUMNS)


@dataclass(frozen=True)
class ShiberuList:
    """One Shiberu frequency list: its versioned files and expected size."""

    name: str
    remote_stem: str
    out_name: str
    readme_out_name: str
    min_entries: int


# Versioned file names ("-2026"), never the "-latest" links, so every build
# uses the same data. The SHA-256 in sources.json pins the exact bytes.
SHIBERU_SIMPLIFIED = ShiberuList(
    name="Shiberu Chinese (Mandarin) Word Frequency List 2026",
    remote_stem="zh-frequency-2026",
    out_name="shiberu_zh_frequency_2026.tsv",
    readme_out_name="shiberu_zh_frequency_2026_README.txt",
    min_entries=75_000,
)
SHIBERU_TRADITIONAL = ShiberuList(
    name="Shiberu Traditional Chinese (Taiwan) Word Frequency List 2026",
    remote_stem="zh-hant-frequency-2026",
    out_name="shiberu_zh_hant_frequency_2026.tsv",
    readme_out_name="shiberu_zh_hant_frequency_2026_README.txt",
    min_entries=55_000,
)

UNICODE_VERSION = "18.0.0"
UNIHAN_URL = f"https://www.unicode.org/Public/{UNICODE_VERSION}/ucd/Unihan.zip"
UNIHAN_LICENSE_URL = "https://www.unicode.org/license.txt"
UNIHAN_MEMBER = "Unihan_Readings.txt"
UNIHAN_OUT_NAME = "unihan_readings.txt"
# Fields the merge uses; each must be present, with at least this many lines.
UNIHAN_FIELDS = {
    "kHanyuPinlu": 3_000,
    "kHanyuPinyin": 30_000,
    "kMandarin": 40_000,
    "kXHC1983": 10_000,
}
# U+4E2A<tab>kMandarin<tab>gè
UNIHAN_LINE = re.compile(r"^U\+[0-9A-F]{4,6}\t\w+\t\S")

# 普通话异读词审音表 (1985): the official mainland ruling on characters with
# disputed readings (期 qī everywhere; 场 cháng in 一场雨). The government's
# PDF is a scan, so we use Wikisource's transcription, pinned to one revision.
SHENYIN_REVISION = 2550568  # 2025-04-13
SHENYIN_URL = f"https://zh.wikisource.org/w/index.php?oldid={SHENYIN_REVISION}&action=raw"
SHENYIN_LICENSE_URL = "https://zh.wikisource.org/wiki/Template:PD-PRC-exempt"
SHENYIN_OUT_NAME = "shenyin_1985.txt"
SHENYIN_MIN_ENTRIES = 800
SHENYIN_LICENSE_MARKS = ("{{PD-CN}}", "{{PD-PRC-exempt}}")

# Traditional Simplified [pin1 yin1] /def 1/def 2/
CEDICT_LINE = re.compile(r"^\S+ \S+ \[[^\]]*\] /.*/$")
# Number, then a space (words) or a tab (characters), then the entry: "238 门"
HSK_LINE = re.compile(r"^\d+[ \t]\S")


AUDIO_URL = "https://github.com/hugolpz/audio-cmn"
AUDIO_COMMIT = "3b48e380c5eb5d23c1d3d815d52c182a812c81c8"
AUDIO_OUT_NAME = "audio-cmn"
AUDIO_LICENSE = "CCBYSA-4.0"  # as its README writes it
AUDIO_MIN_FILES = {"64k/hsk": 8_500, "64k/syllabs": 1_700}


def fetch(url: str) -> bytes:
    """Download url and return the response body. Raises on HTTP errors."""
    response = requests.get(
        url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_SECONDS
    )
    response.raise_for_status()
    return response.content


def gunzip(data: bytes) -> bytes:
    """Gzip-compressed bytes in, decompressed bytes out."""
    return gzip.decompress(data)


def sha256_hex(data: bytes) -> str:
    """Bytes in, hex SHA-256 digest out."""
    return hashlib.sha256(data).hexdigest()


def check_cedict(text: str, min_entries: int = CEDICT_MIN_ENTRIES) -> dict[str, str]:
    """CC-CEDICT text in, its '#! key=value' header as a dict out.

    Raises ValueError if the header has no date, a data line is malformed,
    or there are fewer than min_entries entries.
    """
    header: dict[str, str] = {}
    entries = 0
    for number, line in enumerate(text.splitlines(), start=1):
        if line.startswith("#! ") and "=" in line:
            key, _, value = line[3:].partition("=")
            header[key.strip()] = value.strip()
        elif line.startswith("#") or not line.strip():
            continue
        elif CEDICT_LINE.match(line):
            entries += 1
        else:
            raise ValueError(f"CC-CEDICT line {number} is malformed: {line!r}")
    if "date" not in header:
        raise ValueError("CC-CEDICT header has no '#! date=' line")
    if entries < min_entries:
        raise ValueError(f"CC-CEDICT has {entries} entries, expected >= {min_entries}")
    return header


def check_mmah(text: str, min_entries: int = MMAH_MIN_ENTRIES) -> int:
    """Make Me a Hanzi dictionary.txt text in, number of entries out.

    Raises ValueError if a line isn't a JSON object with a 'character' key,
    or there are fewer than min_entries entries.
    """
    entries = 0
    for number, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f"Make Me a Hanzi line {number} is not JSON") from error
        if not isinstance(entry, dict) or "character" not in entry:
            raise ValueError(f"Make Me a Hanzi line {number} has no 'character'")
        entries += 1
    if entries < min_entries:
        raise ValueError(
            f"Make Me a Hanzi has {entries} entries, expected >= {min_entries}"
        )
    return entries


def check_hsk(text: str, headings: tuple[str, ...], min_entries: int) -> int:
    """HSK 3.0 list text in, number of numbered entries out.

    Raises ValueError if a level heading is missing, a line is neither a
    comment, blank, heading nor numbered entry, or there are too few entries.
    """
    entries = 0
    found_headings: set[str] = set()
    for line_number, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped in headings:
            found_headings.add(stripped)
        elif HSK_LINE.match(line):
            entries += 1
        else:
            raise ValueError(f"HSK line {line_number} is malformed: {line!r}")
    missing = [heading for heading in headings if heading not in found_headings]
    if missing:
        raise ValueError(f"HSK list is missing headings: {missing}")
    if entries < min_entries:
        raise ValueError(f"HSK list has {entries} entries, expected >= {min_entries}")
    return entries


def check_shiberu(text: str, min_entries: int) -> int:
    """Shiberu frequency TSV text in, number of words out.

    Raises ValueError if the header isn't 'rank, lemma, per_million', a row
    doesn't have three columns, ranks don't run 1, 2, 3, ..., a frequency
    isn't a number, or there are fewer than min_entries rows.
    """
    lines = text.splitlines()
    if not lines or lines[0] != SHIBERU_HEADER:
        raise ValueError(f"Shiberu header is not {SHIBERU_HEADER!r}")
    entries = 0
    for line_number, line in enumerate(lines[1:], start=2):
        columns = line.split("\t")
        if len(columns) != 3:
            raise ValueError(f"Shiberu line {line_number} is malformed: {line!r}")
        rank, _lemma, per_million = columns
        if rank != str(entries + 1):
            raise ValueError(f"Shiberu line {line_number}: rank {rank!r} out of order")
        try:
            parse_frequency(per_million)
        except ValueError as error:
            raise ValueError(f"Shiberu line {line_number}: {error}") from error
        entries += 1
    if entries < min_entries:
        raise ValueError(f"Shiberu list has {entries} words, expected >= {min_entries}")
    return entries


def check_unihan(
    text: str, version: str = UNICODE_VERSION, fields: dict[str, int] = UNIHAN_FIELDS
) -> dict[str, int]:
    """Unihan_Readings.txt text in, number of lines per needed field out.

    Raises ValueError if the header names another Unicode version, a data
    line is malformed, or a needed field has fewer lines than expected.
    """
    if f"# Unicode Version {version}" not in text[:2000]:
        raise ValueError(f"Unihan file is not Unicode {version}")
    counts = dict.fromkeys(fields, 0)
    for line_number, line in enumerate(text.splitlines(), start=1):
        if not line.strip() or line.startswith("#"):
            continue
        if not UNIHAN_LINE.match(line):
            raise ValueError(f"Unihan line {line_number} is malformed: {line!r}")
        field = line.split("\t", 2)[1]
        if field in counts:
            counts[field] += 1
    too_few = {field: n for field, n in counts.items() if n < fields[field]}
    if too_few:
        raise ValueError(f"Unihan fields with too few lines: {too_few}")
    return counts


def check_shenyin(text: str, min_entries: int = SHENYIN_MIN_ENTRIES) -> int:
    """审音表 wikitext in, number of entry lines (lines starting with a character) out.

    Raises ValueError if it isn't the 1985 table, no longer carries its
    public-domain license mark, or has fewer entries than expected.
    """
    header = text[:600]
    if "title = 普通话异读词审音表" not in header or "year = 1985" not in header:
        raise ValueError("审音表 file is not the 1985 table")
    if not any(mark in text for mark in SHENYIN_LICENSE_MARKS):
        raise ValueError("审音表 page no longer carries its public-domain license mark")
    entries = sum(1 for line in text.splitlines() if line and "一" <= line[0] <= "鿿")
    if entries < min_entries:
        raise ValueError(f"审音表 has {entries} entries, expected at least {min_entries}")
    return entries


def unzip_member(data: bytes, member: str) -> bytes:
    """Zip archive bytes and a file name in, that file's bytes out."""
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        return archive.read(member)


def save_atomic(data: bytes, dest: Path) -> None:
    """Write data to dest so that dest is either the old file or the full new one."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=dest.parent, prefix=f".{dest.name}.", suffix=".tmp"
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as tmp_file:
            tmp_file.write(data)
            tmp_file.flush()
            os.fsync(tmp_file.fileno())
        os.replace(tmp_path, dest)
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def make_record(
    url: str, data: bytes, retrieved_at: str, extra: dict[str, Any]
) -> dict[str, Any]:
    """Source details in, one manifest entry (url, date, hash, size, extras) out."""
    return {
        "url": url,
        "retrieved_at": retrieved_at,
        "sha256": sha256_hex(data),
        "bytes": len(data),
        **extra,
    }


def prepare_cedict(raw_dir: Path, force: bool, now: str) -> dict[str, Any] | None:
    """Check and unzip the hand-downloaded CC-CEDICT .gz in raw_dir.

    Returns a manifest record, or None if skipped or the .gz is missing.
    """
    gz_path = raw_dir / CEDICT_GZ_NAME
    out_path = raw_dir / CEDICT_OUT_NAME
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    if not gz_path.exists():
        print(
            f"MISSING {gz_path}\n"
            f"  MDBG does not allow scripted downloads. Download it by hand from\n"
            f"  {CEDICT_PAGE}\n"
            f"  ({CEDICT_URL})\n"
            f"  and save it as {gz_path}, then run this again."
        )
        return None
    data = gunzip(gz_path.read_bytes())
    header = check_cedict(data.decode("utf-8"))
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} (CC-CEDICT {header.get('date')})")
    return make_record(
        CEDICT_URL,
        data,
        now,
        {
            "file": out_path.name,
            "license": "CC BY-SA 4.0",
            "cedict_date": header["date"],
            "cedict_entries_header": header.get("entries", ""),
        },
    )


def download_mmah(raw_dir: Path, force: bool, now: str) -> dict[str, Any] | None:
    """Fetch Make Me a Hanzi dictionary.txt into raw_dir.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / MMAH_OUT_NAME
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    data = fetch(MMAH_URL)
    entries = check_mmah(data.decode("utf-8"))
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} ({entries} entries)")
    return make_record(
        MMAH_URL,
        data,
        now,
        {"file": out_path.name, "commit": MMAH_COMMIT, "entries": entries},
    )


def download_hsk(
    hsk_file: HskFile, raw_dir: Path, force: bool, now: str
) -> dict[str, Any] | None:
    """Fetch one HSK 3.0 list from elkmovie/hsk30 into raw_dir.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / hsk_file.out_name
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    url = HSK30_BASE_URL + hsk_file.remote_name
    data = fetch(url)
    entries = check_hsk(data.decode("utf-8"), hsk_file.headings, hsk_file.min_entries)
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} ({entries} entries)")
    return make_record(
        url,
        data,
        now,
        {
            "file": out_path.name,
            "commit": HSK30_COMMIT,
            "license": "MIT, (c) 2021 Pleco Inc.",
            "entries": entries,
        },
    )


def download_shiberu(
    shiberu_list: ShiberuList, raw_dir: Path, force: bool, now: str
) -> dict[str, Any] | None:
    """Fetch one Shiberu list (.tsv.gz, unzipped) and its README into raw_dir.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / shiberu_list.out_name
    readme_path = raw_dir / shiberu_list.readme_out_name
    if out_path.exists() and readme_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    url = f"{SHIBERU_BASE_URL}{shiberu_list.remote_stem}.tsv.gz"
    readme_url = f"{SHIBERU_BASE_URL}{shiberu_list.remote_stem}-README.txt"
    data = gunzip(fetch(url))
    entries = check_shiberu(data.decode("utf-8"), shiberu_list.min_entries)
    readme = fetch(readme_url)
    if b"CC BY-SA 4.0" not in readme:
        raise ValueError(f"{readme_url} no longer states CC BY-SA 4.0; check the license")
    save_atomic(readme, readme_path)
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} ({entries} words)")
    return make_record(
        url,
        data,
        now,
        {
            "file": out_path.name,
            "name": shiberu_list.name,
            "license": "CC BY-SA 4.0",
            "readme_url": readme_url,
            "readme_file": readme_path.name,
            "readme_sha256": sha256_hex(readme),
            "entries": entries,
        },
    )


def download_unihan(raw_dir: Path, force: bool, now: str) -> dict[str, Any] | None:
    """Fetch Unihan.zip for the pinned Unicode version; save its readings file.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / UNIHAN_OUT_NAME
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    archive = fetch(UNIHAN_URL)
    data = unzip_member(archive, UNIHAN_MEMBER)
    counts = check_unihan(data.decode("utf-8"))
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} (Unicode {UNICODE_VERSION})")
    return make_record(
        UNIHAN_URL,
        data,
        now,
        {
            "file": out_path.name,
            "zip_member": UNIHAN_MEMBER,
            "zip_sha256": sha256_hex(archive),
            "unicode_version": UNICODE_VERSION,
            "license": "Unicode License v3",
            "license_url": UNIHAN_LICENSE_URL,
            "field_lines": counts,
        },
    )


def download_shenyin(raw_dir: Path, force: bool, now: str) -> dict[str, Any] | None:
    """Fetch the pinned Wikisource revision of the 1985 审音表 and save it.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / SHENYIN_OUT_NAME
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    data = fetch(SHENYIN_URL)
    entries = check_shenyin(data.decode("utf-8"))
    save_atomic(data, out_path)
    print(f"ok    {out_path.name} ({entries} entries, revision {SHENYIN_REVISION})")
    return make_record(
        SHENYIN_URL,
        data,
        now,
        {
            "file": out_path.name,
            "wikisource_revision": SHENYIN_REVISION,
            "license": "Public domain (PRC Copyright Law, Article 5(1): official document)",
            "license_url": SHENYIN_LICENSE_URL,
            "entries": entries,
        },
    )


def fetch_commit(url: str, commit: str, patterns: list[str], folder: Path) -> None:
    """Part of a git repository at one commit, written into a new folder. git
    refuses a file that is not exactly the one in that commit."""
    subprocess.run(["git", "init", "-q", str(folder)], check=True)
    for command in (
        ["remote", "add", "origin", url],
        ["sparse-checkout", "set", "--no-cone", *patterns],
        ["fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit],
        ["checkout", "-q", commit],
    ):
        subprocess.run(["git", "-C", str(folder), *command], check=True)
    shutil.rmtree(folder / ".git")


def check_audio(folder: Path) -> dict[str, int]:
    """audio-cmn's folder in; the number of recordings in each part out.

    Raises ValueError if recordings are missing, a word whose reading must be
    told apart (行, 长) has no syllable for it, or the license changed.
    """
    if AUDIO_LICENSE not in (folder / "README.md").read_text("utf-8"):
        raise ValueError(f"audio-cmn's README no longer states {AUDIO_LICENSE}; check the license")
    counts = {part: len(list((folder / part).glob("cmn-*.mp3"))) for part in AUDIO_MIN_FILES}
    for part, minimum in AUDIO_MIN_FILES.items():
        if counts[part] < minimum:
            raise ValueError(f"audio-cmn's {part} has only {counts[part]} recordings, expected {minimum}")
    for syllable in ("xing2", "hang2", "chang2", "zhang3"):
        if not (folder / "64k/syllabs" / f"cmn-{syllable}.mp3").is_file():
            raise ValueError(f"audio-cmn has no recording of {syllable}")
    return counts


def download_audio(raw_dir: Path, force: bool, now: str) -> dict[str, Any] | None:
    """Fetch the parts of audio-cmn the clips are built from, at the pinned
    commit, into raw_dir. git checks every file against that commit.

    Returns a manifest record, or None if skipped.
    """
    out_path = raw_dir / AUDIO_OUT_NAME
    if out_path.exists() and not force:
        print(f"skip  {out_path.name} (exists; use --force to redo)")
        return None
    raw_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=raw_dir) as scratch:
        folder = Path(scratch) / AUDIO_OUT_NAME
        fetch_commit(AUDIO_URL, AUDIO_COMMIT, ["/README.md", *(f"/{part}/" for part in AUDIO_MIN_FILES)], folder)
        counts = check_audio(folder)
        files = sorted(path for path in folder.rglob("*") if path.is_file())
        listing = "".join(f"{sha256_hex(path.read_bytes())}  {path.relative_to(folder).as_posix()}\n" for path in files)
        if out_path.exists():
            shutil.rmtree(out_path)
        folder.rename(out_path)
    print(f"ok    {out_path.name} ({sum(counts.values())} recordings)")
    return make_record(AUDIO_URL, listing.encode("utf-8"), now, {
        "folder": out_path.name,
        "sha256_of": "one line per file, sorted: its SHA-256, two spaces, its path",
        "bytes": sum(path.stat().st_size for path in out_path.rglob("*") if path.is_file()),
        "commit": AUDIO_COMMIT,
        "license": "CC BY-SA 4.0",
        "speakers": {"64k/hsk": "Yue Tan", "64k/syllabs": "Chen Wang"},
        "recordings": counts,
    })


def main(argv: list[str] | None = None, raw_dir: Path = RAW_DIR) -> int:
    """Command-line args in, exit code out (1 if a source is still missing)."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="redo existing files")
    args = parser.parse_args(argv)

    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    manifest_path = raw_dir / MANIFEST_NAME
    manifest: dict[str, Any] = (
        json.loads(manifest_path.read_text("utf-8")) if manifest_path.exists() else {}
    )

    steps: list[tuple[str, Callable[[], dict[str, Any] | None]]] = [
        ("cc-cedict", lambda: prepare_cedict(raw_dir, args.force, now)),
        ("makemeahanzi-dictionary", lambda: download_mmah(raw_dir, args.force, now)),
        ("hsk30-words", lambda: download_hsk(HSK_WORDS, raw_dir, args.force, now)),
        (
            "hsk30-characters",
            lambda: download_hsk(HSK_CHARACTERS, raw_dir, args.force, now),
        ),
        (
            "shiberu-simplified",
            lambda: download_shiberu(SHIBERU_SIMPLIFIED, raw_dir, args.force, now),
        ),
        (
            "shiberu-traditional",
            lambda: download_shiberu(SHIBERU_TRADITIONAL, raw_dir, args.force, now),
        ),
        ("unihan-readings", lambda: download_unihan(raw_dir, args.force, now)),
        ("shenyin-1985", lambda: download_shenyin(raw_dir, args.force, now)),
        ("audio-cmn", lambda: download_audio(raw_dir, args.force, now)),
    ]
    for name, step in steps:
        record = step()
        if record is not None:
            manifest[name] = record
            # Save after every source, so a later failure can't leave a saved
            # file without its record (a re-run would skip it as "exists").
            text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
            save_atomic(text.encode("utf-8"), manifest_path)

    missing = not (raw_dir / CEDICT_OUT_NAME).exists()
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
