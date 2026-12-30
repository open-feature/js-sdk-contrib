import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IdGenerator, TestStepResultStatus, version as messagesVersion } from '@cucumber/messages';
import type { Capability } from './capability';
import type { BackendControl, BackendType } from './control';
import { resolveBackendType } from './control';
import type { KnownDeviation } from './deviation';
import { ConformanceMessages, readFeatureMessages } from './messages';
import type { FeatureMessages, Outcome } from './messages';
import { SPEC_REVISION } from './revision';
import type { PlannedScenario, RunRecord } from './scenarioRunner';
import { skipReason } from './scenarioRunner';
import { capabilityLists } from './verdict';
import type { HookFailure, Verdict } from './verdict';
import { ownVersion, packageVersion } from './versions';

/**
 * Names the directory a conformance report is written to.
 *
 * It is an environment variable rather than a {@link TckOptions} field so that emitting a report is
 * a property of the *run* and not of the code: whoever wants a report sets it, a developer running
 * the suite locally does not, and no adopter has to change a line to publish one. Each suite writes
 * `<dir>/<name>.json` and `<dir>/<name>.ndjson`, so two suites in one run -- flagd's RPC and
 * in-process resolvers, say -- each produce their own pair without colliding.
 *
 * Unset means no report, which is the default and is not an error.
 */
export const REPORT_DIR_ENV = 'TCK_REPORT_DIR';

/** The major version of the report schema this emitter produces. */
const REPORT_SCHEMA_VERSION = '1';

/** Which TCK implementation produced the report. Fixed, and the same string in every report. */
const TCK_IMPLEMENTATION = 'js-sdk-contrib/libs/shared/tck';

const SDK_PACKAGE = '@openfeature/server-sdk';

/** The results format this emitter writes, as the schema names it. */
const RESULTS_FORMAT = 'cucumber-messages';

/** A result of the run, as the schema spells it. */
export type ReportedResult = 'passed' | 'failed';

/**
 * One run of the suite against one provider in one configuration.
 *
 * This is an **envelope**: it says what was tested, what the provider claims, whether the run passed,
 * and where the results are. It does not contain the results. Per-scenario outcomes, tags, Scenario
 * Outline row identity and the executed feature source are all already specified by Cucumber
 * Messages, so they are carried in a Messages stream that {@link results} points at, and this
 * document stays the part that is genuinely OpenFeature's.
 *
 * The shape is fixed by the schema in the specification repository, and this type is deliberately a
 * transcription of it rather than a convenient TypeScript representation: the point of the format
 * is that every language emits the same document.
 *
 * @see https://github.com/open-feature/spec/issues/424
 */
export interface ConformanceReport {
  schemaVersion: string;
  provider: {
    name: string;
    version?: string;
    language: 'javascript';
    configuration?: string;
  };
  sdk: { name: string; version: string };
  tck: {
    implementation: string;
    version: string;
    specRevision: string;
    specRelease?: string;
  };
  /**
   * What drove the backend, and how.
   *
   * Both the block and `backendType` are required by the schema, and neither is inferred — Appendix F
   * makes stating it the control's job, and {@link BackendControl.backendType} says why.
   */
  backend: { description?: string; backendType: BackendType };
  /**
   * The capability set this provider claims.
   *
   * An *input* to reading the results rather than a summary of them, which is why it cannot be
   * derived from the stream and has to be stated here. A skipped test case in the stream says the
   * question was not put to this provider; the declaration says what it claims.
   */
  declaration: {
    declared: string[];
  };
  /**
   * The two results of the run, as the test command decided them under Appendix F's "When a run
   * passes". `ownTests` is there where the adoption configures extension feature files, even if none
   * loads or none is found, and left out where it configures none, steps alone testing nothing.
   */
  verdict: {
    conformance: ReportedResult;
    ownTests?: ReportedResult;
  };
  results: {
    format: typeof RESULTS_FORMAT;
    /**
     * The Cucumber Messages release the stream was produced against.
     *
     * Messages is versioned and the implementations pin different releases, so a consumer holding two
     * reports cannot assume one schema validates both.
     */
    formatVersion: string;
    /** Where to fetch the results: a path relative to this document. */
    location: string;
    digest?: string;
  };
  /**
   * Deviations the provider acknowledges: behaviour it is *required* to have and does not. Those
   * whose scenario passed are outdated and left out.
   *
   * Optional, and **an empty array is a different claim from an absent field**. Stating none asserts
   * that deviations were considered and none found, which no suite can know on the adopter's behalf
   * -- so this is omitted entirely when the list is empty rather than emitted as `[]`.
   */
  knownDeviations?: KnownDeviation[];
}

