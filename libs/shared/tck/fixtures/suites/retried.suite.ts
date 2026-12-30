import type { Provider } from '@openfeature/server-sdk';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * A suite whose adopter retries failed tests, with one fault that only the first attempt meets,
 * `TCK_FAULT`:
 *
 * - `scenario` answers a boolean evaluation wrongly, `hang` never answers it, and `uncaught` throws
 *   from the provider's background while it answers;
 * - `hook` fails the preparation of the backend, `before` and `after` a hook of the adopter's own;
 * - `teardown` gives the first scenario's provider an `onClose` that never returns;
 * - `unhandled` leaves a promise rejected in the provider's background while it answers;
 * - `closing` leaves one rejected while the first scenario's provider is being closed;
 * - `late` fails the preparation of the backend only after Jest has given up on it.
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

beforeEach(() => {
  if (once('before')) {
    throw new Error('the adopter’s beforeEach failed');
  }
});
afterEach(() => {
  if (once('after')) {
    throw new Error('the adopter’s afterEach failed');
  }
});

const control = new InProcessControl();
const prepare = control.prepareScenario.bind(control);
/** Fails the preparation Jest gave up on, once the next one has begun. */
let abandon: ((error: Error) => void) | undefined;
control.prepareScenario = async () => {
  abandon?.(new Error('the backend did not reset in time'));
  abandon = undefined;
  if (once('late')) {
    await new Promise((_done, fail) => {
      abandon = fail;
    });
  }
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
      if (once('hang')) {
        return new Promise<never>(() => undefined);
      }
      if (once('uncaught')) {
        setTimeout(() => {
          throw new Error('thrown by the provider’s background work');
        }, 0);
        await new Promise((done) => setTimeout(done, 30));
      }
      if (once('unhandled')) {
        void Promise.reject(new Error('rejected in the provider’s background work'));
        await new Promise((done) => setTimeout(done, 30));
      }
      const details = await resolve(...args);
      return once('scenario') ? { ...details, value: !details.value } : details;
    };
    if (once('closing')) {
      let closed = false;
      provider.onClose = async () => {
        // The SDK closes it again when the next scenario replaces it.
        if (!closed) {
          closed = true;
          void Promise.reject(new Error('rejected while the provider was closed'));
          await new Promise((done) => setTimeout(done, 30));
        }
      };
    }
    if (once('teardown')) {
      provider.onClose = () => new Promise<never>(() => undefined);
    }
    return provider;
  },
});

// After the call, which sets the suite's own, so that a hanging evaluation does not take a minute.
jest.setTimeout(1000);
