(function () {
  'use strict';

  // Restore the shared background blur independently of optional listening modes.
  try {
    const savedBlur = localStorage.getItem('aura-background-blur') ?? localStorage.getItem('aura-record-blur');
    const parsedBlur = savedBlur === null ? 30 : Number(savedBlur);
    const backgroundBlur = Number.isFinite(parsedBlur) ? Math.max(0, Math.min(48, parsedBlur)) : 30;
    document.documentElement.style.setProperty('--aura-background-blur', backgroundBlur + 'px');
  } catch (_) {}

  const audio = document.getElementById('audio');
  const catalog = Array.isArray(window.AuraGameCatalog) ? window.AuraGameCatalog : [];
  const roomSample = catalog.find(function (track) { return track.id === 'sample-10c'; });
  const preferredTrack = catalog.find(function (track) { return track.id === 'game:shiningstarvocals.mp3'; });
  const sampleSource = roomSample && /^https:\/\//.test(roomSample.src) ? roomSample.src : 'assets/10c.mp3';
  const sample = Object.assign({
    id: 'sample-10c',
    title: '10℃',
    artist: 'しゃろう',
    duration: 173.9043,
    source: '音乐室',
    src: 'assets/10c.mp3',
    background: roomSample && (roomSample.roomBackground || roomSample.background),
    category: 'music_room',
    art: 'winter',
    local: false
  }, roomSample || {}, { src: sampleSource, art: 'winter', local: false });
  let bundledSampleUrl = null;
  const startupTrack = preferredTrack || sample;
  if (startupTrack.id === sample.id && location.protocol === 'file:' && typeof window.AuraSampleAudioBase64 === 'string') {
    try {
      const binary = atob(window.AuraSampleAudioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      bundledSampleUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      sample.src = bundledSampleUrl;
      audio.src = bundledSampleUrl;
      audio.load();
    } catch (_) {}
    window.AuraSampleAudioBase64 = null;
  }
  if (!bundledSampleUrl) {
    audio.src = startupTrack.src;
    audio.load();
  }
  const gameTracks = catalog.length ? catalog.map(function (track) {
    return track.id === sample.id ? sample : Object.assign({}, track, { art: 'game', local: false });
  }) : [sample];
  const trackIndex = new Map(gameTracks.map(function (track) { return [track.id, track]; }));
  function storedTrackIds(key) {
    try {
      const ids = JSON.parse(localStorage.getItem(key) || '[]');
      const valid = new Set(gameTracks.map(function (track) { return track.id; }));
      return Array.isArray(ids) ? ids.filter(function (id) { return valid.has(id); }) : [];
    } catch (_) { return []; }
  }
  const sortModes = [
    ['default', '默认顺序'],
    ['title-asc', '曲名 · A → Z'], ['title-desc', '曲名 · Z → A'],
    ['artist-asc', '歌手 · A → Z'], ['artist-desc', '歌手 · Z → A'],
    ['duration-asc', '时长 · 短 → 长'], ['duration-desc', '时长 · 长 → 短']
  ];
  const sortLabels = new Map(sortModes);
  const sortCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  function storedSort(view) {
    try {
      const value = localStorage.getItem('aura-sort-' + view);
      return sortLabels.has(value) ? value : 'default';
    } catch (_) { return 'default'; }
  }
  const state = {
    tracks: gameTracks,
    queue: [startupTrack.id],
    queuePosition: 0,
    queueSource: '当前歌曲',
    currentId: startupTrack.id,
    favorites: new Set(storedTrackIds('aura-favorites')),
    view: 'home',
    query: '',
    sort: { library: storedSort('library'), favorites: storedSort('favorites') },
    recentIds: storedTrackIds('aura-recent').slice(0, 4),
    shuffle: false,
    repeat: 'off'
  };
  const refs = {
    homeTracks: document.getElementById('homeTracks'),
    libraryTracks: document.getElementById('libraryTracks'),
    favoriteTracks: document.getElementById('favoriteTracks'),
    favoritesEmpty: document.getElementById('favoritesEmpty'),
    sideQueue: document.getElementById('sideQueue'),
    nowPanel: document.getElementById('nowPanel'),
    panelScrim: document.getElementById('panelScrim'),
    mobileMenuButton: document.getElementById('mobileMenuButton'),
    mobileMenuClose: document.getElementById('mobileMenuClose'),
    mobileMenuScrim: document.getElementById('mobileMenuScrim'),
    mainSidebar: document.getElementById('mainSidebar'),
    importModal: document.getElementById('importModal'),
    fileInput: document.getElementById('fileInput'),
    dropZone: document.getElementById('dropZone'),
    searchInput: document.getElementById('searchInput'),
    seekRange: document.getElementById('seekRange'),
    volumeRange: document.getElementById('volumeRange'),
    toast: document.getElementById('toast')
  };
  let toastTimer = null;
  let lastFocus = null;
  let displayedBackground = null;
  let panelReturnFocus = null;
  let menuReturnFocus = null;
  let playRequestSerial = 0;
  let warmAudio = null;
  let warmTrackId = null;
  const queueView = window.AuraPlaylistView.create({
    list: refs.sideQueue,
    count: document.getElementById('queueCount'),
    context: document.getElementById('queueContext'),
    position: document.getElementById('queuePosition'),
    locate: document.getElementById('queueLocate'),
    getState: getQueueState,
    onSelect: selectQueueTrack
  });

  function icon(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  function safe(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—:—';
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }

  function currentTrack() {
    return trackIndex.get(state.currentId) || sample;
  }

  function getQueue() {
    return state.queue.map(function (id) { return trackIndex.get(id); }).filter(Boolean);
  }

  function getQueueState() {
    const mode = state.repeat === 'one' ? '单曲循环' : state.shuffle ?
      (state.repeat === 'all' ? '随机播放 · 列表循环' : '随机播放') :
      state.repeat === 'all' ? '列表循环' : '顺序播放';
    return { tracks: getQueue(), currentId: state.currentId, currentIndex: state.queuePosition, source: state.queueSource,
      mode: mode, playing: !audio.paused && !audio.ended, ended: audio.ended };
  }

  function selectQueueTrack(id, index) {
    if (id === state.currentId && index === state.queuePosition) togglePlay();
    else playTrack(id, index);
  }

  function showToast(message) {
    refs.toast.textContent = message;
    refs.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { refs.toast.classList.remove('is-visible'); }, 3600);
  }

  function saveTrackIds(key, ids) {
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch (_) {}
  }

  function trackMarkup(track) {
    const current = track.id === state.currentId;
    const favorite = state.favorites.has(track.id);
    const artText = track.art === 'winter' ? '10°' : '♪';
    const artImage = track.background ? '<img src="' + safe(track.background) + '" alt="" loading="lazy" decoding="async">' : '';
    return '<div class="track-row' + (current ? ' is-current' : '') + '">' +
      '<button class="track-select" data-action="play-track" data-id="' + safe(track.id) + '" aria-label="播放 ' + safe(track.title) + '">' +
        '<span class="track-cover cover-art cover-' + track.art + '">' + artText + artImage + '</span>' +
        '<span class="track-info"><strong>' + safe(track.title) + '</strong><small>' + safe(track.artist) + '</small></span>' +
      '</button>' +
      '<span class="track-length">' + formatTime(track.duration) + '</span>' +
      '<button class="row-heart' + (favorite ? ' is-active' : '') + '" data-action="favorite-track" data-id="' + safe(track.id) + '" aria-label="' + (favorite ? '取消收藏 ' : '收藏 ') + safe(track.title) + '">' + icon('heart') + '</button>' +
    '</div>';
  }

  function sortTracks(tracks, mode) {
    if (mode === 'default') return tracks;
    const parts = mode.split('-');
    const field = parts[0];
    const direction = parts[1] === 'desc' ? -1 : 1;
    return tracks.slice().sort(function (left, right) {
      if (field === 'duration') {
        const leftKnown = Number.isFinite(left.duration);
        const rightKnown = Number.isFinite(right.duration);
        if (!leftKnown || !rightKnown) return leftKnown === rightKnown ? 0 : leftKnown ? -1 : 1;
        return (left.duration - right.duration) * direction;
      }
      return sortCollator.compare(left[field] || '', right[field] || '') * direction;
    });
  }

  function filteredLibraryTracks() {
    const query = state.query.trim().toLocaleLowerCase();
    return state.tracks.filter(function (track) {
      return !query || (track.title + ' ' + track.artist + ' ' + (track.path || '')).toLocaleLowerCase().includes(query);
    });
  }

  function visibleLibraryTracks() {
    return sortTracks(filteredLibraryTracks(), state.sort.library);
  }

  function favoriteTracks() {
    return sortTracks(state.tracks.filter(function (track) { return state.favorites.has(track.id); }), state.sort.favorites);
  }

  function renderSortControls() {
    document.querySelectorAll('.sort-control').forEach(function (control) {
      const view = control.dataset.sortView;
      const menu = control.querySelector('.sort-menu');
      if (!menu.childElementCount) {
        menu.innerHTML = sortModes.map(function (option) {
          return '<button class="sort-option" type="button" data-sort-option="' + option[0] +
            '" aria-pressed="false">' + option[1] + '</button>';
        }).join('');
      }
      const label = sortLabels.get(state.sort[view]);
      control.querySelector('.sort-current').textContent = label;
      control.querySelector('.sort-trigger').setAttribute('aria-label',
        (view === 'library' ? '音乐库' : '我喜欢') + '排序：' + label);
      menu.querySelectorAll('.sort-option').forEach(function (button) {
        const selected = button.dataset.sortOption === state.sort[view];
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    });
  }

  function setSortMenuOpen(view, open, restoreFocus) {
    document.querySelectorAll('.sort-control').forEach(function (control) {
      const active = open && control.dataset.sortView === view;
      const menu = control.querySelector('.sort-menu');
      const trigger = control.querySelector('.sort-trigger');
      const focusInMenu = menu.contains(document.activeElement);
      menu.hidden = !active;
      trigger.setAttribute('aria-expanded', String(active));
      if (!active && restoreFocus && focusInMenu) trigger.focus({ preventScroll: true });
      if (active) {
        const buttonBounds = trigger.getBoundingClientRect();
        const spaceBelow = document.querySelector('.player-bar').getBoundingClientRect().top - buttonBounds.bottom - 8;
        const spaceAbove = buttonBounds.top - document.querySelector('.topbar').getBoundingClientRect().bottom - 8;
        const openUp = spaceBelow < sortModes.length * 44 + 12 && spaceAbove > spaceBelow;
        menu.classList.toggle('opens-up', openUp);
        menu.style.maxHeight = Math.max(88, Math.min(355, openUp ? spaceAbove : spaceBelow)) + 'px';
        menu.querySelector('.is-selected').focus({ preventScroll: true });
      }
    });
  }

  function closeSortMenus(restoreFocus) {
    setSortMenuOpen(null, false, restoreFocus);
  }

  function renderRecent() {
    const recent = state.recentIds.map(function (id) {
      return state.tracks.find(function (track) { return track.id === id; });
    }).filter(Boolean).slice(0, 4);
    refs.homeTracks.innerHTML = recent.length ? recent.map(trackMarkup).join('') :
      '<div class="list-empty">还没有播放记录。点击上方的播放键，或从音乐室挑一首。</div>';
  }

  function renderFavorites() {
    const favorites = favoriteTracks();
    document.getElementById('favoritesCount').textContent = favorites.length;
    refs.favoriteTracks.innerHTML = favorites.map(trackMarkup).join('');
    refs.favoriteTracks.hidden = favorites.length === 0;
    refs.favoritesEmpty.hidden = favorites.length !== 0;
    document.getElementById('favoritesSummary').textContent = favorites.length ?
      favorites.length + ' 首歌曲' : '还没有收藏歌曲';
    document.getElementById('homeFavoritesCount').textContent =
      favorites.length + ' 首 · 留住心动的旋律';
  }

  function renderLists() {
    const query = state.query.trim();
    const visible = visibleLibraryTracks();
    const featureTrack = filteredLibraryTracks()[0];
    renderSortControls();
    renderRecent();
    refs.libraryTracks.innerHTML = visible.length ? visible.map(trackMarkup).join('') :
      '<div class="list-empty">没有找到匹配的歌曲。试试其他关键词，或导入本地音乐。</div>';
    renderFavorites();
    document.getElementById('libraryCount').textContent = state.tracks.length;
    document.getElementById('sidebarTrackCount').textContent =
      state.tracks.length + ' 首音频';
    document.getElementById('homeRoomCount').textContent = state.tracks.length + ' 首 · 熟悉的旋律';
    document.getElementById('libraryCollectionTitle').textContent = query ? '搜索结果' : '音乐室';
    document.getElementById('librarySummary').textContent = visible.length + (query ? ' 条搜索结果' : ' 个音频文件');
    document.getElementById('libraryTitle').innerHTML = query ? '搜索<em>结果。</em>' : '你的<em>音乐室。</em>';
    const featureArt = document.getElementById('libraryFeatureArt');
    featureArt.style.backgroundImage = featureTrack && featureTrack.background ?
      'url(' + JSON.stringify(featureTrack.background) + ')' : '';
    featureArt.textContent = featureTrack && featureTrack.background ? '' : '♪';
  }

  function renderQueue() {
    queueView.refresh();
    window.dispatchEvent(new CustomEvent('aura:queuechange'));
  }

  function syncCurrentSelection() {
    document.querySelectorAll('.track-row').forEach(function (row) {
      const select = row.querySelector('.track-select');
      row.classList.toggle('is-current', Boolean(select && select.dataset.id === state.currentId));
    });
    queueView.refresh();
  }

  function renderCurrentFavorite() {
    const track = currentTrack();
    const liked = state.favorites.has(track.id);
    document.querySelectorAll('[data-action="favorite-current"]').forEach(function (button) {
      button.classList.toggle('is-active', liked);
      button.setAttribute('aria-label', (liked ? '取消收藏 ' : '收藏 ') + track.title);
    });
  }

  function renderCurrent() {
    const track = currentTrack();
    document.getElementById('playerTitle').textContent = track.title;
    document.getElementById('playerArtist').textContent = track.artist;
    document.getElementById('heroTitle').textContent = track.title;
    document.getElementById('heroArtist').textContent = track.artist;
    document.getElementById('heroSource').textContent = track.source;
    const background = track.background || sample.background;
    const artwork = 'url(' + JSON.stringify(background) + ')';
    if (background !== displayedBackground) {
      document.getElementById('appBackdrop').style.backgroundImage = artwork;
      document.getElementById('heroCard').style.setProperty('--hero-image', artwork);
      displayedBackground = background;
    }
    const cover = document.getElementById('playerCover');
    cover.className = 'player-cover cover-art cover-' + track.art;
    cover.classList.toggle('has-image', Boolean(track.background));
    cover.style.backgroundImage = track.background ? artwork : '';
    cover.innerHTML = '<span>' + (track.art === 'winter' ? '10°' : '♪') + '</span>';
    renderCurrentFavorite();
    document.title = track.title + ' · AURA';
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: 'AURA' });
      } catch (_) {}
    }
    renderTime();
    window.dispatchEvent(new CustomEvent('aura:trackchange', { detail: { track: track } }));
  }

  function renderTime() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : currentTrack().duration;
    const progress = duration ? Math.min(100, audio.currentTime / duration * 100) : 0;
    document.getElementById('currentTime').textContent = formatTime(audio.currentTime);
    document.getElementById('durationTime').textContent = formatTime(duration);
    document.getElementById('heroDuration').textContent = formatTime(duration);
    refs.seekRange.value = String(progress);
    refs.seekRange.style.setProperty('--fill', progress + '%');
  }

  function renderPlayback() {
    const playing = !audio.paused && !audio.ended;
    const button = document.getElementById('playButton');
    button.innerHTML = icon(playing ? 'pause' : 'play');
    button.setAttribute('aria-label', playing ? '暂停' : '播放');
    button.title = playing ? '暂停' : '播放';
    const heroButton = document.getElementById('heroPlay');
    heroButton.innerHTML = icon(playing ? 'pause' : 'play') +
      '<span>' + (playing ? '暂停播放' : '播放当前歌曲') + '</span>';
    heroButton.setAttribute('aria-label', playing ? '暂停播放' : '播放当前歌曲');
    document.getElementById('heroCard').classList.toggle('is-playing', playing);
    queueView.refresh();
  }

  function renderModes() {
    ['shuffleButton', 'focusShuffle'].forEach(function (id) {
      const button = document.getElementById(id);
      button.classList.toggle('is-active', state.shuffle);
      button.setAttribute('aria-pressed', String(state.shuffle));
      button.setAttribute('aria-label', '随机播放：' + (state.shuffle ? '开启' : '关闭'));
      button.title = button.getAttribute('aria-label');
    });
    ['repeatButton', 'focusRepeat'].forEach(function (id) {
      const button = document.getElementById(id);
      button.classList.toggle('is-active', state.repeat !== 'off');
      button.setAttribute('aria-pressed', String(state.repeat !== 'off'));
      button.innerHTML = icon(state.repeat === 'one' ? 'repeat-one' : 'repeat');
      button.setAttribute('aria-label', '循环播放：' + ({ off: '关闭', all: '列表循环', one: '单曲循环' })[state.repeat]);
      button.title = button.getAttribute('aria-label');
    });
    if (state.shuffle || state.repeat === 'one') clearWarmTrack();
    else maybeWarmNextTrack();
    renderQueue();
  }

  function renderAll() {
    renderLists();
    renderQueue();
    renderCurrent();
    renderPlayback();
    renderModes();
  }

  function switchView(view) {
    if (!['home', 'library', 'favorites'].includes(view)) return;
    closeSortMenus(false);
    state.view = view;
    document.querySelectorAll('.view').forEach(function (section) {
      const active = section.id === 'view-' + view;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
    });
    document.querySelectorAll('.nav-link[data-view]').forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.view === view);
    });
    document.getElementById('mainContent').scrollTop = 0;
    closePanel();
    closeMobileMenu(false);
  }

  function openMobileMenu() {
    if (document.body.classList.contains('mobile-menu-open')) return;
    menuReturnFocus = document.activeElement;
    document.body.classList.add('mobile-menu-open');
    refs.mobileMenuButton.setAttribute('aria-expanded', 'true');
    document.getElementById('mainContent').inert = true;
    document.querySelector('.player-bar').inert = true;
    refs.mobileMenuClose.focus({ preventScroll: true });
  }

  function closeMobileMenu(restoreFocus) {
    if (!document.body.classList.contains('mobile-menu-open')) return;
    document.body.classList.remove('mobile-menu-open');
    refs.mobileMenuButton.setAttribute('aria-expanded', 'false');
    document.getElementById('mainContent').inert = false;
    document.querySelector('.player-bar').inert = false;
    if (restoreFocus && menuReturnFocus && typeof menuReturnFocus.focus === 'function') {
      menuReturnFocus.focus({ preventScroll: true });
    }
  }

  function setQueue(tracks, source) {
    if (!tracks.length) return false;
    state.queue = Array.from(new Set(tracks.map(function (track) { return track.id; })))
      .filter(function (id) { return trackIndex.has(id); });
    state.queueSource = source;
    state.queuePosition = Math.max(0, state.queue.indexOf(state.currentId));
    renderQueue();
    return true;
  }

  function clearWarmTrack() {
    if (warmAudio) {
      warmAudio.removeAttribute('src');
      warmAudio.load();
    }
    warmAudio = null;
    warmTrackId = null;
  }

  function maybeWarmNextTrack() {
    // Warm the next song only while the active media request is idle and the
    // current song has enough audio buffered to keep playing smoothly.
    if (audio.paused || audio.readyState < 3 || state.queue.length < 2 || state.shuffle || state.repeat === 'one') return;
    const connection = navigator.connection;
    if (connection && (connection.saveData || /(?:^|\b)(?:slow-2g|2g)(?:\b|$)/.test(connection.effectiveType || ''))) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : currentTrack().duration;
    let bufferedUntil = 0;
    for (let i = 0; i < audio.buffered.length; i += 1) {
      if (audio.buffered.start(i) <= audio.currentTime + 1 && audio.buffered.end(i) > audio.currentTime) {
        bufferedUntil = audio.buffered.end(i);
        break;
      }
    }
    const bufferedAhead = bufferedUntil - audio.currentTime;
    if (warmAudio && (bufferedAhead < 20 || audio.networkState === audio.NETWORK_LOADING)) clearWarmTrack();
    if (!Number.isFinite(duration) ||
        (bufferedUntil < duration - 1 && (audio.networkState !== audio.NETWORK_IDLE || bufferedAhead < 45))) return;
    const nextPosition = state.queuePosition + 1;
    if (nextPosition >= state.queue.length && state.repeat !== 'all') return;
    const nextTrack = trackIndex.get(state.queue[nextPosition % state.queue.length]);
    if (!nextTrack || nextTrack.local || nextTrack.id === state.currentId || !/^https:\/\//.test(nextTrack.src)) return;
    if (warmTrackId === nextTrack.id) return;
    clearWarmTrack();
    warmAudio = new Audio();
    warmAudio.preload = 'auto';
    warmTrackId = nextTrack.id;
    warmAudio.src = nextTrack.src;
  }

  function seedQueueFor(id, list) {
    const track = trackIndex.get(id);
    if (!track) return;
    if (list === refs.libraryTracks) {
      setQueue(visibleLibraryTracks(), document.getElementById('libraryCollectionTitle').textContent);
    } else if (list === refs.favoriteTracks) {
      setQueue(favoriteTracks(), '我喜欢');
    } else if (list === refs.homeTracks) {
      setQueue(state.recentIds.map(function (recentId) { return trackIndex.get(recentId); }).filter(Boolean), '最近播放');
    } else {
      setQueue([track], '当前歌曲');
    }
  }

  async function playTrack(id, queuePosition) {
    const track = trackIndex.get(id);
    if (!track) return;
    const requestSerial = ++playRequestSerial;
    if (warmTrackId && (warmTrackId !== id || warmAudio.readyState < 3)) clearWarmTrack();
    const queueChanged = !state.queue.includes(id);
    if (queueChanged) { state.queue.push(id); state.queueSource = '当前播放列表'; }
    const nextPosition = Number.isInteger(queuePosition) && state.queue[queuePosition] === id ?
      queuePosition : id === state.currentId && state.queue[state.queuePosition] === id ?
        state.queuePosition : state.queue.indexOf(id);
    const positionChanged = state.queuePosition !== nextPosition;
    state.queuePosition = nextPosition;
    state.recentIds = [id].concat(state.recentIds.filter(function (recent) { return recent !== id; })).slice(0, 4);
    saveTrackIds('aura-recent', state.recentIds.filter(function (recent) { return !recent.startsWith('local-'); }));
    if (state.currentId !== id || !audio.getAttribute('src') || audio.getAttribute('src') !== track.src) {
      state.currentId = id;
      audio.src = track.src;
      audio.load();
      renderRecent();
      if (queueChanged) renderQueue();
      syncCurrentSelection();
      renderCurrent();
      renderPlayback();
    } else {
      if (positionChanged) audio.currentTime = 0;
      renderRecent();
      if (queueChanged || positionChanged) renderQueue();
    }
    try {
      await audio.play();
      if (requestSerial !== playRequestSerial) return;
      if (warmTrackId === id) clearWarmTrack();
      maybeWarmNextTrack();
    } catch (error) {
      if (requestSerial !== playRequestSerial || (error && error.name === 'AbortError')) return;
      showToast(track.category === 'local' ? '当前浏览器无法播放此文件。' :
        '无法读取这首音频。请稍后重试，或使用本地导入。');
      renderPlayback();
    }
  }

  function togglePlay() {
    if (audio.paused) playTrack(state.currentId);
    else audio.pause();
  }

  function stepTrack(direction, fromEnd) {
    if (state.queue.length === 0) return;
    if (fromEnd && state.repeat === 'one') {
      audio.currentTime = 0;
      playTrack(state.currentId, state.queuePosition);
      return;
    }
    const index = state.queuePosition;
    let nextIndex;
    if (state.shuffle && state.queue.length > 1) {
      const options = state.queue.map(function (_, i) { return i; }).filter(function (i) { return i !== index; });
      nextIndex = options[Math.floor(Math.random() * options.length)];
    } else {
      const candidate = index + direction;
      if (fromEnd && candidate >= state.queue.length && state.repeat === 'off') {
        renderPlayback();
        return;
      }
      nextIndex = (candidate + state.queue.length) % state.queue.length;
    }
    playTrack(state.queue[nextIndex], nextIndex);
  }

  function addCurrentToQueue() {
    state.queue.push(state.currentId);
    state.queueSource = '当前播放队列';
    renderQueue();
    return state.queue.length;
  }

  function toggleFavorite(id) {
    if (!id) return;
    if (state.favorites.has(id)) state.favorites.delete(id);
    else state.favorites.add(id);
    saveTrackIds('aura-favorites', Array.from(state.favorites).filter(function (favorite) {
      return !favorite.startsWith('local-');
    }));
    const liked = state.favorites.has(id);
    const track = state.tracks.find(function (item) { return item.id === id; });
    document.querySelectorAll('#homeTracks .row-heart, #libraryTracks .row-heart').forEach(function (button) {
      if (button.dataset.id !== id) return;
      button.classList.toggle('is-active', liked);
      if (track) button.setAttribute('aria-label', (liked ? '取消收藏 ' : '收藏 ') + track.title);
    });
    renderFavorites();
    if (id === state.currentId) renderCurrentFavorite();
  }

  function openPanel() {
    if (refs.nowPanel.classList.contains('is-open')) { closePanel(true); return; }
    closeMobileMenu(true);
    panelReturnFocus = document.activeElement;
    refs.nowPanel.inert = false;
    refs.nowPanel.setAttribute('aria-hidden', 'false');
    refs.nowPanel.classList.add('is-open');
    refs.panelScrim.classList.add('is-visible');
    document.querySelectorAll('[data-action="queue"]').forEach(function (button) {
      button.setAttribute('aria-expanded', 'true');
    });
    queueView.open();
    refs.nowPanel.querySelector('[data-action="close-panel"]').focus({ preventScroll: true });
    document.querySelectorAll('.app-shell, .player-bar, .mobile-nav').forEach(function (element) { element.inert = true; });
  }

  function closePanel(restoreFocus) {
    const open = refs.nowPanel.classList.contains('is-open');
    queueView.close();
    refs.nowPanel.classList.remove('is-open');
    refs.panelScrim.classList.remove('is-visible');
    document.querySelectorAll('.app-shell, .player-bar, .mobile-nav').forEach(function (element) { element.inert = false; });
    if (open && restoreFocus && panelReturnFocus && typeof panelReturnFocus.focus === 'function') {
      panelReturnFocus.focus({ preventScroll: true });
    }
    refs.nowPanel.inert = true;
    refs.nowPanel.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('[data-action="queue"]').forEach(function (button) {
      button.setAttribute('aria-expanded', 'false');
    });
  }

  function openImport() {
    lastFocus = document.activeElement;
    refs.importModal.hidden = false;
    document.querySelector('.modal-close').focus();
  }

  function closeImport() {
    refs.importModal.hidden = true;
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    const valid = files.filter(function (file) {
      return file.type.startsWith('audio/') || /\.(mp3|wav|flac|ogg|opus|m4a|aac|aiff|ape)$/i.test(file.name);
    });
    if (!valid.length) {
      showToast('没有识别到音频文件。请选择音频格式后重试。');
      return;
    }
    const imported = valid.map(function (file) {
      const id = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
      const track = {
        id: id,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: '本地音乐',
        duration: NaN,
        source: '本地文件',
        category: 'local',
        src: URL.createObjectURL(file),
        file: file,
        background: 'https://lilchineseproject.github.io/lil-music-audio/media/backgrounds/images/Events/timetogrow1.webp',
        art: 'local',
        local: true
      };
      trackIndex.set(id, track);
      state.queue.push(id);
      return track;
    });
    state.tracks.unshift(...imported);
    state.queueSource = '当前播放列表';
    state.query = '';
    refs.searchInput.value = '';
    refs.fileInput.value = '';
    closeImport();
    switchView('library');
    renderAll();
    showToast('已导入 ' + valid.length + ' 首歌曲。点击歌曲即可播放。');
  }

  document.addEventListener('click', function (event) {
    const sortTrigger = event.target.closest('[data-sort-trigger]');
    if (sortTrigger) {
      const control = sortTrigger.closest('.sort-control');
      setSortMenuOpen(control.dataset.sortView, control.querySelector('.sort-menu').hidden, false);
      return;
    }
    const sortOption = event.target.closest('[data-sort-option]');
    if (sortOption) {
      const view = sortOption.closest('.sort-control').dataset.sortView;
      const mode = sortOption.dataset.sortOption;
      if (sortLabels.has(mode)) {
        state.sort[view] = mode;
        try { localStorage.setItem('aura-sort-' + view, mode); } catch (_) {}
        renderLists();
      }
      closeSortMenus(true);
      return;
    }
    if (!event.target.closest('.sort-control')) closeSortMenus(false);
    const action = event.target.closest('[data-action]');
    if (action) {
      const id = action.dataset.id;
      switch (action.dataset.action) {
        case 'import': openImport(); break;
        case 'close-import': closeImport(); break;
        case 'queue': openPanel(); break;
        case 'close-panel': closePanel(true); break;
        case 'play-all': {
          const tracks = visibleLibraryTracks();
          if (setQueue(tracks, document.getElementById('libraryCollectionTitle').textContent)) {
            playTrack(state.queue[0]);
          } else showToast('当前列表还没有歌曲。');
          break;
        }
        case 'play-track':
          seedQueueFor(id, action.closest('.track-list'));
          playTrack(id);
          break;
        case 'toggle-play': togglePlay(); break;
        case 'previous': stepTrack(-1, false); break;
        case 'next': stepTrack(1, false); break;
        case 'favorite-current': toggleFavorite(state.currentId); break;
        case 'favorite-track': toggleFavorite(id); break;
        case 'shuffle': state.shuffle = !state.shuffle; renderModes(); break;
        case 'repeat':
          state.repeat = state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off';
          renderModes();
          break;
        case 'mute':
          audio.muted = !audio.muted;
          document.getElementById('muteButton').innerHTML = icon(audio.muted ? 'mute' : 'volume');
          document.getElementById('muteButton').setAttribute('aria-label', audio.muted ? '取消静音' : '静音');
          break;
      }
      return;
    }
    const view = event.target.closest('[data-view]');
    if (view) switchView(view.dataset.view);
    if (event.target === refs.importModal) closeImport();
  });
  refs.mobileMenuButton.addEventListener('click', openMobileMenu);
  refs.mobileMenuClose.addEventListener('click', function () { closeMobileMenu(true); });
  refs.mobileMenuScrim.addEventListener('click', function () { closeMobileMenu(true); });
  refs.mainSidebar.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab' || !document.body.classList.contains('mobile-menu-open')) return;
    const focusables = Array.from(refs.mainSidebar.querySelectorAll('button:not(:disabled)'));
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  document.getElementById('chooseFilesButton').addEventListener('click', function (event) {
    event.stopPropagation();
    refs.fileInput.click();
  });
  refs.dropZone.addEventListener('click', function () { refs.fileInput.click(); });
  refs.dropZone.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      refs.fileInput.click();
    }
  });
  refs.fileInput.addEventListener('change', function () { addFiles(refs.fileInput.files); });
  ['dragenter', 'dragover'].forEach(function (name) {
    refs.dropZone.addEventListener(name, function (event) {
      event.preventDefault();
      refs.dropZone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach(function (name) {
    refs.dropZone.addEventListener(name, function (event) {
      event.preventDefault();
      refs.dropZone.classList.remove('is-dragging');
      if (name === 'drop') addFiles(event.dataTransfer.files);
    });
  });
  document.addEventListener('dragover', function (event) { event.preventDefault(); });
  document.addEventListener('drop', function (event) { event.preventDefault(); });
  refs.searchInput.addEventListener('input', function () {
    state.query = refs.searchInput.value;
    switchView('library');
    renderLists();
  });
  refs.seekRange.addEventListener('input', function () {
    if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * Number(refs.seekRange.value) / 100;
    renderTime();
  });
  refs.volumeRange.addEventListener('input', function () {
    audio.volume = Number(refs.volumeRange.value) / 100;
    audio.muted = false;
    refs.volumeRange.style.setProperty('--fill', refs.volumeRange.value + '%');
    document.getElementById('muteButton').innerHTML = icon('volume');
    try { localStorage.setItem('aura-volume', String(audio.volume)); } catch (_) {}
  });
  audio.addEventListener('play', renderPlayback);
  audio.addEventListener('pause', renderPlayback);
  audio.addEventListener('waiting', function () {
    if (warmTrackId !== state.currentId) clearWarmTrack();
  });
  audio.addEventListener('progress', maybeWarmNextTrack);
  audio.addEventListener('canplaythrough', maybeWarmNextTrack);
  audio.addEventListener('timeupdate', maybeWarmNextTrack);
  audio.addEventListener('timeupdate', renderTime);
  audio.addEventListener('durationchange', function () {
    const track = currentTrack();
    if (Number.isFinite(audio.duration)) track.duration = audio.duration;
    renderTime();
    if (state.sort.library.startsWith('duration-') || state.sort.favorites.startsWith('duration-')) {
      renderLists();
    } else {
      document.querySelectorAll('.track-row.is-current .track-length').forEach(function (length) {
        length.textContent = formatTime(track.duration);
      });
    }
    renderQueue();
  });
  audio.addEventListener('ended', function () { stepTrack(1, true); });
  audio.addEventListener('error', function () {
    if (audio.error) showToast('当前浏览器无法读取或解码这首音频。');
    renderPlayback();
  });
  document.addEventListener('keydown', function (event) {
    if (document.body.classList.contains('focus-open')) return;
    if (event.key === 'Escape') {
      if (document.querySelector('.sort-trigger[aria-expanded="true"]')) {
        closeSortMenus(true);
        return;
      }
      if (!refs.importModal.hidden) closeImport();
      else if (document.body.classList.contains('mobile-menu-open')) closeMobileMenu(true);
      else closePanel(true);
      return;
    }
    if (refs.nowPanel.classList.contains('is-open')) return;
    const typing = event.target.matches('input, textarea, [contenteditable="true"]');
    if (event.key === '/' && !typing) {
      event.preventDefault();
      refs.searchInput.focus();
    } else if (event.code === 'Space' && !typing && !event.target.closest('button')) {
      event.preventDefault();
      togglePlay();
    }
  });
  window.addEventListener('beforeunload', function () {
    clearWarmTrack();
    state.tracks.forEach(function (track) { if (track.local) URL.revokeObjectURL(track.src); });
    if (bundledSampleUrl) URL.revokeObjectURL(bundledSampleUrl);
  });
  refs.nowPanel.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    const buttons = Array.from(refs.nowPanel.querySelectorAll('button:not(:disabled)')).filter(function (button) {
      return button.tabIndex >= 0;
    });
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  document.querySelectorAll('[data-action="queue"]').forEach(function (button) {
    button.setAttribute('aria-controls', 'nowPanel');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-haspopup', 'dialog');
  });

  let greetingTimer = 0;
  function updateGreeting() {
    const now = new Date();
    const hour = now.getHours();
    const message = hour < 5 || hour >= 23 ? ['夜深了', '听首喜欢的歌。'] :
      hour < 11 ? ['早上好', '听首歌再出发。'] :
      hour < 13 ? ['中午好', '听首歌歇一歇。'] :
      hour < 18 ? ['下午好', '换个节奏继续。'] :
      ['晚上好', '让旋律陪你放松。'];
    const heading = document.getElementById('homeTitle');
    heading.firstChild.nodeValue = message[0] + '，';
    heading.querySelector('em').textContent = message[1];
    document.getElementById('todayStamp').textContent =
      now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
    const nextHour = [5, 11, 13, 18, 23, 24].find(function (boundary) { return boundary > hour; });
    const nextChange = new Date(now);
    nextChange.setHours(nextHour, 0, 0, 0);
    clearTimeout(greetingTimer);
    greetingTimer = setTimeout(updateGreeting, Math.max(1000, nextChange - now));
  }
  updateGreeting();
  const liveClock = document.getElementById('liveClock');
  function updateClock() {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    liveClock.dateTime = time;
    liveClock.textContent = time;
    setTimeout(updateClock, 1000 - now.getMilliseconds());
  }
  updateClock();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) updateGreeting();
  });
  try {
    const storedVolume = localStorage.getItem('aura-volume');
    const savedVolume = storedVolume === null ? NaN : Number(storedVolume);
    if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1) {
      audio.volume = savedVolume;
      refs.volumeRange.value = String(Math.round(savedVolume * 100));
    } else {
      audio.volume = 1;
      refs.volumeRange.value = '100';
    }
  } catch (_) {
    audio.volume = 1;
    refs.volumeRange.value = '100';
  }
  refs.volumeRange.style.setProperty('--fill', refs.volumeRange.value + '%');
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', function () { playTrack(state.currentId); });
      navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { stepTrack(-1, false); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { stepTrack(1, false); });
    } catch (_) {}
  }
  window.AuraPlayer = Object.freeze({
    audio: audio,
    getCurrentTrack: currentTrack,
    getQueue: getQueue,
    getQueueState: getQueueState,
    addCurrentToQueue: addCurrentToQueue,
    selectQueueTrack: selectQueueTrack,
    closeQueue: function () { closePanel(false); },
    playTrack: playTrack,
    togglePlay: togglePlay,
    next: function () { stepTrack(1, false); },
    previous: function () { stepTrack(-1, false); }
  });
  renderAll();

  // Measure only the four current-track labels; leave library rows untouched.
  (function initCurrentTextMotion() {
    const labels = ['heroTitle', 'heroArtist', 'focusTitle', 'focusArtist']
      .map(function (id) { return document.getElementById(id); });
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pendingFrame = 0;

    function measure(label) {
      if (!label || !label.clientWidth) return;
      const text = label.textContent;
      let inner = label.firstElementChild;
      if (!inner || !inner.classList.contains('aura-pan-text') || label.childNodes.length !== 1) {
        inner = document.createElement('span');
        inner.className = 'aura-pan-text';
        inner.textContent = text;
        label.replaceChildren(inner);
      }
      label.classList.remove('is-text-panning');
      label.style.removeProperty('--pan-distance');
      label.style.removeProperty('--pan-duration');
      if (reducedMotion.matches || !text.trim()) return;

      inner.style.whiteSpace = 'nowrap';
      inner.style.display = 'inline-block';
      const textWidth = inner.getBoundingClientRect().width;
      inner.style.removeProperty('white-space');
      inner.style.removeProperty('display');
      const available = label.clientWidth;
      const overflow = textWidth > available + 1;
      const fadeSize = parseFloat(getComputedStyle(label).getPropertyValue('--aura-fade-size')) || 14;
      const distance = Math.ceil(textWidth - available + 2 * fadeSize);
      if (!overflow || distance <= 1) return;

      label.style.setProperty('--pan-distance', distance + 'px');
      label.style.setProperty('--pan-duration', Math.max(10, distance / 18).toFixed(1) + 's');
      label.classList.add('is-text-panning');
    }

    function scheduleMeasure() {
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(function () {
        pendingFrame = 0;
        labels.forEach(measure);
      });
    }

    const contentObserver = new MutationObserver(scheduleMeasure);
    labels.forEach(function (label) {
      if (label) contentObserver.observe(label, { childList: true, characterData: true, subtree: true });
    });
    ['view-home', 'focusPage'].forEach(function (id) {
      const section = document.getElementById(id);
      if (section) contentObserver.observe(section, { attributes: true, attributeFilter: ['hidden'] });
    });
    const widths = new WeakMap();
    const sizeObserver = new ResizeObserver(function (entries) {
      if (entries.some(function (entry) {
        const width = entry.contentRect.width;
        if (widths.get(entry.target) === width) return false;
        widths.set(entry.target, width);
        return true;
      })) scheduleMeasure();
    });
    labels.forEach(function (label) { if (label) sizeObserver.observe(label); });
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('hashchange', scheduleMeasure);
    window.addEventListener('aura:trackchange', scheduleMeasure);
    reducedMotion.addEventListener('change', scheduleMeasure);
    if (document.fonts) document.fonts.ready.then(scheduleMeasure);
    scheduleMeasure();
  })();
})();
