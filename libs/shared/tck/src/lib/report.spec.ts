import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { version as messagesVersion } from '@cucumber/messages';
import { Capability } from './capability';
import type { BackendControl } from './control';
import { KnownDeviation } from './deviation';
import {
  REPORT_DIR_ENV,
  conformanceReport,
  removeConformanceReport,
  reportBaseName,
  reportDirectory,
  writeConformanceReport,
} from './report';
import { schemaProblems } from './test/report.testkit';

const control: BackendControl = {
  description: 'a control that exists only to be named in a report',
  backendType: 'in-process',
  prepareScenario: async () => undefined,
  changeFlag: async () => undefined,
};

const envelope = (over: Partial<Parameters<typeof conformanceReport>[0]> = {}) =>
  conformanceReport({
    suiteName: 'unit',
    control,
    providerName: 'observed-provider',
    claimed: new Set<Capability>(),
    knownDeviations: [],
    verdict: { conformance: [], own: [] },
    hasOwnTests: false,
    ...over,
  });

describe('the conformance envelope', () => {
  it('states the capabilities the provider claims, which the results cannot say', () => {
    // The declaration is an input to reading the results rather than a summary of them: a skipped
    // test case says the question was not put to this provider, and the declaration what it claims.
    const { declaration } = envelope({ claimed: new Set([Capability.Object, Capability.Events]) });

    expect(declaration).toEqual({ declared: [Capability.Events, Capability.Object] });
  });

  it('carries the two results of the run', () => {
    const failed = ['failed: gherkin/f.feature: a'];

    expect(envelope().verdict).toEqual({ conformance: 'passed' });
    expect(envelope({ verdict: { conformance: failed, own: [] } }).verdict).toEqual({ conformance: 'failed' });
    expect(envelope({ hasOwnTests: true }).verdict).toEqual({ conformance: 'passed', ownTests: 'passed' });
    expect(envelope({ hasOwnTests: true, verdict: { conformance: [], own: failed } }).verdict).toEqual({
      conformance: 'passed',
      ownTests: 'failed',
    });
  });

  it('names the provider as the provider names itself and the suite as the configuration', () => {
    expect(envelope().provider).toEqual({ name: 'observed-provider', language: 'javascript', configuration: 'unit' });
  });

  it('falls back to the suite name when no scenario ever registered a provider', () => {
    expect(envelope({ providerName: undefined }).provider.name).toBe('unit');
  });

  it('identifies itself, the SDK, the artifacts it ran and what drove the backend', () => {
    const { tck, sdk, backend } = envelope();

    expect(tck.implementation).toBe('js-sdk-contrib/libs/shared/tck');
    expect(tck.version).not.toBe('unknown');
    expect(tck.specRevision).toMatch(/^[0-9a-f]{40}$/);
    expect(sdk.name).toBe('@openfeature/server-sdk');
    expect(sdk.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(backend).toEqual({ description: control.description, backendType: 'in-process' });
  });

  it("reports a control that states no backend type as 'custom'", () => {
    const { description, prepareScenario, changeFlag } = control;

    expect(envelope({ control: { description, prepareScenario, changeFlag } }).backend.backendType).toBe('custom');
  });

  it('carries a known deviation by the shared field names, whichever of the two it names', () => {
    const tracked = KnownDeviation.tracked(Capability.Stale, 'https://example.com/1', 'never leaves STALE');
    const basic = KnownDeviation.untracked({ scenario: 'An unknown flag key returns the code default' }, 'wrong code');

    expect(envelope({ knownDeviations: [tracked, basic] }).knownDeviations).toEqual([
      { capability: '@stale', issue: 'https://example.com/1', summary: 'never leaves STALE' },
      { scenario: 'An unknown flag key returns the code default', summary: 'wrong code' },
    ]);
  });

  it('omits the deviations entirely when there are none, rather than emitting an empty array', () => {
    // An empty array says deviations were considered and none found, which no suite can know on the
    // adopter's behalf.
    expect(envelope()).not.toHaveProperty('knownDeviations');
  });
});

describe('the schema of a report', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tck-schema-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** The document that lands on disk for `over`. */
  const written = (over: Parameters<typeof envelope>[0] = {}): Record<string, unknown> =>
    JSON.parse(readFileSync(writeConformanceReport(dir, 'unit', envelope(over), 'results').report, 'utf8')) as Record<
      string,
      unknown
    >;

  const failed = ['failed: gherkin/f.feature: a'];
  const unclaimed = KnownDeviation.tracked(Capability.Stale, 'https://example.com/1', 'never leaves STALE');
  const basic = KnownDeviation.untracked({ scenario: 'An unknown flag key returns the code default' }, 'wrong code');

  it.each([
    ['the least a run says', {}],
    ['claims', { claimed: new Set([Capability.Events, Capability.ConfigurationChange]) }],
    ['own tests', { hasOwnTests: true, verdict: { conformance: [], own: failed } }],
    ['a deviation about a capability', { knownDeviations: [unclaimed] }],
    ['a deviation about a failing scenario', { knownDeviations: [basic], verdict: { conformance: failed, own: [] } }],
    ['no provider name', { providerName: undefined }],
  ])('is met with %s', (_what, over) => {
    expect(schemaProblems(written(over))).toEqual([]);
  });

  it('is what tells a wrong report apart', () => {
    // So that the passes above are not those of a validator that accepts anything.
    const { verdict, ...without } = written();

    expect(verdict).toBeDefined();
    expect(schemaProblems(without)).toEqual([expect.stringContaining("required property 'verdict'")]);
    // An entry naming a scenario stands only where the scenario failed.
    expect(schemaProblems(written({ knownDeviations: [basic] }))).not.toEqual([]);
  });
});

