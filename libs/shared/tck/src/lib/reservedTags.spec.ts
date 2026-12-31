import { parseFeature } from 'jest-cucumber';
import { Capability } from './capability';
import { runJest } from './suiteRun.testkit';
import { planScenarios, skipDisplayName } from './scenarioRunner';

/** A scenario as an adopter's own feature file might write it, with the tags given. */
const extension = (tags: string) =>
  parseFeature(
    ['Feature: Vendor', '', `  ${tags}`, '  Scenario: caches', '    Given a stable provider', ''].join('\n'),
  );

/**
 * A reserved tag is reserved because nothing carries it, so one that turns up is a run-integrity check
 * failing, and a run whose integrity is in doubt has no result: not a failed one, and above all not a
 * passed one.
 */
describe('a reserved tag on a collected scenario', () => {
  it('leaves the run without a result, whoever wrote the scenario', () => {
    const { status, output, tests } = runJest(['fixtures/suites/ownTests.suite.ts'], [], { TCK_OWN: 'reserved' });

    expect(output).toContain('tck [own-tests]: no result, a run-integrity check failed');
    expect(output).toContain(
      "extensions/reserved.feature: 'an own scenario with a reserved tag' carries @caching, which is reserved",
    );
    expect(output).not.toMatch(/conformance (PASSED|FAILED)/);
    expect(tests).toEqual([]);
    expect(status).toBe(1);
  }, 60_000);
});

describe('the reason an extension scenario is skipped for', () => {
  it('reports the deselection ahead of a capability this SDK cannot express', () => {
    const [scenario] = planScenarios(extension(`@old ${Capability.NumericCoercion}`), new Set(), {
      include: [],
      exclude: ['@old'],
    });

    expect(skipDisplayName(scenario)).toBe('caches — SKIPPED: scenario carries @old, named by excludeTags');
  });
});
