#!/usr/bin/env python3
"""Subset primary bundled WOFF2 fonts and sync copies to store-site/fonts/.

Requires:
  pip install fonttools brotli

What it does:
  1. Subsets public/IBMPlexSans.woff2, public/JetBrainsMono-Regular.woff2, and
     public/JetBrainsMono-Bold.woff2 to the Latin, punctuation, currency, and
     symbol codepoints used across public/ and store-site/, stripping Cyrillic,
     Greek, and Vietnamese glyph tables.
  2. Pins the unused width variation axis (wdth=100) and restricts the weight
     axis (wght=400..700) on public/IBMPlexSans.woff2.
  3. Copies the three subsetted WOFF2 files into store-site/fonts/ so both
     directories remain byte-identical.
  4. Leaves MaterialSymbolsOutlined.woff2 and Noto fallback fonts untouched.
"""

from __future__ import annotations

import shutil
from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
STORE_FONTS_DIR = ROOT / "store-site" / "fonts"

# Matches the CSS unicode-range declared on IBM Plex Sans and JetBrains Mono.
PRIMARY_UNICODE_RANGE = (
    "U+0020-007E,"
    "U+00A0-00FF,"
    "U+0100-017F,"
    "U+2000-206F,"
    "U+20A0-20CF,"
    "U+2190-2193,"
    "U+2212,"
    "U+25A0,"
    "U+25BE,"
    "U+2713"
)

PRIMARY_FONTS = (
    ("IBMPlexSans.woff2", {"wdth": 100, "wght": (400, 700)}),
    ("JetBrainsMono-Regular.woff2", None),
    ("JetBrainsMono-Bold.woff2", None),
)


def subset_font(path: Path, axis_limits: dict[str, object] | None) -> tuple[int, int, int, list[str]]:
    before_bytes = path.stat().st_size
    font = TTFont(path)

    options = Options()
    options.layout_features = ["*"]
    options.hinting = True

    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=parse_unicodes(PRIMARY_UNICODE_RANGE))
    subsetter.subset(font)

    if axis_limits and "fvar" in font:
        existing_axes = {axis.axisTag: axis for axis in font["fvar"].axes}
        applicable: dict[str, object] = {}
        for tag, limit in axis_limits.items():
            if tag not in existing_axes:
                continue
            axis = existing_axes[tag]
            if isinstance(limit, tuple):
                lo, hi = limit
                if axis.minValue < lo or axis.maxValue > hi:
                    applicable[tag] = (lo, hi)
            else:
                applicable[tag] = limit
        if applicable:
            font = instantiateVariableFont(font, applicable)

    font.flavor = "woff2"
    font.save(path)

    verified = TTFont(path)
    after_bytes = path.stat().st_size
    codepoints = len(verified.getBestCmap() or {})
    axes = (
        [f"{a.axisTag}:{a.minValue:g}-{a.defaultValue:g}-{a.maxValue:g}" for a in verified["fvar"].axes]
        if "fvar" in verified
        else []
    )
    return before_bytes, after_bytes, codepoints, axes


def main() -> None:
    STORE_FONTS_DIR.mkdir(parents=True, exist_ok=True)
    total_before = 0
    total_after = 0

    for filename, axis_limits in PRIMARY_FONTS:
        pub_path = PUBLIC_DIR / filename
        store_path = STORE_FONTS_DIR / filename
        before, after, codepoints, axes = subset_font(pub_path, axis_limits)
        shutil.copyfile(pub_path, store_path)
        total_before += before
        total_after += after
        axes_desc = ", ".join(axes) if axes else "static"
        print(f"{filename}: {before:,} B -> {after:,} B ({codepoints} codepoints, axes={axes_desc})")

    symbols_bytes = (PUBLIC_DIR / "MaterialSymbolsOutlined.woff2").stat().st_size
    print(
        f"Initial film.css WOFF2 total: {total_before + symbols_bytes:,} B -> "
        f"{total_after + symbols_bytes:,} B (including MaterialSymbolsOutlined.woff2 {symbols_bytes:,} B)"
    )


if __name__ == "__main__":
    main()
