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

/** A hook that threw, and the scenario it ran around where that is known. */
export interface HookFailure {
  error: unknown;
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
}): Verdict {
  const { claimed, canonical, own, ownFailures, hookFailures, record } = run;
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
    return record.executed.has(scenario) ? [] : [`did not run: ${at(placed)}`];
  });

  for (const capability of claimed) {
    if (!canonical.some(({ scenario }) => scenario.tags.includes(capability) && record.executed.has(scenario))) {
      conformance.push(`claimed ${capability}, and no canonical scenario of it ran`);
    }
  }

  const ownProblems = [
    ...ownFailures.map(({ what, error }) => `does not load: ${what}: ${String(error)}`),
    ...own.flatMap((placed) => {
      const { scenario } = placed;
      const failed = record.failures.has(scenario) || scenario.broken || scenario.reserved.length;
      return failed ? [`failed: ${at(placed)}`] : [];
    }),
  ];

  const owned = new Set(own.map(({ scenario }) => scenario));
  for (const { error, scenario } of hookFailures) {
    (scenario && owned.has(scenario) ? ownProblems : conformance).push(`a hook failed: ${String(error)}`);
  }

  return { conformance, own: ownProblems };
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
  own: readonly Placed[];
  ownFailures: ReadonlyArray<unknown>;
  verdict: Verdict;
}): string {
  const { name, backendType, verdict, own } = run;
  const lists = capabilityLists(run.claimed);
  const result = (problems: readonly string[]) => (problems.length ? 'FAILED' : 'PASSED');
  const ownResult = own.length || run.ownFailures.length || verdict.own.length ? result(verdict.own) : 'none';
  const skipped = own.filter(({ scenario }) => scenario.missing.length || scenario.deselectedBecause);
  const section = (title: string, entries: readonly string[]) =>
    entries.length ? [`  ${title}:`, ...entries.map((entry) => `    ${entry}`)] : [];

  return [
    `tck [${name}]: conformance ${result(verdict.conformance)}, own tests ${ownResult}`,
    `  backend control: ${backendType}`,
    `  claimed: ${lists.claimed.join(', ') || 'nothing'}`,
    `  not claimed: ${lists.notClaimed.join(', ') || 'nothing'}`,
    `  not expressible in JavaScript: ${lists.notExpressible.join(', ') || 'nothing'}`,
    ...run.knownDeviations.map(
      ({ capability, scenario, summary, issue }) =>
        `  known deviation, ${capability ?? `'${scenario}'`}: ${summary} (${issue ?? 'not tracked'})`,
    ),
    ...section('conformance', verdict.conformance),
    ...section('own tests', verdict.own),
    ...section(
      'own tests skipped',
      skipped.map(({ scenario }) => skipDisplayName(scenario)),
    ),
  ].join('\n');
}
