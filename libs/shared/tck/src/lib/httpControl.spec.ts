import { asConnectionControl } from './control';
import { HttpControl } from './httpControl';

/**
 * Things the Gherkin cannot assert about itself.
 *
 * The control API's fallback rules are invisible from inside a scenario: a suite that gets them
 * wrong still runs everything, and its failures look like provider defects. So the request sequence
 * is pinned here, against a stubbed `fetch`.
 */
describe('HttpControl', () => {
  const BASE = 'http://localhost:32768';

  let calls: string[];
  let statuses: Map<string, number>;

  beforeEach(() => {
    calls = [];
    statuses = new Map();

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return new Response(null, { status: statuses.get(new URL(url).pathname) ?? 200 });
    }) as unknown as typeof fetch;
  });

  const control = () => new HttpControl({ baseUrl: BASE });

  it('uses /reset for every scenario when the backend implements it', async () => {
    // /reset causes no availability blip, so unlike /start it cannot inject a spurious lifecycle
    // event into the next scenario.
    const subject = control();

    await subject.prepareScenario();
    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/reset`, `POST ${BASE}/reset`]);
  });

  it('falls back to /start when /reset is not implemented, and remembers', async () => {
    // The usual path rather than an edge case: the reference launchpad does not serve /reset.
    statuses.set('/reset', 404);
    const subject = control();

    await subject.prepareScenario();
    await subject.prepareScenario();

    expect(calls).toEqual([
      `POST ${BASE}/reset`,
      `POST ${BASE}/start?config=default`,
      // No second probe: the decision is cached for the rest of the suite.
      `POST ${BASE}/start?config=default`,
    ]);
  });

  it('treats 501 the same as 404', async () => {
    statuses.set('/reset', 501);
    const subject = control();

    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/reset`, `POST ${BASE}/start?config=default`]);
  });

  it('starts rather than resets after a disconnect', async () => {
    // The load-bearing one: /reset is not specified to start a stopped backend, so a scenario
    // following an outage would run against a backend still down and blame the provider for it.
    const subject = control();

    await subject.prepareScenario();
    await subject.disconnect();
    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/reset`, `POST ${BASE}/stop`, `POST ${BASE}/start?config=default`]);
  });

  it('reconnects by starting the configuration already in effect', async () => {
    // An outage must be observable as a change in availability, never in flag values.
    const subject = new HttpControl({ baseUrl: BASE, backendConfiguration: 'ssl' });

    await subject.reconnect();

    expect(calls).toEqual([`POST ${BASE}/start?config=ssl`]);
  });

  it('serves a named configuration by starting the backend on it', async () => {
    // The step that asks for one creates the provider immediately afterwards, so this call is what
    // decides which flags the provider connects to.
    const subject = control();

    await subject.serveConfiguration('metadata');

    expect(calls).toEqual([`POST ${BASE}/start?config=metadata`]);
  });

  it('takes the next scenario back to the suite configuration rather than resetting', async () => {
    // The load-bearing one: /reset restores flag state, not which configuration is served, so a
    // reset here would leave the previous scenario's configuration serving every scenario after it.
    const subject = control();

    await subject.prepareScenario();
    await subject.serveConfiguration('metadata');
    calls.length = 0;

    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/start?config=default`]);
  });

  it('resets again once the suite configuration is back', async () => {
    // The restoration is one scenario's job, not a mode the control stays in.
    const subject = control();

    await subject.serveConfiguration('metadata');
    await subject.prepareScenario();
    calls.length = 0;

    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/reset`]);
  });

  it('retries a failed restoration rather than downgrading it to a reset', async () => {
    // A restoration that failed leaves the wrong configuration serving, and /reset cannot put that
    // right -- so the next scenario has to try the start again.
    const subject = control();

    await subject.prepareScenario();
    await subject.serveConfiguration('metadata');
    statuses.set('/start', 500);
    await expect(subject.prepareScenario()).rejects.toThrow(/returned 500/);
    statuses.delete('/start');
    calls.length = 0;

    await subject.prepareScenario();

    expect(calls).toEqual([`POST ${BASE}/start?config=default`]);
  });

  it('reconnects onto the configuration a scenario served, not the suite one', async () => {
    // Losing the connection is not how a scenario changes what the backend serves: a reconnect that
    // reverted to the suite's configuration would turn an outage into a change of flag values.
    const subject = control();

    await subject.serveConfiguration('metadata');
    await subject.disconnect();
    calls.length = 0;

    await subject.reconnect();

    expect(calls).toEqual([`POST ${BASE}/start?config=metadata`]);
  });

  it.each(['/reset', '/start', '/change', '/stop'])('accepts only 200 from %s', async (path) => {
    // The control API promises with a 200 that the new state is being served. A 202 is a promise of
    // nothing of the kind, and a scenario racing it blames the provider.
    statuses.set(path, 202);
    if (path === '/start') {
      statuses.set('/reset', 404);
    }
    const subject = control();
    const call = {
      '/reset': () => subject.prepareScenario(),
      '/start': () => subject.prepareScenario(),
      '/change': () => subject.changeFlag(),
      '/stop': () => subject.disconnect(),
    }[path as '/reset' | '/start' | '/change' | '/stop'];

    await expect(call()).rejects.toThrow(new RegExp(`POST ${path}.* returned 202`));
  });

  it('fails loudly on an unexpected status', async () => {
    // Silence would leave the scenario running against a backend in an unknown state and reporting
    // whatever it found as a conformance result.
    statuses.set('/change', 500);

    await expect(control().changeFlag()).rejects.toThrow(/returned 500/);
  });

  it('resolves the base URL lazily, so a mapped host port need not exist yet', () => {
    // runProviderTck is called at module load, while the control service's host port is only
    // assigned once the stack comes up.
    // Not a const, whatever prefer-const makes of a single assignment: the whole point is that the
    // thunk is called twice and sees a different answer each time, so the value cannot be known at
    // the declaration.
    // eslint-disable-next-line prefer-const
    let address: string | undefined;
    const subject = new HttpControl({
      baseUrl: () => {
        if (!address) {
          throw new Error('the stack is not up yet');
        }
        return `http://${address}`;
      },
    });

    // Constructing it must not call the thunk, and reporting must not fail because of it.
    expect(subject.description).toContain('not resolved yet');

    address = 'localhost:32768';
    expect(subject.description).toContain(BASE);
  });

  it('rejects a base URL with no scheme', async () => {
    // Container helpers commonly hand back "host:port", which URL parsing happily reads as a scheme
    // of its own rather than rejecting.
    const subject = new HttpControl({ baseUrl: 'localhost:32768' });

    await expect(subject.changeFlag()).rejects.toThrow(/must use http or https/);
  });

  describe('awaitReady', () => {
    it('accepts 200, which is the control API saying it is ready', async () => {
      await expect(control().awaitReady(1_000)).resolves.toBeUndefined();

      expect(calls).toEqual([`GET ${BASE}/healthz`]);
    });

    it('accepts 404, because /healthz is optional and an answer is itself the readiness signal', async () => {
      // Readiness falls back to "the control port accepts a connection", and it just did or this
      // request would not have been answered. The reference launchpad does not serve the path.
      statuses.set('/healthz', 404);

      await expect(control().awaitReady(1_000)).resolves.toBeUndefined();
    });

    it('retries 503, which is the specified "not ready yet"', async () => {
      statuses.set('/healthz', 503);
      let attempts = 0;
      const inner = globalThis.fetch;
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        attempts += 1;
        if (attempts === 3) {
          statuses.set('/healthz', 200);
        }
        return inner(input as string, init);
      }) as unknown as typeof fetch;

      await expect(control().awaitReady(5_000)).resolves.toBeUndefined();

      expect(attempts).toBe(3);
    });

    it('gives up with the last thing it saw, and says which knob raises the budget', async () => {
      // No provider has been constructed at this point, so a message about the control API is the
      // only honest report -- and the fix is nearly always the timeout rather than the stack.
      statuses.set('/healthz', 503);

      await expect(control().awaitReady(50)).rejects.toThrow(
        /did not become ready within 50ms; last attempt: HTTP 503/,
      );
      await expect(control().awaitReady(50)).rejects.toThrow(/raise startupTimeoutMs/);
    });

    it('treats an unreachable control API as not ready yet rather than as a failure', async () => {
      // The stack is still coming up; failing here would turn the first second of every
      // containerised run into a failed suite.
      let attempts = 0;
      globalThis.fetch = (async () => {
        attempts += 1;
        if (attempts < 2) {
          throw new Error('connect ECONNREFUSED');
        }
        return new Response(null, { status: 200 });
      }) as unknown as typeof fetch;

      await expect(control().awaitReady(5_000)).resolves.toBeUndefined();

      expect(attempts).toBe(2);
    });

    it('reports the connection error it kept failing with, not just that it timed out', async () => {
      globalThis.fetch = (async () => {
        throw new Error('connect ECONNREFUSED');
      }) as unknown as typeof fetch;

      await expect(control().awaitReady(50)).rejects.toThrow(/last attempt: GET .*\/healthz failed: connect/);
    });
  });

  it('can simulate an outage', () => {
    // The mirror of the InProcessControl assertion that it cannot: Capability.Stale is only honest
    // if the control behind it can take the backend away.
    expect(asConnectionControl(control())).toBeDefined();
  });
});
