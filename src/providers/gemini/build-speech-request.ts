import { Modality, type GenerateContentParameters } from '@google/genai';

export interface GeminiSpeechOptions {
  text: string;
  model?: string;
  voice?: string;
  temperature?: number;
  instructions?: string;
}

export function buildSpeechRequest(options: GeminiSpeechOptions) {
  const {
    text,
    model = 'gemini-3.8-flash-tts',
    voice = 'Alnilam',
    temperature = 1,
    instructions,
  } = options;

  if (!text.trim()) {
    throw new Error('Narration text is required.');
  }

  if (!model.trim()) {
    throw new Error('Gemini model is required.');
  }

  if (!voice.trim()) {
    throw new Error('Gemini voice is required.');
  }

  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new Error('Temperature must be a finite number between 0 and 2.');
  }

  const prompt = instructions?.trim()
    ? `## Style Instructions:\n${instructions.trim()}\n\n## Transcript:\n${text.trim()}`
    : `## Transcript:\n${text.trim()}`;

  return {
    model: model.trim(),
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
            voiceName: voice.trim(),
          },
        },
      },
    },
  } satisfies GenerateContentParameters;
}
