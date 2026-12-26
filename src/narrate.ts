import { performance } from 'node:perf_hooks';

import type { GeminiSpeechOptions } from './providers/gemini/build-speech-request.ts';
import { createGeminiClient } from './providers/gemini/client.ts';
import { extractSpeechResult } from './providers/gemini/extract-speech-result.ts';
import { generateSpeech } from './providers/gemini/generate-speech.ts';

export interface NarrationOptions extends GeminiSpeechOptions {
  apiKey: string;
}

export type NarrationResult = Pick<ReturnType<typeof extractSpeechResult>, 'audio' | 'usage'> & {
  metadata: {
    model: string | null;
    finishReason: string;
    provider: 'gemini';
    processingTimeMs: number;
  };
};

export async function narrate(options: NarrationOptions): Promise<NarrationResult> {
  const { apiKey, ...speechOptions } = options;
  const client = createGeminiClient(apiKey);
  const start = performance.now();

  const response = await generateSpeech(client.models, speechOptions);
  const result = extractSpeechResult(response);
  const processingTimeMs = performance.now() - start;

  return {
    ...result,
    metadata: {
      ...result.metadata,
      provider: 'gemini',
      processingTimeMs,
    },
  };
}
