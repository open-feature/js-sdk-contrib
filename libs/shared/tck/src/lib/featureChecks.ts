import type { loadFeature, StepDefinitions } from 'jest-cucumber';

/**
 * Checks for the two things jest-cucumber gets wrong without saying so, run while a suite is
 * planned: both let a scenario pass that did not ask what its feature file says.
 */

type ParsedFeature = ReturnType<typeof loadFeature>;

/** What a step definition matches on. */
export type StepMatcher = string | RegExp;

/** The definitions, with every matcher they register collected in `into` as well. */
export function recordingMatchers(definitions: StepDefinitions, into: StepMatcher[]): StepDefinitions {
  return (helpers) => {
    const recording =
      (register: typeof helpers.given): typeof helpers.given =>
      (matcher, body) => {
        into.push(matcher);
        register(matcher, body);
      };

    definitions({
      ...helpers,
      defineStep: recording(helpers.defineStep),
      given: recording(helpers.given),
      when: recording(helpers.when),
      then: recording(helpers.then),
      and: recording(helpers.and),
      but: recording(helpers.but),
    });
  };
}

/** The matchers a step text matches, compared the way jest-cucumber compares them. */
function matching(stepText: string, matchers: readonly StepMatcher[]): StepMatcher[] {
  return matchers.filter((matcher) =>
    typeof matcher === 'string'
      ? matcher.toLocaleLowerCase() === stepText.toLocaleLowerCase()
      : stepText.match(matcher) !== null,
  );
}

/**
 * The outline rows that need another step definition than their outline's first row.
 *
 * jest-cucumber's `autoBindSteps` binds an outline's steps from the first example row and runs that
 * definition for every row, so `Given a <flavour> provider` with the rows `stable` and
 * `unavailable` starts a stable provider twice.
 */
export function outlineStepProblems(
  features: readonly { uri: string; parsed: ParsedFeature }[],
  matchers: readonly StepMatcher[],
): string[] {
  return features.flatMap(({ uri, parsed }) =>
    parsed.scenarioOutlines.flatMap((outline) => {
      const [first, ...rest] = outline.scenarios;
      if (!first) {
        return [];
      }
      const bound = first.steps.map(({ stepText }) => matching(stepText, matchers));

      return rest.flatMap((row, position) =>
        row.steps.flatMap(({ stepText }, step) => {
          const own = matching(stepText, matchers);
          const same = own.length === bound[step].length && own.every((matcher) => bound[step].includes(matcher));
          return same
            ? []
            : [
                `${uri}: '${outline.title}', example row ${position + 2}: '${stepText}' matches ` +
                  `${own.join(' and ') || 'no step definition'}, but the outline is bound from its first row, ` +
                  `to ${bound[step].join(' and ')}`,
              ];
        }),
      );
    }),
  );
}

/**
 * The `Rule`s of a feature file that carry tags, as `line N`.
 *
 * jest-cucumber drops them, so a capability written there gates nothing. Read from the source, the
 * parsed feature having no trace of them.
 */
export function taggedRules(source: string): string[] {
  const found: string[] = [];
  let tagged = false;
  let docString: string | undefined;

  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();

    if (docString) {
      docString = line.startsWith(docString) ? undefined : docString;
    } else if (line.startsWith('"""') || line.startsWith('```')) {
      docString = line.slice(0, 3);
      tagged = false;
    } else if (line.startsWith('@')) {
      tagged = true;
    } else if (line !== '' && !line.startsWith('#')) {
      if (tagged && line.startsWith('Rule:')) {
        found.push(`line ${index + 1}`);
      }
      tagged = false;
    }
  });

  return found;
}
