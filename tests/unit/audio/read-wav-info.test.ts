import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readWavInfo } from '../../../src/audio/read-wav-info.ts';
import { createWavFixture } from '../../fixtures/audio/wav.ts';

describe('readWavInfo', () => {
  it('should read mono PCM without modifying the buffer', () => {
    const wav = createWavFixture({
      frames: 12000,
    });

    const original = Buffer.from(wav);

    assert.deepEqual(readWavInfo(wav), {
      channels: 1,
      sampleRate: 24000,
      bitsPerSample: 16,
      dataSize: 24000,
      durationSeconds: 0.5,
    });

    assert.deepEqual(wav, original);
  });

  it('should calculate stereo duration from frames', () => {
    const wav = createWavFixture({
      channels: 2,
      sampleRate: 48000,
      bitsPerSample: 24,
      frames: 12000,
    });

    const info = readWavInfo(wav);

    assert.equal(info.dataSize, 72000);
    assert.equal(info.durationSeconds, 0.25);
  });

  it('should exclude padding from the audio size', () => {
    const wav = createWavFixture({
      bitsPerSample: 8,
      frames: 3,
    });

    assert.equal(wav.length, 48);
    assert.equal(readWavInfo(wav).dataSize, 3);
  });

  it('should skip padded metadata before and after the audio', () => {
    const wav = createWavFixture();

    const extra = Buffer.from('4a554e4b01000000ff00', 'hex');

    const tagged = Buffer.concat([wav.subarray(0, 36), extra, wav.subarray(36), extra]);

    tagged.writeUInt32LE(tagged.length - 8, 4);

    assert.deepEqual(readWavInfo(tagged), readWavInfo(wav));
  });

  it('should reject a buffer shorter than the RIFF header', () => {
    assert.throws(() => readWavInfo(createWavFixture().subarray(0, 11)), /Invalid WAV header/);
  });

  it('should reject a missing padding byte after an odd chunk', () => {
    const wav = createWavFixture({ bitsPerSample: 8, frames: 3 }).subarray(0, -1);
    wav.writeUInt32LE(wav.length - 8, 4);

    assert.throws(() => readWavInfo(wav), /Truncated WAV chunk/);
  });

  it('should reject empty audio', () => {
    assert.throws(() => readWavInfo(createWavFixture({ frames: 0 })), /empty WAV data/);
  });

  const cases: Array<[string, number, number, RegExp]> = [
    ['incorrect RIFF size', 4, 0, /Invalid WAV header/],
    ['unsupported encoding', 20, 3, /Only PCM/],
    ['invalid byte rate', 28, 0, /Inconsistent PCM/],
    ['invalid block alignment', 32, 1, /Inconsistent PCM/],
    ['truncated data', 40, 4, /Truncated WAV chunk/],
    ['partial PCM frame', 40, 1, /Inconsistent PCM/],
  ];

  for (const [name, offset, value, expected] of cases) {
    it(`should reject ${name}`, () => {
      const wav = createWavFixture();

      wav.writeUInt16LE(value, offset);

      assert.throws(() => readWavInfo(wav), expected);
    });
  }
});

describe('WAV chunk validation', () => {
  const wav = createWavFixture();

  const header = wav.subarray(0, 12);
  const fmt = wav.subarray(12, 36);
  const data = wav.subarray(36);

  const shortFmt = Buffer.from(fmt.subarray(0, 22));
  shortFmt.writeUInt32LE(14, 4);

  const cases: Array<[string, Buffer[], RegExp]> = [
    ['missing data', [fmt], /Missing or empty WAV data/],
    ['short format', [shortFmt, data], /Invalid WAV format chunk/],
    ['incomplete header', [fmt, data, Buffer.from('JUNK')], /Incomplete WAV chunk header/],
    ['duplicate format', [fmt, fmt, data], /Multiple WAV format chunks/],
    ['duplicate data', [fmt, data, data], /Multiple WAV data chunks/],
    ['missing format', [data], /Invalid WAV format chunk/],
  ];

  for (const [name, chunks, expected] of cases) {
    it(`should reject ${name}`, () => {
      const input = Buffer.concat([header, ...chunks]);

      input.writeUInt32LE(input.length - 8, 4);

      assert.throws(() => readWavInfo(input), expected);
    });
  }
});
