import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite beside a focused test of the adopter's own. */
const control = new InProcessControl();

runProviderTck({
  name: 'only-own-test',
  control,
  newProvider: () => control.newProvider(),
  capabilities: [],
});

it.only("the adopter's own test, focused", () => undefined);
