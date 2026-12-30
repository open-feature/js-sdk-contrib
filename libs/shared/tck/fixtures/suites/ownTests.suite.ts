import { join } from 'node:path';
import type { StepDefinitions } from 'jest-cucumber';
import type { Provider } from '@openfeature/server-sdk';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * A suite with one extension, named by `TCK_OWN`, beside canonical scenarios that pass.
 * `TCK_EXCLUDE` deselects a tag of its scenarios; `TCK_HOOK` fails the preparation of the backend
 * before each of them. `TCK_OWN=unregistrable` configures step definitions that throw as they are
 * registered, and `unregistrable-alone` configures no feature file beside them. `TCK_HANG_TEARDOWN`
 * names the test whose provider gets an `onClose` that never returns.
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
const hang = process.env['TCK_HANG_TEARDOWN'];

const steps: StepDefinitions = ({ given, then }) => {
  if (own.startsWith('unregistrable')) {
    throw new Error('the own definitions cannot be registered');
  }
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
  newProvider: () => {
    const provider: Provider = control.newProvider();
    if (hang && expect.getState().currentTestName?.endsWith(hang)) {
      provider.onClose = () => new Promise<never>(() => undefined);
    }
    return provider;
  },
  extensionFeatures:
    own === 'unregistrable-alone'
      ? undefined
      : join(__dirname, 'own', `${own === 'unregistrable' ? 'passing' : own}.feature`),
  extensionSteps: steps,
  excludeTags: exclude ? [exclude] : [],
});

// After the call, which sets the suite's own, so that a teardown that hangs does not take a minute.
if (hang) {
  jest.setTimeout(1000);
}
