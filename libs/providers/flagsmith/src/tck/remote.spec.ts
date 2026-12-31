import { runFlagsmithTck } from './suite';

/** The OpenFeature Provider Conformance Suite, the provider asking the Edge Proxy for each evaluation. */
runFlagsmithTck('remote');
