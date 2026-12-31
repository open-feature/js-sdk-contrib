import { Capability, DECLARABLE_CAPABILITIES } from './capability';
import { capabilitiesGatingNothing, unknownDeviationScenarios, untestableClaims } from './claims';
import { loadTckFeatures } from './runProviderTck';
import { planScenarios } from './scenarioRunner';
import { runJest } from './suiteRun.testkit';

/** The canonical scenarios, planned for a suite claiming `claimed`. */
const planned = (claimed: readonly Capability[]) =>
  loadTckFeatures(undefined).flatMap(({ parsed }) => planScenarios(parsed, new Set(claimed)));

const refused = (claimed: readonly Capability[]) => untestableClaims(planned(claimed), new Set(claimed));

/** The declarable capabilities no scenario tests when claimed alone, as the assets stand. */
const untestableAlone = DECLARABLE_CAPABILITIES.filter((capability) =>
  planned([capability]).every((scenario) => !scenario.tags.includes(capability) || scenario.missing.length),
);

describe('a claim that no canonical scenario can test', () => {
  it('exists in the assets, @events alone being one', () => {
    expect(untestableAlone).toContain(Capability.Events);
  });

  it.each(untestableAlone)('is refused for %s alone, and naming what to add makes it testable', (capability) => {
    const [problem] = refused([capability]);

    expect(problem.capability).toBe(capability);
    expect(problem.add.length).toBeGreaterThan(0);
    for (const added of problem.add) {
      expect(refused([capability, ...added]).map(({ capability }) => capability)).not.toContain(capability);
    }
  });

  it('is none where every claim has a scenario that runs', () => {
    expect(refused([Capability.Events, Capability.ConfigurationChange, Capability.Object])).toEqual([]);
    expect(refused([])).toEqual([]);
  });

  it('fails the suite before anything runs, naming a capability to add', () => {
    const { status, output, tests } = runJest(['fixtures/suites/claims.suite.ts'], [], { TCK_CLAIMS: '@events' });

    expect(output).toContain(
      'claims @events, which no canonical scenario can test without @configuration-change, or @stale',
    );
    expect(tests).toEqual([]);
    expect(status).toBe(1);
  }, 60_000);
});

describe('a declarable capability that gates no canonical scenario', () => {
  it('is none in the assets as shipped', () => {
    expect(capabilitiesGatingNothing(planned([]))).toEqual([]);
  });

  it('is found where the scenarios that carried it are gone', () => {
    const without = planned([]).filter((scenario) => !scenario.tags.includes(Capability.Object));

    expect(capabilitiesGatingNothing(without)).toEqual([Capability.Object]);
  });
});

describe('a known deviation that names a scenario', () => {
  const named = (scenario: string) => unknownDeviationScenarios(planned([]), [{ scenario, summary: 's' }]);

  it('has to name a basic scenario, an outline by its title', () => {
    expect(named('Resolve values')).toEqual([]);
    expect(named('A provider identifies itself by name')).toEqual([]);
  });

  it('is refused for a name no scenario has, or one a capability gates', () => {
    expect(named('No such scenario')).toEqual(['No such scenario']);
    expect(named('Resolve a structured value')).toEqual(['Resolve a structured value']);
  });
});
