import { ErrorCode, MultiProvider, OpenFeature } from '@openfeature/server-sdk';
import { InProcessControl } from './inProcessControl';

/**
 * Pins the defect that keeps `multiProvider.spec.ts` out of this project's run, so that it cannot
 * go away, or change, unnoticed: the SDK's `MultiProvider` replaces a child's error code with
 * `GENERAL`.
 *
 * When this fails, the SDK has changed. If the child's code now arrives, delete this file and the
 * `testPathIgnorePatterns` entry in jest.config.ts, so the whole suite runs against it again.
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
