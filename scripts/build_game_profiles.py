"""Build the 35 game-style profile pages from Lessons in Love screen definitions.

Example:
  python scripts/build_game_profiles.py --screens GAME/screens.rpy \
      --outfits GAME/profile_outfits.rpy --base-images BASE/game/images \
      --patch-images GAME/images --dlc-root DLC --font BASE/game/Hellowins.ttf \
      --avatar-archive-root BACKUP/ico \
      --asset-output ../lil-game-assets/assets/game-profiles \
      --data-output docs/game-profile-data.js
"""

import argparse
import hashlib
import json
import re
import shutil
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def repair_molly_dec2022_png(source: bytes) -> bytes:
    """Repair two known container defects in the original DLC image.

    Its alTF ancillary CRC is wrong and its IEND chunk lacks length and CRC.
    The IDAT pixel data is intact; refuse any other malformed chunk.
    """
    if not source.startswith(PNG_SIGNATURE):
        raise ValueError("Molly Dec 2022 outfit is not a PNG")
    output = bytearray(source)
    offset = len(PNG_SIGNATURE)
    corrected = 0
    saw_end = False
    while offset + 12 <= len(output):
        length = int.from_bytes(output[offset:offset + 4], "big")
        end = offset + 12 + length
        if end > len(output):
            raise ValueError("Truncated Molly Dec 2022 PNG chunk")
        chunk_type = bytes(output[offset + 4:offset + 8])
        expected = zlib.crc32(output[offset + 4:end - 4])
        saved = int.from_bytes(output[end - 4:end], "big")
        if saved != expected:
            if chunk_type != b"alTF" or corrected:
                raise ValueError(f"Unexpected PNG CRC error in {chunk_type!r}")
            output[end - 4:end] = expected.to_bytes(4, "big")
            corrected += 1
        offset = end
        if chunk_type == b"IEND":
            saw_end = True
            break
    if not saw_end and output[offset:] == b"IEND":
        output[offset:] = b"\x00\x00\x00\x00IEND" + zlib.crc32(b"IEND").to_bytes(4, "big")
        offset = len(output)
        saw_end = True
    if not saw_end or offset != len(output):
        raise ValueError("Malformed Molly Dec 2022 PNG ending")
    return bytes(output)


def render_generic_heading(font: ImageFont.FreeTypeFont, accent: str) -> Image.Image:
    """Rasterize Generic with the game's profile-title treatment and placement."""
    scratch = Image.new("RGBA", (500, 160))
    ImageDraw.Draw(scratch).text(
        (30, 30), "generic", font=font, fill=accent,
        stroke_width=4, stroke_fill="#000000",
    )
    ink = scratch.getbbox()
    if ink is None:
        raise ValueError("Generic heading did not render")
    glyph = scratch.crop(ink)
    tile = Image.new("RGBA", (355, 108))
    # The original Replays lettering is centered around (1625, 765) in the
    # 1920x1080 source image; this tile overlays x1450..1805, y713..821.
    x = round(175 - glyph.width / 2)
    y = round(52 - glyph.height / 2)
    if not (0 <= x and 0 <= y and x + glyph.width <= 355 and y + glyph.height <= 108):
        raise ValueError("Generic heading exceeds the original title area")
    tile.alpha_composite(glyph, (x, y))
    return tile


def screen_body(source: str, name: str) -> str:
    match = re.search(
        rf"^screen {re.escape(name)}\s*\(\s*\)\s*:(.*?)(?=^screen \w+|\Z)",
        source,
        re.M | re.S,
    )
    if not match:
        raise ValueError(f"Missing profile screen: {name}")
    return match.group(1)


def portrait_names(source: str, screen: str) -> list[str]:
    body = screen_body(source, screen)
    names = re.findall(r'^\s+idle "(\w+)thumb1\.png"', body, re.M)
    if not names:
        raise ValueError(f"No portraits in {screen}")
    return names


def outfit_choices(source: str, character: str) -> list[dict[str, str]]:
    match = re.search(
        rf"^    def {re.escape(character)}_next_outfit\(\)\s*:(.*?)(?=^    def \w+\(|\Z)",
        source,
        re.M | re.S,
    )
    if not match:
        raise ValueError(f"Missing outfit function for {character}")
    choices = []
    for line in match.group(1).splitlines():
        if line.lstrip().startswith("#"):
            continue
        match = re.search(r'ProfileOutfit\("([^"]+)",\s*"([^"]+\.png)"\)', line)
        if match and match.group(2) not in {choice["file"] for choice in choices}:
            choices.append({"label": match.group(1), "file": match.group(2)})
    if not choices:
        raise ValueError(f"No outfit images for {character}")
    return choices


