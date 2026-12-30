import { runJest } from './suiteRun.testkit';

/** What the harness wires into Jest, seen from a whole run of a suite. */
describe('a suite run by Jest', () => {
  it('waits for a registration at the end of its scenario, and fails the one that never settles', () => {
    const { status, output } = runJest(['fixtures/suites/pendingRegistration.suite.ts']);

    expect(output).toContain('initialize had not settled 200ms after the scenario ended');
    expect(status).toBe(1);
  }, 60_000);
});
