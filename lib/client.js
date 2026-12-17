/**
 * dsh-yunqi — browser half.
 *
 * One `shell.overlay` seat draws three things anchored to the window caption
 * strip: the entry button (left of the native minimise button on Windows, the
 * free right-hand end of the strip on macOS), the panel below it, and the mini
 * bar that replaces the panel while audio is playing.
 *
 * The `<audio>` element lives outside React so closing the panel never
 * interrupts playback.
 */

window.__ModuleLoader__.load({
  // The Host client-module graph resolves a row only when the bundle registers
  // under the package name, so this id must equal package.json `name`.
  id: 'dsh-yunqi',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-yunqi'
    const API = '/dsh-yunqi/api'
    const AUDIO = '/dsh-yunqi/audio'
    const STORAGE_KEY = 'dsh-yunqi.state.v1'
    const MAX_HISTORY = 80
    const MAX_CONSECUTIVE_FAILURES = 5

    let translate = (key) => key

    // ---------------------------------------------------------------- locale

    const zh = {
      'button.open': '韵憩',
      'panel.title': '韵憩',
      'panel.close': '关闭',
      'scope.all': '全部',
      'mode.sequential': '顺序播放',
      'mode.shuffle': '随机播放',
      'mode.once': '单首播放',
      'mode.single': '单首循环',
      'action.prev': '上一首',
      'action.next': '下一首',
      'action.play': '播放',
      'action.pause': '暂停',
      'action.stop': '停止并清空',
      'action.hideMini': '隐藏迷你条',
      'action.showMini': '显示迷你条',
      'action.mute': '静音',
      'action.unmute': '取消静音',
      'action.favorite': '收藏',
      'action.unfavorite': '取消收藏',
      'action.sleep': '睡眠定时',
      'action.rescan': '重新扫描',
      'action.pickRoot': '选择音源目录',
      'action.rootChanged': '音源目录已更新',
      'action.resetRoot': '恢复默认目录',
      'action.rootReset': '已恢复默认目录',
      'action.copyRoot': '复制路径',
      'action.copied': '已复制',
      'error.pickUnavailable': '当前环境不支持选择目录',
      'error.pickFailed': '选择目录失败',
      'error.setRoot': '切换目录失败：{message}',
      'search.placeholder': '搜索曲名',
      'filter.favorites': '仅看收藏',
      'sleep.off': '关闭定时',
      'sleep.custom': '自定义',
      'sleep.minutes': '{n} 分钟',
      'sleep.active': '剩余 {time}',
      'empty.noTracks': '未找到音频文件',
      'empty.missing': '目录不存在',
      'empty.noFavorites': '还没有收藏的曲目',
      'empty.noMatch': '没有匹配的曲目',
      'empty.hint': '把音频放进 {root} 下的任意一级子目录，每个子目录就是一个音源。',
      'error.load': '读取曲库失败：{message}',
      'error.play': '这首曲目播放失败，已跳到下一首',
      'error.playStop': '连续多首播放失败，已停止',
      'loading': '正在读取曲库…',
      'noTrack': '未选择曲目',
      'now.outOfScope': '不在当前音源',
      'now.jumped': '已切到本音源',
      'now.emptyScope': '本音源没有其它曲目',
      'now.finished': '播放结束',
      'now.last': '已是最后一首',
      'now.first': '已是第一首',
    }

    const en = {
      'button.open': 'Yunqi',
      'panel.title': 'Yunqi',
      'panel.close': 'Close',
      'scope.all': 'All',
      'mode.sequential': 'Play through',
      'mode.shuffle': 'Shuffle',
      'mode.once': 'Play one',
      'mode.single': 'Repeat one',
      'action.prev': 'Previous',
      'action.next': 'Next',
      'action.play': 'Play',
      'action.pause': 'Pause',
      'action.stop': 'Stop and clear',
      'action.hideMini': 'Hide mini player',
      'action.showMini': 'Show mini player',
      'action.mute': 'Mute',
      'action.unmute': 'Unmute',
      'action.favorite': 'Favourite',
      'action.unfavorite': 'Remove favourite',
      'action.sleep': 'Sleep timer',
      'action.rescan': 'Rescan',
      'action.pickRoot': 'Choose source folder',
      'action.rootChanged': 'Source folder updated',
      'action.resetRoot': 'Reset to default folder',
      'action.rootReset': 'Default folder restored',
      'action.copyRoot': 'Copy path',
      'action.copied': 'Copied',
      'error.pickUnavailable': 'Directory picker is unavailable here',
      'error.pickFailed': 'Could not choose a directory',
      'error.setRoot': 'Could not change the folder: {message}',
      'search.placeholder': 'Search titles',
      'filter.favorites': 'Favourites only',
      'sleep.off': 'Turn off',
      'sleep.custom': 'Set',
      'sleep.minutes': '{n} min',
      'sleep.active': '{time} left',
      'empty.noTracks': 'No audio files found',
      'empty.missing': 'Directory does not exist',
      'empty.noFavorites': 'Nothing favourited yet',
      'empty.noMatch': 'No matching tracks',
      'empty.hint': 'Put audio under any first-level subdirectory of {root}; each subdirectory is one source.',
      'error.load': 'Could not read the library: {message}',
      'error.play': 'This track failed to play; skipped to the next one',
      'error.playStop': 'Several tracks failed in a row; stopped',
      'loading': 'Reading the library…',
      'noTrack': 'No track selected',
      'now.outOfScope': 'outside this source',
      'now.jumped': 'Switched to this source',
      'now.emptyScope': 'No other tracks in this source',
      'now.finished': 'Finished',
      'now.last': 'Last track',
      'now.first': 'First track',
    }

    function interpolate(text, params) {
      if (!params) return text
      return String(text).replace(/\{(\w+)\}/g, (whole, key) => (key in params ? String(params[key]) : whole))
    }

    // ----------------------------------------------------------------- store

    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get: () => state,
        set(patch) {
          const next = typeof patch === 'function' ? patch(state) : patch
          if (!next) return
          state = { ...state, ...next }
          for (const listener of listeners) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
      }
    }

    function useStore(store) {
      const [, bump] = React.useReducer((n) => n + 1, 0)
      React.useEffect(() => store.subscribe(bump), [store])
      return store.get()
    }

    // ------------------------------------------------------------ persistence

    function readPersisted() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? parsed : null
      } catch {
        return null
      }
    }

    function writePersisted(patch) {
      try {
        const current = readPersisted() ?? {}
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }))
      } catch {
        /* storage may be unavailable or full; playback keeps working */
      }
    }

    // ---------------------------------------------------------------- helpers

    function formatTime(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
      const total = Math.floor(seconds)
      const minutes = Math.floor(total / 60)
      const rest = total % 60
      return `${minutes}:${String(rest).padStart(2, '0')}`
    }

    /**
     * Chromium leaves `audio.duration` at Infinity for a CBR MP3 that carries no
     * Xing/Info header, so the host measures those files during the scan and the
     * element value only wins when it is genuinely known.
     */
    function effectiveDuration(audio, track, fallback) {
      const measured = Number(track?.duration)
      const fromElement = audio.duration
      if (Number.isFinite(fromElement) && fromElement > 0) return fromElement
      if (Number.isFinite(measured) && measured > 0) return measured
      const previous = Number(fallback)
      if (Number.isFinite(previous) && previous > 0) return previous
      return 0
    }

    function trackUrl(track) {
      return `${AUDIO}/${encodeURIComponent(track.source)}/${encodeURIComponent(track.file)}`
    }

    function flatten(library) {
      if (!library || !Array.isArray(library.sources)) return []
      const all = []
      for (const source of library.sources) {
        for (const track of source.tracks) all.push(track)
      }
      return all
    }

    // ------------------------------------------------------------------ icons

    function svg(paths, extra) {
      return h(
        'svg',
        {
          width: 16,
          height: 16,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          ...extra,
        },
        paths.map((d, index) => h('path', { key: index, ...(typeof d === 'string' ? { d } : d) })),
      )
    }

    const ICON = {
      note: () => svg(['M9 18V5l12-2v13', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z']),
      play: () => svg(['M8 5v14l11-7z'], { fill: 'currentColor', stroke: 'none' }),
      pause: () => svg(['M9 5v14', 'M15 5v14'], { strokeWidth: 2.6 }),
      prev: () =>
        svg([
          { d: 'M19 5v14L8 12z', fill: 'currentColor', stroke: 'none' },
          { d: 'M5 5v14', strokeWidth: 2.2 },
        ]),
      next: () =>
        svg([
          { d: 'M5 5v14l11-7z', fill: 'currentColor', stroke: 'none' },
          { d: 'M19 5v14', strokeWidth: 2.2 },
        ]),
      sequential: () => svg(['M4 12h11', 'M11 8l4 4-4 4', 'M19 5v14']),
      shuffle: () => svg(['M4 7h3l10 10h3', 'M4 17h3l10-10h3', 'M17 4l3 3-3 3', 'M17 14l3 3-3 3']),
      repeatOne: () => svg(['M4 7h11l-3-3', 'M20 17H9l3 3', 'M15 7l3 3', 'M9 17l-3-3', 'M12 9.5v5']),
      once: () => svg(['M10 7l3-2v14', 'M7 19h10']),
      volume: () => svg(['M11 5 6 9H3v6h3l5 4z', 'M16 9a4 4 0 0 1 0 6', 'M19 6a8 8 0 0 1 0 12']),
      mute: () => svg(['M11 5 6 9H3v6h3l5 4z', 'M17 9l4 6', 'M21 9l-4 6']),
      star: (filled) =>
        h(
          'svg',
          {
            width: 16,
            height: 16,
            viewBox: '0 0 24 24',
            fill: filled ? 'currentColor' : 'none',
            stroke: 'currentColor',
            strokeWidth: 1.6,
            strokeLinejoin: 'round',
            'aria-hidden': 'true',
          },
          h('path', { d: 'M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z' }),
        ),
      clock: () => svg(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7.5V12l3 2']),
      refresh: () => svg(['M20 11a8 8 0 1 0-2.3 5.7', 'M20 5v6h-6']),
      close: () => svg(['M6 6l12 12', 'M18 6 6 18']),
      eye: () =>
        svg([
          'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0Z',
          'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
        ]),
      eyeOff: () =>
        svg([
          'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.83',
          'M14.084 14.158a3 3 0 0 1-4.242-4.242',
          'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143',
          'M2 2l20 20',
        ]),
      search: () => svg(['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', 'M21 21l-4.3-4.3']),
      folder: () => svg(['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z']),
    }

    const MODES = ['sequential', 'shuffle', 'once', 'single']
    const MODE_ICON = {
      sequential: ICON.sequential,
      shuffle: ICON.shuffle,
      once: ICON.once,
      single: ICON.repeatOne,
    }
    const MODE_KEY = {
      sequential: 'mode.sequential',
      shuffle: 'mode.shuffle',
      once: 'mode.once',
      single: 'mode.single',
    }
    const MODE_NEXT = {
      sequential: 'shuffle',
      shuffle: 'once',
      once: 'single',
      single: 'sequential',
    }

    // ------------------------------------------------------------------- css

    const CSS = `
.yunq-root {
  position: fixed;
  top: 0;
  right: 0;
  height: var(--dsh-windows-titlebar-height, var(--dsh-frame-top-clearance, 40px));
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-right: var(--yunq-caption-right, 146px);
  pointer-events: none;
  -webkit-app-region: no-drag;
  z-index: 30;
  font-size: 13px;
  color: var(--dsw-alias-label-primary, #0f1115);
}
.yunq-root > * { pointer-events: auto; }
.yunq-root[data-anchor='corner'] {
  top: auto;
  bottom: 24px;
  right: 24px;
  height: auto;
  padding-right: 0;
}
.yunq-root[data-anchor='mac'] {
  height: var(--dsh-frame-top-clearance, 48px);
  padding-right: 0;
  right: 8px;
}
.yunq-btn {
  -webkit-app-region: no-drag;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5057);
  cursor: pointer;
  transition: background-color .12s ease, color .12s ease;
}
.yunq-btn:hover { background: var(--dsw-alias-button-ghost-active-fill, rgba(128,132,140,.16)); color: var(--dsw-alias-label-primary, #0f1115); }
.yunq-btn[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill, rgba(128,132,140,.16)); color: var(--dsw-alias-brand-primary, #4d6bfe); }
.yunq-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.yunq-btn[disabled] { opacity: .38; cursor: default; }
.yunq-mini {
  display: flex;
  align-items: center;
  gap: 0;
  min-width: 30px;
  max-width: 268px;
  height: 26px;
  padding: 0 4px 0 3px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 999px;
  background: var(--dsw-alias-card-fill, rgba(128,132,140,.1));
  cursor: pointer;
}
.yunq-mini[data-playing='false'] { opacity: .72; }
.yunq-mini-toggle {
  display: grid;
  width: 0;
  height: 22px;
  flex: none;
  overflow: hidden;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: width .16s ease, opacity .16s ease, margin-left .16s ease, visibility .16s;
}
.yunq-mini:hover .yunq-mini-toggle,
.yunq-mini:focus-within .yunq-mini-toggle {
  width: 22px;
  margin-left: 6px;
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}
.yunq-mini-title { flex: 1 1 auto; min-width: 0; }
.yunq-mini-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #4b5057);
}
.yunq-panel {
  position: absolute;
  top: calc(100% + 6px);
  right: var(--yunq-caption-right, 146px);
  width: 372px;
  max-height: min(72vh, 580px);
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2, #ffffff);
  box-shadow: var(--dsw-shadow-lv3, 0 12px 32px rgba(0,0,0,.18));
  overflow: hidden;
}
.yunq-root[data-anchor='corner'] .yunq-panel { top: auto; bottom: calc(100% + 8px); right: 0; }
.yunq-root[data-anchor='mac'] .yunq-panel { right: 0; }
.yunq-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 10px 10px 6px 12px;
}
.yunq-head-title { flex: 1; font-size: 13px; font-weight: 600; }
.yunq-chips {
  flex: none;
  display: flex;
  gap: 6px;
  padding: 0 12px 8px;
  overflow-x: auto;
  scrollbar-width: thin;
}
.yunq-chip {
  flex: none;
  height: 24px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5057);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.yunq-chip[data-active='true'] {
  background: var(--dsw-alias-appearance-selected-fill, rgba(77,107,254,.12));
  border-color: var(--dsw-alias-appearance-selected-border, rgba(77,107,254,.4));
  color: var(--dsw-alias-brand-text, #4d6bfe);
}
.yunq-now { flex: none; padding: 2px 12px 8px; }
.yunq-now-title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.yunq-now-sub { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
.yunq-now-flag {
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
}
.yunq-progress { flex: none; display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.yunq-time { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); font-variant-numeric: tabular-nums; }
.yunq-range { flex: 1; min-width: 0; height: 16px; margin: 0; accent-color: var(--dsw-alias-brand-primary, #4d6bfe); cursor: pointer; }
.yunq-controls { flex: none; display: flex; align-items: center; gap: 2px; padding: 2px 10px 8px; }
.yunq-controls .yunq-spacer { flex: 1; }
.yunq-volume { flex: none; width: 72px; }
.yunq-sleep {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0 12px 8px;
  padding: 8px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,132,140,.06));
}
.yunq-sleep input {
  width: 64px;
  height: 24px;
  padding: 0 6px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 6px;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: inherit;
  font: inherit;
  font-size: 11px;
}
.yunq-search {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 12px 6px;
  padding: 0 8px;
  height: 28px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128,132,140,.3));
  border-radius: 8px;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.yunq-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, #0f1115);
  font: inherit;
  font-size: 12px;
}
.yunq-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 6px; }
.yunq-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.yunq-item:hover { background: var(--dsw-alias-card-fill-hover, rgba(128,132,140,.1)); }
.yunq-item[data-current='true'] { background: var(--dsw-alias-appearance-selected-fill, rgba(77,107,254,.12)); }
.yunq-item-main { flex: 1; min-width: 0; }
.yunq-item-title {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.yunq-item-sub { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
.yunq-item-star {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
  cursor: pointer;
}
.yunq-item-star[data-on='true'] { color: var(--dsw-alias-state-warning-primary, #e0a300); }
.yunq-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(128,132,140,.2));
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.yunq-foot .yunq-spacer { flex: 1; }
.yunq-link {
  flex: none;
  border: none;
  background: transparent;
  padding: 2px 4px;
  border-radius: 6px;
  color: var(--dsw-alias-brand-text, #4d6bfe);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.yunq-link:hover { background: var(--dsw-alias-button-ghost-active-fill, rgba(128,132,140,.16)); }
.yunq-rootpath { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
.yunq-empty { padding: 18px 14px 22px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary, #4b5057); }
.yunq-empty-hint { margin-top: 6px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); word-break: break-all; }
.yunq-toast {
  flex: none;
  margin: 0 12px 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-mask-2, rgba(20,22,26,.9));
  color: var(--dsw-alias-tooltip-label, #ffffff);
  font-size: 11px;
  text-align: center;
}
`

    // ---------------------------------------------------------------- engine

    function createEngine(store) {
      const audio = new Audio()
      audio.preload = 'metadata'

      let queue = []
      let pinnedId = null
      let bag = []
      let bagDone = false
      let history = []
      let allTracks = []
      let allTracksFrom = null
      let failures = 0
      let pendingResume = 0
      let lastGoodDuration = 0
      let scrubUntil = 0
      let objectUrl = null
      let loadToken = 0
      let seekOverride = null
      let sleepTimer = null
      let fadeTimer = null
      let toastTimer = null
      let hintTimer = null

      function toast(message) {
        store.set({ toast: message })
        if (toastTimer) window.clearTimeout(toastTimer)
        toastTimer = window.setTimeout(() => store.set({ toast: null }), 3600)
      }

      function hint(message) {
        store.set({ nowHint: message })
        if (hintTimer) window.clearTimeout(hintTimer)
        hintTimer = window.setTimeout(() => store.set({ nowHint: null }), 3600)
      }

      function trackById(id) {
        const queued = queue.find((track) => track.id === id)
        if (queued) return queued
        const library = store.get().library
        if (library !== allTracksFrom) {
          allTracksFrom = library
          allTracks = flatten(library)
        }
        return allTracks.find((track) => track.id === id) ?? null
      }

      function setQueue(next, keep) {
        const pinned = keep && !next.some((track) => track.id === keep.id) ? [...next, keep] : next
        pinnedId = pinned === next ? null : keep.id
        if (pinned.length === queue.length && pinned.every((track, index) => track.id === queue[index].id)) return
        queue = pinned
        bag = []
        bagDone = false
      }

      function dropPinned() {
        if (pinnedId === null) return
        const id = pinnedId
        pinnedId = null
        queue = queue.filter((track) => track.id !== id)
        bag = []
        bagDone = false
      }

      function sequentialNeighbour(direction, wrap) {
        const state = store.get()
        if (!queue.length) return null
        const index = queue.findIndex((track) => track.id === state.currentId)
        if (index < 0) return queue[direction > 0 ? 0 : queue.length - 1]
        const nextIndex = index + direction
        if (nextIndex < 0 || nextIndex >= queue.length) {
          if (wrap === false) return null
          return queue[(nextIndex + queue.length) % queue.length]
        }
        return queue[nextIndex]
      }

      function shuffledNeighbour(direction, wrap) {
        const state = store.get()
        if (!queue.length) return null
        if (direction < 0) {
          if (!history.length) return sequentialNeighbour(-1)
          return trackById(history[history.length - 1]) ?? sequentialNeighbour(-1)
        }
        if (wrap === false && bagDone) return null
        if (!bag.length) {
          bagDone = false
          const ids = queue.map((track) => track.id)
          for (let i = ids.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1))
            const swap = ids[i]
            ids[i] = ids[j]
            ids[j] = swap
          }
          if (ids.length > 1 && ids[ids.length - 1] === state.currentId) {
            const swap = ids[0]
            ids[0] = ids[ids.length - 1]
            ids[ids.length - 1] = swap
          }
          bag = ids
        }
        while (bag.length) {
          const id = bag.pop()
          if (id === state.currentId) continue
          const track = trackById(id)
          if (track) return track
        }
        bagDone = true
        if (wrap === false) return null
        return sequentialNeighbour(1)
      }

      function neighbour(direction, wrap) {
        return store.get().mode === 'shuffle' ? shuffledNeighbour(direction, wrap) : sequentialNeighbour(direction, wrap)
      }

      function remember(track) {
        const state = store.get()
        if (state.currentId && state.currentId !== track.id) {
          history.push(state.currentId)
          if (history.length > MAX_HISTORY) history.shift()
        }
        writePersisted({ currentId: track.id, position: 0 })
      }

      function startSource(autoplay) {
        if (!autoplay) {
          audio.load()
          store.set({ playing: false })
          return
        }
        const started = audio.play()
        if (started && typeof started.catch === 'function') started.catch(() => store.set({ playing: false }))
      }

      /**
       * A CBR file without a Xing/Info header leaves Chromium reporting Infinity
       * and an empty `seekable` range, which silently discards every
       * `currentTime` write. Buffering the file into a blob URL hands the
       * element complete byte data, so the duration and the seek range are real.
       */
      function playTrack(track, options) {
        if (!track) return
        const autoplay = options?.autoplay !== false
        const resumeAt = Number(options?.resumeAt) || 0
        if (options?.recordHistory !== false) remember(track)
        failures = 0
        lastGoodDuration = Number(track.duration) || 0
        seekOverride = null
        const token = (loadToken += 1)
        store.set({ currentId: track.id, position: resumeAt, duration: Number(track.duration) || 0 })

        const attach = (src) => {
          if (token !== loadToken) return
          pendingResume = seekOverride === null ? resumeAt : seekOverride
          seekOverride = null
          audio.src = src
          startSource(autoplay)
        }

        fetch(trackUrl(track), { credentials: 'same-origin' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.blob()
          })
          .then(
            (blob) => {
              if (token !== loadToken) return
              const previous = objectUrl
              objectUrl = URL.createObjectURL(blob)
              attach(objectUrl)
              if (previous) URL.revokeObjectURL(previous)
            },
            () => attach(trackUrl(track)),
          )
      }

      function play() {
        const state = store.get()
        const track = trackById(state.currentId)
        if (!track) {
          const first = neighbour(1)
          if (first) playTrack(first, { autoplay: true })
          return
        }
        if (!audio.src) {
          playTrack(track, { autoplay: true, resumeAt: state.position, recordHistory: false })
          return
        }
        if (audio.ended) {
          try {
            audio.currentTime = Number(state.position) || 0
          } catch {
            /* ignore */
          }
        }
        const started = audio.play()
        if (started && typeof started.catch === 'function') started.catch(() => store.set({ playing: false }))
      }

      /**
       * Boot restore only paints the panel; fetching the bytes waits for the
       * first explicit play so a session start never downloads a whole file.
       */
      function prime(track, resumeAt) {
        if (!track) return
        lastGoodDuration = Number(track.duration) || 0
        store.set({
          currentId: track.id,
          position: Number(resumeAt) || 0,
          duration: Number(track.duration) || 0,
        })
      }

      /**
       * Clearing the track is the only way the mini bar disappears, so a pause
       * can never strand the user without a one-click way back to listening.
       */
      function stop() {
        loadToken += 1
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        objectUrl = null
        pendingResume = 0
        seekOverride = null
        history.length = 0
        bag = []
        bagDone = false
        lastGoodDuration = 0
        store.set({ playing: false, currentId: null, position: 0, duration: 0 })
        writePersisted({ currentId: null, position: 0 })
      }

      function finish() {
        store.set({ playing: false, position: 0 })
        writePersisted({ position: 0 })
        hint(translate('now.finished'))
      }

      function step(direction, auto) {
        if (pinnedId !== null && store.get().currentId === pinnedId && queue.length < 2) {
          hint(translate('now.emptyScope'))
          return
        }
        const leavingPinned = direction > 0 && pinnedId !== null && store.get().currentId === pinnedId
        const next = neighbour(direction, auto ? false : undefined)
        if (!next) {
          if (auto) return finish()
          if (queue.length > 1) hint(translate(direction > 0 ? 'now.last' : 'now.first'))
          else if (queue.length) hint(translate('now.emptyScope'))
          return
        }
        if (direction < 0) history.pop()
        playTrack(next, { autoplay: true })
        if (leavingPinned) {
          dropPinned()
          hint(translate('now.jumped'))
        }
      }

      function resolveDuration() {
        const value = effectiveDuration(audio, trackById(store.get().currentId), lastGoodDuration)
        if (value > 0) lastGoodDuration = value
        return value
      }

      function seek(seconds) {
        if (!Number.isFinite(seconds)) return
        const duration = resolveDuration()
        const upper = duration > 0 ? Math.max(0, duration - 0.5) : Math.max(0, seconds)
        const target = Math.min(Math.max(0, seconds), upper)
        if (audio.readyState === 0) {
          pendingResume = target
          seekOverride = target
          scrubUntil = Date.now() + 400
          store.set({ position: target, duration })
          writePersisted({ position: target })
          return
        }
        try {
          audio.currentTime = target
        } catch {
          /* seeking before metadata arrives is a no-op */
        }
        scrubUntil = Date.now() + 400
        store.set({ position: target, duration })
        writePersisted({ position: target })
      }

      function setVolume(value) {
        const volume = Math.min(1, Math.max(0, Number(value) || 0))
        audio.volume = volume
        store.set({ volume })
        writePersisted({ volume })
      }

      function setMuted(muted) {
        audio.muted = Boolean(muted)
        store.set({ muted: Boolean(muted) })
        writePersisted({ muted: Boolean(muted) })
      }

      function stopSleep() {
        if (sleepTimer) {
          window.clearTimeout(sleepTimer)
          sleepTimer = null
        }
        if (fadeTimer) {
          window.clearInterval(fadeTimer)
          fadeTimer = null
        }
        audio.volume = store.get().volume
        store.set({ sleepEndsAt: null })
      }

      function startSleep(minutes) {
        stopSleep()
        const ms = Math.max(1, Math.round(Number(minutes) || 0)) * 60_000
        store.set({ sleepEndsAt: Date.now() + ms })
        sleepTimer = window.setTimeout(() => {
          sleepTimer = null
          const base = store.get().volume
          const steps = 20
          let done = 0
          fadeTimer = window.setInterval(() => {
            done += 1
            audio.volume = Math.max(0, base * (1 - done / steps))
            if (done >= steps) {
              window.clearInterval(fadeTimer)
              fadeTimer = null
              audio.pause()
              audio.volume = base
              store.set({ sleepEndsAt: null })
            }
          }, 100)
        }, ms)
      }

      audio.addEventListener('timeupdate', () => {
        const duration = resolveDuration()
        if (Date.now() < scrubUntil) {
          store.set({ duration })
          return
        }
        store.set({ position: audio.currentTime, duration })
      })
      audio.addEventListener('loadedmetadata', () => {
        if (pendingResume > 0) {
          try {
            audio.currentTime = pendingResume
          } catch {
            /* ignore an out-of-range remembered position */
          }
          pendingResume = 0
        }
        store.set({ duration: resolveDuration() })
      })
      audio.addEventListener('durationchange', () => {
        store.set({ duration: resolveDuration() })
      })
      audio.addEventListener('play', () => store.set({ playing: true }))
      audio.addEventListener('pause', () => {
        store.set({ playing: false })
        writePersisted({ position: audio.currentTime || 0 })
      })
      audio.addEventListener('ended', () => {
        const mode = store.get().mode
        if (mode === 'single') {
          try {
            audio.currentTime = 0
          } catch {
            /* ignore */
          }
          const started = audio.play()
          if (started && typeof started.catch === 'function') started.catch(() => {})
          return
        }
        if (mode === 'once') {
          return finish()
        }
        step(1, true)
      })
      audio.addEventListener('error', () => {
        if (!audio.src) return
        failures += 1
        if (failures >= MAX_CONSECUTIVE_FAILURES) {
          store.set({ playing: false })
          toast(translate('error.playStop'))
          return
        }
        toast(translate('error.play'))
        window.setTimeout(() => step(1, true), 400)
      })

      return {
        audio,
        toast,
        trackById,
        setQueue,
        playTrack,
        play,
        prime,
        pause: () => audio.pause(),
        toggle: () => (store.get().playing ? audio.pause() : play()),
        next: () => step(1),
        prev: () => step(-1),
        stop,
        seek,
        setVolume,
        setMuted,
        startSleep,
        stopSleep,
        dispose() {
          if (toastTimer) window.clearTimeout(toastTimer)
          if (hintTimer) window.clearTimeout(hintTimer)
          if (sleepTimer) window.clearTimeout(sleepTimer)
          if (fadeTimer) window.clearInterval(fadeTimer)
          loadToken += 1
          audio.pause()
          audio.removeAttribute('src')
          audio.load()
          if (objectUrl) URL.revokeObjectURL(objectUrl)
          objectUrl = null
        },
      }
    }

    // ------------------------------------------------------------- components

    function TrackRow(props) {
      const { track, current, favorite, onPlay, onToggleFavorite } = props
      return h(
        'div',
        {
          className: 'yunq-item',
          'data-current': current ? 'true' : 'false',
          role: 'button',
          tabIndex: 0,
          onClick: () => onPlay(track),
          onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onPlay(track)
            }
          },
        },
        h(
          'div',
          { className: 'yunq-item-main' },
          h('div', { className: 'yunq-item-title' }, track.title),
          h('div', { className: 'yunq-item-sub' }, track.source),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'yunq-item-star',
            'data-on': favorite ? 'true' : 'false',
            title: favorite ? translate('action.unfavorite') : translate('action.favorite'),
            'aria-label': favorite ? translate('action.unfavorite') : translate('action.favorite'),
            onClick: (event) => {
              event.stopPropagation()
              onToggleFavorite(track)
            },
          },
          ICON.star(favorite),
        ),
      )
    }

    function Panel(props) {
      const { engine, store, library, playable, scopeTracks, current, loading, error, reload, setRoot, resetRoot } = props
      const state = useStore(store)
      const [sleepOpen, setSleepOpen] = React.useState(false)
      const [customMinutes, setCustomMinutes] = React.useState('20')

      const visible = React.useMemo(() => {
        const keyword = state.search.trim().toLowerCase()
        if (!keyword) return playable
        return playable.filter((track) => track.title.toLowerCase().includes(keyword))
      }, [playable, state.search])

      const modeIcon = MODE_ICON[state.mode] ?? ICON.sequential
      const modeLabel = translate(MODE_KEY[state.mode] ?? MODE_KEY.sequential)
      const currentInScope = Boolean(current) && scopeTracks.some((track) => track.id === current.id)
      const rangeMax = Math.max(1, Math.ceil(state.duration || 0))
      const rangeValue = Math.min(Math.max(0, Math.floor(state.position || 0)), rangeMax)
      const nextMode = MODE_NEXT[state.mode] ?? 'sequential'
      const sleepLeft = state.sleepEndsAt ? Math.max(0, state.sleepEndsAt - Date.now()) : 0
      const sleepLabel = state.sleepEndsAt
        ? interpolate(translate('sleep.active'), { time: formatTime(Math.ceil(sleepLeft / 1000)) })
        : translate('action.sleep')

      function cycleMode() {
        store.set({ mode: nextMode })
        writePersisted({ mode: nextMode })
      }

      function toggleFavorite(track) {
        const favorites = new Set(state.favorites)
        if (favorites.has(track.id)) favorites.delete(track.id)
        else favorites.add(track.id)
        store.set({ favorites })
        writePersisted({ favorites: [...favorites] })
      }

      function copyRoot() {
        const root = library?.root
        const clipboard = navigator.clipboard
        if (!root || !clipboard || typeof clipboard.writeText !== 'function') return
        void clipboard.writeText(root).then(
          () => engine.toast(translate('action.copied')),
          () => {},
        )
      }

      async function pickRoot() {
        if (!setRoot) {
          engine.toast(translate('error.pickUnavailable'))
          return
        }
        try {
          const next = await setRoot()
          if (next) engine.toast(translate('action.rootChanged'))
        } catch (cause) {
          const key = cause?.code === 'PICK_FAILED' ? 'error.pickFailed' : 'error.setRoot'
          engine.toast(interpolate(translate(key), { message: String(cause?.message ?? cause) }))
        }
      }

      async function restoreDefault() {
        try {
          await resetRoot()
          engine.toast(translate('action.rootReset'))
        } catch (cause) {
          engine.toast(interpolate(translate('error.setRoot'), { message: String(cause?.message ?? cause) }))
        }
      }

      const emptyMessage = library?.missing
        ? translate('empty.missing')
        : !playable.length
          ? state.favoritesOnly
            ? translate('empty.noFavorites')
            : translate('empty.noTracks')
          : translate('empty.noMatch')

      return h(
        'div',
        { className: 'yunq-panel', role: 'dialog', 'aria-label': translate('panel.title') },
        h(
          'div',
          { className: 'yunq-head' },
          h('div', { className: 'yunq-head-title' }, translate('panel.title')),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              'data-active': state.miniVisible ? 'true' : 'false',
              title: state.miniVisible ? translate('action.hideMini') : translate('action.showMini'),
              'aria-label': state.miniVisible ? translate('action.hideMini') : translate('action.showMini'),
              onClick: () => {
                const miniVisible = !state.miniVisible
                store.set({ miniVisible })
                writePersisted({ miniVisible })
              },
            },
            state.miniVisible ? ICON.eye() : ICON.eyeOff(),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: translate('action.pickRoot'),
              'aria-label': translate('action.pickRoot'),
              onClick: () => void pickRoot(),
            },
            ICON.folder(),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: translate('action.rescan'),
              'aria-label': translate('action.rescan'),
              onClick: () => void reload(true),
            },
            ICON.refresh(),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: translate('panel.close'),
              'aria-label': translate('panel.close'),
              onClick: () => store.set({ panelOpen: false }),
            },
            ICON.close(),
          ),
        ),

        h(
          'div',
          { className: 'yunq-chips' },
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-chip',
              'data-active': state.scope === 'all' ? 'true' : 'false',
              onClick: () => {
                store.set({ scope: 'all' })
                writePersisted({ scope: 'all' })
              },
            },
            translate('scope.all'),
          ),
          (library?.sources ?? []).map((source) =>
            h(
              'button',
              {
                key: source.name,
                type: 'button',
                className: 'yunq-chip',
                'data-active': state.scope === source.name ? 'true' : 'false',
                onClick: () => {
                  store.set({ scope: source.name })
                  writePersisted({ scope: source.name })
                },
              },
              `${source.name} · ${source.count}`,
            ),
          ),
        ),

        h(
          'div',
          { className: 'yunq-now' },
          h('div', { className: 'yunq-now-title' }, current ? current.title : translate('noTrack')),
          h(
            'div',
            { className: 'yunq-now-sub' },
            current ? current.source : '',
            state.nowHint
              ? h('span', { className: 'yunq-now-flag' }, state.nowHint)
              : current && !currentInScope
              ? h('span', { className: 'yunq-now-flag' }, translate('now.outOfScope'))
              : null,
          ),
          h(
            'div',
            { className: 'yunq-progress' },
            h('span', { className: 'yunq-time' }, formatTime(state.position)),
            h('input', {
              className: 'yunq-range',
              type: 'range',
              min: 0,
              max: rangeMax,
              step: 1,
              value: rangeValue,
              disabled: !current,
              'aria-label': translate('panel.title'),
              onChange: (event) => engine.seek(Number(event.target.value)),
            }),
            h('span', { className: 'yunq-time' }, formatTime(state.duration)),
          ),
        ),

        h(
          'div',
          { className: 'yunq-controls' },
          h('button', { type: 'button', className: 'yunq-btn', title: translate('action.prev'), 'aria-label': translate('action.prev'), onClick: () => engine.prev() }, ICON.prev()),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: state.playing ? translate('action.pause') : translate('action.play'),
              'aria-label': state.playing ? translate('action.pause') : translate('action.play'),
              onClick: () => engine.toggle(),
            },
            state.playing ? ICON.pause() : ICON.play(),
          ),
          h('button', { type: 'button', className: 'yunq-btn', title: translate('action.next'), 'aria-label': translate('action.next'), onClick: () => engine.next() }, ICON.next()),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              'data-active': state.mode !== 'sequential' ? 'true' : 'false',
              title: modeLabel,
              'aria-label': modeLabel,
              onClick: cycleMode,
            },
            modeIcon(),
          ),
          h('span', { className: 'yunq-spacer' }),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: current && state.favorites.has(current.id) ? translate('action.unfavorite') : translate('action.favorite'),
              'aria-label': translate('action.favorite'),
              disabled: !current,
              onClick: () => {
                if (current) toggleFavorite(current)
              },
            },
            ICON.star(Boolean(current && state.favorites.has(current.id))),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: sleepLabel,
              'aria-label': sleepLabel,
              'data-active': state.sleepEndsAt ? 'true' : 'false',
              onClick: () => setSleepOpen((open) => !open),
            },
            ICON.clock(),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-btn',
              title: state.muted ? translate('action.unmute') : translate('action.mute'),
              'aria-label': state.muted ? translate('action.unmute') : translate('action.mute'),
              onClick: () => engine.setMuted(!state.muted),
            },
            state.muted ? ICON.mute() : ICON.volume(),
          ),
          h('input', {
            className: 'yunq-range yunq-volume',
            type: 'range',
            min: 0,
            max: 100,
            step: 1,
            value: Math.round((state.muted ? 0 : state.volume) * 100),
            'aria-label': translate('action.mute'),
            onChange: (event) => {
              const value = Number(event.target.value) / 100
              if (state.muted && value > 0) engine.setMuted(false)
              engine.setVolume(value)
            },
          }),
        ),

        sleepOpen
          ? h(
              'div',
              { className: 'yunq-sleep' },
              [15, 30, 60].map((minutes) =>
                h(
                  'button',
                  {
                    key: minutes,
                    type: 'button',
                    className: 'yunq-chip',
                    onClick: () => {
                      engine.startSleep(minutes)
                      setSleepOpen(false)
                    },
                  },
                  interpolate(translate('sleep.minutes'), { n: minutes }),
                ),
              ),
              h('input', {
                type: 'number',
                min: 1,
                max: 600,
                value: customMinutes,
                'aria-label': translate('sleep.custom'),
                onChange: (event) => setCustomMinutes(event.target.value),
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'yunq-chip',
                  onClick: () => {
                    const minutes = Number(customMinutes)
                    if (Number.isFinite(minutes) && minutes > 0) {
                      engine.startSleep(minutes)
                      setSleepOpen(false)
                    }
                  },
                },
                translate('sleep.custom'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'yunq-chip',
                  onClick: () => {
                    engine.stopSleep()
                    setSleepOpen(false)
                  },
                },
                translate('sleep.off'),
              ),
            )
          : null,

        h(
          'div',
          { className: 'yunq-search' },
          ICON.search(),
          h('input', {
            type: 'search',
            placeholder: translate('search.placeholder'),
            value: state.search,
            onChange: (event) => store.set({ search: event.target.value }),
          }),
        ),

        h(
          'div',
          { className: 'yunq-list' },
          loading && !library
            ? h('div', { className: 'yunq-empty' }, translate('loading'))
            : error
              ? h('div', { className: 'yunq-empty' }, error)
              : visible.length
                ? visible.map((track) =>
                    h(TrackRow, {
                      key: track.id,
                      track,
                      current: track.id === state.currentId,
                      favorite: state.favorites.has(track.id),
                      onPlay: (item) => engine.playTrack(item, { autoplay: true }),
                      onToggleFavorite: toggleFavorite,
                    }),
                  )
                : h(
                    'div',
                    { className: 'yunq-empty' },
                    h('div', null, emptyMessage),
                    h('div', { className: 'yunq-empty-hint' }, interpolate(translate('empty.hint'), { root: library?.root ?? '' })),
                  ),
        ),

        h(
          'div',
          { className: 'yunq-foot' },
          h(
            'button',
            {
              type: 'button',
              className: 'yunq-chip',
              'data-active': state.favoritesOnly ? 'true' : 'false',
              onClick: () => {
                const next = !state.favoritesOnly
                store.set({ favoritesOnly: next })
                writePersisted({ favoritesOnly: next })
              },
            },
            translate('filter.favorites'),
          ),
          h('span', { className: 'yunq-spacer' }),
          h('span', { className: 'yunq-rootpath', title: library?.root ?? '' }, library?.root ?? ''),
          h('button', { type: 'button', className: 'yunq-link', onClick: copyRoot }, translate('action.copyRoot')),
          h('button', { type: 'button', className: 'yunq-link', onClick: () => void restoreDefault() }, translate('action.resetRoot')),
        ),

        state.toast ? h('div', { className: 'yunq-toast' }, state.toast) : null,
      )
    }

    function Root(props) {
      const { engine, store, reload, setRoot, resetRoot } = props
      const state = useStore(store)
      const rootRef = React.useRef(null)
      const [anchor, setAnchor] = React.useState('caption')
      const [captionRight, setCaptionRight] = React.useState(146)

      React.useEffect(() => {
        const doc = document.documentElement
        if (doc.dataset.platform === 'darwin') {
          setAnchor('mac')
          return
        }
        if (!doc.hasAttribute('data-windows-titlebar')) {
          setAnchor('corner')
          return
        }
        const measure = (css) => {
          const probe = document.createElement('div')
          probe.style.cssText = `position:absolute;left:-9999px;top:0;height:0;width:${css}`
          document.body.appendChild(probe)
          const value = probe.getBoundingClientRect().width
          probe.remove()
          return value
        }
        const areaWidth = measure('env(titlebar-area-width, -1px)')
        const areaX = measure('env(titlebar-area-x, -1px)')
        if (areaWidth > 0 && areaX >= 0) {
          const reserve = Math.round(window.innerWidth - areaX - areaWidth)
          if (reserve > 0) setCaptionRight(reserve + 8)
        }
      }, [])

      React.useEffect(() => {
        if (!state.panelOpen) return undefined
        const onPointerDown = (event) => {
          if (rootRef.current && !rootRef.current.contains(event.target)) store.set({ panelOpen: false })
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') store.set({ panelOpen: false })
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [state.panelOpen, store])

      const scopeTracks = React.useMemo(() => {
        const library = state.library
        if (!library) return []
        if (state.scope === 'all') return flatten(library)
        const source = library.sources.find((item) => item.name === state.scope)
        return source ? source.tracks : []
      }, [state.library, state.scope])

      const playable = React.useMemo(
        () => (state.favoritesOnly ? scopeTracks.filter((track) => state.favorites.has(track.id)) : scopeTracks),
        [scopeTracks, state.favoritesOnly, state.favorites],
      )

      const current = React.useMemo(() => {
        if (!state.currentId) return null
        return flatten(state.library).find((track) => track.id === state.currentId) ?? null
      }, [state.library, state.currentId])

      React.useEffect(() => {
        engine.setQueue(playable, current)
      }, [engine, playable, current])

      const showMini = Boolean(current) && !state.panelOpen && state.miniVisible

      return h(
        'div',
        { ref: rootRef, className: 'yunq-root', 'data-anchor': anchor, style: { '--yunq-caption-right': `${captionRight}px` } },
        showMini
          ? h(
              'div',
              {
                className: 'yunq-mini',
                'data-playing': state.playing ? 'true' : 'false',
                role: 'button',
                tabIndex: 0,
                title: current ? current.title : translate('panel.title'),
                onClick: () => store.set({ panelOpen: true }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    store.set({ panelOpen: true })
                  }
                },
              },
              h('span', { className: 'yunq-mini-title' }, current ? current.title : translate('panel.title')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'yunq-btn yunq-mini-toggle',
                  title: state.playing ? translate('action.pause') : translate('action.play'),
                  'aria-label': state.playing ? translate('action.pause') : translate('action.play'),
                  onClick: (event) => {
                    event.stopPropagation()
                    engine.toggle()
                  },
                },
                state.playing ? ICON.pause() : ICON.play(),
              ),
            )
          : null,
        h(
          'button',
          {
            type: 'button',
            className: 'yunq-btn',
            'data-active': state.panelOpen ? 'true' : 'false',
            title: translate('button.open'),
            'aria-label': translate('button.open'),
            onClick: () => store.set({ panelOpen: !state.panelOpen }),
          },
          ICON.note(),
        ),
        state.panelOpen
          ? h(Panel, {
              engine,
              store,
              library: state.library,
              playable,
              scopeTracks,
              current,
              loading: state.loading,
          error: state.error,
          reload,
          setRoot,
          resetRoot,
        })
          : null,
      )
    }

    // ------------------------------------------------------------------- boot

    function apply(ctx) {
      const locale = typeof ctx.get === 'function' ? ctx.get('locale') : ctx.locale
      const slots = typeof ctx.get === 'function' ? ctx.get('slots') : ctx.slots
      const uiWorkspace = ctx.uiWorkspace ?? (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined)

      async function setRoot() {
        if (!uiWorkspace || typeof uiWorkspace.pickDirectory !== 'function') {
          throw Object.assign(new Error(translate('error.pickUnavailable')), { code: 'PICK_FAILED' })
        }
        let root
        try {
          root = await uiWorkspace.pickDirectory()
        } catch (cause) {
          throw Object.assign(new Error(String(cause?.message ?? cause)), { code: 'PICK_FAILED' })
        }
        if (!root) return null
        const response = await fetch(`${API}/root`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ root }),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok || !payload || payload.ok === false) {
          throw new Error(payload?.message ?? `HTTP ${response.status}`)
        }
        const state = store.get()
        const patch = { library: payload }
        if (state.scope !== 'all' && !payload.sources.some((source) => source.name === state.scope)) {
          patch.scope = 'all'
          writePersisted({ scope: 'all' })
        }
        store.set(patch)
        return payload.root
      }

      async function resetRoot() {
        const response = await fetch(`${API}/reset-root`, {
          method: 'POST',
          credentials: 'same-origin',
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok || !payload || payload.ok === false) {
          throw new Error(payload?.message ?? `HTTP ${response.status}`)
        }
        const state = store.get()
        const patch = { library: payload }
        if (state.scope !== 'all' && !payload.sources.some((source) => source.name === state.scope)) {
          patch.scope = 'all'
          writePersisted({ scope: 'all' })
        }
        store.set(patch)
      }

      const persisted = readPersisted() ?? {}
      const store = createStore({
        library: null,
        loading: true,
        error: null,
        scope: typeof persisted.scope === 'string' ? persisted.scope : 'all',
        mode: MODES.includes(persisted.mode) ? persisted.mode : 'sequential',
        currentId: typeof persisted.currentId === 'string' ? persisted.currentId : null,
        position: Number(persisted.position) || 0,
        duration: 0,
        playing: false,
        volume: typeof persisted.volume === 'number' ? Math.min(1, Math.max(0, persisted.volume)) : 1,
        muted: persisted.muted === true,
        favorites: new Set(Array.isArray(persisted.favorites) ? persisted.favorites : []),
        favoritesOnly: persisted.favoritesOnly === true,
        miniVisible: persisted.miniVisible !== false,
        search: '',
        panelOpen: false,
        sleepEndsAt: null,
        toast: null,
        nowHint: null,
      })

      const engine = createEngine(store)
      engine.setVolume(store.get().volume)
      engine.setMuted(store.get().muted)

      if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
        const disposeLocale = locale.register(NS, { zh, en })
        if (typeof disposeLocale === 'function' && typeof ctx.effect === 'function') ctx.effect(() => disposeLocale)
        translate = locale.bind(NS)
        if (typeof locale.subscribe === 'function') {
          const disposeSubscribe = locale.subscribe(() => store.set({}))
          if (typeof disposeSubscribe === 'function' && typeof ctx.effect === 'function') ctx.effect(() => disposeSubscribe)
        }
      }

      let inflight = null
      function reload(rescan) {
        if (inflight) return inflight
        store.set({ loading: true, error: null })
        const request = fetch(rescan ? `${API}/rescan` : `${API}/index`, {
          method: rescan ? 'POST' : 'GET',
          credentials: 'same-origin',
          headers: rescan ? { 'content-type': 'application/json' } : undefined,
          body: rescan ? '{}' : undefined,
        })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((payload) => {
            if (!payload || payload.ok === false) throw new Error(payload?.message ?? 'bad payload')
            const state = store.get()
            const patch = { library: payload, loading: false, error: null }
            if (state.scope !== 'all' && !payload.sources.some((source) => source.name === state.scope)) {
              patch.scope = 'all'
              writePersisted({ scope: 'all' })
            }
            const all = flatten(payload)
            const restored = state.currentId ? all.find((track) => track.id === state.currentId) ?? null : null
            if (state.currentId && !restored) {
              patch.currentId = null
              patch.position = 0
            } else if (restored && !engine.audio.src) {
              engine.prime(restored, state.position)
            }
            store.set(patch)
            return payload
          })
          .catch((cause) => {
            store.set({
              loading: false,
              error: interpolate(translate('error.load'), { message: String(cause?.message ?? cause) }),
            })
            return null
          })
          .finally(() => {
            inflight = null
          })
        inflight = request
        return request
      }

      const style = document.createElement('style')
      style.setAttribute('data-dsh-yunqi', '')
      style.textContent = CSS
      document.head.appendChild(style)

      const audio = engine.audio
      audio.style.display = 'none'
      document.body.appendChild(audio)

      void reload(false)

      if (typeof ctx.effect === 'function') {
        ctx.effect(() => () => {
          engine.dispose()
          audio.remove()
          style.remove()
        })
      }

      if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
        return
      }

      slots.inject('shell.overlay', () => {
        try {
          return slots.register(
            { name: 'shell.overlay', id: 'dsh-yunqi', order: 90 },
            () => h(Root, { engine, store, reload, setRoot, resetRoot }),
          )
        } catch {
          return () => {}
        }
      })

      // Window-scoped shortcuts only: the plugin cannot reach the Electron
      // global shortcut API, and claiming otherwise would be a lie.
      const onKeyDown = (event) => {
        if (!event.ctrlKey || !event.altKey || event.metaKey) return
        const target = event.target
        const tag = target && target.tagName ? target.tagName.toLowerCase() : ''
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return
        if (event.key === 'p' || event.key === 'P') {
          event.preventDefault()
          engine.toggle()
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          engine.next()
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          engine.prev()
        } else if (event.key === 'o' || event.key === 'O') {
          event.preventDefault()
          store.set({ panelOpen: !store.get().panelOpen })
        }
      }
      document.addEventListener('keydown', onKeyDown)
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => () => document.removeEventListener('keydown', onKeyDown))
      }
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace'],
      apply,
    }
  },
})
