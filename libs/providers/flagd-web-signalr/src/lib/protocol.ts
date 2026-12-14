import type { FlagMetadata, JsonValue } from '@openfeature/web-sdk';

/** Hub method invoked by the client: ResolveAll(ResolveAllRequest) -> ResolveAllResponse */
export const METHOD_RESOLVE_ALL = 'ResolveAll';

/** Client method invoked by the server when the flag configuration changes. */
export const EVENT_CONFIGURATION_CHANGE = 'configuration_change';

export interface ResolveAllRequest {
  context: Record<string, unknown>;
}

export interface ResolvedFlag {
  /** boolean, string, number or object. The flag type is inferred from it. */
  value: JsonValue;
  reason?: string;
  variant?: string;
  metadata?: FlagMetadata;
}

export interface ResolveAllResponse {
  flags: Record<string, ResolvedFlag>;
}

export interface ConfigurationChangeData {
  flags?: Record<string, unknown>;
}
