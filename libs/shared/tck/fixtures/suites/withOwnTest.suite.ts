import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite beside a test of the adopter's own, in one file. */
const control = new InProcessControl();

runProviderTck({
  name: 'with-own-test',
  control,
  newProvider: () => control.newProvider(),
  capabilities: [],
});

/** The adopter's own test, beside the suite. */
it("the adopter's own test", () => undefined);
