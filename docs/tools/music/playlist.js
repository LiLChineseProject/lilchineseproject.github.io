/* One queue presentation for the main player and the immersive page. */
(function () {
  'use strict';

  function formatDuration(value) {
    if (!Number.isFinite(value) || value < 0) return '—:—';
    const seconds = Math.floor(value);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function create(options) {
    const list = options.list;
    const rows = new Map();
    let opened = false;
    let signature = null;
    let currentIndex = -1;
    let following = true;
    let keyboardIndex = -1;
    let snapshot = null;
    let scrollFrame = 0;

    function visible(row) {
      if (!row || !list.clientHeight) return false;
      const viewport = list.getBoundingClientRect();
      const rect = row.button.getBoundingClientRect();
      return rect.top >= viewport.top + 2 && rect.bottom <= viewport.bottom - 2;
    }

    function updateLocate() {
      if (!opened) return;
      const active = rows.get(currentIndex);
      options.locate.disabled = !active || visible(active);
      options.locate.title = !active ? '列表中没有当前歌曲' :
        options.locate.disabled ? '当前歌曲已在视野中' : '滚动到当前歌曲';
      if (options.locate.disabled && document.activeElement === options.locate && active) {
        active.button.focus({ preventScroll: true });
      }
    }

    function revealCurrent(behavior) {
      const row = rows.get(currentIndex);
      if (!opened || !row) return;
      const viewport = list.getBoundingClientRect();
      const rect = row.button.getBoundingClientRect();
      const top = list.scrollTop + rect.top - viewport.top - (list.clientHeight - rect.height) / 2;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      list.scrollTo({ top: Math.max(0, Math.min(top, list.scrollHeight - list.clientHeight)),
        behavior: reduce ? 'auto' : behavior || 'auto' });
      updateLocate();
    }

    function makeRow(track, index) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'playlist-row';
      button.dataset.id = track.id;
      button.dataset.index = String(index);
      const number = document.createElement('span');
      number.className = 'playlist-number';
      number.setAttribute('aria-hidden', 'true');
      const meta = document.createElement('span');
      meta.className = 'playlist-meta';
      const title = document.createElement('strong');
      const artist = document.createElement('small');
      meta.append(title, artist);
      const tail = document.createElement('span');
      tail.className = 'playlist-tail';
      const state = document.createElement('small');
      state.className = 'playlist-state';
      const duration = document.createElement('span');
      duration.className = 'playlist-duration';
      tail.append(state, duration);
      button.append(number, meta, tail);
      return { button: button, number: number, title: title, artist: artist,
        state: state, duration: duration, label: '', track: track };
    }

    function updateRow(row, track, index) {
      row.track = track;
      row.button.dataset.id = track.id;
      row.button.dataset.index = String(index);
      const title = track.title || '未命名音频';
      const artist = track.artist || '';
      const duration = formatDuration(track.duration);
      setText(row.title, title);
      setText(row.artist, artist);
      setText(row.duration, duration);
      setText(row.number, String(index + 1).padStart(2, '0'));
      const tabIndex = index === keyboardIndex ? 0 : -1;
      if (row.button.tabIndex !== tabIndex) row.button.tabIndex = tabIndex;
    }

    function updateCurrent(row, active) {
      if (!row) return;
      const state = snapshot.ended ? '已结束' : snapshot.playing ? '播放中' : '已暂停';
      row.button.classList.toggle('is-current', active);
      row.state.hidden = !active;
      setText(row.state, active ? state : '');
      if (active) row.button.setAttribute('aria-current', 'true');
      else row.button.removeAttribute('aria-current');
      const action = active && snapshot.playing ? '暂停 ' : '播放 ';
      const label = action + (row.track.title || '未命名音频') + (row.track.artist ? '，' + row.track.artist : '');
      if (row.label !== label) {
        row.button.setAttribute('aria-label', label);
        row.button.title = row.track.title || '未命名音频';
        row.label = label;
      }
    }

    function refresh() {
      if (!opened) return;
      snapshot = options.getState();
      const tracks = snapshot.tracks;
      const ids = tracks.map(function (track) { return track.id; });
      const nextSignature = ids.join('\u0000');
      const changed = nextSignature !== signature;
      const previous = rows.get(currentIndex);
      const wasVisible = visible(previous);
      const nextIndex = snapshot.currentIndex;
      const currentChanged = nextIndex !== currentIndex;
      const focused = document.activeElement;
      const focusedIndex = list.contains(focused) ? Number(focused.dataset.index) : -1;
      const oldScroll = list.scrollTop;
      let anchor = null;
      let anchorOffset = 0;
      let anchorTop = Infinity;
      if (changed && rows.size) {
        const viewport = list.getBoundingClientRect();
        rows.forEach(function (row, index) {
          const rect = row.button.getBoundingClientRect();
          if (rect.bottom > viewport.top && rect.top < anchorTop) {
            anchor = index; anchorOffset = rect.top - viewport.top; anchorTop = rect.top;
          }
        });
      }
      if (keyboardIndex < 0 || keyboardIndex >= tracks.length) keyboardIndex = nextIndex >= 0 ? nextIndex : 0;
      if (changed) {
        const fragment = document.createDocumentFragment();
        tracks.forEach(function (track, index) {
          let row = rows.get(index);
          if (!row) { row = makeRow(track, index); rows.set(index, row); }
          fragment.appendChild(row.button);
        });
        rows.forEach(function (_, index) { if (index >= tracks.length) rows.delete(index); });
        if (!tracks.length) {
          const empty = document.createElement('p');
          empty.className = 'playlist-empty';
          empty.textContent = '列表为空，从音乐库选择一首歌开始聆听。';
          fragment.appendChild(empty);
        }
        list.replaceChildren(fragment);
        signature = nextSignature;
      }
      tracks.forEach(function (track, index) {
        const row = rows.get(index);
        updateRow(row, track, index);
        // New rows need labels too; the rest only change when becoming current.
        if (changed || index === currentIndex || index === nextIndex) updateCurrent(row, index === nextIndex);
      });
      currentIndex = nextIndex;
      setText(options.count, tracks.length + ' 首');
      setText(options.context, [snapshot.source, snapshot.mode].filter(Boolean).join(' · '));
      const index = currentIndex;
      setText(options.position, index < 0 ? '尚未选择歌曲' :
        '第 ' + (index + 1) + ' / ' + tracks.length + ' 首 · ' + (snapshot.ended ? '已结束' : snapshot.playing ? '播放中' : '已暂停'));
      if (changed) {
        if (focusedIndex >= 0 && rows.has(focusedIndex)) rows.get(focusedIndex).button.focus({ preventScroll: true });
        else if (focusedIndex >= 0) list.focus({ preventScroll: true });
        const anchorRow = rows.get(anchor);
        list.scrollTop = anchorRow ? list.scrollTop + anchorRow.button.getBoundingClientRect().top -
          list.getBoundingClientRect().top - anchorOffset : oldScroll;
      }
      if (following && currentChanged && wasVisible && !visible(rows.get(currentIndex))) revealCurrent('auto');
      updateLocate();
    }

    function stopFollowing() { following = false; }
    list.addEventListener('wheel', stopFollowing, { passive: true });
    list.addEventListener('touchmove', stopFollowing, { passive: true });
    list.addEventListener('pointerdown', stopFollowing, { passive: true });
    list.addEventListener('scroll', function () {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(function () { scrollFrame = 0; updateLocate(); });
    }, { passive: true });
    list.addEventListener('click', function (event) {
      const button = event.target.closest('.playlist-row');
      if (!button || !list.contains(button)) return;
      event.stopPropagation();
      options.onSelect(button.dataset.id, Number(button.dataset.index));
    });
    list.addEventListener('focusin', function (event) {
      const button = event.target.closest('.playlist-row');
      if (!button) return;
      const previous = rows.get(keyboardIndex);
      if (previous) previous.button.tabIndex = -1;
      keyboardIndex = Number(button.dataset.index);
      button.tabIndex = 0;
    });
    list.addEventListener('keydown', function (event) {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from(list.querySelectorAll('.playlist-row'));
      if (!buttons.length) return;
      event.preventDefault();
      following = false;
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
        Math.max(0, Math.min(buttons.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)));
      buttons[next].focus();
    });
    options.locate.addEventListener('click', function () { following = true; revealCurrent('smooth'); });
    window.addEventListener('resize', updateLocate);

    return Object.freeze({
      refresh: refresh,
      open: function () { opened = true; following = true; refresh(); revealCurrent('auto'); },
      close: function () { opened = false; if (scrollFrame) cancelAnimationFrame(scrollFrame); scrollFrame = 0; }
    });
  }

  window.AuraPlaylistView = Object.freeze({ create: create });
})();
