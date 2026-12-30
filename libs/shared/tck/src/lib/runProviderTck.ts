import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StepDefinitions } from 'jest-cucumber';
import { loadFeature } from 'jest-cucumber';
import { OpenFeature } from '@openfeature/server-sdk';
import type { AdopterTagSelection } from './adopterTags';
import { adopterTagFilter, resolveAdopterTags } from './adopterTags';
import { resolveAssetDir } from './assets';
import { backendStart } from './backendStart';
import { bindFeature, bindingProblems, collectDefinitions } from './bind';
import type { Definition } from './bind';
import type { Capability } from './capability';
import { expiredReservations, unknownCapabilityTags } from './capability';
import {
  capabilitiesGatingNothing,
  describeUntestableClaim,
  unknownDeviationScenarios,
  untestableClaims,
} from './claims';
import { CANONICAL_PREFIX, featureFiles, featureUri, resolveExtensionFeatures } from './extensions';
import { droppedTags } from './featureChecks';
import { errorsJestHolds } from './jestErrors';
import type { TckOptions } from './options';
import { eventTimeout, readyTimeout, resolveCapabilities } from './options';
import {
  conformanceReport,
  conformanceResults,
  removeConformanceReport,
  reportDirectory,
  writeConformanceReport,
} from './report';
import { revisionProblem } from './revisionCheck';
import { resolveBackendType } from './control';
import { endScenario } from './registration';
import type { PlannedScenario, RunRecord } from './scenarioRunner';
import { planScenarios, scenarioRunner, unexecutedScenarios } from './scenarioRunner';
import { TckState } from './state';
import { eventSteps } from './steps/eventSteps';
import { flagSteps } from './steps/flagSteps';
import { providerSteps } from './steps/providerSteps';
import { registerSuiteUnderTest } from './underTest';
import { describeRun, judge, outdatedDeviations } from './verdict';
import type { HookFailure, Placed } from './verdict';

/** The glob matching the canonical feature files packaged with this library. */
export const FEATURES_GLOB = join(resolveAssetDir('features'), '*.feature');

/** Something of the adopter's own that could not be loaded. */
export interface OwnFailure {
  what: string;
  error: unknown;
}

/** One feature file: its identity, jest-cucumber's parse, and where it came from. */
export interface TckFeature {
  /** Prefix and path, `gherkin/errors.feature` or `extensions/vendor.feature`; see Appendix F. */
  uri: string;
  parsed: ReturnType<typeof loadFeature>;
  /** The text of the file, which a conformance report carries. */
  source: string;
  /**
   * Whether this file is part of the canonical conformance set; false for one an adopter supplied
   * through {@link TckOptions.extensionFeatures}. The distinction keeps an extension out of anything
   * that reads as a conformance claim.
   */
  canonical: boolean;
}

/**
 * The canonical feature files, loaded one at a time rather than through the glob.
 *
 * Per file, because a feature's path is what identifies the feature a scenario belongs to, and
 * `loadFeatures` does not say which file it parsed which feature from.
 */
export function loadTckFeatures(tagFilter: string | undefined): TckFeature[] {
  const dir = resolveAssetDir('features');

  return featureFiles(dir).map((path) => {
    const uri = featureUri(CANONICAL_PREFIX, dir, path);
    return { uri, ...load(path, uri, tagFilter), canonical: true };
  });
}

/** Parses one feature file, refusing what jest-cucumber would silently drop from it. */
function load(path: string, uri: string, tagFilter: string | undefined): Pick<TckFeature, 'parsed' | 'source'> {
  const source = readFileSync(path, 'utf8');
  const dropped = droppedTags(source);
  if (dropped.length) {
    throw new Error(
      `tck: ${uri} has tags that jest-cucumber drops (${dropped.join(', ')}), so they would gate nothing. It ` +
        `drops, for example, those of a Rule. Put them where a scenario carries them, or remove them.`,
    );
  }
  return { parsed: loadFeature(path, { tagFilter }), source };
}

/**
 * The feature files an adopter contributed, loaded the same way the canonical ones are.
 *
 * The same loader and the same tag filter, so an extension scenario is gated by the capability
 * declaration exactly as a canonical one is; only the `canonical` flag differs.
 * `resolveExtensionFeatures` identifies each under its own prefix, so none can be taken for a
 * canonical one, and refuses a canonical file named again before a line of it is parsed.
 */
