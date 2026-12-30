import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Envelope } from '@cucumber/messages';
import { REPORT_DIR_ENV } from './report';
import type { ConformanceReport } from './report';
import { schemaProblems } from './test/report.testkit';
import { runJest } from './suiteRun.testkit';

/** When a whole run of a suite writes a conformance report, and what is in it then. */
describe('the report of a run', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tck-run-report-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Runs one fixture suite with reports asked for, an earlier run's already being where its own goes. */
  const run = (file: string, name: string, env: NodeJS.ProcessEnv = {}, args: string[] = []) => {
    const report = join(dir, `${name}.json`);
    const results = join(dir, `${name}.ndjson`);
    writeFileSync(report, 'from an earlier run', 'utf8');
    writeFileSync(results, 'from an earlier run', 'utf8');

    const outcome = runJest([`fixtures/suites/${file}.suite.ts`], args, { [REPORT_DIR_ENV]: dir, ...env });

    const written = existsSync(report) ? (JSON.parse(readFileSync(report, 'utf8')) as ConformanceReport) : undefined;
    // Every report a whole run wrote, here, has to be one the specification accepts.
    if (written) {
      expect(schemaProblems(written)).toEqual([]);
    }

    return {
      ...outcome,
      written,
      stream: existsSync(results)
        ? readFileSync(results, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => JSON.parse(line) as Envelope)
        : undefined,
    };
  };

  const statuses = (stream: Envelope[] | undefined, status: string) =>
    (stream ?? []).filter((envelope) => envelope.testStepFinished?.testStepResult.status === status).length;

  it('is written for a run that passes, with a result for every scenario', () => {
    const { status, written, stream, tests } = run('second', 'second');

    expect(status).toBe(0);
    expect(written?.conformance).toBe('passed');
    expect(written?.declaration).toEqual({ declared: [] });
    expect(statuses(stream, 'PASSED')).toBe(tests.filter((test) => test.status === 'passed').length);
    expect(statuses(stream, 'SKIPPED')).toBe(tests.filter((test) => test.status === 'pending').length);
  }, 60_000);

  it('is written for a run with a failed scenario, saying so', () => {
    const { status, written, stream } = run('retried', 'retried', { TCK_FAULT: 'scenario' });

    expect(status).toBe(1);
    expect(written?.conformance).toBe('failed');
    expect(statuses(stream, 'FAILED')).toBe(1);
    expect(stream?.find((envelope) => envelope.testRunFinished)?.testRunFinished?.success).toBe(false);
  }, 60_000);

  it.each([
    ['an error thrown from the background', 'uncaught', 'thrown by the provider’s background work'],
    ['a promise rejected in the background', 'unhandled', 'rejected in the provider’s background work'],
    ['a promise rejected as the provider is closed', 'closing', 'rejected while the provider was closed'],
  ])(
    'does not say passed of a scenario that Jest failed for %s',
    (_what, fault, error) => {
      const { status, output, written, stream } = run('retried', 'retried', { TCK_FAULT: fault });
      const failed = (stream ?? []).filter((envelope) => envelope.testStepFinished?.testStepResult.status === 'FAILED');

      expect(status).toBe(1);
      expect(output).toContain('tck [retried]: conformance FAILED');
      expect(written?.conformance).toBe('failed');
      expect(failed.map((envelope) => envelope.testStepFinished?.testStepResult.message)).toEqual([error]);
    },
    60_000,
  );

  it.each([
    ['the preparation of the backend fails', 'hook', 'a hook failed: Error: the backend did not reset'],
    ['the teardown does not finish', 'teardown', 'a hook failed: Error: it did not finish in time'],
  ])(
    'holds against the scenario that %s',
    (_what, fault, message) => {
      const { status, written, stream } = run('retried', 'retried', { TCK_FAULT: fault });
      const failed = (stream ?? []).filter((envelope) => envelope.testStepFinished?.testStepResult.status === 'FAILED');

      expect(status).toBe(1);
      expect(written?.conformance).toBe('failed');
      expect(failed.map((envelope) => envelope.testStepFinished?.testStepResult.message)).toEqual([message]);
    },
    60_000,
  );

  it('holds a teardown that did not finish against its own scenario, not the next feature’s', () => {
    // The last canonical scenario of this suite, so that what comes next is an extension feature.
    const last = 'A provider identifies itself by name';
    const { output, written } = run('ownTests', 'own-tests', { TCK_OWN: 'passing', TCK_HANG_TEARDOWN: last });

    expect(output).toContain('tck [own-tests]: conformance FAILED, own tests PASSED');
    expect(written?.conformance).toBe('failed');
  }, 60_000);

  it('says nothing of the own tests, which fail the command all the same', () => {
    const { status, output, written, stream } = run('ownTests', 'own-tests', { TCK_OWN: 'failing' });

    expect(status).toBe(1);
    expect(output).toContain('conformance PASSED, own tests FAILED');
    expect(written?.conformance).toBe('passed');
    expect(written).not.toHaveProperty('verdict');
    const uris = (stream ?? []).flatMap((envelope) => (envelope.source ? [envelope.source.uri] : []));
    expect(uris).not.toContain('extensions/failing.feature');
    expect(statuses(stream, 'FAILED')).toBe(0);
    expect(stream?.find((envelope) => envelope.testRunFinished)?.testRunFinished?.success).toBe(true);
  }, 60_000);

  it('carries a known deviation whose scenario fails, and leaves an outdated one out', () => {
    const scenario = 'An unknown flag key returns the code default';
    const claims = (env: NodeJS.ProcessEnv) => run('claims', 'claims', { TCK_DEVIATION: scenario, ...env });

    const outdated = claims({});
    expect(outdated.output).toContain('WARNING: remove the known deviation');
    expect(outdated.written?.conformance).toBe('passed');
    expect(outdated.written).not.toHaveProperty('knownDeviations');

    const standing = claims({ TCK_FAULT: 'unknown' });
    expect(standing.written?.conformance).toBe('failed');
    expect(standing.written?.knownDeviations).toEqual([{ scenario, summary: 'the fixture says so' }]);
  }, 60_000);

  it('is not written for broken step definitions without a feature file, which leave no result', () => {
    const { status, written, stream } = run('ownTests', 'own-tests', { TCK_OWN: 'unregistrable-alone' });

    expect(status).toBe(1);
    expect(written).toBeUndefined();
    expect(stream).toBeUndefined();
  }, 60_000);

  it('leaves no file behind where the report cannot be written', () => {
    const { status, output } = run('claims', 'claims', { TCK_UNWRITABLE: '1' });

    expect(status).toBe(1);
    expect(output).toContain('tck [claims]: could not write the conformance report');
    expect(readdirSync(dir)).toEqual([]);
  }, 60_000);

  it('refuses, before the run, a known deviation whose issue is no URI', () => {
    const { status, output, tests, written } = run('claims', 'claims', {
      TCK_DEVIATION: '@stale',
      TCK_ISSUE: 'the second ticket',
    });

    expect(status).toBe(1);
    expect(output).toContain("knownDeviations gives 'the second ticket' as an issue, which is no URI");
    expect(tests).toEqual([]);
    expect(written).toBeUndefined();
  }, 60_000);

  it("reports a backend type the specification does not know as 'custom'", () => {
    const { status, written } = run('claims', 'claims', { TCK_BACKEND_TYPE: 'carrier-pigeon' });

    expect(status).toBe(0);
    expect(written?.backend.backendType).toBe('custom');
  }, 60_000);

  it.each([
    ['a partial run', 'second', 'second', ['-t', 'unknown flag']],
    ['a run of which a filter leaves nothing', 'withOwnTest', 'with-own-test', ['-t', 'own test']],
    ['a run whose backend does not start', 'stackFails', 'stack-fails', []],
    ['a containerised run whose options are refused', 'invalidStack', 'invalid-stack', []],
    ['a run in which no body of a canonical scenario ran', 'neverStarts', 'never-starts', []],
    ['a run whose assets are not those of the recorded revision', 'staleRevision', 'stale-revision', []],
  ])(
    'is not written for %s, and the earlier one is removed',
    (_what, file, name, args) => {
      const { status, written, stream } = run(file, name, {}, args);

      expect(status).toBe(1);
      expect(written).toBeUndefined();
      expect(stream).toBeUndefined();
    },
    60_000,
  );
});
