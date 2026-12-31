import { join } from 'node:path';
import { Capability, runContainerizedProviderTck } from '@openfeature/tck';
import { Flagsmith } from 'flagsmith-nodejs';
import { FlagsmithOpenFeatureProvider } from '../lib/flagsmith-provider';

/**
 * The shared body of the two Flagsmith conformance suites, one per evaluation mode: remote asks the
 * Edge Proxy for every evaluation, local fetches the environment document and runs the SDK's own
 * engine. They are separate files because a file has one suite.
 */
export type FlagsmithMode = 'remote' | 'local';

/** Fixed by the testbed, the control API having no way to hand connection parameters to a provider. */
const SERVER_SIDE_KEY = 'ser.provider-tck-server-key';

const PROXY_PORT = 8000;

/** Well above the suite's 60-second default: on a cold machine this includes pulling the image. */
const STACK_TIMEOUT_MS = 180_000;

/** Every client the run builds, closed at the end: the provider has no `onClose` to stop their polling. */
const clients: Flagsmith[] = [];

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()));
});

/**
 * A Flagsmith client for the API at `apiUrl` and no other. The SDK falls back to Flagsmith's hosted
 * API where it is given none, so the URL is always given, and checked.
 */
function flagsmithClient(mode: FlagsmithMode, apiUrl: string, options: { retries?: number; timeout?: number } = {}) {
  const client = new Flagsmith({
    environmentKey: SERVER_SIDE_KEY,
    apiUrl,
    enableLocalEvaluation: mode === 'local',
    enableAnalytics: false,
    retries: options.retries,
    requestTimeoutSeconds: options.timeout,
  });
  if (client.apiUrl !== apiUrl) {
    throw new Error(`the Flagsmith client resolved its API URL to ${client.apiUrl}, not to ${apiUrl}`);
  }
  clients.push(client);
  return client;
}

// Not the provider's default: the canonical flag set models booleans as values, and resolving from
// `enabled` would make `boolean-zero-flag` true.
const provider = (client: Flagsmith) => new FlagsmithOpenFeatureProvider(client, { useBooleanConfigValue: true });

/**
 * What both evaluation modes support completely, established by running the suite with everything
 * claimed: the two modes pass and fail the same scenarios.
 *
 * `initialize` asks the backend, in local mode for the environment document, and resolves once it
 * has it, so READY needs no help from this adoption.
 *
 * Not claimed:
 *
 * - DisabledFlags: a disabled flag throws a GeneralError instead of resolving to the code default.
 * - StandardReasons: every enabled flag reports TARGETING_MATCH, whether or not a rule matched.
 * - StringTyping: a boolean or integer flag requested as a string resolves to "true" or "10".
 * - FullyTypedValues: Flagsmith stores floats and structures as text.
 * - Variants: Flagsmith gives a value no variant name.
 * - Events, ConfigurationChange and Stale: the provider emits no events.
 * - Reinitialization: the provider has no `onClose`, so a shutdown between two initializations does
 *   nothing.
 */
const CLAIMS = [
  Capability.Lifecycle,
  Capability.UnavailableInit,
  Capability.Object,
  Capability.LargeIntegers,
  Capability.Targeting,
];

export function runFlagsmithTck(mode: FlagsmithMode): void {
  runContainerizedProviderTck({
    name: `flagsmith-${mode}`,
    composeFile: join(__dirname, 'docker-compose.yaml'),
    backendPorts: [PROXY_PORT],
    startupTimeoutMs: STACK_TIMEOUT_MS,

    // The API root with a trailing slash; the SDK appends "flags/", "identities/" or
    // "environment-document/" to it.
    newProvider: (endpoint) =>
      provider(flagsmithClient(mode, `http://${endpoint.host}:${endpoint.port(PROXY_PORT)}/api/v1/`)),

    // A closed port, never the backend under test, and no patience: failure has to be reported.
    newUnavailableProvider: () =>
      provider(flagsmithClient(mode, 'http://localhost:9999/api/v1/', { retries: 0, timeout: 1 })),

    capabilities: CLAIMS,

    eventTimeoutMs: 15_000,
    readyTimeoutMs: 30_000,
  });
}
