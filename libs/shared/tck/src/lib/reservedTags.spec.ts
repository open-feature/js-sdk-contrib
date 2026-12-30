import { parseFeature } from 'jest-cucumber';
import { Capability, DECLARABLE_CAPABILITIES } from './capability';
import { planScenarios, scenarioRunner, skipDisplayName } from './scenarioRunner';

/** A scenario as an adopter's own feature file might write it, with the tags given. */
const extension = (tags: string) =>
  parseFeature(
    ['Feature: Vendor', '', `  ${tags}`, '  Scenario: caches', '    Given a stable provider', ''].join('\n'),
  );

/** What the runner registers with Jest for the one scenario of `parsed`, through either entry. */
function registered(parsed: ReturnType<typeof parseFeature>, entry: 'run' | 'skip') {
  const plan = planScenarios(parsed, new Set(DECLARABLE_CAPABILITIES), { include: [], exclude: ['@old'] });
  const tests: Array<{ name: string; body: () => unknown }> = [];
  const real = global.test;
  global.test = Object.assign((name: string, body: () => unknown) => void tests.push({ name, body }), {
    skip: (name: string) => void tests.push({ name, body: () => 'skipped' }),
  }) as unknown as typeof global.test;

  try {
    const runner = scenarioRunner(parsed.title, plan);
    const register = entry === 'run' ? runner.test : runner.test.skip;
    register('caches', () => undefined);
  } finally {
    global.test = real;
  }
  return tests[0];
}

/**
 * A reserved tag gates nothing, so a scenario carrying one would run and pass as if the capability
 * had been checked. No capability can be declared for it, and an adopter has to use a tag of its own.
 */
describe('a reserved tag on an extension scenario', () => {
  it.each(['run', 'skip'] as const)('fails the scenario, whether jest-cucumber would %s it', async (entry) => {
    const scenario = registered(extension(Capability.Caching), entry);

    expect(scenario.name).toBe('caches');
    await expect(async () => scenario.body()).rejects.toThrow(
      `'caches' carries ${Capability.Caching}, which is reserved: no capability can be declared for it`,
    );
  });

  it('leaves other scenarios alone', async () => {
    await expect(async () => registered(extension('@vendor'), 'run').body()).not.toThrow();
  });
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
