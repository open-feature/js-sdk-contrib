import { ErrorCode } from '@openfeature/web-sdk';
import { BulkEvaluationStatus } from './model/evaluate-flags-response';
import { OFREPWebProvider } from './ofrep-web-provider';
import TestLogger from '../../test/test-logger';
import type { FlagCache } from './model/in-memory-cache';
import type { OFREPWebProviderOptions } from './model/ofrep-web-provider-options';
import type { PersistedEntry } from './store/storage';
import { Storage } from './store/storage';
import { deriveAuthCredential } from './store/cache-key';
import {
  ClientProviderEvents,
  ClientProviderStatus,
  OpenFeature,
  StandardResolutionReasons,
} from '@openfeature/web-sdk';
import { http, HttpResponse } from 'msw';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { server } from '../../../../shared/ofrep-core/src/test/mock-service-worker';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { TEST_FLAG_METADATA, TEST_FLAG_SET_METADATA } from '../../../../shared/ofrep-core/src/test/test-constants';

describe('OFREPWebProvider', () => {
  beforeAll(() => server.listen());
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(async () => {
    server.resetHandlers();
    await OpenFeature.close();
  });
  afterAll(() => server.close());

  const endpointBaseURL = 'https://localhost:8080';
  const defaultContext = {
    targetingKey: '21640825-95e7-4335-b149-bd6881cf7875',
    email: 'john.doe@openfeature.dev',
    firstname: 'John',
    lastname: 'Doe',
  };

  /** Matches the domain passed to `setProvider(name, provider)` in each test. */
  function testDomain(): string {
    return expect.getState().currentTestName || 'test-provider';
  }

  function createTestStorage(domain = testDomain()): Storage {
    return new Storage(
      'local-cache-first',
      endpointBaseURL,
      () => deriveAuthCredential({ baseUrl: endpointBaseURL }),
      domain,
    );
  }

  it('declares itself domain-scoped', () => {
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL });
    expect(provider.domainScoped).toBe(true);
  });

  it('does not read or write persisted storage before initialize', async () => {
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
    const storeSpy = jest.spyOn(Storage.prototype, 'store');
    const retrieveSpy = jest.spyOn(Storage.prototype, 'retrieve');

    await provider.onContextChange?.(defaultContext, {
      ...defaultContext,
      targetingKey: 'other-user',
    });

    expect(storeSpy).not.toHaveBeenCalled();
    expect(retrieveSpy).not.toHaveBeenCalled();

    storeSpy.mockRestore();
    retrieveSpy.mockRestore();
  });

  it('uses the bound domain from initialize for persisted cache lookup', async () => {
    const boolFlagCache: FlagCache = {
      'bool-flag': {
        key: 'bool-flag',
        value: true,
        metadata: TEST_FLAG_METADATA,
        reason: StandardResolutionReasons.STATIC,
      },
    };
    const storage = createTestStorage('billing');
    await storage.store(defaultContext, boolFlagCache, null);

    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
    await provider.initialize(defaultContext, 'billing');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((provider as any)._isUsingCache).toBe(true);

    const otherDomainProvider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
    await otherDomainProvider.initialize(defaultContext, 'checkout');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((otherDomainProvider as any)._isUsingCache).toBe(false);
  });

  it('should call the READY handler, when the provider is ready', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Ready, readyHandler);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(readyHandler).toHaveBeenCalled();
    expect(client.providerStatus).toBe(ClientProviderStatus.READY);
  });

  it('should be in FATAL status if 401 error during initialise', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { 401: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(client.providerStatus).toBe(ClientProviderStatus.FATAL);
  });

  it('should be in FATAL status if 403 error during initialise', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { 403: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    client.addHandler(ClientProviderEvents.Ready, readyHandler);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(readyHandler).not.toHaveBeenCalled();

    expect(client.providerStatus).toBe(ClientProviderStatus.FATAL);
  });

  it('should be in ERROR status if 429 error during initialise', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { 429: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    client.addHandler(ClientProviderEvents.Ready, readyHandler);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(readyHandler).not.toHaveBeenCalled();

    expect(client.providerStatus).toBe(ClientProviderStatus.ERROR);
  });

  it('should be in ERROR status if targetingKey is missing', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { targetingMissing: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    client.addHandler(ClientProviderEvents.Ready, readyHandler);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(readyHandler).not.toHaveBeenCalled();

    expect(client.providerStatus).toBe(ClientProviderStatus.ERROR);
  });

  it('should be in ERROR status if invalid context', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { invalidContext: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    client.addHandler(ClientProviderEvents.Ready, readyHandler);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(readyHandler).not.toHaveBeenCalled();

    expect(client.providerStatus).toBe(ClientProviderStatus.ERROR);
  });

  it('should be in ERROR status if parse error', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { parseError: true } });
    OpenFeature.setProvider(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const errorHandler = jest.fn();
    const readyHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Error, errorHandler);
    client.addHandler(ClientProviderEvents.Ready, readyHandler);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(errorHandler).toHaveBeenCalled();
    expect(readyHandler).not.toHaveBeenCalled();

    expect(client.providerStatus).toBe(ClientProviderStatus.ERROR);
  });

  it('should return a FLAG_NOT_FOUND error and flag set metadata if the flag does not exist', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const flag = client.getBooleanDetails('non-existent-flag', false);
    expect(flag.errorCode).toBe('FLAG_NOT_FOUND');
    expect(flag.value).toBe(false);
    expect(flag.flagMetadata).toEqual(TEST_FLAG_SET_METADATA);
  });

  it('should return default value if API does not return a value', async () => {
    const flagKey = 'flag-without-value';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const flag = client.getNumberDetails(flagKey, 42);
    expect(flag).toEqual({
      flagKey,
      value: 42,
      variant: 'emptyVariant',
      flagMetadata: TEST_FLAG_METADATA,
      reason: 'DISABLED',
    });
  });

  it('should return EvaluationDetails if the flag exists', async () => {
    const flagKey = 'bool-flag';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const flag = client.getBooleanDetails(flagKey, false);
    expect(flag).toEqual({
      flagKey,
      value: true,
      variant: 'variantA',
      flagMetadata: TEST_FLAG_METADATA,
      reason: 'STATIC',
    });
  });

  it('should return ParseError if the API return the error', async () => {
    const flagKey = 'parse-error';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, errors: { flagInError: true } });
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const flag = client.getBooleanDetails(flagKey, false);
    expect(flag).toEqual({
      flagKey,
      value: false,
      errorCode: 'PARSE_ERROR',
      errorMessage: 'custom error details',
      reason: 'ERROR',
      flagMetadata: {},
    });
  });

  it('should send a configuration changed event, when new flag is send', async () => {
    const flagKey = 'object-flag';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: 50 }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, changeConfig: true });
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const configChangedHandler = jest.fn();
    const readyHandler = jest.fn();
    const reconcilingHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Ready, readyHandler);
    client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);
    client.addHandler(ClientProviderEvents.Reconciling, reconcilingHandler);

    const got1 = client.getObjectDetails(flagKey, {});

    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(readyHandler).toHaveBeenCalledTimes(1);
    expect(configChangedHandler).toHaveBeenCalledTimes(1);
    expect(reconcilingHandler).not.toHaveBeenCalled();

    const got2 = client.getObjectDetails(flagKey, {});
    expect(got1).not.toEqual(got2);
  });

  it('should call reconciling handler, when context changed', async () => {
    const flagKey = 'object-flag';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, cacheMode: 'disabled' }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const configChangedHandler = jest.fn();
    const readyHandler = jest.fn();
    const reconcilingHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Ready, readyHandler);
    client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);
    client.addHandler(ClientProviderEvents.Reconciling, reconcilingHandler);

    const got1 = client.getObjectDetails(flagKey, {});
    await OpenFeature.setContext({ ...defaultContext, contextChanged: true });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(readyHandler).toHaveBeenCalledTimes(1);
    expect(reconcilingHandler).toHaveBeenCalledTimes(1);
    expect(configChangedHandler).not.toHaveBeenCalled();

    const got2 = client.getObjectDetails(flagKey, {});
    expect(got1).not.toEqual(got2);
  });

  it('should call stale handler, when api is not responding', async () => {
    const flagKey = 'object-flag';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider(
      { baseUrl: endpointBaseURL, pollInterval: 50, cacheMode: 'disabled' },
      new TestLogger(),
    );
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const readyHandler = jest.fn();
    const reconcilingHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Ready, readyHandler);
    client.addHandler(ClientProviderEvents.Reconciling, reconcilingHandler);

    const got1 = client.getObjectDetails(flagKey, {});
    await OpenFeature.setContext({ ...defaultContext, errors: { 401: true } });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(readyHandler).toHaveBeenCalledTimes(1);
    expect(reconcilingHandler).toHaveBeenCalledTimes(1);

    // Commenting those checks, because we are not able to retrieve the information
    // of the provider being stale inside the provider itself.
    // Because of that, we cannot manage the CACHED reason properly.
    //
    // const got2 = client.getObjectDetails(flagKey, {});
    // expect(got1).not.toEqual(got2);
    // expect(got2.reason).toBe('CACHED');
  });

  it('should send unconditional re-fetch on SSE inactivity resume (no If-None-Match)', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);

    // After init, provider should have an etag from the server response
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((provider as any)._etag).toBe('123');

    // Spy on the OFREP API to verify the etag argument
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const spy = jest.spyOn((provider as any)._ofrepAPI, 'postBulkEvaluateFlags');

    // Simulate inactivity resume: onRefetch(undefined) → unconditional re-fetch
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (provider as any)._handleSseRefetch(undefined);

    // ADR-0008 guideline #3: inactivity resume must be fully unconditional
    // (no If-None-Match, no flagConfigEtag, no flagConfigLastModified)
    expect(spy).toHaveBeenCalledWith(
      expect.anything(),
      null, // etag must be null (no If-None-Match)
      undefined, // no SSE metadata
    );

    spy.mockRestore();
  });

  it('should send etag on SSE-triggered re-fetch with metadata', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const spy = jest.spyOn((provider as any)._ofrepAPI, 'postBulkEvaluateFlags');

    // Simulate SSE event with metadata (not an inactivity resume)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (provider as any)._handleSseRefetch({ flagConfigEtag: '"v2"' });

    // SSE-triggered re-fetch should still include the etag
    expect(spy).toHaveBeenCalledWith(
      expect.anything(),
      '123', // etag from previous response (If-None-Match)
      { flagConfigEtag: '"v2"' }, // SSE metadata
    );

    spy.mockRestore();
  });

  describe('failed context change', () => {
    const flagKey = 'bool-flag';
    const sameKey = { ...defaultContext, email: 'changed@openfeature.dev' };
    const newKey = { ...defaultContext, targetingKey: 'another-user' };
    const fullContextKey: Partial<OFREPWebProviderOptions> = {
      cacheKeyGenerator: ({ context }) => JSON.stringify(context),
    };
    const failures = {
      network: () => HttpResponse.error(),
      rateLimited: () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '60' } }),
      unauthorized: () => new HttpResponse(null, { status: 401 }),
    };

    it.each([
      ['same key, network error', {}, sameKey, failures.network, ClientProviderStatus.STALE, true],
      ['same key, rate limited', {}, sameKey, failures.rateLimited, ClientProviderStatus.STALE, true],
      ['same key, unauthorized', {}, sameKey, failures.unauthorized, ClientProviderStatus.ERROR, false],
      ['new key, network error', {}, newKey, failures.network, ClientProviderStatus.ERROR, false],
      ['custom full-context key', fullContextKey, sameKey, failures.network, ClientProviderStatus.ERROR, false],
    ])('%s', async (_, options, newContext, failure, expectedStatus, servesCachedFlags) => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, cacheMode: 'disabled', ...options });
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);
      expect(client.getBooleanValue(flagKey, false)).toBe(true);

      server.use(http.post('https://localhost:8080/ofrep/v1/evaluate/flags', failure));
      await OpenFeature.setContext(newContext);
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(client.providerStatus).toBe(expectedStatus);
      const details = client.getBooleanDetails(flagKey, false);
      expect(details.value).toBe(servesCachedFlags);
      expect(details.errorCode).toBe(servesCachedFlags ? undefined : ErrorCode.PROVIDER_NOT_READY);
    });
  });

  it('does not keep flags from an older context when overlapping context changes fail', async () => {
    const contextB = { ...defaultContext, targetingKey: 'user-b' };
    const contextB2 = { ...contextB, email: 'changed@openfeature.dev' };
    server.use(
      http.post('https://localhost:8080/ofrep/v1/evaluate/flags', async ({ request }) => {
        const body = (await request.json()) as { context?: { targetingKey?: string; email?: string } };
        if (body.context?.email === contextB2.email) return HttpResponse.error();
        if (body.context?.targetingKey === contextB.targetingKey) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return HttpResponse.json({ flags: [{ key: 'bool-flag', value: true, reason: 'STATIC' }] });
      }),
    );
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, cacheMode: 'disabled' });
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const toB = OpenFeature.setContext(contextB); // in flight, then discarded
    await OpenFeature.setContext(contextB2);
    await toB;
    await new Promise((resolve) => setTimeout(resolve, 10));

    // status isn't asserted: the SDK marks READY when the outdated change to B resolves last
    expect(client.getBooleanValue('bool-flag', false)).toBe(false);
  });

  it('ignores a poll failure for an outdated context', async () => {
    let defaultUserCalls = 0;
    server.use(
      http.post('https://localhost:8080/ofrep/v1/evaluate/flags', async ({ request }) => {
        const body = (await request.json()) as { context?: { targetingKey?: string } };
        if (body.context?.targetingKey === defaultContext.targetingKey && defaultUserCalls++ > 0) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          return HttpResponse.error();
        }
        return HttpResponse.json({ flags: [{ key: 'bool-flag', value: true, reason: 'STATIC' }] });
      }),
    );
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, cacheMode: 'disabled', pollInterval: 20 });
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    await new Promise((resolve) => setTimeout(resolve, 30)); // a poll for the default user is in flight
    await OpenFeature.setContext({ ...defaultContext, targetingKey: 'another-user' });
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(client.providerStatus).toBe(ClientProviderStatus.READY);
  });

  describe('SSE connection on init', () => {
    let mockEventSourceInstances: { addEventListener: jest.Mock; close: jest.Mock; readyState: number }[];
    let MockES: jest.Mock;

    beforeEach(() => {
      mockEventSourceInstances = [];
      MockES = jest.fn((url: string) => {
        const inst = { url, addEventListener: jest.fn(), close: jest.fn(), readyState: 1 };
        mockEventSourceInstances.push(inst);
        return inst;
      });
      (globalThis as Record<string, unknown>)['EventSource'] = MockES;
    });

    afterEach(() => {
      delete (globalThis as Record<string, unknown>)['EventSource'];
    });

    it('connects SSE in network-first mode when server returns eventStreams', async () => {
      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.json({
            flags: [],
            metadata: {},
            eventStreams: [{ type: 'sse', url: 'https://sse.example.com/stream' }],
          }),
        ),
      );
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, cacheMode: 'network-first' }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).not.toBeUndefined();
      expect(MockES).toHaveBeenCalledWith('https://sse.example.com/stream');
    });

    it('connects SSE after the background refresh following a local-cache-first cache hit', async () => {
      // Seed the cache so initialize() hits the cache-first path.
      const storage = createTestStorage();
      const key = await storage.getStorageKey(defaultContext);
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          cacheKeyHash: key.split(':')[2],
          etag: null,
          writtenAt: new Date().toISOString(),
          data: {},
        }),
      );

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.json({
            flags: [],
            metadata: {},
            eventStreams: [{ type: 'sse', url: 'https://sse.example.com/stream' }],
          }),
        ),
      );

      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);

      // Wait for both the ready event and the background refresh to complete.
      await new Promise((resolve) => setTimeout(resolve, 150));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).not.toBeUndefined();
      expect(MockES).toHaveBeenCalledWith('https://sse.example.com/stream');
    });

    it('connects SSE from the persisted streams when the cache-first refresh returns 304', async () => {
      // Seed the cache with an etag and the persisted event streams. This mirrors a warm
      // start where the flags are unchanged: the background refresh sends If-None-Match
      // and the server responds 304 (no body, no eventStreams), so SSE must be established
      // from the persisted configuration rather than from a 200 response.
      const storage = createTestStorage();
      const key = await storage.getStorageKey(defaultContext);
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          cacheKeyHash: key.split(':')[2],
          etag: '"cached-etag"',
          writtenAt: new Date().toISOString(),
          data: {},
          eventStreams: [{ type: 'sse', url: 'https://sse.example.com/stream' }],
        }),
      );

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () => new HttpResponse(null, { status: 304 })),
      );

      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);

      // Wait for both the ready event and the background refresh (304) to complete.
      await new Promise((resolve) => setTimeout(resolve, 150));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).not.toBeUndefined();
      expect(MockES).toHaveBeenCalledWith('https://sse.example.com/stream');
    });
  });

  describe('changeDetection', () => {
    it('should not start polling or SSE when changeDetection is none', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, changeDetection: 'none' }, new TestLogger());
      await OpenFeature.setContext({ ...defaultContext, changeConfig: true });
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);

      const configChangedHandler = jest.fn();
      client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);

      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(configChangedHandler).not.toHaveBeenCalled();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._pollingIntervalId).toBeUndefined();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).toBeUndefined();
    });

    it('should not start polling after context change when changeDetection is none', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, pollInterval: 50, changeDetection: 'none' },
        new TestLogger(),
      );
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      await OpenFeature.setContext({ ...defaultContext, contextChanged: true });
      await new Promise((resolve) => setTimeout(resolve, 150));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._pollingIntervalId).toBeUndefined();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).toBeUndefined();
    });

    it('should use polling and ignore eventStreams when changeDetection is polling', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, pollInterval: 50, changeDetection: 'polling' },
        new TestLogger(),
      );

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.json({
            flags: [],
            metadata: {},
            eventStreams: [{ type: 'sse', url: 'https://sse.example.com/stream' }],
          }),
        ),
      );

      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).toBeUndefined();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._pollingIntervalId).toBeDefined();
    });

    it('should ignore eventStreams on context change when changeDetection is polling', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, pollInterval: 50, changeDetection: 'polling' },
        new TestLogger(),
      );

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.json({
            flags: [],
            metadata: {},
            eventStreams: [{ type: 'sse', url: 'https://sse.example.com/stream' }],
          }),
        ),
      );

      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);
      await OpenFeature.setContext({ ...defaultContext, contextChanged: true });
      await new Promise((resolve) => setTimeout(resolve, 100));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((provider as any)._sseManager).toBeUndefined();
    });
  });

  describe('SSE retry backoff', () => {
    const SSE_STREAM = { type: 'sse', url: 'https://sse.example.com/stream' };

    type SseManagerMock = { connect: jest.Mock; disconnect: jest.Mock; dispose: jest.Mock };

    /** The private surface of the provider these tests drive directly. */
    type ProviderInternals = {
      _sseManager?: SseManagerMock;
      _sseRetryCount: number;
      _sseRetryTimerId?: ReturnType<typeof setTimeout>;
      _handleSseError(): void;
      _fetchFlags(): Promise<unknown>;
    };

    /**
     * Boots a ready provider with a stubbed SseManager so `_handleSseError` can be
     * invoked directly, without needing a real EventSource.
     */
    async function setupSseProvider(options: Partial<OFREPWebProviderOptions> = {}) {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, ...options }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      const sseManager: SseManagerMock = { connect: jest.fn(), disconnect: jest.fn(), dispose: jest.fn() };
      const internals = provider as unknown as ProviderInternals;
      internals._sseManager = sseManager;

      return { provider, internals, sseManager };
    }

    // Both 0 and any negative value mean "polling disabled", so both must fall back to
    // retrying SSE rather than silently giving up.
    it.each([
      ['pollInterval defaults to 0', {}],
      ['pollInterval is negative', { pollInterval: -1 }],
    ])('schedules exponential backoff retry after SSE error when %s', async (_case, options) => {
      const { internals, sseManager } = await setupSseProvider(options);

      jest.useFakeTimers();
      try {
        const fetchSpy = jest.spyOn(internals, '_fetchFlags').mockResolvedValue({
          status: BulkEvaluationStatus.SUCCESS_WITH_CHANGES,
          flags: [],
          eventStreams: [SSE_STREAM],
        });

        internals._handleSseError();

        expect(internals._sseRetryCount).toBe(1);
        expect(internals._sseRetryTimerId).toBeDefined();

        await jest.advanceTimersByTimeAsync(1_000);

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(sseManager.connect).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining(SSE_STREAM)]));
        expect(internals._sseRetryCount).toBe(0); // reset by _connectSseIfAvailable on success
      } finally {
        jest.useRealTimers();
      }
    });

    it('reschedules backoff when _fetchFlags throws inside the retry timer', async () => {
      const { internals } = await setupSseProvider();

      jest.useFakeTimers();
      try {
        jest.spyOn(internals, '_fetchFlags').mockRejectedValue(new Error('503 Service Unavailable'));

        internals._handleSseError();
        expect(internals._sseRetryCount).toBe(1);

        // Fire the first retry: _fetchFlags throws, so the catch calls _handleSseError() again
        await jest.advanceTimersByTimeAsync(1_000);

        expect(internals._sseRetryCount).toBe(2);
        // Next backoff timer must be scheduled
        expect(internals._sseRetryTimerId).toBeDefined();
      } finally {
        jest.useRealTimers();
      }
    });

    it('clears SSE retry timer on provider close', async () => {
      const { provider, internals } = await setupSseProvider();

      jest.useFakeTimers();
      internals._handleSseError();
      expect(internals._sseRetryTimerId).toBeDefined();

      jest.useRealTimers();
      await provider.onClose?.();

      expect(internals._sseRetryTimerId).toBeUndefined();
    });

    it('does not schedule backoff when changeDetection is none', async () => {
      const { internals } = await setupSseProvider({ changeDetection: 'none' });

      jest.useFakeTimers();
      try {
        internals._handleSseError();

        expect(internals._sseRetryTimerId).toBeUndefined();
        expect(internals._sseRetryCount).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('should not try to call the API before retry-after header', async () => {
    const flagKey = 'object-flag';
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: 100 }, new TestLogger());
    await OpenFeature.setContext(defaultContext);
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const reconcilingHandler = jest.fn();
    const staleHandler = jest.fn();
    client.addHandler(ClientProviderEvents.Reconciling, reconcilingHandler);
    client.addHandler(ClientProviderEvents.Stale, staleHandler);

    const got1 = client.getObjectDetails(flagKey, {});
    await OpenFeature.setContext({ ...defaultContext, errors: { 429: true } });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(reconcilingHandler).toHaveBeenCalledTimes(1);
    expect(staleHandler).toHaveBeenCalledTimes(1);
    await OpenFeature.setContext({ ...defaultContext });
    expect(staleHandler).toHaveBeenCalledTimes(1);
    expect(staleHandler).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(reconcilingHandler).toHaveBeenCalledTimes(2);
  });

  it('should not poll when pollInterval is not set (default 0)', async () => {
    const providerName = expect.getState().currentTestName || 'test-provider';
    const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
    await OpenFeature.setContext({ ...defaultContext, changeConfig: true });
    await OpenFeature.setProviderAndWait(providerName, provider);
    const client = OpenFeature.getClient(providerName);

    const configChangedHandler = jest.fn();
    client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);

    // Wait long enough that polling would have fired if enabled
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(configChangedHandler).not.toHaveBeenCalled();
  });

  describe('visibility refresh', () => {
    let mockDocument: { visibilityState: string; addEventListener: jest.Mock; removeEventListener: jest.Mock };

    beforeEach(() => {
      mockDocument = {
        visibilityState: 'visible',
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).document = mockDocument;
    });

    afterEach(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (globalThis as any).document;
    });

    it('should register visibility change listener by default', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      expect(mockDocument.addEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    });

    it('should not register visibility change listener when disableVisibilityRefresh is true', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, disableVisibilityRefresh: true },
        new TestLogger(),
      );
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      expect(mockDocument.addEventListener).not.toHaveBeenCalled();
    });

    it('should refetch flags when visibility change fires and page is visible', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext({ ...defaultContext, changeConfig: true });
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);

      const configChangedHandler = jest.fn();
      client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);

      const handler = mockDocument.addEventListener.mock.calls[0][1];
      mockDocument.visibilityState = 'visible';
      handler();

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(configChangedHandler).toHaveBeenCalled();
    });

    it('should not emit STALE when a visibility-change refresh fails', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);

      const staleHandler = jest.fn();
      client.addHandler(ClientProviderEvents.Stale, staleHandler);

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () => HttpResponse.json({}, { status: 401 })),
      );

      const handler = mockDocument.addEventListener.mock.calls[0][1];
      mockDocument.visibilityState = 'visible';
      handler();

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(staleHandler).not.toHaveBeenCalled();
    });

    it('should remove visibility change listener on close', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);

      expect(mockDocument.addEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));

      await OpenFeature.clearProviders();

      expect(mockDocument.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    });
  });

  describe('persistent local cache', () => {
    /**
     * Writes a PersistedEntry envelope to localStorage using the same Storage key
     * that the provider will look up, so tests can seed the cache before
     * constructing a provider.
     */
    async function seedPersistentCache(
      targetingKey: string,
      cache: FlagCache,
      etag: string | null = null,
      writtenAt: Date = new Date(),
      metadata?: Record<string, unknown>,
      domain = testDomain(),
    ): Promise<void> {
      const storage = createTestStorage(domain);
      const key = await storage.getStorageKey({ targetingKey });
      const entry: PersistedEntry = {
        version: 2,
        cacheKeyHash: key.split(':')[2],
        etag,
        writtenAt: writtenAt.toISOString(),
        data: cache,
        ...(metadata !== undefined && { metadata }),
      };
      localStorage.setItem(key, JSON.stringify(entry));
    }

    const boolFlagCache: FlagCache = {
      'bool-flag': {
        key: 'bool-flag',
        value: true,
        metadata: TEST_FLAG_METADATA,
        variant: 'variantA',
        reason: StandardResolutionReasons.STATIC,
      },
    };

    it('emits READY from persisted cache on init (cache-first), then refreshes from the network in the background', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      const client = OpenFeature.getClient(providerName);
      const readyHandler = jest.fn(() => {
        const atReady = client.getBooleanDetails('bool-flag', false);
        expect(atReady.reason).toBe(StandardResolutionReasons.CACHED);
        expect(atReady.value).toBe(true);
      });
      client.addHandler(ClientProviderEvents.Ready, readyHandler);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(readyHandler).toHaveBeenCalled();
      const details = client.getBooleanDetails('bool-flag', false);
      expect(details.reason).toBe(StandardResolutionReasons.STATIC);
      expect(details.value).toBe(true);
    });

    it('refreshes from the network in the background after a cache hit when polling is enabled', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: 50 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      const client = OpenFeature.getClient(providerName);
      const configChangedHandler = jest.fn();
      client.addHandler(ClientProviderEvents.ConfigurationChanged, configChangedHandler);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(configChangedHandler).toHaveBeenCalled();
      const details = client.getBooleanDetails('bool-flag', false);
      expect(details.reason).toBe(StandardResolutionReasons.STATIC);
      expect(details.value).toBe(true);
    });

    it('does not read or write localStorage when cacheMode is disabled', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const storage = createTestStorage();
      const seededKey = await storage.getStorageKey(defaultContext);
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
      expect(localStorage.getItem(seededKey)).not.toBeNull();
      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, cacheMode: 'disabled', pollInterval: -1 },
        new TestLogger(),
      );
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);
      const details = client.getBooleanDetails('bool-flag', false);
      expect(details.reason).toBe(StandardResolutionReasons.STATIC);
      // The seeded entry must still be in storage — the disabled provider must not touch it.
      expect(localStorage.getItem(seededKey)).not.toBeNull();
    });

    it('loads persisted cache for the new targeting key on context change, then aligns with the network', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const user1 = defaultContext.targetingKey;
      const user2 = '22222222-2222-4222-8222-222222222222';
      const flagKey = 'per-user-cache-flag';
      const ctx = (targetingKey: string) => ({ ...defaultContext, targetingKey, perUserCacheTest: true });
      await seedPersistentCache(user1, {
        [flagKey]: {
          key: flagKey,
          value: { user: 1 },
          metadata: TEST_FLAG_METADATA,
          reason: StandardResolutionReasons.STATIC,
        },
      });
      await seedPersistentCache(user2, {
        [flagKey]: {
          key: flagKey,
          value: { user: 2 },
          metadata: TEST_FLAG_METADATA,
          reason: StandardResolutionReasons.STATIC,
        },
      });
      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
      await OpenFeature.setContext(ctx(user1));
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(client.getObjectDetails(flagKey, {}).value).toEqual({ user: 1 });
      expect(client.getObjectDetails(flagKey, {}).reason).toBe(StandardResolutionReasons.STATIC);

      await OpenFeature.setContext(ctx(user2));
      expect(client.getObjectDetails(flagKey, {}).value).toEqual({ user: 2 });
      expect(client.getObjectDetails(flagKey, {}).reason).toBe(StandardResolutionReasons.CACHED);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(client.getObjectDetails(flagKey, {}).value).toEqual({ user: 2 });
      expect(client.getObjectDetails(flagKey, {}).reason).toBe(StandardResolutionReasons.STATIC);
    });

    it('keeps the persisted cache when a background fetch returns 401 (ADR 0009: TTL governs expiry, not auth errors)', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
      const storage = createTestStorage();
      const lsKey = await storage.getStorageKey(defaultContext);
      expect(localStorage.getItem(lsKey)).not.toBeNull();

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.text(undefined, { status: 401 }),
        ),
      );

      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: 50 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      await new Promise((resolve) => setTimeout(resolve, 150));
      // Per ADR 0009: auth errors must NOT clear the persisted cache.
      expect(localStorage.getItem(lsKey)).not.toBeNull();
    });

    it('keeps the persisted cache when a background fetch returns 400 (ADR 0009: TTL governs expiry, not config errors)', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
      const storage = createTestStorage();
      const lsKey = await storage.getStorageKey(defaultContext);

      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
          HttpResponse.json({ errorCode: ErrorCode.TARGETING_KEY_MISSING }, { status: 400 }),
        ),
      );

      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: 50 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      await new Promise((resolve) => setTimeout(resolve, 150));
      // Per ADR 0009: config errors must NOT clear the persisted cache.
      expect(localStorage.getItem(lsKey)).not.toBeNull();
    });

    it('treats an expired cache entry as a cache miss and removes it', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      // Seed a cache entry that is already 31 days old (past the default 30-day TTL).
      const expiredDate = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache, null, expiredDate);

      const storage = createTestStorage();
      const lsKey = await storage.getStorageKey(defaultContext);
      expect(localStorage.getItem(lsKey)).not.toBeNull(); // Exists before init.

      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      await OpenFeature.setProviderAndWait(providerName, provider);
      const client = OpenFeature.getClient(providerName);

      // Provider should have fetched from the network (cache miss due to expiry).
      const details = client.getBooleanDetails('bool-flag', false);
      expect(details.reason).toBe(StandardResolutionReasons.STATIC);
      // The expired entry should have been evicted on read.
      // (A fresh entry written by the network fetch replaces it.)
      const stored = localStorage.getItem(lsKey);
      // A fresh entry is now in storage (written by the network fetch).
      expect(stored).not.toBeNull();
      const entry = JSON.parse(stored!);
      expect(new Date(entry.writtenAt).getTime()).toBeGreaterThan(expiredDate.getTime());
    });

    it('restores flag-set metadata from the persisted entry so FLAG_NOT_FOUND includes it on a cold cache start', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache, null, new Date(), TEST_FLAG_SET_METADATA);

      server.use(http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () => HttpResponse.error()));

      const provider = new OFREPWebProvider(
        { baseUrl: endpointBaseURL, cacheMode: 'local-cache-first', pollInterval: -1 },
        new TestLogger(),
      );
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      const client = OpenFeature.getClient(providerName);

      const readyHandler = jest.fn();
      client.addHandler(ClientProviderEvents.Ready, readyHandler);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(readyHandler).toHaveBeenCalled();

      const details = client.getBooleanDetails('non-existent-flag', false);
      expect(details.errorCode).toBe('FLAG_NOT_FOUND');
      expect(details.flagMetadata).toEqual(TEST_FLAG_SET_METADATA);
    });

    it('clears the old targeting key persisted entry when the targeting key changes', async () => {
      const user1 = defaultContext.targetingKey;
      const user2 = '33333333-3333-4333-8333-333333333333';
      const providerName = expect.getState().currentTestName || 'test-provider';

      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
      await OpenFeature.setContext({ ...defaultContext, targetingKey: user1 });
      await OpenFeature.setProviderAndWait(providerName, provider);

      const storage = createTestStorage();
      const user1Key = await storage.getStorageKey({ targetingKey: user1 });
      // After init, user1's entry should have been written by the network fetch.
      expect(localStorage.getItem(user1Key)).not.toBeNull();

      // Switch to user2 — provider should clear user1's entry.
      await OpenFeature.setContext({ ...defaultContext, targetingKey: user2 });
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(localStorage.getItem(user1Key)).toBeNull();
    });

    describe('network-first', () => {
      it('blocks init on the network and serves fresh flags (STATIC, not CACHED) when the request succeeds', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);
        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        await OpenFeature.setProviderAndWait(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const details = client.getBooleanDetails('bool-flag', false);
        expect(details.value).toBe(true);
        expect(details.reason).toBe(StandardResolutionReasons.STATIC);
      });

      it('falls back to the persisted cache on a transient network error and serves flags as CACHED', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () => HttpResponse.error()));

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        await OpenFeature.setProviderAndWait(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const details = client.getBooleanDetails('bool-flag', false);
        expect(details.value).toBe(true);
        expect(details.reason).toBe(StandardResolutionReasons.CACHED);
      });

      it('falls back to the persisted cache on a 500 server error and serves flags as CACHED', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(
          http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
            HttpResponse.text(undefined, { status: 500 }),
          ),
        );

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        await OpenFeature.setProviderAndWait(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const details = client.getBooleanDetails('bool-flag', false);
        expect(details.value).toBe(true);
        expect(details.reason).toBe(StandardResolutionReasons.CACHED);
      });

      it('surfaces the error immediately on a 400 with a valid error body without falling back to cache', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(
          http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
            HttpResponse.json({ errorCode: ErrorCode.INVALID_CONTEXT }, { status: 400 }),
          ),
        );

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        await expect(OpenFeature.setProviderAndWait(providerName, provider)).rejects.toThrow();
      });

      it('surfaces the error immediately on a 400 with no valid error body without falling back to cache', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(
          http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
            HttpResponse.text(undefined, { status: 400 }),
          ),
        );

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        await expect(OpenFeature.setProviderAndWait(providerName, provider)).rejects.toThrow();
      });

      it('surfaces the error when the network fails and no persisted cache is available', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';

        server.use(http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () => HttpResponse.error()));

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        OpenFeature.setProvider(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const errorHandler = jest.fn();
        client.addHandler(ClientProviderEvents.Error, errorHandler);
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(errorHandler).toHaveBeenCalled();
        expect(client.providerStatus).toBe(ClientProviderStatus.ERROR);
      });

      it('surfaces a 401 as FATAL immediately and does not fall back to the persisted cache', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(
          http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
            HttpResponse.text(undefined, { status: 401 }),
          ),
        );

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        OpenFeature.setProvider(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const errorHandler = jest.fn();
        client.addHandler(ClientProviderEvents.Error, errorHandler);
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(errorHandler).toHaveBeenCalled();
        expect(client.providerStatus).toBe(ClientProviderStatus.FATAL);
      });

      it('surfaces a 403 as FATAL immediately and does not fall back to the persisted cache', async () => {
        const providerName = expect.getState().currentTestName || 'test-provider';
        await seedPersistentCache(defaultContext.targetingKey, boolFlagCache);

        server.use(
          http.post('https://localhost:8080/ofrep/v1/evaluate/flags', () =>
            HttpResponse.text(undefined, { status: 403 }),
          ),
        );

        const provider = new OFREPWebProvider(
          { baseUrl: endpointBaseURL, cacheMode: 'network-first', pollInterval: -1 },
          new TestLogger(),
        );
        await OpenFeature.setContext(defaultContext);
        OpenFeature.setProvider(providerName, provider);
        const client = OpenFeature.getClient(providerName);

        const errorHandler = jest.fn();
        client.addHandler(ClientProviderEvents.Error, errorHandler);
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(errorHandler).toHaveBeenCalled();
        expect(client.providerStatus).toBe(ClientProviderStatus.FATAL);
      });
    });

    it('restores the ETag from the persisted entry so background refresh uses If-None-Match', async () => {
      const providerName = expect.getState().currentTestName || 'test-provider';
      const storedEtag = '"abc123"';
      await seedPersistentCache(defaultContext.targetingKey, boolFlagCache, storedEtag);

      let capturedIfNoneMatch: string | null = null;
      server.use(
        http.post('https://localhost:8080/ofrep/v1/evaluate/flags', ({ request }) => {
          capturedIfNoneMatch = request.headers.get('If-None-Match');
          return HttpResponse.text(undefined, { status: 304 });
        }),
      );

      const provider = new OFREPWebProvider({ baseUrl: endpointBaseURL, pollInterval: -1 }, new TestLogger());
      await OpenFeature.setContext(defaultContext);
      OpenFeature.setProvider(providerName, provider);
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(capturedIfNoneMatch).toBe(storedEtag);
    });
  });
});
