import type { Capability } from './capability';
import { capabilityForTag, DECLARABLE_CAPABILITIES, isInexpressible } from './capability';
import type { KnownDeviation } from './deviation';
import type { PlannedScenario } from './scenarioRunner';

/**
 * Checks that what a suite claims can be tested by what it runs, asked of the canonical scenarios
 * planned for it.
 */

/** A claimed capability none of whose canonical scenarios would run, and what would let one. */
export interface UntestableClaim {
  capability: Capability;
  /** Alternatives, each the further capabilities that together make one of its scenarios run. */
  add: Capability[][];
}

/**
 * The claims no canonical scenario tests. Claiming `@events` alone is one: both its scenarios also
 * need `@configuration-change` or `@stale`, so a run would pass having asked nothing about it.
 */
export function untestableClaims(
  canonical: readonly PlannedScenario[],
  claimed: ReadonlySet<Capability>,
): UntestableClaim[] {
  return [...claimed].flatMap((capability) => {
    const carrying = canonical.filter((scenario) => scenario.tags.includes(capability));
    if (carrying.some((scenario) => !scenario.missing.length)) {
      return [];
    }

    // The smallest additions, one alternative per distinct set; one this SDK cannot express is none.
    const reachable = carrying.filter((scenario) => !scenario.missing.some(isInexpressible));
    const fewest = Math.min(...reachable.map((scenario) => scenario.missing.length));
    const sets = new Map(
      reachable
        .filter((scenario) => scenario.missing.length === fewest)
        .map((scenario) => [[...scenario.missing].sort().join(' '), scenario.missing]),
    );

    return [{ capability, add: [...sets.values()] }];
  });
}

/** How an {@link UntestableClaim} is put to whoever made it. */
export function describeUntestableClaim({ capability, add }: UntestableClaim): string {
  if (!add.length) {
    return `claims ${capability}, which no canonical scenario carries`;
  }
  const alternatives = add.map((set) => set.join(' and ')).join(', or ');
  return `claims ${capability}, which no canonical scenario can test without ${alternatives}`;
}

/**
 * The capabilities a suite can claim that no canonical scenario carries. Either the assets are not the
 * ones this library was built for, or a capability has outlived its scenarios.
 */
export function capabilitiesGatingNothing(canonical: readonly PlannedScenario[]): Capability[] {
  return DECLARABLE_CAPABILITIES.filter((capability) => !canonical.some(({ tags }) => tags.includes(capability)));
}

/**
 * The scenarios known deviations name that are no basic scenario: none of them has the title, or a
 * capability gates it.
 */
export function unknownDeviationScenarios(
  canonical: readonly PlannedScenario[],
  deviations: readonly KnownDeviation[],
): string[] {
  const basics = new Set(
    canonical.filter(({ tags }) => !tags.some((tag) => capabilityForTag(tag) !== undefined)).map(({ title }) => title),
  );
  return deviations.flatMap(({ scenario }) => (scenario !== undefined && !basics.has(scenario) ? [scenario] : []));
}
