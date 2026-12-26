import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createWavFixture } from '../../fixtures/audio/wav.ts';

const entryPoint = fileURLToPath(new URL('../../../src/cli/main.ts', import.meta.url));

async function setup(t: TestContext, simulateGeneration = false) {
  const cwd = await mkdtemp(join(tmpdir(), 'narration-engine-cli-main-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'hello-world.txt'), 'Olá, mundo!\n');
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
  const loader = join(cwd, 'transport.mjs');
  await writeFile(
    loader,
    simulateGeneration
      ? `globalThis.fetch = async () => new Response(${JSON.stringify(JSON.stringify(response))});\n`
      : 'globalThis.fetch = async () => { throw new Error("HTTP is disabled in CLI tests."); };\n',
  );
  return {
    cwd,
    async execute(args: string[], environment: NodeJS.ProcessEnv = {}) {
      // File-backed stdio also works in environments that restrict pipe writes.
      const stdoutPath = join(cwd, 'stdout.log');
      const stderrPath = join(cwd, 'stderr.log');
      const stdoutFile = await open(stdoutPath, 'w');
      try {
        const stderrFile = await open(stderrPath, 'w');
        try {
          const status = await new Promise<number>((resolve, reject) => {
            const child = spawn(process.execPath, ['--import', loader, entryPoint, ...args], {
              cwd,
              // Inherit coverage instrumentation only; never inherit ambient credentials.
              env: {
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
              if (code === null) {
                reject(new Error('CLI subprocess terminated without an exit code.'));
              } else {
                resolve(code);
              }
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

describe('CLI entry point', () => {
  it('should print help and exit successfully without credentials', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['--help']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.match(result.stdout, /Usage: npm run narrate -- <input>/);
    assert.match(result.stdout, /--dry-run/);
    assert.match(result.stdout, /Examples:/);
  });

  it('should print the real package version without credentials', async (t) => {
    const context = await setup(t);
    const { version } = JSON.parse(
      await readFile(new URL('../../../package.json', import.meta.url), 'utf8'),
    );
    const result = await context.execute(['--version']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, `${version}\n`);
  });

  it('should print a single dry-run JSON document without credentials or persistence', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['hello-world.txt', '--dry-run', '--json']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      success: true,
      dryRun: true,
      provider: 'gemini',
      model: 'gemini-3.8-flash-tts',
      voice: 'Alnilam',
      temperature: 1,
      characters: 12,
      input: 'hello-world.txt',
      output: 'hello-world.wav',
      providerRequestPerformed: false,
    });
    assert.deepEqual(await readdir(context.cwd), [
      'hello-world.txt',
      'stderr.log',
      'stdout.log',
      'transport.mjs',
    ]);
  });

  it('should print human-readable errors to stderr and use exit code 2', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['--unknown']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^Error \[INVALID_ARGUMENTS\]:/);
    assert.ok(!result.stderr.includes(' at '));
  });

  it('should print only structured JSON for invalid arguments and use exit code 2', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['--unknown', '--json']);
    assert.equal(result.status, 2);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: false,
      error: { code: 'INVALID_ARGUMENTS' },
    });
  });

  it('should use exit code 1 for missing credentials', async (t) => {
    const context = await setup(t);
    const result = await context.execute(['hello-world.txt', '--json']);
    assert.equal(result.status, 1);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: false,
      error: { code: 'MISSING_CREDENTIAL' },
    });
  });

  it('should generate with simulated HTTP, persist real WAV bytes and omit sensitive data', async (t) => {
    const context = await setup(t, true);
    const result = await context.execute(['hello-world.txt', '--json'], {
      GEMINI_API_KEY: 'test-entry-api-key',
    });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.partialDeepStrictEqual(JSON.parse(result.stdout), {
      success: true,
      dryRun: false,
      output: 'hello-world.wav',
      audio: { size: 46 },
      usage: { inputTokens: null, outputTokens: null, totalTokens: null },
    });
    assert.deepEqual(await readFile(join(context.cwd, 'hello-world.wav')), createWavFixture());
    assert.ok(!result.stdout.includes('test-entry-api-key'));
    assert.ok(!result.stdout.includes('Olá, mundo!'));
    assert.ok(!result.stdout.includes('"buffer"'));
  });
});
