import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite whose backend never starts, as a stack that does not come up would leave it. */
beforeAll(() => {
  throw new Error('the stack did not start');
});

const control = new InProcessControl();

runProviderTck({ name: 'never-starts', control, newProvider: () => control.newProvider() });
