import type { GenerateContentResponse, GoogleGenAI } from '@google/genai';
import { buildSpeechRequest, type GeminiSpeechOptions } from './build-speech-request.ts';

type GeminiModels = Pick<GoogleGenAI['models'], 'generateContent'>;

export async function generateSpeech(
  models: GeminiModels,
  options: GeminiSpeechOptions,
): Promise<GenerateContentResponse> {
  const request = buildSpeechRequest(options);

  return models.generateContent(request);
}
