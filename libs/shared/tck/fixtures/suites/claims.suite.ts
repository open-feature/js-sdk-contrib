import type { Capability } from '../../src/lib/capability';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** The reference in-memory suite, claiming what the run that starts it asks for. */
const control = new InProcessControl();

runProviderTck({
  name: 'claims',
  control,
  newProvider: () => control.newProvider(),
  capabilities: (process.env['TCK_CLAIMS'] ?? '').split(' ').filter(Boolean) as Capability[],
});
