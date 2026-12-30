/** The part of jest-circus's state that says what it holds against the running test. */
interface CircusState {
  currentlyRunningTest?: { errors?: unknown[]; unhandledRejectionErrorByPromise?: Map<unknown, unknown> } | null;
}

/**
 * What Jest holds against the test that is running.
 *
 * An error thrown from the provider's background, or a promise left rejected there, fails the test in
 * Jest without ever reaching the scenario's body, so the scenario would count as passed. It is read
 * from jest-circus's own state, which is no public API: with another runner, or a version that keeps
 * it elsewhere, there is nothing to read and such an error fails the command alone.
 */
export function errorsJestHolds(): unknown[] {
  const key = Object.getOwnPropertySymbols(globalThis).find(({ description }) => description === 'JEST_STATE_SYMBOL');
  const state = key && (globalThis as unknown as Record<symbol, CircusState>)[key];
  const test = state?.currentlyRunningTest;
  // A rejection waits in a map of its own until the body or the hook it happened in is over.
  const held = [...(test?.errors ?? []), ...(test?.unhandledRejectionErrorByPromise?.values() ?? [])];
  // An entry is the error, or a pair of it and where the test was defined.
  return held.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
}
