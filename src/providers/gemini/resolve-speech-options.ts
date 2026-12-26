export interface GeminiSpeechOptions {
  text: string;
  model?: string;
  voice?: string;
  temperature?: number;
  instructions?: string;
}

export function resolveSpeechOptions(options: GeminiSpeechOptions) {
  const {
    text,
    model = 'gemini-3.8-flash-tts',
    voice = 'Alnilam',
    temperature = 1,
    instructions = '',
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

  return {
    text: text.trim(),
    model: model.trim(),
    voice: voice.trim(),
    temperature,
    instructions: instructions.trim(),
  };
}
