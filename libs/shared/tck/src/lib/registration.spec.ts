import { OpenFeature, ProviderEvents } from '@openfeature/server-sdk';
import type { Provider } from '@openfeature/server-sdk';
import { endScenario } from './registration';
import type { TckState } from './state';
import { providerSteps } from './steps/providerSteps';
import { bindSteps, stateUnderTest } from './steps/stepHarness.testkit';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A provider whose initialisation settles only when the test says so. */
function held(): { provider: Provider; fail: () => void } {
  let fail: () => void = () => undefined;
  const provider = {
    metadata: { name: 'held' },
    initialize: () =>
      new Promise<void>((_resolve, reject) => {
        fail = () => reject(new Error('the late failure of an earlier scenario'));
      }),
  } as unknown as Provider;
  return { provider, fail: () => fail() };
}

/**
 * Every scenario of a suite registers under one domain, and the SDK reports a provider's
 * initialisation to that domain's handlers whenever it settles, replaced or not.
 */
describe('a registration still pending when its scenario ends', () => {
  afterEach(async () => {
    await OpenFeature.clearProviders();
  });

  async function unavailableScenario(provider: Provider, readyTimeoutMs: number): Promise<TckState> {
    const state = stateUnderTest({ name: 'late', readyTimeoutMs, newUnavailableProvider: () => provider });
    await bindSteps(providerSteps(state))('a unavailable provider');
    return state;
  }

  /** The next scenario in the same domain, and the errors its handler receives while `during` runs. */
  async function errorsSeenByTheNextScenario(during: () => unknown): Promise<string[]> {
    const state = stateUnderTest({
      name: 'late',
      newProvider: () => ({ metadata: { name: 'next' } }) as unknown as Provider,
    });
    await bindSteps(providerSteps(state))('a stable provider');
    const seen: string[] = [];
    state.requireClient().addHandler(ProviderEvents.Error, (details) => void seen.push(String(details?.message)));
    await during();
    await sleep(50);
    return seen;
  }

  it('is waited for, so its failure arrives before the next scenario listens', async () => {
    const late = held();
    const state = await unavailableScenario(late.provider, 2000);
    setTimeout(late.fail, 100);

    await endScenario(state);

    await expect(errorsSeenByTheNextScenario(() => sleep(150))).resolves.toEqual([]);
  });

  it('is discarded once it outlasts readyTimeoutMs, with a warning naming the provider', async () => {
    // Not a failure: a provider may report its error as an event at once, keep retrying, and never
    // settle the promise, and nothing in the specification or the scenarios says it may not.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const late = held();
    const state = await unavailableScenario(late.provider, 100);

    await expect(endScenario(state)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("the initialize of 'held' had not settled 100ms"));
    await expect(errorsSeenByTheNextScenario(() => late.fail())).resolves.toEqual([]);
    warn.mockRestore();
  });

  it('leaves the provider’s initialize as it was', async () => {
    const { provider, fail } = held();
    const { initialize } = provider;
    const state = await unavailableScenario(provider, 2000);
    setTimeout(fail, 10);

    await endScenario(state);

    expect(provider.initialize).toBe(initialize);
  });
});
