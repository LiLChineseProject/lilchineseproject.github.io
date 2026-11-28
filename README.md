# LiL Chinese Project 网站

GitHub Pages 通过 `.github/workflows/pages.yml` 发布 `docs/`，并将同一目录同步到远端服务器。

- `docs/index.html`：攻略书
- `docs/finder.html`：防剧透入口
- `docs/tools/`：独立功能站
- `docs/tools/music/`：AURA 音乐室静态版

音乐室的 198 首音频与所需背景、频谱文件均包含在发布目录中，不依赖用户本机的 `game` 路径。使用 `scripts/package_music_player.py` 从本地播放器和游戏资源重新生成 `docs/tools/music/`；打包目录必须为空。发布版不包含仅供 `file://` 使用的 `sample-audio.js`。

```powershell
python scripts/package_music_player.py --player-root 'D:\lil\音乐播放器' --game-root 'D:\lil\LessonsInLove0.50.0-0.50.0-pc\game' --output 'docs\tools\music'
```

当前 `docs/` 约 963 MB，接近 GitHub Pages 1 GB 的站点上限。后续较大的功能资源应迁到独立媒体托管服务，避免发布失败。
