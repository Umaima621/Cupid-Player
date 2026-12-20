// Decode files whose browser-reported duration disagrees with their metadata.
// PCM has an explicit sample count, which also gives the seek bar a stable timeline.
export async function decodeToWav(bytes) {
  const context = new AudioContext();
  try {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const audio = await context.decodeAudioData(copy);
    const channels = audio.numberOfChannels;
    const frames = audio.length;
    const sampleRate = audio.sampleRate;
    const size = frames * channels * 2;
    const output = new ArrayBuffer(44 + size);
    const view = new DataView(output);
    const text = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + size, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, size, true);
    const samples = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
    let offset = 44;
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = Math.max(-1, Math.min(1, samples[channel][frame]));
        view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
        offset += 2;
      }
    }
    return { blob: new Blob([output], { type: 'audio/wav' }), duration: audio.duration };
  } finally {
    await context.close();
  }
}
