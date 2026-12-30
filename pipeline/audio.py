"""Install private pronunciation clips beside the app's data.

A clips folder holds manifest.json and the mp3 files it names, one folder per
voice. The manifest is checked against the lesson words, then it and those
files alone are copied to data/build/mvp/audio. Nothing is generated here, and
the app does not depend on how the clips were made.

A check cannot hear a clip: it proves that each file belongs to a word and
reading the app teaches, not that the voice says it correctly.

Run: python -m pipeline.audio --clips FOLDER [--output DIR] [--words FILE]
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path, PurePosixPath
from typing import Any

from pipeline.build import sha256
from pipeline.mvp import MVP_DIR

MANIFEST = "manifest.json"


def readings(words: list[dict[str, Any]]) -> set[tuple[str, str]]:
    """lesson_words.json's content in; every (word, lexical reading) it holds out."""
    found = set()
    for word in words:
        found.add((word["simplified"], word["pinyin"]))
        found.update((word["simplified"], entry["pinyin"]) for entry in word["entries"])
    return found


def check_manifest(manifest: Any, known: set[tuple[str, str]], folder: Path) -> tuple[list[str], list[str]]:
    """A parsed manifest, the lesson readings and the clips folder in;
    (the files to copy, one message per problem) out. Reads the named files."""
    try:
        if manifest["version"] != 1:
            return [], [f"manifest version {manifest['version']!r} is not 1"]
        voices = [voice["id"] for voice in manifest["voices"]]
        clips = [(clip["word"], clip["pinyin"], dict(clip["files"])) for clip in manifest["clips"]]
    except (KeyError, TypeError, ValueError):
        return [], ["manifest.json does not have the version 1 shape"]
    files: list[str] = []
    problems: list[str] = []
    seen: set[tuple[str, str]] = set()
    root = folder.resolve()
    for word, pinyin, named in clips:
        label = f"{word} {pinyin}"
        if (word, pinyin) not in known:
            problems.append(f"{label}: the lesson words have no such word with this reading")
        if (word, pinyin) in seen:
            problems.append(f"{label}: listed twice")
        seen.add((word, pinyin))
        for voice, name in named.items():
            path = PurePosixPath(name)
            if voice not in voices:
                problems.append(f"{label}: unknown voice {voice}")
            elif path.is_absolute() or ".." in path.parts or "\\" in name or path.suffix != ".mp3":
                problems.append(f"{label}: {name} is not an mp3 path inside the folder")
            elif not (root / path).resolve().is_relative_to(root):
                problems.append(f"{label}: {name} leads outside the folder")
            elif not (root / path).is_file():
                problems.append(f"{label}: {name} is missing")
            elif len(path.stem) < 16 or not sha256((root / path).read_bytes()).startswith(path.stem):
                problems.append(f"{label}: {name} does not match the content hash in its name")
            else:
                files.append(name)
    return files, problems


def install(clips: Path, output: Path, words: Path) -> list[str]:
    """Clips folder, destination and lesson_words.json in; problems out. With
    none, the destination holds exactly the manifest and its files. With any,
    the destination is left as it was."""
    try:
        data = (clips / MANIFEST).read_bytes()
        manifest = json.loads(data)
        known = readings(json.loads(words.read_bytes()))
    except (OSError, ValueError) as error:
        return [str(error)]
    files, problems = check_manifest(manifest, known, clips)
    source, target = clips.resolve(), output.resolve()
    if source.is_relative_to(target) or target.is_relative_to(source):
        problems.append("the clips folder and the output folder must be separate")
    if target.exists() and not (target / MANIFEST).is_file() and (not target.is_dir() or any(target.iterdir())):
        problems.append(f"{output} is not an earlier clip install: not replacing it")
    if problems:
        return problems
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as scratch:
        staged = Path(scratch) / "audio"
        staged.mkdir()
        for name in files:
            (staged / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / name, staged / name)
        (staged / MANIFEST).write_bytes(data)
        if target.exists():
            shutil.rmtree(target)
        staged.rename(target)
    return []


def main(argv: list[str] | None = None) -> int:
    """Command-line arguments in; exit code out (1: nothing was changed)."""
    parser = argparse.ArgumentParser(description="Install private pronunciation clips beside the app's data.")
    parser.add_argument("--clips", type=Path, required=True, help="folder with manifest.json and the clips")
    parser.add_argument("--output", type=Path, default=MVP_DIR / "audio", help="folder to write (default data/build/mvp/audio)")
    parser.add_argument("--words", type=Path, help="lesson_words.json (default: beside the output folder)")
    arguments = parser.parse_args(argv)
    problems = install(arguments.clips, arguments.output, arguments.words or arguments.output.parent / "lesson_words.json")
    if problems:
        for problem in problems:
            print(f"error  {problem}")
        print(f"{len(problems)} problems: nothing changed")
        return 1
    print(f"ok    installed clips in {arguments.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
