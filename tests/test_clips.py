"""pipeline.clips: which recording a word may use, and what the sound code keeps."""

from __future__ import annotations

import json
import math
from array import array
from pathlib import Path
from typing import Any

import pytest

from pipeline import clips
from pipeline.build import sha256
from pipeline.clips import FRAME, LEAD, RATE, TAIL, choose, cut, parse_recordings, played_syllables, sound

RECORDED = {"血", "知道", "垃圾", "学生", "行", "同行", "东西", "女人", "们", "高中"}
SYLLABLES = {"xue4", "xue3", "hang2", "xing2", "chang2", "zhang3", "zhang2", "tong2", "ni2", "ni3", "hao3", "yi1", "yi2", "yi4", "yang4", "qi3",
             "bu2", "bu4", "shi4", "nv3", "ren2", "jv4", "wen2", "gao1", "zhong1", "guo2", "ba5"}


def word(simplified: str, pinyin: str, *others: tuple[str, str], own: str = "a meaning") -> dict[str, Any]:
    entries = [{"pinyin": p, "definitions": [d]} for p, d in [(pinyin, own), *others]]
    return {"simplified": simplified, "pinyin": pinyin, "character_readings": pinyin.split(), "entries": entries}


def chosen(record: dict[str, Any], heard: dict[tuple[str, str], bool] | None = None) -> dict[str, tuple[str, list[str]]]:
    """Each reading's kind of clip and the names of its source files."""
    return {c.pinyin: (c.kind, [f.split("cmn-")[1][:-4] for f in c.files]) for c in choose([record], RECORDED, SYLLABLES, heard or {})}


@pytest.mark.parametrize(
    ("record", "expected"),
    [
        (word("学生", "xue2 sheng5"), {"xue2 sheng5": ("word", ["学生"])}),
        # Several readings: only a file named by pinyin is certain.
        (word("行", "xing2", ("hang2", "row; line")), {"xing2": ("syllable", ["xing2"]), "hang2": ("syllable", ["hang2"])}),
        (word("长", "chang2", ("zhang3", "chief")), {"chang2": ("syllable", ["chang2"]), "zhang3": ("syllable", ["zhang3"])}),
        (word("同行", "tong2 hang2", ("tong2 xing2", "to journey together")), {"tong2 hang2": ("joined", ["tong2", "hang2"]), "tong2 xing2": ("joined", ["tong2", "xing2"])}),
        # dong1 xi1 is "east and west": the recording may be that, and no syllable has a light tone.
        (word("东西", "dong1 xi5", ("dong1 xi1", "east and west")), {}),
        (word("女人", "nü3 ren2", ("nü3 ren5", "wife")), {"nü3 ren2": ("joined", ["nv3", "ren2"])}),
        # A surname or a cross-reference is no second reading of the word.
        (word("高中", "gao1 zhong1", ("Gao1 zhong4", "surname Gaozhong")), {"gao1 zhong1": ("word", ["高中"])}),
        (word("吧", "ba5"), {}),  # the source's ba5 is five seconds of talk
        (word("句", "ju4"), {"ju4": ("syllable", ["jv4"])}),
        (word("中国", "Zhong1 guo2"), {"Zhong1 guo2": ("joined", ["zhong1", "guo2"])}),
        (word("清", "qing1"), {}),  # no recording of it: nothing stands in
    ],
)
def test_a_clip_is_only_used_for_the_reading_it_is_known_to_have(record: dict[str, Any], expected: dict[str, Any]) -> None:
    assert chosen(record) == expected


def test_what_someone_heard_decides() -> None:
    record = word("同行", "tong2 hang2", ("tong2 xing2", "to journey together"))
    assert chosen(record, {("同行", "tong2 hang2"): True})["tong2 hang2"] == ("word", ["同行"])
    assert chosen(word("学生", "xue2 sheng5"), {("学生", "xue2 sheng5"): False}) == {}


@pytest.mark.parametrize(
    ("spelling", "pinyin", "definitions", "expected"),
    [
        # CC-CEDICT's own entries. The recording of 血 says xuě, under a card that shows xuè.
        ("血", "xue4", ["blood (CL:滴[di1])", "colloquial pr. [xie3] or [xue3]"], {"xue4": ("syllable", ["xue4"])}),
        ("知道", "zhi1 dao4", ["to know", "to become aware of", "also pr. [zhi1dao5]"], {}),  # these syllables are not recorded here
        # A note of what is said in Taiwan holds nothing back.
        ("垃圾", "la1 ji1", ["trash; garbage", "Taiwan pr. [le4 se4]"], {"la1 ji1": ("word", ["垃圾"])}),
        ("垃圾", "la1 ji1", ["trash (Taiwan pr. [le4 se4], also pr. [la1 ji5])"], {}),  # made up: both notes in one
    ],
)
def test_a_second_pronunciation_noted_inside_an_entry_holds_the_recording_back(spelling: str, pinyin: str, definitions: list[str], expected: dict[str, Any]) -> None:
    record = word(spelling, pinyin)
    record["entries"][0]["definitions"] = definitions
    assert chosen(record) == expected
    assert chosen(record, {(spelling, pinyin): True}) == {pinyin: ("word", [spelling])}  # until someone hears it


