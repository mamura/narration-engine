import { parseArgs } from 'node:util';

import { CliError } from './cli-error.ts';

export function parseArguments(args: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      strict: true,
      options: {
        output: { type: 'string', short: 'o' },
        voice: { type: 'string', short: 'v' },
        model: { type: 'string', short: 'm' },
        temperature: { type: 'string', short: 't' },
        instructions: { type: 'string', short: 'i' },
        'dry-run': { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean' },
      },
    });
  } catch {
    throw new CliError('INVALID_ARGUMENTS', 'Invalid or missing option. Use --help for usage.', 2);
  }

  const { values, positionals } = parsed;
  if (positionals.length > 1) {
    throw new CliError('INVALID_ARGUMENTS', 'Only one input script is allowed.', 2);
  }
  if (values.help) {
    return { kind: 'help' } as const;
  }
  if (values.version) {
    return { kind: 'version' } as const;
  }
  const input = positionals[0];
  if (!input?.trim()) {
    throw new CliError('INVALID_ARGUMENTS', 'An input script path is required.', 2);
  }

  let temperature: number | undefined;
  if (values.temperature !== undefined) {
    const value = values.temperature.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) {
      throw new CliError(
        'INVALID_ARGUMENTS',
        'Temperature must use a decimal numeric representation.',
        2,
      );
    }
    temperature = Number(value);
  }

  return {
    kind: 'narrate' as const,
    input,
    output: values.output,
    dryRun: values['dry-run'] ?? false,
    settings: {
      ...(values.model === undefined ? {} : { model: values.model }),
      ...(values.voice === undefined ? {} : { voice: values.voice }),
      ...(temperature === undefined ? {} : { temperature }),
      ...(values.instructions === undefined ? {} : { instructions: values.instructions }),
    },
  };
}
