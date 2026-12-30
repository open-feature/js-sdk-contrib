import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFeature } from 'jest-cucumber';
import { droppedTags, outlineStepProblems, recordingMatchers } from './featureChecks';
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

  it('cannot be missed for want of definitions to compare with', () => {
    const problems = outlineStepProblems(loadTckFeatures(undefined), []);

    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0]).toContain('matches no step definition');
  });

  it('is not one whose rows differ only in the values a definition captures', () => {
    expect(outlineStepProblems(loadTckFeatures(undefined), canonicalMatchers())).toEqual([]);
  });
});

describe('a tag jest-cucumber drops', () => {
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

  const french = [
    '# language: fr',
    'Fonctionnalité: Vendor',
    '',
    '  @object @caching',
    '  Règle: structured values',
    '    Scénario: one',
    '      Soit a stable provider',
  ].join('\n');

  it('is one on a Rule, whatever language names it', () => {
    expect(droppedTags(feature)).toEqual(['line 3: @object']);
    expect(droppedTags(french)).toEqual(['line 4: @object', 'line 4: @caching']);
  });

  it('is none that a feature, scenario, outline or examples carries', () => {
    const kept = [
      '@vendor # why',
      'Feature: Vendor',
      '',
      '  @object',
      '  Scenario: one',
      '    Given a context:',
      '      """',
      '      @not-a-tag',
      '      """',
      '',
      '  @targeting @variants',
      '  Scenario Outline: two',
      '    Given a <x> provider',
      '',
      '    @stale',
      '    Examples:',
      '      | x      |',
      '      | stable |',
    ].join('\n');

    expect(droppedTags(kept)).toEqual([]);
  });

  it('does not blame a Rule for the tags of an Examples block without rows', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tck-examples-'));
    try {
      writeFileSync(
        join(dir, 'empty.feature'),
        [
          'Feature: Vendor',
          '',
          '  Scenario Outline: rows',
          '    Given a <x> provider',
          '',
          '    Examples: some',
          '      | x      |',
          '      | stable |',
          '',
          '    @stale',
          '    Examples: none yet',
          '      | x |',
        ].join('\n'),
        'utf8',
      );

      expect(() => loadExtensionFeatures([dir], undefined)).toThrow(
        'so they would gate nothing. It drops, for example, those of a Rule',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails the loading of the feature that carries it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tck-rule-'));
    try {
      writeFileSync(join(dir, 'rules.feature'), feature, 'utf8');

      expect(() => loadExtensionFeatures([dir], undefined)).toThrow(
        'extensions/rules.feature has tags that jest-cucumber drops (line 3: @object)',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
