import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A plain suite, to run beside another one in the same process. */
const control = new InProcessControl();

runProviderTck({
  name: 'second',
  control,
  newProvider: () => control.newProvider(),
  capabilities: [],
});
