"""pipeline.audio: which clips may be installed beside the app's data."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline.audio import install
from pipeline.build import sha256

WORDS = [{"simplified": "银行", "pinyin": "yin2 hang2", "entries": [{"pinyin": "yin2 hang2"}]}]
SOUND = b"not really an mp3"
NAME = f"zf_001/{sha256(SOUND)[:20]}.mp3"


def folder(root: Path, pinyin: str = "yin2 hang2", name: str = NAME) -> tuple[Path, Path, Path]:
    """A clips folder with one clip, the lesson words and an output folder."""
    clips = root / "clips"
    (clips / "zf_001").mkdir(parents=True)
    (clips / NAME).write_bytes(SOUND)
    manifest = {
        "version": 1,
        "voices": [{"id": "zf_001", "label": "female"}],
        "clips": [{"word": "银行", "pinyin": pinyin, "files": {"zf_001": name}}],
    }
    (clips / "manifest.json").write_text(json.dumps(manifest), "utf-8")
    (root / "lesson_words.json").write_text(json.dumps(WORDS), "utf-8")
    return clips, root / "app" / "audio", root / "lesson_words.json"


def test_installs_the_manifest_and_only_the_files_it_names(tmp_path: Path) -> None:
    clips, output, words = folder(tmp_path)
    (clips / "zf_001" / "leftover.mp3").write_bytes(b"old")
    output.mkdir(parents=True)
    (output / "manifest.json").write_text("{}", "utf-8")
    (output / "stale.mp3").write_bytes(b"old")
    assert install(clips, output, words) == []
    assert sorted(p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file()) == ["manifest.json", NAME]
    assert (output / NAME).read_bytes() == SOUND


@pytest.mark.parametrize(
    ("change", "problem"),
    [
        ({"pinyin": "yin2 xing2"}, "no such word with this reading"),
        ({"name": "zf_001/0123456789abcdef0123.mp3"}, "is missing"),
        ({"name": "../outside.mp3"}, "not an mp3 path inside"),
    ],
)
def test_refuses_a_bad_clip_and_copies_nothing(tmp_path: Path, change: dict[str, str], problem: str) -> None:
    clips, output, words = folder(tmp_path, **change)
    (tmp_path / "outside.mp3").write_bytes(SOUND)
    problems = install(clips, output, words)
    assert len(problems) == 1 and problem in problems[0]
    assert not output.exists()


def test_refuses_a_link_out_of_the_folder(tmp_path: Path) -> None:
    clips, output, words = folder(tmp_path)
    (tmp_path / "private.mp3").write_bytes(SOUND)
    (clips / NAME).unlink()
    (clips / NAME).symlink_to(tmp_path / "private.mp3")
    assert "leads outside" in install(clips, output, words)[0]


def test_refuses_a_file_changed_after_it_was_named(tmp_path: Path) -> None:
    clips, output, words = folder(tmp_path)
    (clips / NAME).write_bytes(b"a different recording")
    assert "content hash" in install(clips, output, words)[0]


def test_never_replaces_a_folder_that_is_not_a_clip_install(tmp_path: Path) -> None:
    clips, output, words = folder(tmp_path)
    output.mkdir(parents=True)
    (output / "notes.txt").write_text("keep", "utf-8")
    assert "not replacing" in install(clips, output, words)[0]
    assert (output / "notes.txt").read_text("utf-8") == "keep"
