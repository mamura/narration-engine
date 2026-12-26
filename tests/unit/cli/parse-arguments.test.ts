import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CliError, hasErrorCode } from '../../../src/cli/cli-error.ts';
import { parseArguments } from '../../../src/cli/parse-arguments.ts';

describe('parseArguments', () => {
  it('should accept an input path with omitted optional settings', () => {
    assert.deepEqual(parseArguments(['script.txt']), {
      kind: 'narrate',
      input: 'script.txt',
      output: undefined,
      dryRun: false,
      settings: {},
    });
  });

  for (const names of [
    ['--output', '--voice', '--model', '--temperature', '--instructions'],
    ['-o', '-v', '-m', '-t', '-i'],
  ]) {
    it(`should parse all options using ${names.join(', ')}`, () => {
      const args = ['script.txt'];
      const values = ['custom.wav', 'Fola', 'custom-model', '0.8', 'Speak naturally.'];
      names.forEach((name, index) => args.push(name, String(values[index])));
      assert.deepEqual(parseArguments([...args, '--dry-run', '--json']), {
        kind: 'narrate',
        input: 'script.txt',
        output: 'custom.wav',
        dryRun: true,
        settings: {
          model: 'custom-model',
          voice: 'Fola',
          temperature: 0.8,
          instructions: 'Speak naturally.',
        },
      });
    });
  }

  for (const [value, expected] of [
    ['0', 0],
    ['.8', 0.8],
    ['1e-1', 0.1],
    ['+1', 1],
    [' 0 ', 0],
  ] as const) {
    it(`should accept decimal temperature ${JSON.stringify(value)}`, () => {
      const result = parseArguments(['script.txt', '--temperature', value]);
      assert.equal(result.kind, 'narrate');
      assert.ok('settings' in result);
      assert.equal(result.settings.temperature, expected);
    });
  }

  for (const args of [
    [],
    [' '],
    ['one.txt', 'two.txt'],
    ['script.txt', '--unknown'],
    ['script.txt', '--api-key', 'fake-key'],
    ['script.txt', '--output'],
    ['script.txt', '--voice'],
    ['script.txt', '--model'],
    ['script.txt', '--temperature'],
    ['script.txt', '--instructions'],
    ['script.txt', '--json=true'],
    ...['', ' ', 'NaN', 'Infinity', '0x1', '1,2', '1abc', '1 2', '--voice'].map((value) => [
      'script.txt',
      `--temperature=${value}`,
    ]),
  ]) {
    it(`should reject invalid arguments ${JSON.stringify(args)}`, () => {
      assert.throws(
        () => parseArguments(args),
        (error: unknown) => {
          assert.ok(error instanceof CliError);
          assert.equal(error.code, 'INVALID_ARGUMENTS');
          assert.equal(error.exitCode, 2);
          return true;
        },
      );
    });
  }

  for (const args of [['--help'], ['-h']]) {
    it(`should support help without an input using ${args[0]}`, () => {
      assert.deepEqual(parseArguments(args), { kind: 'help' });
    });
  }

  it('should support version without an input', () => {
    assert.deepEqual(parseArguments(['--version']), { kind: 'version' });
  });

  it('should accept a dash-prefixed input after the option separator', () => {
    const result = parseArguments(['--dry-run', '--', '-script.txt']);
    assert.ok('input' in result);
    assert.equal(result.input, '-script.txt');
  });
});

describe('hasErrorCode', () => {
  it('should identify filesystem error codes without matching messages', () => {
    const error = Object.assign(new Error('Unrelated text.'), { code: 'ENOENT' });
    assert.equal(hasErrorCode(error, 'ENOENT'), true);
    assert.equal(hasErrorCode(error, 'EEXIST'), false);
    assert.equal(hasErrorCode(new Error('ENOENT'), 'ENOENT'), false);
    assert.equal(hasErrorCode(null, 'ENOENT'), false);
  });
});
