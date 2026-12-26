import { ApiError } from '@google/genai';
import type { GenerateContentResponse, GoogleGenAI } from '@google/genai';

import { buildSpeechRequest } from './build-speech-request.ts';
import type { GeminiSpeechOptions } from './build-speech-request.ts';
import { GeminiError } from './gemini-error.ts';

type GeminiModels = Pick<GoogleGenAI['models'], 'generateContent'>;

export async function generateSpeech(
  models: GeminiModels,
  options: GeminiSpeechOptions,
): Promise<GenerateContentResponse> {
  const request = buildSpeechRequest(options);

  try {
    return await models.generateContent(request);
  } catch (error) {
    if (error instanceof ApiError) {
      throw new GeminiError(error);
    }

    throw error;
  }
}
