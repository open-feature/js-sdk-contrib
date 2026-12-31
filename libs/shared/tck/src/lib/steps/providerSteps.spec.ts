import { OpenFeature, ProviderStatus } from '@openfeature/server-sdk';
import type { Client, Provider } from '@openfeature/server-sdk';
import { eventSteps } from './eventSteps';
import { providerSteps } from './providerSteps';
import type { StepRunner } from './stepHarness.testkit';
import { bindSteps, stateUnderTest } from './stepHarness.testkit';

/** A provider whose initialisation fails after `afterMs`, or never settles where that is left out. */
function unreachable(afterMs?: number): Provider {
  return {
    metadata: { name: 'unreachable' },
    initialize: () =>
      new Promise<void>((_resolve, reject) => {
        if (afterMs !== undefined) {
          setTimeout(() => reject(new Error('the backend is unreachable')), afterMs);
        }
      }),
  } as unknown as Provider;
}

/**
 * The `@unavailable` scenarios bound how long a provider may take to report that it cannot reach its
 * backend, so registering it must not wait: time spent waiting is time the bound does not see.
 */
describe('registering the unavailable provider', () => {
  afterEach(async () => {
    await OpenFeature.clearProviders();
  });

  async function unavailable(provider: Provider): Promise<StepRunner> {
    const state = stateUnderTest({ name: 'unavailable', newUnavailableProvider: () => provider });
    await bindSteps(providerSteps(state))('a unavailable provider');
    const run = bindSteps(eventSteps(state));
    await run('a error event handler');
    return run;
  }

  it('leaves the error bound measuring the provider, a slow one failing it', async () => {
    const run = await unavailable(unreachable(500));

    await expect(run('the error event handler should have been executed within 100ms')).rejects.toThrow(
      /timed out after 100ms waiting for a error event/,
    );
    await expect(run('the error event handler should have been executed within 2000ms')).resolves.toBeUndefined();
    await expect(run('the client should be in error state')).resolves.toBeUndefined();
  });

  it('fails a provider that never settles at the step bound, not on a hook', async () => {
    const run = await unavailable(unreachable());

    await expect(run('the error event handler should have been executed within 100ms')).rejects.toThrow(
      /timed out after 100ms/,
    );
  }, 2000);
});

describe('the client state assertion', () => {
  /** A client whose status becomes `later` after `afterMs`. */
  function changingClient(later: ProviderStatus, afterMs: number): Client {
    const since = Date.now();
    return {
      get providerStatus() {
        return Date.now() - since < afterMs ? ProviderStatus.STALE : later;
      },
    } as unknown as Client;
  }

  function step(client: Client): Promise<unknown> {
    const state = stateUnderTest({ readyTimeoutMs: 300 });
    state.client = client;
    return bindSteps(eventSteps(state))('the client should be in ready state');
  }

  it('waits for the state, a provider being able to reach it after its event', async () => {
    await expect(step(changingClient(ProviderStatus.READY, 60))).resolves.toBeUndefined();
  });

  it('still fails a state never reached, naming the one reported', async () => {
    await expect(step(changingClient(ProviderStatus.ERROR, 0))).rejects.toThrow(
      "client reports status 'ERROR', expected 'READY' within 300ms",
    );
  });
});
