import { loadTckFeatures } from './runProviderTck';
import { planScenarios } from './scenarioRunner';
import { runJest } from './suiteRun.testkit';

/** What the harness wires into Jest, seen from a whole run of a suite. */
describe('a suite run by Jest', () => {
  it('waits for a registration at the end of its scenario, and gives up on one that never settles', () => {
    const { status, output } = runJest(['fixtures/suites/pendingRegistration.suite.ts']);

    expect(output).toContain("the initialize of 'never-settles' had not settled 200ms");
    expect(status).toBe(0);
  }, 60_000);

  it('refuses an outline whose later row needs another step definition than its first', () => {
    const { status, output } = runJest(['fixtures/suites/misboundOutline.suite.ts']);

    expect(output).toContain("example row 2: 'a unavailable provider' matches /^an? unavailable provider$/");
    expect(status).toBe(1);
  }, 60_000);

  describe('with a test of the adopter’s own in the same file', () => {
    const incomplete = /tck \[[a-z-]+\]: (\d+) of \1 canonical scenarios did not run/;

    it('fails when a filter selects only that test', () => {
      const { status, output } = runJest(['fixtures/suites/withOwnTest.suite.ts'], ['-t', 'own test']);

      expect(output).toMatch(incomplete);
      expect(status).toBe(1);
    }, 60_000);

    it('fails when that test is focused with it.only', () => {
      const { status, output } = runJest(['fixtures/suites/onlyOwnTest.suite.ts']);

      expect(output).toMatch(incomplete);
      expect(status).toBe(1);
    }, 60_000);
  });

  describe('with several suite files in one process', () => {
    const both = ['fixtures/suites/withOwnTest.suite.ts', 'fixtures/suites/second.suite.ts'];

    it('passes when both run in full', () => {
      const { status, output } = runJest(both);

      expect(output).not.toContain('did not run');
      expect(status).toBe(0);
    }, 60_000);

    it('fails only the file a filter cut into, a filter matching nothing in a file going unseen', () => {
      const { status, output } = runJest(both, ['-t', 'own test']);

      expect(output).toContain('tck [with-own-test]:');
      expect(output).not.toContain('tck [second]:');
      expect(output).toMatch(/Test Suites: 1 failed, 1 skipped/);
      expect(status).toBe(1);
    }, 60_000);
  });
});

/** The canonical titles, split by whether any capability tag gates them. */
function canonicalTitles(): { basic: string[]; gated: string[] } {
  const plans = loadTckFeatures(undefined).flatMap(({ parsed }) => planScenarios(parsed, new Set()));
  return {
    basic: plans.filter((scenario) => !scenario.missing.length).map(({ title }) => title),
    gated: plans.filter((scenario) => scenario.missing.length).map(({ title }) => title),
  };
}

describe('a suite that claims nothing', () => {
  it('runs exactly the basics, and reports every other canonical scenario as skipped', () => {
    const { status, tests } = runJest(['fixtures/suites/second.suite.ts']);
    const { basic, gated } = canonicalTitles();

    expect(basic.length).toBeGreaterThan(0);
    expect(tests.filter((test) => test.status === 'passed').map((test) => test.title)).toEqual(basic);
    expect(tests.filter((test) => test.status !== 'passed').map((test) => test.title.split(' — SKIPPED: ')[0])).toEqual(
      gated,
    );
    expect(status).toBe(0);
  }, 60_000);
});

describe('a failure in a suite that retries', () => {
  const retried = (fault: string) => runJest(['fixtures/suites/retried.suite.ts'], [], { TCK_FAULT: fault });

  it('passes where nothing fails, retries or not', () => {
    expect(retried('').status).toBe(0);
  }, 60_000);

  it.each(['scenario', 'hang', 'uncaught', 'before', 'after'])(
    'stays a failure where the first attempt fails by %s',
    (fault) => {
      const { status, tests } = retried(fault);

      expect(tests.filter((test) => test.status === 'failed')).toHaveLength(1);
      expect(status).toBe(1);
    },
    60_000,
  );

  it('notes a hook once, however it ends after Jest has given up on it', () => {
    const { status, output } = retried('late');

    expect(output).toContain('a hook failed: Error: it did not finish in time');
    expect(output).not.toContain('a hook failed: Error: the backend did not reset in time');
    expect(status).toBe(1);
  }, 60_000);

  it('stays a failure where the first preparation of the backend fails', () => {
    const { status, output, tests } = retried('hook');

    expect(output).toContain('a hook failed: Error: the backend did not reset');
    // Its body never ran, and it is a scenario that failed all the same.
    expect(output).toContain('failed: gherkin/errors.feature: ');
    expect(output).not.toContain('did not run');
    expect(tests.filter((test) => test.status === 'failed')).toHaveLength(1);
    expect(status).toBe(1);
  }, 60_000);
});

