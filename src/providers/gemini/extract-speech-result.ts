import type { GenerateContentResponse } from '@google/genai';

import { readWavInfo } from '../../audio/read-wav-info.ts';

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

  if (/[^A-Za-z0-9+/=]/.test(file.data)) {
    throw new Error('Invalid Base64 audio data.');
  }

  const buffer = Buffer.from(file.data, 'base64');

  if (buffer.toString('base64') !== file.data) {
    throw new Error('Invalid Base64 audio data.');
  }

  const info = readWavInfo(buffer);

  const usage = response.usageMetadata;

  return {
    audio: {
      buffer,
      mimeType: 'audio/wav',
      size: buffer.length,
      info,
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
