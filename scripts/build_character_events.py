"""Build all 35 character tracker lists from the 0.61.1 game scripts.

Example:
    python scripts/build_character_events.py \
      --screens "LIL学习包/启动包/game/screens.rpy" \
      --guide docs/index.html \
      --output docs/game-character-events.js

The game supplies list order, dividers, English titles, labels, completion
flags, missed-event titles and event types.
The guide supplies Chinese titles. Pass --zh-source game and --translations
to inspect the older Chinese_E game translation instead.
"""

import argparse
import ast
import json
import re
from pathlib import Path


EVENT_ARRAY = re.compile(r"^    ([A-Z]+_EVENTS) = \[(.*?)^    \]", re.M | re.S)
DATA_MARKER = "const DATA = "

def game_lists(screens: str) -> dict[str, list[dict]]:
    lists = {}
    for array_name, body in EVENT_ARRAY.findall(screens):
        if array_name == "SECRET_EVENTS":
            continue
        role = array_name.removesuffix("_EVENTS").lower()
        rows = []
        number = 0
        for line in body.splitlines():
            line = line.strip()
            if not line.startswith("event_row("):
                continue
            call = ast.parse(line.rstrip(","), mode="eval").body
            if not isinstance(call, ast.Call) or not isinstance(call.func, ast.Name) or call.func.id != "event_row":
                raise ValueError(f"Unexpected entry in {array_name}: {line}")
            title = ast.literal_eval(call.args[0])
            values = {item.arg: ast.literal_eval(item.value) for item in call.keywords}
            if values.get("divider"):
                if title:
                    raise ValueError(f"Divider has a title in {array_name}: {title}")
                rows.append({"divider": True})
                continue
            if not title or not values.get("label"):
                raise ValueError(f"Event lacks a title or label in {array_name}: {line}")
            if not values.get("done_flag"):
                raise ValueError(f"Event lacks a completion flag in {array_name}: {line}")
            if bool(values.get("miss_flag")) != bool(values.get("miss_title")):
                raise ValueError(f"Missed event needs both flag and title in {array_name}: {line}")
            number += 1
            row = {
                "no": number,
                "en": title,
                "label": values["label"],
                "etype": values.get("etype"),
                "doneFlag": values["done_flag"],
            }
            if values.get("miss_flag"):
                row["missFlag"] = values["miss_flag"]
                row["missEn"] = values["miss_title"]
            rows.append(row)
        if not number:
            raise ValueError(f"No event rows in {array_name}")
        lists[role] = rows
    if len(lists) != 35:
        raise ValueError(f"Expected 35 character lists, found {len(lists)}")
    return lists


def game_tracker_meta(screens: str, roles: set[str]) -> dict[str, dict[str, str]]:
    meta = {}
    for screen_name, body in re.findall(
        r"^screen (\w+tracker)\(\):(.*?)(?=^screen \w+|\Z)",
        screens,
        re.M | re.S,
    ):
        role = screen_name.removesuffix("tracker")
        if role not in roles:
            continue
        heading = re.search(
            r'^\s+label "[^"]*?\{color=(#?[0-9A-Fa-f]{6})\}(.+?) '
            r'\(\[[^]]+\] Affection\)\{/color\}"',
            body,
            re.M,
        )
        if not heading:
            raise ValueError(f"Missing tracker heading for {role}")
        meta[role] = {
            "name": heading.group(2),
            "color": "#" + heading.group(1).lstrip("#"),
        }
    if meta.keys() != roles:
        raise ValueError(f"Missing tracker headings: {roles - meta.keys()}")
    return meta


def guide_routes(page: str) -> dict[str, dict[str, dict]]:
    marker = page.find(DATA_MARKER)
    if marker < 0:
        raise ValueError("Guide page has no DATA object")
    source = page[marker + len(DATA_MARKER):].lstrip()
    data, _ = json.JSONDecoder().raw_decode(source)
    routes = {}
    for route in data["routes"]:
        name = route["name"].lower()
        events = {}
        for event in route["events"]:
            label = event.get("label")
            if not label or label in events:
                raise ValueError(f"Missing or repeated guide label for {name}: {label}")
            events[label] = event
        routes[name] = events
    if len(routes) != 35:
        raise ValueError(f"Expected 35 guide routes, found {len(routes)}")
    return routes


