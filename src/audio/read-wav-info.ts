export function readWavInfo(buffer: Buffer) {
  if (
    buffer.length < 12 ||
    buffer.toString('latin1', 0, 4) !== 'RIFF' ||
    buffer.toString('latin1', 8, 12) !== 'WAVE' ||
    buffer.readUInt32LE(4) + 8 !== buffer.length
  ) {
    throw new Error('Invalid WAV header or size.');
  }

  let fmt: Buffer | undefined;
  let dataSize: number | undefined;

  let offset = 12;

  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) {
      throw new Error('Incomplete WAV chunk header.');
    }

    const id = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);

    const start = offset + 8;
    const end = start + size;

    offset = end + (size % 2);

    if (offset > buffer.length) {
      throw new Error('Truncated WAV chunk.');
    }

    if (id === 'fmt ') {
      if (fmt) {
        throw new Error('Multiple WAV format chunks.');
      }

      fmt = buffer.subarray(start, end);
    }

    if (id === 'data') {
      if (dataSize !== undefined) {
        throw new Error('Multiple WAV data chunks.');
      }

      dataSize = size;
    }
  }

  if (!fmt || fmt.length < 16) {
    throw new Error('Invalid WAV format chunk.');
  }

  if (!dataSize) {
    throw new Error('Missing or empty WAV data.');
  }

  if (fmt.readUInt16LE(0) !== 1) {
    throw new Error('Only PCM WAV is supported.');
  }

  const channels = fmt.readUInt16LE(2);
  const sampleRate = fmt.readUInt32LE(4);
  const byteRate = fmt.readUInt32LE(8);
  const blockAlign = fmt.readUInt16LE(12);
  const bitsPerSample = fmt.readUInt16LE(14);

  if (
    !channels ||
    !sampleRate ||
    !bitsPerSample ||
    bitsPerSample % 8 !== 0 ||
    blockAlign !== channels * (bitsPerSample / 8) ||
    byteRate !== sampleRate * blockAlign ||
    dataSize % blockAlign !== 0
  ) {
    throw new Error('Inconsistent PCM parameters.');
  }

  return {
    channels,
    sampleRate,
    bitsPerSample,
    dataSize,
    durationSeconds: dataSize / byteRate,
  };
}
