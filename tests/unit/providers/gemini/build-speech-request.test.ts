import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Modality } from '@google/genai';

import { buildSpeechRequest } from '../../../../src/providers/gemini/build-speech-request.ts';

describe('buildSpeechRequest', () => {
  it('should build a request with default settings', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
    });

    assert.equal(request.model, 'gemini-3.8-flash-tts');
    assert.equal(request.config.temperature, 1);
    assert.deepEqual(request.config.responseModalities, [Modality.AUDIO]);

    assert.equal(request.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Alnilam');
  });

  it('should accept custom generation settings', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
      model: 'custom-model',
      voice: 'Fola',
      temperature: 0.8,
    });

    assert.equal(request.model, 'custom-model');
    assert.equal(request.config.temperature, 0.8);

    assert.equal(request.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Fola');
  });

  it('should preserve a temperature of zero', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
      temperature: 0,
    });

    assert.equal(request.config.temperature, 0);
  });

  it('should include the transcript without style instructions', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
    });

    assert.equal(request.contents[0]?.parts[0]?.text, '## Transcript:\nHello, world!');
  });

  it('should include style instructions before the transcript', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
      instructions: 'Speak naturally.',
    });

    assert.equal(
      request.contents[0]?.parts[0]?.text,
      '## Style Instructions:\nSpeak naturally.\n\n## Transcript:\nHello, world!',
    );
  });

  it('should ignore empty style instructions', () => {
    const request = buildSpeechRequest({
      text: 'Hello, world!',
      instructions: '   ',
    });

    assert.equal(request.contents[0]?.parts[0]?.text, '## Transcript:\nHello, world!');
  });

  it('should reject empty narration text', () => {
    assert.throws(() => buildSpeechRequest({ text: '   ' }), /Narration text is required/);
  });

  it('should reject an empty model', () => {
    assert.throws(
      () => buildSpeechRequest({ text: 'Hello!', model: '' }),
      /Gemini model is required/,
    );
  });

  it('should reject an empty voice', () => {
    assert.throws(
      () => buildSpeechRequest({ text: 'Hello!', voice: '' }),
      /Gemini voice is required/,
    );
  });

  it('should accept the maximum temperature', () => {
    assert.equal(buildSpeechRequest({ text: 'Hello!', temperature: 2 }).config.temperature, 2);
  });

  for (const temperature of [-0.1, 2.1, NaN, Infinity, -Infinity]) {
    it(`should reject temperature ${temperature}`, () => {
      assert.throws(
        () => buildSpeechRequest({ text: 'Hello!', temperature }),
        /Temperature must be a finite number between 0 and 2/,
      );
    });
  }
});