def game_chinese_titles(source: str) -> dict[str, str]:
    titles = {}
    for old_literal, new_literal in re.findall(r'^    old (".*")\n    new (".*")', source, re.M):
        try:
            old = ast.literal_eval(old_literal)
            new = ast.literal_eval(new_literal)
        except (SyntaxError, ValueError):
            continue
        if re.match(r"^\d+[.．]", new):
            titles.setdefault(old, new)
    return titles


def old_game_title(title: str, translations: dict[str, str]) -> str | None:
    result = translations.get(title + " {b}✓{/b}") or translations.get(title)
    if not result:
        return None
    result = re.sub(r"^\d+[.．]\s*", "", result)
    return re.sub(r"\s*\{b\}\s*✓\s*\{/b\}", "", result).strip()


def combine(
    source_lists: dict[str, list[dict]],
    guide: dict[str, dict[str, dict]],
    zh_source: str,
    translations: dict[str, str],
) -> tuple[dict[str, list[dict]], int, list[tuple[str, int]]]:
    if source_lists.keys() != guide.keys():
        raise ValueError(
            f"Game/guide route names differ: game-only={source_lists.keys() - guide.keys()}, "
            f"guide-only={guide.keys() - source_lists.keys()}"
        )
    result = {}
    old_translation_fallbacks = 0
    case_differences = []
    for role, rows in source_lists.items():
        by_label = guide[role]
        game_labels = {row["label"] for row in rows if not row.get("divider")}
        if game_labels != by_label.keys():
            raise ValueError(
                f"Game/guide labels differ for {role}: game-only={game_labels - by_label.keys()}, "
                f"guide-only={by_label.keys() - game_labels}"
            )
        translated = []
        for row in rows:
            if row.get("divider"):
                translated.append({"divider": True})
                continue
            guide_row = by_label[row["label"]]
            guide_title = guide_row.get("en", "")
            if row["en"] != guide_title:
                if row["en"].casefold() != guide_title.casefold():
                    raise ValueError(
                        f"Game/guide English title differs for {role} {row['no']}: "
                        f"{row['en']!r} vs {guide_title!r}"
                    )
                case_differences.append((role, row["no"]))
            chinese = guide_row.get("zh")
            if zh_source == "game":
                older = old_game_title(row["en"], translations)
                if older:
                    chinese = older
                else:
                    old_translation_fallbacks += 1
            if not chinese:
                raise ValueError(f"No Chinese title for {role} {row['no']}: {row['en']}")
            translated.append({**row, "zh": chinese})
        result[role] = translated
    return result, old_translation_fallbacks, case_differences


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screens", type=Path, required=True)
    parser.add_argument("--guide", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--zh-source", choices=("guide", "game"), default="guide")
    parser.add_argument("--translations", type=Path)
    args = parser.parse_args()
    if args.zh_source == "game" and not args.translations:
        parser.error("--translations is required with --zh-source game")

    screens = args.screens.read_text(encoding="utf-8")
    lists = game_lists(screens)
    meta = game_tracker_meta(screens, set(lists))
    routes = guide_routes(args.guide.read_text(encoding="utf-8"))
    older = game_chinese_titles(args.translations.read_text(encoding="utf-8")) if args.translations else {}
    data, old_fallbacks, case_differences = combine(lists, routes, args.zh_source, older)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        "/* Generated by scripts/build_character_events.py from 0.61.1 game screens and the guide. */\n"
        + "const GAME_CHARACTER_EVENTS = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n"
        + "const GAME_CHARACTER_EVENT_META = " + json.dumps(meta, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    counts = {role: sum(not row.get("divider") for row in rows) for role, rows in data.items()}
    print(f"Character lists: {len(data)}; event rows: {sum(counts.values())}; dividers: "
          f"{sum(sum(bool(row.get('divider')) for row in rows) for rows in data.values())}")
    print(f"Missed-event alternatives: {sum(sum(bool(row.get('missEn')) for row in rows) for rows in data.values())}")
    print(f"English case-only differences: {case_differences}")
    if args.zh_source == "game":
        print(f"Older game translation gaps filled from guide: {old_fallbacks}")
    print(f"Wrote {args.output}")


if __name__ == "__main__":
    main()
