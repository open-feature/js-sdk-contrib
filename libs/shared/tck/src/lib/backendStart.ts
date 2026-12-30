/**
 * What kept a containerised backend from starting, noted by the hook that starts it for the suite's
 * summary. Module scope is the suite's scope: Jest gives each file its own modules, and a file has
 * one suite.
 */
export const backendStart: { failure?: unknown } = {};
