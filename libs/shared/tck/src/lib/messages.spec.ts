import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import type { Envelope, Pickle } from '@cucumber/messages';
import { IdGenerator, TestStepResultStatus } from '@cucumber/messages';
import { Capability } from './capability';
import { readFeatureMessages } from './messages';
import { conformanceResults, pairPickles } from './report';
import { loadTckFeatures } from './runProviderTck';
import { planScenarios } from './scenarioRunner';
import type { PlannedScenario, RunRecord } from './scenarioRunner';

/** What the in-memory suite declares, which is the reference adoption. */
const DECLARED = [Capability.Events, Capability.ConfigurationChange, Capability.Object];

/** A record of the scenarios in `executed` having run, those in `failed` with that error. */
function recordOf(executed: PlannedScenario[], failed = new Map<PlannedScenario, unknown>()): RunRecord {
  return {
    executed: new Set(executed),
    completed: new Set(executed.filter((scenario) => !failed.has(scenario))),
    failures: failed,
    times: new Map(executed.map((scenario) => [scenario, { start: 1_000, end: 1_001 }])),
  };
}

const NOTHING_WRONG: { conformance: string[]; own: string[] } = { conformance: [], own: [] };

/**
 * The results stream of a run over the canonical features without Jest: every scenario the gate
 * lets through has passed, and the others were skipped.
 */
function run(declared: readonly Capability[]) {
  const features = loadTckFeatures(undefined).map(({ uri, source, parsed }) => ({
    uri,
    source,
    scenarios: planScenarios(parsed, new Set(declared)),
  }));
  const planned = features.flatMap((feature) => feature.scenarios);
  const { ndjson } = conformanceResults({
    features,
    record: recordOf(planned.filter((scenario) => !scenario.missing.length)),
    verdict: NOTHING_WRONG,
  });
  const envelopes = parseNdjson(ndjson);

  // The pickle each planned scenario was reported as, by its place among the pickles of its file.
  const ids = new Map<PlannedScenario, string>();
  for (const { uri, source, scenarios } of features) {
    const fresh = readFeatureMessages(uri, source, IdGenerator.incrementing());
    const fileOrder = pickles([...fresh.envelopes]).map((pickle) => pickle.id);
    const reported = pickles(envelopes).filter((pickle) => pickle.uri === uri);
    for (const { scenario, pickleId } of pairPickles(uri, scenarios, fresh.planned)) {
      ids.set(scenario, reported[fileOrder.indexOf(pickleId)].id);
    }
  }

  return { features, planned, ids, ndjson, envelopes };
}

function parseNdjson(ndjson: string): Envelope[] {
  return ndjson
    .split('\n')
    .filter((line) => line.length)
    .map((line) => JSON.parse(line) as Envelope);
}

/**
 * The status each scenario ended in, keyed by pickle id.
 *
 * Resolved the way a consumer has to resolve it -- pickle to test case, test case to attempt,
 * attempt to step result -- so a test failing here is a consumer being unable to answer the question
 * the report exists to answer.
 */
function statusByPickle(envelopes: readonly Envelope[]): Map<string, { status: string; message?: string }> {
  const pickleOf = new Map<string, string>();
  for (const { testCase } of envelopes) {
    if (testCase) {
      pickleOf.set(testCase.id, testCase.pickleId);
    }
  }

  const testCaseOf = new Map<string, string>();
  for (const { testCaseStarted } of envelopes) {
    if (testCaseStarted) {
      testCaseOf.set(testCaseStarted.id, testCaseStarted.testCaseId);
    }
  }

  const statuses = new Map<string, { status: string; message?: string }>();
  for (const { testStepFinished } of envelopes) {
    if (!testStepFinished) {
      continue;
    }
    const testCaseId = testCaseOf.get(testStepFinished.testCaseStartedId);
    const pickleId = testCaseId ? pickleOf.get(testCaseId) : undefined;
    if (pickleId) {
      statuses.set(pickleId, {
        status: testStepFinished.testStepResult.status,
        message: testStepFinished.testStepResult.message,
      });
    }
  }

  return statuses;
}

function pickles(envelopes: readonly Envelope[]): Pickle[] {
  return envelopes.flatMap((envelope) => (envelope.pickle ? [envelope.pickle] : []));
}

