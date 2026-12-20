const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const audioTypes = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.wma': 'audio/x-ms-wma',
};

async function readAudio(filePath) {
  const data = await fs.promises.readFile(filePath);
  return {
    bytes: new Uint8Array(data),
    type: audioTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
  };
}

async function serveAudio(request) {
  const filePath = new URL(request.url).searchParams.get('path');
  if (!filePath) return new Response(null, { status: 400 });
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return new Response(null, { status: 404 });
    const headers = {
      'Content-Type': audioTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
    };
    const range = request.headers.get('range');
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2]) || !stat.size) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
      }
      if (match[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(Number(match[2]), end);
      } else {
        start = Math.max(0, stat.size - Number(match[2]));
      }
      if (start > end || start >= stat.size || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length'] = String(Math.max(0, end - start + 1));
    if (request.method === 'HEAD' || !stat.size) return new Response(null, { status, headers });
    const stream = fs.createReadStream(filePath, { start, end });
    return new Response(Readable.toWeb(stream), { status, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

module.exports = { serveAudio, readAudio };
