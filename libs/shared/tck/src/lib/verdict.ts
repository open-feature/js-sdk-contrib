import { ALL_CAPABILITIES, Capability, inexpressibleReason, isInexpressible, isReserved } from './capability';
import type { BackendType } from './control';
import type { KnownDeviation } from './deviation';
import type { PlannedScenario, RunRecord } from './scenarioRunner';
import { skipDisplayName } from './scenarioRunner';

/**
 * What a run comes to, by Appendix F's "When a run passes": two results, conformance and the
 * adopter's own tests, and what the provider claims.
 */

/** A planned scenario and the feature it belongs to. */
export interface Placed {
  uri: string;
  scenario: PlannedScenario;
}

/** A hook that threw: whose feature it ran in, and the scenario it followed where there is one. */
export interface HookFailure {
  error: unknown;
  own?: boolean;
  scenario?: PlannedScenario;
}

/** The two results, each a list of what is wrong with it; empty means it passed. */
export interface Verdict {
  conformance: string[];
  own: string[];
}

export function judge(run: {
  claimed: readonly Capability[];
  canonical: readonly Placed[];
  own: readonly Placed[];
  ownFailures: ReadonlyArray<{ what: string; error: unknown }>;
  hookFailures: readonly HookFailure[];
  record: RunRecord;
  /** Why the containerised backend did not start, where it did not. */
  backendFailure?: unknown;
}): Verdict {
  const { claimed, canonical, own, ownFailures, hookFailures, record, backendFailure } = run;
  const at = ({ uri, scenario }: Placed) => `${uri}: ${scenario.title}`;

  const conformance = canonical.flatMap((placed) => {
    const { scenario } = placed;
    // Only the capability gate may skip a canonical scenario; anything else left out did not run.
    if (scenario.missing.length) {
      return [];
    }
    if (record.failures.has(scenario)) {
      return [`failed: ${at(placed)}`];
    }
    if (!record.executed.has(scenario)) {
      return [`did not run: ${at(placed)}`];
    }
    return record.completed.has(scenario) ? [] : [`did not complete: ${at(placed)}`];
  });

  for (const capability of claimed) {
    if (!canonical.some(({ scenario }) => scenario.tags.includes(capability) && record.executed.has(scenario))) {
      conformance.push(`claimed ${capability}, and no canonical scenario of it ran`);
    }
  }

  const ownRan = own.some(({ scenario }) => record.executed.has(scenario));
  // A run that asked nothing of the adopter's own is not a pass, unless the capability gate skipped
  // them all, which is what the claims say.
  const dropped = !ownRan && own.some(({ scenario }) => !gatedOnly(scenario) && !scenario.broken);
  const whyNone = (): string => {
    if (backendFailure !== undefined) {
      return `the backend did not start: ${String(backendFailure)}`;
    }
    if (hookFailures.length) {
      return `a hook failed before them: ${String(hookFailures[0].error)}`;
    }
    return canonical.some(({ scenario }) => record.executed.has(scenario))
      ? 'a filter or a tag selection dropped all of them'
      : 'nothing of the suite ran, so look at what Jest reports first, then at filters';
  };

  const ownProblems = [
    ...(dropped ? [`none of your scenarios ran: ${whyNone()}`] : []),
    ...ownFailures.map(({ what, error }) => `does not load: ${what}: ${String(error)}`),
    ...own.flatMap((placed) => {
      const { scenario } = placed;
      const failed = record.failures.has(scenario) || scenario.broken;
      return failed ? [`failed: ${at(placed)}`] : [];
    }),
  ];

  for (const { error, own: inOwn } of hookFailures) {
    (inOwn ? ownProblems : conformance).push(`a hook failed: ${String(error)}`);
  }

  return { conformance, own: ownProblems };
}

/** Skipped because a capability is not claimed, and for no other reason. */
function gatedOnly(scenario: PlannedScenario): boolean {
  return scenario.missing.length > 0 && !scenario.deselectedBecause;
}

/**
 * The requirements the specification makes a `MUST` that are tested only behind a capability, which
 * is marked where it is not claimed. The run does not fail for it.
 */
const MUST_BEHIND: Partial<Record<Capability, string>> = {
  [Capability.Lifecycle]: 'requirements 2.8.2 and 2.8.3, for a provider that defines initialize',
  [Capability.UnavailableInit]: 'requirement 2.8.3, for a provider that defines initialize',
  [Capability.Object]: 'conditional requirement 2.2.2.1, in a typed language',
};