export function loadExtensionFeatures(
  paths: readonly string[],
  tagFilter: string | undefined,
  failures?: OwnFailure[],
): TckFeature[] {
  if (!paths.length) {
    return [];
  }

  // Thrown where nobody collects, and otherwise kept per file, so that one broken file does not take
  // the others with it.
  const attempt = <T>(what: string, load: () => T[]): T[] => {
    try {
      return load();
    } catch (error) {
      if (!failures) {
        throw error;
      }
      failures.push({ what, error });
      return [];
    }
  };

  return attempt('extensionFeatures', () => resolveExtensionFeatures(paths, resolveAssetDir('features'))).flatMap(
    ({ uri, path }) => attempt(uri, () => [{ uri, ...load(path, uri, tagFilter), canonical: false }]),
  );
}

/**
 * Plans every feature, applying the adopter's own tag selection to the extension ones alone.
 *
 * **This is the canonical exemption**, and it is one decision rather than a test repeated per
 * scenario: a conformance scenario is not an adoption's to deselect, so the selection does not reach
 * its plan at all. Separated from {@link runProviderTck} so that exemption can be asserted — the
 * harness itself only runs under Jest, where a skipped scenario is green and says nothing.
 *
 * The same split is made when the files are loaded, the selection's tag filter going to the
 * extension features only. Both halves are needed: the filter is what skips the scenario and the
 * plan is what names the reason, and a scenario skipped with no planned reason is reported as
 * skipped "for a reason the TCK did not ask for" rather than silently.
 */
export function planFeatures(
  features: readonly TckFeature[],
  declared: ReadonlySet<Capability>,
  selection: AdopterTagSelection,
): PlannedScenario[][] {
  return features.map(({ parsed, canonical }) => planScenarios(parsed, declared, canonical ? undefined : selection));
}

/**
 * A run-integrity check that failed, or could not be performed: there is then no result. The suite
 * fails while it is collected, so nothing runs, neither result is printed and nothing is reported.
 */
function noResult(name: string, why: string): Error {
  return new Error(`tck [${name}]: no result, a run-integrity check failed: ${why}`);
}

/** Runs one step of collecting, a failure of which leaves no result. */
function checked<T>(name: string, collect: () => T): T {
  try {
    return collect();
  } catch (error) {
    throw noResult(name, (error as Error).message);
  }
}

/** Accepts an option that may be given once or several times, and always yields a list. */
function asList<T>(value: T | readonly T[] | undefined): readonly T[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? (value as readonly T[]) : ([value] as readonly T[]);
}

/**
 * The canonical flag set as raw JSON, and the control-API document a containerised backend must
 * implement, re-exported from where they are resolved.
 *
 * One definition of each path is the point: the file an adopter seeds a backend from is provably the
 * same file {@link canonicalFlagSet} builds this library's in-memory configuration out of.
 */
export { CANONICAL_FLAGS_PATH, CONTROL_API_PATH } from './assets';

/**
 * Runs the OpenFeature Provider Conformance Suite against the provider described by `options`.
 *
 * Call it once at the top level of a `.spec.ts` file, unconditionally. Every scenario becomes a Jest test, so `-t`
 * selects one and failures name a scenario. A run narrowed that way fails, not having executed the
 * whole canonical set, and so does `-t` or `it.only` aimed at a test of your own in the same file.
 *
 * Some cases cannot be detected, Jest running no hooks of a block in which no test runs: a filter
 * that matches nothing in the file; a call inside `describe.skip`; and a call inside a `describe` of
 * yours with a filter or an `.only` that selects only tests outside it. The run then succeeds, so a
 * CI job has to check Jest's results: every suite file is in them, a TCK scenario ran in each, and
 * none is pending without the library's `— SKIPPED:` reason.
 *
 * ```ts
 * const control = new InProcessControl();
 *
 * runProviderTck({
 *   name: 'in-memory',
 *   control,
 *   newProvider: () => control.newProvider(),
 *   capabilities: [Capability.Events, Capability.ConfigurationChange, Capability.Object],
 * });
 * ```
 *
 * One suite per file: an extension step reaches the suite of its file through
 * {@link clientUnderTest}, so a second call is refused.
 */
