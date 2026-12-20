# Cupid Player

Cupid Player is a compact Windows desktop music player with a lavender theme and customizable controls.

## Features

- Play local audio files and import folders
- Seek, adjust volume, shuffle, and repeat
- Create playlists and save favorites
- Add Spotify links with artwork when available
- Choose a custom frame image and switch themes
- Show or hide the progress bar, waveform, and volume controls
- Save your library and preferences locally

Spotify links open Spotify for full playback. Artwork requires an internet connection.

## Using the Windows app

1. Download the Windows ZIP from GitHub Releases.
2. Extract the entire ZIP.
3. Open `Cupid Player.exe` from the extracted folder.
4. Click **+ Songs** to add music.

Keep the extracted files together so the app can run.

## Run from source

Install Node.js and npm, then open a terminal in the project folder.

```powershell
npm install
npm run dev
```

## Build for Windows

```powershell
npm run build
```

The build is written to the `release` folder.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play or pause |
| Left / Right | Previous or next song |
| Up / Down | Adjust volume |
| M | Mute or unmute |

## Project structure

```text
src/        React interface and playback helpers
electron/   Desktop app and file handling
tests/      Automated checks
```
