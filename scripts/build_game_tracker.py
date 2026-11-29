"""Build the walkthrough's tracker lists and images from the local game files.

Example:
  python scripts/build_game_tracker.py --screens GAME/screens.rpy \
      --guide docs/index.html \
      --base-images GAME/images \
      --patch-images PATCH/game/images --data-output docs/game-tracker-data.js \
      --asset-output docs/assets/finder-tracker --font-source GAME/MiSans-Regular.ttf \
      --ui-source docs/game-main-menu.js --ui-source docs/game-mode.html \
      --ui-source docs/game-missed-titles.js \
      --font-output docs/assets/game-menu/MiSans-Regular.woff2
"""

import argparse
import ast
import json
import re
import shutil
from pathlib import Path


EVENT_ARRAYS = (
    "MAIN_EVENTSCH1", "MAIN_EVENTSCH2", "MAIN_EVENTSCH3", "MAIN_EVENTSCH4", "SECRET_EVENTS"
)


def game_event_rows(source, array_name):
    match = re.search(r"^    " + array_name + r" = \[(.*?)^    \]", source, re.M | re.S)
    if not match:
        raise ValueError(f"Missing game event array: {array_name}")
    rows = []
    for line in match.group(1).splitlines():
        line = line.strip()
        if not line.startswith("event_row("):
            continue
        call = ast.parse(line.rstrip(","), mode="eval").body
        title = ast.literal_eval(call.args[0])
        if not title:
            continue  # Ren'Py uses empty rows as visual dividers.
        values = {keyword.arg: ast.literal_eval(keyword.value) for keyword in call.keywords}
        row = {
            "no": len(rows) + 1,
            "en": title,
            "label": values.get("label"),
        }
        for source_key, output_key in (
            ("etype", "etype"),
            ("miss_flag", "missFlag"),
            ("miss_title", "missTitle"),
        ):
            if values.get(source_key):
                row[output_key] = values[source_key]
        rows.append(row)
    return rows


def guide_event_rows(page, data):
    marker = page.find("const DATA = ")
    if marker < 0:
        raise ValueError("Guide page has no DATA object")
    guide, _ = json.JSONDecoder().raw_decode(page[marker + len("const DATA = "):].lstrip())
    for chapter, chapter_char in enumerate("一二三四", 1):
        key = f"MAIN_EVENTSCH{chapter}"
        rows = data[key]
        guide_rows = [row for row in guide["story"] if row["no"].startswith(f"第{chapter_char}章主线")]
        if len(rows) != len(guide_rows):
            raise ValueError(f"{key} has {len(rows)} game rows but {len(guide_rows)} guide rows")
        for row, guide_row in zip(rows, guide_rows):
            if row["en"].casefold() != guide_row["en"].casefold():
                raise ValueError(f"{key} event {row['no']} differs from guide: {row['en']!r} / {guide_row['en']!r}")
            if row["label"] != guide_row["label"] and not (
                key == "MAIN_EVENTSCH2" and row["no"] == 69
                and row["label"] == "secondbeach11" and guide_row["label"] == "secondbeach11floor1"
            ):
                raise ValueError(f"{key} event {row['no']} label differs from guide")
            row["zh"] = guide_row["zh"]
    happy = data["SECRET_EVENTS"]
    if len(happy) != len(guide["happy"]):
        raise ValueError("Game and guide happy-event counts differ")
    for row, guide_row in zip(happy, guide["happy"]):
        if row["en"].casefold() != guide_row["en"].casefold() or row["label"] != guide_row["label"]:
            raise ValueError(f"Happy event {row['no']} differs from guide")
        row["zh"] = guide_row["zh"]


def portrait_names(source, screen_name):
    match = re.search(r"^screen " + screen_name + r"\s*\([^)]*\):(.*?)(?=^screen \w+)", source, re.M | re.S)
    if not match:
        raise ValueError(f"Missing game screen: {screen_name}")
    names = re.findall(r'^\s+idle "(\w+thumb1\.png)"', match.group(1), re.M)
    if not names:
        raise ValueError(f"No portraits in game screen: {screen_name}")
    return [name.removesuffix("thumb1.png") for name in names]


def copy_game_asset(name, base_images, patch_images, output):
    source = patch_images / name if patch_images and (patch_images / name).is_file() else base_images / name
    if not source.is_file():
        raise FileNotFoundError(source)
    shutil.copyfile(source, output / name)


def build_chinese_game_font(source, ui_sources, data, output):
    """Keep every tracker title and menu label in the game's Chinese font."""
    from fontTools import subset
    from fontTools.ttLib import TTFont

    text = "".join(path.read_text(encoding="utf-8") for path in ui_sources)
    text += json.dumps(data, ensure_ascii=False)
    font = TTFont(source)
    missing = set(text) - {chr(codepoint) for codepoint in font.getBestCmap()}
    missing = {char for char in missing if ord(char) >= 0x3000}
    if missing:
        raise ValueError(f"Game font lacks {len(missing)} required CJK characters")
    subsetter = subset.Subsetter()
    subsetter.populate(text=text)
    subsetter.subset(font)
    font.flavor = "woff2"
    output.parent.mkdir(parents=True, exist_ok=True)
    font.save(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screens", type=Path, required=True)
    parser.add_argument("--guide", type=Path, required=True)
    parser.add_argument("--base-images", type=Path, required=True)
    parser.add_argument("--patch-images", type=Path)
    parser.add_argument("--data-output", type=Path, required=True)
    parser.add_argument("--asset-output", type=Path, required=True)
    parser.add_argument("--font-source", type=Path)
    parser.add_argument("--ui-source", type=Path, action="append")
    parser.add_argument("--font-output", type=Path)
    args = parser.parse_args()
    if any((args.font_source, args.ui_source, args.font_output)) and not all(
        (args.font_source, args.ui_source, args.font_output)
    ):
        parser.error("--font-source, --ui-source and --font-output must be used together")

    source = args.screens.read_text(encoding="utf-8")
    data = {name: game_event_rows(source, name) for name in EVENT_ARRAYS}
    guide_event_rows(args.guide.read_text(encoding="utf-8"), data)
    data["mainCharacters"] = portrait_names(source, "eventtrackermaincharahub")
    data["sideCharacters"] = portrait_names(source, "eventtrackersidecharahub")

    args.data_output.parent.mkdir(parents=True, exist_ok=True)
    args.data_output.write_text(
        "/* Generated from 0.61.1 game screens.rpy and the verified guide. */\n"
        + "const GAME_TRACKER_DATA = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )

    args.asset_output.mkdir(parents=True, exist_ok=True)
    assets = ["chaplocked.png"]
    for chapter in range(1, 5):
        assets += [f"chap{chapter}idle.png", f"chap{chapter}hover.png"]
    for group in ("mainchara", "sidechara"):
        assets += [f"{group}view1.png", f"{group}view2.png"]
    for name in data["mainCharacters"] + data["sideCharacters"]:
        assets += [f"{name}thumb1.png", f"{name}thumb2.png"]
    for name in assets:
        copy_game_asset(name, args.base_images, args.patch_images, args.asset_output)
    if args.font_source:
        build_chinese_game_font(args.font_source, args.ui_source, data, args.font_output)

    print("Event rows:", {name: len(data[name]) for name in EVENT_ARRAYS})
    print("Portraits:", len(data["mainCharacters"]), len(data["sideCharacters"]))
    print("Game images copied:", len(assets))
    if args.font_source:
        print("Chinese game font bytes:", args.font_output.stat().st_size)


if __name__ == "__main__":
    main()
