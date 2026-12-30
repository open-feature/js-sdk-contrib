import { join } from 'node:path';
import type { StepDefinitions } from 'jest-cucumber';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * A suite with one extension, named by `TCK_OWN`, beside canonical scenarios that pass.
 * `TCK_EXCLUDE` deselects a tag of its scenarios; `TCK_HOOK` fails the preparation of the backend
 * before each of them.
 */
const control = new InProcessControl();
const exclude = process.env['TCK_EXCLUDE'];
const prepare = control.prepareScenario.bind(control);
control.prepareScenario = async () => {
  if (process.env['TCK_HOOK'] && expect.getState().currentTestName?.includes('Own tests')) {
    throw new Error('the backend did not reset');
  }
  await prepare();
};
const own = process.env['TCK_OWN'] ?? 'failing';

const steps: StepDefinitions = ({ given, then }) => {
  then('the own step fails', () => {
    throw new Error('the own step failed');
  });
  if (own === 'redefining') {
    // The wording of a canonical step, which an adopter's definition must not reach into.
    given(/^an? stable provider$/, () => {
      throw new Error('the own definition of a canonical step ran');
    });
  }
};

runProviderTck({
  name: 'own-tests',
  control,
  newProvider: () => control.newProvider(),
  extensionFeatures: join(__dirname, 'own', `${own}.feature`),
  extensionSteps: steps,
  excludeTags: exclude ? [exclude] : [],
});
