import { OpenFeature, ProviderEvents } from '@openfeature/server-sdk';
import type { Provider } from '@openfeature/server-sdk';
import { endScenario, register } from './registration';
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

/** A provider class, whose `initialize` sits on the prototype and settles only when the test says so. */
class ClassProvider {
  readonly metadata = { name: 'held-class' };
  fail: () => void = () => undefined;

  initialize(): Promise<void> {
    return new Promise<void>((_resolve, reject) => {
      this.fail = () => reject(new Error('the late failure of an earlier scenario'));
    });
  }
}

/**
 * The suite replaces `initialize` for the duration of a scenario to be able to withhold its result,
 * and a provider need not let it.
 */
describe('holding a provider’s initialize', () => {
  afterEach(async () => {
    await OpenFeature.clearProviders();
    jest.restoreAllMocks();
  });

  async function registered(provider: Provider, ...times: Provider[]): Promise<TckState> {
    const state = stateUnderTest({ name: 'held', readyTimeoutMs: 100 });
    for (const each of [provider, ...times]) {
      register(state, 'tck/held', each).catch(() => undefined);
    }
    return state;
  }

  /** The errors the domain's handlers receive once `fail` has been called. */
  async function errorsAfter(fail: () => void): Promise<string[]> {
    const seen: string[] = [];
    await OpenFeature.setProviderAndWait('tck/held', { metadata: { name: 'next' } } as unknown as Provider);
    OpenFeature.getClient('tck/held').addHandler(ProviderEvents.Error, (details) => {
      seen.push(String(details?.message));
    });
    fail();
    await sleep(50);
    return seen;
  }

  it('withholds the result of a class method, and takes its own property away again', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new ClassProvider();

    await endScenario(await registered(provider as unknown as Provider));

    expect(Object.prototype.hasOwnProperty.call(provider, 'initialize')).toBe(false);
    await expect(errorsAfter(() => provider.fail())).resolves.toEqual([]);
  });

  it('withholds the result of one that is only a getter, and puts the getter back', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { provider: inner, fail } = held();
    const { initialize } = inner;
    const provider = {
      metadata: { name: 'getter' },
      get initialize() {
        return initialize;
      },
    } as unknown as Provider;

    await endScenario(await registered(provider));

    expect(Object.getOwnPropertyDescriptor(provider, 'initialize')?.get).toBeDefined();
    await expect(errorsAfter(fail)).resolves.toEqual([]);
  });

  it('registers a frozen provider as it is, one that settles in time being no problem', async () => {
    const { provider, fail } = held();
    const state = await registered(Object.freeze(provider));
    setTimeout(fail, 10);

    await expect(endScenario(state)).resolves.toBeUndefined();
  });

  it('fails when a frozen one is still pending, its result being impossible to withhold', async () => {
    const { provider } = held();

    await expect(endScenario(await registered(Object.freeze(provider)))).rejects.toThrow(
      "the initialize of 'held' had not settled 100ms after the scenario ended, and its result cannot be withheld",
    );
  });

  it('gives the original back to an instance registered twice in one scenario', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new ClassProvider();
    const instance = provider as unknown as Provider;

    await endScenario(await registered(instance, instance));

    expect(Object.prototype.hasOwnProperty.call(provider, 'initialize')).toBe(false);
  });
});
