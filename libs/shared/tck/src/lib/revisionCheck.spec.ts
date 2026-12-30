import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { revisionProblem } from './revisionCheck';
import { runJest } from './suiteRun.testkit';

/** Git, told nothing about the repository by the environment, and needing no configuration. */
const git = (cwd: string, ...args: string[]): string => {
  const env = { ...process.env };
  delete env['GIT_DIR'];
  delete env['GIT_WORK_TREE'];
  delete env['GIT_INDEX_FILE'];
  return execFileSync(
    'git',
    ['-c', 'user.name=tck', '-c', 'user.email=tck@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, env, encoding: 'utf8' },
  ).trim();
};

describe('the revision check', () => {
  let dir: string;
  let spec: string;
  let features: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tck-revision-'));
    spec = join(dir, 'spec');
    features = join(spec, 'specification', 'assets', 'provider-tck', 'gherkin');
    mkdirSync(features, { recursive: true });
    writeFileSync(join(features, 'a.feature'), 'Feature: a\n', 'utf8');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Makes `spec` a checkout and returns the commit it is at. */
  const commit = (): string => {
    git(spec, 'init', '--quiet');
    git(spec, 'add', '.');
    git(spec, 'commit', '--quiet', '--no-verify', '-m', 'assets');
    return git(spec, 'rev-parse', 'HEAD');
  };

  it('passes where the assets are those of the recorded revision', () => {
    expect(revisionProblem(features, commit())).toBeUndefined();
  });

  it('finds a checkout at another revision, and one that records none', () => {
    const head = commit();
    const other = '0'.repeat(40);

    expect(revisionProblem(features, other)).toContain(`the assets are at ${head} of open-feature/spec`);
    expect(revisionProblem(features, other)).toContain(`this library records ${other}`);
    expect(revisionProblem(features, '')).toContain('this library records no revision');
  });

  it.each([
    ['changed', 'a.feature'],
    ['added', 'b.feature'],
  ])('finds an asset %s since the revision', (_what, file) => {
    const head = commit();
    writeFileSync(join(features, file), 'Feature: b\n', 'utf8');

    const problem = revisionProblem(features, head);

    expect(problem).toContain(`the assets differ from revision ${head}`);
    expect(problem).toContain(file);
  });

  it('reads the submodule whatever the environment points git at', () => {
    const head = commit();
    const previous = process.env['GIT_DIR'];
    process.env['GIT_DIR'] = join(dir, 'elsewhere');
    try {
      expect(revisionProblem(features, head)).toBeUndefined();
    } finally {
      if (previous === undefined) {
        delete process.env['GIT_DIR'];
      } else {
        process.env['GIT_DIR'] = previous;
      }
    }
  });

  it('cannot be performed where the assets are inside another repository and not a checkout', () => {
    git(dir, 'init', '--quiet');

    expect(revisionProblem(features, '0'.repeat(40))).toContain('the revision check cannot be performed');
  });

  it('cannot be performed where git cannot read the checkout', () => {
    writeFileSync(join(spec, '.git'), 'gitdir: nowhere\n', 'utf8');

    expect(revisionProblem(features, '0'.repeat(40))).toContain('the revision check cannot be performed');
  });

  it('has nothing to check without a repository, or in the published package', () => {
    // An unpacked source tree.
    expect(revisionProblem(features, '0'.repeat(40))).toBeUndefined();

    // The package's own layout, `features` beside the code, even inside an adopter's repository.
    git(dir, 'init', '--quiet');
    const packaged = join(dir, 'node_modules', '@openfeature', 'tck', 'features');
    mkdirSync(packaged, { recursive: true });
    expect(revisionProblem(packaged, '0'.repeat(40))).toBeUndefined();
  });

  it('holds of this repository’s own submodule', () => {
    expect(revisionProblem()).toBeUndefined();
  });

  it('leaves a suite run without a result', () => {
    const { status, output, tests } = runJest(['fixtures/suites/staleRevision.suite.ts']);

    expect(output).toContain('tck [stale-revision]: no result, a run-integrity check failed: the assets are at');
    expect(tests).toEqual([]);
    expect(status).toBe(1);
  }, 60_000);
});
