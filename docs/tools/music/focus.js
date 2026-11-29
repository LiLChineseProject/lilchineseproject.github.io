(function () {
  'use strict';

  const player = window.AuraPlayer;
  const spectrum = window.AuraSpectrum;
  if (!player || !spectrum) return;
  const audio = player.audio;
  const page = document.getElementById('focusPage');
  const canvas = document.getElementById('focusCanvas');
  const trackInfo = document.querySelector('.focus-track');
  const trackLabel = document.querySelector('.focus-track-line');
  const painter = canvas.getContext('2d', { alpha: true });
  const background = document.getElementById('focusBackground');
  const artwork = document.getElementById('focusArtwork');
  const mobileCover = document.querySelector('.focus-mobile-cover');
  const backgroundInput = document.getElementById('focusBackgroundInput');
  const backgroundButton = document.getElementById('focusBackgroundButton');
  const backgroundMenu = document.getElementById('focusBackgroundMenu');
  const chooseBackground = document.getElementById('focusBackgroundChoose');
  const resetBackground = document.getElementById('focusBackgroundReset');
  const seek = document.getElementById('focusSeekRange');
  const volume = document.getElementById('focusVolume');
  const liveText = document.getElementById('focusLiveText');
  const playlist = document.getElementById('focusPlaylist');
  const playlistItems = document.getElementById('focusPlaylistItems');
  const playlistButton = document.getElementById('focusPlaylistButton');
  const cleanButton = document.getElementById('focusFullscreen');
  const modeToggle = document.getElementById('focusModeToggle');
  const playlistView = window.AuraPlaylistView.create({
    list: playlistItems,
    count: document.getElementById('focusPlaylistCount'),
    context: document.getElementById('focusPlaylistContext'),
    position: document.getElementById('focusPlaylistPosition'),
    locate: document.getElementById('focusPlaylistLocate'),
    getState: player.getQueueState,
    onSelect: player.selectQueueTrack
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const targetBands = new Float32Array(spectrum.bands);
  const visibleBands = new Float32Array(spectrum.bands);
  let spectrumReady = false;
  let spectrumRequest = 0;
  let animationFrame = 0;
  let lastFrame = 0;
  let energy = 0;
  const customBackgrounds = new Map();
  const backgroundRequests = new Map();
  let backgroundRequestSerial = 0;
  let pendingBackgroundTrackId = null;
  let entryFocus = null;
  let mode = 'orbit';
  let lastCleanExit = 0;
  let closeTimer = 0;
  let openFrame = 0;
  let playlistCloseTimer = 0;
  let playlistOpenFrame = 0;
  const mobileScreen = window.matchMedia('(max-width: 700px)');
  let desktopVisualX = 0;
  let desktopLabelTop = 0;

  function icon(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—:—';
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }

  function updateTrack() {
    const track = player.getCurrentTrack();
    setBackgroundMenuOpen(false, backgroundMenu.contains(document.activeElement));
    document.getElementById('focusTitle').textContent = track.title;
    document.getElementById('focusArtist').textContent = track.artist;
    document.getElementById('focusSource').textContent = track.source +
      (track.path ? ' · ' + track.path.split('.').pop().toUpperCase() : ' · 浏览器播放');
    page.classList.toggle('is-local-track', Boolean(track.local));
    updateTrackBackground();
    updateProgress();
    if (!page.hidden) prepareSpectrum();
    playlistView.refresh();
    if (!page.hidden) updateVisualizerAnchor();
  }

  function setPlaylistOpen(open, restoreFocus) {
    clearTimeout(playlistCloseTimer);
    cancelAnimationFrame(playlistOpenFrame);
    playlistButton.setAttribute('aria-expanded', String(open));
    playlistButton.setAttribute('aria-label', open ? '收起播放列表' : '展开播放列表');
    playlistButton.classList.toggle('is-active', open);
    if (open) {
      playlist.hidden = false;
      playlistView.open();
      if (reducedMotion.matches) playlist.classList.add('is-open');
      else if (!playlist.classList.contains('is-open')) {
        playlistOpenFrame = requestAnimationFrame(function () {
          playlistOpenFrame = requestAnimationFrame(function () {
            playlist.classList.add('is-open');
            playlistOpenFrame = 0;
          });
        });
      }
      document.getElementById('focusPlaylistClose').focus({ preventScroll: true });
    } else {
      const wasOpen = playlist.classList.contains('is-open');
      playlist.classList.remove('is-open');
      playlistView.close();
      if (reducedMotion.matches || playlist.hidden || !wasOpen) playlist.hidden = true;
      else playlistCloseTimer = setTimeout(function () {
        if (!playlist.classList.contains('is-open')) playlist.hidden = true;
      }, mobileScreen.matches ? 520 : 360);
      if (restoreFocus) playlistButton.focus({ preventScroll: true });
    }
  }

  function setCleanMode(enabled, restoreFocus) {
    const wasClean = page.classList.contains('is-clean');
    if (enabled) {
      setPlaylistOpen(false, false);
      setBackgroundMenuOpen(false, false);
    }
    page.classList.toggle('is-clean', enabled);
    if (!enabled && wasClean) lastCleanExit = Date.now();
    page.setAttribute('aria-label', enabled ? '纯净画面；点击画面或按 Escape 恢复控件' : '沉浸聆听');
    cleanButton.setAttribute('aria-pressed', String(enabled));
    cleanButton.setAttribute('aria-label', enabled ? '退出全屏纯净画面' : '进入全屏纯净画面');
    cleanButton.title = enabled ? '退出全屏纯净画面' : '全屏纯净画面';
    if (enabled) page.focus({ preventScroll: true });
    else {
      if (restoreFocus) cleanButton.focus();
    }
  }

  function exitCleanMode(restoreFocus) {
    setCleanMode(false, restoreFocus);
    if (document.fullscreenElement === page && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }

  function setBackgroundMenuOpen(open, restoreFocus) {
    backgroundMenu.hidden = !open;
    backgroundButton.setAttribute('aria-expanded', String(open));
    resetBackground.disabled = !customBackgrounds.has(player.getCurrentTrack().id);
    if (open) {
      setPlaylistOpen(false, false);
      (resetBackground.disabled ? chooseBackground : resetBackground).focus({ preventScroll: true });
    } else if (restoreFocus) backgroundButton.focus({ preventScroll: true });
  }

  function updateTrackBackground() {
    const track = player.getCurrentTrack();
    const image = customBackgrounds.get(track.id) || track.background || 'https://lilchineseproject.github.io/lil-music-audio/media/backgrounds/images/Events/timetogrow1.webp';
    background.style.setProperty('--focus-image', 'url(' + JSON.stringify(image) + ')');
    mobileCover.style.setProperty('--focus-image', 'url(' + JSON.stringify(image) + ')');
    artwork.src = image;
    resetBackground.disabled = !customBackgrounds.has(track.id);
  }

  function updateProgress() {
    const track = player.getCurrentTrack();
    const duration = Number.isFinite(audio.duration) ? audio.duration : track.duration;
    const percent = Number.isFinite(duration) && duration > 0 ?
      Math.min(100, audio.currentTime / duration * 100) : 0;
    document.getElementById('focusCurrentTime').textContent = formatTime(audio.currentTime);
    document.getElementById('focusDurationTime').textContent = formatTime(duration);
    seek.value = String(percent);
    seek.style.setProperty('--fill', percent + '%');
  }

  function updatePlayback() {
    const playing = !audio.paused && !audio.ended;
    const button = document.getElementById('focusPlay');
    button.innerHTML = icon(playing ? 'pause' : 'play');
    button.setAttribute('aria-label', playing ? '暂停' : '播放');
    button.title = playing ? '暂停' : '播放';
    page.classList.toggle('is-playing', playing);
    playlistView.refresh();
    if (!playing) liveText.textContent = '已暂停';
    else if (!spectrumReady) liveText.textContent = '频谱准备中';
  }

  function updateVolume() {
    const level = audio.muted ? 0 : Math.round(audio.volume * 100);
    volume.value = String(level);
    volume.style.setProperty('--fill', level + '%');
    const button = document.getElementById('focusMute');
    button.innerHTML = icon(audio.muted ? 'mute' : 'volume');
    button.setAttribute('aria-label', audio.muted ? '取消静音' : '静音');
  }

  function updateVisualizerAnchor() {
    if (mobileScreen.matches || page.hidden) return;
    const canvasRect = canvas.getBoundingClientRect();
    const trackRect = trackInfo.getBoundingClientRect();
    const labelRect = trackLabel.getBoundingClientRect();
    desktopVisualX = trackRect.left + trackRect.width / 2 - canvasRect.left;
    desktopLabelTop = labelRect.top - canvasRect.top;
  }

  function resizeCanvas() {
    if (!painter) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    painter.setTransform(ratio, 0, 0, ratio, 0, 0);
    updateVisualizerAnchor();
  }

  function setMode(nextMode) {
    mode = nextMode;
    page.dataset.mode = nextMode;
    const nextName = nextMode === 'orbit' ? '频谱' : '光环';
    const label = '切换为' + nextName + '可视化';
    modeToggle.setAttribute('aria-label', label);
    modeToggle.title = label;
    modeToggle.querySelector('use').setAttribute('href', nextMode === 'orbit' ? '#i-spectrum-mode' : '#i-orbit-mode');
    ['orbit', 'spectrum'].forEach(function (name) {
      const button = document.getElementById(name === 'orbit' ? 'focusOrbitMode' : 'focusSpectrumMode');
      const active = name === nextMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  async function prepareSpectrum() {
    const track = player.getCurrentTrack();
    const request = ++spectrumRequest;
    spectrumReady = false;
    visibleBands.fill(0);
    liveText.textContent = '频谱准备中';
    const ready = await spectrum.prepare(track);
    if (request !== spectrumRequest || player.getCurrentTrack().id !== track.id) return;
    spectrumReady = ready;
    liveText.textContent = ready ? (!audio.paused ? '真实音频频谱' : '准备就绪') : '此音频暂无法生成频谱';
  }

  function drawOrbit(width, height, cx, cy, radius, level, playing) {
    const halo = painter.createRadialGradient(cx, cy, radius * .52, cx, cy, radius + 98);
    halo.addColorStop(0, 'rgba(124, 225, 218, 0)');
    halo.addColorStop(.65, 'rgba(124, 225, 218, ' + (.06 + level * .12) + ')');
    halo.addColorStop(1, 'rgba(124, 225, 218, 0)');
    painter.fillStyle = halo;
    painter.beginPath();
    painter.arc(cx, cy, radius + 100, 0, Math.PI * 2);
    painter.fill();

    [radius - 22, radius + 23, radius + 71].forEach(function (distance, index) {
      painter.beginPath();
      painter.arc(cx, cy, distance, 0, Math.PI * 2);
      painter.lineWidth = index === 1 ? 1.4 : 1;
      painter.strokeStyle = index === 1 ?
        'rgba(188, 248, 235, ' + (.28 + level * .38) + ')' :
        'rgba(188, 248, 235, ' + (index === 0 ? .14 : .07) + ')';
      painter.stroke();
    });

    const count = 112;
    for (let i = 0; i < count; i += 1) {
      const angle = i / count * Math.PI * 2 - Math.PI / 2;
      const sampleIndex = Math.min(visibleBands.length - 1, Math.floor(i / count * visibleBands.length));
      const value = playing ? visibleBands[sampleIndex] / 255 : 0;
      const length = 3 + value * Math.min(88, height * .11);
      const inner = radius + 26;
      painter.beginPath();
      painter.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      painter.lineTo(cx + Math.cos(angle) * (inner + length), cy + Math.sin(angle) * (inner + length));
      painter.lineWidth = value > .35 ? 2 : 1.2;
      painter.strokeStyle = i % 8 === 0 ?
        'rgba(245, 197, 169, ' + (.22 + value * .62) + ')' :
        'rgba(158, 239, 226, ' + (.19 + value * .68) + ')';
      painter.stroke();
    }

    painter.beginPath();
    for (let i = 0; i <= 180; i += 1) {
      const angle = i / 180 * Math.PI * 2 - Math.PI / 2;
      const sampleIndex = Math.min(visibleBands.length - 1, Math.floor(i / 180 * visibleBands.length));
      const offset = playing ? visibleBands[sampleIndex] / 255 * 13 : 0;
      const distance = radius + 13 + offset;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      if (i === 0) painter.moveTo(x, y);
      else painter.lineTo(x, y);
    }
    painter.closePath();
    painter.strokeStyle = 'rgba(221, 255, 246, ' + (.35 + level * .45) + ')';
    painter.lineWidth = 1.6;
    painter.stroke();
  }

  function drawSpectrum(width, height, cx, cy, level, playing) {
    const span = Math.min(width * (width < 700 ? .72 : .50), 650);
    const bars = visibleBands.length;
    const gap = span / bars;
    const maxHeight = Math.min(height * .22, 180);
    const left = Math.max(16, Math.min(cx - span / 2, width - span - 16));
    painter.beginPath();
    painter.moveTo(left, cy);
    painter.lineTo(left + span, cy);
    painter.strokeStyle = 'rgba(178, 233, 223, .22)';
    painter.lineWidth = 1;
    painter.stroke();

    for (let i = 0; i < bars; i += 1) {
      const value = playing ? visibleBands[i] / 255 : 0;
      const barHeight = 3 + value * maxHeight;
      const x = left + i * gap + gap * .27;
      painter.fillStyle = i % 9 === 0 ?
        'rgba(255, 207, 175, ' + (.42 + value * .55) + ')' :
        'rgba(192, 253, 239, ' + (.35 + value * .62) + ')';
      painter.fillRect(x, cy - barHeight / 2, Math.max(3, gap * .56), barHeight);
    }
    painter.beginPath();
    painter.arc(cx, cy, Math.min(width, height) * .2 + level * 18, 0, Math.PI * 2);
    painter.strokeStyle = 'rgba(175, 237, 229, .09)';
    painter.lineWidth = 1;
    painter.stroke();
  }

  function draw(timestamp) {
    animationFrame = requestAnimationFrame(draw);
    if (!painter || page.hidden || page.classList.contains('is-clean')) return;
    const interval = reducedMotion.matches ? 80 : 24;
    if (timestamp - lastFrame < interval) return;
    lastFrame = timestamp;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    painter.clearRect(0, 0, width, height);
    const mobile = mobileScreen.matches;
    const cx = mobile ? width / 2 : desktopVisualX || width * .30 + 150;
    const maxBarLength = Math.min(88, height * .11);
    const labelTop = desktopLabelTop || height * .6;
    const desktopRadius = Math.max(34, Math.min(130, height * .12,
      (labelTop - 24) / 2 - 26 - maxBarLength));
    const outerReach = desktopRadius + 26 + maxBarLength;
    const cy = mobile ? height / 2 : Math.max(outerReach + 10,
      labelTop - outerReach - Math.min(130, height * .1));
    const playing = !audio.paused && !audio.ended;
    if (playing && spectrumReady && spectrum.readBands(player.getCurrentTrack(), audio.currentTime, targetBands)) {
      let sum = 0;
      for (let i = 0; i < visibleBands.length; i += 1) {
        visibleBands[i] += (targetBands[i] - visibleBands[i]) * .46;
        sum += visibleBands[i];
      }
      energy = energy * .7 + sum / (visibleBands.length * 255) * .3;
      if (liveText.textContent !== '真实音频频谱') liveText.textContent = '真实音频频谱';
    } else {
      for (let i = 0; i < visibleBands.length; i += 1) visibleBands[i] *= .82;
      energy *= .9;
    }
    if (mode === 'orbit') {
      const mobileOuterReach = 34 + maxBarLength;
      const radius = mobile ? Math.max(34, Math.min(105, Math.min(width, height) / 2 - mobileOuterReach)) : desktopRadius;
      drawOrbit(width, height, cx, cy, radius, energy, playing);
    } else drawSpectrum(width, height, cx, cy, energy, playing);
  }

  function openFocus() {
    if (!page.hidden && !page.classList.contains('is-closing')) return;
    const wasHidden = page.hidden;
    clearTimeout(closeTimer);
    cancelAnimationFrame(openFrame);
    page.classList.remove('is-closing');
    if (wasHidden) entryFocus = document.activeElement;
    player.closeQueue();
    page.hidden = false;
    page.scrollTop = 0;
    if (mobileScreen.matches) {
      openFrame = requestAnimationFrame(function () {
        openFrame = requestAnimationFrame(function () { page.classList.add('is-open'); });
      });
    } else page.classList.add('is-open');
    document.body.classList.add('focus-open');
    setPlaylistOpen(false, false);
    setCleanMode(false, false);
    updateTrack();
    updatePlayback();
    updateVolume();
    resizeCanvas();
    animationFrame = requestAnimationFrame(draw);
    page.focus({ preventScroll: true });
    if (location.hash !== '#focus') {
      const url = new URL(location.href);
      url.hash = 'focus';
      history.replaceState(null, '', url);
    }
  }

  function closeFocus() {
    if (page.hidden || page.classList.contains('is-closing')) return;
    setCleanMode(false, false);
    setPlaylistOpen(false, false);
    setBackgroundMenuOpen(false, false);
    const finishClose = function () {
      if (!page.classList.contains('is-closing')) return;
      page.hidden = true;
      page.classList.remove('is-closing');
      document.body.classList.remove('focus-open');
      if (entryFocus && typeof entryFocus.focus === 'function') entryFocus.focus({ preventScroll: true });
    };
    cancelAnimationFrame(openFrame);
    page.classList.remove('is-open');
    page.classList.add('is-closing');
    if (mobileScreen.matches && !reducedMotion.matches) {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(finishClose, 560);
    } else finishClose();
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (document.fullscreenElement === page && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
    if (location.hash === '#focus') {
      const url = new URL(location.href);
      url.hash = '';
      history.replaceState(null, '', url);
    }
  }

  function applyBackground(file, trackId) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      liveText.textContent = '请选择图片文件';
      return;
    }
    const requestId = ++backgroundRequestSerial;
    backgroundRequests.set(trackId, requestId);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = function () {
      if (backgroundRequests.get(trackId) !== requestId) {
        URL.revokeObjectURL(url);
        return;
      }
      backgroundRequests.delete(trackId);
      const previous = customBackgrounds.get(trackId);
      customBackgrounds.set(trackId, url);
      if (previous) URL.revokeObjectURL(previous);
      if (player.getCurrentTrack().id === trackId) updateTrackBackground();
      backgroundInput.value = '';
    };
    image.onerror = function () {
      URL.revokeObjectURL(url);
      if (backgroundRequests.get(trackId) !== requestId) return;
      backgroundRequests.delete(trackId);
      liveText.textContent = '图片无法读取';
      backgroundInput.value = '';
    };
    image.src = url;
  }

  const playerBar = document.querySelector('.player-bar');
  playerBar.addEventListener('click', function (event) {
    if (event.target.closest('button, input, a, [role="button"]')) return;
    playerBar.focus({ preventScroll: true });
    openFocus();
  });
  playerBar.addEventListener('keydown', function (event) {
    if (event.target !== playerBar || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    openFocus();
  });
  document.getElementById('focusClose').addEventListener('click', closeFocus);
  document.getElementById('focusPlay').addEventListener('click', function () {
    player.togglePlay();
  });
  document.getElementById('focusPrev').addEventListener('click', player.previous);
  document.getElementById('focusNext').addEventListener('click', player.next);
  playlistButton.addEventListener('click', function () {
    setPlaylistOpen(playlistButton.getAttribute('aria-expanded') !== 'true', false);
  });
  const addQueueButton = document.getElementById('focusAddQueue');
  addQueueButton.addEventListener('click', function () {
    const count = player.addCurrentToQueue();
    document.getElementById('focusQueueStatus').textContent = '已加入播放队列，当前共 ' + count + ' 首';
    addQueueButton.classList.remove('is-popping');
    void addQueueButton.offsetWidth;
    addQueueButton.classList.add('is-popping');
  });
  addQueueButton.addEventListener('animationend', function (event) {
    if (event.animationName === 'focus-queue-pop') addQueueButton.classList.remove('is-popping');
  });
  document.getElementById('focusPlaylistClose').addEventListener('click', function () { setPlaylistOpen(false, true); });
  cleanButton.addEventListener('click', function (event) {
    event.stopPropagation();
    if (page.classList.contains('is-clean')) { exitCleanMode(true); return; }
    try {
      if (page.requestFullscreen) page.requestFullscreen().catch(function () {});
    } catch (_) {}
    setCleanMode(true, false);
  });
  page.addEventListener('click', function () {
    if (page.classList.contains('is-clean')) exitCleanMode(true);
  });
  document.getElementById('focusOrbitMode').addEventListener('click', function () { setMode('orbit'); });
  document.getElementById('focusSpectrumMode').addEventListener('click', function () { setMode('spectrum'); });
  modeToggle.addEventListener('click', function () { setMode(mode === 'orbit' ? 'spectrum' : 'orbit'); });
  document.getElementById('focusMute').addEventListener('click', function () {
    document.getElementById('muteButton').click();
    updateVolume();
  });
  seek.addEventListener('input', function () {
    if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * Number(seek.value) / 100;
    updateProgress();
  });
  volume.addEventListener('input', function () {
    const mainVolume = document.getElementById('volumeRange');
    mainVolume.value = volume.value;
    mainVolume.dispatchEvent(new Event('input', { bubbles: true }));
    updateVolume();
  });
  document.addEventListener('fullscreenchange', function () {
    const active = document.fullscreenElement === page;
    if (!active && page.classList.contains('is-clean')) setCleanMode(false, true);
    if (!page.hidden) resizeCanvas();
  });
  backgroundButton.addEventListener('click', function () {
    setBackgroundMenuOpen(backgroundMenu.hidden, false);
  });
  chooseBackground.addEventListener('click', function () {
    pendingBackgroundTrackId = player.getCurrentTrack().id;
    setBackgroundMenuOpen(false, true);
    backgroundInput.click();
  });
  backgroundInput.addEventListener('change', function () {
    applyBackground(backgroundInput.files[0], pendingBackgroundTrackId);
    pendingBackgroundTrackId = null;
  });
  resetBackground.addEventListener('click', function () {
    const trackId = player.getCurrentTrack().id;
    backgroundRequests.delete(trackId);
    const previous = customBackgrounds.get(trackId);
    customBackgrounds.delete(trackId);
    if (previous) URL.revokeObjectURL(previous);
    updateTrackBackground();
    setBackgroundMenuOpen(false, true);
  });
  document.addEventListener('pointerdown', function (event) {
    if (!backgroundMenu.hidden && !event.target.closest('.focus-background-picker')) {
      setBackgroundMenuOpen(false, false);
    }
  });
  window.addEventListener('resize', function () { if (!page.hidden) resizeCanvas(); });
  window.addEventListener('aura:trackchange', updateTrack);
  window.addEventListener('aura:queuechange', function () {
    playlistView.refresh();
  });
  audio.addEventListener('play', function () {
    updatePlayback();
  });
  audio.addEventListener('pause', updatePlayback);
  audio.addEventListener('ended', updatePlayback);
  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('durationchange', updateProgress);
  audio.addEventListener('volumechange', updateVolume);
  document.addEventListener('keydown', function (event) {
    if (page.hidden) return;
    if (event.key === 'Escape') {
      if (page.classList.contains('is-clean')) { exitCleanMode(true); return; }
      if (Date.now() - lastCleanExit < 400) return;
      if (!backgroundMenu.hidden) { setBackgroundMenuOpen(false, true); return; }
      if (playlistButton.getAttribute('aria-expanded') === 'true') { setPlaylistOpen(false, true); return; }
      if (document.fullscreenElement !== page) closeFocus();
      return;
    }
    if (event.code === 'Space' && !event.target.matches('button, input')) {
      event.preventDefault();
      player.togglePlay();
    }
  });
  window.addEventListener('hashchange', function () {
    if (location.hash === '#focus') openFocus();
    else closeFocus();
  });
  window.addEventListener('beforeunload', function () {
    customBackgrounds.forEach(function (url) { URL.revokeObjectURL(url); });
  });
  updateTrack();
  updatePlayback();
  updateVolume();
  if (location.hash === '#focus') openFocus();
})();
