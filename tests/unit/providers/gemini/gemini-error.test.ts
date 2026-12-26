import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ApiError } from '@google/genai';

import { GeminiError } from '../../../../src/providers/gemini/gemini-error.ts';
import type { GeminiErrorCode } from '../../../../src/providers/gemini/gemini-error.ts';

describe('GeminiError', () => {
  const scenarios: Array<[number, GeminiErrorCode]> = [
    [400, 'INVALID_REQUEST'],
    [401, 'AUTHENTICATION_FAILED'],
    [403, 'PERMISSION_DENIED'],
    [404, 'RESOURCE_NOT_FOUND'],
    [408, 'REQUEST_TIMEOUT'],
    [429, 'RATE_LIMIT_EXCEEDED'],
    [500, 'PROVIDER_ERROR'],
    [502, 'PROVIDER_UNAVAILABLE'],
    [503, 'PROVIDER_UNAVAILABLE'],
    [504, 'REQUEST_TIMEOUT'],
    [418, 'UNKNOWN_API_ERROR'],
  ];

  for (const [status, expectedCode] of scenarios) {
    it(`should map HTTP ${status} to ${expectedCode}`, () => {
      const originalError = new ApiError({
        status,
        message: 'Original provider error.',
      });

      const error = new GeminiError(originalError);

      assert.equal(error.code, expectedCode);
      assert.equal(error.status, status);
    });
  }

  it('should extend the native Error class', () => {
    const originalError = new ApiError({
      status: 500,
      message: 'Internal error.',
    });

    const error = new GeminiError(originalError);

    assert.ok(error instanceof Error);
    assert.ok(error instanceof GeminiError);
    assert.equal(error.name, 'GeminiError');
  });

  it('should preserve the original error as its cause', () => {
    const originalError = new ApiError({
      status: 429,
      message: 'Original quota error.',
    });

    const error = new GeminiError(originalError);

    assert.strictEqual(error.cause, originalError);
  });

  it('should use a controlled error message', () => {
    const originalError = new ApiError({
      status: 429,
      message: 'Sensitive provider information.',
    });

    const error = new GeminiError(originalError);

    assert.equal(error.message, 'Gemini usage limit exceeded.');
    assert.doesNotMatch(error.message, /Sensitive provider information/);
  });
});
