import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/** A suite whose library records another revision than the one its assets are at. */
jest.mock('../../src/lib/revision', () => ({ SPEC_REVISION: '0000000000000000000000000000000000000000' }));

const control = new InProcessControl();

runProviderTck({ name: 'stale-revision', control, newProvider: () => control.newProvider() });