def profile_data(screens: str, outfits: str) -> dict[str, dict]:
    groups = {
        "main": portrait_names(screens, "eventtrackermaincharahub"),
        "side": portrait_names(screens, "eventtrackersidecharahub"),
    }
    if len(groups["main"]) != 20 or len(groups["side"]) != 15:
        raise ValueError(f"Expected 20 main and 15 side profiles, got {groups}")
    profiles = {}
    for group, names in groups.items():
        for character in names:
            body = screen_body(screens, f"gamemenu{character}")
            background = re.search(r'^\s+add "(game_menu[^"\n]+\.png)"', body, re.M)
            height = re.search(r'Height:\s*([^{}]+)', body)
            birthday = re.search(r'Birthday:\s*([^{}]+)', body)
            accent = re.search(r'\{color=(#[0-9A-Fa-f]{6})\}Height:', body)
            facts_layout = re.search(
                r'vbox:\s*xalign ([0-9.]+)\s*yalign ([0-9.]+)\s*text \("\{color=',
                body,
            )
            outfit_control = re.search(
                r'textbutton _\("\{size=\+(\d+)\}Change Profile Outfit\{/size\}"\):\s*'
                r'action [^\n]+\s*xalign ([0-9.]+) yalign ([0-9.]+)',
                body,
            )
            event_art = re.search(
                r'^\s+idle "([^"\n]+rep1\.png)"\s+hover "([^"\n]+rep2\.png)"',
                body,
                re.M,
            )
            replay_art = [
                (idle, hover)
                for idle, hover in re.findall(
                    r'idle "([^"]+)"\s+hover "([^"]+)"\s+xalign 0\.925 yalign 0\.935',
                    body,
                )
                if idle != "lock.png"
            ]
            replay_idle, replay_hover = replay_art[0] if replay_art else ("lock.png", "lock.png")
            if not all((background, height, birthday, accent, facts_layout, outfit_control, event_art)):
                raise ValueError(f"Incomplete game profile: {character}")
            if (float(facts_layout.group(1)), float(facts_layout.group(2))) != (0.85, 0.38):
                raise ValueError(f"Unexpected facts alignment: {character}")
            choices = outfit_choices(outfits, character)
            if background.group(1) not in {choice["file"] for choice in choices}:
                choices.insert(0, {"label": "Default", "file": background.group(1)})
            profiles[character] = {
                "group": group,
                "background": background.group(1),
                "outfits": choices,
                "height": height.group(1).strip(),
                "birthday": birthday.group(1).strip(),
                "accent": accent.group(1),
                "outfitControl": {
                    "fontSize": 33 + int(outfit_control.group(1)),
                    "xalign": float(outfit_control.group(2)),
                    "yalign": float(outfit_control.group(3)),
                },
                "events": {"idle": event_art.group(1), "hover": event_art.group(2)},
                "generic": {
                    "idle": f"generic-{character}-1.png",
                    "hover": f"generic-{character}-2.png",
                    "sourceIdle": replay_idle,
                    "sourceHover": replay_hover,
                },
            }
    return profiles


def dlc_outfits(root: Path, characters: set[str]) -> tuple[dict[str, list[dict[str, str]]], dict[str, Path]]:
    """Read installed profile outfits from DLC scripts in release order."""
    if not root.is_dir():
        raise FileNotFoundError(root)
    pattern = re.compile(
        r"^\s*install_profile_outfit\(\s*['\"]([^'\"]+)['\"]\s*,\s*"
        r"['\"]([^'\"]+)['\"]\s*,\s*['\"](game_menu[^'\"]+\.png)['\"]\s*\)",
        re.M,
    )
    entries = []
    for script in sorted(root.rglob("*.rpy")):
        if "tl" in script.relative_to(root).parts:
            continue
        source = script.read_text(encoding="utf-8", errors="replace")
        for match in pattern.finditer(source):
            character, label, filename = match.groups()
            key = character.lower()
            if key not in characters:
                raise ValueError(f"Unknown DLC profile character: {character} ({script})")
            image = script.parents[2] / "images" / filename
            if not image.is_file():
                raise FileNotFoundError(image)
            date = re.search(
                r"\b(Jan|Feb|March|April|May|June|July|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b",
                label, re.I,
            )
            if not date:
                raise ValueError(f"DLC outfit has no release date: {label} ({script})")
            release = (int(date.group(2)), MONTHS[date.group(1)[:3].lower()])
            if key == "sana" and filename == "game_menusanadec2022.png":
                label = "Sana Dec 2022"  # The DLC script labels Sana as Sara.
            entries.append((release, str(script), match.start(), key, label, filename, image))
    if not entries:
        raise ValueError(f"No DLC profile outfits found in {root}")

    choices: dict[str, list[dict[str, str]]] = {name: [] for name in characters}
    paths: dict[str, Path] = {}
    labels: dict[str, tuple[str, str]] = {}
    for _, _, _, character, label, filename, image in sorted(entries):
        if filename in paths:
            if labels[filename] != (character, label):
                raise ValueError(f"Conflicting DLC outfit metadata: {filename}")
            if hashlib.sha256(paths[filename].read_bytes()).digest() != hashlib.sha256(image.read_bytes()).digest():
                raise ValueError(f"Conflicting DLC outfit images: {filename}")
            continue
        paths[filename] = image
        labels[filename] = (character, label)
        choices[character].append({"label": label, "file": filename})
    return choices, paths


