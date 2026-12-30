import { join } from 'node:path';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runContainerizedProviderTck } from '../../src/lib/compose';

/** A containerised suite whose stack does not start. Testcontainers is replaced: no container runs. */
jest.mock('testcontainers', () => ({
  DockerComposeEnvironment: class {
    withStartupTimeout() {
      return this;
    }
    up() {
      return Promise.reject(new Error('the daemon said no'));
    }
  },
}));

const control = new InProcessControl();

runContainerizedProviderTck({
  name: 'stack-fails',
  composeFile: join(__dirname, 'own', 'docker-compose.yaml'),
  backendPorts: [8013],
  newProvider: () => control.newProvider(),
  extensionFeatures: join(__dirname, 'own', 'passing.feature'),
});
