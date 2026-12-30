import type { Provider } from '@openfeature/server-sdk';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * A suite whose adopter retries failed tests, with one fault that only the first attempt meets:
 * `TCK_FAULT=scenario` answers the first boolean evaluation wrongly, `TCK_FAULT=hook` fails the first
 * preparation of the backend.
 */
jest.retryTimes(2);

const fault = process.env['TCK_FAULT'];
let faulted = false;
const once = (kind: string): boolean => {
  if (fault !== kind || faulted) {
    return false;
  }
  faulted = true;
  return true;
};

const control = new InProcessControl();
const prepare = control.prepareScenario.bind(control);
control.prepareScenario = async () => {
  if (once('hook')) {
    throw new Error('the backend did not reset');
  }
  await prepare();
};

runProviderTck({
  name: 'retried',
  control,
  newProvider: () => {
    const provider: Provider = control.newProvider();
    const resolve = provider.resolveBooleanEvaluation.bind(provider);
    provider.resolveBooleanEvaluation = async (...args) => {
      const details = await resolve(...args);
      return once('scenario') ? { ...details, value: !details.value } : details;
    };
    return provider;
  },
});