def source_image(name: str, base: Path, patch: Path | None) -> Path:
    parts = Path(name).parts
    if not parts or ".." in parts or Path(name).is_absolute() or not (
        len(parts) == 1 or parts[:2] == ("subscribestar", "images2")
    ):
        raise ValueError(f"Unexpected asset path: {name}")
    path = patch / name if patch and (patch / name).is_file() else base / name
    if not path.is_file():
        raise FileNotFoundError(path)
    return path


def archive_changed_outfits(
    profiles: dict[str, dict], base: Path, patch: Path | None, dlc_paths: dict[str, Path]
) -> dict[str, Path]:
    """Keep 0.61 artwork beside the current patch version of the same outfit."""
    archived: dict[str, Path] = {}
    if patch is None:
        return archived
    for profile in profiles.values():
        choices = []
        for choice in profile["outfits"]:
            choices.append(choice)
            filename = choice["file"]
            original, updated = base / filename, patch / filename
            if filename in dlc_paths or not (original.is_file() and updated.is_file()):
                continue
            if hashlib.sha256(original.read_bytes()).digest() == hashlib.sha256(updated.read_bytes()).digest():
                continue
            archive_name = f"archive-0.61/{filename}"
            archived[archive_name] = original
            choices.append({"label": f'{choice["label"]} (0.61)', "file": archive_name})
        profile["outfits"] = choices
    return archived


def decoded_image_digest(path: Path) -> bytes:
    """Identify the artwork rather than its PNG encoding or metadata."""
    with Image.open(path) as image:
        rgba = image.convert("RGBA")
        digest = hashlib.sha256()
        digest.update(rgba.width.to_bytes(4, "big"))
        digest.update(rgba.height.to_bytes(4, "big"))
        digest.update(rgba.tobytes())
        return digest.digest()


