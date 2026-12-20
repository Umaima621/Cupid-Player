const { app, BrowserWindow, ipcMain, dialog, protocol, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { serveAudio, readAudio } = require('./audio-stream');

const isDev = !app.isPackaged;
let mainWindow;
let spotifyToken = { value: null, expires: 0 };

// Keep the existing library when switching between development and packaged builds.
const userDataPath = path.join(app.getPath('appData'), 'cupid-player');
fs.mkdirSync(userDataPath, { recursive: true });
app.setPath('userData', userDataPath);

function storePath() {
  return path.join(app.getPath('userData'), 'cupid-library.json');
}

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(storePath(), 'utf8'));
  } catch {
    return {
      tracks: [],
      playlists: [
        { id: 'favorites', name: 'Favorites', trackIds: [], createdAt: Date.now() },
      ],
      settings: {
        volume: 0.8,
        alwaysOnTop: false,
        theme: 'purple',
        spotifyClientId: '',
        spotifyClientSecret: '',
        shuffle: false,
        repeat: 'off',
      },
    };
  }
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(data, null, 2));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 300,
    height: 440,
    useContentSize: true,
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    title: 'cupid player',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setAlwaysOnTop(false);

  if (isDev) {
    mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

app.whenReady().then(() => {
  protocol.handle('media', serveAudio);

  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('win:minimize', () => mainWindow?.minimize());
ipcMain.on('win:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('win:close', () => mainWindow?.close());
ipcMain.on('win:alwaysOnTop', (_e, value) => mainWindow?.setAlwaysOnTop(Boolean(value)));

ipcMain.handle('store:get', () => readStore());
ipcMain.handle('store:save', (_e, data) => {
  writeStore(data);
  return true;
});

ipcMain.handle('media:url', (_e, filePath) => {
  if (!filePath) return '';
  return `media://track/?path=${encodeURIComponent(filePath)}`;
});
ipcMain.handle('media:read', (_e, filePath) => readAudio(filePath));

function spotifyEntity(value) {
  try {
    const uri = /^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$/.exec(value.trim());
    if (uri) return { type: uri[1], id: uri[2], url: `https://open.spotify.com/${uri[1]}/${uri[2]}` };
    const url = new URL(value.trim());
    if (url.hostname !== 'open.spotify.com' || url.protocol !== 'https:') return null;
    const match = url.pathname.match(/^\/(?:intl-[a-zA-Z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{22})\/?$/);
    if (!match) return null;
    return { type: match[1], id: match[2], url: `https://open.spotify.com/${match[1]}/${match[2]}` };
  } catch {
    return null;
  }
}

ipcMain.handle('spotify:import', async (_event, value) => {
  let entity = spotifyEntity(value);
  if (!entity) {
    try {
      const short = new URL(value.trim());
      if (short.protocol === 'https:' && short.hostname === 'spotify.link') {
        const response = await net.fetch(short.toString(), { signal: AbortSignal.timeout(10000) });
        entity = spotifyEntity(response.url);
        await response.body?.cancel();
      }
    } catch {
      return { error: 'Could not expand this short link. Try the full link from Spotify Share.' };
    }
  }
  if (!entity) return { error: 'Paste a complete Spotify track, album, or playlist link.' };
  let data = {};
  let warning = '';
  try {
    const response = await net.fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(entity.url)}`,
      { signal: AbortSignal.timeout(10000) });
    if (response.status === 404 || response.status === 400) {
      return { error: 'Spotify could not find that item. Check the shared link.' };
    }
    if (response.ok) data = await response.json();
    else warning = 'Link saved. Spotify artwork is temporarily unavailable.';
  } catch {
    warning = 'Link saved. Could not reach Spotify for artwork.';
  }
  const track = {
    id: `spotify-${entity.type}-${entity.id}`,
    path: entity.url,
    spotifyUrl: entity.url,
    spotifyType: entity.type,
    spotifyId: entity.id,
    title: data.title || `Spotify ${entity.type}`,
    artist: 'Spotify',
    album: '',
    duration: 0,
    artworkUrl: data.thumbnail_url || '',
    addedAt: Date.now(),
  };
  return { track, warning };
});

let spotifyWindow;
ipcMain.handle('spotify:play', (_event, value, full) => {
  const entity = spotifyEntity(value);
  if (!entity) return;
  if (full) return shell.openExternal(entity.url);
  if (spotifyWindow && !spotifyWindow.isDestroyed()) spotifyWindow.close();
  spotifyWindow = new BrowserWindow({
    width: 360,
    height: 260,
    parent: mainWindow,
    title: 'Spotify playback',
    autoHideMenuBar: true,
  });
  spotifyWindow.on('closed', () => { spotifyWindow = null; });
  spotifyWindow.loadURL(`https://open.spotify.com/embed/${entity.type}/${entity.id}`);
});

const AUDIO_EXT = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.wma', '.opus']);

async function parseTrack(filePath) {
  let meta = { title: path.basename(filePath, path.extname(filePath)), artist: 'Unknown', album: '', duration: 0 };
  let artworkUrl = '';
  try {
    const { parseFile } = await import('music-metadata');
    const info = await parseFile(filePath, { duration: true });
    meta = {
      title: info.common.title || meta.title,
      artist: info.common.artist || info.common.albumartist || 'Unknown',
      album: info.common.album || '',
      duration: info.format.duration || 0,
    };
    const picture = info.common.picture?.[0];
    if (picture?.data && picture.format?.startsWith('image/')) {
      artworkUrl = `data:${picture.format};base64,${Buffer.from(picture.data).toString('base64')}`;
    }
  } catch {
    // keep filename fallback
  }
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    path: filePath,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    duration: meta.duration,
    artworkUrl,
    addedAt: Date.now(),
  };
}

function walkAudio(dir, acc = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkAudio(full, acc);
    else if (AUDIO_EXT.has(path.extname(entry.name).toLowerCase())) acc.push(full);
  }
  return acc;
}

ipcMain.handle('library:pick-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add songs',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: [...AUDIO_EXT].map((e) => e.slice(1)) }],
  });
  if (result.canceled) return [];
  const tracks = [];
  for (const file of result.filePaths) tracks.push(await parseTrack(file));
  return tracks;
});

