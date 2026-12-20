export function spotifyLinkTrack(value) {
  const input = value.trim();
  const uri = /^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$/.exec(input);
  let match = uri;
  if (!match) {
    try {
      const url = new URL(input);
      if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return null;
      match = /^\/(?:intl-[a-zA-Z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{22})\/?$/.exec(url.pathname);
    } catch {
      return null;
    }
  }
  if (!match) return null;
  const [, type, id] = match;
  const url = `https://open.spotify.com/${type}/${id}`;
  return {
    id: `spotify-${type}-${id}`, path: url, spotifyUrl: url,
    spotifyType: type, spotifyId: id, title: `Spotify ${type}`,
    artist: 'Spotify', album: '', duration: 0, artworkUrl: '', addedAt: Date.now(),
  };
}