export function runProviderTck(options: TckOptions): void {
  // First, so that no way this run can end leaves an earlier run's report where this one's would be.
  const reportDir = reportDirectory();
  if (reportDir) {
    removeConformanceReport(reportDir, options.name);
  }
  const startedAt = Date.now();

  const { declared, undeclared, knownDeviations } = resolveCapabilities(options);

  // Checked here, with the capability declaration and before any feature is loaded, so a malformed
  // or contradictory selection fails once and cleanly rather than per scenario it would have touched.
  const adopterTags = resolveAdopterTags(options);

  const state = new TckState(options);

  // Jest's 5s default is shorter than every bound this suite works to, and whichever cap fires first
  // wins: without this line the harness's own timeouts -- which name the thing that did not happen --
  // are unreachable. Measured: a deliberately broken `@unavailable` scenario bounding its error event
  // at 10000ms failed at 5001ms instead. Derived from the suite's own bounds because a scenario may
  // wait three times over and make two direct lifecycle calls on top of registration; it is a
  // backstop, never the thing that should fire.
  jest.setTimeout(3 * (eventTimeout(options) + readyTimeout(options)));

  // Before anything else observable happens, so a second call in the same file is refused at once.
  registerSuiteUnderTest(state);

  // Excluding an undeclared capability marks its scenarios `skippedViaTagFilter`, which
  // jest-cucumber turns into `test.skip`: reported as SKIPPED rather than quietly omitted, with the
  // reason in the scenario name because Jest has nowhere else to put it.
  const tagFilter = undeclared.length ? undeclared.map((capability) => `not ${capability}`).join(' and ') : undefined;

  // The adopter's own selection rides on the same mechanism, and on the extension features alone: a
  // canonical scenario is the conformance claim and is not an adoption's to deselect. The exemption
  // is this line and the one that plans the two sets differently -- there is no per-scenario test
  // for canonical-ness that a future caller could forget.
  const adopterFilter = adopterTagFilter(adopterTags);
  const extensionTagFilter = [tagFilter, adopterFilter].filter(Boolean).join(' and ') || undefined;

  // Before a feature file is read: they have to be the ones of the revision this library records.
  const drifted = revisionProblem();
  if (drifted) {
    throw noResult(options.name, drifted);
  }

  // What is wrong with the adopter's own files fails the own tests and leaves the canonical scenarios
  // to run.
  const ownFailures: OwnFailure[] = [];

  // The canonical set first and always, then whatever the adopter added, so no wiring mistake can
  // leave a canonical feature out.
  const features = [
    ...checked(options.name, () => loadTckFeatures(tagFilter)),
    ...loadExtensionFeatures(asList(options.extensionFeatures), extensionTagFilter, ownFailures),
  ];

  // jest-cucumber accepts a runner to make its test/test.skip calls through, and that is the only
  // seam reaching a Scenario Outline's example rows -- `scenarioNameTemplate` does not.
  const plans = planFeatures(features, declared, adopterTags);

  features.forEach(({ uri, canonical: isCanonical }, position) => {
    if (!isCanonical && !plans[position].length) {
      ownFailures.push({ what: uri, error: new Error('it has no scenarios') });
    }
  });

  const canonicalDefinitions = collectDefinitions([providerSteps(state), flagSteps(state), eventSteps(state)]);
  const ownDefinitions: Definition[] = [...canonicalDefinitions];
  try {
    ownDefinitions.push(...collectDefinitions(asList<StepDefinitions>(options.extensionSteps)));
  } catch (error) {
    // Without a feature file there are no own tests to fail: the configuration is wrong, and there is
    // no result.
    if (!asList(options.extensionFeatures).length) {
      throw new Error(
        `tck [${options.name}]: no result, extensionSteps does not load and there is no extension ` +
          `feature file it could belong to: ${String(error)}`,
      );
    }
    ownFailures.push({ what: 'extensionSteps', error });
  }

  // An outline row that needs another definition than the first, or a step without exactly one, fails
  // the run where it is canonical and that scenario where it is the adopter's.
  const problems = new Map<TckFeature['parsed'], Map<string, string>>();
  features.forEach(({ uri, parsed, canonical: isCanonical }, position) => {
    const found = bindingProblems(uri, parsed, isCanonical ? canonicalDefinitions : ownDefinitions);
    if (isCanonical && found.size) {
      throw noResult(
        options.name,
        `${uri} cannot be bound to the library's steps: ` +
          [...found].map(([title, problem]) => `'${title}': ${problem}`).join('; '),
      );
    }
    problems.set(parsed, found);
    for (const scenario of plans[position]) {
      scenario.broken = found.get(scenario.title);
    }
  });

  // Checked against the features that actually ran, because which capabilities are reserved is
  // recorded here but decided upstream. Canonical only: an adopter's own feature reaching for a
  // reserved tag is a mistake in that file, not news about the specification.
  const canonicalTags = plans.flatMap((plan, position) =>
    features[position].canonical ? plan.flatMap((scenario) => scenario.tags) : [],
  );

  // The reservation check below from the other end: a canonical tag this vocabulary does not know
  // gates nothing, so its scenarios stay mandatory for every adopter -- see `unknownCapabilityTags`
  // for the measurement behind it.
  //
  // Raised here rather than only in this library's own tests, because the integrity checks have to be
  // in force *where the scenarios execute*: an adopter runs the canonical set from its own build, and
  // a guarantee that holds only in `nx test tck` does not cover that run.
  const unknown = unknownCapabilityTags(canonicalTags);
  if (unknown.length) {
    throw noResult(
      options.name,
      `the canonical feature files carry ${unknown.join(' ')}, which this ` +
        `library's Capability vocabulary does not know, so nothing gates those scenarios and they ` +
        `are mandatory for every adopter. Register the capability in Capability -- the assets have ` +
        `moved ahead of this library. Every tag in the canonical set is a capability tag, so an ` +
        `unrecognised one is never merely organisational.`,
    );
  }

  const expired = expiredReservations(canonicalTags);
  if (expired.length) {
    throw noResult(
      options.name,
      `${expired.join(' ')} is reserved here, but the executed ` +
        `feature files now carry a scenario for it. Remove it from RESERVED_CAPABILITIES so ` +
        `adoptions can declare it, or those scenarios will be skipped for a capability nobody can ` +
        `claim.`,
    );
  }

  const canonical = plans.flatMap((plan, position) => (features[position].canonical ? plan : []));

  // An adopter's scenario carrying a reserved tag is a collected one as much as a canonical one.
  const reserved = plans.flatMap((plan, position) =>
    plan
      .filter((scenario) => !features[position].canonical && scenario.reserved.length)
      .map(
        (scenario) =>
          `${features[position].uri}: '${scenario.title}' carries ${scenario.reserved.join(' ')}, which is ` +
          `reserved: no capability can be claimed for it. Use a tag of your own.`,
      ),
  );
  if (reserved.length) {
    throw noResult(options.name, reserved.join(' '));
  }

  const gatingNothing = capabilitiesGatingNothing(canonical);
  if (gatingNothing.length) {
    throw noResult(
      options.name,
      `no canonical scenario carries ${gatingNothing.join(' ')}, which this library ` +
        `lets a provider claim. Either the feature files are not the ones it was built for, or the ` +
        `capability has outlived its scenarios.`,
    );
  }

  const untestable = untestableClaims(canonical, declared);
  if (untestable.length) {
    throw new Error(
      `tck [${options.name}]: ${untestable.map(describeUntestableClaim).join('; ')}. A claim nothing can test ` +
        `is refused before the run: claim what is named as well, or drop the claim.`,
    );
  }

  const misnamed = unknownDeviationScenarios(canonical, knownDeviations);
  if (misnamed.length) {
    throw new Error(
      `tck [${options.name}]: knownDeviations names ${misnamed.map((title) => `'${title}'`).join(', ')}, which is ` +
        `no basic scenario. Name a canonical scenario without a capability tag by its title, or the unclaimed ` +
        `capability the defect is about.`,
    );
  }

  const record: RunRecord = { executed: new Set(), completed: new Set(), failures: new Map(), times: new Map() };
  features.forEach(({ parsed }, position) => {
    parsed.options.runner = scenarioRunner(parsed.title, plans[position], record, !features[position].canonical);
  });

  // Which scenario is about to run, for the hooks around it: its body may never start. Told by the end
  // of the test's name. Rows of one outline can share a name; they run in order, and a filter takes
  // all of them or none.
  const tests = plans.flatMap((plan, position) =>
    plan
      .filter((scenario) => scenario.broken || (!scenario.missing.length && !scenario.deselectedBecause))
      .map((scenario) => ({ end: ` ${features[position].parsed.title} ${scenario.title}`, scenario })),
  );
  const entered = new Set<PlannedScenario>();
  let entering: PlannedScenario | undefined;
  const enter = (): void => {
    const name = expect.getState().currentTestName ?? '';
    entering = tests.find(({ end, scenario }) => !entered.has(scenario) && name.endsWith(end))?.scenario;
    if (entering) {
      entered.add(entering);
    }
  };

  // A retry runs the hooks again, so a hook that failed once is remembered apart from the test. One
  // Jest gives up on never throws, and is noticed at the next hook by still being under way.
  const hookFailures: HookFailure[] = [];
  let underWay: Omit<HookFailure, 'error'> | undefined;
  const note = (error: unknown, { own, scenario }: Omit<HookFailure, 'error'>): void => {
    hookFailures.push({ error, own, scenario });
    // A canonical scenario a hook failed around has failed, whether or not its body ran.
    if (!own && scenario && !record.failures.has(scenario)) {
      record.failures.set(scenario, new Error(`a hook failed: ${String(error)}`));
    }
  };
  const noteUnfinished = (): void => {
    if (underWay) {
      note(new Error('it did not finish in time'), underWay);
      underWay = undefined;
    }
  };
  const noting = (hook: () => Promise<void>) => async (): Promise<void> => {
    noteUnfinished();
    // Taken as the hook starts: once Jest has given up on it, these are about what runs next.
    const started = { own: record.own, scenario: entering };
    underWay = started;
    try {
      await hook();
    } catch (error) {
      // One that fails after Jest gave up on it has been noted already.
      if (underWay === started) {
        note(error, started);
      }
      throw error;
    } finally {
      if (underWay === started) {
        underWay = undefined;
      }
    }
  };

  const extensions = features.filter(({ canonical }) => !canonical).map(({ uri }) => uri);

  describe(`tck [${options.name}]`, () => {
    // No retries for the suite, whatever the file asks for: a later attempt must not turn a failure
    // into a pass, and Jest can fail an attempt where nothing here sees it, by a timeout, an error
    // thrown from the provider's background or a hook of the adopter's own. jest-circus reads the
    // count of each block after its beforeAll hooks, and of every block inside it, so this is set
    // here and put back for whatever follows.
    const retryTimes = Symbol.for('RETRY_TIMES');
    let asked: number | undefined;
    beforeAll(() => {
      asked = (globalThis as Record<symbol, unknown>)[retryTimes] as number | undefined;
      jest.retryTimes(0);
    });
    afterAll(() => {
      jest.retryTimes(asked ?? 0);
    });

    beforeAll(() => {
      // eslint-disable-next-line no-console
      console.log(
        `tck [${options.name}]: backend under test is ${options.control.description}` +
          // Named rather than counted, so a scenario a reader does not recognise can be traced to
          // the adopter rather than to the shared suite.
          (extensions.length ? `; extension features ${extensions.sort().join(' ')}` : '') +
          // Beside the features it selects over, because a reader counting extension scenarios that
          // did not run needs to see that this suite asked for a subset of them.
          (adopterFilter ? `; extension scenarios selected by ${adopterFilter}` : ''),
      );
    });

    beforeEach(() => {
      noteUnfinished();
      enter();
      return noting(async () => {
        record.current = undefined;
        state.reset();
        await options.control.prepareScenario();
      })();
    });

    afterEach(
      noting(async () => {
        // A body still running when its test is over was timed out by Jest, whatever it goes on to do.
        const { current, completed, failures } = record;
        if (current && !completed.has(current) && !failures.has(current)) {
          failures.set(current, 'its body did not complete');
        }
        try {
          await endScenario(state);
        } finally {
          // Jest can have failed a canonical scenario for something its body never saw.
          const [error] = errorsJestHolds();
          if (!record.own && current && error !== undefined && !failures.has(current)) {
            failures.set(current, error);
          }
        }
      }),
    );

    afterAll(() => {
      // The suite's teardown is neither a scenario's nor the adopter's.
      entering = undefined;
      record.current = undefined;
      record.own = false;
      // Registering a provider closes the one it replaces, so only the last scenario's is left
      // open; clearing the domain matters for a provider holding a network connection.
      return noting(() => OpenFeature.clearProviders())();
    });

    // Canonical scenarios are bound to the library's definitions only. An adopter's own can use
    // those and their own, and nothing they define reaches into a canonical step.
    features.forEach(({ parsed, canonical: isCanonical }) => {
      const definitions = isCanonical ? canonicalDefinitions : ownDefinitions;
      try {
        bindFeature(parsed, definitions, problems.get(parsed) ?? new Map());
      } catch (error) {
        if (isCanonical) {
          throw error;
        }
        ownFailures.push({ what: parsed.title, error });
      }
    });

    if (ownFailures.length) {
      describe('own tests that do not load', () => {
        beforeAll(() => {
          record.current = undefined;
          record.own = true;
        });
        for (const { what, error } of ownFailures) {
          test(`${what} does not load`, () => {
            throw error;
          });
        }
      });
    }
  });

  // Registered beside the describe rather than inside it, so that it also runs when a filter or an
  // `it.only` selects nothing of the suite but something else in the file: Jest runs a block's hooks
  // only if one of the block's tests runs, and the file is the block this one belongs to. Where
  // nothing in the whole file runs, no hook does, and the file is reported as skipped.
  afterAll(() => {
    noteUnfinished();
    const place = (wanted: boolean): Placed[] =>
      plans.flatMap((plan, position) =>
        features[position].canonical === wanted
          ? plan.map((scenario) => ({ uri: features[position].uri, scenario }))
          : [],
      );
    const own = place(false);
    const placed = place(true);
    const verdict = judge({
      claimed: [...declared],
      canonical: placed,
      own,
      ownFailures,
      hookFailures,
      record,
      backendFailure: backendStart.failure,
    });

    const outdated = outdatedDeviations(knownDeviations, placed, record, hookFailures);
    const ran = placed.some(({ scenario }) => record.executed.has(scenario));

    // eslint-disable-next-line no-console
    console.log(
      describeRun({
        name: options.name,
        backendType: resolveBackendType(options.control),
        claimed: declared,
        knownDeviations,
        outdated,
        own,
        ownFailures,
        verdict,
        ran,
        record,
      }),
    );

    // Before the run is failed below: a run with a failed scenario gets a report, and a partial run
    // or one with no result does not. A scenario that failed was started, if not its body.
    const unexecuted = unexecutedScenarios(canonical, new Set([...record.executed, ...record.failures.keys()]));
    if (reportDir && ran && !unexecuted.length && backendStart.failure === undefined) {
      const results = conformanceResults({
        // A report is about conformance, so the canonical features are all it carries.
        features: features.flatMap(({ uri, source, canonical: isCanonical }, position) =>
          isCanonical ? [{ uri, source, scenarios: plans[position] }] : [],
        ),
        record,
        problems: verdict.conformance,
        hookFailures,
        startedAt,
      });
      const written = writeConformanceReport(
        reportDir,
        options.name,
        conformanceReport({
          suiteName: options.name,
          control: options.control,
          providerName: state.providerName,
          claimed: declared,
          knownDeviations: knownDeviations.filter((deviation) => !outdated.includes(deviation)),
          problems: verdict.conformance,
        }),
        results.ndjson,
      );
      const counts = Object.entries(results.statusCounts)
        .sort()
        .map(([status, count]) => `${status} ${count}`)
        .join(', ');
      // eslint-disable-next-line no-console
      console.log(
        `tck [${options.name}]: conformance report written to ${written.report}, ` +
          `results to ${written.results} (${counts})`,
      );
    } else if (reportDir) {
      // eslint-disable-next-line no-console
      console.log(
        `tck [${options.name}]: no conformance report, ` +
          (ran ? 'the run being partial or the backend not started' : 'there being no result'),
      );
    }

    // A failed scenario fails its own test, but not everything a result holds against the run has a
    // test that shows it: a scenario left out, a hook, the test of a broken file that a filter drops.
    // So the run fails wherever either result does.
    const failed = [
      ...(verdict.conformance.length ? ['conformance'] : []),
      ...(verdict.own.length ? ['own tests'] : []),
    ];
    if (!failed.length && !hookFailures.length) {
      return;
    }

    const why: string[] = [];
    if (unexecuted.length) {
      const expected = canonical.filter((scenario) => !scenario.missing.length).length;
      why.push(
        `${unexecuted.length} of ${expected} canonical scenarios did not run, so this run cannot support a ` +
          `conformance claim. If you filtered deliberately -- 'jest -t' while working on one scenario -- ` +
          `this failure is expected.`,
      );
    }
    if (hookFailures.length) {
      why.push(`A hook failed: ${String(hookFailures[0].error)}.`);
    }
    throw new Error(
      `tck [${options.name}]: ${[...why, `${failed.join(' and ') || 'the run'} failed`].join(' ')}` +
        `\n  ${[...verdict.conformance, ...verdict.own].join('\n  ')}`,
    );
  });
}
