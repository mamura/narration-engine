import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { readCredential } from '../../../src/cli/read-credential.ts';

async function setup(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'narration-engine-credentials-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = join(directory, 'home');
  const config = join(home, '.config', 'narration-engine');
  const repository = join(directory, 'repository');
  const external = join(directory, 'external project');
  await Promise.all([mkdir(config, { recursive: true }), mkdir(repository), mkdir(external)]);
  return { directory, home, config, repository, external };
}

function mockHomedir(t: TestContext, value: string) {
  const home = t.mock.method(os, 'homedir', () => value);
  syncBuiltinESMExports();
  t.after(() => {
    home.mock.restore();
    syncBuiltinESMExports();
  });
  return home;
}

describe('readCredential', () => {
  for (const homeValue of ['', 'relative-home', undefined]) {
    it(`should use an absolute OS home when HOME is ${JSON.stringify(homeValue)}`, async (t) => {
      const context = await setup(t);
      await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-os-home-key\n');
      const home = mockHomedir(t, context.home);

      assert.equal(
        await readCredential({ HOME: homeValue }, context.external, context.repository),
        'fake-os-home-key',
      );
      assert.equal(home.mock.callCount(), 1);
    });
  }

  it('should prefer an absolute environment HOME without consulting the OS home', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-home-key\n');
    const home = mockHomedir(t, 'invalid-os-home');

    assert.equal(
      await readCredential({ HOME: context.home }, context.external, context.repository),
      'fake-home-key',
    );
    assert.equal(home.mock.callCount(), 0);
  });

  for (const homeValue of ['', 'relative-home', undefined]) {
    for (const osHome of ['', 'relative-os-home']) {
      it(`should ignore working-directory configuration with HOME=${JSON.stringify(homeValue)} and OS home=${JSON.stringify(osHome)}`, async (t) => {
        const context = await setup(t);
        mockHomedir(t, osHome);
        for (const candidate of ['', 'relative-home', 'relative-os-home']) {
          const config = join(context.external, candidate, '.config/narration-engine');
          await mkdir(config, { recursive: true });
          await writeFile(join(config, '.env'), 'GEMINI_API_KEY=fake-working-directory-key\n');
        }
        const originalDirectory = process.cwd();
        try {
          process.chdir(context.external);
          await assert.rejects(
            readCredential({ HOME: homeValue }, context.external, context.repository),
            { code: 'MISSING_CREDENTIAL', exitCode: 1 },
          );
        } finally {
          process.chdir(originalDirectory);
        }
      });
    }
  }

  it('should retain the authorized repository fallback when neither HOME source is absolute', async (t) => {
    const context = await setup(t);
    mockHomedir(t, 'relative-os-home');
    await writeFile(join(context.repository, '.env'), 'GEMINI_API_KEY=fake-repository-key\n');

    assert.equal(
      await readCredential({ HOME: '' }, context.repository, context.repository),
      'fake-repository-key',
    );
  });

  it('should prefer absolute XDG configuration without consulting an invalid HOME', async (t) => {
    const context = await setup(t);
    const xdg = join(context.directory, 'xdg');
    await mkdir(join(xdg, 'narration-engine'), { recursive: true });
    await writeFile(join(xdg, 'narration-engine/.env'), 'GEMINI_API_KEY=fake-xdg-key\n');
    const home = mockHomedir(t, 'relative-os-home');

    assert.equal(
      await readCredential(
        { HOME: 'relative-home', XDG_CONFIG_HOME: xdg },
        context.external,
        context.repository,
      ),
      'fake-xdg-key',
    );
    assert.equal(home.mock.callCount(), 0);
  });

  it('should prefer an environment key without reading credential files', async (t) => {
    const context = await setup(t);
    await mkdir(join(context.config, '.env'));
    await mkdir(join(context.repository, '.env'));

    assert.equal(
      await readCredential(
        { HOME: context.home, GEMINI_API_KEY: ' fake-env-key ' },
        context.repository,
        context.repository,
      ),
      'fake-env-key',
    );
  });

  it('should use the default user configuration before repository credentials', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-user-key\n');
    await writeFile(join(context.repository, '.env'), 'GEMINI_API_KEY=fake-repo-key\n');

    assert.equal(
      await readCredential({ HOME: context.home }, context.repository, context.repository),
      'fake-user-key',
    );
  });

  it('should honor an absolute XDG_CONFIG_HOME instead of the default user directory', async (t) => {
    const context = await setup(t);
    const xdg = join(context.directory, 'custom config');
    await mkdir(join(xdg, 'narration-engine'), { recursive: true });
    await writeFile(join(xdg, 'narration-engine', '.env'), 'GEMINI_API_KEY=fake-xdg-key\n');
    await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-home-key\n');

    assert.equal(
      await readCredential(
        { HOME: context.home, XDG_CONFIG_HOME: xdg },
        context.external,
        context.repository,
      ),
      'fake-xdg-key',
    );
  });

  for (const xdg of ['', 'relative-config']) {
    it(`should ignore a non-absolute XDG_CONFIG_HOME ${JSON.stringify(xdg)}`, async (t) => {
      const context = await setup(t);
      await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-home-key\n');

      assert.equal(
        await readCredential(
          { HOME: context.home, XDG_CONFIG_HOME: xdg },
          context.external,
          context.repository,
        ),
        'fake-home-key',
      );
    });
  }

  it('should fall back to the operating system home without reading the real user configuration', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.config, '.env'), 'GEMINI_API_KEY=fake-os-home-key\n');
    const home = t.mock.method(os, 'homedir', () => context.home);
    syncBuiltinESMExports();
    t.after(() => {
      home.mock.restore();
      syncBuiltinESMExports();
    });

    assert.equal(
      await readCredential({}, context.external, context.repository),
      'fake-os-home-key',
    );
  });

  for (const userContent of [undefined, 'UNRELATED=value\n', 'GEMINI_API_KEY=\n']) {
    it(`should use repository credentials only at the repository root with userContent=${JSON.stringify(userContent)}`, async (t) => {
      const context = await setup(t);
      if (userContent !== undefined) {
        await writeFile(join(context.config, '.env'), userContent);
      }
      await writeFile(join(context.repository, '.env'), 'GEMINI_API_KEY=fake-repo-key\n');

      assert.equal(
        await readCredential(
          { HOME: context.home, GEMINI_API_KEY: ' ' },
          context.repository,
          context.repository,
        ),
        'fake-repo-key',
      );
    });
  }

  for (const insideRepository of [false, true]) {
    it(`should not search working-directory or ancestor credentials with insideRepository=${insideRepository}`, async (t) => {
      const context = await setup(t);
      const parent = insideRepository ? context.repository : context.external;
      const cwd = join(parent, 'nested');
      await mkdir(cwd);
      await mkdir(join(cwd, '.env'));
      await mkdir(join(parent, '.env'));

      await assert.rejects(readCredential({ HOME: context.home }, cwd, context.repository), {
        code: 'MISSING_CREDENTIAL',
        exitCode: 1,
      });
    });
  }

  it('should report absent credentials without modifying the supplied environment', async (t) => {
    const context = await setup(t);
    const environment = { HOME: context.home };

    await assert.rejects(readCredential(environment, context.repository, context.repository), {
      code: 'MISSING_CREDENTIAL',
      exitCode: 1,
    });

    assert.deepEqual(environment, { HOME: context.home });
  });

  it('should report an empty repository configuration safely', async (t) => {
    const context = await setup(t);
    await writeFile(join(context.repository, '.env'), 'UNRELATED=value\n');

    await assert.rejects(
      readCredential({ HOME: context.home }, context.repository, context.repository),
      { code: 'MISSING_CREDENTIAL' },
    );
  });

  it('should report an unreadable user configuration without falling back silently', async (t) => {
    const context = await setup(t);
    await mkdir(join(context.config, '.env'));
    await writeFile(join(context.repository, '.env'), 'GEMINI_API_KEY=fake-repo-key\n');

    await assert.rejects(
      readCredential({ HOME: context.home }, context.repository, context.repository),
      { code: 'ENV_LOAD_FAILED', exitCode: 1 },
    );
  });
});
