import { OpenFeature } from '@openfeature/server-sdk';
import type { Provider } from '@openfeature/server-sdk';
import { readyTimeout } from './options';
import type { TckState } from './state';

/**
 * Registering a provider, and ending a scenario without leaving its initialisation behind.
 *
 * Every scenario registers under one domain, and the SDK reports a provider's initialisation to that
 * domain's handlers whenever it settles, whether or not the provider has been replaced since. A
 * failure arriving late would be taken for the next scenario's.
 */

/** A registration a scenario made. */
export interface Registration {
  /** The provider's metadata name, for the message about one that never settles. */
  name: string;
  /** Resolves once the SDK is done with it, however it ended. */
  settled: Promise<void>;
  /** Keeps a result still to come from ever reaching the SDK. */
  discard: () => void;
  /** Gives the provider its own `initialize` back. */
  restore: () => void;
}

/** `setProviderAndWait`, remembered in the state until {@link endScenario} has dealt with it. */
export function register(state: TckState, domain: string, provider: Provider): Promise<void> {
  const held = holdInitialize(provider);
  const registered = OpenFeature.setProviderAndWait(domain, provider);
  state.registrations.push({
    name: provider.metadata?.name,
    settled: registered.then(
      () => undefined,
      () => undefined,
    ),
    ...held,
  });
  return registered;
}

/**
 * Closes the providers, then waits up to `readyTimeoutMs` for each registration of the scenario, so
 * that whatever it still has to report is reported while nobody else listens.
 *
 * One still pending after that is discarded: the SDK never learns how it ended, so no later scenario
 * can be told. That is a warning and not a failure. A provider may report its error as an event at
 * once, go on retrying and never settle the promise, and no scenario says it must.
 */
export async function endScenario(state: TckState): Promise<void> {
  await OpenFeature.close();

  const limit = readyTimeout(state.options);

  for (const { name, settled, discard, restore } of state.registrations.splice(0)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = await Promise.race([
      settled.then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), limit);
      }),
    ]);
    clearTimeout(timer);

    if (!done) {
      discard();
      // eslint-disable-next-line no-console
      console.warn(
        `tck: the initialize of '${name}' had not settled ${limit}ms after the scenario ended, although ` +
          `the provider had been closed. Its result is discarded, so it cannot reach a later scenario. An ` +
          `application waiting on setProviderAndWait for this provider would still be waiting.`,
      );
    }
    restore();
  }
}

/**
 * Replaces the provider's `initialize` with one whose result can be withheld from the SDK, which
 * offers no way to take a registration back once it has been made.
 */
function holdInitialize(provider: Provider): Pick<Registration, 'discard' | 'restore'> {
  const own = Object.getOwnPropertyDescriptor(provider, 'initialize');
  const initialize = provider.initialize;
  let discarded = false;

  if (initialize) {
    provider.initialize = (...args) => {
      const result = initialize.apply(provider, args);
      // One that answers at once is done before anything can be late, and one that throws does so
      // as it would have.
      if (typeof result?.then !== 'function') {
        return result;
      }
      return new Promise<void>((resolve, reject) => {
        result.then(
          () => discarded || resolve(),
          (error: unknown) => discarded || reject(error),
        );
      });
    };
  }

  return {
    discard: () => {
      discarded = true;
    },
    restore: () => {
      if (!initialize) {
        return;
      }
      if (own) {
        Object.defineProperty(provider, 'initialize', own);
      } else {
        delete provider.initialize;
      }
    },
  };
}
