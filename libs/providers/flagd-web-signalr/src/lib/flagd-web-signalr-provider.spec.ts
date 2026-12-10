import { OpenFeature, ProviderEvents } from '@openfeature/web-sdk';

import { FlagdWebSignalRProvider, type FlagHubConnection } from './flagd-web-signalr-provider';
import { getHubUrl, getOptions } from './options';

async function waitFor(assertion: () => void, timeout = 1000): Promise<void> {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      assertion();
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}

type Handler = (...args: unknown[]) => void;

class FakeConnection {
  flags: Record<string, unknown> = {
    bool: { value: true, reason: 'STATIC', variant: 'on' },
    string: { value: 'hello' },
    number: { value: 42 },
    object: { value: { foo: 'bar' } },
  };
  failures = 0;
  private readonly handlers = new Map<string, Handler>();
  private closeHandler?: (error?: Error) => void;

  start = jest.fn<Promise<void>, []>(() => {
    if (this.failures > 0) {
      this.failures -= 1;
      return Promise.reject(new Error('unavailable'));
    }
    return Promise.resolve();
  });
  stop = jest.fn<Promise<void>, []>(() => Promise.resolve());
  invoke = jest.fn<Promise<unknown>, [method: string, request: unknown]>(() =>
    Promise.resolve({ flags: { ...this.flags } }),
  );
  on = (name: string, handler: Handler): void => {
    this.handlers.set(name, handler);
  };
  onclose = (handler: (error?: Error) => void): void => {
    this.closeHandler = handler;
  };

  push(name: string, data?: unknown): void {
    this.handlers.get(name)?.(data);
  }
  drop(): void {
    this.closeHandler?.(new Error('dropped'));
  }
}

const create = (connection: FakeConnection, maxRetries = 0): FlagdWebSignalRProvider =>
  new FlagdWebSignalRProvider(
    { host: 'fake', maxRetries, maxDelay: 5 },
    undefined,
    // the fake only implements what the provider uses, with simpler signatures
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    connection as unknown as FlagHubConnection,
  );

