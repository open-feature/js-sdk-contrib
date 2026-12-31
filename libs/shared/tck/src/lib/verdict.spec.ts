import { Capability } from './capability';
import { runJest } from './suiteRun.testkit';
import { capabilityLists, judge, outdatedDeviations } from './verdict';
import type { PlannedScenario } from './scenarioRunner';

const scenario = (title: string, tags: Capability[] = [], missing: Capability[] = []): PlannedScenario => ({
  title,
  tags,
  missing,
  reserved: [],
});

const at = (planned: PlannedScenario) => ({ uri: 'gherkin/f.feature', scenario: planned });

/** A record of the scenarios that ran, those in `failed` having failed and the others passed. */
const ran = (executed: PlannedScenario[], failed: PlannedScenario[] = []) => ({
  executed: new Set(executed),
  completed: new Set(executed.filter((planned) => !failed.includes(planned))),
  failures: new Map(failed.map((planned) => [planned, 'x'])),
});

describe('the verdict on a run', () => {
  const basic = scenario('basic');
  const claimed = scenario('claimed', [Capability.Variants]);
  const gated = scenario('gated', [Capability.Stale], [Capability.Stale]);
  const run = (over: Partial<Parameters<typeof judge>[0]> = {}) =>
    judge({
      claimed: [Capability.Variants],
      canonical: [at(basic), at(claimed), at(gated)],
      own: [],
      ownFailures: [],
      hookFailures: [],
      record: ran([basic, claimed]),
      ...over,
    });

  it('passes where every basic and claimed scenario ran and none failed', () => {
    expect(run()).toEqual({ conformance: [], own: [] });
  });

  it('fails conformance for a failed scenario, and for one that did not run', () => {
    expect(run({ record: ran([basic], [basic]) }).conformance).toEqual([
      'failed: gherkin/f.feature: basic',
      'did not run: gherkin/f.feature: claimed',
      'claimed @variants, and no canonical scenario of it ran',
    ]);
  });

  it('counts a scenario as passed only once its body completed', () => {
    const record = { executed: new Set([basic, claimed]), completed: new Set([basic]), failures: new Map() };

    expect(run({ record }).conformance).toEqual(['did not complete: gherkin/f.feature: claimed']);
  });

  it('fails own tests of which none ran, unless the capability gate skipped one of them', () => {
    const own = scenario('own');
    const gatedOwn = scenario('own behind a capability', [Capability.Stale], [Capability.Stale]);
    const deselected = { ...scenario('own deselected'), deselectedBecause: 'excluded by @own' };
    const none = (planned: PlannedScenario[]) => run({ own: planned.map(at) }).own;

    expect(none([gatedOwn])).toEqual([]);
    expect(none([gatedOwn, deselected])).toEqual([]);
    // Gated as well as deselected: the gate would have skipped it whatever the selection said.
    expect(none([{ ...gatedOwn, deselectedBecause: 'excluded by @own' }])).toEqual([]);
    expect(none([deselected])).toEqual([expect.stringContaining('none of your scenarios ran')]);
    expect(none([own, deselected])).toEqual([expect.stringContaining('none of your scenarios ran')]);
  });

  it('keeps the two results apart', () => {
    const own = scenario('own');
    const result = run({
      own: [at(own)],
      ownFailures: [{ what: 'extensions/broken.feature', error: new Error('no') }],
      record: ran([basic, claimed, own], [own]),
    });

    expect(result.conformance).toEqual([]);
    expect(result.own).toEqual([
      'does not load: extensions/broken.feature: Error: no',
      'failed: gherkin/f.feature: own',
    ]);
  });

  it('holds a failed hook against the result of the scenario it ran around', () => {
    const own = scenario('own');
    const result = run({
      own: [at(own)],
      hookFailures: [{ error: 'first', scenario: basic }, { error: 'second', own: true }, { error: 'third' }],
      record: ran([basic, claimed, own]),
    });

    expect(result.conformance).toEqual(['a hook failed: first', 'a hook failed: third']);
    expect(result.own).toEqual(['a hook failed: second']);
  });
});

