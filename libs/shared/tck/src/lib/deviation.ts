import type { Capability } from './capability';

/**
 * A defect the provider is known to have: something it is required to do and does not.
 *
 * It explains one of two things a run shows. A **capability the suite does not claim**, so that a
 * reader can tell the defect from a design choice. Or a **basic scenario that fails**, which the
 * deviation then names. It is shown in the output and never changes a result: a run with a failing
 * basic scenario still fails, and a claimed capability has to pass, so naming one is a configuration
 * error. Where the specification permits the choice, leaving the capability unclaimed is the whole
 * report. A flag missing from the test backend is not a defect of the provider either.
 *
 * @see https://github.com/open-feature/spec/blob/main/specification/appendix-f-provider-conformance.md
 */
export interface KnownDeviation {
  /** The unclaimed capability the defect keeps the provider from claiming. */
  readonly capability?: Capability;

  /** The title of the failing basic scenario it explains; a Scenario Outline's covers its rows. */
  readonly scenario?: string;

  /** Where the gap is tracked, absent when it is not tracked anywhere. */
  readonly issue?: string;

  /**
   * What the gap is, in a form someone comparing providers can use. Required: an entry with no
   * summary is worth less than the bare skip or failure it accompanies.
   */
  readonly summary: string;
}

/** What a deviation is about: an unclaimed capability, or a failing basic scenario by its title. */
export type DeviationSubject = Capability | { scenario: string };

/** The part of a deviation that says what it is about. */
function about(subject: DeviationSubject): Pick<KnownDeviation, 'capability' | 'scenario'> {
  return typeof subject === 'string' ? { capability: subject } : { scenario: subject.scenario };
}

/**
 * Builds a {@link KnownDeviation}.
 *
 * Two factories rather than one optional argument: "not tracked anywhere" is a claim an adopter
 * should have to make on purpose, where one factory would make it indistinguishable from a forgotten
 * argument.
 */
export const KnownDeviation = {
  /**
   * Records a deviation that is tracked somewhere.
   *
   * @param subject the unclaimed capability, or `{ scenario }` for a failing basic scenario
   * @param issue a URI where the gap is tracked
   * @param summary what the gap is
   */
  tracked(subject: DeviationSubject, issue: string, summary: string): KnownDeviation {
    return Object.freeze({ ...about(subject), issue, summary });
  },

  /**
   * Records a deviation that is not tracked anywhere yet. Worth declaring even so, because naming
   * the defect is what separates it from a capability the provider chose not to claim. Prefer
   * {@link KnownDeviation.tracked} as soon as there is an issue to point at.
   *
   * @param subject the unclaimed capability, or `{ scenario }` for a failing basic scenario
   * @param summary what the gap is
   */
  untracked(subject: DeviationSubject, summary: string): KnownDeviation {
    return Object.freeze({ ...about(subject), summary });
  },
} as const;