@pytest.mark.parametrize(
    ("spelling", "pinyin", "played"),
    [
        ("你好", "ni3 hao3", ["ni2", "hao3"]),
        ("不是", "bu4 shi4", ["bu2", "shi4"]),
        ("一样", "yi1 yang4", ["yi2", "yang4"]),
        ("一起", "yi1 qi3", ["yi4", "qi3"]),
        ("展览馆", "zhan3 lan3 guan3", None),  # 2-2-3 or 3-2-3: depends on the word
        ("好文", "hao3 wen2", ["hao3", "wen2"]),
    ],
)
def test_joined_syllables_have_the_tones_the_word_is_said_with(spelling: str, pinyin: str, played: list[str] | None) -> None:
    assert played_syllables(spelling, pinyin, pinyin.split()) == played


@pytest.mark.parametrize("rows", ["行\txing2\tyse\tnote", "行\txing2\tyes\tnote\n行\txing2\tno\tnote"])
def test_a_mistyped_or_second_answer_is_refused(rows: str) -> None:
    with pytest.raises(ValueError):
        parse_recordings(rows)


def tone(seconds: float, volume: float) -> list[int]:
    return [round(32767 * volume * math.sin(i * 0.05)) for i in range(int(seconds * RATE))]


@pytest.mark.parametrize(
    ("background", "consonant"),
    [(0.0002, 0.0025), (0.004, 0.02)],  # an h that is barely there; a noisy recording
)
def test_the_cut_keeps_a_quiet_beginning_and_drops_a_click_and_the_background(background: float, consonant: float) -> None:
    # 0.3 s background, a click, 0.2 s background, a quiet consonant, a loud vowel, 0.4 s background
    parts = [tone(0.3, background), tone(0.03, 0.02), tone(0.2, background), tone(0.08, consonant), tone(0.4, 0.3), tone(0.4, background)]
    first, last = sound(array("h", sum(parts, [])))
    assert first * 10 == pytest.approx(530, abs=20)
    assert last * 10 == pytest.approx(1010, abs=30)


def test_every_clip_is_equally_loud() -> None:
    volumes = []
    for volume in (0.1, 0.5):
        kept = [s for s in cut(array("h", tone(0.2, 0.0002) + tone(0.4, volume) + tone(0.2, 0.0002))) if abs(s) > 0.02 * 32768]
        volumes.append(math.sqrt(sum(s * s for s in kept) / len(kept)) / 32768)
    assert volumes == pytest.approx([0.12, 0.12], abs=0.01)


def test_evening_out_the_volume_never_cuts_off_a_peak() -> None:
    quiet_with_a_peak = tone(0.2, 0.0002) + tone(0.4, 0.05) + tone(0.005, 0.6) + tone(0.4, 0.05) + tone(0.2, 0.0002)
    assert 0.85 * 32768 < max(abs(s) for s in cut(array("h", quiet_with_a_peak))) <= 0.91 * 32768


def test_without_ffmpeg_or_with_a_bad_folder_nothing_changes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    source, output = tmp_path / "source", tmp_path / "mine"
    for name in ("64k/hsk/cmn-学生.mp3", "64k/syllabs/cmn-ni3.mp3"):
        (source / name).parent.mkdir(parents=True, exist_ok=True)
        (source / name).write_bytes(b"x")
    output.mkdir()
    (output / "notes.txt").write_text("not a clip folder", "utf-8")
    (tmp_path / "lesson_words.json").write_text(json.dumps([word("学生", "xue2 sheng5")]), "utf-8")
    monkeypatch.setattr(clips, "decode", lambda path: array("h", tone(0.3, 0.3)))
    monkeypatch.setattr(clips, "encode", lambda samples, path: path.write_bytes(samples.tobytes()))
    for has_ffmpeg, said in ((None, "need ffmpeg"), ("/bin/ffmpeg", "not an earlier clip install")):
        monkeypatch.setattr(clips.shutil, "which", lambda name: has_ffmpeg)
        assert clips.main(["--source", str(source), "--output", str(output)]) == 1
        printed = capsys.readouterr().out
        assert said in printed and "ok " not in printed
        assert [path.name for path in output.iterdir()] == ["notes.txt"]


def test_two_readings_that_differ_by_a_capital_keep_their_own_sound(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """He2 and he2 are one file name on macOS. ffmpeg is replaced: CI has none."""
    monkeypatch.setattr(clips, "decode", lambda path: array("h", [len(path.name)] * FRAME))
    monkeypatch.setattr(clips, "cut", lambda samples: samples)
    monkeypatch.setattr(clips, "encode", lambda samples, path: path.write_bytes(samples.tobytes()))
    made = [clips.Clip("和", "he2", "syllable", ("a.mp3",)), clips.Clip("和", "He2", "syllable", ("longer.mp3",)), clips.Clip("你好", "ni3 hao3", "joined", ("a.mp3", "longer.mp3"))]
    clips.build(tmp_path, made, tmp_path / "out", "0123")
    manifest = json.loads((tmp_path / "out/manifest.json").read_text("utf-8"))
    sounds = {key: set((tmp_path / f"out/clips/{name}.mp3").read_bytes()) - {0} for part in ("recorded", "joined") for key, name in manifest[part].items()}
    assert sounds == {"和 he2": {5}, "和 He2": {10}, "你好 ni3 hao3": {5, 10}}
    assert list(manifest["joined"]) == ["你好 ni3 hao3"]
    for path in (tmp_path / "out/clips").iterdir():
        content = path.read_bytes()
        assert path.name == sha256(content)[:12] + ".mp3"  # a device keeps a clip by its name for good
        silent_from = len(content.rstrip(b"\0"))
        assert len(content) - len(content.lstrip(b"\0")) == 2 * LEAD
        assert len(content) - silent_from == pytest.approx(2 * TAIL, abs=1)
