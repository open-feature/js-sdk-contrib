// node --test .github/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { main, problems, suiteFiles } from './tck-verify.mjs';

const PROJECT = 'libs/providers/flagd';
let root;
let rpc;
let inProcess;

function write(path, text = '') {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  return join(root, path);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tck-verify-'));
  write(
    `${PROJECT}/project.json`,
    JSON.stringify({ targets: { tck: { options: { jestConfig: `${PROJECT}/src/tck/jest.config.ts` } } } }),
  );
  write(`${PROJECT}/src/tck/jest.config.ts`);
  write(`${PROJECT}/src/tck/suite.ts`);
  inProcess = write(`${PROJECT}/src/tck/in-process.spec.ts`);
  rpc = write(`${PROJECT}/src/tck/rpc.spec.ts`);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const scenario = (status, title = 'a scenario') => ({ status, title, ancestorTitles: ['tck [flagd]', 'Feature'] });
const passed = scenario('passed');
const skipped = scenario('pending', 'a scenario — SKIPPED: provider does not declare @stale');
const file = (name, ...assertionResults) => ({ name, assertionResults });
const found = (...testResults) => problems(root, suiteFiles(root, PROJECT), { testResults });

describe('the results of a conformance run', () => {
  it('expects the spec files beside the suite Jest config', () => {
    assert.deepEqual(suiteFiles(root, PROJECT), [inProcess, rpc]);
  });

  it('are fine when every file ran scenarios and each skip has its reason', () => {
    assert.deepEqual(found(file(inProcess, passed, skipped), file(rpc, scenario('failed'))), []);
  });

  it('miss a file that is not there', () => {
    assert.deepEqual(found(file(rpc, passed)), [
      `${PROJECT}/src/tck/in-process.spec.ts: not in Jest's results, so it did not run`,
    ]);
  });

  it('show a file where a filter matched nothing, which Jest reports as a success', () => {
    const [none, unexplained] = found(file(inProcess, passed), file(rpc, scenario('pending'), skipped));
    assert.match(none, /rpc\.spec\.ts: no TCK scenario ran/);
    assert.match(unexplained, /rpc\.spec\.ts: 1 TCK scenarios did not run without a reason, first: a scenario$/);
  });

  it('do not count a test of the adopter’s own as a scenario', () => {
    const own = { status: 'passed', title: 'own', ancestorTitles: ['mine'] };
    assert.match(found(file(inProcess, passed), file(rpc, own))[0], /no TCK scenario ran/);
  });

  it('do not take the skip the library could not explain for a reason', () => {
    const odd = scenario('pending', 'a scenario — SKIPPED: for a reason the TCK did not ask for');
    assert.match(found(file(inProcess, passed, odd), file(rpc, passed))[0], /without a reason/);
  });

  it('report a file that ran and was not expected, which nothing checked', () => {
    const elsewhere = join(root, PROJECT, 'src/tck/__tests__/extra.ts');
    assert.deepEqual(found(file(inProcess, passed), file(rpc, passed), file(elsewhere, passed)), [
      `${PROJECT}/src/tck/__tests__/extra.ts: in Jest's results but not a file this check expects, so unchecked`,
    ]);
  });

  it('are refused for a suite with no spec file', () => {
    assert.deepEqual(problems(root, [], { testResults: [] }), ['the suite has no spec file']);
  });

  it('set the exit code of the script', () => {
    const run = (testResults) => {
      const results = write('results.json', JSON.stringify({ testResults }));
      return main(['--root', root, '--project-root', PROJECT, '--results', results], () => undefined);
    };
    assert.equal(run([file(inProcess, passed), file(rpc, passed)]), 0);
    assert.equal(run([file(rpc, passed)]), 1);
  });

  it('are checked when the script is started through a symlink', () => {
    const link = join(root, 'linked.mjs');
    symlinkSync(fileURLToPath(new URL('./tck-verify.mjs', import.meta.url)), link);
    const results = write('results.json', JSON.stringify({ testResults: [file(rpc, passed)] }));

    const { status, stdout } = spawnSync(
      process.execPath,
      [link, '--root', root, '--project-root', PROJECT, '--results', results],
      { encoding: 'utf8' },
    );

    assert.match(stdout, /in-process\.spec\.ts: not in Jest's results/);
    assert.equal(status, 1);
  });
});
