import { arch, platform, release } from 'node:os';
import { generateMessages } from '@cucumber/gherkin';
import type { Envelope, GherkinDocument, Meta, Pickle, Scenario, TestStepResult } from '@cucumber/messages';
import type { TestStepResultStatus } from '@cucumber/messages';
import { IdGenerator, SourceMediaType, TimeConversion, version } from '@cucumber/messages';
import { ownVersion } from './versions';

/**
 * The results of a conformance run, as a Cucumber Messages stream.
 *
 * The specification deliberately does not define a result format. Per-scenario outcomes, tags,
 * Scenario Outline row identity and the executed feature source are all already specified by
 * Cucumber Messages, so the report carries a Messages stream and the OpenFeature envelope only says
 * where it is. See https://github.com/open-feature/spec/issues/424.
 *
 * The stream is constructed here because **jest-cucumber has no output layer at all** -- it is a
 * binding from Gherkin to Jest and emits no report of any kind. It is built once, after the run, from
 * what the harness planned and recorded. `@cucumber/gherkin` produces the `Source`,
 * `GherkinDocument` and `Pickle` messages straight from the feature files, so nothing here
 * hand-rolls one of those or invents an id.
 */

/** The media type of every canonical feature file. None of them is Markdown. */
const MEDIA_TYPE = SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN;

/** Names this harness as the implementation that produced a stream. */
const IMPLEMENTATION = '@openfeature/tck';

/** One feature file's static messages, and the scenarios it defines. */
export interface FeatureMessages {
  /** `Source`, `GherkinDocument` and one `Pickle` per scenario, in that order. */
  envelopes: readonly Envelope[];
  /**
   * The pickle of every scenario the feature defines, in the order the harness plans them: every
   * plain scenario in file order, then every row of every outline. That is the order `planScenarios`
   * gives, which is what lets the two be paired by position.
   *
   * A pickle **is** its scenario's identity in the stream. `id` is unique per scenario, including per
   * row of a Scenario Outline, and `astNodeIds` names the AST nodes it came from: for an outline row,
   * a second one naming the `TableRow` in the `GherkinDocument`.
   */
  planned: readonly Pickle[];
}

/**
 * Compiles a feature file into the messages that describe it.
 *
 * The parse is `@cucumber/gherkin`'s, the same library jest-cucumber parses with, so the pickles
 * and the scenarios Jest runs derive from one grammar. They are still checked against each other
 * before the run rather than assumed to line up.
 */
export function readFeatureMessages(uri: string, source: string, newId: IdGenerator.NewId): FeatureMessages {
  const envelopes = generateMessages(source, uri, MEDIA_TYPE, {
    includeSource: true,
    includeGherkinDocument: true,
    includePickles: true,
    newId,
  });

  // generateMessages reports a syntax error as a message rather than by throwing, which would leave
  // a feature silently contributing no scenarios at all.
  const failures = envelopes.flatMap((envelope) => (envelope.parseError ? [envelope.parseError.message] : []));
  if (failures.length) {
    throw new Error(`tck: ${uri} could not be parsed: ${failures.join('; ')}`);
  }

  const document = envelopes.find((envelope) => envelope.gherkinDocument)?.gherkinDocument;
  if (!document?.feature) {
    throw new Error(`tck: ${uri} contains no Feature`);
  }

  const pickles = envelopes.flatMap((envelope) => (envelope.pickle ? [envelope.pickle] : []));
  const byScenario = new Map<string, Pickle[]>();
  for (const pickle of pickles) {
    const scenarioId = pickle.astNodeIds[0];
    byScenario.set(scenarioId, [...(byScenario.get(scenarioId) ?? []), pickle]);
  }

  const scenarios = astScenarios(document);
  // A scenario with no Examples block compiles to exactly one pickle; one with Examples compiles to
  // one per body row. That is the compiler's own test for an outline, so it is used here rather than
  // matching on the keyword, which is dialect-dependent.
  const plain = scenarios.filter((scenario) => scenario.examples.length === 0);
  const outlines = scenarios.filter((scenario) => scenario.examples.length > 0);
  const planned = [...plain, ...outlines].flatMap((scenario) => byScenario.get(scenario.id) ?? []);

  if (planned.length !== pickles.length) {
    throw new Error(
      `tck: ${uri} compiles to ${pickles.length} scenarios but only ${planned.length} of ` +
        `them could be traced back to a Scenario in the document. The report identifies a scenario ` +
        `by its pickle, so it cannot be built.`,
    );
  }

  return { envelopes, planned };
}

/** Every `Scenario` in a document, in file order, including those nested in a `Rule`. */
function astScenarios(document: GherkinDocument): Scenario[] {
  // A Rule groups scenarios under a heading; its children are scenarios like any other. No
  // canonical feature uses one today, and ignoring them would silently drop scenarios.
  return (document.feature?.children ?? [])
    .flatMap((child) => (child.rule ? child.rule.children : [child]))
    .flatMap((child) => (child.scenario ? [child.scenario] : []));
}

