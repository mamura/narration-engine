import { isUtf8 } from 'node:buffer';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { parseEnv } from 'node:util';

import { narrate, saveAudio } from '../index.ts';
import type { NarrationResult } from '../index.ts';
import { GeminiError } from '../providers/gemini/gemini-error.ts';
import { resolveSpeechOptions } from '../providers/gemini/resolve-speech-options.ts';
import { CliError, hasErrorCode } from './cli-error.ts';
import { formatReport, helpText } from './format-output.ts';
import type { ExecutionReport } from './format-output.ts';
import { parseArguments } from './parse-arguments.ts';

interface CliOutcome {
  stdout: string;
  stderr: string;
  exitCode: 0 | 1 | 2;
}

function validateTranscriptPath(filePath: string): void {
  if (!['.txt', '.md'].includes(extname(filePath).toLowerCase())) {
    throw new CliError('INVALID_INPUT', 'Input must have a .txt or .md extension.', 2);
  }
}

async function readTranscript(filePath: string): Promise<string> {
  validateTranscriptPath(filePath);
  try {
    const resolvedPath = await realpath(filePath);
    validateTranscriptPath(resolvedPath);
    if (!(await stat(resolvedPath)).isFile()) {
      throw new CliError('INVALID_INPUT', 'Input must be a regular text file.', 2);
    }
    const buffer = await readFile(resolvedPath);
    if (buffer.includes(0) || !isUtf8(buffer)) {
      throw new CliError(
        'INVALID_INPUT',
        'Input must contain valid UTF-8 text without null bytes.',
        2,
      );
    }
    const text = buffer.toString('utf8');
    if (!text.trim()) {
      throw new CliError('INVALID_INPUT', 'Input script must not be empty.', 2);
    }
    return text;
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    if (hasErrorCode(error, 'ENOENT') || hasErrorCode(error, 'ENOTDIR')) {
      throw new CliError('INPUT_NOT_FOUND', 'Input script was not found.', 2);
    }
    throw new CliError('INPUT_READ_FAILED', 'Unable to read the input script.', 1);
  }
}

async function checkDestination(filePath: string): Promise<void> {
  try {
    await lstat(filePath);
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return;
    }
    throw new CliError('OUTPUT_CHECK_FAILED', 'Unable to inspect the output path.', 1);
  }
  throw new CliError('OUTPUT_EXISTS', 'Output already exists. Choose another destination.', 1);
}

async function readCredential(environment: NodeJS.ProcessEnv, cwd: string): Promise<string> {
  let apiKey = environment.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    try {
      apiKey = parseEnv(await readFile(resolve(cwd, '.env'), 'utf8')).GEMINI_API_KEY?.trim();
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) {
        throw new CliError('ENV_LOAD_FAILED', 'Unable to load the optional environment file.', 1);
      }
    }
  }
  if (!apiKey) {
    throw new CliError('MISSING_CREDENTIAL', 'GEMINI_API_KEY is required for generation.', 1);
  }
  return apiKey;
}

export async function runCli(
  args: string[],
  environment: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): Promise<CliOutcome> {
  const json = args.includes('--json');
  let providerRequestPerformed: boolean | null = false;
  let completedResult: NarrationResult | undefined;
  try {
    const parsed = parseArguments(args);
    if (parsed.kind === 'help') {
      return {
        stdout: json
          ? `${JSON.stringify({ success: true, providerRequestPerformed: false, generationCompleted: false, help: helpText })}\n`
          : helpText,
        stderr: '',
        exitCode: 0,
      };
    }
    if (parsed.kind === 'version') {
      const { version }: { version: string } = JSON.parse(
        await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
      );
      return {
        stdout: json
          ? `${JSON.stringify({ success: true, providerRequestPerformed: false, generationCompleted: false, version })}\n`
          : `${version}\n`,
        stderr: '',
        exitCode: 0,
      };
    }

    const inputPath = resolve(cwd, parsed.input);
    const text = await readTranscript(inputPath);
    let settings;
    try {
      settings = resolveSpeechOptions({ ...parsed.settings, text });
    } catch {
      throw new CliError(
        'INVALID_ARGUMENTS',
        'Invalid narration settings. Check model, voice and temperature (0 to 2).',
        2,
      );
    }
    const extension = extname(parsed.input);
    const output =
      parsed.output ?? `${parsed.input.slice(0, parsed.input.length - extension.length)}.wav`;
    const outputPath = resolve(cwd, output);
    if (inputPath === outputPath) {
      throw new CliError('INPUT_OUTPUT_CONFLICT', 'Input and output must be different files.', 2);
    }
    if (extname(output).toLowerCase() !== '.wav') {
      throw new CliError('INVALID_OUTPUT', 'Output must have a .wav extension.', 2);
    }
    await checkDestination(outputPath);

    const report: ExecutionReport = {
      success: true,
      dryRun: parsed.dryRun,
      provider: 'gemini',
      model: settings.model,
      voice: settings.voice,
      temperature: settings.temperature,
      characters: text.length,
      input: parsed.input,
      output,
      providerRequestPerformed: false,
      generationCompleted: false,
    };

    if (!parsed.dryRun) {
      const apiKey = await readCredential(environment, cwd);
      // The public API does not expose whether transport started before a failure.
      providerRequestPerformed = null;
      const result = await narrate({ ...settings, apiKey });
      providerRequestPerformed = true;
      completedResult = result;
      try {
        await saveAudio(outputPath, result.audio.buffer);
      } catch (error) {
        if (hasErrorCode(error, 'EEXIST')) {
          throw new CliError(
            'OUTPUT_EXISTS',
            'Output already exists. Choose another destination.',
            1,
          );
        }
        throw new CliError('OUTPUT_WRITE_FAILED', 'Unable to save the generated audio.', 1);
      }
      report.providerRequestPerformed = true;
      report.generationCompleted = true;
      report.audio = {
        mimeType: result.audio.mimeType,
        size: result.audio.size,
        ...result.audio.info,
      };
      report.usage = result.usage;
      report.processingTimeMs = result.metadata.processingTimeMs;
    }

    return { stdout: formatReport(report, json), stderr: '', exitCode: 0 };
  } catch (error) {
    if (error instanceof GeminiError) {
      providerRequestPerformed = true;
    }
    const generationCompleted = completedResult !== undefined;
    const detail =
      error instanceof GeminiError
        ? { code: error.code, message: error.message, status: error.status }
        : error instanceof CliError
          ? { code: error.code, message: error.message }
          : { code: 'EXECUTION_FAILED', message: 'Narration failed.' };
    return {
      stdout: json
        ? `${JSON.stringify({
            success: false,
            providerRequestPerformed,
            generationCompleted,
            ...(completedResult === undefined
              ? {}
              : {
                  usage: completedResult.usage,
                  processingTimeMs: completedResult.metadata.processingTimeMs,
                }),
            error: detail,
          })}\n`
        : '',
      stderr: json
        ? ''
        : `${generationCompleted ? 'Narration was generated but could not be saved.\n' : ''}Error [${detail.code}]: ${detail.message}\n`,
      exitCode: error instanceof CliError ? error.exitCode : 1,
    };
  }
}
