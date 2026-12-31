import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A call inside a describe of the adopter's, beside a test outside it. */
const control = new InProcessControl();

describe('around the suite', () => {
  runProviderTck({ name: 'nested-call', control, newProvider: () => control.newProvider() });
});

it('the adopter’s test outside it', () => undefined);
