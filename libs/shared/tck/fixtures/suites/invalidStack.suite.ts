import { join } from 'node:path';
import { runContainerizedProviderTck } from '../../src/lib/compose';
import { InProcessControl } from '../../src/lib/inProcessControl';

/** A containerised suite whose options are refused. */
runContainerizedProviderTck({
  name: 'invalid-stack',
  composeFile: join(__dirname, 'own', 'docker-compose.yaml'),
  backendPorts: [],
  newProvider: () => new InProcessControl().newProvider(),
});