/**
 * The Cucumber Messages JSON schema, as shipped by `@cucumber/messages`.
 *
 * The package exports only its entry point, so the schema directory is found by walking up from the
 * resolved module rather than required by subpath.
 */
function messagesSchemaDir(): string {
  let dir = dirname(require.resolve('@cucumber/messages'));

  for (let level = 0; level < 6; level += 1) {
    const candidate = join(dir, 'schema');
    try {
      if (readdirSync(candidate).includes('Envelope.json')) {
        return candidate;
      }
    } catch {
      // Not here. Keep walking.
    }
    dir = dirname(dir);
  }

  throw new Error("tck: could not locate @cucumber/messages' JSON schema directory");
}

describe('the results stream', () => {
  const { envelopes, ndjson, ids, planned: scenarios } = run(DECLARED);
  const planned = scenarios.map((scenario) => ({ scenario }));

  it('is valid Cucumber Messages, checked against the schema the protocol ships', () => {
    // The whole point of carrying results in a standard format is that a standard consumer can read
    // them, so this is checked against the protocol's own JSON schema rather than against this
    // library's idea of it.
    const dir = messagesSchemaDir();
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    for (const entry of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      ajv.addSchema(JSON.parse(readFileSync(join(dir, entry), 'utf8')) as object, entry);
    }

    const validate = ajv.getSchema('Envelope.json');
    expect(validate).toBeDefined();

    const lines = ndjson.split('\n').filter((line) => line.length);
    expect(lines.length).toBeGreaterThan(planned.length);

    for (const line of lines) {
      const envelope: unknown = JSON.parse(line);
      if (!validate?.(envelope)) {
        throw new Error(`invalid envelope ${line}: ${JSON.stringify(validate?.errors)}`);
      }
    }
  });

  it('is newline-delimited JSON, one envelope per line', () => {
    expect(ndjson.endsWith('\n')).toBe(true);
    for (const line of ndjson.split('\n').filter((entry) => entry.length)) {
      expect(Object.keys(JSON.parse(line) as object)).toHaveLength(1);
    }
  });

  it('names the harness, the runtime and the protocol version', () => {
    const meta = envelopes.find((envelope) => envelope.meta)?.meta;

    expect(meta?.implementation.name).toBe('@openfeature/tck');
    expect(meta?.protocolVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(meta?.runtime.name).toBe('node.js');
  });

  it('carries the executed feature source, so the stream says what was asked', () => {
    const sources = envelopes.flatMap((envelope) => (envelope.source ? [envelope.source] : []));

    // Appendix F's canonical form: the path relative to the spec's asset directory.
    expect(sources.map((source) => source.uri)).toEqual([
      'gherkin/errors.feature',
      'gherkin/evaluation.feature',
      'gherkin/events.feature',
      'gherkin/lifecycle.feature',
      'gherkin/metadata.feature',
      'gherkin/reason.feature',
    ]);
    for (const source of sources) {
      expect(source.data).toContain('Feature:');
      expect(source.mediaType).toBe('text/x.cucumber.gherkin+plain');
    }
  });

  it('accounts for every scenario in the suite, gated ones included, exactly once', () => {
    const statuses = statusByPickle(envelopes);
    const testCases = envelopes.flatMap((envelope) => (envelope.testCase ? [envelope.testCase] : []));

    expect(pickles(envelopes)).toHaveLength(planned.length);
    expect(testCases).toHaveLength(planned.length);
    expect(new Set(testCases.map((testCase) => testCase.pickleId)).size).toBe(planned.length);
    expect(statuses.size).toBe(planned.length);
    expect(envelopes.filter((envelope) => envelope.testCaseStarted).length).toBe(planned.length);
    expect(envelopes.filter((envelope) => envelope.testCaseFinished).length).toBe(planned.length);
  });

  it('reports a capability-gated scenario as SKIPPED and never as passed', () => {
    // The rule Appendix F exists to enforce, and the one a runner's own summary is most likely to
    // get wrong: godog counts a capability skip in its passed tally.
    const statuses = statusByPickle(envelopes);
    const gated = planned.filter(({ scenario }) => scenario.missing.length);

    expect(gated.length).toBeGreaterThan(0);
    for (const { scenario } of gated) {
      const result = statuses.get(ids.get(scenario) as string);

      expect(result?.status).toBe(TestStepResultStatus.SKIPPED);
      for (const capability of scenario.missing) {
        expect(result?.message).toContain(capability);
      }
    }
  });

  it('says why every skipped scenario was skipped, and says which kind of skip it was', () => {
    // Both kinds are one status: a status a consumer has to special-case is a status that gets read
    // as a pass by something, and there is no second one here or in the schema. The *reason* is what
    // separates them, because a report's reader cannot otherwise -- "this provider does not claim
    // it" is a fact about this adoption, and "not expressible in JavaScript" is a fact about the SDK
    // that holds for every adoption. An adoption cannot reach the second wording: it is
    // keyed on the capability, not on anything a suite declares, so nothing here can dress a gap up
    // as an impossibility.
    const statuses = statusByPickle(envelopes);
    const gated = planned.filter(({ scenario }) => scenario.missing.length);

    expect(gated.length).toBeGreaterThan(0);
    expect(gated.some(({ scenario }) => scenario.missing.includes(Capability.NumericCoercion))).toBe(true);

    for (const { scenario } of gated) {
      const reason = statuses.get(ids.get(scenario) as string)?.message ?? '';
      const unaskable = scenario.missing.includes(Capability.NumericCoercion);

      expect(reason).toContain(unaskable ? 'not expressible in JavaScript: ' : 'not claimed: ');
      for (const capability of scenario.missing) {
        expect(reason).toContain(capability);
      }
      // The removed second *status*. Asserted absent rather than merely unused, because its return
      // would be a report claiming an impossibility the schema has no place for.
      expect(reason).not.toContain('cannot hold');
    }
  });

  it('gives every row of a Scenario Outline its own identity', () => {
    // The eight rows of errors.feature's mandatory type-mismatch matrix share a name -- and share
    // their expanded name too, because the outline's title has no placeholders in it. The row is
    // identified by the AST node the pickle points at, which is the TableRow in the
    // GherkinDocument.
    const matrix = pickles(envelopes).filter(
      (pickle) =>
        pickle.uri.endsWith('errors.feature') && pickle.name === 'Requesting the wrong type returns the code default',
    );

    expect(matrix).toHaveLength(8);
    expect(new Set(matrix.map((pickle) => pickle.name)).size).toBe(1);
    expect(new Set(matrix.map((pickle) => pickle.astNodeIds[1])).size).toBe(8);
    for (const pickle of matrix) {
      expect(pickle.astNodeIds).toHaveLength(2);
      expect(statusByPickle(envelopes).get(pickle.id)?.status).toBe(TestStepResultStatus.PASSED);
    }
  });

  it('resolves an outline row back to its Examples row through the GherkinDocument', () => {
    // What a consumer does with the row identity: the second AST node id is a TableRow, and the
    // document carries its cells. Nothing has to agree on a naming convention for this to work.
    const document = envelopes.find((envelope) =>
      envelope.gherkinDocument?.uri?.endsWith('errors.feature'),
    )?.gherkinDocument;
    const rows = new Map(
      (document?.feature?.children ?? [])
        .flatMap((child) => (child.scenario ? child.scenario.examples : []))
        .flatMap((examples) =>
          examples.tableBody.map((row) => [row.id, row.cells.map((cell) => cell.value)] as [string, string[]]),
        ),
    );

    const matrix = pickles(envelopes).filter(
      (pickle) =>
        pickle.uri.endsWith('errors.feature') && pickle.name === 'Requesting the wrong type returns the code default',
    );

    expect(matrix.map((pickle) => rows.get(pickle.astNodeIds[1]))).toEqual([
      ['string-flag', 'Boolean', 'false'],
      ['string-flag', 'Integer', '1'],
      ['string-flag', 'Float', '0.1'],
      ['wrong-flag', 'Boolean', 'false'],
      ['boolean-flag', 'Integer', '1'],
      ['boolean-flag', 'Float', '0.1'],
      ['integer-flag', 'Boolean', 'false'],
      ['float-flag', 'Boolean', 'false'],
    ]);
  });

  it('carries every scenario tag, including the ones on an Examples block', () => {
    // A consumer works out which capability gated a skip from the tags and the declaration, so a
    // tag missing from the stream makes a skip unexplainable.
    const tagsOf = new Map(
      pickles(envelopes).map((pickle) => [pickle.id, pickle.tags.map((tag) => tag.name).sort()] as const),
    );

    for (const { scenario } of planned) {
      expect(tagsOf.get(ids.get(scenario) as string)).toEqual([...scenario.tags].sort());
    }

    // events.feature is tagged at the feature level; the @object rows of errors.feature are tagged
    // on their Examples block, which is the case a scenario-level read would miss.
    expect([...tagsOf.values()].filter((tags) => tags.includes(Capability.Events))).not.toHaveLength(0);
    expect([...tagsOf.values()].filter((tags) => tags.includes(Capability.Object)).length).toBeGreaterThan(1);
  });

  it('ends the run with a verdict that a passing suite makes true', () => {
    const finished = envelopes.find((envelope) => envelope.testRunFinished)?.testRunFinished;

    // Skips do not make a run unsuccessful; only a failure does, and nothing here failed.
    expect(finished?.success).toBe(true);
    expect(envelopes.find((envelope) => envelope.testRunStarted)).toBeDefined();
  });
});

describe('the outcome of a scenario', () => {
  const source = ['Feature: synthetic', '', '  Scenario: synthetic', '    Given a stable provider', ''].join('\n');
  const scenario = (over: Partial<PlannedScenario> = {}): PlannedScenario => ({
    title: 'synthetic',
    tags: [],
    missing: [],
    reserved: [],
    ...over,
  });

  /** The one result of a run of one scenario, and whether the run counts as successful. */
  const resultOf = (planned: PlannedScenario, record: RunRecord, verdict = NOTHING_WRONG) => {
    const envelopes = parseNdjson(
      conformanceResults({
        features: [{ uri: 'extensions/synthetic.feature', source, scenarios: [planned] }],
        record,
        verdict,
      }).ndjson,
    );
    const [pickle] = pickles(envelopes);

    return {
      ...statusByPickle(envelopes).get(pickle.id),
      success: envelopes.find((envelope) => envelope.testRunFinished)?.testRunFinished?.success,
    };
  };

  it('is passed only where the body completed', () => {
    const planned = scenario();

    expect(resultOf(planned, recordOf([planned]))).toEqual({ status: TestStepResultStatus.PASSED, success: true });
  });

  it('is failed with what failed', () => {
    const planned = scenario();
    const record = recordOf([planned], new Map([[planned, new Error('boom')]]));

    expect(resultOf(planned, record)).toMatchObject({ status: TestStepResultStatus.FAILED, message: 'boom' });
  });

  it('is failed where the body started and never completed, as on a Jest timeout', () => {
    const planned = scenario();
    const record = { executed: new Set([planned]), completed: new Set<PlannedScenario>(), failures: new Map() };

    expect(resultOf(planned, record)).toMatchObject({
      status: TestStepResultStatus.FAILED,
      message: 'its body did not complete',
    });
  });

  it('is failed where the scenario cannot be bound, even behind an unclaimed capability', () => {
    const planned = scenario({ missing: [Capability.Stale], broken: "no step definition matches 'x'" });

    expect(resultOf(planned, recordOf([]))).toMatchObject({
      status: TestStepResultStatus.FAILED,
      message: "cannot be bound: no step definition matches 'x'",
    });
  });

  it('is skipped, never passed, where a tag selection or a filter left it out', () => {
    expect(resultOf(scenario({ deselectedBecause: 'scenario carries @own' }), recordOf([]))).toMatchObject({
      status: TestStepResultStatus.SKIPPED,
      message: 'scenario carries @own',
    });
    expect(resultOf(scenario(), recordOf([]))).toMatchObject({
      status: TestStepResultStatus.SKIPPED,
      message: 'did not run: left out by a filter',
    });
  });

  it('marks the run unsuccessful where the verdict holds something against it', () => {
    const planned = scenario();
    const verdict = { conformance: [], own: ['does not load: extensions/broken.feature'] };

    expect(resultOf(planned, recordOf([planned]), verdict)).toMatchObject({ success: false });
  });

  it('refuses to report where the scenarios and the pickles cannot be paired', () => {
    const compiled = readFeatureMessages('synthetic.feature', source, IdGenerator.incrementing()).planned;

    expect(() => pairPickles('synthetic.feature', [], compiled)).toThrow(
      /defines 0 scenarios but the Gherkin compiler produced 1/,
    );
    expect(() => pairPickles('synthetic.feature', [scenario({ title: 'another' })], compiled)).toThrow(
      /is "another" but the pickle at that position is "synthetic"/,
    );
  });
});
