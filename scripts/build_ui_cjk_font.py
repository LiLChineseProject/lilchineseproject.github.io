"""Build the small CJK webfont used by the UI font preview.

Usage: python scripts/build_ui_cjk_font.py path/to/SourceHanSansCN-Regular.otf
Rebuild after adding new Chinese or Japanese copy or music metadata.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
OUTPUT = DOCS / "assets/fonts/SourceHanSansCN-Regular.woff2"
TEXT_EXTENSIONS = {".html", ".css", ".js", ".json"}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Original Source Han Sans CN Regular OTF")
    args = parser.parse_args()

    characters = set(chr(codepoint) for codepoint in range(32, 127))
    characters.update("中文日本語")
    for path in DOCS.rglob("*"):
        if path.suffix.lower() in TEXT_EXTENSIONS:
            characters.update(path.read_text(encoding="utf-8", errors="ignore"))

    font = TTFont(args.source)
    options = subset.Options()
    options.flavor = "woff2"
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes={ord(character) for character in characters})
    subsetter.subset(font)

    # Subsetting modifies the font. Its reserved original family name cannot
    # remain as the primary name under the SIL Open Font License.
    names = {
        1: "AURA CJK Subset",
        2: "Regular",
        4: "AURA CJK Subset Regular",
        6: "AURACJKSubset-Regular",
        16: "AURA CJK Subset",
        17: "Regular",
    }
    for name in list(font["name"].names):
        if name.nameID in names:
            font["name"].setName(
                names[name.nameID], name.nameID, name.platformID, name.platEncID, name.langID
            )

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = "woff2"
    font.save(OUTPUT)
    print(f"{len(characters)} characters -> {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