/** What the envelope says about a run, apart from where its results are. */
export function conformanceReport(run: {
  suiteName: string;
  control: BackendControl;
  /** What the provider called itself, or `undefined` if no scenario ever registered one. */
  providerName?: string;
  claimed: ReadonlySet<Capability>;
  /** The deviations to report, without the outdated ones. */
  knownDeviations: readonly KnownDeviation[];
  verdict: Verdict;
  /** Whether the adoption configures extension feature files. */
  hasOwnTests: boolean;
}): Omit<ConformanceReport, 'results'> {
  const result = (problems: readonly string[]): ReportedResult => (problems.length ? 'failed' : 'passed');

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    provider: {
      // What the provider calls itself, not the suite name. The suite name is chosen to read well
      // in a failure message -- 'flagd-rpc' -- which makes it the configuration, and it is
      // reported as such below. One provider with two materially different modes therefore
      // produces two reports that are not interchangeable.
      name: run.providerName || run.suiteName,
      language: 'javascript',
      configuration: run.suiteName,
    },
    sdk: { name: SDK_PACKAGE, version: packageVersion(SDK_PACKAGE) },
    tck: {
      implementation: TCK_IMPLEMENTATION,
      version: ownVersion(),
      // Captured at build time from the submodule, which the published package does not carry.
      // 'unknown' rather than an empty string because the field is required and the schema asks
      // for at least seven characters; a build with no git says so instead of failing to validate.
      specRevision: SPEC_REVISION || 'unknown',
    },
    // Written unconditionally. A control that states no path is 'custom', never a guess at one
    // of the normative two.
    backend: {
      description: run.control.description,
      backendType: resolveBackendType(run.control),
    },
    declaration: { declared: capabilityLists(run.claimed).claimed },
    verdict: {
      conformance: result(run.verdict.conformance),
      ...(run.hasOwnTests ? { ownTests: result(run.verdict.own) } : {}),
    },
    // Field by field, the schema admitting no others.
    ...(run.knownDeviations.length
      ? {
          knownDeviations: run.knownDeviations.map(({ capability, scenario, issue, summary }) => ({
            ...(capability ? { capability } : {}),
            ...(scenario ? { scenario } : {}),
            ...(issue ? { issue } : {}),
            summary,
          })),
        }
      : {}),
  };
}

/** One feature file of the suite, and what the harness planned from it. */
export interface ReportedFeature {
  /** `gherkin/errors.feature` or `extensions/vendor.feature`. */
  uri: string;
  /** The text of the file. */
  source: string;
  /** Its scenarios, in the order `planScenarios` gives them. */
  scenarios: readonly PlannedScenario[];
}

/**
 * Pairs each planned scenario with its pickle, which is what identifies it in the stream.
 *
 * Both orders are every plain scenario in file order and then every row of every outline, and both
 * derive from a parse of the same file. It is checked all the same: a wrong pairing would report an
 * outcome against a scenario that did not run.
 */
export function pairPickles(
  uri: string,
  scenarios: readonly PlannedScenario[],
  compiled: FeatureMessages['planned'],
): Array<{ scenario: PlannedScenario; pickleId: string }> {
  if (scenarios.length !== compiled.length) {
    throw new Error(
      `tck: ${uri}: jest-cucumber defines ${scenarios.length} scenarios but the Gherkin compiler ` +
        `produced ${compiled.length}, so a report cannot say which outcome is whose.`,
    );
  }

  return scenarios.map((scenario, position) => {
    const { pickle } = compiled[position];
    if (pickle.name !== scenario.title) {
      throw new Error(
        `tck: ${uri}: jest-cucumber's scenario ${position} is "${scenario.title}" but the pickle at ` +
          `that position is "${pickle.name}", so a report cannot say which outcome is whose.`,
      );
    }
    return { scenario, pickleId: pickle.id };
  });
}

/** The outcome of one planned scenario, from what the run recorded. */
function outcome(scenario: PlannedScenario, record: RunRecord, hookFailures: readonly HookFailure[]): Outcome {
  const times = record.times?.get(scenario);
  const failed = (message: string): Outcome => ({ status: TestStepResultStatus.FAILED, ...times, message });
  const skipped = (message: string): Outcome => ({ status: TestStepResultStatus.SKIPPED, message });

  if (record.failures.has(scenario)) {
    const error = record.failures.get(scenario);
    return failed(error instanceof Error ? error.message : String(error));
  }
  // Before the gate, as the runner has it: a scenario that cannot be bound fails, claimed or not.
  if (scenario.broken) {
    return failed(`cannot be bound: ${scenario.broken}`);
  }
  if (scenario.missing.length || scenario.deselectedBecause) {
    return skipped(skipReason(scenario));
  }
  // The hooks are part of a scenario: one that failed around it failed it, whatever its body did.
  const hook = hookFailures.find((failure) => failure.scenario === scenario);
  if (hook) {
    return failed(`a hook failed: ${String(hook.error)}`);
  }
  if (record.completed.has(scenario)) {
    return { status: TestStepResultStatus.PASSED, ...times };
  }
  if (record.executed.has(scenario)) {
    return failed('its body did not complete');
  }
  // Only an adopter's own scenario gets here, a canonical one leaving the run without a report.
  return skipped('did not run: left out by a filter');
}

