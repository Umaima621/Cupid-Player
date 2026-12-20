import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decodeToWav } from './audio-pcm';
import { spotifyLinkTrack } from './spotify-link';

const api = window.cupid;
const isElectron = Boolean(api);

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function PlayerIcon({ name }) {
  const paths = {
    play: 'M7 4l13 8-13 8z',
    pause: 'M6 4h4v16H6z M14 4h4v16h-4z',
    previous: 'M5 5h2v14H5z M19 5L8 12l11 7z',
    next: 'M17 5h2v14h-2z M5 5l11 7-11 7z',
    volume: 'M3 9h4l5-4v14l-5-4H3z M15 8a5 5 0 010 8 M18 5a9 9 0 010 14',
    muted: 'M3 9h4l5-4v14l-5-4H3z M16 9l5 6 M21 9l-5 6',
  };
  const speaker = name === 'volume' || name === 'muted';
  return <svg className="player-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} fill={speaker ? 'none' : 'currentColor'} stroke={speaker ? 'currentColor' : 'none'}
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function Bow() {
  return (
    <svg className="bow" width="70" height="34" viewBox="0 0 70 34" fill="none">
      <path d="M3 11h23v13H3l5-6.5L3 11Zm64 0H44v13h23l-5-6.5L67 11Z" fill="var(--accent)" stroke="var(--ink)" strokeWidth="2" />
      <path d="M10 18c0-10 12-16 22-8 2 1.5 3 3 3 5 0-2 1-3.5 3-5 10-8 22-2 22 8 0 8-8 12-16 10l-9 6-9-6C18 30 10 26 10 18Z" fill="var(--accent)" stroke="var(--ink)" strokeWidth="2.2" />
      <ellipse cx="35" cy="16" rx="7" ry="8" fill="#fff6fa" stroke="var(--ink)" strokeWidth="2" />
    </svg>
  );
}

function Drip() {
  const edge = 'C397 12 391 15 385 18 C379 21 384 35 377 37 C368 39 370 22 361 22 C350 22 357 48 350 64 C345 76 329 74 328 59 C327 46 334 30 319 24 C307 19 304 34 293 34 C282 35 279 23 268 22 C256 20 254 37 245 37 C235 38 236 24 225 23 C215 21 214 29 207 29 C200 29 198 21 188 22 C176 22 177 46 168 49 C156 51 158 29 147 24 C136 19 134 33 123 32 C113 31 115 23 105 23 C95 23 96 36 86 36 C77 36 76 24 67 25 C56 26 62 52 55 66 C49 78 34 75 34 60 C34 46 41 29 28 24 C20 20 17 26 10 21 C4 17 1 9 0 0';
  return (
    <svg className="drip" viewBox="0 0 400 96" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 0H400 ${edge} Z`} fill="var(--drip)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
      <path d={`M400 0 ${edge}`} fill="none" stroke="var(--accent)" strokeWidth="2.2"
        strokeLinecap="round" transform="translate(0 -3)" />
      <g fill="var(--accent)">
        <path d="M82 7l2 5 5 2-5 2-2 5-2-5-5-2 5-2z M304 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        <circle cx="99" cy="12" r="1.5" /><circle cx="130" cy="15" r="1" />
        <circle cx="286" cy="13" r="1.4" /><circle cx="366" cy="12" r="1" />
      </g>
      <g fill="var(--drip)" stroke="var(--ink)" strokeWidth="1.8">
        <path d="M76 77c-1 5-4 9-4 13 0 5 8 5 8 0 0-4-3-8-4-13z" />
        <path d="M218 67c-1 3-3 6-3 9a3 3 0 006 0c0-3-2-6-3-9z" />
        <path d="M315 78c-1 5-4 9-4 13 0 5 8 5 8 0 0-4-3-8-4-13z" />
      </g>
      <g fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
        <path d="M39 59c0 5 2 8 5 9 M333 58c0 5 2 8 5 9 M74 89l1 2 M313 90l1 2" />
      </g>
    </svg>
  );
}

export default function App() {
  const audioRef = useRef(null);
  const persistTimer = useRef(null);
  const loadedId = useRef(null);
  const scrubbing = useRef(false);
  const pendingSeek = useRef(false);
  const audioBytes = useRef(null);
  const convertedUrl = useRef('');

  const [ready, setReady] = useState(!isElectron);
  const [theme, setTheme] = useState('purple');
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([
    { id: 'favorites', name: 'Favorites', trackIds: [], createdAt: Date.now() },
  ]);
  const [settings, setSettings] = useState({
    volume: 0.8,
    alwaysOnTop: false,
    theme: 'purple',
    spotifyClientId: '',
    spotifyClientSecret: '',
    shuffle: false,
    repeat: 'off',
    showProgress: true,
    showWaveform: true,
    showVolume: true,
  });
  const [queueIds, setQueueIds] = useState([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaReady, setMediaReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [panel, setPanel] = useState(null);
  const [query, setQuery] = useState('');
  const [newPlaylist, setNewPlaylist] = useState('');
  const [activePlaylist, setActivePlaylist] = useState('library');
  const [src, setSrc] = useState('');
  const [fetchingArt, setFetchingArt] = useState(false);
  const [spotifyLink, setSpotifyLink] = useState('');
  const [notice, setNotice] = useState('');
  const [importing, setImporting] = useState(false);

  const current = tracks.find((t) => t.id === queueIds[index]) || null;
  const favorites = playlists.find((p) => p.id === 'favorites');
  const liked = Boolean(current && favorites?.trackIds.includes(current.id));

  const persist = useCallback((next) => {
    if (!isElectron) return;
    clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      api.saveState(next);
    }, 250);
  }, []);

  useEffect(() => {
    if (ready) persist({ tracks, playlists, settings: { ...settings, theme } });
  }, [ready, tracks, playlists, settings, theme, persist]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!isElectron) {
      setReady(true);
      return;
    }
    api.getState().then((state) => {
      setTracks(state.tracks || []);
      setPlaylists(state.playlists?.length ? state.playlists : playlists);
      const s = { ...settings, ...(state.settings || {}) };
      if (!s.compactWindowVersion) {
        s.alwaysOnTop = false;
        s.theme = 'purple';
        s.compactWindowVersion = 1;
      }
      setSettings(s);
      setTheme(s.theme || 'purple');
      setQueueIds((state.tracks || []).map((t) => t.id));
      api.setAlwaysOnTop(Boolean(s.alwaysOnTop));
      setReady(true);
    });
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : settings.volume;
  }, [settings.volume, muted]);

  const fetchArtwork = useCallback(
    async (track) => {
      if (!track || track.artworkUrl) return;
      setFetchingArt(true);
      try {
        let url = '';
        if (isElectron) {
          url = await api.fetchArt({
            title: track.title,
            artist: track.artist,
            album: track.album,
            clientId: settings.spotifyClientId,
            clientSecret: settings.spotifyClientSecret,
          });
        } else {
          const q = encodeURIComponent(`${track.artist} ${track.title}`);
          const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=1`);
          const data = await res.json();
          url = data.results?.[0]?.artworkUrl100?.replace('100x100bb', '600x600bb') || '';
        }
        if (url) {
          setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, artworkUrl: url } : t)));
        }
      } finally {
        setFetchingArt(false);
      }
    },
    [settings.spotifyClientId, settings.spotifyClientSecret]
  );

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';
    loadedId.current = null;
    audioBytes.current = null;
    scrubbing.current = false;
    pendingSeek.current = false;
    audioRef.current?.pause();
    setProgress(0);
    setMediaReady(false);
    setDuration(Number.isFinite(current?.duration) ? current.duration : 0);
    setSrc('');
    if (!current || current.spotifyUrl) {
      if (current?.spotifyUrl) setPlaying(false);
      return () => { cancelled = true; };
    }
    const load = async () => {
      try {
        let url = current.objectUrl;
        if (isElectron && api.readAudio) {
          const { bytes, type } = await api.readAudio(current.path);
          if (cancelled) return;
          if (type === 'audio/mpeg') audioBytes.current = bytes;
          objectUrl = URL.createObjectURL(new Blob([bytes], { type }));
          url = objectUrl;
        } else if (isElectron) {
          url = await api.mediaUrl(current.path);
        }
        if (!cancelled) {
          loadedId.current = current.id;
          setSrc(url || '');
        }
        if (!current.artworkUrl) fetchArtwork(current).catch(() => {});
      } catch {
        if (!cancelled) { setPlaying(false); setNotice('Could not load this audio file.'); }
      }
    };
    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (convertedUrl.current) {
        URL.revokeObjectURL(convertedUrl.current);
        convertedUrl.current = '';
      }
    };
  }, [current?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src || current?.spotifyUrl || loadedId.current !== current?.id) return;
    if (playing) audio.play().catch((error) => {
      if (error.name !== 'AbortError') {
        setPlaying(false);
        setNotice('Could not play this file. Check that it still exists and uses a supported format.');
      }
    });
    else audio.pause();
  }, [src, playing, current?.id]);

  const playTrackAt = useCallback(
    (i) => {
      setIndex(i);
      setPlaying(true);
    },
    []
  );

  const playTrackId = useCallback(
    (id, list = queueIds) => {
      const i = list.indexOf(id);
      if (i >= 0) {
        setQueueIds(list);
        setPanel(null);
        const track = tracks.find((t) => t.id === id);
        if (track?.spotifyUrl) {
          setIndex(i);
          setPlaying(false);
          api?.playSpotify(track.spotifyUrl, true).catch(() => setNotice('Could not open Spotify.'));
        } else playTrackAt(i);
      }
    },
    [queueIds, playTrackAt, tracks]
  );

  const importSpotify = async () => {
    if (!spotifyLink.trim()) return;
    if (!api) { setNotice('Spotify import is available in the desktop app.'); return; }
    setImporting(true);
    setNotice('');
    try {
      const result = await api.importSpotify(spotifyLink);
      if (result.error) { setNotice(result.error); return; }
      const track = result.track || (result.id ? result : null);
      const warning = result.warning;
      if (!track) { setNotice('Spotify returned an unexpected response. Restart the desktop app and try again.'); return; }
      if (!tracks.some((t) => t.id === track.id)) {
        setTracks((list) => [...list, track]);
        setQueueIds((list) => [...list, track.id]);
      } else if (track.artworkUrl) {
        setTracks((list) => list.map((t) => t.id === track.id ? { ...t, ...track } : t));
      }
      setSpotifyLink('');
      setNotice(warning || 'Spotify link added to your library.');
    } catch {
      const fallback = spotifyLinkTrack(spotifyLink);
      if (fallback) {
        if (!tracks.some((t) => t.id === fallback.id)) {
          setTracks((list) => [...list, fallback]);
          setQueueIds((list) => [...list, fallback.id]);
        }
        setSpotifyLink('');
        setNotice('Link saved. Spotify artwork could not be loaded. Retry when connected.');
      } else {
        setNotice('Paste a complete Spotify track, album, or playlist link.');
      }
    } finally {
      setImporting(false);
    }
  };

  const next = useCallback(
    (fromEnded = false) => {
      if (!queueIds.length) return;
      if (settings.repeat === 'one' && fromEnded) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          audio.play().catch(() => setPlaying(false));
        }
        return;
      }
      if (queueIds.length === 1 && (settings.repeat === 'all' || settings.shuffle)) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          audio.play().catch(() => setPlaying(false));
        }
        return;
      }
      if (settings.shuffle) {
        let n = Math.floor(Math.random() * queueIds.length);
        if (queueIds.length > 1 && n === index) n = (n + 1) % queueIds.length;
        playTrackAt(n);
        return;
      }
      if (index + 1 < queueIds.length) playTrackAt(index + 1);
      else if (settings.repeat === 'all') playTrackAt(0);
      else setPlaying(false);
    },
    [queueIds, index, settings.repeat, settings.shuffle, playTrackAt]
  );

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (!queueIds.length) return;
    playTrackAt(index === 0 ? queueIds.length - 1 : index - 1);
  }, [index, queueIds, playTrackAt]);

  const togglePlay = useCallback(async () => {
    if (!current) {
      setPanel('library');
      return;
    }
    if (current.spotifyUrl) {
      api?.playSpotify(current.spotifyUrl, true).catch(() => setNotice('Could not open Spotify.'));
      return;
    }
    const audio = audioRef.current;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setPlaying(true);
    }
  }, [current, playing]);

  const addTracks = useCallback(
    (incoming, playlistId) => {
      if (!incoming?.length) return;
      const byPath = new Map(tracks.map((t) => [t.path, t]));
      const fresh = [];
      const ids = [];
      for (const track of incoming) {
        if (!byPath.has(track.path)) {
          byPath.set(track.path, track);
          fresh.push(track);
        }
        ids.push(byPath.get(track.path).id);
      }
      setTracks((prev) => [...prev, ...fresh]);
      setQueueIds((q) => q.length ? [...q, ...fresh.map((t) => t.id)] : [...byPath.values()].map((t) => t.id));
      if (playlistId) setPlaylists((ps) => ps.map((p) => p.id === playlistId
        ? { ...p, trackIds: [...new Set([...p.trackIds, ...ids])] } : p));
    },
    [tracks]
  );

  const importFiles = async (playlistId) => {
    if (isElectron) {
      const files = await api.pickFiles();
      addTracks(files, playlistId);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.multiple = true;
    input.onchange = () => {
      const files = [...input.files].map((file) => ({
        id: uid(),
        path: file.name,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: 'Unknown',
        album: '',
        duration: 0,
        artworkUrl: '',
        objectUrl: URL.createObjectURL(file),
        addedAt: Date.now(),
      }));
      addTracks(files, playlistId);
    };
    input.click();
  };

  const importFolder = async () => {
    if (!isElectron) return importFiles();
    const files = await api.pickFolder();
    addTracks(files);
  };

  const createPlaylist = () => {
    const name = newPlaylist.trim();
    if (!name) return;
    const p = { id: uid(), name, trackIds: [], createdAt: Date.now() };
    setPlaylists((prev) => [...prev, p]);
    setNewPlaylist('');
    setActivePlaylist(p.id);
  };

  const deletePlaylist = (id) => {
    if (id === 'favorites') return;
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (activePlaylist === id) setActivePlaylist('library');
  };

  const toggleFavorite = (trackId) => {
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== 'favorites') return p;
        const has = p.trackIds.includes(trackId);
        return { ...p, trackIds: has ? p.trackIds.filter((id) => id !== trackId) : [...p.trackIds, trackId] };
      })
    );
  };

  const addToPlaylist = (playlistId, trackId) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId && !p.trackIds.includes(trackId)
          ? { ...p, trackIds: [...p.trackIds, trackId] }
          : p
      )
    );
  };

  const removeFromPlaylist = (playlistId, trackId) => {
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) } : p))
    );
  };

  const removeTrack = (trackId) => {
    const remaining = queueIds.filter((id) => id !== trackId);
    const currentId = queueIds[index];
    if (currentId === trackId) setPlaying(false);
    setIndex(Math.max(0, remaining.indexOf(currentId)));
    setQueueIds(remaining);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setPlaylists((prev) => prev.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => id !== trackId) })));
  };

  const visibleTracks = useMemo(() => {
    let list = tracks;
    if (activePlaylist !== 'library') {
      const p = playlists.find((x) => x.id === activePlaylist);
      list = (p?.trackIds || []).map((id) => tracks.find((t) => t.id === id)).filter(Boolean);
    }
    if (!query.trim()) return list;
    const q = query.toLowerCase();
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [tracks, playlists, activePlaylist, query]);

  const playPlaylist = (playlist) => {
    const ids = playlist.trackIds.filter((id) => tracks.some((t) => t.id === id));
    if (!ids.length) return;
    playTrackId(ids[0], ids);
    setPanel(null);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      }
      if (e.code === 'ArrowRight') next();
      if (e.code === 'ArrowLeft') prev();
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        setSettings((s) => ({ ...s, volume: Math.min(1, s.volume + 0.05) }));
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        setSettings((s) => ({ ...s, volume: Math.max(0, s.volume - 0.05) }));
      }
      if (e.key === 'm') setMuted((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, next, prev]);

  if (!ready) return null;

  const fill = duration ? (progress / duration) * 100 : 0;

  const seekTo = (value) => {
    const audio = audioRef.current;
    const length = Number.isFinite(duration) && duration > 0 ? duration : audio?.duration;
    if (!audio || !src || !Number.isFinite(length) || length <= 0 || !Number.isFinite(value)) return;
    const time = Math.max(0, Math.min(value, length));
    try {
      pendingSeek.current = true;
      audio.currentTime = time;
      setProgress(time);
      if (!audio.seeking) pendingSeek.current = false;
      audio.play().then(() => setPlaying(true)).catch((error) => {
        if (error.name !== 'AbortError') {
          setPlaying(false);
          setNotice('Could not resume playback at that position.');
        }
      });
    } catch {
      pendingSeek.current = false;
      setNotice('This audio file cannot be seeked.');
    }
  };

  const handleAudioMetadata = async (audio) => {
    const browserLength = audio.duration;
    const fileLength = current?.duration;
    const hasFileLength = Number.isFinite(fileLength) && fileLength > 0;
    const bytes = audioBytes.current;
    if (!convertedUrl.current && bytes && hasFileLength &&
        (!Number.isFinite(browserLength) || Math.abs(browserLength - fileLength) > 1)) {
      const trackId = loadedId.current;
      audio.pause();
      setMediaReady(false);
      setDuration(fileLength);
      try {
        const decoded = await decodeToWav(bytes);
        if (loadedId.current !== trackId) return;
        convertedUrl.current = URL.createObjectURL(decoded.blob);
        setDuration(decoded.duration);
        setSrc(convertedUrl.current);
      } catch {
        if (loadedId.current !== trackId) return;
        setDuration(Number.isFinite(browserLength) ? browserLength : fileLength);
        setMediaReady(true);
        if (!audio.paused || playing) audio.play().catch(() => setPlaying(false));
        setNotice('Could not normalize this MP3 timeline. Seeking may be approximate.');
      }
      return;
    }
    if (!convertedUrl.current && hasFileLength) setDuration(fileLength);
    else if (Number.isFinite(browserLength) && browserLength > 0) setDuration(browserLength);
    setMediaReady(true);
  };

  return (
    <div className="app-shell">
      <audio
        ref={audioRef}
        src={src || undefined}
        onTimeUpdate={(e) => {
          if (!scrubbing.current && !pendingSeek.current) setProgress(e.currentTarget.currentTime);
        }}
        onSeeked={(e) => {
          pendingSeek.current = false;
          if (!scrubbing.current) setProgress(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => handleAudioMetadata(e.currentTarget)}
        onError={() => {
          if (src) {
            setPlaying(false);
            setNotice('This file could not be decoded. Try an MP3, WAV, or M4A file.');
          }
        }}
        onEnded={() => next(true)}
        onPlay={() => setPlaying(true)}
      />
      <div className="player">
        <Bow />
        <div className="titlebar">
          <div className="title">
            music player <span className="sparkle">✦</span>
          </div>
          <div className="win-btns">
            <button type="button" title="Settings" onClick={() => setPanel(panel === 'settings' ? null : 'settings')}>
              ⚙
            </button>
            <button type="button" title="Minimize" onClick={() => api?.minimize()}>
              –
            </button>
            <button type="button" className="add-songs" title="Add songs and open library" onClick={() => { setNotice(''); setPanel(panel === 'library' ? null : 'library'); }}>
              + Songs
            </button>
            <button type="button" className="close" title="Close" onClick={() => api?.close()}>
              ×
            </button>
          </div>
        </div>

        <div className="art-wrap">
          <span className="corner-heart tl">♡</span>
          <span className="corner-heart tr">♡</span>
          <span className="corner-heart bl">♡</span>
          <span className="corner-heart br">♡</span>
          <div className="lace">
            {settings.frameImage || current?.artworkUrl ? (
              <img src={settings.frameImage || current.artworkUrl} alt="Frame artwork" />
            ) : (
              <div className="empty">
                <button className="empty-action" type="button" onClick={() => setPanel('library')}>
                  {fetchingArt ? 'finding cover art…' : current ? 'no cover yet' : 'add songs'}
                </button>
              </div>
            )}
            {current && (
              <div className="art-caption">
                <span>{current.title} · {current.artist}</span>
                <button className="tiny" type="button" title="Favorite" onClick={() => toggleFavorite(current.id)}>{liked ? '♥' : '♡'}</button>
              </div>
            )}
          </div>
        </div>

        <div className="play-panel">
        {settings.showProgress && <div className="seek-row">
          <input
            className="star-slider"
            type="range"
            aria-label="Playback position"
            disabled={!mediaReady || !duration || Boolean(current?.spotifyUrl)}
            min="0"
            max={duration || 0}
            step="0.1"
            value={progress}
            style={{ '--fill': `${fill}%` }}
            onPointerDown={() => {
              scrubbing.current = true;
            }}
            onPointerUp={(e) => {
              if (!scrubbing.current) return;
              scrubbing.current = false;
              seekTo(Number(e.currentTarget.value));
            }}
            onPointerCancel={() => { scrubbing.current = false; }}
            onLostPointerCapture={(e) => {
              if (scrubbing.current) {
                scrubbing.current = false;
                seekTo(Number(e.currentTarget.value));
              }
            }}
            onChange={(e) => {
              const v = Number(e.target.value);
              setProgress(v);
              if (!scrubbing.current) seekTo(v);
            }}
          />
          <div className="times">
            <span>{formatTime(progress)}</span>
            <span>{formatTime(duration || current?.duration)}</span>
          </div>
        </div>}

        <div className="controls">
          <button className="ctrl" type="button" title="Previous" onClick={prev}>
            <PlayerIcon name="previous" />
          </button>
          <button className="ctrl main" type="button" title={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
            <PlayerIcon name={playing ? 'pause' : 'play'} />
          </button>
          <button className="ctrl" type="button" title="Next" onClick={() => next(false)}>
            <PlayerIcon name="next" />
          </button>
        </div>

        {settings.showWaveform && <div className={`wave-card ${playing ? 'is-playing' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 200 36" preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: 40 }, (_, i) => {
              const h = 3 + 29 * Math.exp(-Math.pow((i - 21) / 8, 2)) * (0.72 + 0.28 * Math.cos(i * 2.1));
              return <rect key={i} x={i * 5 + 1} y={(36 - h) / 2} width="2.7" height={h} rx="1.2" />;
            })}
          </svg>
        </div>}

        {settings.showVolume && <div className="vol-row">
          <button className="mute-button" type="button" onClick={() => setMuted((m) => !m)} title={muted ? 'Unmute' : 'Mute'} aria-label={muted ? 'Unmute' : 'Mute'}>
            <PlayerIcon name={muted || settings.volume === 0 ? 'muted' : 'volume'} />
          </button>
          <input
            className="star-slider"
            type="range"
            aria-label="Volume"
            min="0"
            max="1"
            step="0.01"
            value={muted ? 0 : settings.volume}
            style={{ '--fill': `${(muted ? 0 : settings.volume) * 100}%` }}
            onChange={(e) => {
              setMuted(false);
              setSettings((s) => ({ ...s, volume: Number(e.target.value) }));
            }}
          />
        </div>}

        </div>
        <Drip />
        {notice && !panel && (
          <button className="notice-toast" type="button" onClick={() => setNotice('')}>{notice} ×</button>
        )}

        {panel === 'library' && (
          <div className="panel-overlay">
            <div className="panel-head">
              <span>Song library</span>
              <button className="tiny" type="button" onClick={() => setPanel(null)}>
                ✕
              </button>
            </div>
            <div className="panel-body">
              <div className="form-row">
                <button type="button" onClick={() => importFiles()}>
                  Add song files
                </button>
                <button type="button" onClick={importFolder}>
                  Add folder
                </button>
              </div>
              <input className="search" placeholder="Search songs…" value={query} onChange={(e) => setQuery(e.target.value)} />
              <form className="spotify-form" onSubmit={(e) => { e.preventDefault(); importSpotify(); }}>
                <input className="search" placeholder="Spotify link" value={spotifyLink} onChange={(e) => setSpotifyLink(e.target.value)} />
                <button className="primary" disabled={importing}>{importing ? 'Adding…' : 'Add Spotify link'}</button>
              </form>
              {notice && <p className="notice" role="status">{notice}</p>}
              <select
                className="search"
                value={activePlaylist}
                onChange={(e) => setActivePlaylist(e.target.value)}
              >
                <option value="library">All songs</option>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {!visibleTracks.length && <div className="empty-list">No songs yet. Add files from your PC.</div>}
              {visibleTracks.map((t) => (
                <div key={t.id} className={`track ${current?.id === t.id ? 'current' : ''}`}>
                  {t.artworkUrl ? <img src={t.artworkUrl} alt="" /> : <div className="mini-art" />}
                  <div className="t" onClick={() => playTrackId(t.id, visibleTracks.map((x) => x.id))}>
                    <b>{t.title}</b>
                    <span>
                      {t.artist} · {formatTime(t.duration)}
                    </span>
                  </div>
                  <button className="tiny" type="button" title="Favorite" onClick={() => toggleFavorite(t.id)}>
                    {favorites?.trackIds.includes(t.id) ? '♥' : '♡'}
                  </button>
                  {t.spotifyUrl && <button className="tiny" type="button" title="Spotify player" onClick={() => api?.playSpotify(t.spotifyUrl)}>♫</button>}
                  <select
                    title="Add to playlist"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) addToPlaylist(e.target.value, t.id);
                      e.target.value = '';
                    }}
                    style={{ maxWidth: 90, fontSize: 11 }}
                  >
                    <option value="">+ list</option>
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button className="tiny" type="button" title="Remove" onClick={() => removeTrack(t.id)}>
                    🗑
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {panel === 'playlists' && (
          <div className="panel-overlay">
            <div className="panel-head">
              <span>playlists</span>
              <button className="tiny" type="button" onClick={() => setPanel(null)}>
                ✕
              </button>
            </div>
            <div className="panel-body">
              <div className="form-row">
                <input
                  placeholder="new playlist name"
                  value={newPlaylist}
                  onChange={(e) => setNewPlaylist(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createPlaylist()}
                />
                <button type="button" onClick={createPlaylist}>
                  create
                </button>
              </div>
              {playlists.map((p) => (
                <div key={p.id} className="playlist-row">
                  <div className="t" style={{ flex: 1 }} onClick={() => playPlaylist(p)}>
                    <b>{p.name}</b>
                    <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{p.trackIds.length} songs · click to play</span>
                  </div>
                  <button
                    className="tiny"
                    type="button"
                    onClick={() => {
                      setActivePlaylist(p.id);
                      setPanel('library');
                    }}
                  >
                    ✎
                  </button>
                  {p.id !== 'favorites' && (
                    <button className="tiny" type="button" onClick={() => deletePlaylist(p.id)}>
                      🗑
                    </button>
                  )}
                </div>
              ))}
              {activePlaylist !== 'library' && (
                <div style={{ marginTop: 12 }}>
                  <button className="primary" type="button" onClick={() => importFiles(activePlaylist)}>
                    add songs to this playlist
                  </button>
                  {(playlists.find((p) => p.id === activePlaylist)?.trackIds || []).map((id) => {
                    const t = tracks.find((x) => x.id === id);
                    if (!t) return null;
                    return (
                      <div key={id} className="track">
                        <div className="t" onClick={() => playTrackId(id)}>
                          <b>{t.title}</b>
                          <span>{t.artist}</span>
                        </div>
                        <button className="tiny" type="button" onClick={() => removeFromPlaylist(activePlaylist, id)}>
                          –
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {panel === 'settings' && (
          <div className="panel-overlay">
            <div className="panel-head">
              <span>settings</span>
              <button className="tiny" type="button" onClick={() => setPanel(null)}>
                ✕
              </button>
            </div>
            <div className="panel-body settings">
              <label>theme</label>
              <div className="form-row">
                <button type="button" className={theme === 'pink' ? 'primary' : 'chip'} onClick={() => { setTheme('pink'); setSettings((s) => ({ ...s, theme: 'pink' })); }}>
                  pink cupid
                </button>
                <button type="button" className={theme === 'purple' ? 'primary' : 'chip'} onClick={() => { setTheme('purple'); setSettings((s) => ({ ...s, theme: 'purple' })); }}>
                  lavender
                </button>
              </div>
              <div className="toggle">
                <input
                  type="checkbox"
                  checked={settings.alwaysOnTop}
                  onChange={(e) => {
                    const value = e.target.checked;
                    setSettings((s) => ({ ...s, alwaysOnTop: value }));
                    api?.setAlwaysOnTop(value);
                  }}
                />
                always on top
              </div>
              <label>Player controls</label>
              {[
                ['showProgress', 'Progress bar'],
                ['showWaveform', 'Waveform'],
                ['showVolume', 'Volume control'],
              ].map(([key, label]) => (
                <label className="toggle" key={key}>
                  <input type="checkbox" checked={settings[key] !== false}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSettings((s) => ({ ...s, [key]: checked }));
                    }} />
                  {label}
                </label>
              ))}
              <label>Frame image</label>
              <input type="file" accept="image/*" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setSettings((s) => ({ ...s, frameImage: reader.result }));
                reader.readAsDataURL(file);
              }} />
              {settings.frameImage && <button className="chip" type="button" onClick={() => setSettings((s) => ({ ...s, frameImage: '' }))}>Clear image</button>}
              <div className="form-row">
                <button type="button" onClick={() => setSettings((s) => ({ ...s, shuffle: !s.shuffle }))}>Shuffle {settings.shuffle ? 'on' : 'off'}</button>
                <button type="button" onClick={() => setSettings((s) => ({ ...s, repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }))}>Repeat {settings.repeat}</button>
              </div>
              <button className="primary" type="button" onClick={() => setPanel('playlists')}>Playlists</button>
              <label>Spotify Client ID</label>
              <input
                type="text"
                value={settings.spotifyClientId}
                onChange={(e) => setSettings((s) => ({ ...s, spotifyClientId: e.target.value.trim() }))}
                placeholder="from developer.spotify.com"
              />
              <label>Spotify Client Secret</label>
              <input
                type="password"
                value={settings.spotifyClientSecret}
                onChange={(e) => setSettings((s) => ({ ...s, spotifyClientSecret: e.target.value.trim() }))}
                placeholder="kept on this PC only"
              />
              <p>
                Covers try Spotify first when keys are set, then Deezer and iTunes so every song still gets art. Create an app at developer.spotify.com — no login required, Client Credentials is enough.
              </p>
              <p>Shortcuts: Space play/pause · ← → skip · ↑ ↓ volume · M mute</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
