"""Build missed-event names from 0.61.1 screens and the historical Chinese_E strings.

Example:
  python scripts/build_game_missed_titles.py --screens GAME/screens.rpy \
      --translation GAME/tl/Chinese_E/screens.rpy \
      --output docs/game-missed-titles.js

The 0.61.1 source has no Chinese translation. The older Chinese_E file covers
123 of its 124 missed-event rows. Karin17 is kept in source English until an
official or user-approved Chinese title is available.
"""

import argparse
import ast
import json
import re
from pathlib import Path


EXPECTED_ROW_COUNT = 124
ALLOWED_FALLBACKS = {"beachsevenkarin1": "Closed for the Season"}
TAG_RE = re.compile(r"\{[^{}]*\}")
EVENT_NUMBER_RE = re.compile(r"^\d+\.\s*")


def plain_text(value):
    """Remove Ren'Py formatting while retaining the historical visible text."""
    return TAG_RE.sub("", value).strip()


def title_key(value):
    # The older localization used a curly apostrophe for Caelum’s Cancer.
    return plain_text(value).replace("’", "'").replace("‘", "'")


def parse_source_rows(source):
    rows = []
    labels = set()
    for source_line in source.splitlines():
        line = source_line.strip().rstrip(",")
        if not line.startswith("event_row(") or "miss_title=" not in line:
            continue
        call = ast.parse(line, mode="eval").body
        values = {key.arg: ast.literal_eval(key.value) for key in call.keywords}
        label, miss_title = values["label"], values["miss_title"]
        if label in labels:
            raise ValueError(f"Duplicate source event label: {label}")
        labels.add(label)
        rows.append((label, miss_title))
    return rows


def parse_translations(source):
    lines = source.splitlines()
    translations = {}
    for position, line in enumerate(lines[:-1]):
        if not line.lstrip().startswith("old "):
            continue
        old = ast.literal_eval(line.strip()[4:])
        if "EF1A1A" not in old:
            continue  # Other strikethrough text is not a missed-event name.
        next_line = lines[position + 1].strip()
        if not next_line.startswith("new "):
            raise ValueError(f"Translation missing new value after line {position + 1}")
        new = ast.literal_eval(next_line[4:])
        key = title_key(old)
        translated_title = EVENT_NUMBER_RE.sub("", plain_text(new))
        if key in translations and translations[key] != translated_title:
            raise ValueError(f"Conflicting translations for {key!r}")
        translations[key] = translated_title
    return translations


def build_titles(rows, translations, allowed_fallbacks):
    titles = {}
    for label, miss_title in rows:
        translated = translations.get(title_key(miss_title))
        if translated is None:
            if allowed_fallbacks.get(label) != miss_title:
                raise ValueError(f"Unreviewed missing translation: {label} / {miss_title}")
            translated = miss_title
        titles[label] = translated
    return titles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screens", type=Path, required=True)
    parser.add_argument("--translation", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--check", action="store_true", help="Verify output is current without writing")
    args = parser.parse_args()

    rows = parse_source_rows(args.screens.read_text(encoding="utf-8"))
    translations = parse_translations(args.translation.read_text(encoding="utf-8-sig"))
    if len(rows) != EXPECTED_ROW_COUNT:
        raise ValueError(f"Expected {EXPECTED_ROW_COUNT} source missed-event rows, found {len(rows)}")
    missing = {label: title for label, title in rows if title_key(title) not in translations}
    if missing != ALLOWED_FALLBACKS:
        raise ValueError(f"Missed-title translation coverage changed: {missing!r}")
    titles = build_titles(rows, translations, ALLOWED_FALLBACKS)
    if len(titles) != EXPECTED_ROW_COUNT:
        raise ValueError("Source event labels are not unique")

    output = (
        "/* Generated from 0.61.1 screens.rpy and historical Chinese_E localization. */\n"
        + "const GAME_MISSED_TITLES = "
        + json.dumps(titles, ensure_ascii=False, indent=2)
        + ";\n"
    )
    if args.check:
        if not args.output.is_file() or args.output.read_text(encoding="utf-8") != output:
            raise ValueError(f"Generated missed titles are stale: {args.output}")
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(output, encoding="utf-8")
    print(f"Missed titles: {len(titles)}; Chinese: {len(titles) - len(missing)}; English fallback: {len(missing)}")


if __name__ == "__main__":
    main()
