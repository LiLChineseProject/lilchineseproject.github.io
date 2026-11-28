"""Package the local AURA player as a self-contained static directory.

Example:
    python scripts/package_music_player.py --player-root D:/lil/音乐播放器 --output docs/tools/music

The output directory must be absent or empty. This script never changes game files.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
from pathlib import Path, PurePosixPath


RUNTIME_FILES = (
    "index.html",
    "styles.css",
    "home-glass.css",
    "focus.css",
    "space-layout.css",
    "playlist.css",
    "playlist.js",
    "app.js",
    "sample-spectrum.js",
    "spectrum.js",
    "focus.js",
)
CATALOG_PREFIX = "window.AuraGameCatalog = "


def read_catalog(path: Path) -> list[dict[str, object]]:
    text = path.read_text(encoding="utf-8").strip()
    if not text.startswith(CATALOG_PREFIX) or not text.endswith(";"):
        raise ValueError("Unexpected catalog.js format")
    entries = json.loads(text[len(CATALOG_PREFIX):-1])
    if not isinstance(entries, list):
        raise ValueError("catalog.js must contain a list")
    return entries


def safe_relative(value: str) -> Path:
    parts = PurePosixPath(value.replace("\\", "/")).parts
    if not parts or any(part in ("", ".", "..") for part in parts) or value.startswith(("/", "\\")):
        raise ValueError(f"Unsafe asset path: {value}")
    return Path(*parts)


def copy_file(source: Path, target: Path) -> None:
    if not source.is_file():
        raise FileNotFoundError(source)
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        shutil.copy2(source, target)


def package(player_root: Path, game_root: Path, output: Path) -> None:
    player_root = player_root.resolve()
    game_root = game_root.resolve()
    output = output.resolve()
    if output.exists() and any(output.iterdir()):
        raise ValueError(f"Output directory must be empty: {output}")
    output.mkdir(parents=True, exist_ok=True)

    entries = read_catalog(player_root / "catalog.js")
    index = (player_root / "index.html").read_text(encoding="utf-8")
    index, removed = re.subn(r'^\s*<script src="sample-audio\.js" defer></script>\s*\n', "", index, flags=re.M)
    if removed != 1:
        raise ValueError("Expected one local-only sample-audio.js script tag")
    (output / "index.html").write_text(index, encoding="utf-8")
    for name in RUNTIME_FILES:
        if name != "index.html":
            copy_file(player_root / name, output / name)
    shutil.copytree(player_root / "assets", output / "assets", dirs_exist_ok=True)
    shutil.copytree(player_root / "spectra", output / "spectra", dirs_exist_ok=True)

    for entry in entries:
        source_url = str(entry["src"])
        if entry["id"] == "sample-10c":
            entry["src"] = "assets/10c.mp3"
        else:
            source = (player_root / source_url).resolve()
            if not source.is_relative_to(game_root):
                raise ValueError(f"Audio outside game directory: {source}")
            relative = safe_relative(str(entry["path"]))
            destination = Path("media/audio") / relative
            copy_file(source, output / destination)
            entry["src"] = destination.as_posix()

        for field in ("background", "roomBackground"):
            value = entry.get(field)
            if not isinstance(value, str) or value.startswith("assets/"):
                continue
            source = (player_root / value).resolve()
            if not source.is_relative_to(game_root):
                raise ValueError(f"Background outside game directory: {source}")
            destination = Path("media/backgrounds") / source.relative_to(game_root)
            copy_file(source, output / destination)
            entry[field] = destination.as_posix()

    (output / "catalog.js").write_text(
        CATALOG_PREFIX + json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    references = [str(entry[key]) for entry in entries for key in ("src", "background", "spectrum", "roomBackground") if entry.get(key)]
    missing = [reference for reference in references if not (output / safe_relative(reference)).is_file()]
    if missing:
        raise FileNotFoundError(f"Packaged files missing: {missing[:10]}")
    files = list(output.rglob("*"))
    size = sum(path.stat().st_size for path in files if path.is_file())
    print(f"Packaged {len(entries)} tracks into {output}")
    print(f"Files: {sum(path.is_file() for path in files)}; size: {size / 1024 ** 2:.1f} MiB")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--player-root", type=Path, required=True)
    parser.add_argument("--game-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    package(args.player_root, args.game_root, args.output)
