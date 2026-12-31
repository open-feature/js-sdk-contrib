import { defineFeature } from 'jest-cucumber';
import type { loadFeature, StepDefinitions } from 'jest-cucumber';
import { outlineStepProblems } from './featureChecks';
import type { StepMatcher } from './featureChecks';

/**
 * Binds feature files to step definitions, each call to its own set of them.
 *
 * jest-cucumber's `autoBindSteps` keeps every definition it was ever given, so an adopter's would
 * reach into the canonical scenarios: one matching a canonical step makes that step ambiguous and no
 * scenario of the file runs. Bound here instead, canonical features see the library's definitions
 * only, and what is wrong with an adopter's feature stays in that feature.
 */

type ParsedFeature = ReturnType<typeof loadFeature>;

/** One registered step definition. */
export interface Definition {
  matcher: StepMatcher;
  run: (...args: unknown[]) => unknown;
}

/** The definitions of each of `sources`, in the order they register them. */
export function collectDefinitions(sources: readonly StepDefinitions[]): Definition[] {
  const definitions: Definition[] = [];
  const register = (matcher: StepMatcher, run: Definition['run']): void => {
    definitions.push({ matcher, run });
  };

  for (const source of sources) {
    source({
      defineStep: register,
      given: register,
      when: register,
      then: register,
      and: register,
      but: register,
      pending: () => undefined,
      // jest-cucumber's `autoBindSteps` hands one along, for definitions that share state through it.
      ...({ context: {} } as object),
    });
  }
  return definitions;
}

/** The definitions a step text matches, compared the way jest-cucumber compares them. */
function matching(stepText: string, definitions: readonly Definition[]): Definition[] {
  return definitions.filter(({ matcher }) =>
    typeof matcher === 'string'
      ? matcher.toLocaleLowerCase() === stepText.toLocaleLowerCase()
      : stepText.match(matcher) !== null,
  );
}

/** Why a step text cannot be bound, or `undefined` where exactly one definition matches it. */
function stepProblem(stepText: string, definitions: readonly Definition[]): string | undefined {
  const found = matching(stepText, definitions);
  if (found.length === 1) {
    return undefined;
  }
  return found.length
    ? `${found.length} step definitions match '${stepText}'`
    : `no step definition matches '${stepText}'`;
}

/**
 * What keeps the scenarios of one feature from being bound, by the title each is defined under: an
 * undefined or ambiguous step, or an outline row needing another definition than the first.
 */
export function bindingProblems(
  uri: string,
  parsed: ParsedFeature,
  definitions: readonly Definition[],
): Map<string, string> {
  const problems = new Map<string, string>();
  const note = (titles: readonly string[], problem: string | undefined) => {
    if (problem) {
      titles.forEach((title) => problems.set(title, problems.get(title) ?? problem));
    }
  };

  for (const { title, steps } of parsed.scenarios) {
    note(
      [title],
      steps.map(({ stepText }) => stepProblem(stepText, definitions)).find((problem) => problem !== undefined),
    );
  }

  const matchers = definitions.map(({ matcher }) => matcher);
  for (const outline of parsed.scenarioOutlines) {
    const titles = outline.scenarios.map(({ title }) => title);
    const [first] = outline.scenarios;
    note(
      titles,
      first?.steps.map(({ stepText }) => stepProblem(stepText, definitions)).find((problem) => problem !== undefined),
    );
    note(titles, outlineStepProblems([{ uri, parsed: { ...parsed, scenarioOutlines: [outline] } }], matchers)[0]);
  }

  return problems;
}

/**
 * Defines the Jest tests of one feature. A scenario named in `problems` is defined with steps that do
 * nothing, for the runner to refuse.
 */
export function bindFeature(
  parsed: ParsedFeature,
  definitions: readonly Definition[],
  problems: ReadonlyMap<string, string>,
): void {
  const scenarios = [
    ...parsed.scenarios.map(({ title, steps }) => ({ title, steps, defines: [title] })),
    // As `autoBindSteps` binds an outline: from its first row, under the outline's own title.
    ...parsed.scenarioOutlines.map(({ title, scenarios: rows }) => ({
      title,
      steps: rows[0]?.steps ?? [],
      defines: rows.map((row) => row.title),
    })),
  ];

  defineFeature(parsed, (test) => {
    for (const { title, steps, defines } of scenarios) {
      const broken = defines.some((defined) => problems.has(defined));

      test(title, ({ defineStep }) => {
        for (const { stepText } of steps) {
          if (broken) {
            defineStep(stepText, () => undefined);
          } else {
            const [{ matcher, run }] = matching(stepText, definitions);
            defineStep(matcher, run);
          }
        }
      });
    }
  });
}
