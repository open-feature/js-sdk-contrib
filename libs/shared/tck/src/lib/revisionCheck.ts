import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { resolveAssetDir } from './assets';
import { SPEC_REVISION } from './revision';

/** Where the assets sit inside a checkout of open-feature/spec. */
const ASSETS_IN_SPEC = ['specification', 'assets', 'provider-tck'];

/** Whether `dir` or any directory above it is a git checkout. */
function inRepository(dir: string): boolean {
  return existsSync(join(dir, '.git')) || (dirname(dir) !== dir && inRepository(dirname(dir)));
}

/**
 * Runs git in `cwd`, without the variables that point it at another repository: they take precedence
 * over the directory, and tooling sets them for linked worktrees.
 */
function git(cwd: string, ...args: string[]): string {
  const env = { ...process.env };
  delete env['GIT_DIR'];
  delete env['GIT_WORK_TREE'];
  delete env['GIT_INDEX_FILE'];
  return execFileSync('git', ['--no-optional-locks', ...args], {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * Appendix F's revision check, in force where the scenarios execute: what keeps the assets a run reads
 * from being other than those of the revision it names. Returns why the run has no result, or
 * `undefined` where the two agree.
 *
 * There is something to check where the assets are read from the spec submodule in a checkout. The
 * published package carries them as content, with no pin and nothing that could have drifted from
 * one, and neither does an unpacked source tree. Where there is something to check and git cannot
 * answer, the check cannot be performed, which leaves no result either.
 */
export function revisionProblem(
  featuresDir: string = resolveAssetDir('features'),
  recorded: string = SPEC_REVISION,
): string | undefined {
  const spec = resolve(featuresDir, '..', '..', '..', '..');
  if (featuresDir !== join(spec, ...ASSETS_IN_SPEC, 'gherkin') || !inRepository(spec)) {
    return undefined;
  }

  const refresh =
    `'git submodule update --init' brings the checkout to the pin, and 'nx pullSpec tck' records ` +
    `the revision it holds.`;
  try {
    const top = git(spec, 'rev-parse', '--show-toplevel');
    if (realpathSync(top) !== realpathSync(spec)) {
      return `the revision check cannot be performed: ${spec} is not a checkout of its own, git finds ${top}.`;
    }
    const head = git(spec, 'rev-parse', 'HEAD');
    if (head !== recorded) {
      return (
        `the assets are at ${head} of open-feature/spec, and this library records ` +
        `${recorded || 'no revision'}. ${refresh}`
      );
    }
    const changed = git(spec, 'status', '--porcelain', '--untracked-files=all', '--', ASSETS_IN_SPEC.join('/'));
    if (changed) {
      return `the assets differ from revision ${head} of open-feature/spec:\n${changed}`;
    }
    return undefined;
  } catch (error) {
    return `the revision check cannot be performed: ${(error as Error).message}`;
  }
}
