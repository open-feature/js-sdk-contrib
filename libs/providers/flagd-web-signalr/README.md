# flagd-web provider over SignalR

OpenFeature web provider that evaluates flags over a [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) connection instead of the connect/gRPC protocol used by [`@openfeature/flagd-web-provider`](../flagd-web).

It is intended for environments where SignalR is the realtime transport of choice (ASP.NET, Azure SignalR Service) and gRPC-Web is not available. flagd does not speak SignalR, so a hub is required in front of it (see [Hub contract](#hub-contract)).

## Installation

```
$ npm install @openfeature/flagd-web-signalr-provider
```

Required peer dependencies:

```
$ npm install @openfeature/web-sdk
```

## Usage

```typescript
import { OpenFeature } from '@openfeature/web-sdk';
import { FlagdWebSignalRProvider } from '@openfeature/flagd-web-signalr-provider';

await OpenFeature.setProviderAndWait(
  new FlagdWebSignalRProvider({
    host: 'myapp.com',
    hubPath: 'flagd',
    connectionOptions: { accessTokenFactory: () => getToken() },
  }),
);
```

| Option            | Default | Description                          |
| ----------------- | ------- | ------------------------------------ |
| host              |         | server host                          |
| port              | 443     | server port                          |
| tls               | true    | use https                            |
| hubPath           | `flagd` | path of the SignalR hub              |
| maxRetries        | 0       | 0 = unlimited, negative = no retries |
| maxDelay          | 60000   | maximum delay between retries, in ms |
| connectionOptions |         | SignalR `IHttpConnectionOptions`     |

Flags are resolved in bulk and cached. The cache is refreshed on context change, on `configuration_change` and after a reconnection. While disconnected, cached values are returned with reason `CACHED`.

## Hub contract

| Direction       | Name                   | Payload                                      |
| --------------- | ---------------------- | -------------------------------------------- |
| client → server | `ResolveAll` (invoke)  | `{ context }` → `{ flags: { [key]: Flag } }` |
| server → client | `configuration_change` | `{ flags?: { [key]: any } }`                 |

`Flag` is `{ value, reason?, variant?, metadata? }`; the type is inferred from `value` (boolean, string, number, object). The hub should omit disabled flags.

A reference implementation of such a hub, bridging a flagd gRPC service to SignalR (self-hosted or through Azure SignalR Service), is available in [sbailleul/flagd-signalr](https://github.com/sbailleul/flagd-signalr).

## Building

Run `nx package providers-flagd-web-signalr` to build the library.

## Running unit tests

Run `nx test providers-flagd-web-signalr` to execute the unit tests via [Jest](https://jestjs.io).
