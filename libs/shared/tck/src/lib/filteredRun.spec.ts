import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * A run narrowed with `jest -t` executes part of the canonical set, and Jest reports it as green with
 * the rest skipped. That only shows in a whole Jest run, so this starts one.
 */
describe('a filtered run', () => {
  const project = join(__dirname, '..', '..');

  function run(pattern: string): { status: number | null; output: string } {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        require.resolve('jest/bin/jest'),
        '--config',
        join(project, 'jest.config.ts'),
        join(__dirname, 'inMemory.spec.ts'),
        '--testNamePattern',
        pattern,
      ],
      { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } },
    );
    return { status, output: `${stdout}${stderr}` };
  }

  it('fails when it ran only some of the canonical scenarios', () => {
    const { status, output } = run('A provider identifies itself by name');

    expect(output).toMatch(/\d+ of \d+ canonical scenarios did not run/);
    expect(status).toBe(1);
  }, 60_000);
});