describe('a suite whose own tests are broken', () => {
  const run = (own: string) => {
    const result = runJest(['fixtures/suites/ownTests.suite.ts'], [], { TCK_OWN: own });
    const canonical = result.tests.filter(
      (test) => !test.ancestorTitles.includes('Own tests') && !test.title.includes('.feature'),
    );
    return { ...result, canonical, own: result.tests.filter((test) => !canonical.includes(test)) };
  };

  it.each([
    ['failing', 'the own step failed'],
    ['undefined', "no step definition matches 'a step nobody has defined'"],
    ['unloadable', 'extensions/unloadable.feature has tags that jest-cucumber drops'],
    ['redefining', "2 step definitions match 'a stable provider'"],
  ])(
    'fails the run where an extension is %s, the canonical scenarios passing all the same',
    (own, reason) => {
      const result = run(own);

      expect(result.status).toBe(1);
      expect(result.output).toContain('tck [own-tests]: conformance PASSED, own tests FAILED');
      expect(result.output).toContain(reason);
      expect(result.canonical.length).toBeGreaterThan(0);
      expect(result.canonical.filter((test) => test.status === 'failed')).toEqual([]);
      expect(result.canonical.filter((test) => test.status === 'passed').length).toBeGreaterThan(0);
      expect(result.own.filter((test) => test.status === 'failed')).toHaveLength(1);
    },
    60_000,
  );
});

describe('what a run says it passed', () => {
  const retried = (fault: string) => runJest(['fixtures/suites/retried.suite.ts'], [], { TCK_FAULT: fault });

  it('is not a scenario Jest timed out on', () => {
    expect(retried('hang').output).toContain('tck [retried]: conformance FAILED');
  }, 60_000);

  it('is only what the suite saw, which the output says where Jest can see more', () => {
    const { status, output } = retried('after');

    expect(output).toContain('PASSED covers what the suite saw');
    expect(status).toBe(1);
  }, 60_000);
});

describe('step definitions that cannot be registered', () => {
  const run = (own: string) => runJest(['fixtures/suites/ownTests.suite.ts'], [], { TCK_OWN: own });

  it('fail the own tests where there is a feature file for them', () => {
    const { status, output } = run('unregistrable');

    expect(output).toContain('tck [own-tests]: conformance PASSED, own tests FAILED');
    expect(output).toContain('extensionSteps: Error: the own definitions cannot be registered');
    expect(status).toBe(1);
  }, 60_000);

  it('leave no result where there is no feature file', () => {
    const { status, output, tests } = run('unregistrable-alone');

    expect(output).toContain('tck [own-tests]: no result, extensionSteps does not load');
    expect(output).toContain('the own definitions cannot be registered');
    expect(output).not.toMatch(/(conformance|own tests) (PASSED|FAILED)/);
    expect(tests).toEqual([]);
    expect(status).toBe(1);
  }, 60_000);
});

describe('a result that no test of the run shows', () => {
  it('fails the run all the same, as where a filter drops the test of a file that does not load', () => {
    const { status, output, tests } = runJest(
      ['fixtures/suites/ownTests.suite.ts'],
      ['--testNamePattern', '^(?!.*does not load)'],
      { TCK_OWN: 'unloadable' },
    );

    expect(tests.filter((test) => test.status === 'failed')).toEqual([]);
    expect(output).toContain('own tests FAILED');
    expect(output).toContain('tck [own-tests]: own tests failed');
    expect(status).toBe(1);
  }, 60_000);
});

