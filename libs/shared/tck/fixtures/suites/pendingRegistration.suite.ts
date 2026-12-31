import { join } from 'node:path';
import type { Provider } from '@openfeature/server-sdk';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite with a scenario that ends while its registration is still pending, for ever. */
const control = new InProcessControl();

runProviderTck({
  name: 'pending-registration',
  control,
  newProvider: () => control.newProvider(),
  newUnavailableProvider: () =>
    ({
      metadata: { name: 'never-settles' },
      initialize: () => new Promise<void>(() => undefined),
    }) as unknown as Provider,
  capabilities: [],
  readyTimeoutMs: 200,
  extensionFeatures: join(__dirname, 'pending-registration.feature'),
});
