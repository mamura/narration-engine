import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { parseEnv } from 'node:util';

describe('Environment template', () => {
  it('should declare GEMINI_API_KEY without a default value', async () => {
    const content = await readFile(new URL('../../.env.example', import.meta.url), 'utf8');

    const environment = parseEnv(content);

    assert.equal(environment.GEMINI_API_KEY, '');
  });
});
