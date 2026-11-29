"""Package the local AURA player as a static directory.

Example:
    python scripts/package_music_player.py --player-root D:/lil/音乐播放器 --game-root D:/lil/LessonsInLove0.50.0-0.50.0-pc/game --output docs/tools/music --audio-base-url https://lilchineseproject.github.io/lil-music-audio/ --asset-base-url https://lilchineseproject.github.io/lil-music-audio/

The output directory must be absent or empty. This script never changes game files.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
from pathlib import Path, PurePosixPath
from urllib.parse import quote, urlsplit


RUNTIME_FILES = (
    "index.html",
    "styles.css",
    "home-glass.css",
    "ui-glass.css",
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


def normalize_audio_base_url(value: str) -> str:
    url = urlsplit(value)
    if url.scheme != "https" or not url.netloc or url.username or url.password or url.query or url.fragment:
        raise ValueError("Audio base URL must be an HTTPS directory URL")
    return value.rstrip("/") + "/"


def package(player_root: Path, game_root: Path, output: Path, audio_base_url: str | None = None, asset_base_url: str | None = None) -> None:
    player_root = player_root.resolve()
    game_root = game_root.resolve()
    output = output.resolve()
    if audio_base_url is not None:
        audio_base_url = normalize_audio_base_url(audio_base_url)
    if asset_base_url is not None:
        asset_base_url = normalize_audio_base_url(asset_base_url)
    if output.exists() and any(output.iterdir()):
        raise ValueError(f"Output directory must be empty: {output}")
    output.mkdir(parents=True, exist_ok=True)

    entries = read_catalog(player_root / "catalog.js")
    index = (player_root / "index.html").read_text(encoding="utf-8")
    index, removed = re.subn(r'^\s*<script src="sample-audio\.js" defer></script>\s*\n', "", index, flags=re.M)
    if removed != 1:
        raise ValueError("Expected one local-only sample-audio.js script tag")
    if asset_base_url:
        index = index.replace('src="sample-spectrum.js"', f'src="{asset_base_url}sample-spectrum.js"')
        index = index.replace('catalog.js?v=audio-split-20261129-1', 'catalog.js?v=asset-split-20261129-1')
        index = index.replace('app.js?v=audio-split-20261129-2', 'app.js?v=asset-split-20261129-1')
        index = index.replace('focus.js?v=mobile-20261129-6', 'focus.js?v=asset-split-20261129-1')
        index = index.replace('focus.css?v=mobile-20261129-6', 'focus.css?v=asset-split-20261129-1')
        for name in ("aboxabox42.webp", "yasuseesinthedark35.webp"):
            index = index.replace(f"assets/{name}", f"{asset_base_url}assets/{name}")
    (output / "index.html").write_text(index, encoding="utf-8")
    for name in RUNTIME_FILES:
        if name == "index.html" or (asset_base_url and name == "sample-spectrum.js"):
            continue
        if asset_base_url and name in ("app.js", "focus.js", "focus.css"):
            content = (player_root / name).read_text(encoding="utf-8")
            for asset in ("aboxabox42.webp", "yasuseesinthedark35.webp"):
                content = content.replace(f"assets/{asset}", f"{asset_base_url}assets/{asset}")
            (output / name).write_text(content, encoding="utf-8")
        else:
            copy_file(player_root / name, output / name)
    def ignore_audio(_directory: str, names: list[str]) -> set[str]:
        return {name for name in names if Path(name).suffix.lower() in {".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".opus"}}

    if asset_base_url:
        copy_file(player_root / "assets/favicon.svg", output / "assets/favicon.svg")
        for name in ("aboxabox42.webp", "yasuseesinthedark35.webp"):
            if not (player_root / "assets" / name).is_file():
                raise FileNotFoundError(player_root / "assets" / name)
        if not (player_root / "sample-spectrum.js").is_file():
            raise FileNotFoundError(player_root / "sample-spectrum.js")
        if not audio_base_url:
            copy_file(player_root / "assets/10c.mp3", output / "assets/10c.mp3")
    else:
        shutil.copytree(
            player_root / "assets", output / "assets", dirs_exist_ok=True,
            ignore=ignore_audio if audio_base_url is not None else None,
        )
        shutil.copytree(player_root / "spectra", output / "spectra", dirs_exist_ok=True)

    for entry in entries:
        source_url = str(entry["src"])
        if entry["id"] == "sample-10c":
            relative_audio = Path("assets/10c.mp3")
            entry["src"] = audio_base_url + quote(relative_audio.as_posix()) if audio_base_url else relative_audio.as_posix()
        else:
            source = (player_root / source_url).resolve()
            if not source.is_relative_to(game_root):
                raise ValueError(f"Audio outside game directory: {source}")
            relative = safe_relative(str(entry["path"]))
            destination = Path("media/audio") / relative
            if audio_base_url:
                entry["src"] = audio_base_url + quote(destination.as_posix())
            else:
                copy_file(source, output / destination)
                entry["src"] = destination.as_posix()

        for field in ("background", "roomBackground"):
            value = entry.get(field)
            if not isinstance(value, str):
                continue
            if value.startswith("assets/"):
                if asset_base_url:
                    relative = safe_relative(value)
                    if not (player_root / relative).is_file():
                        raise FileNotFoundError(player_root / relative)
                    entry[field] = asset_base_url + quote(relative.as_posix())
                continue
            source = (player_root / value).resolve()
            if not source.is_relative_to(game_root):
                raise ValueError(f"Background outside game directory: {source}")
            destination = Path("media/backgrounds") / source.relative_to(game_root)
            if asset_base_url:
                if not source.is_file():
                    raise FileNotFoundError(source)
                entry[field] = asset_base_url + quote(destination.as_posix())
            else:
                copy_file(source, output / destination)
                entry[field] = destination.as_posix()
        if asset_base_url and entry.get("spectrum"):
            relative = safe_relative(str(entry["spectrum"]))
            if not (player_root / relative).is_file():
                raise FileNotFoundError(player_root / relative)
            entry["spectrum"] = asset_base_url + quote(relative.as_posix())

    (output / "catalog.js").write_text(
        CATALOG_PREFIX + json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    local_fields = (() if asset_base_url else ("background", "spectrum", "roomBackground")) + (() if audio_base_url else ("src",))
    references = [str(entry[key]) for entry in entries for key in local_fields if entry.get(key)]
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
    parser.add_argument("--audio-base-url", help="Serve audio from an external HTTPS directory instead of copying it")
    parser.add_argument("--asset-base-url", help="Serve backgrounds and spectra from an external HTTPS directory instead of copying them")
    args = parser.parse_args()
    package(args.player_root, args.game_root, args.output, audio_base_url=args.audio_base_url, asset_base_url=args.asset_base_url)
