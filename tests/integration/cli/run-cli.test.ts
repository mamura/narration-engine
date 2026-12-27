import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { runCli } from '../../../src/cli/run-cli.ts';
import { createWavFixture } from '../../fixtures/audio/wav.ts';

const transcript = '  First paragraph.\n\nSecond paragraph.\n';
const fakeKey = 'test-cli-api-key';

function providerResponse() {
  return {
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
    modelVersion: 'gemini-3.8-flash-tts',
    usageMetadata: { promptTokenCount: 0, candidatesTokenCount: 10, totalTokenCount: 10 },
  };
}

async function setup(t: TestContext, input = 'script.txt') {
  const cwd = await mkdtemp(join(tmpdir(), 'narration-engine-cli-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, input), transcript);
  const configurationRoot = await mkdtemp(join(tmpdir(), 'narration-engine-cli-config-'));
  t.after(() => rm(configurationRoot, { recursive: true, force: true }));
  const configDirectory = join(configurationRoot, 'narration-engine');
  await mkdir(configDirectory, { recursive: true });
  const transport = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected HTTP request.');
  });
  t.after(() => transport.mock.restore());
  return {
    cwd,
    input,
    transport,
    configDirectory,
    run: (args: string[], env: NodeJS.ProcessEnv = {}) =>
      runCli(
        args,
        { HOME: join(cwd, 'isolated-home'), XDG_CONFIG_HOME: configurationRoot, ...env },
        cwd,
      ),
    respond(payload: unknown = providerResponse(), status = 200) {
      transport.mock.mockImplementation(
        async () =>
          new Response(JSON.stringify(payload), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
      );
    },
  };
}

describe('runCli', () => {
  for (const symlinkInput of [false, true]) {
    it(`should reject unauthorized paths before reading any content with symlinkInput=${symlinkInput}`, async (t) => {
      const context = await setup(t);
      await writeFile(join(context.cwd, '.env'), 'FICTITIOUS_SECRET=do-not-read');
      const input = symlinkInput ? 'alias.txt' : '.env';
      if (symlinkInput) {
        await symlink(join(context.cwd, '.env'), join(context.cwd, input));
      }
      const read = t.mock.method(fs, 'readFile');
      syncBuiltinESMExports();
      t.after(() => {
        read.mock.restore();
        syncBuiltinESMExports();
      });

      const outcome = await context.run([input, '--json'], { GEMINI_API_KEY: fakeKey });

      assert.equal(outcome.exitCode, 2);
      assert.equal(read.mock.callCount(), 0);
      assert.equal(context.transport.mock.callCount(), 0);
    });
  }

  for (const dryRun of [false, true]) {
    for (const input of ['.env', 'settings.json', 'script', 'private.pem', 'audio.wav']) {
      it(`should reject an unauthorized input ${input} with dryRun=${dryRun}`, async (t) => {
        const context = await setup(t, input);
        const privateContent = 'FICTITIOUS_SECRET=never-send-this-content';
        await writeFile(join(context.cwd, input), privateContent);
        context.respond();

        const outcome = await context.run([input, '--json', ...(dryRun ? ['--dry-run'] : [])], {
          GEMINI_API_KEY: fakeKey,
        });

        assert.equal(outcome.exitCode, 2);
        assert.equal(outcome.stderr, '');
        assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
          success: false,
          providerRequestPerformed: false,
          generationCompleted: false,
          error: { code: 'INVALID_INPUT' },
        });
        assert.ok(!outcome.stdout.includes(privateContent));
        assert.equal(context.transport.mock.callCount(), 0);
        assert.deepEqual(await readdir(context.cwd), [input]);
      });
    }
  }

  for (const dryRun of [false, true]) {
    for (const [link, target] of [
      ['script.txt', '.env'],
      ['script.md', 'settings.json'],
      ['script.txt', 'private'],
      ['settings.json', 'target.txt'],
    ] as const) {
      it(`should reject a symlink ${link} to ${target} with dryRun=${dryRun}`, async (t) => {
        const context = await setup(t);
        const privateContent = 'Fictitious confidential file contents.';
        await writeFile(join(context.cwd, target), privateContent);
        if (link === context.input) {
          await rm(join(context.cwd, link));
        }
        await symlink(join(context.cwd, target), join(context.cwd, link));
        context.respond();

        const outcome = await context.run([link, '--json', ...(dryRun ? ['--dry-run'] : [])], {
          GEMINI_API_KEY: fakeKey,
        });

        assert.equal(outcome.exitCode, 2);
        assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
          providerRequestPerformed: false,
          generationCompleted: false,
          error: { code: 'INVALID_INPUT' },
        });
        assert.equal(context.transport.mock.callCount(), 0);
        assert.ok(!outcome.stdout.includes(privateContent));
      });
    }
  }

  it('should accept symlinks when both paths have allowed extensions', async (t) => {
    const context = await setup(t, 'target.MD');
    await symlink(join(context.cwd, context.input), join(context.cwd, 'script.TXT'));

    const outcome = await context.run(['script.TXT', '--dry-run', '--json']);

    assert.equal(outcome.exitCode, 0);
    assert.equal(context.transport.mock.callCount(), 0);
  });

  it('should reject a directory even when its name has an allowed extension', async (t) => {
    const context = await setup(t);
    await mkdir(join(context.cwd, 'directory.txt'));

    const outcome = await context.run(['directory.txt', '--json']);

    assert.equal(outcome.exitCode, 2);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), { error: { code: 'INVALID_INPUT' } });
    assert.equal(context.transport.mock.callCount(), 0);
  });

  for (const dryRun of [false, true]) {
    for (const [name, bytes] of [
      ['null bytes', Buffer.from('Private\0text')],
      ['invalid UTF-8', Buffer.from([0xc3, 0x28])],
      ['truncated UTF-8', Buffer.from([0xf0, 0x9f, 0x8e])],
    ] as const) {
      it(`should reject ${name} with dryRun=${dryRun}`, async (t) => {
        const context = await setup(t);
        await writeFile(join(context.cwd, context.input), bytes);

        const outcome = await context.run(
          [context.input, '--json', ...(dryRun ? ['--dry-run'] : [])],
          {
            GEMINI_API_KEY: fakeKey,
          },
        );

        assert.equal(outcome.exitCode, 2);
        assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
          providerRequestPerformed: false,
          generationCompleted: false,
          error: { code: 'INVALID_INPUT' },
        });
        assert.equal(context.transport.mock.callCount(), 0);
        assert.ok(!outcome.stdout.includes('Private'));
      });
    }
  }

  it('should preserve valid Brazilian Portuguese, emojis and internal paragraphs', async (t) => {
    const context = await setup(t);
    const unicodeText = 'Olá, coração! 🎙️\n\nNarração em português: ação e emoção. 😊';
    await writeFile(join(context.cwd, context.input), unicodeText);
    context.respond();

    const outcome = await context.run([context.input, '--json'], { GEMINI_API_KEY: fakeKey });

    assert.equal(outcome.exitCode, 0);
    const call = context.transport.mock.calls[0];
    assert.ok(call);
    assert.partialDeepStrictEqual(JSON.parse(String(call.arguments[1]?.body)), {
      contents: [{ role: 'user', parts: [{ text: `## Transcript:\n${unicodeText}` }] }],
    });
    assert.ok(!outcome.stdout.includes(unicodeText));
  });

  for (const json of [false, true]) {
    for (const missingUsage of [false, true]) {
      it(`should retain completed generation after persistence failure with json=${json} and missingUsage=${missingUsage}`, async (t) => {
        const context = await setup(t);
        const clock = t.mock.method(performance, 'now', () => 100.125);
        clock.mock.mockImplementationOnce(() => 102.875, 1);
        t.after(() => clock.mock.restore());
        context.transport.mock.mockImplementation(async () => {
          await writeFile(join(context.cwd, 'script.wav'), 'Concurrent contents.');
          return new Response(
            JSON.stringify(
              missingUsage ? { candidates: providerResponse().candidates } : providerResponse(),
            ),
          );
        });

        const outcome = await context.run([context.input, ...(json ? ['--json'] : [])], {
          GEMINI_API_KEY: fakeKey,
        });

        assert.equal(outcome.exitCode, 1);
        assert.equal(context.transport.mock.callCount(), 1);
        if (json) {
          assert.equal(outcome.stderr, '');
          assert.deepEqual(JSON.parse(outcome.stdout), {
            success: false,
            providerRequestPerformed: true,
            generationCompleted: true,
            usage: missingUsage
              ? { inputTokens: null, outputTokens: null, totalTokens: null }
              : { inputTokens: 0, outputTokens: 10, totalTokens: 10 },
            processingTimeMs: 2.75,
            error: {
              code: 'OUTPUT_EXISTS',
              message: 'Output already exists. Choose another destination.',
            },
          });
        } else {
          assert.equal(outcome.stdout, '');
          assert.match(
            outcome.stderr,
            /^Narration was generated but could not be saved\.\nError \[OUTPUT_EXISTS\]:/,
          );
        }
        for (const secret of [fakeKey, '"buffer"', '"data"', 'First paragraph.']) {
          assert.ok(!(outcome.stdout + outcome.stderr).includes(secret));
        }
        assert.equal(
          await readFile(join(context.cwd, 'script.wav'), 'utf8'),
          'Concurrent contents.',
        );
      });
    }
  }

  for (const input of ['script.txt', 'video-01.md', 'script.TXT', 'script.MD']) {
    it(`should resolve default settings and an automatic destination for ${input}`, async (t) => {
      const context = await setup(t, input);
      const outcome = await context.run([input, '--dry-run', '--json']);
      assert.equal(outcome.exitCode, 0);
      assert.equal(outcome.stderr, '');
      assert.deepEqual(JSON.parse(outcome.stdout), {
        success: true,
        dryRun: true,
        provider: 'gemini',
        model: 'gemini-3.8-flash-tts',
        voice: 'Alnilam',
        temperature: 1,
        characters: transcript.length,
        input,
        output: `${input.split('.')[0]}.wav`,
        providerRequestPerformed: false,
        generationCompleted: false,
      });
      assert.equal(context.transport.mock.callCount(), 0);
      assert.deepEqual(await readdir(context.cwd), [input]);
    });
  }

  it('should resolve custom settings and absolute paths without creating directories', async (t) => {
    const context = await setup(t);
    const output = join(context.cwd, 'new', 'narration.wav');
    const outcome = await context.run([
      join(context.cwd, context.input),
      '-o',
      output,
      '-v',
      ' Fola ',
      '-m',
      ' custom-model ',
      '-t',
      '0',
      '-i',
      'Speak softly.',
      '--dry-run',
      '--json',
    ]);
    assert.equal(outcome.exitCode, 0);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      model: 'custom-model',
      voice: 'Fola',
      temperature: 0,
      output,
    });
    assert.equal(context.transport.mock.callCount(), 0);
    assert.deepEqual(await readdir(context.cwd), [context.input]);
  });

  it('should format a human-readable dry run without exposing the transcript', async (t) => {
    const context = await setup(t);
    const outcome = await context.run([context.input, '--dry-run']);
    assert.equal(outcome.exitCode, 0);
    for (const label of [
      'Dry run completed.',
      'Provider: gemini',
      'Model:',
      'Voice:',
      'Temperature:',
      'Input:',
      'Output:',
      'Characters:',
    ]) {
      assert.ok(outcome.stdout.includes(label));
    }
    assert.ok(!outcome.stdout.includes('First paragraph.'));
  });

  for (const args of [
    ['--help'],
    ['-h'],
    ['--version'],
    ['--help', '--json'],
    ['--version', '--json'],
  ]) {
    it(`should support ${args.join(' ')} without input or credentials`, async (t) => {
      const context = await setup(t);
      const outcome = await context.run(args);
      assert.equal(outcome.exitCode, 0);
      assert.equal(context.transport.mock.callCount(), 0);
      if (args.includes('--json')) {
        assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), { success: true });
      } else if (args.includes('--version')) {
        const { version } = JSON.parse(
          await readFile(new URL('../../../package.json', import.meta.url), 'utf8'),
        );
        assert.equal(outcome.stdout, `${version}\n`);
      } else {
        assert.match(outcome.stdout, /Usage:.*<input>/);
        assert.match(outcome.stdout, /Examples:/);
      }
    });
  }

  const failures: Array<[string, string[], string, number]> = [
    ['missing input', [], 'INVALID_ARGUMENTS', 2],
    ['unknown argument', ['script.txt', '--unknown'], 'INVALID_ARGUMENTS', 2],
    ['missing file', ['missing.txt'], 'INPUT_NOT_FOUND', 2],
    ['directory input', ['.'], 'INVALID_INPUT', 2],
    ['non-directory input parent', ['script.txt/child.txt'], 'INPUT_NOT_FOUND', 2],
    ['invalid output extension', ['script.txt', '-o', 'audio.mp3'], 'INVALID_OUTPUT', 2],
    ['empty output', ['script.txt', '--output='], 'INVALID_OUTPUT', 2],
    ['out-of-range temperature', ['script.txt', '--temperature=3'], 'INVALID_ARGUMENTS', 2],
    ['negative temperature', ['script.txt', '--temperature=-1'], 'INVALID_ARGUMENTS', 2],
    ['overflowing temperature', ['script.txt', '--temperature=1e999'], 'INVALID_ARGUMENTS', 2],
    ['blank model', ['script.txt', '--model= '], 'INVALID_ARGUMENTS', 2],
    ['blank voice', ['script.txt', '--voice= '], 'INVALID_ARGUMENTS', 2],
    ['unreadable input path', [`${'a'.repeat(300)}.txt`], 'INPUT_READ_FAILED', 1],
    [
      'uninspectable output path',
      ['script.txt', '-o', `${'a'.repeat(300)}.wav`],
      'OUTPUT_CHECK_FAILED',
      1,
    ],
    [
      'non-directory output parent',
      ['script.txt', '-o', 'script.txt/audio.wav'],
      'OUTPUT_CHECK_FAILED',
      1,
    ],
  ];
  for (const [name, args, code, exitCode] of failures) {
    it(`should report ${name} with a stable JSON error code before generation`, async (t) => {
      const context = await setup(t);
      const outcome = await context.run([...args, '--json']);
      assert.equal(outcome.exitCode, exitCode);
      assert.equal(outcome.stderr, '');
      assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
        success: false,
        providerRequestPerformed: false,
        generationCompleted: false,
        error: { code },
      });
      assert.equal(context.transport.mock.callCount(), 0);
    });
  }

  for (const text of ['', ' \n\t ']) {
    it(`should reject an empty transcript ${JSON.stringify(text)}`, async (t) => {
      const context = await setup(t);
      await writeFile(join(context.cwd, context.input), text);
      const outcome = await context.run([context.input, '--json']);
      assert.equal(outcome.exitCode, 2);
      assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
        error: { code: 'INVALID_INPUT' },
      });
      assert.equal(context.transport.mock.callCount(), 0);
    });
  }

  it('should reject input and output paths resolving to the same file', async (t) => {
    const context = await setup(t);
    const outcome = await context.run([context.input, '-o', './script.txt', '--json']);
    assert.equal(outcome.exitCode, 2);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      error: { code: 'INPUT_OUTPUT_CONFLICT' },
    });
    assert.equal(context.transport.mock.callCount(), 0);
  });

  for (const dryRun of [false, true]) {
    it(`should reject an existing destination before generation with dryRun=${dryRun}`, async (t) => {
      const context = await setup(t);
      await writeFile(join(context.cwd, 'script.wav'), 'Original contents.');
      const outcome = await context.run([
        context.input,
        '--json',
        ...(dryRun ? ['--dry-run'] : []),
      ]);
      assert.equal(outcome.exitCode, 1);
      assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
        error: { code: 'OUTPUT_EXISTS' },
      });
      assert.equal(await readFile(join(context.cwd, 'script.wav'), 'utf8'), 'Original contents.');
      assert.equal(context.transport.mock.callCount(), 0);
    });
  }

  it('should reject a dangling symlink destination before generation', async (t) => {
    const context = await setup(t);
    await symlink(join(context.cwd, 'missing'), join(context.cwd, 'script.wav'));
    const outcome = await context.run([context.input, '--json']);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), { error: { code: 'OUTPUT_EXISTS' } });
    assert.equal(context.transport.mock.callCount(), 0);
  });

  it('should report missing credentials without modifying the process environment', async (t) => {
    const context = await setup(t);
    const environment = { GEMINI_API_KEY: '   ' };
    const outcome = await context.run([context.input, '--json'], environment);
    assert.equal(outcome.exitCode, 1);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      error: { code: 'MISSING_CREDENTIAL' },
    });
    assert.deepEqual(environment, { GEMINI_API_KEY: '   ' });
    assert.equal(context.transport.mock.callCount(), 0);
  });

  it('should report a missing credential in a synthetic environment file', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.configDirectory, '.env'), 'UNRELATED=value\n');
    const outcome = await context.run([context.input, '--json']);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      error: { code: 'MISSING_CREDENTIAL' },
    });
  });

  it('should report an unreadable optional environment file safely', async (t) => {
    const context = await setup(t);
    await mkdir(join(context.configDirectory, '.env'));
    const outcome = await context.run([context.input, '--json']);
    assert.equal(outcome.exitCode, 1);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      error: { code: 'ENV_LOAD_FAILED' },
    });
  });

  it('should load only a synthetic environment file without mutating the provided environment', async (t) => {
    const context = await setup(t);
    context.respond();
    await writeFile(join(context.configDirectory, '.env'), `GEMINI_API_KEY=${fakeKey}\n`);
    const environment = {};
    const outcome = await context.run([context.input, '--json'], environment);
    assert.equal(outcome.exitCode, 0);
    assert.deepEqual(environment, {});
    const call = context.transport.mock.calls[0];
    assert.ok(call);
    assert.equal(new Headers(call.arguments[1]?.headers).get('x-goog-api-key'), fakeKey);
    assert.ok(!outcome.stdout.includes(fakeKey));
  });

  it('should prefer environment credentials and persist generated WAV bytes with custom settings', async (t) => {
    const context = await setup(t);
    context.respond();
    await mkdir(join(context.cwd, '.env'));
    const outcome = await context.run(
      [
        context.input,
        '-o',
        'audio/custom.wav',
        '-v',
        'Fola',
        '-m',
        'custom-model',
        '-t',
        '0',
        '-i',
        'Speak naturally.',
        '--json',
      ],
      { GEMINI_API_KEY: fakeKey },
    );
    assert.equal(outcome.exitCode, 0);
    assert.equal(outcome.stderr, '');
    const report: unknown = JSON.parse(outcome.stdout);
    assert.partialDeepStrictEqual(report, {
      success: true,
      dryRun: false,
      provider: 'gemini',
      model: 'custom-model',
      voice: 'Fola',
      temperature: 0,
      output: 'audio/custom.wav',
      providerRequestPerformed: true,
      generationCompleted: true,
      audio: {
        mimeType: 'audio/wav',
        size: 46,
        channels: 1,
        sampleRate: 24000,
        bitsPerSample: 16,
        dataSize: 2,
        durationSeconds: 1 / 24000,
      },
      usage: { inputTokens: 0, outputTokens: 10, totalTokens: 10 },
    });
    assert.deepEqual(await readFile(join(context.cwd, 'audio/custom.wav')), createWavFixture());
    const call = context.transport.mock.calls[0];
    assert.ok(call);
    assert.partialDeepStrictEqual(JSON.parse(String(call.arguments[1]?.body)), {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `## Style Instructions:\nSpeak naturally.\n\n## Transcript:\n${transcript.trim()}`,
            },
          ],
        },
      ],
    });
    for (const secret of [fakeKey, 'First paragraph.', '"buffer"', '"headers"']) {
      assert.ok(!outcome.stdout.includes(secret));
    }
  });

  it('should format human-readable audio properties and token consumption', async (t) => {
    const context = await setup(t);
    context.respond();
    const outcome = await context.run([context.input], { GEMINI_API_KEY: fakeKey });
    assert.equal(outcome.exitCode, 0);
    for (const label of [
      'Narration saved.',
      'Duration:',
      'Sample rate: 24000 Hz',
      'Channels: 1',
      'Resolution: 16 bits',
      'File size: 46 bytes',
      'Input tokens: 0',
      'Output tokens: 10',
      'Total tokens: 10',
      'Processing time:',
    ]) {
      assert.ok(outcome.stdout.includes(label));
    }
  });

  for (const json of [false, true]) {
    it(`should preserve absent consumption metadata with json=${json}`, async (t) => {
      const context = await setup(t);
      context.respond({ candidates: providerResponse().candidates });
      const outcome = await context.run([context.input, ...(json ? ['--json'] : [])], {
        GEMINI_API_KEY: fakeKey,
      });
      assert.equal(outcome.exitCode, 0);
      if (json) {
        assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
          usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        });
      } else {
        assert.match(
          outcome.stdout,
          /Input tokens: unavailable\nOutput tokens: unavailable\nTotal tokens: unavailable/,
        );
      }
    });
  }

  for (const json of [false, true]) {
    it(`should preserve classified Gemini errors without exposing raw SDK data with json=${json}`, async (t) => {
      const context = await setup(t);
      context.respond(
        {
          error: {
            code: 429,
            message: `${fakeKey} private provider detail`,
            status: 'RESOURCE_EXHAUSTED',
          },
        },
        429,
      );
      const outcome = await context.run([context.input, ...(json ? ['--json'] : [])], {
        GEMINI_API_KEY: fakeKey,
      });
      assert.equal(outcome.exitCode, 1);
      if (json) {
        assert.equal(outcome.stderr, '');
        assert.deepEqual(JSON.parse(outcome.stdout), {
          success: false,
          providerRequestPerformed: true,
          generationCompleted: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Gemini usage limit exceeded.',
            status: 429,
          },
        });
      } else {
        assert.equal(outcome.stdout, '');
        assert.equal(outcome.stderr, 'Error [RATE_LIMIT_EXCEEDED]: Gemini usage limit exceeded.\n');
      }
      assert.ok(!(outcome.stdout + outcome.stderr).includes(fakeKey));
      assert.equal(context.transport.mock.callCount(), 1);
    });
  }

  it('should sanitize unexpected transport errors', async (t) => {
    const context = await setup(t);
    const outcome = await context.run([context.input, '--json'], { GEMINI_API_KEY: fakeKey });
    assert.equal(outcome.exitCode, 1);
    assert.deepEqual(JSON.parse(outcome.stdout), {
      success: false,
      providerRequestPerformed: null,
      generationCompleted: false,
      error: { code: 'EXECUTION_FAILED', message: 'Narration failed.' },
    });
  });

  it('should reject invalid provider audio without persisting a file', async (t) => {
    const context = await setup(t);
    context.respond({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: 'audio/wav',
                  data: Buffer.from('invalid').toString('base64'),
                },
              },
            ],
          },
        },
      ],
    });
    const outcome = await context.run([context.input, '--json'], { GEMINI_API_KEY: fakeKey });
    assert.equal(outcome.exitCode, 1);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      error: { code: 'EXECUTION_FAILED' },
    });
    assert.deepEqual(await readdir(context.cwd), [context.input]);
  });

  it('should retain exclusive creation when a destination appears during generation', async (t) => {
    const context = await setup(t);
    context.transport.mock.mockImplementation(async () => {
      await writeFile(join(context.cwd, 'script.wav'), 'Concurrent contents.');
      return new Response(JSON.stringify(providerResponse()));
    });
    const outcome = await context.run([context.input, '--json'], { GEMINI_API_KEY: fakeKey });
    assert.equal(outcome.exitCode, 1);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), { error: { code: 'OUTPUT_EXISTS' } });
    assert.equal(await readFile(join(context.cwd, 'script.wav'), 'utf8'), 'Concurrent contents.');
  });

  it('should report filesystem write failures without leaking internal errors', async (t) => {
    const context = await setup(t);
    const clock = t.mock.method(performance, 'now', () => 100);
    t.after(() => clock.mock.restore());
    context.transport.mock.mockImplementation(async () => {
      await writeFile(join(context.cwd, 'blocked'), 'Blocking parent file.');
      return new Response(JSON.stringify(providerResponse()));
    });
    const outcome = await context.run([context.input, '-o', 'blocked/nested/audio.wav', '--json'], {
      GEMINI_API_KEY: fakeKey,
    });
    assert.equal(outcome.exitCode, 1);
    assert.partialDeepStrictEqual(JSON.parse(outcome.stdout), {
      success: false,
      providerRequestPerformed: true,
      generationCompleted: true,
      usage: { inputTokens: 0, outputTokens: 10, totalTokens: 10 },
      processingTimeMs: 0,
      error: { code: 'OUTPUT_WRITE_FAILED' },
    });
  });
});
