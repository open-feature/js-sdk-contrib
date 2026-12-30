import type { Provider } from '@openfeature/server-sdk';
import type { Capability } from '../../src/lib/capability';
import { KnownDeviation } from '../../src/lib/deviation';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * The reference in-memory suite, claiming what the run that starts it asks for, `TCK_CLAIMS`.
 * `TCK_FAULT` breaks the provider: `value` answers every boolean wrongly, `variant` drops the
 * variant. `TCK_DEVIATION` names what to record a known deviation for: a capability tag, or the title
 * of a basic scenario.
 */
const control = new InProcessControl();
const fault = process.env['TCK_FAULT'];
const deviation = process.env['TCK_DEVIATION'];

runProviderTck({
  name: 'claims',
  control,
  newProvider: () => {
    const provider: Provider = control.newProvider();
    const resolve = provider.resolveBooleanEvaluation.bind(provider);
    provider.resolveBooleanEvaluation = async (...args) => {
      const details = await resolve(...args);
      if (fault === 'value') {
        return { ...details, value: !details.value };
      }
      return fault === 'variant' ? { ...details, variant: undefined } : details;
    };
    return provider;
  },
  capabilities: (process.env['TCK_CLAIMS'] ?? '').split(' ').filter(Boolean) as Capability[],
  knownDeviations: deviation
    ? [
        KnownDeviation.untracked(
          deviation.startsWith('@') ? (deviation as Capability) : { scenario: deviation },
          'the fixture says so',
        ),
      ]
    : [],
});
