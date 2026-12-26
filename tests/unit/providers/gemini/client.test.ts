import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GoogleGenAI } from '@google/genai';

import { createGeminiClient } from '../../../../src/providers/gemini/client.ts';

describe('createGeminiClient', () => {
  it('should create a Gemini client with a provided API key', () => {
    const client = createGeminiClient('test-api-key');

    assert.ok(client instanceof GoogleGenAI);
  });

  it('should throw an error when the API key is empty', () => {
    assert.throws(() => createGeminiClient(''), {
      name: 'Error',
      message: 'Gemini API key is required.',
    });
  });

  it('should throw an error when the API key contains only whitespace', () => {
    assert.throws(() => createGeminiClient('   '), {
      name: 'Error',
      message: 'Gemini API key is required.',
    });
  });
});
