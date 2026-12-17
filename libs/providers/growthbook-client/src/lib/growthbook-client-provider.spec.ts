import type { Context, InitOptions } from '@growthbook/growthbook';
import { GrowthBook } from '@growthbook/growthbook';
import { GrowthbookClientProvider } from './growthbook-client-provider';
import type { Client } from '@openfeature/web-sdk';
import { OpenFeature } from '@openfeature/web-sdk';

jest.mock('@growthbook/growthbook');

const testFlagKey = 'flag-key';
const growthbookContextMock: Context = {
  apiHost: 'http://api.growthbook.io',
  clientKey: 'sdk-test-key',
  attributes: {
    id: 1,
  },
};

const initOptionsMock: InitOptions = {
  timeout: 5000,
};

describe('GrowthbookClientProvider', () => {
  let gbProvider: GrowthbookClientProvider;
  let ofClient: Client;

  beforeAll(() => {
    gbProvider = new GrowthbookClientProvider(growthbookContextMock, initOptionsMock);
    OpenFeature.setProvider(gbProvider);
    ofClient = OpenFeature.getClient();
  });
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should be and instance of GrowthbookClientProvider', () => {
    expect(new GrowthbookClientProvider(growthbookContextMock, initOptionsMock)).toBeInstanceOf(
      GrowthbookClientProvider,
    );
  });

  describe('constructor', () => {
    it('should set the growthbook context & initOptions correctly', () => {
      const provider = new GrowthbookClientProvider(growthbookContextMock, initOptionsMock);

      expect(provider['context']).toEqual(growthbookContextMock);
      expect(provider['_initOptions']).toEqual(initOptionsMock);
    });
  });

  describe('initialize', () => {
    const provider = new GrowthbookClientProvider(growthbookContextMock);

    it('layers the global evaluation context over the constructor attributes', async () => {
      await provider.initialize({ deviceId: 5 });

      expect(provider['_client']?.setAttributes).toHaveBeenCalledWith({ id: 1, deviceId: 5 });
    });
  });

  describe('onContextChange', () => {
    it('keeps constructor attributes and drops keys absent from the new context', async () => {
      const provider = new GrowthbookClientProvider({
        ...growthbookContextMock,
        attributes: { deviceId: 'device-123', country: 'CA' },
      });
      await provider.initialize();

      await provider.onContextChange({ targetingKey: 'user-1', plan: 'pro' }, { targetingKey: 'user-2' });

      // Constructor attributes survive; `plan` (only in the old context) does not.
      expect(provider['_client']?.setAttributes).toHaveBeenLastCalledWith({
        deviceId: 'device-123',
        country: 'CA',
        targetingKey: 'user-2',
        id: 'user-2',
      });
    });

    it('lets the evaluation context override a constructor attribute of the same name', async () => {
      const provider = new GrowthbookClientProvider({
        ...growthbookContextMock,
        attributes: { country: 'CA' },
      });
      await provider.initialize();

      await provider.onContextChange({}, { targetingKey: 'user-2', country: 'US' });

      expect(provider['_client']?.setAttributes).toHaveBeenLastCalledWith({
        country: 'US',
        targetingKey: 'user-2',
        id: 'user-2',
      });
    });
  });

  describe('resolveBooleanEvaluation', () => {
    it('handles correct return types for boolean variations', () => {
      jest.spyOn(GrowthBook.prototype, 'evalFeature').mockImplementation(() => ({
        value: true,
        source: 'experiment',
        on: true,
        off: false,
        ruleId: 'test',
        experimentResult: {
          value: true,
          variationId: 1,
          key: 'treatment',
          inExperiment: true,
          hashAttribute: 'id',
          hashValue: 'abc',
          featureId: testFlagKey,
        },
      }));

      const res = ofClient.getBooleanDetails(testFlagKey, false);
      expect(res).toEqual({
        flagKey: testFlagKey,
        flagMetadata: { source: 'experiment', ruleId: 'test' },
        value: true,
        reason: 'SPLIT',
        variant: 'treatment',
      });
    });
  });

  describe('resolveStringEvaluation', () => {
    it('handles correct return types for string variations', () => {
      jest.spyOn(GrowthBook.prototype, 'evalFeature').mockImplementation(() => ({
        value: 'Experiment fearlessly, deliver confidently',
        source: 'experiment',
        on: true,
        off: false,
        ruleId: 'test',
        experimentResult: {
          value: 'Experiment fearlessly, deliver confidently',
          variationId: 1,
          key: 'treatment',
          inExperiment: true,
          hashAttribute: 'id',
          hashValue: 'abc',
          featureId: testFlagKey,
        },
      }));

      const res = ofClient.getStringDetails(testFlagKey, '');
      expect(res).toEqual({
        flagKey: testFlagKey,
        flagMetadata: { source: 'experiment', ruleId: 'test' },
        value: 'Experiment fearlessly, deliver confidently',
        reason: 'SPLIT',
        variant: 'treatment',
      });
    });
  });

  describe('resolveNumberEvaluation', () => {
    it('handles correct return types for number variations', () => {
      jest.spyOn(GrowthBook.prototype, 'evalFeature').mockImplementation(() => ({
        value: 12345,
        source: 'experiment',
        on: true,
        off: false,
        ruleId: 'test',
        experimentResult: {
          value: 12345,
          variationId: 1,
          key: 'treatment',
          inExperiment: true,
          hashAttribute: 'id',
          hashValue: 'abc',
          featureId: testFlagKey,
        },
      }));

      const res = ofClient.getNumberDetails(testFlagKey, 1);
      expect(res).toEqual({
        flagKey: testFlagKey,
        flagMetadata: { source: 'experiment', ruleId: 'test' },
        value: 12345,
        reason: 'SPLIT',
        variant: 'treatment',
      });
    });
  });

  describe('resolveObjectEvaluation', () => {
    it('handles correct return types for object variations', () => {
      jest.spyOn(GrowthBook.prototype, 'evalFeature').mockImplementation(() => ({
        value: { test: true },
        source: 'experiment',
        on: true,
        off: false,
        ruleId: 'test',
        experimentResult: {
          value: { test: true },
          variationId: 1,
          key: 'treatment',
          inExperiment: true,
          hashAttribute: 'id',
          hashValue: 'abc',
          featureId: testFlagKey,
        },
      }));

      const res = ofClient.getObjectDetails(testFlagKey, {});
      expect(res).toEqual({
        flagKey: testFlagKey,
        flagMetadata: { source: 'experiment', ruleId: 'test' },
        value: { test: true },
        reason: 'SPLIT',
        variant: 'treatment',
      });
    });
  });
  describe('track', () => {
    it('handles a rejected logEvent instead of leaking an unhandled rejection', async () => {
      jest.spyOn(GrowthBook.prototype, 'logEvent').mockRejectedValue(new Error('ingest down'));

      expect(() => ofClient.track('purchase', { value: 42 })).not.toThrow();

      // Flush microtasks so an unhandled rejection would surface and fail the run.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it('forwards the event to GrowthBook', () => {
      const logEvent = jest.spyOn(GrowthBook.prototype, 'logEvent').mockResolvedValue(undefined);

      // The web client's track takes (name, details): the context comes from
      // OpenFeature.setContext, which the provider mirrors onto the GrowthBook
      // client via onContextChange.
      ofClient.track('purchase', { value: 42 });

      expect(logEvent).toHaveBeenCalledWith('purchase', { value: 42 });
    });
  });
});
