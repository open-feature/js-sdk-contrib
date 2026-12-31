import type { BackendControl, ConfigurationControl, ConnectionControl } from './control';

/**
 * The backend configuration name every backend under test must support, and the one that serves the
 * canonical flag set.
 *
 * Named for the *backend's* configuration throughout, never bare `configuration`: in a conformance
 * report `provider.configuration` means which mode of the provider was tested, which
 * {@link TckOptions.name} feeds.
 */
export const DEFAULT_BACKEND_CONFIGURATION = 'default';

/**
 * How long a single control-API request may take.
 *
 * Control calls are local HTTP to a container on the same host; anything slower than this is a
 * wedged backend rather than a slow one.
 */
export const DEFAULT_CONTROL_TIMEOUT_MS = 30_000;

/** Configures an {@link HttpControl}. */
export interface HttpControlOptions {
  /**
   * The root of the control API, scheme included — for example `http://localhost:32768`.
   *
   * It must be built from the **dynamically mapped host port** of the control service, which does
   * not exist until the stack is up, while `runProviderTck` is called at module load — so a plain
   * string is usually impossible to supply. Hence the thunk form:
   *
   * ```ts
   * const control = new HttpControl({ baseUrl: () => `http://${container.getControlUrl()}` });
   * ```
   *
   * It is resolved once, on the first control call, and reused for the rest of the suite — which is
   * safe precisely because no container is ever restarted mid-suite.
   */
  baseUrl: string | (() => string);

  /**
   * The named flag configuration of the **backend** to seed, passed to `POST /start`.
   *
   * Defaults to {@link DEFAULT_BACKEND_CONFIGURATION}, the only name every backend must support and
   * the one serving the canonical flag set.
   */
  backendConfiguration?: string;

  /** How long a single control-API request may take. @default 30000 */
  requestTimeoutMs?: number;
}

/**
 * A {@link BackendControl} that drives a backend under test over the HTTP control API defined in
 * `openapi/control-api.yaml`.
 *
 * The normative control path for any provider with a real backend. It uses the global `fetch`, so
 * it adds no dependency.
 *
 * It never stops, kills or recreates a container: unavailability is simulated inside the running
 * stack through `POST /stop`. Starting and stopping the stack itself belongs to the adopting suite,
 * once per suite.
 *
 * ## Scenario isolation
 *
 * {@link prepareScenario} prefers `POST /reset`, which restores the flag baseline with no
 * availability blip and so cannot inject a spurious lifecycle event into the next scenario. It is an
 * optional operation — and unimplemented by the reference launchpad, so the fallback is the usual
 * path — and a `404` or `501` makes the TCK fall back to `POST /start?config=...`, which resets flag
 * state at the cost of a process restart. The fallback is probed once and remembered for the suite.
 *
 * `/reset` is specified to reset flag state rather than to start a stopped backend, so the scenario
 * following any disconnect uses `/start`. For the same reason the scenario following a
 * {@link serveConfiguration} uses it too: `/reset` restores flag state, not which configuration is
 * being served.
 */
export class HttpControl implements BackendControl, ConnectionControl, ConfigurationControl {
  /** Stated rather than inferred: a claim of `http` is worth something only from the control that
   * actually spoke HTTP. */
  readonly backendType = 'http' as const;

  private readonly resolveBaseUrl: () => string;
  private readonly backendConfiguration: string;
  private readonly requestTimeoutMs: number;

  /** The resolved, trailing-slash-free base URL; `undefined` until the first control call. */
  private baseUrl: string | undefined;

  /** `undefined` until the first `/reset` call tells us whether the backend implements it. */
  private resetSupported: boolean | undefined;

  /**
   * Records that a disconnect happened, so the next {@link prepareScenario} starts the backend
   * rather than merely resetting flag state.
   */
  private backendMaybeDown = false;

  /**
   * A configuration one scenario asked for, which the next scenario has to be taken off again.
   *
   * `undefined` means the suite's own configuration is serving, which is where every scenario
   * starts.
   */
  private scenarioConfiguration: string | undefined;

  constructor(options: HttpControlOptions) {
    const { baseUrl, backendConfiguration, requestTimeoutMs } = options;

    if (!baseUrl) {
      throw new Error(
        'HttpControlOptions.baseUrl is required: it is the root of the control API, built from ' +
          'the dynamically mapped host port of the control service',
      );
    }

    this.resolveBaseUrl = typeof baseUrl === 'function' ? baseUrl : () => baseUrl;
    this.backendConfiguration = backendConfiguration ?? DEFAULT_BACKEND_CONFIGURATION;
    this.requestTimeoutMs = requestTimeoutMs ?? DEFAULT_CONTROL_TIMEOUT_MS;
  }

  get description(): string {
    // Read while reporting, which may be before the stack is up; an address we do not have yet is
    // not worth failing a test over.
    let target: string;
    try {
      target = this.base();
    } catch {
      target = 'the backend (control API address not resolved yet)';
    }
    return `${target}, driven over the control API`;
  }

  /**
   * Brings the backend back to the baseline, preferring `/reset` and falling back to `/start`.
   *
   * See the class documentation for why the choice is made this way, and why a scenario following a
   * disconnect or a served configuration always uses `/start`.
   */
  async prepareScenario(): Promise<void> {
    // /reset restores flag state; it neither brings a stopped backend back up nor changes which
    // configuration is being served, so either of those has to be undone with /start.
    if (this.backendMaybeDown || this.scenarioConfiguration !== undefined || this.resetSupported === false) {
      // This suite's configuration, not the last scenario's: that is what preparing means.
      await this.start(this.backendConfiguration);
      // Cleared only once the start has succeeded, so a failed restoration is retried by the next
      // scenario rather than downgraded to /reset, which would leave the old configuration serving.
      this.scenarioConfiguration = undefined;
      return;
    }

    const status = await this.call('/reset');

    if (status === 404 || status === 501) {
      // The documented fallback. Remembered so the probe happens once per suite.
      this.resetSupported = false;
      await this.start(this.backendConfiguration);
      return;
    }

    if (status !== 200) {
      throw new Error(`POST /reset on ${this.base()} returned ${status}`);
    }

    this.resetSupported = true;
  }