describe('writing the report', () => {
  let dir: string;
  const previous = process.env[REPORT_DIR_ENV];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tck-report-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (previous === undefined) {
      delete process.env[REPORT_DIR_ENV];
    } else {
      process.env[REPORT_DIR_ENV] = previous;
    }
  });

  it('is asked for by the environment variable alone', () => {
    delete process.env[REPORT_DIR_ENV];
    expect(reportDirectory()).toBeUndefined();

    process.env[REPORT_DIR_ENV] = '  ';
    expect(reportDirectory()).toBeUndefined();

    process.env[REPORT_DIR_ENV] = dir;
    expect(reportDirectory()).toBe(dir);
  });

  it('writes an envelope and the results it points at, both named after the suite', () => {
    const written = writeConformanceReport(dir, 'flagd/rpc', envelope(), 'the results\n');

    expect(written).toEqual({ report: join(dir, 'flagd-rpc.json'), results: join(dir, 'flagd-rpc.ndjson') });
    expect(readFileSync(written.results, 'utf8')).toBe('the results\n');
    // Relative to the envelope, so the pair can be published or moved together.
    expect(JSON.parse(readFileSync(written.report, 'utf8')).results).toEqual({
      format: 'cucumber-messages',
      formatVersion: messagesVersion,
      location: 'flagd-rpc.ndjson',
      digest: `sha256:${createHash('sha256').update('the results\n', 'utf8').digest('hex')}`,
    });
  });

  it('removes what an earlier run of the suite left, and nothing else', () => {
    const written = writeConformanceReport(dir, 'flagd/rpc', envelope(), '');
    writeFileSync(join(dir, 'other.json'), '{}', 'utf8');

    removeConformanceReport(dir, 'flagd/rpc');

    expect(existsSync(written.report)).toBe(false);
    expect(existsSync(written.results)).toBe(false);
    expect(existsSync(join(dir, 'other.json'))).toBe(true);
    // A directory or a report that was never there is not a failure.
    expect(() => removeConformanceReport(join(dir, 'missing'), 'flagd/rpc')).not.toThrow();
  });

  it('keeps a suite name from escaping the directory it was given', () => {
    expect(reportBaseName('flagd/rpc')).toBe('flagd-rpc');
    expect(reportBaseName('../../etc/passwd')).toBe('etc-passwd');
    expect(reportBaseName('///')).toBe('report');
  });
});