/** What a test case's single step reports. */
export interface Outcome {
  status: TestStepResultStatus;
  /** For a skip, why it was skipped. For a failure, what failed. */
  message?: string;
  /** When the scenario started and finished, in milliseconds since the epoch, where it ran. */
  start?: number;
  end?: number;
}

/**
 * Accumulates a Cucumber Messages stream for one suite: each feature's messages with a test case per
 * pickle, then one outcome for each test case.
 */
export class ConformanceMessages {
  private readonly staticEnvelopes: Envelope[] = [];
  private readonly execution: Envelope[] = [];
  /** The test case built for each pickle, and the single step that carries its result. */
  private readonly testCases = new Map<string, { testCaseId: string; testStepId: string }>();
  private readonly results = new Map<string, TestStepResult>();

  constructor(
    readonly newId: IdGenerator.NewId = IdGenerator.incrementing(),
    private readonly startedAt: number = Date.now(),
  ) {}

  /**
   * Adds a feature and a test case for every scenario in it.
   *
   * Registering the two together is what guarantees that no scenario reaches the stream without a
   * test case to carry its outcome.
   */
  addFeature(feature: FeatureMessages): void {
    this.staticEnvelopes.push(...feature.envelopes);

    for (const pickle of feature.planned) {
      const testCaseId = this.newId();
      const testStepId = this.newId();

      this.testCases.set(pickle.id, { testCaseId, testStepId });
      this.staticEnvelopes.push({
        testCase: {
          id: testCaseId,
          pickleId: pickle.id,
          // One step per test case, not one per Gherkin step, and that is a deliberate limit rather
          // than an oversight. jest-cucumber runs a whole scenario as a single Jest test and reports
          // one outcome for it: it never says which step failed. A step per pickle step would have
          // to invent per-step results to fill in -- marking them all FAILED over-claims, and
          // marking one of them FAILED picks a step at random -- so the stream carries the
          // granularity the runner actually has. The steps themselves are still in the stream, on
          // the Pickle, with the outline row already substituted into them.
          testSteps: [{ id: testStepId }],
        },
      });
    }
  }

  /** Records the one outcome of a scenario. */
  record(pickleId: string, outcome: Outcome): void {
    const testCase = this.testCases.get(pickleId);
    if (!testCase) {
      throw new Error(`tck: no test case was built for pickle ${pickleId}, so its outcome cannot be recorded.`);
    }
    if (this.results.has(testCase.testCaseId)) {
      throw new Error(`tck: an outcome was already recorded for pickle ${pickleId}.`);
    }

    const start = outcome.start ?? this.startedAt;
    const end = outcome.end ?? start;
    const testCaseStartedId = this.newId();
    const result: TestStepResult = {
      status: outcome.status,
      duration: TimeConversion.millisecondsToDuration(end - start),
      ...(outcome.message ? { message: outcome.message } : {}),
    };

    this.results.set(testCase.testCaseId, result);
    const started = TimeConversion.millisecondsSinceEpochToTimestamp(start);
    const finished = TimeConversion.millisecondsSinceEpochToTimestamp(end);
    this.execution.push(
      {
        testCaseStarted: {
          id: testCaseStartedId,
          testCaseId: testCase.testCaseId,
          attempt: 0,
          timestamp: started,
        },
      },
      {
        testStepFinished: {
          testCaseStartedId,
          testStepId: testCase.testStepId,
          testStepResult: result,
          timestamp: finished,
        },
      },
      { testCaseFinished: { testCaseStartedId, timestamp: finished, willBeRetried: false } },
    );
  }

  /** How many test cases ended in each status, for a summary a human reads. */
  get statusCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const result of this.results.values()) {
      counts[result.status] = (counts[result.status] ?? 0) + 1;
    }
    return counts;
  }

  /**
   * The stream as newline-delimited JSON, one `Envelope` per line.
   *
   * Order is everything known before the run, then the run: `Meta`, then each feature's `Source`,
   * `GherkinDocument`, `Pickle`s and `TestCase`s, then `TestRunStarted`, the per-scenario messages,
   * and `TestRunFinished`, which says whether the run passed.
   */
  ndjson(run: { success: boolean; message?: string }): string {
    const stream: Envelope[] = [
      { meta: this.meta() },
      ...this.staticEnvelopes,
      { testRunStarted: { timestamp: TimeConversion.millisecondsSinceEpochToTimestamp(this.startedAt) } },
      ...this.execution,
      {
        testRunFinished: {
          success: run.success,
          ...(run.message ? { message: run.message } : {}),
          timestamp: TimeConversion.millisecondsSinceEpochToTimestamp(Date.now()),
        },
      },
    ];

    return `${stream.map((envelope) => JSON.stringify(envelope)).join('\n')}\n`;
  }

  private meta(): Meta {
    return {
      // The version of the Messages protocol the stream conforms to, which is the version of the
      // library that produced it rather than anything this harness chooses.
      protocolVersion: version,
      implementation: { name: IMPLEMENTATION, version: ownVersion() },
      runtime: { name: 'node.js', version: process.versions.node },
      os: { name: platform(), version: release() },
      cpu: { name: arch() },
    };
  }
}
