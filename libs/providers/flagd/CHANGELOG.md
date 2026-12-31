# Changelog

## [0.18.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.18.1...flagd-provider-v0.18.2) (2026-12-31)


### 🐛 Bug Fixes

* **flagd:** stop reconnecting after disconnect ([#1589](https://github.com/open-feature/js-sdk-contrib/issues/1589)) ([0de6a9a](https://github.com/open-feature/js-sdk-contrib/commit/0de6a9a80ba83959c415dc918d4868891d7233d0))

## [0.18.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.18.0...flagd-provider-v0.18.1) (2026-12-24)


### `resolve` targeting operator

This release adds support for `resolve`, a terminal targeting operator: wherever a rule would return a variant name, it can return `resolve` instead, ending evaluation with that variant plus a custom reason and metadata ([ADR](https://github.com/open-feature/flagd/blob/main/docs/architecture-decisions/targeting-variant-metadata.md)).

Currently every rule-driven result reports `TARGETING_MATCH`, so consumers can't tell which branch of a rule fired, or why. With `resolve`, each branch can say so, e.g. reason `BETA_TESTER` with `details: "internal beta list"`.

> [!IMPORTANT]
> Upgrade flagd and all in-process providers before using `resolve` in flag configurations. Older versions don't support it, and fail to evaluate flags that use it.

See [flagd/#2090](https://github.com/open-feature/flagd/issues/2090) for the supported versions.

### 🐛 Bug Fixes

* **flagd:** preserve sub-second precision in `gRPC` retry backoff ([#1663](https://github.com/open-feature/js-sdk-contrib/issues/1663)) ([f0842fb](https://github.com/open-feature/js-sdk-contrib/commit/f0842fb5a6cbbe58e8ce020975e5a3910e202dee))


### ✨ New Features

* **flagd-core:** add resolve operator ([#1669](https://github.com/open-feature/js-sdk-contrib/issues/1669)) ([19cc759](https://github.com/open-feature/js-sdk-contrib/commit/19cc7590ee7cdbaa13df28354dd5122b2fd4ec2d))

## [0.18.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.17.0...flagd-provider-v0.18.0) (2026-10-22)


### ⚠ BREAKING CHANGES

* **flagd:** accept custom channel credentials (options type change) ([#1630](https://github.com/open-feature/js-sdk-contrib/issues/1630))

### ✨ New Features

* **flagd:** accept custom channel credentials (options type change) ([#1630](https://github.com/open-feature/js-sdk-contrib/issues/1630)) ([ecdb11f](https://github.com/open-feature/js-sdk-contrib/commit/ecdb11f2907c2fc8c86eef27b9faa45d3c81175c))

## [0.17.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.16.1...flagd-provider-v0.17.0) (2026-10-15)


### ⚠ BREAKING CHANGES

* bucket on any context type; (fractional re-assignment) ([#1636](https://github.com/open-feature/js-sdk-contrib/issues/1636))

### ✨ New Features

* bucket on any context type; (fractional re-assignment) ([#1636](https://github.com/open-feature/js-sdk-contrib/issues/1636)) ([e8fa0aa](https://github.com/open-feature/js-sdk-contrib/commit/e8fa0aa7f0bd3fe364db3bec9e3c6454d317b308))

## [0.16.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.16.0...flagd-provider-v0.16.1) (2026-08-20)


### 🐛 Bug Fixes

* correct grace-period/max-retry-backoff defaults to prevent log spam ([#1603](https://github.com/open-feature/js-sdk-contrib/issues/1603)) ([a633c51](https://github.com/open-feature/js-sdk-contrib/commit/a633c511054e858cda8fbe13c93434e199447f14))

## [0.16.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.15.1...flagd-provider-v0.16.0) (2026-06-02)


### ⚠ BREAKING CHANGES

* DISABLED is a successful evaluation (still defaults) ([#1558](https://github.com/open-feature/js-sdk-contrib/issues/1558))

### ✨ New Features

* DISABLED is a successful evaluation (still defaults) ([#1558](https://github.com/open-feature/js-sdk-contrib/issues/1558)) ([198c928](https://github.com/open-feature/js-sdk-contrib/commit/198c92840e5bbf80b300f3f585250897ea1b24e3))

## [0.15.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.15.0...flagd-provider-v0.15.1) (2026-05-01)


### 🐛 Bug Fixes

* various custom operator conformance fixes ([#1519](https://github.com/open-feature/js-sdk-contrib/issues/1519)) ([12cdd7f](https://github.com/open-feature/js-sdk-contrib/commit/12cdd7fc3bd175ea7d0c58169994c13cbacf6c65))

## [0.15.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.14.0...flagd-provider-v0.15.0) (2026-04-01)


### ⚠ BREAKING CHANGES

* fractional bucketing improvements ([#1501](https://github.com/open-feature/js-sdk-contrib/issues/1501))

### ✨ New Features

* fractional bucketing improvements ([#1501](https://github.com/open-feature/js-sdk-contrib/issues/1501)) ([8dd11d5](https://github.com/open-feature/js-sdk-contrib/commit/8dd11d58b488dbec229e28794e257aaef256406d))

## [0.14.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.13.4...flagd-provider-v0.14.0) (2026-03-11)


### ⚠ BREAKING CHANGES

* graceful fallback to code default ([#1461](https://github.com/open-feature/js-sdk-contrib/issues/1461))

### ✨ New Features

* **flagd-core:** pre-compile AJV validators for edge runtime compatibility (1/2) ([#1481](https://github.com/open-feature/js-sdk-contrib/issues/1481)) ([44dc9ab](https://github.com/open-feature/js-sdk-contrib/commit/44dc9ab771dd0adfb78d85a69b4a982dba23d28a))
* graceful fallback to code default ([#1461](https://github.com/open-feature/js-sdk-contrib/issues/1461)) ([d314df9](https://github.com/open-feature/js-sdk-contrib/commit/d314df90df26b7f7d5ae1e2a298e2cd4b844b288))

## [0.13.4](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.13.3...flagd-provider-v0.13.4) (2026-02-12)


### 🐛 Bug Fixes

* grpc not retrying UNAVAILABLE/UNKNOWN, e2e test stability ([#1457](https://github.com/open-feature/js-sdk-contrib/issues/1457)) ([7213189](https://github.com/open-feature/js-sdk-contrib/commit/72131894982441381d745ba184fbe53ae8041dde))
* stream stability when connecting (wait4Ready) ([#1458](https://github.com/open-feature/js-sdk-contrib/issues/1458)) ([ca3c16a](https://github.com/open-feature/js-sdk-contrib/commit/ca3c16a37b4a8b1089cc2634e53f4ff04013896b))


### ✨ New Features

* Add  FLAGD_STREAM_DEADLINE_MS parameter ([#1430](https://github.com/open-feature/js-sdk-contrib/issues/1430)) ([be6f2f9](https://github.com/open-feature/js-sdk-contrib/commit/be6f2f914b0a3e529c8e92a970916d5158af3a8f))
* Add custom certPath support ([#1405](https://github.com/open-feature/js-sdk-contrib/issues/1405)) ([8163190](https://github.com/open-feature/js-sdk-contrib/commit/81631908a94f107b61b298d19e1814dbd0150a13))
* Add FLAGD_SYNC_PORT support for in-process providers with backwards compatibility ([#1413](https://github.com/open-feature/js-sdk-contrib/issues/1413)) ([8feffee](https://github.com/open-feature/js-sdk-contrib/commit/8feffee5029e37b2d3c8b7f94b959587f836ddea))
* Add retry backoff to grpc connections ([#1437](https://github.com/open-feature/js-sdk-contrib/issues/1437)) ([4afe11a](https://github.com/open-feature/js-sdk-contrib/commit/4afe11acef569775f6317eba018a3d6e40effc19))
* Add support for environment variables for OFREP provider config… ([#1450](https://github.com/open-feature/js-sdk-contrib/issues/1450)) ([19c82bd](https://github.com/open-feature/js-sdk-contrib/commit/19c82bdbb2a4926ec7044e497bb7c4f75f210340))
* Add tests for config feature ([#1407](https://github.com/open-feature/js-sdk-contrib/issues/1407)) ([1bccd11](https://github.com/open-feature/js-sdk-contrib/commit/1bccd1116d733eda444c88765085c7bb5da8f352))
* **flagd:** add flagd-selector gRPC metadata header ([#1399](https://github.com/open-feature/js-sdk-contrib/issues/1399)) ([772457a](https://github.com/open-feature/js-sdk-contrib/commit/772457a8c5ccefb932ce19e093699926085ebb4e))
* Implement FATAL status codes option ([#1447](https://github.com/open-feature/js-sdk-contrib/issues/1447)) ([e020cce](https://github.com/open-feature/js-sdk-contrib/commit/e020cceed3382ddec17d1e4911c1b91c477c0738))
* Implement gRPC keepAlive param ([#1288](https://github.com/open-feature/js-sdk-contrib/issues/1288)) ([#1438](https://github.com/open-feature/js-sdk-contrib/issues/1438)) ([9dc7355](https://github.com/open-feature/js-sdk-contrib/commit/9dc7355ea2c202c47404193e1853f2e418bb53fc))
* Implement retryGracePeriod param ([#1289](https://github.com/open-feature/js-sdk-contrib/issues/1289)) ([#1445](https://github.com/open-feature/js-sdk-contrib/issues/1445)) ([d8104fa](https://github.com/open-feature/js-sdk-contrib/commit/d8104fa4fdc0d58708748a2c05cf94d90d89b1d7))
* support no default variant  ([#1354](https://github.com/open-feature/js-sdk-contrib/issues/1354)) ([f2efa55](https://github.com/open-feature/js-sdk-contrib/commit/f2efa559410751dfab80f1e749a86dc04703189c))
* Use SyncContext from SyncFlagsResponse instead of Metadata Request ([#1401](https://github.com/open-feature/js-sdk-contrib/issues/1401)) ([17fd726](https://github.com/open-feature/js-sdk-contrib/commit/17fd726871fca1e33855651fb465388d7d083e64))

## [0.13.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.13.2...flagd-provider-v0.13.3) (2025-02-07)


### ✨ New Features

* support proxy routing via gRPC default_authority ([#1202](https://github.com/open-feature/js-sdk-contrib/issues/1202)) ([4e0db2a](https://github.com/open-feature/js-sdk-contrib/commit/4e0db2abda828151603ab943c0046536c8d2aa8d))


### 🧹 Chore

* **deps:** update libs/providers/flagd/schemas digest to bb76343 ([#1168](https://github.com/open-feature/js-sdk-contrib/issues/1168)) ([2304efe](https://github.com/open-feature/js-sdk-contrib/commit/2304efebe4c05672b479e983adba1526239b1a1d))
* **deps:** update libs/providers/flagd/spec digest to 5b07065 ([#1189](https://github.com/open-feature/js-sdk-contrib/issues/1189)) ([215c983](https://github.com/open-feature/js-sdk-contrib/commit/215c983d7c71c0f9d4e711d3e359171a36b7a59a))

## [0.13.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.13.1...flagd-provider-v0.13.2) (2025-01-10)


### ✨ New Features

* **flagd:** add flag metadata ([#1151](https://github.com/open-feature/js-sdk-contrib/issues/1151)) ([b1c6d23](https://github.com/open-feature/js-sdk-contrib/commit/b1c6d235565f6cce02519d7c08bb6ad2dd791332))


### 🧹 Chore

* **deps:** update dependency @grpc/grpc-js to ~1.8.0 || ~1.9.0 || ~1.10.0 || ~1.11.0 ([#1023](https://github.com/open-feature/js-sdk-contrib/issues/1023)) ([f2247d3](https://github.com/open-feature/js-sdk-contrib/commit/f2247d3adfa33b0b5bcc7d07184d6c6bca534ee6))
* **deps:** update dependency @grpc/grpc-js to ~1.8.0 || ~1.9.0 || ~1.10.0 || ~1.11.0 || ~1.12.0 ([#1064](https://github.com/open-feature/js-sdk-contrib/issues/1064)) ([1e8eca8](https://github.com/open-feature/js-sdk-contrib/commit/1e8eca8409e4e09196b9044a97268972ddd66c2f))
* **deps:** update ghcr.io/open-feature/flagd-testbed docker tag to v0.5.13 ([#1068](https://github.com/open-feature/js-sdk-contrib/issues/1068)) ([75c5b10](https://github.com/open-feature/js-sdk-contrib/commit/75c5b10feec2165c6f2f176bcde011e78f9791d0))
* **deps:** update ghcr.io/open-feature/flagd-testbed docker tag to v0.5.20 ([#1137](https://github.com/open-feature/js-sdk-contrib/issues/1137)) ([f5f110c](https://github.com/open-feature/js-sdk-contrib/commit/f5f110c1ac41cd1a556de5aaa4c198f4fcba3ccf))
* **deps:** update ghcr.io/open-feature/flagd-testbed docker tag to v0.5.21 ([#1155](https://github.com/open-feature/js-sdk-contrib/issues/1155)) ([1150c9b](https://github.com/open-feature/js-sdk-contrib/commit/1150c9b818fc9e9a2fac542bca08377cdb90211e))
* **deps:** update ghcr.io/open-feature/flagd-testbed-unstable docker tag to v0.5.13 ([#1073](https://github.com/open-feature/js-sdk-contrib/issues/1073)) ([bfadf65](https://github.com/open-feature/js-sdk-contrib/commit/bfadf65eebf8002bf4761a7ae223027295cc545c))
* **deps:** update ghcr.io/open-feature/flagd-testbed-unstable docker tag to v0.5.20 ([#1138](https://github.com/open-feature/js-sdk-contrib/issues/1138)) ([d54c9a9](https://github.com/open-feature/js-sdk-contrib/commit/d54c9a938c5456d7e1bde684cf6bfed8b08a759d))
* **deps:** update ghcr.io/open-feature/flagd-testbed-unstable docker tag to v0.5.21 ([#1159](https://github.com/open-feature/js-sdk-contrib/issues/1159)) ([4e0c983](https://github.com/open-feature/js-sdk-contrib/commit/4e0c9839cc631f62d29778005bb5751b5e770f9e))
* **deps:** update ghcr.io/open-feature/sync-testbed docker tag to v0.5.13 ([#1074](https://github.com/open-feature/js-sdk-contrib/issues/1074)) ([194bafb](https://github.com/open-feature/js-sdk-contrib/commit/194bafbabcdea7e02001754377ba72c16d10d759))
* **deps:** update ghcr.io/open-feature/sync-testbed docker tag to v0.5.20 ([#1139](https://github.com/open-feature/js-sdk-contrib/issues/1139)) ([401b310](https://github.com/open-feature/js-sdk-contrib/commit/401b3102ffe9803584344ad50ff77ceed7ecf472))
* **deps:** update ghcr.io/open-feature/sync-testbed docker tag to v0.5.21 ([#1160](https://github.com/open-feature/js-sdk-contrib/issues/1160)) ([45a9b03](https://github.com/open-feature/js-sdk-contrib/commit/45a9b030e15efe8121fa05aca58fec76b2c63b84))
* **deps:** update ghcr.io/open-feature/sync-testbed-unstable docker tag to v0.5.13 ([#1075](https://github.com/open-feature/js-sdk-contrib/issues/1075)) ([3a97b36](https://github.com/open-feature/js-sdk-contrib/commit/3a97b36bf77b813effbf80d00e4a87b54e7de320))
* **deps:** update libs/providers/flagd/schemas digest to 37baa2c ([#1149](https://github.com/open-feature/js-sdk-contrib/issues/1149)) ([f3c2c8e](https://github.com/open-feature/js-sdk-contrib/commit/f3c2c8efc30dc3c55c87446b30b4bb462b0220a0))
* **deps:** update libs/providers/flagd/schemas digest to b81a56e ([#1132](https://github.com/open-feature/js-sdk-contrib/issues/1132)) ([cd069da](https://github.com/open-feature/js-sdk-contrib/commit/cd069da13aecec9abe44113802d70a44dfebc8d6))
* **deps:** update libs/providers/flagd/spec digest to d261f68 ([#1150](https://github.com/open-feature/js-sdk-contrib/issues/1150)) ([4366710](https://github.com/open-feature/js-sdk-contrib/commit/43667107c1e9202b0dbcb2e44abbf5de0feb1e06))
* **deps:** update libs/providers/flagd/spec digest to ed0f9ef ([#1133](https://github.com/open-feature/js-sdk-contrib/issues/1133)) ([938d3a1](https://github.com/open-feature/js-sdk-contrib/commit/938d3a108488016df14d82abaa8a2c400bbc75f3))
* removing build dependencies and using testcontainers for container spin up ([#982](https://github.com/open-feature/js-sdk-contrib/issues/982)) ([2d64331](https://github.com/open-feature/js-sdk-contrib/commit/2d6433101b76ba9ad266095fe31b58314f82a105))
* update nx packages ([#1147](https://github.com/open-feature/js-sdk-contrib/issues/1147)) ([7f310fe](https://github.com/open-feature/js-sdk-contrib/commit/7f310fe87101b8aa793e1436e63c7602ccc202e3))
* various gherkin improvements for e2e tests ([#1008](https://github.com/open-feature/js-sdk-contrib/issues/1008)) ([40abd8e](https://github.com/open-feature/js-sdk-contrib/commit/40abd8eca76b47bb5c084b377302821968acd19c))

## [0.13.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.13.0...flagd-provider-v0.13.1) (2024-07-08)


### 🐛 Bug Fixes

* **deps:** update dependency @openfeature/flagd-core to ~0.2.0 ([#880](https://github.com/open-feature/js-sdk-contrib/issues/880)) ([f15909f](https://github.com/open-feature/js-sdk-contrib/commit/f15909ff6fb32fd423233ad77d57f21b265ec61a))


### ✨ New Features

* Change fractional custom op from percentage-based to relative weighting. [#946](https://github.com/open-feature/js-sdk-contrib/issues/946) ([#954](https://github.com/open-feature/js-sdk-contrib/issues/954)) ([0e9bc84](https://github.com/open-feature/js-sdk-contrib/commit/0e9bc842cf09de12e8445dcb4e0e8b3623c66099))
* Default port to 8015 if in-process resolver is used. [#936](https://github.com/open-feature/js-sdk-contrib/issues/936) ([#937](https://github.com/open-feature/js-sdk-contrib/issues/937)) ([53c4077](https://github.com/open-feature/js-sdk-contrib/commit/53c4077f84a1976d69c3846a0049619a1dfa6607))


### 🧹 Chore

* fix e2e test ([#977](https://github.com/open-feature/js-sdk-contrib/issues/977)) ([29a6735](https://github.com/open-feature/js-sdk-contrib/commit/29a673553f93ecae1adcec0d3d23a6e77363d3f5))
* fix fractional tests ([#984](https://github.com/open-feature/js-sdk-contrib/issues/984)) ([6a54935](https://github.com/open-feature/js-sdk-contrib/commit/6a54935f3bbff99d1abc8599f667cda7b0a6efe4))
* loosen some test assertions, fix e2e matcher ([#933](https://github.com/open-feature/js-sdk-contrib/issues/933)) ([8def607](https://github.com/open-feature/js-sdk-contrib/commit/8def6072c5d29eaf81d7262b6878cb3d6ff40483))
* remove explicit dep, use root ([#917](https://github.com/open-feature/js-sdk-contrib/issues/917)) ([a8c0be1](https://github.com/open-feature/js-sdk-contrib/commit/a8c0be1810a4baef62fcd453a57acd3edd3155d0))

## [0.13.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.12.0...flagd-provider-v0.13.0) (2024-04-17)


### ⚠ BREAKING CHANGES

* allow overrides for fractional seed ([#870](https://github.com/open-feature/js-sdk-contrib/issues/870))

### ✨ New Features

* allow overrides for fractional seed ([#870](https://github.com/open-feature/js-sdk-contrib/issues/870)) ([6c376b2](https://github.com/open-feature/js-sdk-contrib/commit/6c376b2f525be04c15b5c3bd32d89cc9c4c66729))


### 🧹 Chore

* Lint Fix Providers ([#837](https://github.com/open-feature/js-sdk-contrib/issues/837)) ([8c6c46b](https://github.com/open-feature/js-sdk-contrib/commit/8c6c46b5f8f72c5a292af7e5ff8ad8d710982554))

## [0.12.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.11.1...flagd-provider-v0.12.0) (2024-03-16)


### ⚠ BREAKING CHANGES

* update OpenFeature SDK peer ([#798](https://github.com/open-feature/js-sdk-contrib/issues/798))

### ✨ New Features

* update OpenFeature SDK peer ([#798](https://github.com/open-feature/js-sdk-contrib/issues/798)) ([ebd16b9](https://github.com/open-feature/js-sdk-contrib/commit/ebd16b9630bcc6b253a7061a144e8d476cd8b586))


### 📚 Documentation

* fix resolve type environment variable ([eaf7788](https://github.com/open-feature/js-sdk-contrib/commit/eaf7788e028a0c91cab4d6bf5b5645456aef0904))

## [0.11.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.11.0...flagd-provider-v0.11.1) (2024-02-15)


### ✨ New Features

* use updated proto ([#770](https://github.com/open-feature/js-sdk-contrib/issues/770)) ([5405af5](https://github.com/open-feature/js-sdk-contrib/commit/5405af57d0ecaa64796dc87c90e98d83fe246e6c))

## [0.11.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.5...flagd-provider-v0.11.0) (2024-02-14)


### ⚠ BREAKING CHANGES

* use new eval/sync protos (requires flagd v0.7.3+)  ([#762](https://github.com/open-feature/js-sdk-contrib/issues/762))

### 🐛 Bug Fixes

* init in-process error, throw on invalid rules ([#767](https://github.com/open-feature/js-sdk-contrib/issues/767)) ([e9f9e74](https://github.com/open-feature/js-sdk-contrib/commit/e9f9e74d66e9f8666eebb8d06141fce713c7914c))


### ✨ New Features

* use new eval/sync protos (requires flagd v0.7.3+)  ([#762](https://github.com/open-feature/js-sdk-contrib/issues/762)) ([4da9deb](https://github.com/open-feature/js-sdk-contrib/commit/4da9deb48c6bd0c106b176fc7e3730cf50e60b6d))


### 🧹 Chore

* **deps:** update dependency @grpc/grpc-js to ~1.8.0 || ~1.9.0 || ~1.10.0 ([#764](https://github.com/open-feature/js-sdk-contrib/issues/764)) ([c05bf9d](https://github.com/open-feature/js-sdk-contrib/commit/c05bf9d8b5980f60611e92a2bab024306e397ec0))

## [0.10.5](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.4...flagd-provider-v0.10.5) (2024-01-30)


### ✨ New Features

* add offline mode file path env ([#751](https://github.com/open-feature/js-sdk-contrib/issues/751)) ([4ff73e7](https://github.com/open-feature/js-sdk-contrib/commit/4ff73e787693cd2e783200e6c165352a2906185b))

## [0.10.4](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.3...flagd-provider-v0.10.4) (2024-01-10)


### ✨ New Features

* add flag metadata to in-process evaluator ([#709](https://github.com/open-feature/js-sdk-contrib/issues/709)) ([2a4c50b](https://github.com/open-feature/js-sdk-contrib/commit/2a4c50b9675ca01d2c1976ddfa1b2b080bb90488))
* add offline mode, fix in-process connection edge cases ([#708](https://github.com/open-feature/js-sdk-contrib/issues/708)) ([3d56225](https://github.com/open-feature/js-sdk-contrib/commit/3d5622594befde03e74fafc7857cd7cd49ceeb59))


### 🧹 Chore

* fix lint issues and bump server sdk version ([#715](https://github.com/open-feature/js-sdk-contrib/issues/715)) ([bd57177](https://github.com/open-feature/js-sdk-contrib/commit/bd571770f3a1a01bd62663dc3473273449f96c5c))

## [0.10.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.2...flagd-provider-v0.10.3) (2023-12-13)


### 🧹 Chore

* improve logger, parsing and add helpers ([#689](https://github.com/open-feature/js-sdk-contrib/issues/689)) ([fa0a238](https://github.com/open-feature/js-sdk-contrib/commit/fa0a238bc4533e431e2c2969303866e74f4f181f))
* update min flagd core to ~0.1.4 ([9afcc19](https://github.com/open-feature/js-sdk-contrib/commit/9afcc194e473fcc37efca5c6eb2d21a1dc71f567))

## [0.10.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.1...flagd-provider-v0.10.2) (2023-12-12)


### 🐛 Bug Fixes

* hanging grpc handles after shutdown ([#683](https://github.com/open-feature/js-sdk-contrib/issues/683)) ([848d7ae](https://github.com/open-feature/js-sdk-contrib/commit/848d7ae844ced7938531c9606bdbddb8fa68a2d7))

## [0.10.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.10.0...flagd-provider-v0.10.1) (2023-12-06)


### 🐛 Bug Fixes

* "in" op error, update core ([#675](https://github.com/open-feature/js-sdk-contrib/issues/675)) ([69944a8](https://github.com/open-feature/js-sdk-contrib/commit/69944a8117625b83704284e35a2ad807c63f8420))

## [0.10.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.9.0...flagd-provider-v0.10.0) (2023-11-28)


### ⚠ BREAKING CHANGES

* reconnect, missing and duped events, remove max reconnect ([#660](https://github.com/open-feature/js-sdk-contrib/issues/660))

### 🐛 Bug Fixes

* orphaned grpc connection, semver ~, change events ([#654](https://github.com/open-feature/js-sdk-contrib/issues/654)) ([5afbea7](https://github.com/open-feature/js-sdk-contrib/commit/5afbea754983f95858bf1bdfd15ab51793b0b72e))
* reconnect, missing and duped events, remove max reconnect ([#660](https://github.com/open-feature/js-sdk-contrib/issues/660)) ([8489c2f](https://github.com/open-feature/js-sdk-contrib/commit/8489c2f47ea3a619c3b430edffb00f3cabeb2e1e))


### ✨ New Features

* flagd in-process provider ([#633](https://github.com/open-feature/js-sdk-contrib/issues/633)) ([2213946](https://github.com/open-feature/js-sdk-contrib/commit/2213946d9aa69c9e86325543c8ac60fbc5319d08))


### 🧹 Chore

* **deps:** update dependency @grpc/grpc-js to ~1.8.0 || ~1.9.0 ([#662](https://github.com/open-feature/js-sdk-contrib/issues/662)) ([2b977c2](https://github.com/open-feature/js-sdk-contrib/commit/2b977c266cbb874e0c245e7200237acfceafbb9e))

## [0.9.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.8.3...flagd-provider-v0.9.0) (2023-10-11)


### ⚠ BREAKING CHANGES

* use @openfeature/server-sdk peer ([#608](https://github.com/open-feature/js-sdk-contrib/issues/608))

### 🐛 Bug Fixes

* packaging issues impacting babel/react ([#596](https://github.com/open-feature/js-sdk-contrib/issues/596)) ([0446eab](https://github.com/open-feature/js-sdk-contrib/commit/0446eab5cf9b45ce7de251b4f5feb8df1d499b9d))


### 🧹 Chore

* add e2e tests for flagd ([#554](https://github.com/open-feature/js-sdk-contrib/issues/554)) ([9ecdcdf](https://github.com/open-feature/js-sdk-contrib/commit/9ecdcdf1660fe27afb4b0c58160c7ba687e29be2))
* remove un-needed zero-value handling ([#539](https://github.com/open-feature/js-sdk-contrib/issues/539)) ([552be83](https://github.com/open-feature/js-sdk-contrib/commit/552be8303892c027623ccbb43548568e00c315a6))
* update nx, run migrations ([#552](https://github.com/open-feature/js-sdk-contrib/issues/552)) ([a88d8fc](https://github.com/open-feature/js-sdk-contrib/commit/a88d8fc097789fd7f56011e6ebb66070f52c6e56))
* use @openfeature/server-sdk peer ([#608](https://github.com/open-feature/js-sdk-contrib/issues/608)) ([ae3732a](https://github.com/open-feature/js-sdk-contrib/commit/ae3732a9068f684517db28ea1ae27b29a35e6b16))
* use spec submodule ([#568](https://github.com/open-feature/js-sdk-contrib/issues/568)) ([3feb18e](https://github.com/open-feature/js-sdk-contrib/commit/3feb18e0ffa77b87e799a2b5250413f03a4c69e9))

## [0.8.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.8.2...flagd-provider-v0.8.3) (2023-08-12)


### 🐛 Bug Fixes

* unhandled rejection on init ([#534](https://github.com/open-feature/js-sdk-contrib/issues/534)) ([b24b580](https://github.com/open-feature/js-sdk-contrib/commit/b24b580b20f942f192e7bbd68cc8baf3147d8137))


### 🧹 Chore

* fix submodule race ([#509](https://github.com/open-feature/js-sdk-contrib/issues/509)) ([a427a00](https://github.com/open-feature/js-sdk-contrib/commit/a427a0006ada4d54f5d83ae2d3167a87f6635e81))

## [0.8.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.8.1...flagd-provider-v0.8.2) (2023-07-28)


### ✨ New Features

* add flag metadata ([#502](https://github.com/open-feature/js-sdk-contrib/issues/502)) ([c8a80c6](https://github.com/open-feature/js-sdk-contrib/commit/c8a80c6317779d61808adb75088d6d6710c6d8ea))

## [0.8.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.8.0...flagd-provider-v0.8.1) (2023-07-27)


### 🐛 Bug Fixes

* issue with flagd not disconnecting ([#495](https://github.com/open-feature/js-sdk-contrib/issues/495)) ([ff61206](https://github.com/open-feature/js-sdk-contrib/commit/ff61206f7f51fd5ec30fc85ea2742c0933384330))

## [0.8.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.7...flagd-provider-v0.8.0) (2023-07-27)


### ⚠ BREAKING CHANGES

* events, init, shutdown ([#484](https://github.com/open-feature/js-sdk-contrib/issues/484))
  * constructor arg order changed
  * 1.3.0 minimum js-sdk version

### ✨ New Features

* events, init, shutdown ([#484](https://github.com/open-feature/js-sdk-contrib/issues/484)) ([a73fc76](https://github.com/open-feature/js-sdk-contrib/commit/a73fc7670c66b2108cef8132a94433d75dea3622))


### 🧹 Chore

* migrate buf ([#456](https://github.com/open-feature/js-sdk-contrib/issues/456)) ([8568af1](https://github.com/open-feature/js-sdk-contrib/commit/8568af1e26f92f4d0e9a942b9fc3e001d919ef03))

## [0.7.7](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.6...flagd-provider-v0.7.7) (2023-07-03)


### 🧹 Chore

* migrate to nx 16 ([#366](https://github.com/open-feature/js-sdk-contrib/issues/366)) ([7a9c201](https://github.com/open-feature/js-sdk-contrib/commit/7a9c201d16fd7f070a1bcd2e359487ba6e7b78d7))


### 🐛 Bug Fixes

* **deps:** update dependency lru-cache to v9 ([#321](https://github.com/open-feature/js-sdk-contrib/issues/321)) ([6e247ad](https://github.com/open-feature/js-sdk-contrib/commit/6e247ad2ba14d148ff99ff1d5283ccce5708e366))
* failure to create grpc credentials ([#431](https://github.com/open-feature/js-sdk-contrib/issues/431)) ([71379c8](https://github.com/open-feature/js-sdk-contrib/commit/71379c8d2b2a71f244aeff8ea0c83f1d593aacc9))

## [0.7.6](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.5...flagd-provider-v0.7.6) (2023-04-25)


### 🐛 Bug Fixes

* **deps:** update dependency lru-cache to v8 ([#260](https://github.com/open-feature/js-sdk-contrib/issues/260)) ([e752c4a](https://github.com/open-feature/js-sdk-contrib/commit/e752c4a13efb856e35d424a0938ab83b898ec5b5))
* handling zero value responses (previously undefined) ([#330](https://github.com/open-feature/js-sdk-contrib/issues/330)) ([2db7fa8](https://github.com/open-feature/js-sdk-contrib/commit/2db7fa825bd12d18d0804997e54d0b6aa3cd5a14))

## [0.7.5](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.4...flagd-provider-v0.7.5) (2023-03-02)


### Features

* add standard flagd caching ([1e93b5f](https://github.com/open-feature/js-sdk-contrib/commit/1e93b5f3845beb5b4a523d1f9081a4c538200924))
* add standard flagd caching ([#218](https://github.com/open-feature/js-sdk-contrib/issues/218)) ([1e93b5f](https://github.com/open-feature/js-sdk-contrib/commit/1e93b5f3845beb5b4a523d1f9081a4c538200924))

## [0.7.4](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.3...flagd-provider-v0.7.4) (2023-01-19)


### Bug Fixes

* module issues with types ([#212](https://github.com/open-feature/js-sdk-contrib/issues/212)) ([d2b97dd](https://github.com/open-feature/js-sdk-contrib/commit/d2b97dd24c952661ce08724a84e4b312860a9211))

## [0.7.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.2...flagd-provider-v0.7.3) (2022-12-29)


### Bug Fixes

* fix ESM and web polyfills issue ([#201](https://github.com/open-feature/js-sdk-contrib/issues/201)) ([acee6e1](https://github.com/open-feature/js-sdk-contrib/commit/acee6e1817a7846251f456455a7218bf98efb00e))

## [0.7.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.1...flagd-provider-v0.7.2) (2022-12-09)


### Bug Fixes

* correct dependencies ([#182](https://github.com/open-feature/js-sdk-contrib/issues/182)) ([16cbe42](https://github.com/open-feature/js-sdk-contrib/commit/16cbe421d6255bd95a78c3914890a63adcce831e))

## [0.7.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.7.0...flagd-provider-v0.7.1) (2022-12-09)


### Miscellaneous Chores

* dependency updates

## [0.7.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.6.0...flagd-provider-v0.7.0) (2022-10-19)


### ⚠ BREAKING CHANGES

* update OpenFeature SDK version (#137)

### Miscellaneous Chores

* update OpenFeature SDK version ([#137](https://github.com/open-feature/js-sdk-contrib/issues/137)) ([245f024](https://github.com/open-feature/js-sdk-contrib/commit/245f02441d62f7f42627174737943f1556a6a326))

## [0.6.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.5.1...flagd-provider-v0.6.0) (2022-10-03)


### ⚠ BREAKING CHANGES

* migrate to sdk 0.5.0 (#114)

### Features

* migrate to sdk 0.5.0 ([#114](https://github.com/open-feature/js-sdk-contrib/issues/114)) ([f9e9a55](https://github.com/open-feature/js-sdk-contrib/commit/f9e9a55ad5a16e99bb169fdf1a8d11c959520f7b))

## [0.5.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.5.0...flagd-provider-v0.5.1) (2022-09-22)


### Bug Fixes

* improved errors, handle undefined context props ([#110](https://github.com/open-feature/js-sdk-contrib/issues/110)) ([ea05b49](https://github.com/open-feature/js-sdk-contrib/commit/ea05b493096664b793fcdcf5c9a66493f25e72a9))

## [0.5.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.4.0...flagd-provider-v0.5.0) (2022-09-20)


### ⚠ BREAKING CHANGES

* add support for environment variables (#107)
* update to js-sdk (#108)
* Fix object parsing, remove HTTP (#102)

### Features

* add support for environment variables ([#107](https://github.com/open-feature/js-sdk-contrib/issues/107)) ([fcc360b](https://github.com/open-feature/js-sdk-contrib/commit/fcc360bffa328a38594ae9dc30da339aaaed8b93))
* add Unix socket support ([#97](https://github.com/open-feature/js-sdk-contrib/issues/97)) ([326e65a](https://github.com/open-feature/js-sdk-contrib/commit/326e65ad1e518302b5a7b6a2498dec53c8c93a43))
* update to js-sdk ([#108](https://github.com/open-feature/js-sdk-contrib/issues/108)) ([60d6146](https://github.com/open-feature/js-sdk-contrib/commit/60d6146e30d3ca547e940c3ba441d80fd75d886d))


### Bug Fixes

* Fix object parsing, remove HTTP ([#102](https://github.com/open-feature/js-sdk-contrib/issues/102)) ([d6db366](https://github.com/open-feature/js-sdk-contrib/commit/d6db366a6ef7eb47230dcc6512f189a48c0b4ef2))

## [0.4.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.3.0...flagd-provider-v0.4.0) (2022-08-15)


### ⚠ BREAKING CHANGES

* set openfeature sdk min version to 0.2.0 (#93)

### Bug Fixes

* set openfeature sdk min version to 0.2.0 ([#93](https://github.com/open-feature/js-sdk-contrib/issues/93)) ([a733102](https://github.com/open-feature/js-sdk-contrib/commit/a733102f523f9289fdce356a342828cc2e020f48))

## [0.3.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.2.1...flagd-provider-v0.3.0) (2022-08-09)


### Features

* change flagD default port to 8013 ([#85](https://github.com/open-feature/js-sdk-contrib/issues/85)) ([9e26840](https://github.com/open-feature/js-sdk-contrib/commit/9e268406509a072b7561910fff6b8ab8bb0265c8))
* update flagd provider to use float api ([#87](https://github.com/open-feature/js-sdk-contrib/issues/87)) ([9f871f1](https://github.com/open-feature/js-sdk-contrib/commit/9f871f1880022297b28601d472da2b4200325127))

## [0.2.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.2.0...flagd-provider-v0.2.1) (2022-07-29)


### Bug Fixes

* Add buf dependency to release process ([#80](https://github.com/open-feature/js-sdk-contrib/issues/80)) ([f55bc20](https://github.com/open-feature/js-sdk-contrib/commit/f55bc20362c55441dc0a1d562b95957c8ab8c810))

## [0.2.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-provider-v0.1.0...flagd-provider-v0.2.0) (2022-07-27)


### Features

* flagd provider ([#66](https://github.com/open-feature/js-sdk-contrib/issues/66)) ([9d6cb86](https://github.com/open-feature/js-sdk-contrib/commit/9d6cb868908264b8661ed95a207397ae67693527))
