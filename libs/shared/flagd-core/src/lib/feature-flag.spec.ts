import type { Logger } from '@openfeature/core';
import type { Flag } from './feature-flag';
import { FeatureFlag } from './feature-flag';

const logger: Logger = {
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
};

describe('Flagd flag structure', () => {
  it('should be constructed with valid input - boolean', () => {
    const input: Flag = {
      state: 'ENABLED',
      defaultVariant: 'off',
      variants: {
        on: true,
        off: false,
      },
      targeting: '',
    };

    const ff = new FeatureFlag('test', input, logger);

    expect(ff).toBeTruthy();
    expect(ff.state).toBe('ENABLED');
    expect(ff.defaultVariant).toBe('off');
    expect(ff.variants.get('on')).toBeTruthy();
    expect(ff.variants.get('off')).toBeFalsy();
  });

  it('should be constructed with valid input - string', () => {
    const input: Flag = {
      state: 'ENABLED',
      defaultVariant: 'off',
      variants: {
        on: 'on',
        off: 'off',
      },
      targeting: '',
    };

    const ff = new FeatureFlag('test', input, logger);

    expect(ff).toBeTruthy();
    expect(ff.state).toBe('ENABLED');
    expect(ff.defaultVariant).toBe('off');
    expect(ff.variants.get('on')).toBe('on');
    expect(ff.variants.get('off')).toBe('off');
  });

  it('should be constructed with valid input - number', () => {
    const input: Flag = {
      state: 'ENABLED',
      defaultVariant: 'one',
      variants: {
        one: 1.0,
        two: 2.0,
      },
      targeting: '',
    };

    const ff = new FeatureFlag('test', input, logger);

    expect(ff).toBeTruthy();
    expect(ff.state).toBe('ENABLED');
    expect(ff.defaultVariant).toBe('one');
    expect(ff.variants.get('one')).toBe(1.0);
    expect(ff.variants.get('two')).toBe(2.0);
  });

  it('should be constructed with valid input - object', () => {
    const input: Flag = {
      state: 'ENABLED',
      defaultVariant: 'pi2',
      variants: {
        pi2: {
          value: 3.14,
          accuracy: 2,
        },
        pi5: {
          value: 3.14159,
          accuracy: 5,
        },
      },
      targeting: '',
    };

    const ff = new FeatureFlag('test', input, logger);

    expect(ff).toBeTruthy();
    expect(ff.state).toBe('ENABLED');
    expect(ff.defaultVariant).toBe('pi2');
    expect(ff.variants.get('pi2')).toStrictEqual({ value: 3.14, accuracy: 2 });
    expect(ff.variants.get('pi5')).toStrictEqual({ value: 3.14159, accuracy: 5 });
  });

  describe('hash', () => {
    const flag: Flag = {
      state: 'ENABLED',
      defaultVariant: 'on',
      variants: { on: true, off: false },
      targeting: { if: [{ '==': [{ var: 'email' }, 'a@b.c'] }, 'on', 'off'] } as unknown as string,
      metadata: { owner: 'team', version: 1 },
    };

    it('should be stable for the same flag', () => {
      expect(new FeatureFlag('test', flag, logger).hash).toBe(new FeatureFlag('test', { ...flag }, logger).hash);
    });

    it('should change when the flag changes', () => {
      const base = new FeatureFlag('test', flag, logger).hash;

      expect(new FeatureFlag('test', { ...flag, state: 'DISABLED' }, logger).hash).not.toBe(base);
      expect(new FeatureFlag('test', { ...flag, defaultVariant: 'off' }, logger).hash).not.toBe(base);
      expect(new FeatureFlag('test', { ...flag, variants: { on: true, off: true } }, logger).hash).not.toBe(base);
      expect(new FeatureFlag('test', { ...flag, metadata: { owner: 'team', version: 2 } }, logger).hash).not.toBe(base);
    });

    it('should distinguish value types and array order', () => {
      const hashOf = (variants: Flag['variants']) => new FeatureFlag('test', { ...flag, variants }, logger).hash;

      expect(hashOf({ on: 1, off: 0 })).not.toBe(hashOf({ on: '1', off: '0' }));
      expect(hashOf({ on: [1, 2], off: [] })).not.toBe(hashOf({ on: [2, 1], off: [] }));
    });

    it('should distinguish non-ASCII values', () => {
      const hashOf = (value: string) =>
        new FeatureFlag(
          'test',
          { state: 'ENABLED', defaultVariant: 'on', variants: { on: value }, metadata: {} },
          logger,
        ).hash;

      // these collided when hashing UTF-16 code units directly
      expect(hashOf('xŁA')).not.toBe(hashOf('xA@'));
    });
  });
});
