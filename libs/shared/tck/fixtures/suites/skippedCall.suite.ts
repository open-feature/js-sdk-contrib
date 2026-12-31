import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A call the adopter skips: one of the ways a run goes unseen by the suite. */
const control = new InProcessControl();

describe.skip('not today', () => {
  runProviderTck({ name: 'skipped-call', control, newProvider: () => control.newProvider() });
});
