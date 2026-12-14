import { HubConnectionBuilder, type HubConnection } from '@microsoft/signalr';
import {
  FlagNotFoundError,
  GeneralError,
  OpenFeatureEventEmitter,
  ProviderEvents,
  StandardResolutionReasons,
  TypeMismatchError,
  type EvaluationContext,
  type FlagValue,
  type JsonValue,
  type Logger,
  type Provider,
  type ResolutionDetails,
} from '@openfeature/web-sdk';

import { getHubUrl, getOptions, type FlagdSignalRProviderOptions } from './options';
import {
  EVENT_CONFIGURATION_CHANGE,
  METHOD_RESOLVE_ALL,
  type ConfigurationChangeData,
  type ResolvedFlag,
  type ResolveAllRequest,
  type ResolveAllResponse,
} from './protocol';

const INITIAL_DELAY_MS = 100;
const BACK_OFF_MULTIPLIER = 2;

/** The part of the SignalR HubConnection used by the provider. */
export type FlagHubConnection = Pick<HubConnection, 'start' | 'stop' | 'invoke' | 'on' | 'onclose'>;

type FlagType = 'boolean' | 'string' | 'number' | 'object';

export class FlagdWebSignalRProvider implements Provider {
  readonly metadata = { name: 'flagd-signalr' };
  readonly runsOn = 'client';
  readonly events = new OpenFeatureEventEmitter();

  private readonly connection: FlagHubConnection;
  private readonly maxRetries: number;
  private readonly maxDelay: number;
  private readonly logger?: Logger;

  private flags = new Map<string, ResolvedFlag>();
  private context: EvaluationContext = {};
  private connected = false;
  private pending?: Promise<void>;
  private closed = false;
  private fetchSequence = 0;
  private appliedSequence = 0;
  private closeCount = 0;
  /** Sequence of the latest failed refresh, 0 if there is nothing to recover from. */
  private failedSequence = 0;
  private wakeUp?: () => void;

  constructor(options: FlagdSignalRProviderOptions, logger?: Logger, connection?: FlagHubConnection) {
    const resolved = getOptions(options);
    this.maxRetries = resolved.maxRetries === 0 ? Infinity : resolved.maxRetries;
    this.maxDelay = resolved.maxDelay;
    this.logger = logger;
    // Automatic reconnection of SignalR is not enabled: the provider handles both
    // the initial connection and reconnections with the same back-off.
    this.connection =
      connection ?? new HubConnectionBuilder().withUrl(getHubUrl(resolved), resolved.connectionOptions ?? {}).build();

    this.connection.on(EVENT_CONFIGURATION_CHANGE, (data?: ConfigurationChangeData) => {
      void this.onConfigurationChange(data);
    });
    this.connection.onclose((error) => {
      void this.onConnectionClosed(error);
    });
  }

  async initialize(context: EvaluationContext = {}): Promise<void> {
    this.context = context;
    this.closed = false;
    await this.connect();
  }

  async onContextChange(_oldContext: EvaluationContext, newContext: EvaluationContext): Promise<void> {
    this.context = newContext;
    // the context may change before the (re)connection is done: wait for it
    await this.pending;
    await this.fetchAll();
  }

  async onClose(): Promise<void> {
    this.closed = true;
    this.connected = false;
    this.wakeUp?.();
    await this.connection.stop();
  }

  resolveBooleanEvaluation(flagKey: string): ResolutionDetails<boolean> {
    return this.evaluate(flagKey, 'boolean');
  }

  resolveStringEvaluation(flagKey: string): ResolutionDetails<string> {
    return this.evaluate(flagKey, 'string');
  }

  resolveNumberEvaluation(flagKey: string): ResolutionDetails<number> {
    return this.evaluate(flagKey, 'number');
  }

  resolveObjectEvaluation<T extends JsonValue>(flagKey: string): ResolutionDetails<T> {
    return this.evaluate(flagKey, 'object');
  }

