"""Build the app's pronunciation clips from audio-cmn's human recordings.

A clip belongs to one spelling and one reading. The recordings of whole words
are named by spelling alone, so one is used only when the dictionary has no
other pronunciation it could be, or when someone has listened to it
(curation/recordings.tsv). Otherwise the clip is made of recorded syllables,
which are named by pinyin. A reading with neither has no clip.

Needs ffmpeg. Run after python -m pipeline.download and python -m pipeline.mvp:
python -m pipeline.clips [--source FOLDER] [--output DIR]
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from array import array
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pipeline.audio import MANIFEST, install
from pipeline.build import sha256
from pipeline.download import AUDIO_COMMIT, AUDIO_OUT_NAME, RAW_DIR
from pipeline.mvp import MVP_DIR
from pipeline.pinyin import spoken_tones

RECORDINGS_PATH = Path(__file__).resolve().parent.parent / "curation" / "recordings.tsv"
WORDS_FOLDER = "64k/hsk"  # Yue Tan: cmn-学生.mp3
SYLLABLES_FOLDER = "64k/syllabs"  # Chen Wang: cmn-xue2.mp3

RATE = 44_100
FRAME = RATE // 100  # 10 ms
VOLUME = 0.12  # root mean square of the samples over 0.02
PEAK = 0.9
LEAD, TAIL = RATE // 10, RATE * 15 // 100  # silence before and after the sound

# Definitions that name no reading a learner could meet as this word.
NOT_A_READING = re.compile(r"surname |old variant|variant of|see |used in ")
# A second pronunciation given inside an entry: "also pr. [zhi1dao5]". Notes
# of what is said in Taiwan do not count: the speaker is taken to use the mainland reading.
ANOTHER_WAY = re.compile(r"(?<!Taiwan )\bpr\. ?\[")


@dataclass(frozen=True)
class Clip:
    word: str
    pinyin: str  # as stored; what is played may differ by the regular tone changes
    kind: str  # "word", "syllable" or "joined"
    files: tuple[str, ...]  # source files, in order


def parse_recordings(text: str) -> dict[tuple[str, str], bool]:
    """curation/recordings.tsv in; (word, pinyin) -> whether its whole-word
    recording was heard to have that reading out."""
    heard = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        word, pinyin, answer, *_ = line.split("\t")
        if answer not in ("yes", "no") or (word, pinyin) in heard:
            raise ValueError(f"curation/recordings.tsv: {line!r}")
        heard[word, pinyin] = answer == "yes"
    return heard


def played_syllables(word: str, pinyin: str, lexical: list[str]) -> list[str] | None:
    """A word, its pinyin and its characters' own readings in; the syllables to
    say out, after the changes of 不, 一 and the third tone. None when the
    change depends on how the word divides (three third tones in a row)."""
    syllables = spoken_tones(word, pinyin.lower().split(), list(lexical))
    tones = "".join(syllable[-1] for syllable in syllables)
    if "333" in tones:
        return None
    return [s[:-1] + "2" if tones[i : i + 2] == "33" else s for i, s in enumerate(syllables)]


def syllable_file(syllable: str, syllables: set[str]) -> str | None:
    """A spoken syllable and the source's syllable names in; its file name out.

    The source writes ü as v, and ju4 as jv4. Its light-tone files (a5 to
    bing5) hold seconds of running speech, not syllables: never used.
    """
    if not syllable[-1:] in {"1", "2", "3", "4"}:
        return None
    name = syllable.replace("ü", "v")
    return next((each for each in (name, {"ju4": "jv4"}.get(name)) if each in syllables), None)


def choose(words: list[dict[str, Any]], recorded: set[str], syllables: set[str], heard: dict[tuple[str, str], bool]) -> list[Clip]:
    """The lesson words, the source's word and syllable names, and what was
    heard by ear in; the clips to build out, at most one per word and reading."""
    clips: list[Clip] = []
    for word in words:
        spelling = word["simplified"]
        real = {e["pinyin"].lower() for e in word["entries"] if not all(NOT_A_READING.match(d) for d in e["definitions"])}
        varies = {e["pinyin"] for e in word["entries"] if any(ANOTHER_WAY.search(d) for d in e["definitions"])}
        for pinyin in dict.fromkeys([word["pinyin"], *(entry["pinyin"] for entry in word["entries"])]):
            certain = heard.get((spelling, pinyin), pinyin == word["pinyin"] and pinyin not in varies and not real - {pinyin.lower()})
            if spelling in recorded and certain:
                clips.append(Clip(spelling, pinyin, "word", (f"{WORDS_FOLDER}/cmn-{spelling}.mp3",)))
                continue
            spoken = played_syllables(spelling, pinyin, word["character_readings"] if pinyin == word["pinyin"] else [])
            names = [syllable_file(syllable, syllables) for syllable in spoken or [""]]
            if None not in names:
                kind = "syllable" if len(names) == 1 else "joined"
                clips.append(Clip(spelling, pinyin, kind, tuple(f"{SYLLABLES_FOLDER}/cmn-{name}.mp3" for name in names)))
    return clips


# --- Sound -----------------------------------------------------------------


def decode(path: Path) -> array[int]:
    """A sound file in; its samples out (mono, 44.1 kHz, 16-bit)."""
    command = ["ffmpeg", "-v", "error", "-i", str(path), "-ar", str(RATE), "-ac", "1", "-f", "s16le", "-"]
    return array("h", subprocess.run(command, check=True, capture_output=True).stdout)


def encode(samples: array[int], path: Path) -> None:
    """Samples and a file to write in; a 64 kbit/s mp3 without tags or encoder name written."""
    command = ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-",
               "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-b:a", "64k", str(path)]
    subprocess.run(command, check=True, input=samples.tobytes())


def levels(samples: array[int]) -> list[float]:
    """The loudness of each 10 ms, in decibels below the loudest."""
    power = [math.sumprod(f, f) / FRAME + 1e-3 for f in (samples[i : i + FRAME] for i in range(0, len(samples) - FRAME + 1, FRAME))]
    loudest = max(power, default=1)
    return [10 * math.log10(each / loudest) for each in power]


def sound(samples: array[int]) -> tuple[int, int]:
    """Samples in; the first and last 10 ms of the speech out.

    Speech is what stands 10 dB over the recording's own background, or 38 dB
    below its loudest part if the background is quieter than that; from there
    the edges follow quiet consonants and endings outward. A click apart from
    the speech is not part of it.
    """
    level = levels(samples)
    smooth = [sum(level[max(0, i - 1) : i + 2]) / len(level[max(0, i - 1) : i + 2]) for i in range(len(level))]
    windows = [sum(level[i : i + 10]) / 10 for i in range(max(1, len(level) - 9))]
    background = sorted(windows)[len(windows) * 15 // 100]
    over = min(max(background + 10, -38.0), -26.0)
    parts: list[list[int]] = []
    for i, each in enumerate(smooth):
        if each > over:
            if parts and i - parts[-1][1] <= 12:
                parts[-1][1] = i
            else:
                parts.append([i, i])
    if not parts:
        raise ValueError("no sound")
    is_click = lambda part: part[1] - part[0] < 8 and max(level[part[0] : part[1] + 1]) < -20
    while len(parts) > 1 and is_click(parts[0]):
        parts.pop(0)
    while len(parts) > 1 and is_click(parts[-1]):
        parts.pop()
    first, last = parts[0][0], parts[-1][1]
    quiet = min(background + 4, -32.0)
    while first > 0 and smooth[first - 1] > quiet and parts[0][0] - first < 15:
        first -= 1
    while last < len(level) - 1 and smooth[last + 1] > quiet and last - parts[-1][1] < 15:
        last += 1
    return first, last


def cut(samples: array[int]) -> array[int]:
    """Samples in; the speech, with a little room at both ends, at the common volume out."""
    first, last = sound(samples)
    kept = samples[max(0, first - 2) * FRAME : (last + 4) * FRAME]
    loud = [each for each in kept if abs(each) > 0.02 * 32768]
    volume = math.sqrt(math.sumprod(loud, loud) / len(loud)) / 32768
    gain = min(VOLUME / volume, PEAK * 32768 / max(abs(each) for each in kept))
    return array("h", [round(each * gain) for each in kept])


def build(source: Path, clips: list[Clip], output: Path, commit: str) -> None:
    """The source folder, the clips to build, a new folder and the source's
    commit in; the clips and their manifest written into the folder."""
    (output / "clips").mkdir(parents=True)
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        parts = dict(zip(names := sorted({f for clip in clips for f in clip.files}), pool.map(lambda name: cut(decode(source / name)), names)))

        def make(number: int, clip: Clip) -> str:
            whole = array("h", bytes(2 * LEAD))
            for name in clip.files:
                whole.extend(parts[name])
            whole.extend(array("h", bytes(2 * TAIL)))
            draft = output / f"{number}.mp3"  # not named by reading: He2 and he2 are one file name on macOS
            encode(whole, draft)
            name = sha256(draft.read_bytes())[:12]
            draft.replace(output / "clips" / f"{name}.mp3")
            return name

        made = list(zip(clips, pool.map(make, range(len(clips)), clips)))
    lists: dict[str, dict[str, str]] = {"recorded": {}, "joined": {}}
    for clip, name in made:
        lists["joined" if clip.kind == "joined" else "recorded"][f"{clip.word} {clip.pinyin}"] = name
    manifest = {"version": 2, "source": f"audio-cmn {commit}", **lists}
    (output / MANIFEST).write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), "utf-8")


def names_in(folder: Path) -> set[str]:
    return {path.stem.removeprefix("cmn-") for path in folder.glob("cmn-*.mp3")}


def main(argv: list[str] | None = None) -> int:
    """Command-line arguments in; exit code out (1: nothing was changed)."""
    parser = argparse.ArgumentParser(description="Build the pronunciation clips from audio-cmn's recordings.")
    parser.add_argument("--source", type=Path, default=RAW_DIR / AUDIO_OUT_NAME, help="audio-cmn's files (default data/raw/audio-cmn)")
    parser.add_argument("--output", type=Path, default=MVP_DIR / "audio", help="folder to write (default data/build/mvp/audio)")
    parser.add_argument("--words", type=Path, help="lesson_words.json (default: beside the output folder)")
    parser.add_argument("--list", type=Path, help="also write which source files each clip uses, as a table")
    arguments = parser.parse_args(argv)
    words_path = arguments.words or arguments.output.parent / "lesson_words.json"
    recorded, syllables = (names_in(arguments.source / folder) for folder in (WORDS_FOLDER, SYLLABLES_FOLDER))
    if not recorded or not syllables or not shutil.which("ffmpeg"):
        print(f"error  need ffmpeg, and audio-cmn's files in {arguments.source} (python -m pipeline.download)")
        return 1
    words = json.loads(words_path.read_bytes())
    clips = choose(words, recorded, syllables, parse_recordings(RECORDINGS_PATH.read_text("utf-8")))
    with tempfile.TemporaryDirectory() as scratch:
        folder = Path(scratch) / "audio"
        build(arguments.source, clips, folder, AUDIO_COMMIT)
        problems = install(folder, arguments.output, words_path)
    for problem in problems:
        print(f"error  {problem}")
    if problems:
        return 1
    if arguments.list:
        arguments.list.write_text("".join(f"{c.word}\t{c.pinyin}\t{c.kind}\t{' '.join(c.files)}\n" for c in clips), "utf-8")
    taught = {(word["simplified"], word["pinyin"]) for word in words}
    kinds = Counter(clip.kind for clip in clips if (clip.word, clip.pinyin) in taught)
    print(f"ok    {len(clips)} clips in {arguments.output}")
    print(f"      {sum(kinds.values())} of {len(taught)} lesson words: {kinds['word']} recorded whole, {kinds['syllable']} single syllables, {kinds['joined']} joined")
    return 0


if __name__ == "__main__":
    sys.exit(main())
