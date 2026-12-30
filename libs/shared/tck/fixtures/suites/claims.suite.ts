import type { Provider } from '@openfeature/server-sdk';
import type { Capability } from '../../src/lib/capability';
import { KnownDeviation } from '../../src/lib/deviation';
import { InProcessControl } from '../../src/lib/inProcessControl';
import { runProviderTck } from '../../src/lib/runProviderTck';

/**
 * The reference in-memory suite, claiming what the run that starts it asks for, `TCK_CLAIMS`.
 * `TCK_FAULT` breaks the provider: `value` answers every boolean wrongly, `variant` drops the
 * variant, `unknown` answers a string flag it does not have with a value of its own. `TCK_DEVIATION` names what to record a known deviation for: a capability tag, or the title
 * of a basic scenario; `TCK_ISSUE` is where it is said to be tracked. `TCK_BACKEND_TYPE` has the
 * control state that as its backend type. `TCK_UNWRITABLE` gives it a description no JSON can hold.
 */
const control = new InProcessControl();
const fault = process.env['TCK_FAULT'];
const deviation = process.env['TCK_DEVIATION'];
const issue = process.env['TCK_ISSUE'];
const backendType = process.env['TCK_BACKEND_TYPE'];
if (backendType) {
  Object.defineProperty(control, 'backendType', { value: backendType });
}
if (process.env['TCK_UNWRITABLE']) {
  Object.defineProperty(control, 'description', { value: BigInt(1) });
}
const subject = deviation?.startsWith('@') ? (deviation as Capability) : { scenario: deviation ?? '' };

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
    const resolveString = provider.resolveStringEvaluation.bind(provider);
    provider.resolveStringEvaluation = async (...args) =>
      fault === 'unknown' && args[0] === 'missing-flag' ? { value: 'made up' } : resolveString(...args);
    return provider;
  },
  capabilities: (process.env['TCK_CLAIMS'] ?? '').split(' ').filter(Boolean) as Capability[],
  knownDeviations: deviation
    ? [
        issue
          ? KnownDeviation.tracked(subject, issue, 'the fixture says so')
          : KnownDeviation.untracked(subject, 'the fixture says so'),
      ]
    : [],
});
