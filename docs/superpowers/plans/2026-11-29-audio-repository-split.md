# AURA Audio Repository Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve all 198 original-quality audio files from a separate GitHub Pages repository so routine main-site deployments no longer upload them.

**Architecture:** Publish an immutable snapshot of the current audio files from public `LiLChineseProject/lil-music-audio` at `https://lilchineseproject.github.io/lil-music-audio/`. The authoritative player source remains `D:/lil/音乐播放器/`; the main-site packager emits full audio URLs and skips audio copies, while backgrounds and spectra remain on the main site.

**Tech Stack:** Python 3 standard library, plain JavaScript/HTML, Git, GitHub Pages, PowerShell for file inventory.

**Spec:** `docs/superpowers/specs/2026-11-29-audio-repository-split-design.md`

## Global Constraints

- Keep 198 audio entries and original file bytes; retain `media/audio/` and `assets/10c.mp3` paths in the new repo.
- Create the audio repository under `LiLChineseProject`, publicly accessible at `https://lilchineseproject.github.io/lil-music-audio/`.
- Keep `file://` embedded sample playback and local game-directory playback working.
- Use full HTTPS audio URLs so the GitHub Pages site and the synchronized remote server behave the same way.
- Do not remove main-site audio until the new Pages site responds successfully for all files.
- Main-site docs output must contain no MP3/WAV after the switch; existing backgrounds and spectra remain local.

## Review Focus

- An audio URL with a nested path (`media/audio/nib/Dash.wav`) must preserve case and subdirectories.
- The special sample track must use the remote URL online and the embedded Blob under `file://`.
- External-audio packaging must not accidentally copy `assets/10c.mp3` through the general assets directory copy.
- A URL must not be passed into local `safe_relative()` validation; local backgrounds and spectra still require file checks.
- The already synchronized remote server must request audio from the full GitHub Pages URL.

---

### Task 1: Publish the dedicated audio snapshot

**Files:** Create a sibling checkout at `D:/lil/lil-music-audio/` with `media/audio/`, `assets/10c.mp3`, a minimal `index.html`, and a manifest. Source is the current published copy under `docs/tools/music/`.

**Interfaces:** Produces the stable base URL `https://lilchineseproject.github.io/lil-music-audio/` and a manifest of 198 relative paths and SHA-256 digests.

- [ ] Inventory and hash all 198 existing audio files; verify each is under GitHub's individual file limit.
- [ ] Create the public organization repository and add only those audio files plus the small manifest/index.
- [ ] Push the initial snapshot and enable GitHub Pages from the repository root.
- [ ] Verify Pages deployment, all 198 URLs (including nested WAV and the sample) with HTTP HEAD, byte-range response, and CORS header.
- [ ] Commit the snapshot and record its commit SHA before touching the main-site audio directory.

### Task 2: Make the packager support external audio

**Files:** Modify `scripts/package_music_player.py`; add focused tests under `tests/test_package_music_player.py`.

**Interfaces:** `package(player_root: Path, game_root: Path, output: Path, audio_base_url: str | None = None) -> None`; CLI option `--audio-base-url`. When set, each catalog `src` is `<base>/<relative audio path>`, including `assets/10c.mp3`, and no audio is copied.

- [ ] Write a fixture test with one normal track, one nested WAV, and the sample; assert remote URLs, no output audio, and local background/spectrum checks. Add a negative test for an unsafe path or missing local image.
- [ ] Run the tests to confirm the current packager fails external mode.
- [ ] Add URL validation/normalization, exclude sample MP3 from general assets copy, and separate remote source checks from local asset checks.
- [ ] Run the focused tests and a package smoke build against the real source into an empty temporary output; confirm 198 entries and zero MP3/WAV.
- [ ] Commit packager and tests on `audio-repo-split`.

### Task 3: Update authoritative player source

**Files:** Modify `D:/lil/音乐播放器/app.js` and `index.html` and corresponding main-site copies after packaging.

**Interfaces:** Online `sample.src` comes from the packaged catalog; local mode still uses `assets/10c.mp3` or embedded Blob. The HTML audio element starts without a hard-coded MP3 URL.

- [ ] Add a targeted browser or script check proving the sample chooses its packaged remote URL and `file://` keeps the embedded source.
- [ ] Change source `app.js`/`index.html` and run `node --check`.
- [ ] Package again and inspect the published copy for the same source behavior; verify no hard-coded old online sample request.
- [ ] Play the sample and a regular track in a local preview before removing old audio.
- [ ] Commit source-facing runtime changes with the main-site packaging changes.

### Task 4: Switch the main site and deploy

**Files:** Remove `docs/tools/music/media/audio/**` and `docs/tools/music/assets/10c.mp3`; regenerate `catalog.js`; update `D:/lil/音乐播放器/README.md` and the main-site packaging instructions.

**Interfaces:** All 198 catalog `src` values point to the new Pages base; main-site `docs/` remains around 75 MiB and contains no audio files.

- [ ] Reconfirm the separate audio site is live; regenerate packaged assets using `--audio-base-url`.
- [ ] Remove only the copied audio files from the main-site working tree; verify all backgrounds, spectra, and other player assets remain.
- [ ] Run syntax, packager tests, URL/file inventory, and local browser playback on desktop and mobile width.
- [ ] Push the feature branch, review its diff, merge the PR, and wait for Pages plus remote sync success.
- [ ] Verify live catalog URLs, sample and nested audio playback, byte ranges, and reduced main-site artifact size.

## Rollback

If online playback fails after main-site merge, revert the main-site merge while retaining the dedicated audio repository. This restores the previous relative audio paths without modifying the game files.
