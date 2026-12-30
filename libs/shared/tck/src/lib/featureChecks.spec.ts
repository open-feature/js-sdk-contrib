import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFeature } from 'jest-cucumber';
import { outlineStepProblems, recordingMatchers, taggedRules } from './featureChecks';
import type { StepMatcher } from './featureChecks';
import { loadExtensionFeatures, loadTckFeatures } from './runProviderTck';
import type { TckState } from './state';
import { eventSteps } from './steps/eventSteps';
import { flagSteps } from './steps/flagSteps';
import { providerSteps } from './steps/providerSteps';
import { bindSteps, stateUnderTest } from './steps/stepHarness.testkit';

/** The canonical vocabulary's matchers, collected as the harness collects them. */
function canonicalMatchers(): StepMatcher[] {
  const matchers: StepMatcher[] = [];
  const state: TckState = stateUnderTest();
  for (const steps of [providerSteps(state), flagSteps(state), eventSteps(state)]) {
    bindSteps(recordingMatchers(steps, matchers));
  }
  return matchers;
}

const outline = (step: string, ...rows: string[]) => ({
  uri: 'extensions/outline.feature',
  parsed: parseFeature(
    ['Feature: Vendor', '', '  Scenario Outline: rows', `    ${step}`, '', '    Examples:', ...rows].join('\n'),
  ),
});

describe('an outline row that needs another step definition than the first', () => {
  it('is reported, jest-cucumber running the first row’s definition for it', () => {
    const problems = outlineStepProblems(
      [outline('Given a <flavour> provider', '      | flavour |', '      | stable |', '      | unavailable |')],
      canonicalMatchers(),
    );

    expect(problems).toEqual([
      expect.stringContaining("'rows', example row 2: 'a unavailable provider' matches /^an? unavailable provider$/"),
    ]);
  });

  it('is reported when it matches no definition at all', () => {
    const problems = outlineStepProblems(
      [outline('Given a <flavour> provider', '      | flavour |', '      | stable |', '      | broken |')],
      canonicalMatchers(),
    );

    expect(problems).toEqual([expect.stringContaining("'a broken provider' matches no step definition")]);
  });

  it('is not one whose rows differ only in the values a definition captures', () => {
    expect(outlineStepProblems(loadTckFeatures(undefined), canonicalMatchers())).toEqual([]);
  });
});

describe('a tagged Rule', () => {
  const feature = [
    'Feature: Vendor',
    '',
    '  @object',
    '  # a comment between the tag and its keyword',
    '',
    '  Rule: structured values',
    '    Scenario: one',
    '      Given a stable provider',
  ].join('\n');

  it('is found, and an untagged one or a tagged scenario is not', () => {
    expect(taggedRules(feature)).toEqual(['line 6']);
    expect(taggedRules(feature.replace('  @object\n', ''))).toEqual([]);
    expect(taggedRules('Feature: f\n  @object\n  Scenario: s\n    Given a stable provider\n')).toEqual([]);
  });

  it('fails the loading of the feature that carries it, its tags gating nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tck-rule-'));
    try {
      writeFileSync(join(dir, 'rules.feature'), feature, 'utf8');

      expect(() => loadExtensionFeatures([dir], undefined)).toThrow(
        'extensions/rules.feature tags a Rule (line 6), and jest-cucumber drops those tags',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
