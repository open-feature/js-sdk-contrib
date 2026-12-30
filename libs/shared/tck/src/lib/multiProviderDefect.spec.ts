import { ErrorCode, MultiProvider, OpenFeature } from '@openfeature/server-sdk';
import { InProcessControl } from './inProcessControl';

/**
 * The SDK's `MultiProvider` replaces a child's error code with `GENERAL`, so it cannot pass the
 * basics. This is not a conformance run and does not pretend to be one: a self-test of the TCK uses a
 * provider that passes the basics, and the defect is pinned here so that it cannot go away, or
 * change, unnoticed.
 *
 * When this fails, the SDK has changed. If the child's code now arrives, the `MultiProvider` around
 * one child can be run as a conformance self-test: every other difference from the child is a defect
 * of delegation.
 *
 * @see https://github.com/open-feature/js-sdk/issues/1452
 */
describe('the known MultiProvider defect', () => {
  const control = new InProcessControl();

  afterEach(async () => {
    await OpenFeature.clearProviders();
  });

  async function errorCodeFor(wrapped: boolean): Promise<ErrorCode | undefined> {
    await control.prepareScenario();
    const child = control.newProvider();
    await OpenFeature.setProviderAndWait('pin', wrapped ? new MultiProvider([{ provider: child }]) : child);
    return (await OpenFeature.getClient('pin').getStringDetails('missing-flag', 'fallback')).errorCode;
  }

  it('reports GENERAL where its only child reports FLAG_NOT_FOUND', async () => {
    await expect(errorCodeFor(false)).resolves.toBe(ErrorCode.FLAG_NOT_FOUND);
    await expect(errorCodeFor(true)).resolves.toBe(ErrorCode.GENERAL);
  });
});
