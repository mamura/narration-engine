interface WavOptions {
  channels?: 1 | 2;
  sampleRate?: number;
  bitsPerSample?: 8 | 16 | 24 | 32;
  frames?: number;
}

export function createWavFixture(options: WavOptions = {}) {
  const { channels = 1, sampleRate = 24000, bitsPerSample = 16, frames = 1 } = options;

  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = frames * blockAlign;

  const wav = Buffer.alloc(44 + dataSize + (dataSize % 2));

  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * blockAlign, 28);
  wav.writeUInt16LE(blockAlign, 32);
  wav.writeUInt16LE(bitsPerSample, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);

  if (bitsPerSample === 8) {
    wav.fill(128, 44, 44 + dataSize);
  }

  return wav;
}
