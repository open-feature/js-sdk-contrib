import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const project = join(__dirname, '..', '..');

/**
 * Runs Jest as a command, for what only a whole run shows: how hooks, filters and several files
 * behave together. `files` are relative to the project; `args` go to Jest as they are.
 *
 * The suites under fixtures/suites are meant to be run this way only, so no other run matches them.
 */
export function runJest(files: readonly string[], ...args: string[]): { status: number | null; output: string } {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      require.resolve('jest/bin/jest'),
      '--config',
      join(project, 'jest.config.ts'),
      '--testMatch',
      '**/fixtures/suites/*.suite.ts',
      '**/src/**/*.spec.ts',
      '--runInBand',
      '--runTestsByPath',
      ...files.map((file) => join(project, file)),
      ...args,
    ],
    { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } },
  );
  return { status, output: `${stdout}${stderr}` };
}
