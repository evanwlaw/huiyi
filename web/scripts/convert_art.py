"""Convert the banner artwork in the local design kit to the app's WebP assets.

The source PNGs live in ``docs/design/banner art/`` (git-ignored, kept
locally); the outputs in ``web/src/assets/art/`` are tracked and bundled by
Vite. Each output is encoded once, straight from the PNG, at two widths: one
for 1x screens and one for 2x and denser screens (see ``docs/interface.md``,
"Artwork").

Run from the repository root with the project environment:

    .venv/bin/python web/scripts/convert_art.py
"""

from pathlib import Path

from PIL import Image

SOURCE = Path("docs/design/banner art")
OUTPUT = Path("web/src/assets/art")
QUALITY = 82

# Output name, source file, widths in device pixels.
ARTWORK: list[tuple[str, str, tuple[int, ...]]] = [
    ("hero-day", "Horizontal - Day Shanghai.png", (800, 1200)),
    ("hero-night", "Horizontal - Night Shanghai.png", (800, 1200)),
    ("panel-day", "Vertical - Day Shanghai.png", (320, 600)),
    ("panel-night", "Vertical - Night Shanghai.png", (320, 600)),
]


def resized(image: Image.Image, width: int) -> Image.Image:
    """The image scaled to ``width``, keeping its aspect ratio."""
    height = round(image.height * width / image.width)
    return image.resize((width, height), Image.Resampling.LANCZOS)


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, source, widths in ARTWORK:
        image = Image.open(SOURCE / source).convert("RGB")
        for width in widths:
            target = OUTPUT / f"{name}-{width}.webp"
            resized(image, width).save(target, "WEBP", quality=QUALITY, method=6)
            print(f"{target}  {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
