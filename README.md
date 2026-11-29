# LiL Chinese Project 网站

GitHub Pages 通过 `.github/workflows/pages.yml` 发布 `docs/`，并将同一目录同步到远端服务器。

- `docs/index.html`：攻略书
- `docs/finder.html`：防剧透入口
- `docs/tools/`：独立功能站
- `docs/tools/music/`：AURA 音乐室静态版

音乐室的 198 首原始音频、背景和频谱由独立仓库 [lil-music-audio](https://github.com/LiLChineseProject/lil-music-audio) 的 GitHub Pages 提供；主站仅发布播放器代码。两处站点都不依赖访客本机的 `game` 路径。使用 `scripts/package_music_player.py` 从本地播放器和游戏资源重新生成 `docs/tools/music/`；输出目录必须为空。发布版不包含仅供 `file://` 使用的 `sample-audio.js`。

```powershell
python scripts/package_music_player.py --player-root 'D:\lil\音乐播放器' --game-root 'D:\lil\LessonsInLove0.50.0-0.50.0-pc\game' --output 'docs\tools\music' --audio-base-url 'https://lilchineseproject.github.io/lil-music-audio/' --asset-base-url 'https://lilchineseproject.github.io/lil-music-audio/'
```

更新音频、背景或频谱时，先把新增或更改的文件发布到资源仓库并核验 URL，再更新主站曲库。不要省略 `--audio-base-url` 或 `--asset-base-url`，否则打包脚本会重新把资源复制到主站。