ipcMain.handle('library:pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import folder',
    properties: ['openDirectory'],
  });
  if (result.canceled) return [];
  const files = walkAudio(result.filePaths[0]);
  const tracks = [];
  for (const file of files.slice(0, 400)) tracks.push(await parseTrack(file));
  return tracks;
});

async function getSpotifyToken(clientId, clientSecret) {
  if (!clientId || !clientSecret) return null;
  if (spotifyToken.value && Date.now() < spotifyToken.expires) return spotifyToken.value;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) return null;
  const data = await res.json();
  spotifyToken = { value: data.access_token, expires: Date.now() + (data.expires_in - 30) * 1000 };
  return spotifyToken.value;
}

async function searchSpotify(title, artist, clientId, clientSecret) {
  const token = await getSpotifyToken(clientId, clientSecret);
  if (!token) return '';
  const q = encodeURIComponent(`track:${title} artist:${artist}`);
  const res = await fetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return '';
  const data = await res.json();
  return data.tracks?.items?.[0]?.album?.images?.[0]?.url || '';
}

async function searchDeezer(title, artist) {
  const q = encodeURIComponent(`${artist} ${title}`);
  const res = await fetch(`https://api.deezer.com/search?q=${q}&limit=1`);
  if (!res.ok) return '';
  const data = await res.json();
  const cover = data.data?.[0]?.album?.cover_xl || data.data?.[0]?.album?.cover_big;
  return cover || '';
}

async function searchItunes(title, artist) {
  const q = encodeURIComponent(`${artist} ${title}`);
  const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=1`);
  if (!res.ok) return '';
  const data = await res.json();
  const art = data.results?.[0]?.artworkUrl100;
  return art ? art.replace('100x100bb', '600x600bb') : '';
}

ipcMain.handle('art:fetch', async (_e, { title, artist, album, clientId, clientSecret }) => {
  const queries = [
    [title, artist],
    [title, ''],
    [album, artist],
  ];
  for (const [t, a] of queries) {
    if (!t) continue;
    try {
      const spotify = await searchSpotify(t, a, clientId, clientSecret);
      if (spotify) return spotify;
    } catch {
      /* continue */
    }
    try {
      const deezer = await searchDeezer(t, a);
      if (deezer) return deezer;
    } catch {
      /* continue */
    }
    try {
      const itunes = await searchItunes(t, a);
      if (itunes) return itunes;
    } catch {
      /* continue */
    }
  }
  return '';
});
