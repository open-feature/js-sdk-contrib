import { join } from 'node:path';
import type { StepDefinitions } from 'jest-cucumber';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite with one broken extension, named by `TCK_OWN`, beside canonical scenarios that pass. */
const control = new InProcessControl();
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
});
