import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { ApiError, GenerateContentResponse } from '@google/genai';
import type { GenerateContentParameters } from '@google/genai';

import { buildSpeechRequest } from '../../../../src/providers/gemini/build-speech-request.ts';
import { generateSpeech } from '../../../../src/providers/gemini/generate-speech.ts';
import { GeminiError } from '../../../../src/providers/gemini/gemini-error.ts';

describe('generateSpeech', () => {
  it('should execute the generation request exactly once', async () => {
    const models = {
      generateContent: mock.fn(
        async (_request: GenerateContentParameters) => new GenerateContentResponse(),
      ),
    };

    await generateSpeech(models, {
      text: 'Hello, world!',
    });

    assert.equal(models.generateContent.mock.callCount(), 1);
  });

  it('should send the expected request to the provider', async () => {
    const models = {
      generateContent: mock.fn(
        async (_request: GenerateContentParameters) => new GenerateContentResponse(),
      ),
    };

    const options = {
      text: 'Hello, world!',
      voice: 'Fola',
      temperature: 0.8,
      instructions: 'Speak naturally.',
    };

    const expectedRequest = buildSpeechRequest(options);

    await generateSpeech(models, options);

    const receivedRequest = models.generateContent.mock.calls[0]?.arguments[0];

    assert.deepEqual(receivedRequest, expectedRequest);
  });

  it('should return the original provider response', async () => {
    const response = new GenerateContentResponse();

    const models = {
      generateContent: mock.fn(async () => response),
    };

    const result = await generateSpeech(models, {
      text: 'Hello, world!',
    });

    assert.strictEqual(result, response);
  });

  it('should propagate provider errors', async () => {
    const error = new Error('Provider unavailable.');

    const models = {
      generateContent: mock.fn(async () => {
        throw error;
      }),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: 'Hello, world!',
      }),
      (receivedError) => receivedError === error,
    );

    assert.equal(models.generateContent.mock.callCount(), 1);
  });

  it('should not call the provider when the request is invalid', async () => {
    const models = {
      generateContent: mock.fn(async () => new GenerateContentResponse()),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: '',
      }),
      /Narration text is required/,
    );

    assert.equal(models.generateContent.mock.callCount(), 0);
  });

  it('should convert Gemini API errors into GeminiError', async () => {
    const originalError = new ApiError({
      status: 429,
      message: 'Quota exceeded.',
    });

    const models = {
      generateContent: mock.fn(async () => {
        throw originalError;
      }),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: 'Hello, world!',
      }),
      (error: unknown) => {
        assert.ok(error instanceof GeminiError);
        assert.equal(error.code, 'RATE_LIMIT_EXCEEDED');
        assert.equal(error.status, 429);
        assert.strictEqual(error.cause, originalError);

        return true;
      },
    );

    assert.equal(models.generateContent.mock.callCount(), 1);
  });

  it('should preserve local validation errors', async () => {
    const models = {
      generateContent: mock.fn(async () => new GenerateContentResponse()),
    };

    await assert.rejects(
      generateSpeech(models, {
        text: '',
      }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.ok(!(error instanceof GeminiError));
        assert.equal(error.message, 'Narration text is required.');

        return true;
      },
    );

    assert.equal(models.generateContent.mock.callCount(), 0);
  });
});