/** Every capability a scenario can be gated by, in the three groups a run reports. */
export function capabilityLists(claimed: ReadonlySet<Capability>): {
  claimed: string[];
  notClaimed: string[];
  notExpressible: string[];
} {
  return {
    claimed: [...claimed].sort(),
    notClaimed: ALL_CAPABILITIES.filter((c) => !isReserved(c) && !isInexpressible(c) && !claimed.has(c)).map((c) =>
      MUST_BEHIND[c] ? `${c} (a MUST behind it: ${MUST_BEHIND[c]})` : c,
    ),
    notExpressible: ALL_CAPABILITIES.filter(isInexpressible).map((c) => `${c} (${inexpressibleReason(c)})`),
  };
}

/** The text a run ends with, whether it passed or not. */
export function describeRun(run: {
  name: string;
  backendType: BackendType;
  claimed: ReadonlySet<Capability>;
  knownDeviations: readonly KnownDeviation[];
  /** Those of them that {@link outdatedDeviations} found, warned about instead of shown. */
  outdated: readonly KnownDeviation[];
  own: readonly Placed[];
  ownFailures: ReadonlyArray<unknown>;
  verdict: Verdict;
  /** Whether any canonical scenario ran at all; where none did there is no result to give. */
  ran: boolean;
  record: RunRecord;
}): string {
  const { name, backendType, verdict, own } = run;
  const lists = capabilityLists(run.claimed);
  const result = (problems: readonly string[]) => (problems.length ? 'FAILED' : 'PASSED');
  const skipped = own.filter(({ scenario }) => scenario.missing.length || scenario.deselectedBecause);
  const notRun = own.filter(
    ({ scenario }) =>
      !scenario.missing.length && !scenario.deselectedBecause && !scenario.broken && !run.record.executed.has(scenario),
  );
  // "PASSED" is only said of own tests of which at least one ran.
  const passed = own.some(({ scenario }) => run.record.executed.has(scenario)) ? 'PASSED' : 'none ran';
  const ownResult = verdict.own.length ? 'FAILED' : own.length ? passed : 'none';
  const section = (title: string, entries: readonly string[]) =>
    entries.length ? [`  ${title}:`, ...entries.map((entry) => `    ${entry}`)] : [];

  return [
    run.ran
      ? `tck [${name}]: conformance ${result(verdict.conformance)}, own tests ${ownResult}`
      : `tck [${name}]: no result, no canonical scenario ran`,
    // Jest can fail a test for what the suite never sees, so a pass here is not the last word.
    ...(run.ran && (!verdict.conformance.length || ownResult === 'PASSED')
      ? [
          '  PASSED covers what the suite saw: an error from the provider’s background or a hook of your own can ' +
            'still fail a test, and Jest’s exit code decides.',
        ]
      : []),
    `  backend control: ${backendType}`,
    `  claimed: ${lists.claimed.join(', ') || 'nothing'}`,
    `  not claimed: ${lists.notClaimed.join(', ') || 'nothing'}`,
    `  not expressible in JavaScript: ${lists.notExpressible.join(', ') || 'nothing'}`,
    ...run.knownDeviations
      .filter((deviation) => !run.outdated.includes(deviation))
      .map(
        ({ capability, scenario, summary, issue }) =>
          `  known deviation, ${capability ?? `'${scenario}'`}: ${summary} (${issue ?? 'not tracked'})`,
      ),
    ...run.outdated.map(
      ({ scenario, summary }) =>
        `  WARNING: remove the known deviation for '${scenario}' (${summary}): the scenario passed as far as ` +
        `the suite saw; check Jest’s result first`,
    ),
    ...section('conformance', verdict.conformance),
    ...section('own tests', verdict.own),
    ...section(
      'own tests not run',
      notRun.map(({ uri, scenario }) => `${uri}: ${scenario.title}`),
    ),
    ...section(
      'own tests skipped',
      skipped.map(({ scenario }) => skipDisplayName(scenario)),
    ),
  ].join('\n');
}

/**
 * The known deviations that no longer explain anything: they name a basic scenario, and every
 * scenario of that name ran and passed. Warned about, so that the entry is removed, and left out of
 * a report. They change no result, as no deviation does.
 */
export function outdatedDeviations(
  deviations: readonly KnownDeviation[],
  canonical: readonly Placed[],
  record: RunRecord,
  hookFailures: readonly HookFailure[],
): KnownDeviation[] {
  const hooked = new Set(hookFailures.map(({ scenario }) => scenario));
  const passed = (scenario: PlannedScenario) =>
    record.completed.has(scenario) && !record.failures.has(scenario) && !hooked.has(scenario);

  return deviations.filter(({ scenario: named }) => {
    const carrying = canonical.filter(({ scenario }) => scenario.title === named);
    return named !== undefined && carrying.length > 0 && carrying.every(({ scenario }) => passed(scenario));
  });
}