  async changeFlag(): Promise<void> {
    await this.require('/change');
  }

  /**
   * Waits until the control API will accept commands, or gives up after `timeoutMs`.
   *
   * `GET /healthz` is **optional**, which is why a `404` counts as ready: readiness then falls back
   * to the control port accepting a connection, which it just did or this request would not have got
   * an answer. `503` is the specified "not ready yet", and a connection error is the stack still
   * coming up; both are retried.
   *
   * This reports the health of the *control API*, never of the backend, which is deliberately
   * unreachable during the outage scenarios.
   *
   * There is deliberately **no settle delay** after a control call to pair with this: every
   * state-changing endpoint answers only once the new state is being served, and adding a sleep
   * would start the clock before there is anything to detect, making the provider's detection
   * latency unmeasurable.
   */
  async awaitReady(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let last = 'no attempt completed';

    for (;;) {
      try {
        const status = await this.probe();
        if (status === 200 || status === 404) {
          return;
        }
        last = `HTTP ${status}`;
      } catch (error) {
        last = (error as Error).message;
      }

      if (Date.now() >= deadline) {
        throw new Error(
          `the control API at ${this.base()} did not become ready within ${timeoutMs}ms; last ` +
            `attempt: ${last}. The stack is up as far as its published ports are concerned, so ` +
            `either the control API is not listening on the port the suite was told about, or it ` +
            `needs longer than this -- raise startupTimeoutMs.`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  /** One `GET /healthz`, returning its status code. Separate from {@link call}, which only POSTs. */
  private async probe(): Promise<number> {
    const target = `${this.base()}/healthz`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await fetch(target, { method: 'GET', signal: controller.signal });
      await response.arrayBuffer().catch(() => undefined);
      return response.status;
    } catch (error) {
      throw new Error(`GET ${target} failed: ${(error as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Makes the backend unreachable without touching any container: the backend process inside the
   * still-running container is stopped. See the class documentation for why.
   */
  async disconnect(): Promise<void> {
    this.backendMaybeDown = true;
    await this.require('/stop');
  }

  /**
   * Starts the backend again with the configuration already in effect — the one a scenario served,
   * if it served one, and this suite's otherwise.
   *
   * That restores the same baseline flag state, so the provider observes a change in availability
   * and never a change in flag values. Serving the suite's configuration here instead would turn an
   * outage into a change of flag values as well, which is the one thing an outage must not be.
   */
  async reconnect(): Promise<void> {
    await this.start(this.configurationInEffect);
  }

  /**
   * Restarts the backend on one of its own named configurations; see {@link ConfigurationControl}.
   *
   * Recorded, because `/reset` cannot undo it: the scenario after this one is taken back to the
   * suite's configuration by {@link prepareScenario}.
   */
  async serveConfiguration(configuration: string): Promise<void> {
    await this.start(configuration);
    this.scenarioConfiguration = configuration;
  }

  /** What the backend should be serving: the scenario's configuration if it served one, else the
   * suite's. */
  private get configurationInEffect(): string {
    return this.scenarioConfiguration ?? this.backendConfiguration;
  }

  private async start(configuration: string): Promise<void> {
    await this.require('/start', { config: configuration });
    // The backend is up again whichever configuration it came up on, so the next scenario may
    // reset rather than start.
    this.backendMaybeDown = false;
  }

  /** Performs a control call and fails on any response but 200, the one the control API defines. */
  private async require(path: string, query?: Record<string, string>): Promise<void> {
    const status = await this.call(path, query);
    if (status !== 200) {
      throw new Error(`POST ${path} on ${this.base()} returned ${status}`);
    }
  }

  /** Performs one control-API request and returns its status code. */
  private async call(path: string, query?: Record<string, string>): Promise<number> {
    const search = query ? `?${new URLSearchParams(query).toString()}` : '';
    const target = `${this.base()}${path}${search}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await fetch(target, { method: 'POST', signal: controller.signal });

      // Drained and discarded: the bodies are human-readable messages the TCK never interprets, and
      // draining releases the connection.
      await response.arrayBuffer().catch(() => undefined);

      return response.status;
    } catch (error) {
      throw new Error(
        `control request POST ${target} failed: ${(error as Error).message}. The control API must ` +
          `stay reachable even while the backend is deliberately down, otherwise an outage cannot ` +
          `be ended`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** Resolves, validates and caches the base URL. */
  private base(): string {
    if (this.baseUrl !== undefined) {
      return this.baseUrl;
    }

    const raw = this.resolveBaseUrl();
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(
        `HttpControlOptions.baseUrl '${raw}' is not an absolute URL. The control API address must ` +
          `include a scheme, for example http://localhost:32768`,
      );
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      // "localhost:32768" parses cleanly, as a scheme of 'localhost:', so a container helper's
      // "host:port" is caught here rather than by the parse above.
      throw new Error(
        `HttpControlOptions.baseUrl '${raw}' must use http or https, not '${parsed.protocol}'. A ` +
          `container helper that returns "host:port" needs a scheme prepended, for example ` +
          `http://localhost:32768`,
      );
    }

    this.baseUrl = raw.replace(/\/+$/, '');
    return this.baseUrl;
  }
}