describe('the capability lists', () => {
  it('sort every claimable capability into claimed, not claimed or not expressible, marking a MUST', () => {
    const lists = capabilityLists(new Set([Capability.Variants]));

    expect(lists.claimed).toEqual(['@variants']);
    expect(lists.notClaimed).toContain('@stale');
    expect(lists.notClaimed).toContainEqual(expect.stringMatching(/^@lifecycle \(a MUST behind it: .*2\.8\.2/));
    expect(lists.notClaimed).toContainEqual(expect.stringMatching(/^@unavailable \(a MUST behind it: .*2\.8\.3/));
    expect(lists.notClaimed).toContainEqual(expect.stringMatching(/^@object \(a MUST behind it: .*2\.2\.2\.1/));
    expect(lists.notClaimed).not.toContain('@caching');
    expect(lists.notExpressible).toEqual([expect.stringMatching(/^@numeric-coercion \(JavaScript has a single/)]);
  });
});

describe('what a run says', () => {
  const run = (env: NodeJS.ProcessEnv) => runJest(['fixtures/suites/claims.suite.ts'], [], env);

  it('names both results, the backend control and the capabilities, also when it passes', () => {
    const { status, output } = run({ TCK_CLAIMS: '@variants', TCK_DEVIATION: '@stale' });

    expect(output).toContain('tck [claims]: conformance PASSED, own tests none');
    expect(output).toContain('backend control: in-process');
    expect(output).toContain('claimed: @variants');
    expect(output).toMatch(/not claimed: .*@lifecycle \(a MUST behind it/);
    expect(output).toMatch(/not expressible in JavaScript: @numeric-coercion/);
    expect(output).toContain('known deviation, @stale: the fixture says so (not tracked)');
    expect(status).toBe(0);
  }, 60_000);

  it('fails conformance for a failing basic, whatever is claimed', () => {
    const { status, output } = run({ TCK_FAULT: 'value' });

    expect(output).toContain('tck [claims]: conformance FAILED, own tests none');
    expect(output).toContain('failed: gherkin/evaluation.feature: Resolve values');
    expect(status).toBe(1);
  }, 60_000);

  it('fails a claimed capability that fails, and reports it as not claimed without the claim', () => {
    const claimed = run({ TCK_CLAIMS: '@variants', TCK_FAULT: 'variant' });
    const unclaimed = run({ TCK_FAULT: 'variant' });

    expect(claimed.output).toContain('conformance FAILED');
    expect(claimed.status).toBe(1);
    expect(unclaimed.output).toContain('conformance PASSED');
    expect(unclaimed.tests.map((test) => test.title)).toContain(
      'The resolved details name the variant — SKIPPED: not claimed: @variants',
    );
    expect(unclaimed.status).toBe(0);
  }, 60_000);
});

describe('a known deviation naming a scenario that passes', () => {
  const rows = [scenario('outline'), scenario('outline')];
  const deviation = { scenario: 'outline', summary: 's' };
  const outdated = (executed: PlannedScenario[], failed: PlannedScenario[] = [], hooks: PlannedScenario[] = []) =>
    outdatedDeviations(
      [deviation],
      rows.map(at),
      ran(executed, failed),
      hooks.map((planned) => ({ error: 'x', scenario: planned })),
    );

  it('is outdated once every scenario of that name ran and passed', () => {
    expect(outdated(rows)).toEqual([deviation]);
  });

  it('stands while one of them fails, or has not run', () => {
    expect(outdated(rows, [rows[1]])).toEqual([]);
    expect(outdated([rows[0]])).toEqual([]);
  });

  it('stands where a hook failed around one of them', () => {
    expect(outdated(rows, [], [rows[0]])).toEqual([]);
  });

  it('is warned about in the output, naming the entry, and changes nothing', () => {
    const { status, output } = runJest(['fixtures/suites/claims.suite.ts'], [], {
      TCK_DEVIATION: 'An unknown flag key returns the code default',
    });

    expect(output).toContain(
      "WARNING: remove the known deviation for 'An unknown flag key returns the code default' " +
        '(the fixture says so): the scenario passed as far as the suite saw; check Jest’s result first',
    );
    expect(output).not.toContain("known deviation, 'An unknown flag key returns the code default':");
    expect(output).toContain('conformance PASSED');
    expect(status).toBe(0);
  }, 60_000);
});

describe('a run in which no canonical scenario ran', () => {
  it('has no result, neither passed nor failed', () => {
    const { status, output } = runJest(['fixtures/suites/neverStarts.suite.ts']);

    expect(output).toContain('tck [never-starts]: no result, no canonical scenario ran');
    expect(output).not.toMatch(/(conformance|own tests) (PASSED|FAILED)/);
    expect(status).toBe(1);
  }, 60_000);
});