describe('flagdWebSignalRProvider', () => {
  afterEach(() => OpenFeature.close());

  it('builds the hub url', () => {
    expect(getHubUrl(getOptions({ host: 'a.com', hubPath: '/api/flags' }))).toBe('https://a.com:443/api/flags');
  });

  it('keeps the defaults for undefined options', () => {
    expect(getHubUrl(getOptions({ host: 'a.com', port: undefined, hubPath: undefined }))).toBe(
      'https://a.com:443/flagd',
    );
  });

  it.each(['::1', '[::1]'])('brackets the IPv6 host %s once', (host) => {
    expect(getHubUrl(getOptions({ host }))).toBe('https://[::1]:443/flagd');
  });

  it('resolves every flag type', async () => {
    await OpenFeature.setProviderAndWait(create(new FakeConnection()));
    const client = OpenFeature.getClient();
    expect(client.getBooleanDetails('bool', false)).toMatchObject({ value: true, variant: 'on', reason: 'STATIC' });
    expect(client.getStringValue('string', '')).toBe('hello');
    expect(client.getNumberValue('number', 0)).toBe(42);
    expect(client.getObjectValue('object', {})).toEqual({ foo: 'bar' });
    expect(client.getBooleanDetails('missing', false).errorCode).toBe('FLAG_NOT_FOUND');
    expect(client.getBooleanDetails('string', false).errorCode).toBe('TYPE_MISMATCH');
  });

  it('sends the context and refetches when it changes', async () => {
    const connection = new FakeConnection();
    await OpenFeature.setContext({ targetingKey: 'a' });
    await OpenFeature.setProviderAndWait(create(connection));
    expect(connection.invoke).toHaveBeenLastCalledWith('ResolveAll', { context: { targetingKey: 'a' } });
    await OpenFeature.setContext({ targetingKey: 'b' });
    expect(connection.invoke).toHaveBeenLastCalledWith('ResolveAll', { context: { targetingKey: 'b' } });
    await OpenFeature.clearContext();
  });

  it('waits for the connection when the context changes during initialization', async () => {
    const connection = new FakeConnection();
    connection.failures = 1;
    const provider = create(connection);
    const initialized = provider.initialize({});
    await provider.onContextChange({}, { lang: 'fr' });
    await initialized;
    expect(connection.start).toHaveBeenCalledTimes(2);
    expect(connection.invoke).toHaveBeenLastCalledWith('ResolveAll', { context: { lang: 'fr' } });
  });

  it('refreshes on configuration_change', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await OpenFeature.setProviderAndWait(provider);
    const changed = jest.fn<void, [details?: unknown]>();
    provider.events.addHandler(ProviderEvents.ConfigurationChanged, changed);
    connection.flags['bool'] = { value: false };
    connection.push('configuration_change', { flags: { bool: {} } });
    await waitFor(() => {
      expect(changed).toHaveBeenCalledWith({ flagsChanged: ['bool'] });
    });
    expect(OpenFeature.getClient().getBooleanValue('bool', true)).toBe(false);
  });

  it('retries the initial connection', async () => {
    const connection = new FakeConnection();
    connection.failures = 2;
    await create(connection).initialize();
    expect(connection.start).toHaveBeenCalledTimes(3);
  });

  it('rejects once max retries is reached', async () => {
    const connection = new FakeConnection();
    connection.failures = 10;
    await expect(create(connection, 2).initialize()).rejects.toThrow('max retries');
    expect(connection.start).toHaveBeenCalledTimes(3);
  });

  it('serves cached values while disconnected, then recovers', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await provider.initialize();
    const stale = jest.fn<void, []>();
    const ready = jest.fn<void, []>();
    provider.events.addHandler(ProviderEvents.Stale, stale);
    provider.events.addHandler(ProviderEvents.Ready, ready);
    connection.failures = 1;
    connection.drop();
    expect(provider.resolveBooleanEvaluation('bool').reason).toBe('CACHED');
    await waitFor(() => {
      expect(ready).toHaveBeenCalled();
    });
    expect(stale).toHaveBeenCalled();
    expect(provider.resolveBooleanEvaluation('bool').reason).toBe('STATIC');
  });

  it('discards the response of a superseded context, even if the newer fetch fails', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await provider.initialize();
    let respond: (response: unknown) => void = () => undefined;
    connection.invoke
      .mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)))
      .mockImplementationOnce(() => Promise.reject(new Error('failed')));
    const first = provider.onContextChange({}, { targetingKey: 'a' });
    // let the first fetch start before the context changes again
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(provider.onContextChange({}, { targetingKey: 'b' })).rejects.toThrow('failed');
    respond({ flags: { bool: { value: false } } });
    await first;
    expect(provider.resolveBooleanEvaluation('bool').value).toBe(true);
  });

  it('retries when the connection closes while connecting', async () => {
    const connection = new FakeConnection();
    connection.invoke.mockImplementationOnce(() => {
      connection.drop();
      return Promise.resolve({ flags: {} });
    });
    const provider = create(connection);
    await provider.initialize();
    expect(connection.start).toHaveBeenCalledTimes(2);
    expect(provider.resolveBooleanEvaluation('bool').reason).toBe('STATIC');
  });

  it('is ready again once a refresh succeeds after a failed one', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await provider.initialize();
    const stale = jest.fn<void, []>();
    const ready = jest.fn<void, []>();
    const changed = jest.fn<void, []>();
    provider.events.addHandler(ProviderEvents.Stale, stale);
    provider.events.addHandler(ProviderEvents.Ready, ready);
    provider.events.addHandler(ProviderEvents.ConfigurationChanged, changed);
    connection.invoke.mockImplementationOnce(() => Promise.reject(new Error('failed')));
    connection.push('configuration_change');
    await waitFor(() => {
      expect(stale).toHaveBeenCalled();
    });
    connection.push('configuration_change');
    await waitFor(() => {
      expect(changed).toHaveBeenCalledTimes(1);
    });
    connection.push('configuration_change');
    await waitFor(() => {
      expect(changed).toHaveBeenCalledTimes(2);
    });
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an older success does not recover from a newer failure', 1, 1],
    ['an older failure is ignored after a newer success', 0, 0],
  ])('%s', async (_name, failing, staleCount) => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await provider.initialize();
    const stale = jest.fn<void, []>();
    const ready = jest.fn<void, []>();
    provider.events.addHandler(ProviderEvents.Stale, stale);
    provider.events.addHandler(ProviderEvents.Ready, ready);
    const requests: { resolve: () => void; reject: () => void }[] = [];
    const deferred = () =>
      new Promise((resolve, reject) => {
        requests.push({
          resolve: () => resolve({ flags: {} }),
          reject: () => reject(new Error('failed')),
        });
      });
    connection.invoke.mockImplementationOnce(deferred).mockImplementationOnce(deferred);
    connection.push('configuration_change');
    connection.push('configuration_change');
    // the second request always settles first
    for (const index of [1, 0]) {
      requests[index]?.[index === failing ? 'reject' : 'resolve']();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(stale).toHaveBeenCalledTimes(staleCount);
    expect(ready).not.toHaveBeenCalled();
  });

  it('is not initialized before the context in effect is loaded', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    let changed: Promise<void> | undefined;
    let respond: (response: unknown) => void = () => undefined;
    connection.invoke
      .mockImplementationOnce(() => {
        changed = provider.onContextChange({}, { lang: 'fr' });
        return Promise.resolve({ flags: {} });
      })
      .mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)));
    const onInitialized = jest.fn<void, []>();
    const initialized = provider.initialize({}).then(onInitialized);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(connection.invoke).toHaveBeenLastCalledWith('ResolveAll', { context: { lang: 'fr' } });
    expect(onInitialized).not.toHaveBeenCalled();
    connection.flags['bool'] = { value: false };
    respond({ flags: { ...connection.flags } });
    await initialized;
    expect(provider.resolveBooleanEvaluation('bool').value).toBe(false);
    await changed;
  });

  it('does not reconnect after close', async () => {
    const connection = new FakeConnection();
    const provider = create(connection);
    await provider.initialize();
    await provider.onClose();
    connection.drop();
    expect(connection.start).toHaveBeenCalledTimes(1);
  });
});
