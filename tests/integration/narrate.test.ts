import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { narrate, readWavInfo, saveAudio } from '../../src/index.ts';
import type { NarrationOptions, NarrationResult } from '../../src/index.ts';
import { GeminiError } from '../../src/providers/gemini/gemini-error.ts';
import { createWavFixture } from '../fixtures/audio/wav.ts';

const options: NarrationOptions = { apiKey: 'test-api-key', text: 'Olá, mundo!' };

function createResponse(wav: Buffer = createWavFixture()) {
  return {
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [{ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }],
        },
      },
    ],
    modelVersion: 'gemini-3.8-flash-tts',
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 850, totalTokenCount: 970 },
  };
}

function mockTransport(t: TestContext, response: unknown = createResponse(), status = 200) {
  const transport = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify(response), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  t.after(() => transport.mock.restore());
  return transport;
}

describe('narrate public API', () => {
  it('should generate narration with the existing default settings', async (t) => {
    const transport = mockTransport(t);

    const result: NarrationResult = await narrate(options);

    assert.equal(transport.mock.callCount(), 1);
    const call = transport.mock.calls[0];
    assert.ok(call);
    const [url, request] = call.arguments;
    assert.match(String(url), /\/v1beta\/models\/gemini-3\.8-flash-tts:generateContent$/);
    assert.equal(typeof request?.body, 'string');
    assert.deepEqual(JSON.parse(String(request?.body)), {
      contents: [{ role: 'user', parts: [{ text: '## Transcript:\nOlá, mundo!' }] }],
      generationConfig: {
        temperature: 1,
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Alnilam' } } },
      },
    });
    assert.deepEqual(result.audio.buffer, createWavFixture());
  });

  it('should forward custom generation settings without the API key', async (t) => {
    const transport = mockTransport(t);

    await narrate({
      ...options,
      model: 'custom-model',
      voice: 'Fola',
      temperature: 0.8,
      instructions: 'Speak naturally.',
    });

    const call = transport.mock.calls[0];
    assert.ok(call);
    const [url, request] = call.arguments;
    assert.match(String(url), /\/models\/custom-model:generateContent$/);
    assert.deepEqual(JSON.parse(String(request?.body)), {
      contents: [
        {
          role: 'user',
          parts: [
            { text: '## Style Instructions:\nSpeak naturally.\n\n## Transcript:\nOlá, mundo!' },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.8,
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fola' } } },
      },
    });
    assert.ok(!String(request?.body).includes(options.apiKey));
  });

  it('should preserve an explicitly configured temperature of zero', async (t) => {
    const transport = mockTransport(t);

    await narrate({ ...options, temperature: 0 });

    const call = transport.mock.calls[0];
    assert.ok(call);
    assert.partialDeepStrictEqual(JSON.parse(String(call.arguments[1]?.body)), {
      generationConfig: { temperature: 0 },
    });
  });

  for (const apiKey of ['', '   ']) {
    it(`should reject a blank credential ${JSON.stringify(apiKey)} before HTTP transport`, async (t) => {
      const transport = mockTransport(t);

      await assert.rejects(narrate({ ...options, apiKey }), /Gemini API key is required/);

      assert.equal(transport.mock.callCount(), 0);
    });
  }

  it('should reject an empty transcript before HTTP transport', async (t) => {
    const transport = mockTransport(t);

    await assert.rejects(narrate({ ...options, text: '   ' }), /Narration text is required/);

    assert.equal(transport.mock.callCount(), 0);
  });

  it('should preserve WAV properties and audio information', async (t) => {
    const wav = createWavFixture({ channels: 2, sampleRate: 48000, frames: 12000 });
    mockTransport(t, createResponse(wav));

    const result = await narrate(options);

    assert.deepEqual(result.audio, {
      buffer: wav,
      mimeType: 'audio/wav',
      size: wav.length,
      info: {
        channels: 2,
        sampleRate: 48000,
        bitsPerSample: 16,
        dataSize: 48000,
        durationSeconds: 0.25,
      },
    });
  });

  it('should preserve usage and generation metadata and identify the provider', async (t) => {
    mockTransport(t);

    const result = await narrate(options);

    assert.deepEqual(result.usage, { inputTokens: 120, outputTokens: 850, totalTokens: 970 });
    assert.equal(result.metadata.model, 'gemini-3.8-flash-tts');
    assert.equal(result.metadata.finishReason, 'STOP');
    assert.equal(result.metadata.provider, 'gemini');
  });

  it('should preserve null usage and model metadata when absent', async (t) => {
    mockTransport(t, { candidates: createResponse().candidates });

    const result = await narrate(options);

    assert.deepEqual(result.usage, { inputTokens: null, outputTokens: null, totalTokens: null });
    assert.equal(result.metadata.model, null);
  });

  it('should return a finite nonnegative processing time', async (t) => {
    mockTransport(t);

    const result = await narrate(options);

    assert.ok(Number.isFinite(result.metadata.processingTimeMs));
    assert.ok(result.metadata.processingTimeMs >= 0);
  });

  it('should preserve fractional milliseconds from performance.now', async (t) => {
    mockTransport(t);
    const clock = t.mock.method(performance, 'now', () => 100.125);
    clock.mock.mockImplementationOnce(() => 102.875, 1);
    t.after(() => clock.mock.restore());

    const result = await narrate(options);

    assert.equal(result.metadata.processingTimeMs, 2.75);
    assert.equal(clock.mock.callCount(), 2);
  });

  it('should propagate classified provider errors without HTTP retries', async (t) => {
    const transport = mockTransport(
      t,
      {
        error: { code: 503, message: 'Service unavailable.', status: 'UNAVAILABLE' },
      },
      503,
    );

    await assert.rejects(narrate(options), (error: unknown) => {
      assert.ok(error instanceof GeminiError);
      assert.equal(error.code, 'PROVIDER_UNAVAILABLE');
      assert.equal(error.status, 503);
      assert.ok(!error.message.includes(options.apiKey));
      return true;
    });

    assert.equal(transport.mock.callCount(), 1);
  });

  it('should reject invalid audio returned by the provider', async (t) => {
    mockTransport(t, createResponse(Buffer.from('Invalid WAV audio.')));

    await assert.rejects(narrate(options), /Invalid WAV header or size/);
  });

  it('should omit the API key from the result', async (t) => {
    mockTransport(t);

    const result = await narrate(options);

    assert.ok(!JSON.stringify(result).includes(options.apiKey));
    assert.deepEqual(Object.keys(result).sort(), ['audio', 'metadata', 'usage']);
    assert.deepEqual(Object.keys(result.metadata).sort(), [
      'finishReason',
      'model',
      'processingTimeMs',
      'provider',
    ]);
  });

  it('should generate in memory without automatically persisting audio', async (t) => {
    mockTransport(t);
    const directory = await mkdtemp(join(tmpdir(), 'narration-engine-narrate-'));
    const originalDirectory = process.cwd();
    t.after(async () => {
      process.chdir(originalDirectory);
      await rm(directory, { recursive: true, force: true });
    });
    process.chdir(directory);

    await narrate(options);

    assert.deepEqual(await readdir(directory), []);
  });

  it('should support explicit persistence and WAV inspection through the public entry point', async (t) => {
    mockTransport(t);
    const directory = await mkdtemp(join(tmpdir(), 'narration-engine-public-api-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const filePath = join(directory, 'narration.wav');

    const result = await narrate(options);
    await saveAudio(filePath, result.audio.buffer);

    const saved = await readFile(filePath);
    assert.deepEqual(saved, result.audio.buffer);
    assert.deepEqual(readWavInfo(saved), result.audio.info);
  });
});
