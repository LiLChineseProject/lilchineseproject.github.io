"""Build source-derived picture-message metadata and curated phone artwork.

Most phone cards use generic placeholders. A small explicit allowlist copies
individual nonsexual cards after checking their exact references in source.

Example:
  python scripts/build_game_phone.py \
      --phone-source GAME/scripts/subscribestar/ssphone.rpy \
      --screens GAME/screens.rpy --base-images BASE/game/images \
      --patch-images PATCH/game/images \
      --asset-output ../lil-game-assets/assets/game-phone
"""

import argparse
import json
import re
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EXPECTED_SCREENS = 25
EXPECTED_CARDS = 47
PHONE_ICONS = (
    "phoneblank.png",
    "phonehover.png",
    "phonenotif.png",
    "phonelock.png",
    "phonenewhover.png",
    "phonenewnotif.png",
)
CURATED_CARD_ART = {
    "ayanepic2": (
        "subscribestar/images2/ayaneroofpicidle.png",
        "subscribestar/images2/ayaneroofpicsmall.png",
    ),
}
SCREEN_RE = re.compile(r"^screen ([a-z]+)phone:\s*\n(.*?)(?=^screen \w+:|\Z)", re.M | re.S)
CONDITION_RE = re.compile(r"^            if ([^:\n]+):", re.M)
CARD_RE = re.compile(
    r'^\s*imagebutton:\s*\n'
    r'\s*idle "([^"]+)"\s*\n'
    r'\s*hover "([^"]+)"'
    r'.*?^\s*action PictureMessage\("([^"]+)"\)',
    re.M | re.S,
)
IDENTIFIER_RE = re.compile(r"\b[a-z][a-z0-9_]*\b")
CHAPTER_NAMES = {1: "第一章", 2: "第二章", 3: "第三章", 4: "第四章"}


def read_js_object(path: Path, variable: str) -> dict:
    source = path.read_text(encoding="utf-8")
    prefix = f"const {variable} = "
    if source.count(prefix) != 1:
        raise ValueError(f"Unexpected generated JS format: {path}")
    payload = source.split(prefix, 1)[1]
    value, end = json.JSONDecoder().raw_decode(payload)
    if not payload[end:].lstrip().startswith(";"):
        raise ValueError(f"Missing generated JS terminator: {path}")
    return value


def event_index(character_events: dict, tracker_events: dict) -> dict[str, str]:
    """Map source event labels to guide keys; never derive an event from a title."""
    result = {}
    for character, rows in character_events.items():
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            label = row.get("label")
            if label:
                key = f"{character.capitalize()}个人线{row['no']}"
                if label in result and result[label] != key:
                    raise ValueError(f"Ambiguous event label: {label}")
                result[label] = key
    for group, rows in tracker_events.items():
        if not isinstance(rows, list):
            continue
        chapter_match = re.fullmatch(r"MAIN_EVENTSCH([1-4])", group)
        for row in rows:
            if not isinstance(row, dict):
                continue
            label = row.get("label")
            if not label:
                continue
            if chapter_match:
                key = f"{CHAPTER_NAMES[int(chapter_match.group(1))]}主线{row['no']}"
            elif group == "SECRET_EVENTS":
                key = f"快乐事件{row['no']}"
            else:
                continue
            if label in result and result[label] != key:
                raise ValueError(f"Ambiguous event label: {label}")
            result[label] = key
    return result


def normalize_condition(source: str) -> str:
    condition = source.strip()
    simple_flag = re.fullmatch(r"([a-z][a-z0-9_]*) == True", condition)
    return simple_flag.group(1) if simple_flag else condition


def unlock_key(condition: str, index: dict[str, str]) -> str | None:
    if condition == "nikinudetrade":
        # Otoha's route sets this flag only in a choice branch.
        return "Otoha个人线14"
    matches = {index[token] for token in IDENTIFIER_RE.findall(condition) if token in index}
    if len(matches) > 1:
        raise ValueError(f"Multiple possible unlock events in {condition!r}: {matches}")
    return next(iter(matches)) if matches else None


def parse_phone_screens(source: str, index: dict[str, str]) -> dict[str, list[dict]]:
    data = {}
    for screen in SCREEN_RE.finditer(source):
        character, body = screen.groups()
        if character in data:
            raise ValueError(f"Duplicate phone screen: {character}")
        if "grid 3 1:" not in body:
            raise ValueError(f"Unexpected phone grid: {character}")
        cards = []
        conditions = list(CONDITION_RE.finditer(body))
        for order, match in enumerate(conditions, 1):
            block_end = conditions[order].start() if order < len(conditions) else len(body)
            true_branch = body[match.end():block_end].split("            else:", 1)[0]
            card = CARD_RE.search(true_branch)
            if not card:
                raise ValueError(f"Missing PictureMessage card: {character} #{order}")
            idle, hover, message_id = card.groups()
            if not idle.startswith("subscribestar/images2/") or not hover.startswith("subscribestar/images2/"):
                raise ValueError(f"Unexpected card art reference: {character} #{order}")
            condition = normalize_condition(match.group(1))
            entry = {"condition": condition, "messageId": message_id, "order": order}
            if message_id in CURATED_CARD_ART:
                if (idle, hover) != CURATED_CARD_ART[message_id]:
                    raise ValueError(f"Changed curated card reference: {message_id}")
                entry["idleArt"] = f"assets/game-phone/cards/{Path(idle).name}"
                entry["hoverArt"] = f"assets/game-phone/cards/{Path(hover).name}"
            key = unlock_key(condition, index)
            if key:
                entry["unlockEventKey"] = key
            cards.append(entry)
        if not cards or len(cards) > 3:
            raise ValueError(f"Unexpected card count for {character}: {len(cards)}")
        data[character] = cards
    total = sum(map(len, data.values()))
    if len(data) != EXPECTED_SCREENS or total != EXPECTED_CARDS:
        raise ValueError(f"Expected {EXPECTED_SCREENS} screens/{EXPECTED_CARDS} cards; got {len(data)}/{total}")
    identifiers = [card["messageId"] for cards in data.values() for card in cards]
    if len(identifiers) != len(set(identifiers)):
        raise ValueError("Duplicate PictureMessage ID")
    return data