def add_avatar_variants(
    profiles: dict[str, dict], base: Path, patch: Path | None, backup: Path | None
) -> dict[str, Path]:
    """Archive distinct idle/hover portrait pairs from the game and backups."""
    if backup is not None and not backup.is_dir():
        raise FileNotFoundError(backup)
    archived: dict[str, Path] = {}
    for character, profile in profiles.items():
        idle_name, hover_name = f"{character}thumb1.png", f"{character}thumb2.png"
        latest = (source_image(idle_name, base, patch), source_image(hover_name, base, patch))
        variants = [{
            "label": "0.61.1", "idle": f"assets/finder-tracker/{idle_name}",
            "hover": f"assets/finder-tracker/{hover_name}",
        }]
        seen = {(decoded_image_digest(latest[0]), decoded_image_digest(latest[1]))}
        sources = [("0.61", "0.61", base)]
        if backup is not None:
            sources.extend((f"备份 {index}", f"ico-{index}", backup / index) for index in ("2", "1", "3"))
        for label, folder, root in sources:
            idle, hover = root / idle_name, root / hover_name
            if not idle.exists() and not hover.exists():
                continue
            if not idle.is_file() or not hover.is_file():
                raise FileNotFoundError(f"Incomplete avatar pair: {idle}, {hover}")
            fingerprint = (decoded_image_digest(idle), decoded_image_digest(hover))
            if fingerprint in seen:
                continue
            seen.add(fingerprint)
            output_idle = f"avatars/{folder}/{idle_name}"
            output_hover = f"avatars/{folder}/{hover_name}"
            archived[output_idle], archived[output_hover] = idle, hover
            variants.append({
                "label": label,
                "idle": f"assets/game-profiles/{output_idle}",
                "hover": f"assets/game-profiles/{output_hover}",
            })
        profile["avatars"] = variants
    return archived


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screens", type=Path, required=True)
    parser.add_argument("--outfits", type=Path, required=True)
    parser.add_argument("--base-images", type=Path, required=True)
    parser.add_argument("--patch-images", type=Path)
    parser.add_argument("--dlc-root", type=Path, help="Directory containing optional DLC game scripts and outfit images")
    parser.add_argument("--avatar-archive-root", type=Path, help="Historical thumb1/thumb2 pairs in numbered backup folders")
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--asset-output", type=Path, required=True)
    parser.add_argument(
        "--asset-base-url",
        default="https://lilchineseproject.github.io/lil-game-assets/",
        help="Public base URL prepended to generated avatar asset paths",
    )
    parser.add_argument("--data-output", type=Path, required=True)
    args = parser.parse_args()

    data = profile_data(
        args.screens.read_text(encoding="utf-8"),
        args.outfits.read_text(encoding="utf-8"),
    )
    dlc_paths: dict[str, Path] = {}
    if args.dlc_root:
        extras, dlc_paths = dlc_outfits(args.dlc_root, set(data))
        for character, choices in extras.items():
            existing = {choice["file"] for choice in data[character]["outfits"]}
            data[character]["outfits"].extend(choice for choice in choices if choice["file"] not in existing)
    archived_outfits = archive_changed_outfits(data, args.base_images, args.patch_images, dlc_paths)
    archived_avatars = add_avatar_variants(data, args.base_images, args.patch_images, args.avatar_archive_root)
    assets = {
        image["file"]
        for profile in data.values()
        for image in profile["outfits"]
    }
    for profile in data.values():
        assets.update(profile["events"].values())
    source_paths = {
        name: archived_outfits.get(name) or dlc_paths.get(name) or source_image(name, args.base_images, args.patch_images)
        for name in assets
    }
    for profile in data.values():
        for outfit in profile["outfits"]:
            with Image.open(source_paths[outfit["file"]]) as image:
                # The game's transparent white profile image sits on black.
                # Match that composited shade when covering the baked Replays word.
                pixel = image.convert("RGBA").getpixel((1400, 700))
            if pixel[:3] != (255, 255, 255):
                raise ValueError(f"Unexpected profile background: {outfit['file']}")
            outfit["matte"] = pixel[3]
    generic_sources = {}
    for character, profile in data.items():
        entry = profile["generic"]
        generic_sources[entry["idle"]] = source_image(entry.pop("sourceIdle"), args.base_images, args.patch_images)
        generic_sources[entry["hover"]] = source_image(entry.pop("sourceHover"), args.base_images, args.patch_images)
        entry["heading"] = f"generic-heading-{character}.png"
    if not args.font.is_file():
        raise FileNotFoundError(args.font)

    args.asset_output.mkdir(parents=True, exist_ok=True)
    for name, source in source_paths.items():
        target = args.asset_output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if name == "game_menumollydec2022.png":
            target.write_bytes(repair_molly_dec2022_png(source.read_bytes()))
        else:
            shutil.copyfile(source, target)
    for name, source in archived_avatars.items():
        target = args.asset_output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    for name, source in generic_sources.items():
        shutil.copyfile(source, args.asset_output / name)
    shutil.copyfile(args.font, args.asset_output / "Hellowins.ttf")
    title_font = ImageFont.truetype(args.font, 71)
    for profile in data.values():
        render_generic_heading(title_font, profile["accent"]).save(
            args.asset_output / profile["generic"]["heading"], optimize=True,
        )
    if args.asset_base_url:
        prefix = args.asset_base_url.rstrip("/") + "/"
        for profile in data.values():
            for avatar in profile["avatars"]:
                for state in ("idle", "hover"):
                    if avatar[state].startswith("assets/"):
                        avatar[state] = prefix + avatar[state]
    args.data_output.parent.mkdir(parents=True, exist_ok=True)
    args.data_output.write_text(
        "/* Generated from game screens.rpy, profile_outfits.rpy, DLC scripts, and historical image archives. */\n"
        + "const GAME_PROFILE_DATA = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    print(f"Profiles: {len(data)} (20 main, 15 side)")
    print(f"Outfit images: {len({image['file'] for p in data.values() for image in p['outfits']})}")
    print(f"DLC outfit images: {len(dlc_paths)}")
    print(f"Archived 0.61 outfit images: {len(archived_outfits)}")
    print(f"Archived avatar pairs: {len(archived_avatars) // 2}")
    print(f"Profiles with avatar choices: {sum(len(profile['avatars']) > 1 for profile in data.values())}")
    print(f"Game assets copied: {len(source_paths)} + Hellowins.ttf")
    print(f"Original Replays images reused for Generic: {len(generic_sources)}")
    print(f"Rasterized Generic headings: {len(data)}")
    print(f"Asset bytes: {sum(p.stat().st_size for p in args.asset_output.rglob('*') if p.is_file())}")


if __name__ == "__main__":
    main()