  private evaluate<T extends FlagValue>(flagKey: string, type: FlagType): ResolutionDetails<T> {
    const flag = this.flags.get(flagKey);
    if (!flag) {
      throw new FlagNotFoundError(`flag key ${flagKey} not found in cache`);
    }
    if (typeof flag.value !== type) {
      throw new TypeMismatchError(`flag key ${flagKey} is not of type ${type}`);
    }
    return {
      // the runtime type was checked above, T only refines it for the caller
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      value: flag.value as T,
      variant: flag.variant,
      flagMetadata: flag.metadata,
      // values cannot be guaranteed up to date while disconnected
      reason: this.connected ? flag.reason : StandardResolutionReasons.CACHED,
    };
  }

  private connect(): Promise<void> {
    this.pending = this.connectWithRetry().finally(() => (this.pending = undefined));
    return this.pending;
  }

  /** Connects and fills the cache, retrying with an exponential back-off. */
  private async connectWithRetry(retry = 0): Promise<void> {
    try {
      await this.connectOnce();
    } catch (error) {
      this.logger?.error(`${FlagdWebSignalRProvider.name}: could not establish connection, ${message(error)}`);
      // the connection may be started if only the fetch failed
      await this.connection.stop();
      if (this.closed) {
        return;
      }
      if (retry >= this.maxRetries) {
        throw new GeneralError(`max retries reached: ${message(error)}`);
      }
      await this.sleep(Math.min(INITIAL_DELAY_MS * BACK_OFF_MULTIPLIER ** retry, this.maxDelay));
      if (!this.closed) {
        await this.connectWithRetry(retry + 1);
      }
    }
  }

  private async connectOnce(): Promise<void> {
    const closeCount = this.closeCount;
    await this.connection.start();
    // not ready until the context in effect is loaded: it may change while fetching
    let loaded = false;
    while (!loaded && !this.closed) {
      loaded = await this.fetchAll();
    }
    if (this.closed) {
      await this.connection.stop();
    } else if (closeCount !== this.closeCount) {
      throw new Error('connection closed while connecting');
    } else {
      this.connected = true;
      this.failedSequence = 0;
    }
  }

  private async onConnectionClosed(error?: Error): Promise<void> {
    this.connected = false;
    this.closeCount++;
    // a running connect() loop already takes care of retrying
    if (this.closed || this.pending) return;

    this.logger?.warn(`${FlagdWebSignalRProvider.name}: connection lost, ${message(error)}`);
    this.events.emit(ProviderEvents.Stale);
    try {
      await this.connect();
    } catch (connectError) {
      this.events.emit(ProviderEvents.Error, { message: message(connectError) });
      return;
    }
    if (this.closed) return;
    this.events.emit(ProviderEvents.Ready);
    // flags may have changed while we were disconnected
    this.events.emit(ProviderEvents.ConfigurationChanged);
  }

  private async onConfigurationChange(data?: ConfigurationChangeData): Promise<void> {
    let upToDate: boolean;
    const fetch = this.fetchAll();
    // fetchAll takes its sequence number before its first await
    const sequence = this.fetchSequence;
    try {
      upToDate = await fetch;
    } catch (error) {
      this.logger?.error(`${FlagdWebSignalRProvider.name}: could not refresh flags, ${message(error)}`);
      // not stale if a request started after this one already succeeded
      if (sequence > this.appliedSequence) {
        this.failedSequence = Math.max(this.failedSequence, sequence);
        this.events.emit(ProviderEvents.Stale);
      }
      return;
    }
    // only a request started after the failed one can recover from it
    if (upToDate && this.failedSequence && sequence > this.failedSequence) {
      this.failedSequence = 0;
      this.events.emit(ProviderEvents.Ready);
    }
    const flagsChanged = data?.flags ? Object.keys(data.flags) : undefined;
    this.events.emit(ProviderEvents.ConfigurationChanged, { flagsChanged });
  }

  /** Returns false if the context changed while fetching: the response is then discarded. */
  private async fetchAll(): Promise<boolean> {
    const sequence = ++this.fetchSequence;
    const request: ResolveAllRequest = { context: this.context };
    const response = await this.connection.invoke<ResolveAllResponse>(METHOD_RESOLVE_ALL, request);
    if (request.context !== this.context) {
      return false;
    }
    // ignore a response older than the one already cached
    if (sequence > this.appliedSequence) {
      this.appliedSequence = sequence;
      this.flags = new Map(Object.entries(response.flags));
    }
    return true;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.wakeUp = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
}

function message(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === 'string' ? error : 'unknown reason';
}
