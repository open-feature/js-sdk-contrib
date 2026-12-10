import type { ClientOptions, InitOptions } from '@growthbook/growthbook';
import { GrowthBookClient } from '@growthbook/growthbook';
import { GrowthbookProvider } from './growthbook-provider';
import type { Client } from '@openfeature/server-sdk';
import { OpenFeature } from '@openfeature/server-sdk';

jest.mock('@growthbook/growthbook');

const testFlagKey = 'flag-key';
const growthbookOptionsMock: ClientOptions = {
  apiHost: 'http://api.growthbook.io',
  clientKey: 'sdk-test-key',
  globalAttributes: {
    id: 1,
  },
};

const initOptionsMock: InitOptions = {
  timeout: 5000,
};

describe('GrowthbookProvider', () => {
  let gbProvider: GrowthbookProvider;
  let ofClient: Client;

  beforeAll(() => {
    gbProvider = new GrowthbookProvider(growthbookOptionsMock, initOptionsMock);
    OpenFeature.setProvider(gbProvider);
    ofClient = OpenFeature.getClient();
  });
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should be and instance of GrowthbookProvider', () => {
    expect(new GrowthbookProvider(growthbookOptionsMock, initOptionsMock)).toBeInstanceOf(GrowthbookProvider);
  });

  describe('constructor', () => {
    it('should set the growthbook options & initOptions correctly', () => {
      const provider = new GrowthbookProvider(growthbookOptionsMock, initOptionsMock);

      expect(provider['options']).toEqual(growthbookOptionsMock);
      expect(provider['_initOptions']).toEqual(initOptionsMock);
    });
  });

  describe('initialize', () => {
    const provider = new GrowthbookProvider(growthbookOptionsMock, initOptionsMock);

    it('should call growthbook initialize function with correct arguments', async () => {
      const evalContext = { serverIp: '10.1.1.1' };
      await provider.initialize({ serverIp: '10.1.1.1' });

      const options = {
        ...provider['options'],
        globalAttributes: { ...provider['options'].globalAttributes, ...evalContext },
      };

      expect(GrowthBookClient).toHaveBeenCalledWith(options);
      expect(provider['_client']?.init).toHaveBeenCalledWith(initOptionsMock);
    });
  });

  describe('resolveBooleanEvaluation', () => {
    it('handles correct return types for boolean variations', async () => {
      jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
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

      const res = await ofClient.getBooleanDetails(testFlagKey, false);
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
    it('handles correct return types for string variations', async () => {
      jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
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

      const res = await ofClient.getStringDetails(testFlagKey, '');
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
    it('handles correct return types for number variations', async () => {
      jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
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

      const res = await ofClient.getNumberDetails(testFlagKey, 1);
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
    it('handles correct return types for object variations', async () => {
      jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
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

      const res = await ofClient.getObjectDetails(testFlagKey, {});
      expect(res).toEqual({
        flagKey: testFlagKey,
        flagMetadata: { source: 'experiment', ruleId: 'test' },
        value: { test: true },
        reason: 'SPLIT',
        variant: 'treatment',
      });
    });
  });
  describe('evaluation context mapping', () => {
    it('passes targetingKey to GrowthBook as the id attribute', async () => {
      const evalFeature = jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
        value: true,
        source: 'defaultValue',
        on: true,
        off: false,
        ruleId: '',
      }));

      await ofClient.getBooleanDetails(testFlagKey, false, { targetingKey: 'user-123', country: 'US' });

      expect(evalFeature).toHaveBeenCalledWith(testFlagKey, {
        attributes: { id: 'user-123', targetingKey: 'user-123', country: 'US' },
      });
    });

    it('prefers an explicit id attribute over targetingKey', async () => {
      const evalFeature = jest.spyOn(GrowthBookClient.prototype, 'evalFeature').mockImplementation(() => ({
        value: true,
        source: 'defaultValue',
        on: true,
        off: false,
        ruleId: '',
      }));

      await ofClient.getBooleanDetails(testFlagKey, false, { targetingKey: 'ignored', id: 'explicit' });

      expect(evalFeature).toHaveBeenCalledWith(testFlagKey, {
        attributes: { id: 'explicit', targetingKey: 'ignored' },
      });
    });
  });
  describe('track', () => {
    it('forwards the event to GrowthBook with the mapped user context', async () => {
      const logEvent = jest.spyOn(GrowthBookClient.prototype, 'logEvent').mockImplementation(() => undefined);

      ofClient.track('purchase', { targetingKey: 'user-123', country: 'US' }, { value: 42 });

      expect(logEvent).toHaveBeenCalledWith(
        'purchase',
        { value: 42 },
        { attributes: { id: 'user-123', targetingKey: 'user-123', country: 'US' } },
      );
    });
  });
});