def icon_sources(screens: str, base_images: Path, patch_images: Path | None) -> dict[str, Path]:
    sources = {}
    for name in PHONE_ICONS:
        if f'"{name}"' not in screens and name != "phonelock.png":
            raise ValueError(f"Phone icon not referenced by game UI: {name}")
        candidates = ([patch_images / name] if patch_images else []) + [base_images / name]
        source = next((candidate for candidate in candidates if candidate.is_file()), None)
        if source is None:
            raise FileNotFoundError(f"Missing source phone icon: {name}")
        sources[name] = source
    return sources


def curated_card_sources(base_images: Path, patch_images: Path | None) -> dict[str, Path]:
    sources = {}
    for paths in CURATED_CARD_ART.values():
        for relative in paths:
            candidates = ([patch_images / relative] if patch_images else []) + [base_images / relative]
            source = next((candidate for candidate in candidates if candidate.is_file()), None)
            if source is None:
                raise FileNotFoundError(f"Missing curated phone card: {relative}")
            sources[Path(relative).name] = source
    return sources


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone-source", type=Path, required=True)
    parser.add_argument("--screens", type=Path, required=True)
    parser.add_argument("--base-images", type=Path, required=True)
    parser.add_argument("--patch-images", type=Path)
    parser.add_argument("--character-events", type=Path, default=ROOT / "docs/game-character-events.js")
    parser.add_argument("--tracker-events", type=Path, default=ROOT / "docs/game-tracker-data.js")
    parser.add_argument("--asset-output", type=Path, default=ROOT.parent / "lil-game-assets/assets/game-phone")
    parser.add_argument(
        "--asset-base-url",
        default="https://lilchineseproject.github.io/lil-game-assets/",
        help="Public base URL prepended to generated phone card art paths",
    )
    parser.add_argument("--data-output", type=Path, default=ROOT / "docs/game-phone-data.js")
    parser.add_argument("--check", action="store_true", help="Verify the generated output without writing")
    args = parser.parse_args()

    index = event_index(
        read_js_object(args.character_events, "GAME_CHARACTER_EVENTS"),
        read_js_object(args.tracker_events, "GAME_TRACKER_DATA"),
    )
    cards = parse_phone_screens(args.phone_source.read_text(encoding="utf-8"), index)
    if args.asset_base_url:
        prefix = args.asset_base_url.rstrip("/") + "/"
        for character_cards in cards.values():
            for card in character_cards:
                for state in ("idleArt", "hoverArt"):
                    if card.get(state, "").startswith("assets/"):
                        card[state] = prefix + card[state]
    icons = icon_sources(args.screens.read_text(encoding="utf-8"), args.base_images, args.patch_images)
    card_art = curated_card_sources(args.base_images, args.patch_images)
    output = (
        "/* Generated from 0.61.1 ssphone.rpy; only curated nonsexual card art is included. */\n"
        + "const GAME_PHONE_DATA = "
        + json.dumps(cards, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    if args.check:
        if not args.data_output.is_file() or args.data_output.read_text(encoding="utf-8") != output:
            raise ValueError(f"Outdated phone data: {args.data_output}")
        for name, source in icons.items():
            target = args.asset_output / name
            if not target.is_file() or target.read_bytes() != source.read_bytes():
                raise ValueError(f"Outdated phone icon: {target}")
        for name, source in card_art.items():
            target = args.asset_output / "cards" / name
            if not target.is_file() or target.read_bytes() != source.read_bytes():
                raise ValueError(f"Outdated curated phone card: {target}")
    else:
        args.asset_output.mkdir(parents=True, exist_ok=True)
        for name, source in icons.items():
            shutil.copyfile(source, args.asset_output / name)
        (args.asset_output / "cards").mkdir(parents=True, exist_ok=True)
        for name, source in card_art.items():
            shutil.copyfile(source, args.asset_output / "cards" / name)
        args.data_output.parent.mkdir(parents=True, exist_ok=True)
        args.data_output.write_text(output, encoding="utf-8")
    print(f"Phone screens: {len(cards)}; message cards: {sum(map(len, cards.values()))}")
    print(f"Mapped event keys: {sum('unlockEventKey' in card for group in cards.values() for card in group)}")
    print(f"Phone icons: {len(icons)}; curated card artwork: {len(card_art)} files")


if __name__ == "__main__":
    main()
