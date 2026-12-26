import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FinishReason } from '@google/genai';

import { extractSpeechResult } from '../../../../src/providers/gemini/extract-speech-result.ts';
import { createWavFixture } from '../../../fixtures/audio/wav.ts';

const wavBase64 = createWavFixture().toString('base64');

function createResponse(data: string = wavBase64, mimeType: string = 'audio/wav') {
  return {
    candidates: [
      {
        finishReason: FinishReason.STOP,
        content: {
          parts: [
            {
              inlineData: {
                data,
                mimeType,
              },
            },
          ],
        },
      },
    ],
    modelVersion: 'gemini-3.8-flash-tts',
    usageMetadata: {
      promptTokenCount: 120,
      candidatesTokenCount: 850,
      totalTokenCount: 970,
    },
  };
}

describe('extractSpeechResult', () => {
  it('should extract the audio buffer', () => {
    const result = extractSpeechResult(createResponse());

    assert.ok(Buffer.isBuffer(result.audio.buffer));
    assert.equal(result.audio.mimeType, 'audio/wav');
    assert.equal(result.audio.size, 46);

    assert.deepEqual(result.audio.buffer, Buffer.from(wavBase64, 'base64'));
  });

  const invalidBase64 = [
    ['a leading invalid character', `!${wavBase64}`],
    ['whitespace', `${wavBase64}\n`],
    ['excess padding', `${wavBase64}=`],
    ['missing padding', wavBase64.slice(0, -1)],
    ['misplaced padding', `=${wavBase64.slice(1)}`],
    ['an invalid length', 'A'],
    ['nonzero padding bits', `${wavBase64.slice(0, -3)}B==`],
  ];

  for (const [name, data] of invalidBase64) {
    it(`should reject Base64 with ${name}`, () => {
      assert.throws(() => extractSpeechResult(createResponse(data)), /Invalid Base64 audio data/);
    });
  }

  for (const frames of [1, 2, 3]) {
    it(`should preserve all WAV bytes with ${frames} frames`, () => {
      const wav = createWavFixture({ frames });
      for (let offset = 44; offset < wav.length; offset++) {
        wav[offset] = offset;
      }

      const result = extractSpeechResult(createResponse(wav.toString('base64')));

      assert.deepEqual(result.audio.buffer, wav);
    });
  }

  it('should extract token usage', () => {
    const result = extractSpeechResult(createResponse());

    assert.deepEqual(result.usage, {
      inputTokens: 120,
      outputTokens: 850,
      totalTokens: 970,
    });
  });

  it('should extract generation metadata', () => {
    const result = extractSpeechResult(createResponse());

    assert.deepEqual(result.metadata, {
      model: 'gemini-3.8-flash-tts',
      finishReason: 'STOP',
    });
  });

  it('should return null when usage metadata is missing', () => {
    const response = createResponse();

    const result = extractSpeechResult({
      candidates: response.candidates,
    });

    assert.deepEqual(result.usage, {
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
    });
  });

  it('should preserve zero token counts', () => {
    const response = createResponse();

    response.usageMetadata = {
      promptTokenCount: 0,
      candidatesTokenCount: 0,
      totalTokenCount: 0,
    };

    const result = extractSpeechResult(response);

    assert.equal(result.usage.inputTokens, 0);
    assert.equal(result.usage.outputTokens, 0);
    assert.equal(result.usage.totalTokens, 0);
  });

  it('should reject a response without candidates', () => {
    assert.throws(() => extractSpeechResult({ candidates: [] }), /Gemini returned no candidate/);
  });

  it('should reject an incomplete generation', () => {
    assert.throws(
      () =>
        extractSpeechResult({
          candidates: [
            {
              finishReason: FinishReason.MAX_TOKENS,
            },
          ],
        }),
      /Incomplete generation/,
    );
  });

  it('should reject missing audio data', () => {
    assert.throws(() => extractSpeechResult(createResponse('')), /Missing audio data/);
  });

  it('should reject unsupported audio formats', () => {
    assert.throws(
      () => extractSpeechResult(createResponse(wavBase64, 'audio/mpeg')),
      /Expected audio\/wav/,
    );
  });

  it('should reject invalid WAV headers', () => {
    const invalidAudio = Buffer.alloc(46).toString('base64');

    assert.throws(
      () => extractSpeechResult(createResponse(invalidAudio)),
      /Invalid WAV header or size/,
    );
  });

  it('should reject truncated WAV files', () => {
    const truncatedAudio = Buffer.from(wavBase64, 'base64').subarray(0, 44).toString('base64');

    assert.throws(
      () => extractSpeechResult(createResponse(truncatedAudio)),
      /Invalid WAV header or size/,
    );
  });

  it('should reject multiple inline files', () => {
    const file = {
      inlineData: {
        data: wavBase64,
        mimeType: 'audio/wav',
      },
    };

    assert.throws(
      () =>
        extractSpeechResult({
          candidates: [
            {
              finishReason: FinishReason.STOP,
              content: {
                parts: [file, file],
              },
            },
          ],
        }),
      /Multiple inline files/,
    );
  });

  it('should handle a missing finish reason', () => {
    assert.throws(
      () =>
        extractSpeechResult({
          candidates: [{}],
        }),
      /Incomplete generation: UNKNOWN/,
    );
  });

  it('should reject a response without content', () => {
    assert.throws(
      () =>
        extractSpeechResult({
          candidates: [
            {
              finishReason: FinishReason.STOP,
            },
          ],
        }),
      /Missing audio data/,
    );
  });

  it('should extract audio when preceded by a text part', () => {
    const result = extractSpeechResult({
      candidates: [
        {
          finishReason: FinishReason.STOP,
          content: {
            parts: [
              {
                text: 'Additional information.',
              },
              {
                inlineData: {
                  mimeType: 'audio/wav',
                  data: wavBase64,
                },
              },
            ],
          },
        },
      ],
    });

    assert.equal(result.audio.mimeType, 'audio/wav');
    assert.equal(result.audio.size, 46);

    assert.deepEqual(result.audio.buffer, Buffer.from(wavBase64, 'base64'));
  });

  it('should reject a RIFF container with an invalid WAVE signature', () => {
    const buffer = Buffer.from(wavBase64, 'base64');

    buffer.write('AVI ', 8, 'ascii');

    assert.throws(
      () => extractSpeechResult(createResponse(buffer.toString('base64'))),
      /Invalid WAV header or size/,
    );
  });

  it('should include WAV properties in the extracted audio', () => {
    const result = extractSpeechResult(createResponse());

    assert.deepEqual(result.audio.info, {
      channels: 1,
      sampleRate: 24000,
      bitsPerSample: 16,
      dataSize: 2,
      durationSeconds: 1 / 24000,
    });
  });

  it('should reject WAV files with inconsistent PCM parameters', () => {
    const wav = createWavFixture();

    wav.writeUInt32LE(0, 28);

    assert.throws(
      () => extractSpeechResult(createResponse(wav.toString('base64'))),
      /Inconsistent PCM parameters/,
    );
  });
});
