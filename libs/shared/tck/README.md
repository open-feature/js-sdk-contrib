# OpenFeature Provider TCK (JavaScript)

A conformance suite any OpenFeature JavaScript provider can adopt to verify that it implements the
provider contract of the specification.

It is the JavaScript implementation of [Appendix F][appendix-f], which defines the scenarios, the
canonical flag set, the control API and the capability vocabulary every language's TCK shares.
**Read it for anything true of the suite rather than of this package.** Tracking issue:
[open-feature/spec#417][tracking].

**Status: proof of concept.** The scenario set covers each mechanism once rather than exhaustively;
expect breaking changes.

## Quick start

One call in one `.spec.ts` file. The suite owns the lifecycle — provider registration, event waits,
the per-scenario backend reset, teardown — so **if you find yourself writing test infrastructure,
that is a defect here.**

### A provider with a backend

Name a Compose file, say which container-internal ports the provider connects to, and build a
provider from the endpoint the suite discovers:

```ts
import { join } from 'node:path';
import { Capability, runContainerizedProviderTck } from '@openfeature/tck';

runContainerizedProviderTck({
  name: 'my-provider',
  composeFile: join(__dirname, 'docker-compose.yaml'),
  backendPorts: [8013],
  newProvider: (endpoint) => new MyProvider({ host: endpoint.host, port: endpoint.port(8013) }),
  newUnavailableProvider: () => new MyProvider({ host: 'localhost', port: 9999 }),
  // What this provider claims. Nothing is claimed by default.
  capabilities: [Capability.Lifecycle, Capability.UnavailableInit, Capability.Object],
});
```

That is the whole adoption. `testcontainers` is an **optional peer dependency** loaded on first use,
so install it — `npm i -D testcontainers` — if you use this entry point.

### A provider with no backend

An in-memory, environment-variable or file-based provider supplies its own `BackendControl` instead
of a Compose file; `InProcessControl` is the reference. A provider that _does_ have a backend drives
it through the control API instead.

```ts
import { Capability, InProcessControl, runProviderTck } from '@openfeature/tck';

const control = new InProcessControl();

runProviderTck({
  name: 'my-provider',
  control,
  newProvider: () => control.newProvider(),
  capabilities: [Capability.Events, Capability.ConfigurationChange, Capability.Object],
});
```

Every scenario becomes a Jest test, so a failure names a scenario. The feature files, flag set and
control-API document are **packaged with the library**: adoption needs no submodule.

> **One suite per file.** An extension step reaches the suite of its file through
> `clientUnderTest()`, so a second `runProviderTck` call in one file is refused. Two resolvers means
> two spec files.

## Options

### `runProviderTck`

| option                   | default | what it is                                               |
| ------------------------ | ------- | -------------------------------------------------------- |
| `name` **(req)**         | —       | suite name; the _configuration_ in a report              |
| `newProvider` **(req)**  | —       | builds the provider, once per scenario                   |
| `control` **(req)**      | —       | the `BackendControl` the steps drive                     |
| `newUnavailableProvider` | —       | a provider pointed at a dead backend, for `@unavailable` |
| `capabilities`           | none    | what this provider claims; see below                     |
| `knownDeviations`        | none    | defects that explain what you do not claim, or a failure |
| `extensionFeatures`      | —       | vendor features: a directory, a file, or a list          |
| `extensionSteps`         | —       | steps for words the canonical vocabulary lacks           |
| `includeTags`            | —       | run only extension scenarios carrying one of these tags  |
| `excludeTags`            | —       | skip extension scenarios carrying one of these tags      |
| `eventTimeoutMs`         | `12000` | time to observe a backend change                         |
| `readyTimeoutMs`         | `30000` | time to reach `READY`, `STALE` or `ERROR`                |

`eventTimeoutMs` is the knob that matters: set it to comfortably exceed your provider's worst-case
detection latency, or the suite reports timeouts that are really impatience.

A run has to execute the canonical set, so narrowing a suite's file fails it: `jest -t` on one
scenario, and equally `-t` or `it.only` on a test of your own in the same file. Keep tests you want to
run alone in another file. Some ways of leaving scenarios out go unseen; see [What a run
says](#what-a-run-says).

### `runContainerizedProviderTck`

Every `runProviderTck` option except `control`, which the suite builds, plus:

| option                   | default     | what it is                                            |
| ------------------------ | ----------- | ----------------------------------------------------- |
| `composeFile` **(req)**  | —           | path to the Compose file; pass an absolute one        |
| `backendPorts` **(req)** | —           | container-internal ports the **provider** connects to |
| `newProvider` **(req)**  | —           | builds the provider from a `BackendEndpoint`          |
| `backendService`         | `'backend'` | the service hosting the control API and the backend   |
| `controlPort`            | `8080`      | container-internal port of the control API            |
| `additionalPorts`        | `{}`        | extra service → ports, for a multi-service stack      |
| `backendConfiguration`   | `'default'` | the backend configuration passed to `POST /start`     |
| `startupTimeoutMs`       | `60000`     | budget for the stack to become reachable              |

`backendConfiguration` names the **backend's** configuration, not the provider's — `name` is what
feeds a report's `provider.configuration`. (Worth keeping apart in the spelling: three of the four
languages had taken the bare word `configuration` for the backend's, so it meant opposite things
depending on which suite you were reading.)

The Compose file must **not pin host ports**: the suite discovers the mapped ones after startup, and
the control port is mapped for you — listing it in `backendPorts` is refused. Ports are resolved
only where declared, and an undeclared one names the option to edit. The stack starts once and is
never restarted; `startupTimeoutMs` counts from `docker compose up`, so on a cold machine it
includes the image pull.

### Writing a control

**From a Compose file you write no control at all.** Otherwise `HttpControl` drives the
[control API](./spec/specification/assets/provider-tck/openapi/control-api.yaml) over the global
`fetch`, preferring `POST /reset` and falling back to `POST /start?config=default` on a `404` or
`501`. Its base URL is a **thunk** (`{ baseUrl: () => url }`), since a control port is usually mapped
dynamically and does not exist until the stack is up, whereas `runProviderTck` runs at module load.
A control may state **`backendType`** — `'http'`, `'in-process'` or `'custom'` — which is never
inferred from its concrete type. Saying nothing resolves to `'custom'`, so a control this suite does
not ship is reported as one the suite cannot vouch for rather than as the normative path it never
took. A conformance report carries it as `backend.backendType`.

Two further operations are **separate interfaces** a control implements or does not, rather than
methods it might no-op: `ConnectionControl` (`disconnect`/`reconnect`), and `ConfigurationControl`
(`serveConfiguration`), which `HttpControl` implements and `InProcessControl` cannot — a single
in-process flag set has no second configuration to offer. Not implementing one is the honest answer,
and the TCK turns the gap into a reported skip or a failure that names the fix.

## Declaring capabilities

Each scenario exercising an optional part of the contract carries a Gherkin tag, and a provider
claims what it supports (each name below is a member of `Capability`). **Nothing is claimed by
default**, and there is no "claim all": write the list out. A claim no canonical scenario can test is
refused before the run, naming what to claim with it: `@events` alone runs nothing, both its
scenarios needing `@configuration-change` or `@stale` as well.

| Capability            | Tag                     | Meaning                                                      |
| --------------------- | ----------------------- | ------------------------------------------------------------ |
| `Events`              | `@events`               | emits lifecycle events at all                                |
| `Lifecycle`           | `@lifecycle`            | initialises for real, both outcomes observable               |
| `Reinitialization`    | `@reinitialization`     | can be initialised again after `shutdown` (2.5.2 permits it) |
| `Stale`               | `@stale`                | enters `STALE` and emits `PROVIDER_STALE` on backend loss    |
| `ConfigurationChange` | `@configuration-change` | emits `PROVIDER_CONFIGURATION_CHANGED`                       |
| `Object`              | `@object`               | supports structured flag values                              |
| `Variants`            | `@variants`             | names the variant it resolved (2.2.4, a `SHOULD`)            |
| `DisabledFlags`       | `@disabled-flags`       | resolves a disabled flag to the caller's default             |
| `UnavailableInit`     | `@unavailable`          | errors instead of hanging against a dead backend             |
| `LargeIntegers`       | `@large-integers`       | resolves integers up to 2^53 − 1 exactly                     |
| `Targeting`           | `@targeting`            | resolves differently for a matching evaluation context       |
| `StandardReasons`     | `@standard-reasons`     | uses the standard reasons with the standard meanings         |
| `StringTyping`        | `@string-typing`        | a boolean or integer flag as a string is a mismatch          |
| `FullyTypedValues`    | `@fully-typed-values`   | the backend types floats and structures natively too         |
| `NumericCoercion`     | `@numeric-coercion`     | **not declarable here** — [see below](#javascript-notes)     |
| `Caching`             | `@caching`              | reserved; **not declarable** — no scenarios yet              |

Untagged scenarios are the basics: they always run. A scenario with tags runs only if every one of
its capabilities is claimed, and a claim is for all of the capability, one failing scenario of it
failing the run. **A scenario whose capability was not claimed is skipped, with the reason in the
test name — never passed:**

```
○ skipped Losing the backend makes the provider stale... — SKIPPED: not claimed: @stale @events
```

What to declare is [Appendix F's rules for declaring][appendix-f], and the decision is per scenario
rather than per tag. **Four reasons a capability can be absent**, all four live here, and a report's
reader has to tell them apart:

| absence                                       | example here                                    | who decides           | lifetime                 |
| --------------------------------------------- | ----------------------------------------------- | --------------------- | ------------------------ |
| the provider **declines**, as the spec allows | `@reinitialization` — 2.5.2 permits reuse       | the adopter           | the provider's own       |
| the backend lacks a **fixture**               | `@large-integers` on a testbed without its flag | the adopter           | temporary; revisit       |
| the capability is **reserved**                | `@caching` — no scenario carries the tag        | this library, refused | until scenarios land     |
| this SDK cannot **express** it                | `@numeric-coercion` — one numeric type          | this library, refused | until the Evaluation API |

Only the first two are yours to state, and only the first says anything about the provider's design.

**`@string-typing` and `@fully-typed-values` are a pair, and the point of the pair is that you can
declare one and withhold the other.** A backend that records a boolean and an integer natively but
keeps floats and structures as text — Flagsmith's `feature_state_value` is exactly that — declares
`@string-typing` and withholds `@fully-typed-values`. The two rows it can answer then run, and a
provider that stringifies them anyway fails in the results where it belongs; the two rows its store
genuinely cannot answer skip as a permitted absence. A fully typed backend declares both. One tag
over all four cases hid a real provider defect inside the permitted absence, which is why Appendix F
split them, and the general rule it drew from that is worth carrying: **a capability coarser than
the variation providers actually show will hide defects inside permitted absences.**

### `knownDeviations`

**A `knownDeviations` entry records a defect: something the provider is required to do and does
not.** It explains one of two things a run shows, a capability you do not claim or a basic scenario
that fails, and it never changes a result.

```ts
runProviderTck({
  // ...
  capabilities: [Capability.Variants /* ... */],
  knownDeviations: [
    // Why @stale is not claimed, where the reason is a defect rather than a choice.
    KnownDeviation.untracked(Capability.Stale, 'never leaves STALE when the backend returns'),
    // Why a basic scenario fails. The run still fails.
    KnownDeviation.tracked(
      { scenario: 'An unknown flag key returns the code default' },
      'https://github.com/acme/provider/issues/42',
      'an unknown flag is reported as a general error',
    ),
  ],
});
```

Naming a claimed capability is a configuration error, a claimed capability having to pass, and so is
naming a scenario that is not a basic one. A deviation whose scenario passes again is warned about at
the end of the run, naming the entry to remove; the run does not fail for it. Where the specification permits the choice, leaving the
capability unclaimed is the whole report. `summary` is required and the issue is not: two factories
rather than one optional argument, an omitted URL and an untracked defect being the same value and
very different claims.

## What a run says

A run tests one configuration of a provider and gives **two results**, and Jest fails when either one
does:

| result          | fails when                                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **conformance** | a basic scenario failed or did not run, or one whose capabilities are all claimed, or a claim had none that ran                                     |
| **own tests**   | a scenario of yours failed, a step is undefined, a file does not load or has no scenarios, or none ran and the capability gate skipped none of them |

Own scenarios that did not run are listed. Where none ran and the capability gate skipped at least one
of them, the own tests do not fail, and say "none ran" rather than "PASSED". Where only your tag
selection or a filter dropped them, they fail.

Each suite file ends by saying which, whether it passed or not, with the type of backend control and
every capability as **claimed**, **not claimed** or **not expressible** in JavaScript. A capability
that is not claimed and has a `MUST` behind it is marked: `@lifecycle`, `@unavailable`, `@object`.

"Ran" means Jest started the scenario. Only the capability gate may skip a canonical one, so `-t`,
`it.only` or a skip of any other kind leaves a run that does not pass. The suite turns
`jest.retryTimes` off for its own tests, so that no later attempt turns a failure into a pass.
**What the library cannot detect.** Jest runs no hooks of a block in which no test runs, so nothing
speaks up, and Jest succeeds, where:

- a filter matches nothing in the file;
- the call is inside a `describe.skip`, or otherwise made on a condition;
- the call is inside a `describe` of yours, and a filter or an `.only` selects only tests outside it.

So call `runProviderTck` at the top level of the file and unconditionally, and have the CI job check
Jest's results (`--json`): every suite file is in them, at least one TCK scenario ran in each, and no
TCK scenario is pending without the library's `— SKIPPED:` reason.

Nor does the library see everything that fails a test. **A Jest hook of your own that fails, or an
error thrown from your provider's background**, fails the test in Jest while the suite's own summary
may still say `PASSED`. Jest's exit code and results decide.

**Some failures leave no result at all.** Where a run-integrity check fails or cannot be performed, a
tag the library does not know on a canonical scenario, a reserved tag on any scenario, a capability
that gates nothing, or a canonical feature that cannot be read or bound, the suite file fails while
Jest collects it: nothing runs, neither result is printed, and nothing is reported. The same holds
for `extensionSteps` that do not load where there is no `extensionFeatures` for them: with no own tests
to fail, the configuration is wrong. A run in which no canonical scenario ran, because the backend
never started for instance, says "no result" as well. Neither kind of run writes a
[conformance report](#conformance-reports).

## Running it

The harness's own suites are Docker-free and run in the default build with `npx nx test tck`. An
adoption gets a **target of its own**, outside the default build — `npx nx tck providers-flagd`,
`npx nx tck providers-ofrep`. CI runs each as a job of its own, named `<provider> / tck`, when a pull
request changes the provider or anything shared. A provider is picked up by having a `tck` target, and
its job only informs until an empty `.tck-blocking` file in the provider's folder makes it block; what
speaks for and against blocking is [Appendix F, "Running the suite in CI"][appendix-f]. The job also
checks Jest's results, so that a suite file in which nothing ran fails it.

The exclusion from the default build is a Jest project of its own
under **`src/tck/`**, a sibling of the provider's `src/e2e/` rather than a child of it, reached only
by that target: each provider's unit project ignores `/src/tck/`, and flagd's pre-existing `e2e`
project no longer needs an ignore pattern at all, because the directory is no longer inside it.

A conformance suite is not a kind of e2e test, and the directory should not say it is. The two
answer different questions — the e2e suite tests the provider against its vendor's own harness, this
one tests it against the OpenFeature provider contract — and they mean different things by failure:
an e2e suite checks behaviour against the vendor's expectations, while a failing conformance run says
the provider does not do something the contract asks, whether or not a `knownDeviation` explains it. The practical effect is that selection stops being a convention: a
file is in `src/tck/` or it is not, where before it depended on one Jest config remembering to
ignore a subdirectory of another.

Both `tck` targets set `passWithNoTests: false`, overriding the workspace default, so a run that
collects nothing fails rather than going green — the failure mode a relocated suite has, and the
reason the setting is worth more after a move than before.

## Conformance reports

Set `TCK_REPORT_DIR` and each suite writes two files: an envelope at `<dir>/<name>.json`, conforming
to the [report schema][report-schema] in the specification, and the results it points at, at
`<dir>/<name>.ndjson`. Unset means no report, which is not an error; several suites in one run write
their own pair each, so flagd's two resolvers do not collide. It is an environment variable rather
than a `TckOptions` field so that emitting a report is a property of the _run_ rather than of the
code: whoever wants one sets it, and no adopter changes a line to publish one.

```console
$ TCK_REPORT_DIR=./reports npx jest
$ jq -r 'select(.testStepFinished).testStepFinished.testStepResult.status' reports/in-memory.ndjson \
    | sort | uniq -c
     50 PASSED
     15 SKIPPED
```

**Which runs get one.** A report is written after the suite's verdict, for a run that passed and for
one with a failed scenario. A run in which a canonical scenario should have run and did not — `jest
-t`, a backend that did not start — writes none, and neither does a run with no result. Each suite
removes the report an earlier run left at its place as soon as it starts, so what is there afterwards
is the last run's or nothing.

**The results are [Cucumber Messages][messages], not a format this project defines** — per-scenario
outcomes, tags, Scenario Outline row identity and the executed feature source are all specified
there already. The envelope carries only what Messages has no opinion about: what was tested, what
the provider claims, and whether the run passed. The stream is written first and the envelope second,
carrying a `sha256` digest of it, so an envelope never names results that have moved on.

**Every scenario appears exactly once**, whatever its outcome, including every scenario the
capability gate skipped — which is what makes Appendix F's rule checkable by a consumer rather than
dependent on the runner's summary. A scenario of yours that a filter left out is `SKIPPED`; an
extension file that does not load leaves no scenario behind, and shows in the verdict alone.
A scenario whose preparation or teardown failed, or did not finish, is `FAILED` even where its body
passed or never started; a failure of the suite's own teardown is in the stream's `testRunFinished`.

### Reading it

| Question                | Where the answer is                                                            |
| ----------------------- | ------------------------------------------------------------------------------ |
| what was in the suite   | one `Pickle` per scenario, one `TestCase` per pickle                           |
| the outcome             | `TestStepFinished.testStepResult.status`                                       |
| why it was skipped      | `TestStepFinished.testStepResult.message`                                      |
| the tags it carried     | `Pickle.tags`, `Examples`-block tags included                                  |
| which row of an outline | `Pickle.astNodeIds` — the second id is the `TableRow` in the `GherkinDocument` |
| what actually ran       | `Source`, verbatim                                                             |

`SKIPPED` is the only status either kind of skip gets — a second one is a status something
eventually reads as a pass — so **the message says which kind it was**, and a consumer reads that
rather than the status:

```
not claimed: @stale
not expressible in JavaScript: @numeric-coercion -- JavaScript has a single numeric type, so "a float requested as an integer" is not expressible
```

Only the first says anything about the provider, which is also why the envelope has no
`notApplicable` member: a capability that cannot hold in the _language_ is recorded once in
[Appendix F][appendix-f] rather than in every report.

A canonical scenario is identified in the stream by its path relative to the spec's asset directory
— `gherkin/errors.feature`, not a path relative to any repository root — and an extension scenario
under the reserved `extensions/` prefix. That partition is what a report consumer reads to tell the
two apart, and it is why extension scenarios do not count towards conformance.

In the envelope: `provider.name` is what the provider reports through its own metadata, while the
suite `name` is the _configuration_ tested, so one provider with two materially different modes
produces two reports that are not interchangeable. `declaration` is what the provider claims, and an
input to reading the results rather than a summary of them. `verdict` is the two results the run ended
with: `conformance`, and `ownTests` wherever the suite configures extension features or step
definitions. `knownDeviations` carries what the adoption declared, field for field, without the
entries whose scenario passed, and is **absent when there is none, never emitted as `[]`**: stating
none asserts that deviations were considered and none found, which no suite can know on the adopter's
behalf. `tck.specRevision` comes from [`src/lib/revision.ts`](./src/lib/revision.ts), generated from
the submodule at build time because the submodule is not part of the published package.

There is no per-capability verdict, deliberately. A roll-up is derivable from the declaration and
the stream, and a consumer computing one should count only test cases that _ran_: every scenario
carrying a capability can be skipped for a _different_ one, so counting tag presence reports a green
result for a question nobody asked.

## Extending the suite

A vendor usually has behaviour outside the shared contract — flagd's `fractional` targeting is the
motivating example. Rather than a parallel harness that reimplements the lifecycle and then drifts,
pass `extensionFeatures` (a directory, a file, or a list of either) and, for words the canonical
vocabulary lacks, `extensionSteps`: they run in the same `describe`, under the same lifecycle,
backend reset and capability gate. A directory is scanned **recursively** and ordered by entry name
at each level, so the run is identical everywhere; paths resolve against the runner's working
directory, so pass absolute ones.

A feature is identified by prefix and path, as Appendix F partitions them: `gherkin/errors.feature`
for a canonical one, `extensions/` and the path under the directory you named for yours, so
`extensions/evaluation.feature` is a second feature and replaces nothing. Refused, because it would
run a scenario twice or leave two features indistinguishable: a file inside the canonical asset
directory, one file named twice, and two files with the same path under `extensions/`.
**Your scenarios are your own tests, apart from conformance.** The canonical ones are bound to the
library's steps only, so nothing you define changes them, and what is wrong with yours fails yours and
leaves them to run: a failing scenario, a step nobody defines, one that matches a canonical step and
one of yours at once, a file that does not load. A reserved tag (`@caching`) on a scenario of yours is
not a failed test but a failed integrity check, which leaves no result (see "What a run says"): use a tag of your own.

Two things jest-cucumber would get wrong without a word are refused while the suite is planned: a
`Scenario Outline` whose later rows need another step definition than the first, the outline being
bound from its first row only, and tags on a `Rule`, which are dropped and would gate nothing.

A vendor step reaches the provider under test through the exported accessors, since it is registered
under a suite-scoped domain the adopter never sees. **Building a client of your own instead resolves
against a different provider** — one this suite never registered, so the step gets its default value
back and the scenario can pass against a `NoOpProvider`:

```ts
import { clientUnderTest, providerUnderTest } from '@openfeature/tck';

const vendorSteps: StepDefinitions = ({ then }) => {
  then(/^the split resolves "([^"]*)"$/, async (expected: string) => {
    expect(await clientUnderTest().getStringValue('fractional-flag', 'none')).toBe(expected);
  });
};
```

`providerUnderTest()` returns the provider itself, for a step whose subject is the provider's own
surface. Both throw before the scenario has registered one, which means before a
`Given a stable provider` step: put one in a `Background`.

### Vocabulary the canonical scenarios do not use

Four steps exist for extension feature files, which is why no canonical scenario contains them — and
they are shared rather than left to each adopter's glue so that the same feature file runs against
another language's binding, where the wording is the same:

| Step                                                                                     | What it asks                                                                                                                                                             |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Given a stable provider with "<name>" configuration`                                    | the backend serves one of its **own** named flag configurations, and the provider connects to it afterwards — one step, because the order is the whole point             |
| `Given a context with the following keys:`                                               | `key`, `type`, `value` rows; the type vocabulary adds `Long` and `StringList` to the flag types, for a targeting operator that reads a 64-bit number or a list           |
| `Then the <kind> event handler should have been executed with no <kind> event before it` | an event of one kind arrived, with no event of the other kind recorded before it — both kinds need a handler, since an absence nobody listened for is not an observation |
| `Then the resolved metadata should contain` / `Then the resolved metadata is empty`      | flag metadata of the last evaluation; `key`, `metadata_type`, `value` rows, which is the specification's own wording and columns                                         |

### Selecting among your own scenarios

One set of extension features is often run by more than one harness — an RPC mode and an in-process
mode of the same provider — where a scenario belongs to one of them. Tag them and name the tags:

```ts
extensionFeatures: join(__dirname, 'features'),
includeTags: ['@rpc'],
excludeTags: ['@fractional-v1'],
```

`includeTags` is a **filter, not a hint**: an extension scenario carrying none of its tags is
skipped, an untagged one included. `excludeTags` wins where the two overlap, and naming one tag in
both is refused. Each tag needs its leading `@`, and a capability tag is refused — what the provider
supports is `capabilities`' decision, and a second gate able to skip a declared capability's
scenarios could contradict it. **Canonical scenarios are exempt**: they are the conformance claim,
not an adoption's to deselect.

A deselected scenario is reported as skipped, naming the tag that deselected it, exactly as an
undeclared capability's is — and **ahead of** the capability declaration where both would apply, a
scenario the adoption deselected being one the suite never put to the provider rather than a
capability the provider withheld. Its steps still need definitions — jest-cucumber binds the vocabulary of
every scenario in the file, skipped or not — so each harness passes `extensionSteps` for the whole
set rather than for its own share of it.

## JavaScript notes

**`@numeric-coercion` cannot be asked of any provider in this language, and the library refuses it.**
`typeof 10` and `typeof 0.5` are both `'number'` and the Evaluation API exposes only
`getNumberDetails`, so requesting `float-flag` as an integer is indistinguishable from requesting it
as a float: there is no lossless coercion to permit and no lossy one to reject. Its scenarios are
skipped in every run naming that reason, and naming the capability is an error rather than a quiet
correction, so you cannot get this wrong. Accessor width is separate: JavaScript represents
2^53 − 1 exactly, so declare `@large-integers` unless your transport rounds it on the way. Neither
gets a field of its own in a report — four implementations built one and no adoption populated it.

**Timeouts.** `runProviderTck` raises Jest's per-test timeout for you, derived from your two
settings; `jest.setTimeout` after the call overrides it. Jest's 5 s default is below everything this
suite works to, so it was always the cap that fired first, and the harness's own timeouts — which
fail with a message naming what did not happen — were unreachable.

## Contributing: where the artifacts come from

The feature files, canonical flag set and control-API document are **not owned by this repository**:
they are the language-agnostic artifacts under `specification/assets/provider-tck/` in
[open-feature/spec][spec], consumed through a git submodule at `spec/` and **never copied**, so
changes belong upstream. Adopters need none of it — `nx package` copies them into the published
library — while contributors run `git submodule update --init libs/shared/tck/spec`, which the
`pullSpec` target behind `nx test tck` and `nx package tck` does for you. That target also
regenerates [`src/lib/revision.ts`](./src/lib/revision.ts), so the revision a report names is
refreshed by the same command that checks the artifacts out; the file is committed, because a plain
`jest` invocation does not go through Nx.

That dependency is a build-graph edge rather than a check. It covers runs through Nx; a plain `jest`
run reads whatever the checkout holds, and nothing yet compares the assets with the pin or records
which revision a run read. That gap is for the conformance report
([js-sdk-contrib#1610](https://github.com/open-feature/js-sdk-contrib/pull/1610)) to close: recording
the revision is not enough, it has to be compared with the assets where the scenarios run. The failure the edge exists to stop happened here once before it: a rebase moved the
gitlink, the working tree stayed on the previous pin, and the suite ran anyway, reporting
byte-identical numbers against the wrong assets.

**The edge has to be on every target that executes scenarios, not only on this library's.** It was
missing from the Flagsmith adoption's `tck` target while flagd's and OFREP's had it, so that suite
could run against whatever the submodule happened to hold and name whatever `revision.ts` happened
to say. Appendix F now states this as a `MUST`: the revision check belongs where the scenarios
execute, not only in the TCK implementation's own tests.

**Two things here still decline rather than fail, and both are recorded rather than fixed.**
`write-revision.js` returns without writing — and exits zero — when git is absent, when the
submodule is not checked out, or when git resolves some other repository; it then keeps the
committed revision, which is the right call for a source tree with no git metadata and the wrong one
for a linked worktree, where the answer it keeps can be a commit the assets on disk are not from.
And nothing compares the assets against the pin at run time at all: the closest guard is
[`scenarioRunner.spec.ts`](./src/lib/scenarioRunner.spec.ts)' "a canonical scenario for every
declarable capability", which catches a stale asset set only from `nx test tck` — the implementation's
own suite, not an adopter's run. What _is_ in force at execution time is the pair of vocabulary
checks in [`runProviderTck.ts`](./src/lib/runProviderTck.ts): a canonical tag this library does not
know fails the run, and so does a reserved tag a canonical scenario has started carrying. Those
catch assets that moved **ahead** of the vocabulary; neither catches assets that lag behind it.

## Known gaps

[Appendix F][appendix-f] carries the suite's gaps — context passthrough beyond the targeting key,
per-flag control operations, caching, hooks, flag metadata, `@stale`'s lack of Docker-free coverage
in any language, and the requirements not yet covered. Two are worth naming here because the
appendix does not:

- **`POST /restart` is unused**, so `ConnectionControl` has no `disconnectFor` and there is no step
  for a bounded outage: no current scenario needs one. A scenario cares that the provider went
  stale, then errored, then came back ready, and awaiting those three events _is_ the wait — a
  seconds argument would add a second, unrelated clock to it. For the same reason there is no step
  asserting that an event did **not** fire: an absence holds only over a stretch of time, so such a
  step either slows every run down or passes because nothing has arrived yet. The ordering step
  above asks the same question as a fact about what was recorded. What would bring `/restart` back
  is a `@caching` scenario asserting what a stale provider serves _during_ an outage, which needs
  its preservation of flag state.
- **Neither adoption suite compiles in the default build**, which Appendix F asks for — two of two,
  by one mechanism each. `nx package` typechecks against the provider's `tsconfig.lib.json`; OFREP's
  adoption is a single `*.spec.ts` and falls out under `src/**/*.spec.ts`, while flagd's is named by
  `./src/tck` in that file's `exclude`. `nx test` ignores `/src/tck/` in both and ESLint here is not
  type-aware, so `npx nx tck providers-<name>` is the only thing that compiles its own suite.

  flagd's exclusion is explicit because moving the adoption out of `src/e2e/` made it necessary, and
  that is worth recording because it is the shape of the gap rather than an accident of it. The
  wholesale `./src/e2e` exclusion stopped covering the suite, `suite.ts` fell _into_ the library
  build, and the build failed with thirteen errors — none in the adoption's own code. A library
  build compiles what gets published, so it sets `types: []` and `module: ES6`; the conformance
  harness is a test library whose exported entry point calls `describe`, `test` and `jest`. An
  adoption cannot join a library build, so "compiles in the default build" cannot mean `nx package`
  here, however the directories are arranged.

  Note which way that failed. A path-based boundary changes what a build _contains_, as a side
  effect of where files sit; here it added the suite to a build that cannot compile it, and said so.
  The same hazard in the other direction is silent — a suite dropped out of every build typechecks
  nowhere and nothing fails — which is what makes the loud version the lucky one.

  What "compiles in the default build" can mean here is a
  `tsc --noEmit -p <provider>/tsconfig.spec.json` step, and the move makes a narrower one possible:
  the conformance suite is now a directory nothing else is in, so a config over `src/tck` alone
  expresses "typecheck the adoption" — where before, the smallest thing that covered it was
  `./src/e2e`, which took answerability for the pre-existing e2e files with it. That was the cost
  this bullet used to name, and it is no longer forced. Both adoptions pass
  `tsc --noEmit -p tsconfig.spec.json` today; nothing in the default build runs it.

[appendix-f]: https://github.com/open-feature/spec/blob/main/specification/appendix-f-provider-conformance.md
[messages]: https://github.com/cucumber/messages
[report-schema]: https://github.com/open-feature/spec/blob/main/specification/assets/provider-tck/report/conformance-report.schema.json
[spec]: https://github.com/open-feature/spec
[tracking]: https://github.com/open-feature/spec/issues/417
