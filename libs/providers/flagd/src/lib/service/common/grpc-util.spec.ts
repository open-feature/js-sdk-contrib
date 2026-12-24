import {
  buildClientOptions,
  buildRetryPolicy,
  createFatalStatusCodesSet,
  getChannelCredentials,
  handleFatalStatusCodeError,
  isFatalStatusCodeError,
} from './grpc-util';
import type { ChannelCredentials, ServiceError } from '@grpc/grpc-js';
import { credentials, status } from '@grpc/grpc-js';

import type { Config } from '../../configuration';
import type { Logger } from '@openfeature/server-sdk';

const createMockLogger = (): Logger => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
});

describe('getChannelCredentials', () => {
  const config: Config = {
    host: 'localhost',
    port: 8013,
    tls: false,
    deadlineMs: 500,
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses supplied credentials before TLS options', () => {
    const channelCredentials = {} as ChannelCredentials;
    const createInsecureSpy = jest.spyOn(credentials, 'createInsecure');

    expect(getChannelCredentials({ ...config, channelCredentials })).toBe(channelCredentials);
    expect(createInsecureSpy).not.toHaveBeenCalled();
  });

  it('uses the existing credential construction when credentials are absent', () => {
    const channelCredentials = {} as ChannelCredentials;
    jest.spyOn(credentials, 'createInsecure').mockReturnValue(channelCredentials);

    expect(getChannelCredentials(config)).toBe(channelCredentials);
  });
});

describe('buildClientOptions', () => {
  const baseConfig: Config = {
    host: 'localhost',
    port: 8013,
    tls: false,
    deadlineMs: 500,
    socketPath: '',
    retryBackoffMs: 100,
    retryBackoffMaxMs: 200,
  };

  it('should only return retry policy when no relevant options are set', () => {
    expect(Object.keys(buildClientOptions(baseConfig)).length).toBe(1);
    expect(Object.keys(buildClientOptions(baseConfig))).toEqual(['grpc.service_config']);
  });

  it.each([
    {
      configKey: 'defaultAuthority',
      value: 'test-authority',
      grpcKey: 'grpc.default_authority',
      expected: 'test-authority',
    },
    { configKey: 'keepAliveTime', value: 10000, grpcKey: 'grpc.keepalive_time_ms', expected: 10000 },
  ])('should include $configKey when set to valid value', ({ configKey, value, grpcKey, expected }) => {
    const config = { ...baseConfig, [configKey]: value };
    expect(buildClientOptions(config)).toMatchObject({ [grpcKey]: expected });
  });

  it.each([
    { configKey: 'keepAliveTime', value: 0, description: 'zero' },
    { configKey: 'keepAliveTime', value: -1, description: 'negative' },
  ])('should exclude $configKey when $description', ({ configKey, value }) => {
    const config = { ...baseConfig, [configKey]: value };
    expect(Object.keys(buildClientOptions(config))).not.toContain('grpc.keepalive_time_ms');
  });

  it('should combine multiple options', () => {
    const config: Config = { ...baseConfig, defaultAuthority: 'my-authority', keepAliveTime: 5000 };
    expect(buildClientOptions(config)).toEqual({
      'grpc.default_authority': 'my-authority',
      'grpc.keepalive_time_ms': 5000,
      'grpc.service_config': buildRetryPolicy(
        ['flagd.evaluation.v1.Service', 'flagd.evaluation.v2.Service', 'flagd.sync.v1.FlagSyncService'],
        100,
        200,
      ),
    });
  });

  describe('grpcClientOptions', () => {
    const defaultServiceConfig = buildRetryPolicy(
      ['flagd.evaluation.v1.Service', 'flagd.evaluation.v2.Service', 'flagd.sync.v1.FlagSyncService'],
      100,
      200,
    );

    it('should pass through grpc.service_config_disable_resolution', () => {
      const config: Config = { ...baseConfig, grpcClientOptions: { 'grpc.service_config_disable_resolution': 1 } };
      expect(buildClientOptions(config)).toEqual({
        'grpc.service_config': defaultServiceConfig,
        'grpc.service_config_disable_resolution': 1,
      });
    });

    it('should pass through arbitrary options', () => {
      const config: Config = { ...baseConfig, grpcClientOptions: { 'grpc.max_receive_message_length': 1024 } };
      expect(buildClientOptions(config)).toMatchObject({ 'grpc.max_receive_message_length': 1024 });
    });

    it('should leave options unchanged when empty', () => {
      expect(buildClientOptions({ ...baseConfig, grpcClientOptions: {} })).toEqual(buildClientOptions(baseConfig));
    });

    it('should take precedence over options derived from other config', () => {
      const config: Config = {
        ...baseConfig,
        defaultAuthority: 'from-config',
        keepAliveTime: 5000,
        grpcClientOptions: { 'grpc.default_authority': 'from-grpc-options', 'grpc.keepalive_time_ms': 1000 },
      };
      expect(buildClientOptions(config)).toMatchObject({
        'grpc.default_authority': 'from-grpc-options',
        'grpc.keepalive_time_ms': 1000,
      });
    });

    it('should allow overriding the default grpc.service_config', () => {
      const config: Config = { ...baseConfig, grpcClientOptions: { 'grpc.service_config': '{}' } };
      expect(buildClientOptions(config)['grpc.service_config']).toBe('{}');
    });

    it('should ignore undefined values and keep the default grpc.service_config', () => {
      const config: Config = {
        ...baseConfig,
        grpcClientOptions: { 'grpc.service_config': undefined, 'grpc.max_receive_message_length': undefined },
      };
      expect(buildClientOptions(config)).toEqual(buildClientOptions(baseConfig));
    });

    it('should not mutate the supplied options', () => {
      const grpcClientOptions = { 'grpc.service_config_disable_resolution': 1 };
      buildClientOptions({ ...baseConfig, grpcClientOptions });
      expect(grpcClientOptions).toEqual({ 'grpc.service_config_disable_resolution': 1 });
    });
  });
});