describe('the result of the own tests', () => {
  const run = (env: NodeJS.ProcessEnv, args: string[] = []) =>
    runJest(['fixtures/suites/ownTests.suite.ts'], args, { TCK_OWN: 'passing', ...env });
  const verdict = (conformance: string, own: string) => `tck [own-tests]: conformance ${conformance}, own tests ${own}`;

  it('takes a hook that failed before an own scenario, leaving conformance alone', () => {
    const { status, output } = run({ TCK_HOOK: '1' });

    expect(output).toContain(verdict('PASSED', 'FAILED'));
    expect(status).toBe(1);
  }, 60_000);

  it('lists an own scenario a filter left out, and passes on those that ran', () => {
    const { status, output } = run({}, ['--testNamePattern', '^(?!.*a second own scenario)']);

    expect(output).toContain(verdict('PASSED', 'PASSED'));
    expect(output).toContain('own tests not run:');
    expect(output).toContain('extensions/passing.feature: a second own scenario');
    expect(status).toBe(0);
  }, 60_000);

  it.each([
    ['a filter', {}, ['--testNamePattern', '^(?!.*own scenario)']],
    ['a tag selection', { TCK_EXCLUDE: '@own' }, []],
  ] as const)(
    'fails where %s drops all of them',
    (_what, env, args) => {
      const { status, output } = run(env, [...args]);

      expect(output).toContain(verdict('PASSED', 'FAILED'));
      expect(output).toContain('none of your scenarios ran');
      expect(status).toBe(1);
    },
    60_000,
  );

  it('fails for a file that has no scenarios', () => {
    const { status, output } = run({ TCK_OWN: 'empty' });

    expect(output).toContain(verdict('PASSED', 'FAILED'));
    expect(output).toContain('extensions/empty.feature: Error: it has no scenarios');
    expect(status).toBe(1);
  }, 60_000);

  it.each([
    ['all of them', { TCK_OWN: 'gated' }],
    ['one of them, a tag selection the rest', { TCK_OWN: 'mixed', TCK_EXCLUDE: '@own' }],
  ])(
    'does not fail where the capability gate skipped %s, and does not say they passed',
    (_what, env) => {
      const { status, output } = run(env);

      expect(output).toContain(verdict('PASSED', 'none ran'));
      expect(status).toBe(0);
    },
    60_000,
  );
});

/**
 * The limits the README names: Jest runs no hooks of a block in which no test runs, so the suite
 * cannot speak up. These pin that it is so, and that the results show what a CI job has to look for.
 */
describe('a run the suite cannot see', () => {
  const unexplained = (tests: Array<{ status: string; title: string; ancestorTitles: string[] }>) =>
    tests.filter(
      (test) =>
        test.ancestorTitles.some((title) => title.startsWith('tck [')) &&
        test.status === 'pending' &&
        !test.title.includes(' — SKIPPED: '),
    );

  it.each([
    ['a call inside describe.skip', 'fixtures/suites/skippedCall.suite.ts', []],
    ['a filter outside a surrounding describe', 'fixtures/suites/nestedCall.suite.ts', ['-t', 'outside it']],
  ] as const)(
    'ends green for %s, leaving scenarios pending without a reason',
    (_what, file, args) => {
      const { status, output, tests } = runJest([file], [...args]);

      expect(status).toBe(0);
      expect(output).not.toContain('conformance');
      expect(unexplained(tests).length).toBeGreaterThan(0);
    },
    60_000,
  );
});

describe('own scenarios of which none ran', () => {
  it('are blamed on the hook that failed before them, not on a filter', () => {
    const { output } = runJest(['fixtures/suites/ownTests.suite.ts'], [], { TCK_OWN: 'passing', TCK_HOOK: '1' });

    expect(output).toContain('none of your scenarios ran: a hook failed before them: Error: the backend did not reset');
    expect(output).not.toContain('a filter or a tag selection');
  }, 60_000);

  it('are blamed on the backend where it did not start', () => {
    const { status, output } = runJest(['fixtures/suites/stackFails.suite.ts']);

    expect(output).toContain('none of your scenarios ran: the backend did not start: Error: the daemon said no');
    expect(output).not.toContain('a filter or a tag selection');
    expect(status).toBe(1);
  }, 60_000);
});
