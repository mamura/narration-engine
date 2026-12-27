import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { parseEnv } from 'node:util';

import { CliError, hasErrorCode } from './cli-error.ts';

async function readCredentialFile(filePath: string): Promise<string | undefined> {
  try {
    return parseEnv(await readFile(filePath, 'utf8')).GEMINI_API_KEY?.trim();
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) {
      throw new CliError('ENV_LOAD_FAILED', 'Unable to load a credential file.', 1);
    }
    return undefined;
  }
}

export async function readCredential(
  environment: NodeJS.ProcessEnv,
  cwd: string,
  repositoryRoot: string = resolve(import.meta.dirname, '../..'),
): Promise<string> {
  const environmentKey = environment.GEMINI_API_KEY?.trim();
  if (environmentKey) {
    return environmentKey;
  }

  const xdg = environment.XDG_CONFIG_HOME;
  let configDirectory: string | undefined;
  if (xdg && isAbsolute(xdg)) {
    configDirectory = xdg;
  } else {
    const environmentHome = environment.HOME;
    const home = environmentHome && isAbsolute(environmentHome) ? environmentHome : homedir();
    if (isAbsolute(home)) {
      configDirectory = resolve(home, '.config');
    }
  }
  if (configDirectory !== undefined) {
    const userKey = await readCredentialFile(resolve(configDirectory, 'narration-engine/.env'));
    if (userKey) {
      return userKey;
    }
  }

  if (resolve(cwd) === resolve(repositoryRoot)) {
    const repositoryKey = await readCredentialFile(resolve(repositoryRoot, '.env'));
    if (repositoryKey) {
      return repositoryKey;
    }
  }

  throw new CliError('MISSING_CREDENTIAL', 'GEMINI_API_KEY is required for generation.', 1);
}