describe('buildRetryPolicy', () => {
  it('should create a single methodConfig with multiple services sharing one retryPolicy', () => {
    const result = JSON.parse(buildRetryPolicy(['service.A', 'service.B'], 2000, 60000));

    expect(result.methodConfig).toHaveLength(1);
    expect(result.methodConfig[0]).toEqual({
      name: [{ service: 'service.A' }, { service: 'service.B' }],
      retryPolicy: {
        maxAttempts: 4,
        initialBackoff: '2.000s',
        maxBackoff: '60.000s',
        backoffMultiplier: 2,
        retryableStatusCodes: ['UNAVAILABLE', 'UNKNOWN'],
      },
    });
  });

  it('should preserve millisecond precision in backoff durations', () => {
    const result = JSON.parse(buildRetryPolicy(['service.A'], 4, 1500));

    expect(result.methodConfig[0].retryPolicy.initialBackoff).toBe('0.004s');
    expect(result.methodConfig[0].retryPolicy.maxBackoff).toBe('1.500s');
  });
});

describe('createFatalStatusCodesSet', () => {
  it('should return empty set when no codes provided', () => {
    const result = createFatalStatusCodesSet();
    expect(result.size).toBe(0);
  });

  it('should convert valid status code strings to numbers', () => {
    const result = createFatalStatusCodesSet(['UNAVAILABLE', 'UNAUTHENTICATED']);
    expect(result.has(status.UNAVAILABLE)).toBe(true);
    expect(result.has(status.UNAUTHENTICATED)).toBe(true);
  });

  it('should warn about invalid status codes', () => {
    const logger = createMockLogger();
    createFatalStatusCodesSet(['INVALID_CODE'], logger);
    expect(logger.warn).toHaveBeenCalledWith('Unknown gRPC status code: "INVALID_CODE"');
  });
});

describe('isFatalStatusCodeError', () => {
  it('should return true when error code is in fatal codes and not initialized', () => {
    const error = { code: status.UNAUTHENTICATED } as ServiceError;
    const fatalCodes = new Set([status.UNAUTHENTICATED]);

    const result = isFatalStatusCodeError(error, false, fatalCodes);
    expect(result).toBe(true);
  });

  it('should return false when error code is in fatal codes but already initialized', () => {
    const error = { code: status.UNAUTHENTICATED } as ServiceError;
    const fatalCodes = new Set([status.UNAUTHENTICATED]);

    const result = isFatalStatusCodeError(error, true, fatalCodes);
    expect(result).toBe(false);
  });

  it('should return false when error code is not in fatal codes', () => {
    const error = { code: status.UNAVAILABLE } as ServiceError;
    const fatalCodes = new Set([status.UNAUTHENTICATED]);

    const result = isFatalStatusCodeError(error, false, fatalCodes);
    expect(result).toBe(false);
  });

  it('should return false when error has no code', () => {
    const error = new Error('test error');
    const fatalCodes = new Set([status.UNAUTHENTICATED]);

    const result = isFatalStatusCodeError(error, false, fatalCodes);
    expect(result).toBe(false);
  });
});

describe('handleFatalStatusCodeError', () => {
  it('should log error and call callbacks', () => {
    const error = { code: status.UNAUTHENTICATED, message: 'auth failed' } as ServiceError;
    const logger = createMockLogger();
    const disconnectCallback = jest.fn();
    const rejectConnect = jest.fn();

    handleFatalStatusCodeError(error, logger, disconnectCallback, rejectConnect);

    expect(logger.error).toHaveBeenCalledWith(
      'Encountered fatal status code 16 (auth failed) on first connection, will not retry',
    );
    expect(disconnectCallback).toHaveBeenCalledWith('PROVIDER_FATAL: auth failed');
    expect(rejectConnect).toHaveBeenCalled();
  });
});
