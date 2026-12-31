# Changelog

## [5.1.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v5.1.0...flagd-core-v5.1.1) (2026-12-31)


### 🐛 Bug Fixes

* **flagd:** stop reconnecting after disconnect ([#1589](https://github.com/open-feature/js-sdk-contrib/issues/1589)) ([0de6a9a](https://github.com/open-feature/js-sdk-contrib/commit/0de6a9a80ba83959c415dc918d4868891d7233d0))

## [5.1.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v5.0.0...flagd-core-v5.1.0) (2026-12-24)


### `resolve` targeting operator

This release adds support for `resolve`, a terminal targeting operator: wherever a rule would return a variant name, it can return `resolve` instead, ending evaluation with that variant plus a custom reason and metadata ([ADR](https://github.com/open-feature/flagd/blob/main/docs/architecture-decisions/targeting-variant-metadata.md)).

Currently every rule-driven result reports `TARGETING_MATCH`, so consumers can't tell which branch of a rule fired, or why. With `resolve`, each branch can say so, e.g. reason `BETA_TESTER` with `details: "internal beta list"`.

> [!IMPORTANT]
> Upgrade flagd and all in-process providers before using `resolve` in flag configurations. Older versions don't support it, and fail to evaluate flags that use it.

See [flagd/#2090](https://github.com/open-feature/flagd/issues/2090) for the supported versions.

### ✨ New Features

* **flagd-core:** add resolve operator ([#1669](https://github.com/open-feature/js-sdk-contrib/issues/1669)) ([19cc759](https://github.com/open-feature/js-sdk-contrib/commit/19cc7590ee7cdbaa13df28354dd5122b2fd4ec2d))

## [5.0.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v4.0.1...flagd-core-v5.0.0) (2026-10-15)


### ⚠ BREAKING CHANGES

* bucket on any context type; (fractional re-assignment) ([#1636](https://github.com/open-feature/js-sdk-contrib/issues/1636))

### ✨ New Features

* bucket on any context type; (fractional re-assignment) ([#1636](https://github.com/open-feature/js-sdk-contrib/issues/1636)) ([e8fa0aa](https://github.com/open-feature/js-sdk-contrib/commit/e8fa0aa7f0bd3fe364db3bec9e3c6454d317b308))

## [4.0.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v4.0.0...flagd-core-v4.0.1) (2026-08-20)


### 🐛 Bug Fixes

* correct grace-period/max-retry-backoff defaults to prevent log spam ([#1603](https://github.com/open-feature/js-sdk-contrib/issues/1603)) ([a633c51](https://github.com/open-feature/js-sdk-contrib/commit/a633c511054e858cda8fbe13c93434e199447f14))

## [4.0.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v3.0.1...flagd-core-v4.0.0) (2026-06-02)


### ⚠ BREAKING CHANGES

* DISABLED is a successful evaluation (still defaults) ([#1558](https://github.com/open-feature/js-sdk-contrib/issues/1558))

### ✨ New Features

* DISABLED is a successful evaluation (still defaults) ([#1558](https://github.com/open-feature/js-sdk-contrib/issues/1558)) ([198c928](https://github.com/open-feature/js-sdk-contrib/commit/198c92840e5bbf80b300f3f585250897ea1b24e3))

## [3.0.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v3.0.0...flagd-core-v3.0.1) (2026-05-01)


### 🐛 Bug Fixes

* various custom operator conformance fixes ([#1519](https://github.com/open-feature/js-sdk-contrib/issues/1519)) ([12cdd7f](https://github.com/open-feature/js-sdk-contrib/commit/12cdd7fc3bd175ea7d0c58169994c13cbacf6c65))

## [3.0.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v2.0.0...flagd-core-v3.0.0) (2026-04-01)


### ⚠ BREAKING CHANGES

* fractional bucketing improvements ([#1501](https://github.com/open-feature/js-sdk-contrib/issues/1501))

### ✨ New Features

* fractional bucketing improvements ([#1501](https://github.com/open-feature/js-sdk-contrib/issues/1501)) ([8dd11d5](https://github.com/open-feature/js-sdk-contrib/commit/8dd11d58b488dbec229e28794e257aaef256406d))

## [2.0.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v1.3.0...flagd-core-v2.0.0) (2026-03-11)


### ⚠ BREAKING CHANGES

* graceful fallback to code default ([#1461](https://github.com/open-feature/js-sdk-contrib/issues/1461))

### ✨ New Features

* graceful fallback to code default ([#1461](https://github.com/open-feature/js-sdk-contrib/issues/1461)) ([d314df9](https://github.com/open-feature/js-sdk-contrib/commit/d314df90df26b7f7d5ae1e2a298e2cd4b844b288))

## [1.3.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v1.2.0...flagd-core-v1.3.0) (2026-03-10)


### ✨ New Features

* **flagd-core:** add disableDynamicCodeGeneration option for edge runtime compatibility (2/2) ([#1482](https://github.com/open-feature/js-sdk-contrib/issues/1482)) ([1a510d5](https://github.com/open-feature/js-sdk-contrib/commit/1a510d55c6e61634fe3e4acf1aef3f9607fb25b2))
* **flagd-core:** pre-compile AJV validators for edge runtime compatibility (1/2) ([#1481](https://github.com/open-feature/js-sdk-contrib/issues/1481)) ([44dc9ab](https://github.com/open-feature/js-sdk-contrib/commit/44dc9ab771dd0adfb78d85a69b4a982dba23d28a))

## [1.2.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v1.1.0...flagd-core-v1.2.0) (2026-02-12)


### 🐛 Bug Fixes

* grpc not retrying UNAVAILABLE/UNKNOWN, e2e test stability ([#1457](https://github.com/open-feature/js-sdk-contrib/issues/1457)) ([7213189](https://github.com/open-feature/js-sdk-contrib/commit/72131894982441381d745ba184fbe53ae8041dde))
* **security:** update vulnerability-updates ([#1342](https://github.com/open-feature/js-sdk-contrib/issues/1342)) ([fca83c9](https://github.com/open-feature/js-sdk-contrib/commit/fca83c925c6a3d19bac9d647562fd534397b376b))
* stream stability when connecting (wait4Ready) ([#1458](https://github.com/open-feature/js-sdk-contrib/issues/1458)) ([ca3c16a](https://github.com/open-feature/js-sdk-contrib/commit/ca3c16a37b4a8b1089cc2634e53f4ff04013896b))


### ✨ New Features

* Add  FLAGD_STREAM_DEADLINE_MS parameter ([#1430](https://github.com/open-feature/js-sdk-contrib/issues/1430)) ([be6f2f9](https://github.com/open-feature/js-sdk-contrib/commit/be6f2f914b0a3e529c8e92a970916d5158af3a8f))
* Add FLAGD_SYNC_PORT support for in-process providers with backwards compatibility ([#1413](https://github.com/open-feature/js-sdk-contrib/issues/1413)) ([8feffee](https://github.com/open-feature/js-sdk-contrib/commit/8feffee5029e37b2d3c8b7f94b959587f836ddea))
* Implement retryGracePeriod param ([#1289](https://github.com/open-feature/js-sdk-contrib/issues/1289)) ([#1445](https://github.com/open-feature/js-sdk-contrib/issues/1445)) ([d8104fa](https://github.com/open-feature/js-sdk-contrib/commit/d8104fa4fdc0d58708748a2c05cf94d90d89b1d7))
* support no default variant  ([#1354](https://github.com/open-feature/js-sdk-contrib/issues/1354)) ([f2efa55](https://github.com/open-feature/js-sdk-contrib/commit/f2efa559410751dfab80f1e749a86dc04703189c))

## [1.1.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v1.0.0...flagd-core-v1.1.0) (2025-07-04)


### ✨ New Features

* **flagd:** add flag metadata ([#1151](https://github.com/open-feature/js-sdk-contrib/issues/1151)) ([b1c6d23](https://github.com/open-feature/js-sdk-contrib/commit/b1c6d235565f6cce02519d7c08bb6ad2dd791332))

## [1.0.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.5...flagd-core-v1.0.0) (2025-01-07)


### ⚠ BREAKING CHANGES

* improve eval performance, restructure lib, support flag metadata ([#1120](https://github.com/open-feature/js-sdk-contrib/issues/1120))

### 🐛 Bug Fixes

* **flagd-core:** use injected logger ([#1057](https://github.com/open-feature/js-sdk-contrib/issues/1057)) ([4e21b83](https://github.com/open-feature/js-sdk-contrib/commit/4e21b836b62b6f26ee966c8f0ff6fd876a3e353a))


### ✨ New Features

* improve eval performance, restructure lib, support flag metadata ([#1120](https://github.com/open-feature/js-sdk-contrib/issues/1120)) ([f1ed82a](https://github.com/open-feature/js-sdk-contrib/commit/f1ed82acba4430ffafbe9057576371e09f1791ff))


### 🧹 Chore

* **deps:** update dependency libs/shared/flagd-core/test-harness to v0.5.20 ([#1136](https://github.com/open-feature/js-sdk-contrib/issues/1136)) ([c69590d](https://github.com/open-feature/js-sdk-contrib/commit/c69590d9c201a5769aa6a17705072376683143e7))
* **deps:** update libs/shared/flagd-core/flagd-schemas digest to b81a56e ([#1134](https://github.com/open-feature/js-sdk-contrib/issues/1134)) ([7e40edd](https://github.com/open-feature/js-sdk-contrib/commit/7e40edda9f2b6358a454a96fa64627b7c00098e2))
* **deps:** update libs/shared/flagd-core/spec digest to ed0f9ef ([#1135](https://github.com/open-feature/js-sdk-contrib/issues/1135)) ([225a465](https://github.com/open-feature/js-sdk-contrib/commit/225a46532b3822a6fd8ae33b616a792a62c485e8))
* various gherkin improvements for e2e tests ([#1008](https://github.com/open-feature/js-sdk-contrib/issues/1008)) ([40abd8e](https://github.com/open-feature/js-sdk-contrib/commit/40abd8eca76b47bb5c084b377302821968acd19c))

## [0.2.5](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.4...flagd-core-v0.2.5) (2024-08-30)


### 🐛 Bug Fixes

* **flagd:** improve targeting key check in fractional operator ([#1048](https://github.com/open-feature/js-sdk-contrib/issues/1048)) ([7d82649](https://github.com/open-feature/js-sdk-contrib/commit/7d8264994b62f00d2f3e6b88e98ecf2c85ea8b87))

## [0.2.4](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.3...flagd-core-v0.2.4) (2024-08-02)


### ✨ New Features

* **flagd-core:** add bulk evaluation method ([#1010](https://github.com/open-feature/js-sdk-contrib/issues/1010)) ([52aebed](https://github.com/open-feature/js-sdk-contrib/commit/52aebedc0033ce273b707adcc57e80e765cc98e9))


### 🧹 Chore

* removing build dependencies and using testcontainers for container spin up ([#982](https://github.com/open-feature/js-sdk-contrib/issues/982)) ([2d64331](https://github.com/open-feature/js-sdk-contrib/commit/2d6433101b76ba9ad266095fe31b58314f82a105))

## [0.2.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.2...flagd-core-v0.2.3) (2024-07-08)


### ✨ New Features

* Change fractional custom op from percentage-based to relative weighting. [#946](https://github.com/open-feature/js-sdk-contrib/issues/946) ([#954](https://github.com/open-feature/js-sdk-contrib/issues/954)) ([0e9bc84](https://github.com/open-feature/js-sdk-contrib/commit/0e9bc842cf09de12e8445dcb4e0e8b3623c66099))


### 🧹 Chore

* update flagd json schema ([#994](https://github.com/open-feature/js-sdk-contrib/issues/994)) ([95fc808](https://github.com/open-feature/js-sdk-contrib/commit/95fc8089641049a6edee3bcbac303f38fbc3fa26))

## [0.2.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.1...flagd-core-v0.2.2) (2024-05-23)


### 🐛 Bug Fixes

* update json logic engine and schema ([#914](https://github.com/open-feature/js-sdk-contrib/issues/914)) ([04f0dfd](https://github.com/open-feature/js-sdk-contrib/commit/04f0dfd1427dbd529bd2d650dfa27f25e89f7e07))

## [0.2.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.2.0...flagd-core-v0.2.1) (2024-04-16)


### ✨ New Features

* add targeting validation/warning ([#878](https://github.com/open-feature/js-sdk-contrib/issues/878)) ([2a4dbcf](https://github.com/open-feature/js-sdk-contrib/commit/2a4dbcf0daa6b55e7cc73aa9b4a1fb481054e752))

## [0.2.0](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.11...flagd-core-v0.2.0) (2024-04-15)


### ⚠ BREAKING CHANGES

* allow overrides for fractional seed ([#870](https://github.com/open-feature/js-sdk-contrib/issues/870))

### ✨ New Features

* allow overrides for fractional seed ([#870](https://github.com/open-feature/js-sdk-contrib/issues/870)) ([6c376b2](https://github.com/open-feature/js-sdk-contrib/commit/6c376b2f525be04c15b5c3bd32d89cc9c4c66729))

## [0.1.11](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.10...flagd-core-v0.1.11) (2024-02-14)


### 🐛 Bug Fixes

* init in-process error, throw on invalid rules ([#767](https://github.com/open-feature/js-sdk-contrib/issues/767)) ([e9f9e74](https://github.com/open-feature/js-sdk-contrib/commit/e9f9e74d66e9f8666eebb8d06141fce713c7914c))

## [0.1.10](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.9...flagd-core-v0.1.10) (2024-01-30)


### 🐛 Bug Fixes

* falsy boolean shorthand logic ([#746](https://github.com/open-feature/js-sdk-contrib/issues/746)) ([0772c90](https://github.com/open-feature/js-sdk-contrib/commit/0772c90c10906e47109567ba1ac35fe8b38fbe74))

## [0.1.9](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.8...flagd-core-v0.1.9) (2024-01-29)


### 🐛 Bug Fixes

* update disabled behavior to match spec  ([#744](https://github.com/open-feature/js-sdk-contrib/issues/744)) ([3f6b4f4](https://github.com/open-feature/js-sdk-contrib/commit/3f6b4f43e7e79a70517d1d654355cf4b82a31188))

## [0.1.8](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.7...flagd-core-v0.1.8) (2024-01-08)


### 🧹 Chore

* throw ParseError on invalid flagd config ([#714](https://github.com/open-feature/js-sdk-contrib/issues/714)) ([837bf08](https://github.com/open-feature/js-sdk-contrib/commit/837bf0887a8b68e6418963160344af1aaeabbf0a))

## [0.1.7](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.6...flagd-core-v0.1.7) (2023-12-18)


### 🐛 Bug Fixes

* re-add browser support ([#706](https://github.com/open-feature/js-sdk-contrib/issues/706)) ([c262c66](https://github.com/open-feature/js-sdk-contrib/commit/c262c66497e0cc7d8b7ea2d9cc5b85f5d31093e6))

## [0.1.6](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.5...flagd-core-v0.1.6) (2023-12-18)


### ✨ New Features

* **flagd-core:** add update config support, returns changed keys ([#703](https://github.com/open-feature/js-sdk-contrib/issues/703)) ([fa393a6](https://github.com/open-feature/js-sdk-contrib/commit/fa393a6c03ddeacc2899db4d4911cb06712211ba))

## [0.1.5](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.4...flagd-core-v0.1.5) (2023-12-15)


### 🐛 Bug Fixes

* treat empty targeting rules as static ([#696](https://github.com/open-feature/js-sdk-contrib/issues/696)) ([8bff89d](https://github.com/open-feature/js-sdk-contrib/commit/8bff89d023486734a739dbdfb016b2966ec43436))

## [0.1.4](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.3...flagd-core-v0.1.4) (2023-12-13)


### 🐛 Bug Fixes

* fixed issue with nested fractional evaluations ([#686](https://github.com/open-feature/js-sdk-contrib/issues/686)) ([e0dbfdb](https://github.com/open-feature/js-sdk-contrib/commit/e0dbfdb2c73b45bdbadb22b4198b0134e395548a))


### 🧹 Chore

* improve logger, parsing and add helpers ([#689](https://github.com/open-feature/js-sdk-contrib/issues/689)) ([fa0a238](https://github.com/open-feature/js-sdk-contrib/commit/fa0a238bc4533e431e2c2969303866e74f4f181f))

## [0.1.3](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.2...flagd-core-v0.1.3) (2023-12-06)


### 🐛 Bug Fixes

* "in" op by using json-logic-js ([#671](https://github.com/open-feature/js-sdk-contrib/issues/671)) ([4b5e2fe](https://github.com/open-feature/js-sdk-contrib/commit/4b5e2fe5cf89385a8cf5e6be5b4bc0a50d4b791d))
* orphaned grpc connection, semver ~, change events ([#654](https://github.com/open-feature/js-sdk-contrib/issues/654)) ([5afbea7](https://github.com/open-feature/js-sdk-contrib/commit/5afbea754983f95858bf1bdfd15ab51793b0b72e))

## [0.1.2](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.1...flagd-core-v0.1.2) (2023-11-14)


### 🐛 Bug Fixes

* false positive of a falsy variant value check ([#651](https://github.com/open-feature/js-sdk-contrib/issues/651)) ([1c7dc66](https://github.com/open-feature/js-sdk-contrib/commit/1c7dc660d15e00f84ad303d373417f8bb7b71966))


### 🧹 Chore

* address lint issues ([#642](https://github.com/open-feature/js-sdk-contrib/issues/642)) ([bbd9aee](https://github.com/open-feature/js-sdk-contrib/commit/bbd9aee896dc4a0817f379b799a1b8d331ee76c6))

## [0.1.1](https://github.com/open-feature/js-sdk-contrib/compare/flagd-core-v0.1.0...flagd-core-v0.1.1) (2023-11-02)


### ✨ New Features

* flagd-core json logic evaluator ([#623](https://github.com/open-feature/js-sdk-contrib/issues/623)) ([72eacd3](https://github.com/open-feature/js-sdk-contrib/commit/72eacd33ab7147d7348ee125c57282bccd3af9d5))
* Initial version of the flagd js core ([#620](https://github.com/open-feature/js-sdk-contrib/issues/620)) ([8fac8cb](https://github.com/open-feature/js-sdk-contrib/commit/8fac8cb902c8803200b3dbc74eace3d623746b4e))


### 🧹 Chore

* make @openfeature/core peer of flagd/core ([#631](https://github.com/open-feature/js-sdk-contrib/issues/631)) ([3db7c0c](https://github.com/open-feature/js-sdk-contrib/commit/3db7c0c739c84be9fa9cedb87b5e0521a1a0d89c))
