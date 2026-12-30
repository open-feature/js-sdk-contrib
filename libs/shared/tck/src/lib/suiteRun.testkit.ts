import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const project = join(__dirname, '..', '..');

/** One test of a run, as Jest's `--json` output describes it. */
export interface RanTest {
  title: string;
  status: string;
  ancestorTitles: string[];
}

export interface Run {
  status: number | null;
  output: string;
  /** Every test of every file, where Jest got as far as reporting them. */
  tests: RanTest[];
}

/**
 * Runs Jest as a command, for what only a whole run shows: how hooks, filters, retries and several
 * files behave together. `files` are relative to the project; `args` go to Jest as they are.
 *
 * The suites under fixtures/suites are meant to be run this way only, so no other run matches them.
 */
export function runJest(files: readonly string[], args: readonly string[] = [], env: NodeJS.ProcessEnv = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), 'tck-run-'));
  const results = join(dir, 'results.json');
  try {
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
        '--json',
        `--outputFile=${results}`,
        '--runTestsByPath',
        ...files.map((file) => join(project, file)),
        ...args,
      ],
      { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', ...env } },
    );
    const report = JSON.parse(readFileSync(results, 'utf8')) as {
      testResults: Array<{ assertionResults: RanTest[] }>;
    };
    return {
      status,
      output: `${stdout}${stderr}`,
      tests: report.testResults.flatMap(({ assertionResults }) => assertionResults),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