/**
 * The results of a run as a Cucumber Messages stream: every planned scenario exactly once, whatever
 * became of it, which is what makes a skip checkable against a pass.
 */
export function conformanceResults(run: {
  features: readonly ReportedFeature[];
  record: RunRecord;
  verdict: Verdict;
  hookFailures?: readonly HookFailure[];
  startedAt?: number;
}): { ndjson: string; statusCounts: Record<string, number> } {
  const messages = new ConformanceMessages(IdGenerator.incrementing(), run.startedAt);
  const hookFailures = run.hookFailures ?? [];

  for (const { uri, source, scenarios } of run.features) {
    const feature = readFeatureMessages(uri, source, messages.newId);
    messages.addFeature(feature);
    for (const { scenario, pickleId } of pairPickles(uri, scenarios, feature.planned)) {
      messages.record(pickleId, outcome(scenario, run.record, hookFailures));
    }
  }

  const success = !run.verdict.conformance.length && !run.verdict.own.length;
  // A hook of the suite's own teardown has no scenario to be held against.
  const unplaced = hookFailures.filter(({ scenario }) => !scenario);
  const message = unplaced.map(({ error }) => `a hook failed: ${String(error)}`).join('; ');

  return { ndjson: messages.ndjson({ success, message }), statusCounts: messages.statusCounts };
}

/** Where a run's two files are. */
export interface WrittenReport {
  /** The envelope: `<dir>/<name>.json`. */
  report: string;
  /** The Cucumber Messages stream the envelope points at: `<dir>/<name>.ndjson`. */
  results: string;
}

/** The directory reports were asked for in, or `undefined` where none was. */
export function reportDirectory(): string | undefined {
  return (process.env[REPORT_DIR_ENV] ?? '').trim() || undefined;
}

function reportPaths(dir: string, suiteName: string): WrittenReport {
  const stem = reportBaseName(suiteName);
  return { report: join(dir, `${stem}.json`), results: join(dir, `${stem}.ndjson`) };
}

/**
 * Removes the report an earlier run of this suite left, so that a run which writes none does not
 * leave an old one to be taken for its own.
 */
export function removeConformanceReport(dir: string, suiteName: string): void {
  const { report, results } = reportPaths(dir, suiteName);
  rmSync(report, { force: true });
  rmSync(results, { force: true });
}

/**
 * Writes the two files: the results stream, then the envelope naming it and carrying its digest. In
 * that order, so an envelope never points at a file that is not there yet.
 *
 * A failure to write throws rather than being logged and ignored. CI that asked for a report and
 * silently did not get one is how a publishing pipeline ends up serving a stale result forever.
 */
export function writeConformanceReport(
  dir: string,
  suiteName: string,
  envelope: Omit<ConformanceReport, 'results'>,
  ndjson: string,
): WrittenReport {
  const written = reportPaths(dir, suiteName);
  const report: ConformanceReport = {
    ...envelope,
    results: {
      format: RESULTS_FORMAT,
      // Taken from the library that produced the stream rather than written down, and the same value
      // the stream reports in its own Meta message, so the envelope and the stream cannot disagree
      // about which release produced it.
      formatVersion: messagesVersion,
      // Relative to the envelope, so a published pair can be moved as a unit.
      location: `${reportBaseName(suiteName)}.ndjson`,
      digest: `sha256:${createHash('sha256').update(ndjson, 'utf8').digest('hex')}`,
    },
  };

  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(written.results, ndjson, 'utf8');
    writeFileSync(written.report, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  } catch (error) {
    throw new Error(
      `tck [${suiteName}]: could not write the conformance report to ${dir}: ` +
        `${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return written;
}

/**
 * Turns a suite name into the stem both of its files are named after.
 *
 * Suite names are chosen to read well in failure messages rather than to be path-safe, so anything
 * not obviously safe becomes a hyphen. Without this a suite named `flagd/rpc` would silently write
 * outside the directory it was given.
 */
export function reportBaseName(suiteName: string): string {
  const cleaned = suiteName.replace(/[^A-Za-z0-9\-_.]/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  return cleaned || 'report';
}
