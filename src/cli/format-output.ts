import type { NarrationResult } from '../index.ts';

export const helpText = `Usage: narration-engine <input> [options]
       npm run narrate -- <input> [options]

Generate WAV narration from a UTF-8 .txt or .md script (case-insensitive extensions).
Both the input path and its resolved target must use an accepted extension.

Options:
  --output, -o <path>          WAV destination (default: input path with .wav extension)
  --voice, -v <name>           Narration voice
  --model, -m <name>           Generation model
  --temperature, -t <number>  Gemini temperature, between 0 and 2 inclusive
  --instructions, -i <text>   Performance instructions
  --dry-run                   Validate and preview without credentials or generation
  --json                      Write one JSON document to stdout
  --help, -h                  Show this help
  --version                   Show the package version

Credentials (in order): GEMINI_API_KEY, user configuration, repository-root .env.
User configuration: $XDG_CONFIG_HOME/narration-engine/.env when XDG_CONFIG_HOME
is absolute; otherwise ~/.config/narration-engine/.env.
The repository .env is used only when running from the repository root.
Other working-directory .env files and parent directories are never searched.
Never pass keys as arguments. Help, version and dry-run need no credentials.

Examples:
  narration-engine script.txt --dry-run --json
  narration-engine script.md --output audio.wav --voice Fola
  npm run narrate -- samples/hello-world.txt
  npm run narrate -- samples/hello-world.txt -o output/audio.wav -v Fola
  npm run narrate -- samples/hello-world.txt --dry-run
  npm run --silent narrate -- samples/hello-world.txt --json
`;

export interface ExecutionReport {
  success: true;
  dryRun: boolean;
  provider: 'gemini';
  model: string;
  voice: string;
  temperature: number;
  characters: number;
  input: string;
  output: string;
  providerRequestPerformed: boolean;
  generationCompleted: boolean;
  audio?: Omit<NarrationResult['audio'], 'buffer' | 'info'> & NarrationResult['audio']['info'];
  usage?: NarrationResult['usage'];
  processingTimeMs?: number;
}

export function formatReport(report: ExecutionReport, json: boolean): string {
  if (json) {
    return `${JSON.stringify(report)}\n`;
  }

  const lines = [
    report.dryRun ? 'Dry run completed. No provider request performed.' : 'Narration saved.',
    `Provider: ${report.provider}`,
    `Model: ${report.model}`,
    `Voice: ${report.voice}`,
    `Temperature: ${report.temperature}`,
    `Input: ${report.input}`,
    `Output: ${report.output}`,
    `Characters: ${report.characters}`,
  ];
  if (report.audio) {
    lines.push(
      `Duration: ${report.audio.durationSeconds} s`,
      `Sample rate: ${report.audio.sampleRate} Hz`,
      `Channels: ${report.audio.channels}`,
      `Resolution: ${report.audio.bitsPerSample} bits`,
      `File size: ${report.audio.size} bytes`,
    );
  }
  if (report.usage) {
    lines.push(
      `Input tokens: ${report.usage.inputTokens ?? 'unavailable'}`,
      `Output tokens: ${report.usage.outputTokens ?? 'unavailable'}`,
      `Total tokens: ${report.usage.totalTokens ?? 'unavailable'}`,
    );
  }
  if (report.processingTimeMs !== undefined) {
    lines.push(`Processing time: ${report.processingTimeMs} ms`);
  }
  return `${lines.join('\n')}\n`;
}
