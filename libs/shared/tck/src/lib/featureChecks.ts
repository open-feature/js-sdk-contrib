import { parseFeature } from 'jest-cucumber';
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
      const [first] = outline.scenarios;
      if (!first) {
        return [];
      }
      const bound = first.steps.map(({ stepText }) => matching(stepText, matchers));

      return outline.scenarios.flatMap((row, position) =>
        row.steps.flatMap(({ stepText }, step) => {
          const own = matching(stepText, matchers);
          const where = `${uri}: '${outline.title}', example row ${position + 1}: '${stepText}' matches`;
          // Said of the first row too, so that an empty list of definitions cannot pass for a match.
          if (!own.length) {
            return [`${where} no step definition`];
          }
          const same = own.length === bound[step].length && own.every((matcher) => bound[step].includes(matcher));
          return same
            ? []
            : [
                `${where} ${own.join(' and ')}, but the outline is bound from its first row, ` +
                  `to ${bound[step].join(' and ')}`,
              ];
        }),
      );
    }),
  );
}

/**
 * The tags written in a feature file that jest-cucumber's parse keeps on nothing, as
 * `line N: @tag`.
 *
 * It drops the tags of a `Rule`, so a capability written there gates nothing, and its parsed feature
 * has no trace of them. So every tag is replaced by one of its own and the file parsed again: what
 * cannot be found afterwards was dropped. No keyword is named, `Rule` having one per Gherkin
 * language.
 */
export function droppedTags(source: string): string[] {
  const written: string[] = [];
  let docString: string | undefined;

  const marked = source.split(/\r?\n/).map((raw, index) => {
    const line = raw.trim();

    if (docString) {
      docString = line.startsWith(docString) ? undefined : docString;
    } else if (line.startsWith('"""') || line.startsWith('```')) {
      docString = line.slice(0, 3);
    } else if (line.startsWith('@')) {
      // A comment may follow the tags on their line.
      return line.replace(/\s#.*$/, '').replace(/@[^\s@]+/g, (tag) => {
        written.push(`line ${index + 1}: ${tag}`);
        return `@tck-written-${written.length - 1}`;
      });
    }
    return raw;
  });

  if (!written.length) {
    return [];
  }

  const parsed = parseFeature(marked.join('\n'));
  const kept = new Set([
    ...parsed.tags,
    ...parsed.scenarios.flatMap(({ tags }) => tags),
    ...parsed.scenarioOutlines.flatMap(({ tags, scenarios }) => [...tags, ...scenarios.flatMap((row) => row.tags)]),
  ]);
  return written.filter((_tag, position) => !kept.has(`@tck-written-${position}`));
}
