import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { saveAudio } from '../../../src/storage/save-audio.ts';
import { createWavFixture } from '../../fixtures/audio/wav.ts';

async function createTempDirectory(t: TestContext): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'narration-engine-save-audio-'));

  t.after(() => rm(directory, { recursive: true, force: true }));

  return directory;
}

describe('saveAudio', () => {
  it('should save a WAV at an absolute path without modifying the buffer', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'narration.wav');
    const wav = createWavFixture({ bitsPerSample: 8, frames: 3 });
    const original = Buffer.from(wav);

    const result = await saveAudio(filePath, wav);

    assert.equal(result, undefined);
    assert.deepEqual(await readFile(filePath), original);
    assert.deepEqual(wav, original);
  });

  it('should accept a relative destination path', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'narration.wav');
    const wav = createWavFixture();

    await saveAudio(relative(process.cwd(), filePath), wav);

    assert.deepEqual(await readFile(filePath), wav);
  });

  it('should create missing nested directories', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'project', 'audio', 'narration.wav');
    const wav = createWavFixture();

    await saveAudio(filePath, wav);

    assert.deepEqual(await readFile(filePath), wav);
  });

  for (const filePath of ['', '   ']) {
    it(`should reject a blank path ${JSON.stringify(filePath)}`, async () => {
      await assert.rejects(saveAudio(filePath, createWavFixture()), /Audio file path is required/);
    });
  }

  it('should reject an empty buffer before creating directories', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'audio', 'narration.wav');

    await assert.rejects(saveAudio(filePath, Buffer.alloc(0)), /Audio buffer must not be empty/);

    assert.deepEqual(await readdir(directory), []);
  });

  it('should reject an invalid WAV before creating directories', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'audio', 'narration.wav');
    const wav = createWavFixture();
    wav.writeUInt32LE(0, 28);

    await assert.rejects(saveAudio(filePath, wav), /Inconsistent PCM parameters/);

    assert.deepEqual(await readdir(directory), []);
  });

  it('should reject overwriting a file and preserve its original contents', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'narration.wav');
    const original = Buffer.from('Existing file contents.');
    await writeFile(filePath, original);

    await assert.rejects(saveAudio(filePath, createWavFixture()), { code: 'EEXIST' });

    assert.deepEqual(await readFile(filePath), original);
  });

  it('should preserve additional metadata chunks and their padding byte for byte', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'narration.wav');
    const wav = createWavFixture();
    const metadata = Buffer.from('43325041030000000102ff00', 'hex');
    const tagged = Buffer.concat([wav.subarray(0, 36), metadata, wav.subarray(36), metadata]);
    tagged.writeUInt32LE(tagged.length - 8, 4);
    const original = Buffer.from(tagged);

    await saveAudio(filePath, tagged);

    assert.deepEqual(await readFile(filePath), original);
    assert.deepEqual(tagged, original);
  });

  it('should allow exactly one concurrent writer to save the complete WAV', async (t) => {
    const directory = await createTempDirectory(t);
    const filePath = join(directory, 'audio', 'narration.wav');
    const buffers = [createWavFixture({ frames: 1 }), createWavFixture({ frames: 2 })];

    const results = await Promise.allSettled(buffers.map((buffer) => saveAudio(filePath, buffer)));

    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = results.find((result) => result.status === 'rejected');
    assert.ok(rejected);
    assert.ok(rejected.reason instanceof Error);
    assert.ok('code' in rejected.reason);
    assert.equal(rejected.reason.code, 'EEXIST');
    const winner = results.findIndex((result) => result.status === 'fulfilled');
    assert.deepEqual(await readFile(filePath), buffers[winner]);
  });

  it('should propagate filesystem errors when a parent path is a file', async (t) => {
    const directory = await createTempDirectory(t);
    const parent = join(directory, 'audio');
    const original = Buffer.from('Existing parent file.');
    await writeFile(parent, original);

    await assert.rejects(saveAudio(join(parent, 'nested', 'narration.wav'), createWavFixture()), {
      code: 'ENOTDIR',
    });

    assert.deepEqual(await readFile(parent), original);
  });
});
