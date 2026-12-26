import { Modality, type GenerateContentParameters } from '@google/genai';

import { resolveSpeechOptions } from './resolve-speech-options.ts';
import type { GeminiSpeechOptions } from './resolve-speech-options.ts';

export type { GeminiSpeechOptions } from './resolve-speech-options.ts';

export function buildSpeechRequest(options: GeminiSpeechOptions) {
  const { text, model, voice, temperature, instructions } = resolveSpeechOptions(options);

  const prompt = instructions
    ? `## Style Instructions:\n${instructions}\n\n## Transcript:\n${text}`
    : `## Transcript:\n${text}`;

  return {
    model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: prompt,
          },
        ],
      },
    ],
    config: {
      temperature,
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voice,
          },
        },
      },
    },
  } satisfies GenerateContentParameters;
}
