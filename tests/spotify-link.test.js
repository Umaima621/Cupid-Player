const test = require('node:test');
const assert = require('node:assert/strict');

test('Spotify links retain their entity and reject incomplete URLs', async () => {
  const { spotifyLinkTrack } = await import('../src/spotify-link.js');
  const id = '4u7EnebtmKWzUH433cf5Qv';
  const track = spotifyLinkTrack(`https://open.spotify.com/track/${id}?si=example`);
  assert.equal(track.spotifyUrl, `https://open.spotify.com/track/${id}`);
  assert.equal(spotifyLinkTrack(`spotify:track:${id}`).id, track.id);
  assert.equal(spotifyLinkTrack('https://open.spotify.com/'), null);
});
