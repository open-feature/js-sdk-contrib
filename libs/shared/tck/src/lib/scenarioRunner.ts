import type { IJestLike, loadFeature } from 'jest-cucumber';
import type { AdopterTagSelection } from './adopterTags';
import { adopterSkipReason } from './adopterTags';
import type { Capability } from './capability';
import { capabilityForTag, inexpressibleReason, isInexpressible, isReserved } from './capability';

/** What `loadFeature` hands back. jest-cucumber does not export the type, so it is derived. */
type ParsedFeature = ReturnType<typeof loadFeature>;
type ParsedScenario = ParsedFeature['scenarios'][number];

/** One scenario, as the harness expects jest-cucumber to define it. */
export interface PlannedScenario {
  /** The title jest-cucumber defines the scenario under; an outline example carries its expanded title. */
  title: string;
  /** Scenario tags and feature tags together, which is what gates the scenario. */
  tags: string[];
  /** The capabilities gating this scenario that the provider does not have; empty means it runs. */
  missing: Capability[];
  /** The reserved capabilities it is tagged with, which leaves the run without a result. */
  reserved: Capability[];
  /**
   * Why its steps cannot be bound, which fails it. Only an extension scenario gets that far with one,
   * a canonical one failing the whole run.
   */
  broken?: string;
  /**
   * Why the adopter's own tag selection deselects this scenario, or `undefined` where it does not.
   *
   * Always `undefined` for a canonical scenario: the exemption is applied by withholding the
   * selection from the plan rather than tested for here, so no path through this module can skip a
   * conformance scenario on an adopter's tag.
   */
  deselectedBecause?: string;
}

/**
 * Works out, ahead of the run, exactly which scenarios jest-cucumber will define from a feature and
 * which of them the capability gate will skip.
 *
 * The order is load-bearing: `bindFeature` defines every plain scenario in file order and then
 * every example of every outline, and the runner below relies on that to know which scenario it is
 * being handed. It asserts each title against the plan, so a change in jest-cucumber's behaviour
 * surfaces as a loud failure rather than a wrong skip reason.
 *
 * `selection` is the adopter's own tag selection, and is passed **only for an extension feature**.
 * Withholding it for the canonical set is what exempts a conformance scenario from being deselected,
 * and is the same decision that withholds the selection's tag filter when the file is loaded.
 */
export function planScenarios(
  parsed: ParsedFeature,
  declared: ReadonlySet<Capability>,
  selection?: AdopterTagSelection,
): PlannedScenario[] {
  const scenarios: PlannedScenario[] = [];

  const plan = (scenario: ParsedScenario): void => {
    const tags = Array.from(new Set([...scenario.tags, ...parsed.tags]));
    const missing: Capability[] = [];

    for (const tag of tags) {
      const capability = capabilityForTag(tag);
      // An unknown tag gates nothing, so it cannot make a scenario skip; the harness raises it from
      // the planned tags instead -- see `unknownCapabilityTags`. Planning stays total either way, so
      // the failure names every offending tag at once.
      if (capability && !declared.has(capability)) {
        missing.push(capability);
      }
    }

    scenarios.push({
      title: scenario.title,
      tags,
      missing,
      reserved: tags.map(capabilityForTag).filter((c): c is Capability => c !== undefined && isReserved(c)),
      // Planned alongside the capability gate because a scenario can be skipped by each for its own
      // reason, and the name it is reported under has to carry both.
      deselectedBecause: selection ? adopterSkipReason(tags, selection) : undefined,
    });
  };

  parsed.scenarios.forEach(plan);
  for (const outline of parsed.scenarioOutlines) {
    outline.scenarios.forEach(plan);
  }

  return scenarios;
}

/** What happened to the scenarios of a suite, as its run goes. */
export interface RunRecord {
  /** The scenarios whose body started. */
  executed: Set<PlannedScenario>;
  /** The scenarios whose body finished without throwing, which alone can have passed. */
  completed: Set<PlannedScenario>;
  /** The scenarios that failed in any attempt, with what they threw first. */
  failures: Map<PlannedScenario, unknown>;
  /** When each body started and finished, in milliseconds since the epoch, for the report. */
  times?: Map<PlannedScenario, { start: number; end?: number }>;
  /** The scenario whose body ran last, for the hooks that follow it. */
  current?: PlannedScenario;
  /** Whether the feature being run is the adopter's own, for a hook that runs before any body. */
  own?: boolean;
}

/** A Jest `describe` body, typed as jest-cucumber's `TestGroup` expects. */
type FeatureBody = (...args: unknown[]) => void;

/** A Jest test body, typed as jest-cucumber's `FrameworkTestCall` expects. */
type ScenarioAction = (...args: unknown[]) => void | Promise<void> | undefined;

/**
 * Builds the `describe`/`test` pair jest-cucumber calls for one feature, wrapped so that a scenario
 * the capability gate skips is named with the reason it was skipped.
 *
 * Not `scenarioNameTemplate`, which does not reach far enough: it is applied to a Scenario Outline's
 * own title while each example row is defined under its *expanded* title, so a skipped example row
 * shows no reason at all. The harness composes the name itself, at the point jest-cucumber makes the
 * `test.skip` call.
 *
 * `record` collects the scenarios whose body started, for {@link unexecutedScenarios}, and those that
 * failed: an attempt that failed stays failed, so a test Jest retries fails again.
 *
 * A scenario that cannot be bound is defined as a failing test, whether or not it would have been
 * skipped: it can neither pass nor be withheld.
 */
