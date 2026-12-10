import { ErrorCode, MapHookData, OpenFeature, ProviderStatus, ServerProviderEvents } from '@openfeature/server-sdk';
import { GoFeatureFlagProvider } from './go-feature-flag-provider';
import { DataCollectorHook, EnrichEvaluationContextHook } from './hook';
import { ExporterMetadata } from './model';
import fetchMock from 'jest-fetch-mock';
import * as fs from 'fs';
import * as path from 'path';
import { HTTP_HEADER_LAST_MODIFIED } from './helper/constants';
import { EvaluationType } from './model';
import {
  FlagConfigurationEndpointNotFoundException,
  ImpossibleToRetrieveConfigurationException,
  InvalidOptionsException,
} from './exception';

const DefaultEvaluationContext = {
  targetingKey: 'd45e303a-38c2-11ed-a261-0242ac120002',
  email: 'john.doe@gofeatureflag.org',
  firstname: 'john',
  lastname: 'doe',
  anonymous: false,
  professional: true,
  rate: 3.14,
  age: 30,
  company_info: {
    name: 'my_company',
    size: 120,
  },
  labels: ['pro', 'beta'],
};

describe('GoFeatureFlagProvider', () => {
  let testClientName = '';
  beforeEach(async () => {
    testClientName = expect.getState().currentTestName ?? 'my-test';
    await OpenFeature.close();
    jest.useFakeTimers();
    // Polling delays are jittered, so the tests below that advance by exactly one interval would
    // otherwise fire only about half the time. 0.5 is the midpoint of the jitter window and yields
    // the configured interval exactly.
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    fetchMock.enableMocks();
  });

  afterEach(async () => {
    testClientName = '';

    // Closed before the mocks are reset, and the order is what makes this file order-independent:
    // shutting a provider down flushes whatever its publisher still holds, so resetting first left
    // that POST recorded against the *next* test - which then saw a collector call it never made.
    await OpenFeature.close();

    jest.clearAllMocks();
    jest.restoreAllMocks();
    jest.useRealTimers();
    fetchMock.resetMocks();
  });

  describe('options hygiene', () => {
    it('should not rewrite the caller options object', () => {
      const callerOptions = { endpoint: 'https://gofeatureflag.org///' };

      new GoFeatureFlagProvider(callerOptions);

      // The endpoint was normalised through the caller's own reference, so a caller who built one
      // options object and constructed two providers from it saw their input silently rewritten.
      expect(callerOptions.endpoint).toBe('https://gofeatureflag.org///');
    });

    it('should still normalise the endpoint it uses', () => {
      const provider = new GoFeatureFlagProvider({ endpoint: 'https://gofeatureflag.org///' });

      // Copying without redirecting the downstream consumers would have left them on the
      // un-normalised endpoint - the old code got away with passing the caller's object because it
      // had already mutated it in place.
      expect((provider as unknown as { options: { endpoint: string } }).options.endpoint).toBe(
        'https://gofeatureflag.org',
      );
    });

    it('should build outbound URLs from the normalised endpoint', async () => {
      fetchMock.mockResponse(JSON.stringify({ flags: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({ endpoint: 'http://localhost:1031///' });
      await provider.initialize();

      // Copying the options without redirecting GoFeatureFlagApi, the evaluator and the publisher
      // onto the copy would leave them on the caller's un-normalised endpoint - the old code got
      // away with passing the caller's object only because it had mutated it in place first.
      expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:1031/v1/flag/configuration');

      await provider.onClose();
    });

    it('should normalise a trailing slash on dataCollectorBaseURL', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        dataCollectorBaseURL: 'https://collector.example.com///',
      });

      // Without this the collector URL would carry a doubled slash before /v1/data/collector.
      expect((provider as unknown as { options: { dataCollectorBaseURL: string } }).options.dataCollectorBaseURL).toBe(
        'https://collector.example.com',
      );
    });

    it('should reject a malformed dataCollectorBaseURL at construction', () => {
      // It replaces the whole base, so a malformed value would otherwise surface much later as a
      // failed flush rather than as a configuration error.
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataCollectorBaseURL: 'not-a-url',
          }),
      ).toThrow('dataCollectorBaseURL must be a valid URL (http or https)');
    });

    it('should not share the caller collections after construction', () => {
      const callerFlagList = ['flagA'];
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        evaluationFlagList: callerFlagList,
      });

      // The options spread is shallow, so without an explicit copy a caller who kept editing their
      // own objects would keep changing the provider's configuration after it was built.
      callerFlagList.push('flagB');

      const held = provider as unknown as {
        options: { headers: Record<string, string>; evaluationFlagList: string[] };
      };
      expect(held.options.evaluationFlagList).toEqual(['flagA']);
    });

    it('should accept a frozen options object', () => {
      const frozenOptions = Object.freeze({ endpoint: 'https://gofeatureflag.org/' });

      // In strict mode the write through the caller's reference threw, turning a normalisation
      // detail into a construction failure.
      expect(() => new GoFeatureFlagProvider(frozenOptions)).not.toThrow();
    });

    it('should let two providers share one options object', () => {
      const shared = { endpoint: 'https://gofeatureflag.org/' };

      const first = new GoFeatureFlagProvider(shared);
      const second = new GoFeatureFlagProvider(shared);

      const endpointOf = (p: GoFeatureFlagProvider) =>
        (p as unknown as { options: { endpoint: string } }).options.endpoint;
      expect(endpointOf(first)).toBe('https://gofeatureflag.org');
      expect(endpointOf(second)).toBe('https://gofeatureflag.org');
      expect(shared.endpoint).toBe('https://gofeatureflag.org/');
    });
  });

  describe('hook registration', () => {
    it('should register the enrichment hook ahead of the data collector hook', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        exporterMetadata: new ExporterMetadata().add('version', '1.0.0'),
      });

      // The SDK runs provider `before` stages in array order and `after`/`error`/`finally` in
      // reverse, so the reversed registration inverted every after-stage relative to the spec.
      expect(provider.hooks).toHaveLength(2);
      expect(provider.hooks[0]).toBeInstanceOf(EnrichEvaluationContextHook);
      expect(provider.hooks[1]).toBeInstanceOf(DataCollectorHook);
    });

    it('should register the enrichment hook when no exporterMetadata is configured', () => {
      const provider = new GoFeatureFlagProvider({ endpoint: 'https://gofeatureflag.org' });

      // The default configuration is the common one. Gating on `exporterMetadata` meant the
      // reserved `gofeatureflag` namespace was never attached there.
      expect(provider.hooks).toHaveLength(2);
      expect(provider.hooks[0]).toBeInstanceOf(EnrichEvaluationContextHook);
      expect(provider.hooks[1]).toBeInstanceOf(DataCollectorHook);
    });

    /** Drives the registered data collector hook and reports whether it published anything. */
    const collectorPublishesFor = async (disableDataCollection?: boolean): Promise<boolean> => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        disableDataCollection,
      });
      const internals = provider as unknown as {
        eventPublisher: { addEvent: (event: unknown) => void };
        evaluator: { isFlagTrackable: (flagKey: string) => boolean };
      };
      const addEvent = jest.spyOn(internals.eventPublisher, 'addEvent').mockImplementation(() => undefined);
      // Trackable on purpose, so the only thing that can suppress the event is the option.
      jest.spyOn(internals.evaluator, 'isFlagTrackable').mockReturnValue(true);

      await (provider.hooks[1] as DataCollectorHook).after(
        {
          flagKey: 'test-flag',
          defaultValue: false,
          context: { targetingKey: 'user-1' },
          flagValueType: 'boolean',
          clientMetadata: { providerMetadata: { name: 'test' } },
          providerMetadata: { name: 'test' },
          logger: console,
          hookData: new MapHookData(),
        },
        { flagKey: 'test-flag', value: true, variant: 'on', reason: 'TARGETING_MATCH', flagMetadata: {} },
      );

      return addEvent.mock.calls.length > 0;
    };

    it('should wire disableDataCollection into the data collector hook', async () => {
      // The hook honouring the option is worth nothing if the provider never passes it down.
      await expect(collectorPublishesFor(true)).resolves.toBe(false);
    });

    it('should still collect when disableDataCollection is not set', async () => {
      await expect(collectorPublishesFor(undefined)).resolves.toBe(true);
    });

    it('should still enrich the context when no exporterMetadata is configured', async () => {
      const provider = new GoFeatureFlagProvider({ endpoint: 'https://gofeatureflag.org' });
      const enrichmentHook = provider.hooks[0] as EnrichEvaluationContextHook;

      const enriched = await enrichmentHook.before({
        flagKey: 'test-flag',
        defaultValue: false,
        context: { targetingKey: 'user-1' },
        flagValueType: 'boolean',
        clientMetadata: { providerMetadata: { name: 'test' } },
        providerMetadata: { name: 'test' },
        logger: console,
        hookData: new MapHookData(),
      });

      // The reserved keys are what make the unconditional registration worth anything: with no
      // caller metadata the hook still has the SDK identity to contribute.
      expect(enriched['gofeatureflag']).toEqual({
        exporterMetadata: { provider: 'nodejs', openfeature: true },
      });
    });
  });

  describe('Constructor', () => {
    it('should validate metadata name', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        evaluationType: EvaluationType.Remote,
      });
      expect(provider.metadata.name).toBe('GO Feature Flag Provider');
    });

    it('should not derive the metadata name from the class name', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        evaluationType: EvaluationType.Remote,
      });
      expect(provider.metadata.name).not.toBe(GoFeatureFlagProvider.name);
    });

    it('should throw InvalidOptionsException when options is null', () => {
      expect(() => new GoFeatureFlagProvider(null as any)).toThrow(InvalidOptionsException);
      expect(() => new GoFeatureFlagProvider(null as any)).toThrow('No options provided');
    });

    it('should throw InvalidOptionsException when options is undefined', () => {
      expect(() => new GoFeatureFlagProvider(undefined as any)).toThrow(InvalidOptionsException);
      expect(() => new GoFeatureFlagProvider(undefined as any)).toThrow('No options provided');
    });

    it('should require an endpoint in remote mode', () => {
      // Previously exempted, so a missing endpoint was an invitation to OFREP_ENDPOINT rather than
      // a configuration error, and a malformed one surfaced late as the delegate's generic Error.
      expect(
        () =>
          new GoFeatureFlagProvider({
            evaluationType: EvaluationType.Remote,
          } as any),
      ).toThrow('endpoint is a mandatory field when initializing the provider');
    });

    it('should reject a malformed endpoint in remote mode', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'not-a-url',
            evaluationType: EvaluationType.Remote,
          }),
      ).toThrow('endpoint must be a valid URL (http or https)');
    });

    it('should ignore OFREP_ENDPOINT in remote mode', () => {
      process.env['OFREP_ENDPOINT'] = 'https://api.example.com';

      try {
        // The environment must not be able to supply what the caller did not. This test asserted
        // the opposite before - that construction succeeded on the strength of the env var alone.
        expect(
          () =>
            new GoFeatureFlagProvider({
              evaluationType: EvaluationType.Remote,
            } as any),
        ).toThrow('endpoint is a mandatory field when initializing the provider');
      } finally {
        delete process.env['OFREP_ENDPOINT'];
      }
    });

    it('should throw InvalidOptionsException when endpoint is null', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: null as any,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: null as any,
          }),
      ).toThrow('endpoint is a mandatory field when initializing the provider');
    });

    it('should throw InvalidOptionsException when endpoint is undefined', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: undefined as any,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: undefined as any,
          }),
      ).toThrow('endpoint is a mandatory field when initializing the provider');
    });

    it('should throw InvalidOptionsException when endpoint is empty string', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: '',
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: '',
          }),
      ).toThrow('endpoint is a mandatory field when initializing the provider');
    });

    it('should throw InvalidOptionsException when endpoint is whitespace only', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: '   ',
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: '   ',
          }),
      ).toThrow('endpoint is a mandatory field when initializing the provider');
    });

    it('should throw InvalidOptionsException when endpoint is not a valid URL', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'not-a-url',
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'not-a-url',
          }),
      ).toThrow('endpoint must be a valid URL (http or https)');
    });

    it('should throw InvalidOptionsException when endpoint is missing protocol', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'gofeatureflag.org',
          }),
      ).toThrow(InvalidOptionsException);
    });

    it('should throw InvalidOptionsException when endpoint has invalid protocol', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'ftp://gofeatureflag.org',
          }),
      ).toThrow(InvalidOptionsException);
    });

    it('should accept valid HTTP endpoint', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'http://gofeatureflag.org',
          }),
      ).not.toThrow();
    });

    it('should accept valid HTTPS endpoint', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
          }),
      ).not.toThrow();
    });

    it('should accept valid endpoint with path', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org/api/v1',
          }),
      ).not.toThrow();
    });

    it('should accept valid endpoint with port', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org:8080',
          }),
      ).not.toThrow();
    });

    it.each([
      ['zero', 0],
      ['negative', -1000],
    ])('should accept a %s flagChangePollingIntervalMs as opting out of polling', (_label, interval) => {
      // Zero or less is the supported way to switch polling off, not a misconfiguration, so it has
      // to construct. That it actually stops the polling is asserted in inprocess-evaluator.test.ts.
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            flagChangePollingIntervalMs: interval,
          }),
      ).not.toThrow();
    });

    it('should accept valid flagChangePollingIntervalMs', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            flagChangePollingIntervalMs: 30000,
          }),
      ).not.toThrow();
    });

    it('should throw InvalidOptionsException when timeout is zero', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            timeout: 0,
          }),
      ).toThrow(InvalidOptionsException);
    });

    it('should throw InvalidOptionsException when timeout is negative', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            timeout: -5000,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            timeout: -5000,
          }),
      ).toThrow('timeout must be greater than zero');
    });

    it('should throw InvalidOptionsException when dataFlushInterval is zero', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataFlushInterval: 0,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataFlushInterval: 0,
          }),
      ).toThrow('dataFlushInterval must be greater than zero');
    });

    it('should throw InvalidOptionsException when dataFlushInterval is negative', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataFlushInterval: -1000,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataFlushInterval: -1000,
          }),
      ).toThrow('dataFlushInterval must be greater than zero');
    });

    it('should accept valid dataFlushInterval', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            dataFlushInterval: 1000,
          }),
      ).not.toThrow();
    });

    it('should throw InvalidOptionsException when maxPendingEvents is zero', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: 0,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: 0,
          }),
      ).toThrow('maxPendingEvents must be a finite number greater than zero');
    });

    it('should throw InvalidOptionsException when maxPendingEvents is negative', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: -100,
          }),
      ).toThrow(InvalidOptionsException);
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: -100,
          }),
      ).toThrow('maxPendingEvents must be a finite number greater than zero');
    });

    it.each([
      ['Infinity', Number.POSITIVE_INFINITY],
      ['-Infinity', Number.NEGATIVE_INFINITY],
      ['NaN', Number.NaN],
    ])('should throw InvalidOptionsException when maxPendingEvents is %s', (_label, value) => {
      // Infinity is the one that matters: it is greater than zero, so a bare sign check let it
      // through and the buffer cap became Infinity - never trimming, which is exactly the
      // unbounded growth during a collector outage the cap was added to stop.
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: value,
          }),
      ).toThrow(InvalidOptionsException);
    });

    it('should accept valid maxPendingEvents', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            maxPendingEvents: 10000,
          }),
      ).not.toThrow();
    });

    it('should accept provider with all optional fields set to valid values', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
            evaluationType: EvaluationType.InProcess,
            timeout: 15000,
            flagChangePollingIntervalMs: 60000,
            dataFlushInterval: 2000,
            maxPendingEvents: 5000,
            disableDataCollection: true,
            apiKey: 'test-api-key',
          }),
      ).not.toThrow();
    });

    it('should accept provider with minimal required options', () => {
      expect(
        () =>
          new GoFeatureFlagProvider({
            endpoint: 'https://gofeatureflag.org',
          }),
      ).not.toThrow();
    });
  });

  describe('Basic Provider Functionality', () => {
    it('should handle track method calls', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        evaluationType: EvaluationType.Remote,
      });

      expect(() => {
        provider.track('test-event', { targetingKey: 'test-user' });
      }).not.toThrow();
    });

    it('should handle evaluation context with various data types', () => {
      const provider = new GoFeatureFlagProvider({
        endpoint: 'https://gofeatureflag.org',
        evaluationType: EvaluationType.Remote,
      });

      const complexContext = {
        targetingKey: 'user123',
        stringValue: 'test',
        numberValue: 42,
        booleanValue: true,
        objectValue: { key: 'value' },
        arrayValue: [1, 2, 3],
      };

      expect(() => {
        provider.track('test-event', complexContext);
      }).not.toThrow();
    });
  });

  describe('Remote Evaluation', () => {
    it('should evaluate a string flag with remote evaluation', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: 'CC0000',
          key: 'string_key',
          reason: 'TARGETING_MATCH',
          variant: 'color1',
          metadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getStringDetails('string_key', 'default', DefaultEvaluationContext);

      const want = {
        value: 'CC0000',
        reason: 'TARGETING_MATCH',
        flagKey: 'string_key',
        variant: 'color1',
        flagMetadata: {
          team: 'ecommerce',
          businessPurpose: 'experiment',
        },
      };
      expect(result).toEqual(want);
    });

    it('should evaluate a boolean flag with remote evaluation', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: true,
          key: 'bool_key',
          reason: 'STATIC',
          variant: 'enabled',
          metadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getBooleanDetails('bool_key', false, DefaultEvaluationContext);

      const want = {
        value: true,
        reason: 'STATIC',
        flagKey: 'bool_key',
        variant: 'enabled',
        flagMetadata: {
          team: 'ecommerce',
          businessPurpose: 'experiment',
        },
      };
      expect(result).toEqual(want);
    });

    it('should evaluate a double flag with remote evaluation', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: 1.4,
          key: 'double_key',
          reason: 'STATIC',
          variant: 'value1',
          metadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('double_key', 1.11, DefaultEvaluationContext);

      const want = {
        value: 1.4,
        reason: 'STATIC',
        flagKey: 'double_key',
        variant: 'value1',
        flagMetadata: {
          team: 'ecommerce',
          businessPurpose: 'experiment',
        },
      };
      expect(result).toEqual(want);
    });

    it('should evaluate an int flag with remote evaluation', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: 1,
          key: 'int_key',
          reason: 'STATIC',
          variant: 'value2',
          metadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('int_key', 1, DefaultEvaluationContext);

      const want = {
        value: 1,
        reason: 'STATIC',
        flagKey: 'int_key',
        variant: 'value2',
        flagMetadata: {
          team: 'ecommerce',
          businessPurpose: 'experiment',
        },
      };
      expect(result).toEqual(want);
    });

    it('should evaluate an object flag with remote evaluation', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: {
            name: 'gofeatureflag',
            size: 150,
          },
          key: 'object_key',
          reason: 'STATIC',
          variant: 'value3',
          metadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getObjectDetails(
        'object_key',
        {
          name: 'my_company',
          size: 120,
        },
        DefaultEvaluationContext,
      );

      const want = {
        value: {
          name: 'gofeatureflag',
          size: 150,
        },
        reason: 'STATIC',
        flagKey: 'object_key',
        variant: 'value3',
        flagMetadata: {
          team: 'ecommerce',
          businessPurpose: 'experiment',
        },
      };
      expect(result).toEqual(want);
    });

    it('should error if flag is not found', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          key: 'not_found_key',
          errorCode: ErrorCode.FLAG_NOT_FOUND,
          errorMessage: 'flag not found',
          flagMetadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('not_found_key', 1, DefaultEvaluationContext);

      const want = {
        value: 1,
        reason: 'ERROR',
        errorCode: ErrorCode.FLAG_NOT_FOUND,
        errorMessage: 'Flag was not found',
        flagKey: 'not_found_key',
        flagMetadata: {},
      };
      expect(result).toEqual(want);
    });

    it('should error if flag type mismatch', async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          key: 'type_mismatch_key',
          errorCode: ErrorCode.TYPE_MISMATCH,
          errorMessage: 'type mismatch',
          flagMetadata: {
            team: 'ecommerce',
            businessPurpose: 'experiment',
          },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        },
      );

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('type_mismatch_key', 1, DefaultEvaluationContext);

      const want = {
        value: 1,
        reason: 'ERROR',
        errorCode: ErrorCode.TYPE_MISMATCH,
        errorMessage: 'Flag is not of expected type',
        flagKey: 'type_mismatch_key',
        flagMetadata: {},
      };
      expect(result).toEqual(want);
    });
  });

  describe('InProcess Evaluation', () => {
    it('should evaluate a string flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getStringDetails('string_key', 'default', DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'string_key',
        value: 'CC0000',
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should evaluate a boolean flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getBooleanDetails('bool_targeting_match', false, DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'bool_targeting_match',
        value: true,
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should evaluate an int flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('integer_key', 1, DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'integer_key',
        value: 100,
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should evaluate a double flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getNumberDetails('double_key', 1, DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'double_key',
        value: 100.25,
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should evaluate an object flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getObjectDetails(
        'object_key',
        {
          default: true,
        },
        DefaultEvaluationContext,
      );
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'object_key',
        value: {
          test: 'test1',
          test2: false,
          test3: 123.3,
          test4: 1,
        },
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should evaluate an array flag with inprocess evaluation', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getObjectDetails('list_key', ['default', 'true'], DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'list_key',
        value: ['true'],
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'True',
      };
      expect(result).toEqual(want);
    });

    it('should error FLAG_NOT_FOUND when flag is not found', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getObjectDetails('flag_not_found', ['default', 'true'], DefaultEvaluationContext);
      const want = {
        reason: 'ERROR',
        flagKey: 'flag_not_found',
        value: ['default', 'true'],
        errorCode: ErrorCode.FLAG_NOT_FOUND,
        // eslint-disable-next-line quotes
        errorMessage: "Flag with key 'flag_not_found' not found",
        flagMetadata: {},
      };
      expect(result).toEqual(want);
    });

    it('Should error if we expect a boolean and got another type', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getStringDetails('double_key', 'default', DefaultEvaluationContext);
      const want = {
        reason: 'ERROR',
        flagKey: 'double_key',
        value: 'default',
        errorCode: ErrorCode.TYPE_MISMATCH,
        errorMessage: 'Flag double_key had unexpected type, expected string.',
        flagMetadata: {},
      };
      expect(result).toEqual(want);
    });

    describe('remote fallback', () => {
      /** A context nested deeper than the engine accepts, so that the engine answers PARSE_ERROR. */
      const contextTooDeepForTheEngine = () => {
        let deeplyNested: Record<string, unknown> = { leaf: true };
        for (let level = 0; level < 200; level++) {
          deeplyNested = { child: deeplyNested };
        }
        return { ...DefaultEvaluationContext, deep: deeplyNested } as typeof DefaultEvaluationContext;
      };

      const ofrepCalls = () =>
        fetchMock.mock.calls.filter(([input]) => {
          const url = typeof input === 'string' ? input : (input as Request).url;
          return url.includes('/ofrep/');
        });

      it('should answer an engine failure from the relay proxy by default', async () => {
        fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
        fetchMock.mockResponseOnce(
          JSON.stringify({
            key: 'string_key',
            value: 'from the relay proxy',
            reason: 'TARGETING_MATCH',
            variant: 'remote',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

        const provider = new GoFeatureFlagProvider({
          endpoint: 'http://localhost:1031',
          disableDataCollection: true,
        });

        await OpenFeature.setProviderAndWait(testClientName, provider);
        const client = OpenFeature.getClient(testClientName);
        const result = await client.getStringDetails('string_key', 'default', contextTooDeepForTheEngine());

        expect(result.value).toBe('from the relay proxy');
        expect(result.errorCode).toBeUndefined();
        expect(ofrepCalls()).toHaveLength(1);
      });

      it('should return the default value and the engine error when disableRemoteFallback is set', async () => {
        fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

        const provider = new GoFeatureFlagProvider({
          endpoint: 'http://localhost:1031',
          disableDataCollection: true,
          disableRemoteFallback: true,
        });

        await OpenFeature.setProviderAndWait(testClientName, provider);
        const client = OpenFeature.getClient(testClientName);
        const result = await client.getStringDetails('string_key', 'default', contextTooDeepForTheEngine());

        expect(result.value).toBe('default');
        expect(result.reason).toBe('ERROR');
        expect(result.errorCode).toBe(ErrorCode.PARSE_ERROR);
        expect(ofrepCalls()).toHaveLength(0);
      });
    });

    it('Should use boolean default value if the flag is disabled', async () => {
      fetchMock.mockResponseOnce(getConfigurationEndpointResult(), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const result = await client.getBooleanDetails('disabled_bool', false, DefaultEvaluationContext);
      const want = {
        reason: 'DISABLED',
        flagKey: 'disabled_bool',
        value: false,
        flagMetadata: {
          description: 'this is a test',
          pr_link: 'https://github.com/thomaspoignant/go-feature-flag/pull/916',
        },
        variant: 'SdkDefault',
      };
      expect(result).toEqual(want);
    });

    it('Should emit configuration change event, if config has changed', async () => {
      jest.useRealTimers();
      fetchMock.mockResponses(
        [
          getConfigurationEndpointResult(),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ],
        [
          getConfigurationEndpointResult('change-config-before'),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ],
      );
      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 100,
      });

      let configChangedCount = 0;
      provider.events.addHandler(ServerProviderEvents.ConfigurationChanged, () => {
        configChangedCount++;
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      await new Promise((resolve) => setTimeout(resolve, 180));

      expect(configChangedCount).toBeGreaterThan(0);
    });

    it('Should change evaluation details if config has changed', async () => {
      jest.useRealTimers();
      let callCount = 0;
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        callCount++;
        if (callCount <= 1) {
          return {
            body: getConfigurationEndpointResult('change-config-before'),
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              ETag: '"1234567890"',
              [HTTP_HEADER_LAST_MODIFIED]: '2021-01-01T00:00:00Z',
            },
          };
        } else {
          return {
            body: getConfigurationEndpointResult('change-config-after'),
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              ETag: '"2345678910"',
              [HTTP_HEADER_LAST_MODIFIED]: '2021-01-02T00:00:00Z',
            },
          };
        }
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 150,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);
      const res1 = await client.getBooleanDetails('TEST', false, DefaultEvaluationContext);
      expect(res1.value).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const res2 = await client.getBooleanDetails('TEST', false, DefaultEvaluationContext);
      expect(res2.value).toBe(true);
      expect(res1).not.toEqual(res2);
    });

    it('Should error if flag configuration endpoint return a 404', async () => {
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: '{}',
          status: 404,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 100,
      });
      try {
        await OpenFeature.setProviderAndWait(testClientName, provider);
        expect(true).toBe(false); // if we reach this line, the test should fail
      } catch (error) {
        expect(error).toBeInstanceOf(FlagConfigurationEndpointNotFoundException);
      }
    });

    it.each([401, 403])('Should become PROVIDER_FATAL if flag configuration endpoint returns a %i', async (status) => {
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: '{}',
          status,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 100,
      });

      // Rejected credentials are terminal: the SDK only reaches FATAL when the rejection carries
      // the PROVIDER_FATAL code, and only in FATAL does it stop letting evaluations through.
      await expect(OpenFeature.setProviderAndWait(testClientName, provider)).rejects.toMatchObject({
        code: ErrorCode.PROVIDER_FATAL,
      });
      expect(OpenFeature.getClient(testClientName).providerStatus).toBe(ProviderStatus.FATAL);
    });

    it('Should stay recoverable if flag configuration endpoint returns a 500', async () => {
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: '{}',
          status: 500,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 100,
      });

      // Anything that is not an authentication failure must leave the provider able to recover
      // unattended once the relay proxy is reachable again.
      await expect(OpenFeature.setProviderAndWait(testClientName, provider)).rejects.toBeInstanceOf(
        ImpossibleToRetrieveConfigurationException,
      );
      expect(OpenFeature.getClient(testClientName).providerStatus).toBe(ProviderStatus.ERROR);
    });

    it('Should apply a scheduled rollout step', async () => {
      jest.useRealTimers();
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        const res = getConfigurationEndpointResult('scheduled-rollout');
        return {
          body: res,
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 150,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);

      const got = await client.getBooleanDetails('my-flag', false, DefaultEvaluationContext);
      const want = {
        reason: 'TARGETING_MATCH',
        flagKey: 'my-flag',
        flagMetadata: {
          defaultValue: false,
          description: 'this is a test flag',
        },
        value: true,
        variant: 'enabled',
      };
      expect(got).toEqual(want);
    });

    it('Should not apply a scheduled rollout in the future', async () => {
      jest.setSystemTime(new Date('2021-01-01T01:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: getConfigurationEndpointResult('scheduled-rollout'),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        flagChangePollingIntervalMs: 100,
      });

      await OpenFeature.setProviderAndWait(testClientName, provider);
      const client = OpenFeature.getClient(testClientName);

      const got = await client.getBooleanDetails('my-flag-scheduled-in-future', false, DefaultEvaluationContext);
      const want = {
        reason: 'STATIC',
        flagKey: 'my-flag-scheduled-in-future',
        flagMetadata: {
          defaultValue: false,
          description: 'this is a test flag',
        },
        value: false,
        variant: 'disabled',
      };
      expect(got).toEqual(want);
    });
  });

  describe('Track method', () => {
    it('should not send tracking events when data collection is disabled', async () => {
      jest.setSystemTime(new Date('2021-01-01T00:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/data\/collector/, async () => {
        return {
          body: JSON.stringify({}),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
        dataFlushInterval: 100,
        maxPendingEvents: 1,
        disableDataCollection: true,
      });

      await OpenFeature.setProviderAndWait('track-events-data-collection-disabled', provider);
      const client = OpenFeature.getClient('track-events-data-collection-disabled');

      client.track('testEvent', { targetingKey: 'testTargetingKey' }, { metric: 42 });

      jest.advanceTimersByTime(100);

      const trackingEventsSent = fetchMock.mock.calls.filter(
        (call) => call[0] === 'http://localhost:1031/v1/data/collector',
      );

      // The option was declared and documented but never read, so a caller who disabled collection
      // - for a privacy requirement, or because they run no collector - still posted every event.
      expect(trackingEventsSent).toHaveLength(0);
    });

    it('should track events with context and details', async () => {
      jest.setSystemTime(new Date('2021-01-01T00:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/data\/collector/, async () => {
        return {
          body: JSON.stringify({}),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
        dataFlushInterval: 100,
        maxPendingEvents: 1,
      });

      await OpenFeature.setProviderAndWait('track-events-with-context-and-details', provider);
      const client = OpenFeature.getClient('track-events-with-context-and-details');

      client.track(
        'testEvent',
        {
          targetingKey: 'testTargetingKey',
          email: 'test@example.com',
        },
        {
          test: 'testValue',
          metric: 42,
        },
      );

      jest.advanceTimersByTime(100);

      const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
      expect(lastCall).toBeDefined();
      expect(lastCall[0]).toBe('http://localhost:1031/v1/data/collector');

      const want = {
        meta: { provider: 'nodejs', openfeature: true },
        events: [
          {
            kind: 'tracking',
            userKey: 'testTargetingKey',
            contextKind: 'user',
            key: 'testEvent',
            trackingEventDetails: {
              test: 'testValue',
              metric: 42,
            },
            creationDate: 1609459200,
            evaluationContext: {
              targetingKey: 'testTargetingKey',
              email: 'test@example.com',
            },
          },
        ],
      };
      expect(lastCall[1]?.body).toBeDefined();
      expect(JSON.parse(lastCall[1]?.body as string)).toEqual(want);
    });

    it('should track events without context', async () => {
      jest.setSystemTime(new Date('2021-01-01T00:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/data\/collector/, async () => {
        return {
          body: getConfigurationEndpointResult(),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: JSON.stringify({ flags: {} }),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        dataFlushInterval: 100,
        maxPendingEvents: 1,
      });

      await OpenFeature.setProviderAndWait('track-events-without-context', provider);
      const client = OpenFeature.getClient('track-events-without-context');

      client.track('testEventWithoutContext');

      jest.advanceTimersByTime(110);

      const want = {
        meta: { provider: 'nodejs', openfeature: true },
        events: [
          {
            kind: 'tracking',
            userKey: 'undefined-targetingKey',
            contextKind: 'user',
            key: 'testEventWithoutContext',
            trackingEventDetails: {},
            creationDate: 1609459200,
            evaluationContext: {},
          },
        ],
      };

      // Find the last call to /v1/data/collector
      const dataCollectorCalls = fetchMock.mock.calls.filter(
        (call) => call[0] === 'http://localhost:1031/v1/data/collector',
      );
      const lastDataCollectorCall = dataCollectorCalls[dataCollectorCalls.length - 1];
      expect(lastDataCollectorCall).toBeDefined();
      expect(lastDataCollectorCall[0]).toBe('http://localhost:1031/v1/data/collector');
      expect(lastDataCollectorCall[1]?.body).toBeDefined();
      expect(JSON.parse(lastDataCollectorCall[1]?.body as string)).toEqual(want);
    });

    it('should track events without tracking details', async () => {
      jest.setSystemTime(new Date('2021-01-01T00:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/data\/collector/, async () => {
        return {
          body: JSON.stringify({}),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/flag\/configuration/, async () => {
        return {
          body: JSON.stringify({ flags: {} }),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        dataFlushInterval: 100,
        maxPendingEvents: 1,
      });

      await OpenFeature.setProviderAndWait('track-events-without-tracking-details', provider);
      const client = OpenFeature.getClient('track-events-without-tracking-details');

      client.track('testEventNoDetails', {
        targetingKey: 'testTargetingKey',
        userId: '123',
      });

      jest.advanceTimersByTime(150);

      const want = {
        meta: { provider: 'nodejs', openfeature: true },
        events: [
          {
            kind: 'tracking',
            userKey: 'testTargetingKey',
            key: 'testEventNoDetails',
            trackingEventDetails: {},
            evaluationContext: {
              targetingKey: 'testTargetingKey',
              userId: '123',
            },
            creationDate: 1609459200,
            contextKind: 'user',
          },
        ],
      };

      // Find the last call to /v1/data/collector
      const dataCollectorCalls = fetchMock.mock.calls.filter(
        (call) => call[0] === 'http://localhost:1031/v1/data/collector',
      );
      const lastDataCollectorCall = dataCollectorCalls[dataCollectorCalls.length - 1];
      expect(lastDataCollectorCall).toBeDefined();
      expect(lastDataCollectorCall[0]).toBe('http://localhost:1031/v1/data/collector');
      expect(lastDataCollectorCall[1]?.body).toBeDefined();
      expect(JSON.parse(lastDataCollectorCall[1]?.body as string)).toEqual(want);
    });

    it('should track multiple events', async () => {
      jest.setSystemTime(new Date('2021-01-01T00:00:00Z'));
      fetchMock.mockIf(/^http:\/\/localhost:1031\/v1\/data\/collector/, async () => {
        return {
          body: JSON.stringify({}),
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        };
      });

      const provider = new GoFeatureFlagProvider({
        endpoint: 'http://localhost:1031',
        evaluationType: EvaluationType.Remote,
        dataFlushInterval: 100,
        maxPendingEvents: 3,
      });

      await OpenFeature.setProviderAndWait('track-events-with-context-and-details', provider);
      const client = OpenFeature.getClient('track-events-with-context-and-details');

      client.track(
        'testEvent',
        {
          targetingKey: 'testTargetingKey',
          email: 'test@example.com',
        },
        {
          test: 'testValue',
          metric: 42,
        },
      );
      client.track(
        'testEvent',
        {
          targetingKey: 'testTargetingKey',
          email: 'test2@example.com',
        },
        {
          test: 'testValue',
          metric: 43,
        },
      );
      client.track(
        'testEvent',
        {
          targetingKey: 'testTargetingKey3',
          email: 'test3@example.com',
        },
        {
          test: 'testValue',
          metric: 44,
        },
      );

      jest.advanceTimersByTime(100);

      const want = {
        meta: { provider: 'nodejs', openfeature: true },
        events: [
          {
            kind: 'tracking',
            userKey: 'testTargetingKey',
            contextKind: 'user',
            key: 'testEvent',
            trackingEventDetails: {
              test: 'testValue',
              metric: 42,
            },
            creationDate: 1609459200,
            evaluationContext: {
              targetingKey: 'testTargetingKey',
              email: 'test@example.com',
            },
          },
          {
            kind: 'tracking',
            userKey: 'testTargetingKey',
            contextKind: 'user',
            key: 'testEvent',
            trackingEventDetails: {
              test: 'testValue',
              metric: 43,
            },
            creationDate: 1609459200,
            evaluationContext: {
              targetingKey: 'testTargetingKey',
              email: 'test2@example.com',
            },
          },
          {
            kind: 'tracking',
            userKey: 'testTargetingKey3',
            contextKind: 'user',
            key: 'testEvent',
            trackingEventDetails: {
              test: 'testValue',
              metric: 44,
            },
            creationDate: 1609459200,
            evaluationContext: {
              targetingKey: 'testTargetingKey3',
              email: 'test3@example.com',
            },
          },
        ],
      };

      const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
      expect(lastCall).toBeDefined();
      expect(lastCall[0]).toBe('http://localhost:1031/v1/data/collector');
      expect(lastCall[1]?.body).toBeDefined();
      expect(JSON.parse(lastCall[1]?.body as string)).toEqual(want);
    });
  });
});

function getConfigurationEndpointResult(mode = 'default'): string {
  const filePath = path.resolve(__dirname, 'testdata', 'flag-configuration', mode + '.json');
  const fileContent = fs.readFileSync(filePath, 'utf-8');
  return JSON.stringify(JSON.parse(fileContent));
}
