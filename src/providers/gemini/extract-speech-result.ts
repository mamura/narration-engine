import type { GenerateContentResponse } from '@google/genai';

type SpeechResponse = Pick<
  GenerateContentResponse,
  'candidates' | 'usageMetadata' | 'modelVersion'
>;

export function extractSpeechResult(response: SpeechResponse) {
  const candidate = response.candidates?.[0];

  if (!candidate) {
    throw new Error('Gemini returned no candidate.');
  }

  if (candidate.finishReason !== 'STOP') {
    throw new Error(`Incomplete generation: ${candidate.finishReason ?? 'UNKNOWN'}.`);
  }

  const parts = candidate.content?.parts ?? [];

  const files = parts.flatMap((part) => (part.inlineData ? [part.inlineData] : []));

  const file = files[0];

  if (!file?.data) {
    throw new Error('Missing audio data.');
  }

  if (files.length > 1) {
    throw new Error('Multiple inline files.');
  }

  if (file.mimeType?.split(';')[0]?.trim().toLowerCase() !== 'audio/wav') {
    throw new Error('Expected audio/wav.');
  }

  const buffer = Buffer.from(file.data, 'base64');

  if (
    buffer.length < 44 ||
    buffer.toString('latin1', 0, 4) !== 'RIFF' ||
    buffer.toString('latin1', 8, 12) !== 'WAVE' ||
    buffer.readUInt32LE(4) + 8 !== buffer.length
  ) {
    throw new Error('Invalid WAV header or size.');
  }

  const usage = response.usageMetadata;

  return {
    audio: {
      buffer,
      mimeType: 'audio/wav',
      size: buffer.length,
    },
    usage: {
      inputTokens: usage?.promptTokenCount ?? null,
      outputTokens: usage?.candidatesTokenCount ?? null,
      totalTokens: usage?.totalTokenCount ?? null,
    },
    metadata: {
      model: response.modelVersion ?? null,
      finishReason: candidate.finishReason,
    },
  };
}
