#!/usr/bin/env node
/**
 * Checks Jest's `--json` results of a conformance run against the suite's files.
 *
 * Jest reports a file in which a filter matches nothing as skipped, and succeeds, and no hook of the
 * suite runs to say otherwise. So from outside: every suite file is in the results, at least one TCK
 * scenario ran in each, and no TCK scenario is pending without the library's reason for skipping it.
 */
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SKIPPED = ' — SKIPPED: ';
/** The library's own marker for a skip it cannot explain, which is not a reason. */
const UNEXPLAINED = 'for a reason the TCK did not ask for';

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** The spec files of a project's suite: those beside the Jest config of its `tck` target, or below. */
export function suiteFiles(root, projectRoot) {
  const project = JSON.parse(readFileSync(resolve(root, projectRoot, 'project.json'), 'utf8'));
  const jestConfig = project.targets?.tck?.options?.jestConfig;
  if (!jestConfig) {
    throw new Error(`${projectRoot}/project.json has no tck target with a jestConfig`);
  }
  return filesUnder(resolve(root, dirname(jestConfig)))
    .filter((file) => SUITE_FILE.test(file))
    .sort();
}

/** What is wrong with the results, one line each; empty where nothing is. */
export function problems(root, files, results) {
  if (!files.length) {
    return ['the suite has no spec file'];
  }
  const reported = new Map(results.testResults.map((result) => [resolve(result.name), result.assertionResults]));

  // The list of files comes from a naming convention; a Jest config that matches more would run
  // files nothing here looks at.
  const unexpected = [...reported.keys()]
    .filter((file) => !files.includes(file))
    .map((file) => `${relative(root, file)}: in Jest's results but not a file this check expects, so unchecked`);

  const checked = files.flatMap((file) => {
    const name = relative(root, file);
    const tests = reported.get(file);
    if (!tests) {
      return [`${name}: not in Jest's results, so it did not run`];
    }

    const scenarios = tests.filter((test) => test.ancestorTitles.some((title) => title.startsWith('tck [')));
    const ran = scenarios.filter((test) => test.status === 'passed' || test.status === 'failed');
    const unexplained = scenarios.filter(
      (test) => !ran.includes(test) && (!test.title.includes(SKIPPED) || test.title.includes(UNEXPLAINED)),
    );

    return [
      ...(ran.length ? [] : [`${name}: no TCK scenario ran`]),
      ...(unexplained.length
        ? [`${name}: ${unexplained.length} TCK scenarios did not run without a reason, first: ${unexplained[0].title}`]
        : []),
    ];
  });

  return [...checked, ...unexpected];
}

export function main(args, say = console.log) {
  const given = Object.fromEntries(
    args.flatMap((arg, index) => (arg.startsWith('--') ? [[arg.slice(2), args[index + 1]]] : [])),
  );
  const root = resolve(given.root ?? '.');
  const files = suiteFiles(root, given['project-root']);
  const found = problems(root, files, JSON.parse(readFileSync(given.results, 'utf8')));

  for (const problem of found) {
    say(`::error::tck: ${problem}`);
  }
  if (!found.length) {
    say(`tck: every suite file ran its scenarios: ${files.map((file) => relative(root, file)).join(', ')}`);
  }
  return found.length ? 1 : 0;
}

// Node resolves a symlinked script before it names the module, so the argument has to be resolved too,
// or the script would do nothing and exit 0.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
