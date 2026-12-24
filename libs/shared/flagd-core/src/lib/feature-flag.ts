import type {
  FlagValue,
  FlagMetadata,
  ResolutionDetails,
  JsonValue,
  Logger,
  EvaluationContext,
  ResolutionReason,
} from '@openfeature/core';
import { StandardResolutionReasons, ErrorCode, GeneralError } from '@openfeature/core';
import MurmurHash3 from 'imurmurhash';
import { Targeting } from './targeting/targeting';
import { ResolveResult } from './targeting/resolve';
import type { FlagdCoreOptions } from './options';

/**
 * Flagd flag configuration structure mapping to schema definition.
 */
export interface Flag {
  state: 'ENABLED' | 'DISABLED';
  defaultVariant: string;
  variants: { [key: string]: FlagValue };
  targeting?: string;
  metadata?: FlagMetadata;
}

type RequiredResolutionDetails<T> = Omit<ResolutionDetails<T>, 'value'> & {
  flagMetadata: FlagMetadata;
} & (
    | {
        reason: 'ERROR';
        errorCode: ErrorCode;
        errorMessage: string;
        value?: never;
      }
    | {
        value?: T;
        variant?: string;
        reason: ResolutionReason;
        errorCode?: never;
        errorMessage?: never;
      }
  );

/**
 * Flagd flag configuration structure for internal reference.
 */
export class FeatureFlag {
  private readonly _key: string;
  private readonly _state: 'ENABLED' | 'DISABLED';
  private readonly _defaultVariant: string | undefined;
  private readonly _variants: Map<string, FlagValue>;
  private readonly _hash: string;
  private readonly _metadata: FlagMetadata;
  private readonly _targeting?: Targeting;
  private readonly _targetingParseErrorMessage?: string;

  constructor(
    key: string,
    flag: Flag,
    private readonly logger: Logger,
    options: FlagdCoreOptions = {},
  ) {
    this._key = key;
    this._state = flag['state'];
    this._defaultVariant = flag['defaultVariant'] || undefined;
    this._variants = new Map<string, FlagValue>(Object.entries(flag['variants']));
    this._metadata = flag['metadata'] ?? {};

    if (flag.targeting && Object.keys(flag.targeting).length > 0) {
      try {
        this._targeting = new Targeting(flag.targeting, logger, options);
      } catch (err) {
        const message = `Invalid targeting configuration for flag '${key}'`;
        this.logger.warn(message);
        this._targetingParseErrorMessage = message;
      }
    }
    this._hash = hashFlag(flag);

    this.validateStructure();
  }

  get key(): string {
    return this._key;
  }

  get hash(): string {
    return this._hash;
  }

  get state(): string {
    return this._state;
  }

  get defaultVariant(): string | undefined {
    return this._defaultVariant;
  }

  get variants(): Map<string, FlagValue> {
    return this._variants;
  }

  get metadata(): FlagMetadata {
    return this._metadata;
  }

  evaluate(evalCtx: EvaluationContext, logger: Logger = this.logger): RequiredResolutionDetails<JsonValue> {
    let variant: string | undefined;
    let reason: ResolutionReason;
    let flagMetadata = this.metadata;
    let fromResolve = false;

    if (this._targetingParseErrorMessage) {
      return {
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.PARSE_ERROR,
        errorMessage: this._targetingParseErrorMessage,
        flagMetadata: this.metadata,
      };
    }

    if (!this._targeting) {
      variant = this._defaultVariant;
      reason = StandardResolutionReasons.STATIC;
    } else {
      let targetingResolution: JsonValue | ResolveResult;
      try {
        targetingResolution = this._targeting.evaluate(this._key, evalCtx, logger);
      } catch (e) {
        logger.debug(`Error evaluating targeting rule for flag '${this._key}': ${(e as Error).message}`);
        return {
          reason: StandardResolutionReasons.ERROR,
          errorCode: ErrorCode.GENERAL,
          errorMessage: `Error evaluating targeting rule for flag '${this._key}'`,
          flagMetadata: this.metadata,
        };
      }

      // Return default variant if targeting resolution is null or undefined
      if (targetingResolution === null || targetingResolution === undefined) {
        variant = this._defaultVariant;
        reason = StandardResolutionReasons.DEFAULT;
      } else if (targetingResolution instanceof ResolveResult) {
        fromResolve = true;
        const { variant: resolved, reason: ruleReason } = targetingResolution;
        variant = resolved ?? this._defaultVariant;
        reason =
          ruleReason ??
          (resolved === null ? StandardResolutionReasons.DEFAULT : StandardResolutionReasons.TARGETING_MATCH);
        flagMetadata = { ...this.metadata, ...targetingResolution.metadata };
      } else {
        // Obtain resolution in string. This is useful for short-circuiting json logic
        variant = targetingResolution.toString();
        reason = StandardResolutionReasons.TARGETING_MATCH;
      }
    }

    // no variant means no value (code default); reasons only affect telemetry and side effects such as caching
    if (
      (variant === undefined || variant === null) &&
      (this.defaultVariant === null || this.defaultVariant === undefined)
    ) {
      return {
        reason: fromResolve ? reason : StandardResolutionReasons.DEFAULT,
        flagMetadata,
      };
    }

    const resolvedVariant = variant as string;

    const resolvedValue = this._variants.get(resolvedVariant);
    if (resolvedValue === undefined) {
      return {
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.GENERAL,
        errorMessage: `Variant '${variant}' not found in flag with key '${this._key}'`,
        flagMetadata: this.metadata,
      };
    }

    return {
      value: resolvedValue,
      reason,
      variant: resolvedVariant,
      flagMetadata,
    };
  }

  validateStructure() {
    // basic validation, ideally this sort of thing is caught by IDEs and other schema validation before we get here
    // consistent with Java/Go and other implementations, we only warn for schema validation, but we fail for this sort of basic structural errors
    if (this._state !== 'ENABLED' && this._state !== 'DISABLED') {
      throw new GeneralError(`Invalid flag state: ${JSON.stringify(this._state, undefined, 2)}`);
    }
    if (this._defaultVariant && !this._variants.has(this._defaultVariant)) {
      throw new GeneralError(
        `Default variant ${this._defaultVariant} missing from variants ${JSON.stringify(this._variants, undefined, 2)}`,
      );
    }
  }
}

/**
 * Change-detection hash of a flag configuration: murmur3 over the UTF-8 bytes of its JSON. Not a cryptographic hash.
 */
function hashFlag(flag: Flag): string {
  // imurmurhash folds 16-bit code units into overlapping bytes, so feed it UTF-8 bytes as a latin1 string to avoid collisions on non-ASCII values.
  const bytes = new TextEncoder().encode(JSON.stringify(flag));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return (new MurmurHash3(binary).result() >>> 0).toString(16);
}
