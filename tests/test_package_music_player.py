import json
import tempfile
import unittest
from pathlib import Path

from scripts.package_music_player import CATALOG_PREFIX, RUNTIME_FILES, package, read_catalog


BASE = "https://lilchineseproject.github.io/lil-music-audio/"


class PackageMusicPlayerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.player = root / "player"
        self.game = root / "game"
        self.output = root / "output"
        self.player.mkdir()
        self.game.mkdir()
        for name in RUNTIME_FILES:
            (self.player / name).write_text(
                '<script src="sample-audio.js" defer></script>\n<script src="sample-spectrum.js" defer></script>\n' if name == "index.html" else "",
                encoding="utf-8",
            )
        (self.player / "ui-glass.css").write_text("glass styling", encoding="utf-8")
        (self.player / "assets").mkdir()
        (self.player / "assets/10c.mp3").write_bytes(b"sample audio")
        (self.player / "assets/abox.webp").write_bytes(b"background")
        (self.player / "assets/aboxabox42.webp").write_bytes(b"sample background")
        (self.player / "assets/yasuseesinthedark35.webp").write_bytes(b"favorites background")
        (self.player / "assets/favicon.svg").write_text("<svg/>", encoding="utf-8")
        (self.player / "spectra").mkdir()
        (self.player / "spectra/song.js").write_text("spectrum", encoding="utf-8")
        (self.game / "song.mp3").write_bytes(b"song audio")
        (self.game / "nib").mkdir()
        (self.game / "nib/Dash.wav").write_bytes(b"nested audio")
        (self.game / "images").mkdir()
        (self.game / "images/scene.webp").write_bytes(b"scene")
        entries = [
            {"id": "game:song", "path": "song.mp3", "src": "../game/song.mp3",
             "spectrum": "spectra/song.js", "background": "../game/images/scene.webp"},
            {"id": "game:dash", "path": "nib/Dash.wav", "src": "../game/nib/Dash.wav",
             "background": "assets/abox.webp"},
            {"id": "sample-10c", "path": "10c.mp3", "src": "../game/10c.mp3",
             "background": "assets/abox.webp"},
        ]
        (self.player / "catalog.js").write_text(
            CATALOG_PREFIX + json.dumps(entries) + ";\n", encoding="utf-8"
        )

    def test_external_audio_uses_urls_without_copying_audio(self):
        package(self.player, self.game, self.output, audio_base_url=BASE)
        entries = read_catalog(self.output / "catalog.js")
        self.assertEqual(
            [entry["src"] for entry in entries],
            [BASE + "media/audio/song.mp3", BASE + "media/audio/nib/Dash.wav", BASE + "assets/10c.mp3"],
        )
        self.assertEqual(list(self.output.rglob("*.mp3")), [])
        self.assertEqual(list(self.output.rglob("*.wav")), [])
        self.assertTrue((self.output / "media/backgrounds/images/scene.webp").is_file())
        self.assertTrue((self.output / "spectra/song.js").is_file())
        self.assertTrue((self.output / "assets/abox.webp").is_file())
        self.assertTrue((self.output / "ui-glass.css").is_file())

    def test_external_audio_still_checks_local_background(self):
        (self.game / "images/scene.webp").unlink()
        with self.assertRaises(FileNotFoundError):
            package(self.player, self.game, self.output, audio_base_url=BASE)

    def test_external_audio_requires_https_base(self):
        with self.assertRaises(ValueError):
            package(self.player, self.game, self.output, audio_base_url="http://example.com/audio/")

    def test_default_mode_still_copies_audio(self):
        package(self.player, self.game, self.output)
        self.assertTrue((self.output / "media/audio/song.mp3").is_file())
        self.assertTrue((self.output / "media/audio/nib/Dash.wav").is_file())
        self.assertTrue((self.output / "assets/10c.mp3").is_file())

    def test_external_assets_use_urls_without_copying_visuals(self):
        package(self.player, self.game, self.output, audio_base_url=BASE, asset_base_url=BASE)
        entries = read_catalog(self.output / "catalog.js")
        self.assertEqual(entries[0]["background"], BASE + "media/backgrounds/images/scene.webp")
        self.assertEqual(entries[0]["spectrum"], BASE + "spectra/song.js")
        self.assertEqual(entries[1]["background"], BASE + "assets/abox.webp")
        self.assertFalse((self.output / "media/backgrounds").exists())
        self.assertFalse((self.output / "spectra").exists())
        self.assertFalse((self.output / "sample-spectrum.js").exists())
        self.assertTrue((self.output / "assets/favicon.svg").is_file())
        self.assertIn(BASE + "sample-spectrum.js", (self.output / "index.html").read_text(encoding="utf-8"))

    def test_external_assets_require_local_source_and_https(self):
        with self.assertRaises(ValueError):
            package(self.player, self.game, self.output, asset_base_url="http://example.com/")
        (self.game / "images/scene.webp").unlink()
        with self.assertRaises(FileNotFoundError):
            package(self.player, self.game, self.output, asset_base_url=BASE)


if __name__ == "__main__":
    unittest.main()
