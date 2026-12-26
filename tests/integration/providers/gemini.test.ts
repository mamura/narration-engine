import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { ApiError, FinishReason, GenerateContentResponse, Modality } from '@google/genai';

import type { GenerateContentParameters } from '@google/genai';

import { createGeminiClient } from '../../../src/providers/gemini/client.ts';
import { extractSpeechResult } from '../../../src/providers/gemini/extract-speech-result.ts';
import { GeminiError } from '../../../src/providers/gemini/gemini-error.ts';
import { generateSpeech } from '../../../src/providers/gemini/generate-speech.ts';
import { createWavFixture } from '../../fixtures/audio/wav.ts';

const wavBase64 = createWavFixture().toString('base64');

function createResponse(): GenerateContentResponse {
  const response = new GenerateContentResponse();

  response.modelVersion = 'gemini-3.8-flash-tts';

  response.candidates = [
    {
      finishReason: FinishReason.STOP,
      content: {
        parts: [
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: wavBase64,
            },
          },
        ],
      },
    },
  ];

  response.usageMetadata = {
    promptTokenCount: 120,
    candidatesTokenCount: 850,
    totalTokenCount: 970,
  };

  return response;
}

describe('Gemini speech integration', () => {
  it('should make exactly one HTTP attempt on a transient 503 response', async (t) => {
    const transport = t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            error: { code: 503, message: 'Service unavailable.', status: 'UNAVAILABLE' },
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    );
    t.after(() => transport.mock.restore());

    const client = createGeminiClient('test-api-key');

    await assert.rejects(
      generateSpeech(client.models, { text: 'Olá, mundo!' }),
      (error: unknown) => {
        assert.ok(error instanceof GeminiError);
        assert.equal(error.status, 503);
        return true;
      },
    );

    assert.equal(transport.mock.callCount(), 1);
  });

  for (const temperature of [-0.1, 2.1, NaN, Infinity, -Infinity]) {
    it(`should reject temperature ${temperature} before calling the provider`, async () => {
      const models = {
        generateContent: mock.fn(async () => createResponse()),
      };

      await assert.rejects(
        generateSpeech(models, { text: 'Olá, mundo!', temperature }),
        /Temperature must be a finite number between 0 and 2/,
      );

      assert.equal(models.generateContent.mock.callCount(), 0);
    });
  }

  it('should generate and extract a narration successfully', async () => {
    const models = {
      generateContent: mock.fn(async (_request: GenerateContentParameters) => createResponse()),
    };

    const response = await generateSpeech(models, {
      text: 'Olá, mundo!',
      voice: 'Alnilam',
      temperature: 1,
    });

    const result = extractSpeechResult(response);

    assert.equal(models.generateContent.mock.callCount(), 1);

    const request = models.generateContent.mock.calls[0]?.arguments[0];

    assert.equal(request?.model, 'gemini-3.8-flash-tts');
    assert.deepEqual(request?.config?.responseModalities, [Modality.AUDIO]);

    assert.deepEqual(request?.contents, [
      {
        role: 'user',
        parts: [
          {
            text: '## Transcript:\nOlá, mundo!',
          },
        ],
      },
    ]);

    assert.deepEqual(result.audio.buffer, Buffer.from(wavBase64, 'base64'));
    assert.equal(result.audio.mimeType, 'audio/wav');
    assert.equal(result.audio.size, 46);

    assert.equal(result.usage.inputTokens, 120);
    assert.equal(result.usage.outputTokens, 850);
    assert.equal(result.usage.totalTokens, 970);

    assert.equal(result.metadata.model, 'gemini-3.8-flash-tts');
    assert.equal(result.metadata.finishReason, 'STOP');
  });

  it('should prevent invalid narration requests from reaching the provider', async () => {
    const models = {
      generateContent: mock.fn(async () => createResponse()),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: '   ',
      }),
      /Narration text is required/,
    );

    assert.equal(models.generateContent.mock.callCount(), 0);
  });

  it('should handle provider rate limits without retrying', async () => {
    const models = {
      generateContent: mock.fn(async () => {
        throw new ApiError({
          status: 429,
          message: 'Quota exceeded.',
        });
      }),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: 'Olá, mundo!',
      }),
      (error: unknown) => {
        assert.ok(error instanceof GeminiError);
        assert.equal(error.code, 'RATE_LIMIT_EXCEEDED');
        assert.equal(error.status, 429);

        return true;
      },
    );

    assert.equal(models.generateContent.mock.callCount(), 1);
  });

  it('should reject incomplete narration responses', async () => {
    const models = {
      generateContent: mock.fn(async () => {
        const response = createResponse();

        response.candidates = [
          {
            finishReason: FinishReason.MAX_TOKENS,
          },
        ];

        return response;
      }),
    };

    const response = await generateSpeech(models, {
      text: 'Olá, mundo!',
    });

    assert.throws(() => extractSpeechResult(response), /Incomplete generation/);
  });

  it('should reject corrupted audio returned by the provider', async () => {
    const models = {
      generateContent: mock.fn(async () => {
        const response = createResponse();

        response.candidates = [
          {
            finishReason: FinishReason.STOP,
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'audio/wav',
                    data: Buffer.from('Invalid audio').toString('base64'),
                  },
                },
              ],
            },
          },
        ];

        return response;
      }),
    };

    const response = await generateSpeech(models, {
      text: 'Olá, mundo!',
    });

    assert.throws(() => extractSpeechResult(response), /Invalid WAV header or size/);
  });
});
