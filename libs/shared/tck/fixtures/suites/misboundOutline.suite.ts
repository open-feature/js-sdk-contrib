import { join } from 'node:path';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite whose extension has an outline that jest-cucumber would bind wrongly. */
const control = new InProcessControl();

runProviderTck({
  name: 'misbound-outline',
  control,
  newProvider: () => control.newProvider(),
  capabilities: [],
  extensionFeatures: join(__dirname, 'misbound-outline.feature'),
});