export function scenarioRunner(
  featureTitle: string,
  planned: readonly PlannedScenario[],
  record?: RunRecord,
  own = false,
): IJestLike {
  let index = 0;

  const describeFeature = (title: string, body: FeatureBody): void => {
    if (title !== featureTitle) {
      throw new Error(`tck: expected feature "${featureTitle}" but jest-cucumber defined "${title}"`);
    }

    index = 0;
    // Jest evaluates a describe body synchronously, so every scenario of this feature is defined
    // before this call returns.
    describe(title, (...args: unknown[]) => {
      if (record) {
        beforeAll(() => {
          record.own = own;
        });
      }
      body(...args);
    });
  };

  const next = (title: string): PlannedScenario => {
    const scenario = planned[index];
    index += 1;

    if (!scenario) {
      throw new Error(
        `tck: "${featureTitle}" defined more scenarios than the harness planned for; the extra one is "${title}"`,
      );
    }
    if (scenario.title !== title) {
      throw new Error(
        `tck: expected scenario "${scenario.title}" in "${featureTitle}" but jest-cucumber ` +
          `defined "${title}". A skip reason cannot be trusted when the plan and the run disagree, ` +
          `so the suite fails instead.`,
      );
    }

    return scenario;
  };

  /** Defines the scenario as a failing test where it can neither run nor be skipped. */
  const refused = (scenario: PlannedScenario): boolean => {
    if (!scenario.broken) {
      return false;
    }
    const reason = `'${scenario.title}' cannot be bound: ${scenario.broken}`;

    test(scenario.title, () => {
      record?.failures.set(scenario, reason);
      throw new Error(`tck: ${reason}`);
    });
    return true;
  };

  const testScenario = (title: string, action: ScenarioAction, timeout?: number): void => {
    const scenario = next(title);
    if (refused(scenario)) {
      return;
    }
    test(
      title,
      async () => {
        // `jest.retryTimes` would let a later attempt turn this green.
        if (record?.failures.has(scenario)) {
          throw new Error(
            `tck: '${title}' failed in an earlier attempt, and a retry does not undo that: ` +
              `${String(record.failures.get(scenario))}`,
          );
        }
        // Before the body: Jest gives up on a hanging one without it ever settling, and that is a
        // scenario that ran and failed, not one that was left out.
        record?.executed.add(scenario);
        if (record) {
          record.current = scenario;
        }
        const times: { start: number; end?: number } = { start: Date.now() };
        record?.times?.set(scenario, times);
        try {
          await action();
          record?.completed.add(scenario);
        } catch (error) {
          record?.failures.set(scenario, error);
          throw error;
        } finally {
          times.end = Date.now();
        }
      },
      timeout,
    );
  };

  const skipScenario = (title: string, action: ScenarioAction, timeout?: number): void => {
    const scenario = next(title);
    if (refused(scenario)) {
      return;
    }

    // Never invoked; passed on so Jest reports a skipped scenario rather than an empty test.
    test.skip(skipDisplayName(scenario), async () => action(), timeout);
  };

  return {
    describe: Object.assign(describeFeature, { skip: describeFeature, only: describeFeature }),
    test: Object.assign(testScenario, {
      skip: skipScenario,
      only: testScenario,
      concurrent: testScenario,
    }),
  };
}

/**
 * The titles of the scenarios that should have run and did not.
 *
 * Those the capability gate skips are not among them: declaring fewer capabilities narrows what a
 * run claims, which its output shows. A scenario Jest was told to leave out is different, the run
 * staying green while answering less than it appears to.
 */
export function unexecutedScenarios(
  planned: readonly PlannedScenario[],
  executed: ReadonlySet<PlannedScenario>,
): string[] {
  return planned.filter((scenario) => !scenario.missing.length && !executed.has(scenario)).map(({ title }) => title);
}

/**
 * The name a skipped scenario is reported under.
 *
 * The reason travels in the name because Jest has nowhere else to put it. **The wordings for the two
 * cases differ deliberately**: a capability that is not claimed says something about the provider, and
 * one this SDK cannot express says nothing about it at all, so the second carries the language
 * property with it rather than leaving it a lookup away in `Capability`.
 *
 * A scenario is gated by *every* capability tag that applies to it, so both clauses are emitted when
 * both apply, each naming its own capabilities.
 *
 * **The reasons are tiered**, and the first applicable tier reports alone:
 *
 *  1. The adopter's own tag selection, which only an extension scenario can meet.
 *  2. The capabilities: those not claimed and those this SDK cannot express.
 *
 * In that order, because a scenario the adoption *deselected* was never put to anything, so there is
 * no capability to report as not claimed or as unaskable. A reserved or an unknown canonical tag and
 * a scenario that cannot be bound are not skips, and do not reach here.
 */
export function skipDisplayName(scenario: PlannedScenario): string {
  return `${scenario.title} — SKIPPED: ${skipReason(scenario)}`;
}

/** Why a skipped scenario is skipped, in the words the run's output and a conformance report share. */
export function skipReason(scenario: PlannedScenario): string {
  const undeclared = scenario.missing.filter((capability) => !isInexpressible(capability));
  const inexpressible = scenario.missing.filter(isInexpressible);

  const reasons: string[] = [];
  if (scenario.deselectedBecause) {
    reasons.push(scenario.deselectedBecause);
  } else {
    // Both clauses where both apply, each naming its own capabilities, because the two say different
    // things about the same scenario.
    if (undeclared.length) {
      reasons.push(`not claimed: ${undeclared.join(' ')}`);
    }
    for (const capability of inexpressible) {
      reasons.push(`not expressible in JavaScript: ${capability} -- ${inexpressibleReason(capability)}`);
    }
  }

  // jest-cucumber also skips a scenario whose steps are pending; this suite has none, so reaching
  // here with no reason means something skipped a scenario the TCK expected to run.
  return reasons.join('; ') || 'for a reason the TCK did not ask for';
}
