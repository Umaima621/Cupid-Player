const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { serveAudio, readAudio } = require('../electron/audio-stream');

test('local audio supports full playback and seeking ranges', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cupid-audio-test-'));
  const file = path.join(dir, 'song.mp3');
  const bytes = Buffer.from('0123456789');
  await fs.writeFile(file, bytes);
  const url = `media://track/?path=${encodeURIComponent(file)}`;
  try {
    const buffered = await readAudio(file);
    assert.equal(buffered.type, 'audio/mpeg');
    assert.deepEqual(Buffer.from(buffered.bytes), bytes);

    const full = await serveAudio(new Request(url));
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);

    const part = await serveAudio(new Request(url, { headers: { Range: 'bytes=4-7' } }));
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 4-7/10');
    assert.equal(await part.text(), '4567');

    const suffix = await serveAudio(new Request(url, { headers: { Range: 'bytes=-3' } }));
    assert.equal(await suffix.text(), '789');

    const invalid = await serveAudio(new Request(url, { headers: { Range: 'bytes=12-' } }));
    assert.equal(invalid.status, 416);
  } finally {
    await fs.unlink(file);
    await fs.rmdir(dir);
  }
});
