import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createWavFixture } from '../../fixtures/audio/wav.ts';

const repository = fileURLToPath(new URL('../../../', import.meta.url));

async function setup(t: TestContext, simulateGeneration = false) {
  const directory = await mkdtemp(join(tmpdir(), 'narration-engine-local-install-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bin = join(directory, 'local bin');
  const cwd = join(directory, 'external project');
  const home = join(directory, 'isolated home');
  await Promise.all([mkdir(bin), mkdir(cwd), mkdir(home)]);
  const repositoryLink = join(directory, 'checkout with spaces');
  await symlink(repository, repositoryLink);
  await symlink(join(repositoryLink, 'src/cli/main.ts'), join(bin, 'narration-engine'));
  const input = 'script with spaces.txt';
  await writeFile(join(cwd, input), 'Olá, mundo!\n');
  const loader = join(directory, 'transport.mjs');
  const response = {
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/wav',
                data: createWavFixture().toString('base64'),
              },
            },
          ],
        },
      },
    ],
  };
  await writeFile(
    loader,
    simulateGeneration
      ? `
globalThis.fetch = async (_url, options) => {
  if (new Headers(options.headers).get('x-goog-api-key') !== process.env.EXPECTED_TEST_KEY) {
    throw new Error('Unexpected test credential source.');
  }
  return new Response(${JSON.stringify(JSON.stringify(response))});
};
`
      : 'globalThis.fetch = async () => { throw new Error("HTTP is disabled in installation tests."); };\n',
  );
  return {
    directory,
    cwd,
    home,
    input,
    async execute(args: string[], environment: NodeJS.ProcessEnv = {}) {
      const stdoutPath = join(directory, 'stdout.log');
      const stderrPath = join(directory, 'stderr.log');
      const stdoutFile = await open(stdoutPath, 'w');
      try {
        const stderrFile = await open(stderrPath, 'w');
        try {
          const status = await new Promise<number>((resolve, reject) => {
            const child = spawn('narration-engine', args, {
              cwd,
              env: {
                HOME: home,
                PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
                NODE_OPTIONS: `--import=${pathToFileURL(loader).href}`,
                ...environment,
                ...(process.env.NODE_V8_COVERAGE === undefined
                  ? {}
                  : { NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE }),
              },
              stdio: ['ignore', stdoutFile.fd, stderrFile.fd],
              timeout: 10000,
            });
            child.once('error', reject);
            child.once('close', (code) => {
              if (code === null)
                reject(new Error('Installed command terminated without an exit code.'));
              else resolve(code);
            });
          });
          return {
            status,
            stdout: await readFile(stdoutPath, 'utf8'),
            stderr: await readFile(stderrPath, 'utf8'),
          };
        } finally {
          await stderrFile.close();
        }
      } finally {
        await stdoutFile.close();
      }
    },
  };
}

describe('temporary local installation', () => {
  it('should declare an executable native TypeScript entry point', async () => {
    const metadata = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'));
    assert.deepEqual(metadata.bin, { 'narration-engine': './src/cli/main.ts' });
    const entry = join(repository, metadata.bin['narration-engine']);
    assert.match(await readFile(entry, 'utf8'), /^#!\/usr\/bin\/env node\n/);
    assert.notEqual((await stat(entry)).mode & 0o111, 0);
  });

  it('should resolve the package version through an external executable symlink', async (t) => {
    const context = await setup(t);
    const metadata = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'));
    const result = await context.execute(['--version']);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, `${metadata.version}\n`);
    assert.equal(result.stderr, '');
  });

  it('should show command and npm usage outside the checkout without credentials', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['--help']);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Usage: narration-engine <input>/);
    assert.match(result.stdout, /npm run narrate -- <input>/);
    assert.equal(result.stderr, '');
  });

  it('should dry-run relative input and automatic output paths containing spaces', async (t) => {
    const context = await setup(t);
    const result = await context.execute([context.input, '--dry-run', '--json']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: true,
      dryRun: true,
      input: context.input,
      output: 'script with spaces.wav',
      providerRequestPerformed: false,
      generationCompleted: false,
    });
    assert.deepEqual(await readdir(context.cwd), [context.input]);
  });

  it('should dry-run a relative custom destination without creating directories', async (t) => {
    const context = await setup(t);
    const result = await context.execute([
      context.input,
      '--output',
      'audio folder/my narration.wav',
      '--dry-run',
      '--json',
    ]);
    assert.equal(result.status, 0);
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      output: 'audio folder/my narration.wav',
    });
    assert.deepEqual(await readdir(context.cwd), [context.input]);
  });

  it('should use user configuration and persist relative output outside the checkout with simulated HTTP', async (t) => {
    const context = await setup(t, true);
    const config = join(context.home, '.config/narration-engine');
    await mkdir(config, { recursive: true });
    await writeFile(join(config, '.env'), 'GEMINI_API_KEY=fake-user-key\n');
    await writeFile(join(context.cwd, '.env'), 'GEMINI_API_KEY=fake-external-key\n');
    const result = await context.execute(
      [context.input, '-o', 'audio folder/result.wav', '--json'],
      { EXPECTED_TEST_KEY: 'fake-user-key' },
    );
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: true,
      generationCompleted: true,
      output: 'audio folder/result.wav',
    });
    assert.deepEqual(
      await readFile(join(context.cwd, 'audio folder/result.wav')),
      createWavFixture(),
    );
    assert.ok(!result.stdout.includes('fake-user-key'));
  });

  it('should load an absolute XDG_CONFIG_HOME outside the checkout', async (t) => {
    const context = await setup(t, true);
    const xdg = join(context.directory, 'xdg config');
    await mkdir(join(xdg, 'narration-engine'), { recursive: true });
    await writeFile(join(xdg, 'narration-engine/.env'), 'GEMINI_API_KEY=fake-xdg-key\n');
    const result = await context.execute([context.input, '--json'], {
      XDG_CONFIG_HOME: xdg,
      EXPECTED_TEST_KEY: 'fake-xdg-key',
    });
    assert.equal(result.status, 0);
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), { success: true });
  });

  it('should prefer environment credentials without reading an invalid user config', async (t) => {
    const context = await setup(t, true);
    await mkdir(join(context.home, '.config/narration-engine/.env'), { recursive: true });
    const result = await context.execute([context.input, '--json'], {
      GEMINI_API_KEY: 'fake-env-key',
      EXPECTED_TEST_KEY: 'fake-env-key',
    });
    assert.equal(result.status, 0);
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), { success: true });
  });

  it('should report absent credentials using isolated user configuration', async (t) => {
    const context = await setup(t);
    const result = await context.execute([context.input, '--json']);
    assert.equal(result.status, 1);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: false,
      providerRequestPerformed: false,
      error: { code: 'MISSING_CREDENTIAL' },
    });
  });

  it('should never load a credential file from an external working directory', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.cwd, '.env'), 'GEMINI_API_KEY=fake-external-key\n');
    const result = await context.execute([context.input, '--json']);
    assert.equal(result.status, 1);
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      error: { code: 'MISSING_CREDENTIAL' },
      providerRequestPerformed: false,
    });
    assert.ok(!result.stdout.includes('fake-external-key'));
  });
});
