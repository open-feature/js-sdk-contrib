# Changelog

## [0.4.4](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.4.3...ofrep-web-provider-v0.4.4) (2026-12-10)


### 🐛 Bug Fixes

* **ofrep-web:** decide failed context change outcome via the cache key ([#1675](https://github.com/open-feature/js-sdk-contrib/issues/1675)) ([9572c5f](https://github.com/open-feature/js-sdk-contrib/commit/9572c5f8c06fa776b11baa81df514b98b60e2472))


### ✨ New Features

* **go-feature-flag-web:** allow SSE connection ([#1590](https://github.com/open-feature/js-sdk-contrib/issues/1590)) ([533486f](https://github.com/open-feature/js-sdk-contrib/commit/533486f5049fed85b877c6669a791ff6ad39097f))

## [0.4.3](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.4.2...ofrep-web-provider-v0.4.3) (2026-08-10)


### 🐛 Bug Fixes

* **ofrep-web:** reconnect SSE when polling is disabled via a negative pollInterval ([#1597](https://github.com/open-feature/js-sdk-contrib/issues/1597)) ([9750615](https://github.com/open-feature/js-sdk-contrib/commit/9750615d3846b689f0c5837f29fca6da3abf4c2d))


### ✨ New Features

* **ofrep-web:** ADR-0009 domain-aware cache key + domainScoped ([#1569](https://github.com/open-feature/js-sdk-contrib/issues/1569)) ([73f02d3](https://github.com/open-feature/js-sdk-contrib/commit/73f02d333c272ec2aaffac4152b6575dc5ab8b02))

## [0.4.2](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.4.1...ofrep-web-provider-v0.4.2) (2026-07-27)


### 🐛 Bug Fixes

* SSE eventstream urls are not stored in cache ([#1559](https://github.com/open-feature/js-sdk-contrib/issues/1559)) ([8ca6024](https://github.com/open-feature/js-sdk-contrib/commit/8ca602442da500ea3a2b1d6c25ad7a735fe4c164))


### ✨ New Features

* Allow overriding SSE message parsing for compat. ([#1583](https://github.com/open-feature/js-sdk-contrib/issues/1583)) ([5d8a460](https://github.com/open-feature/js-sdk-contrib/commit/5d8a460e81d0776fce8d73ec0ba4903428d178fd))

## [0.4.1](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.4.0...ofrep-web-provider-v0.4.1) (2026-06-01)


### 🐛 Bug Fixes

* require ofrep-core ^2.2.0 ([#1555](https://github.com/open-feature/js-sdk-contrib/issues/1555)) ([3ce58e9](https://github.com/open-feature/js-sdk-contrib/commit/3ce58e99ad06906e435c38010de9f45b75b8b3fd))

## [0.4.0](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.6...ofrep-web-provider-v0.4.0) (2026-05-27)


### ⚠ BREAKING CHANGES

* **ofrep:** Disable polling by default ([#1510](https://github.com/open-feature/js-sdk-contrib/issues/1510))

### 🐛 Bug Fixes

* **ofrep-web:** fall back to FNV-1a hash when crypto.subtle is unavailable ([#1549](https://github.com/open-feature/js-sdk-contrib/issues/1549)) ([00b2457](https://github.com/open-feature/js-sdk-contrib/commit/00b2457f9a8aa593200cef0d486044a20ebeb8c6))


### ✨ New Features

* added local persistence to ofrep-web provider ([#1508](https://github.com/open-feature/js-sdk-contrib/issues/1508)) ([3103f2c](https://github.com/open-feature/js-sdk-contrib/commit/3103f2cb92037886ee32a2076542a717b4fcc52f))
* **ofrep-web:** add SSE event stream support ([#1497](https://github.com/open-feature/js-sdk-contrib/issues/1497)) ([#1509](https://github.com/open-feature/js-sdk-contrib/issues/1509)) ([7b79536](https://github.com/open-feature/js-sdk-contrib/commit/7b7953650b6437d46c9aa06b18377a2f49505261))
* **ofrep:** Disable polling by default ([#1510](https://github.com/open-feature/js-sdk-contrib/issues/1510)) ([d860849](https://github.com/open-feature/js-sdk-contrib/commit/d860849ee0b3a5b0c29819d8202a7620dc0a6a6d))

## [Unreleased]

### ⚠️ BREAKING CHANGES

* **polling:** polling is now disabled by default (pollInterval defaults to 0). Polling can be enabled by explicitly setting `pollInterval` to a positive number (ms). This applies to OFREP providers which are still sub-v1.

### ✨ New Features

* **visibility-change:** automatically re-fetch flags when page/app becomes visible

## [0.3.6](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.5...ofrep-web-provider-v0.3.6) (2026-03-27)


### 🐛 Bug Fixes

* timer leak on shutdown (core update) ([#1505](https://github.com/open-feature/js-sdk-contrib/issues/1505)) ([835d20e](https://github.com/open-feature/js-sdk-contrib/commit/835d20e0153b91500bc6bacac6569ae08d38dbdb))


### ✨ New Features

* **ofrep:** add close to OFREP core  ([#1486](https://github.com/open-feature/js-sdk-contrib/issues/1486)) ([44ab1f7](https://github.com/open-feature/js-sdk-contrib/commit/44ab1f78296ff2930cb9012caa703f71e699d8ff))

## [0.3.5](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.4...ofrep-web-provider-v0.3.5) (2025-11-24)


### 🐛 Bug Fixes

* use ofrep-core ^2.0.0 for ofrep providers ([#1411](https://github.com/open-feature/js-sdk-contrib/issues/1411)) ([c105aa3](https://github.com/open-feature/js-sdk-contrib/commit/c105aa3eb3b59b490c0fe7445f31e6e5e2a2f6ee))

## [0.3.4](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.3...ofrep-web-provider-v0.3.4) (2025-11-19)


### 🐛 Bug Fixes

* **security:** update vulnerability-updates ([#1342](https://github.com/open-feature/js-sdk-contrib/issues/1342)) ([fca83c9](https://github.com/open-feature/js-sdk-contrib/commit/fca83c925c6a3d19bac9d647562fd534397b376b))


### ✨ New Features

* implement OFREP code default ([#1396](https://github.com/open-feature/js-sdk-contrib/issues/1396)) ([4dba624](https://github.com/open-feature/js-sdk-contrib/commit/4dba6249a93be2bff5aa13baaf7c3b78d52ef715))

## [0.3.3](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.2...ofrep-web-provider-v0.3.3) (2025-06-23)


### 🐛 Bug Fixes

* remove incorrect undici dep ([#1319](https://github.com/open-feature/js-sdk-contrib/issues/1319)) ([6ab7f1a](https://github.com/open-feature/js-sdk-contrib/commit/6ab7f1abfc4a1b5b22b715359cfa56a98a414e8d))

## [0.3.2](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.1...ofrep-web-provider-v0.3.2) (2025-02-13)


### ✨ New Features

* support metadata in errors in OFREP ([#1203](https://github.com/open-feature/js-sdk-contrib/issues/1203)) ([ce37b6a](https://github.com/open-feature/js-sdk-contrib/commit/ce37b6adcdc9fca0af386eece00c580542cf7b4b))


### 🧹 Chore

* update nx packages ([#1147](https://github.com/open-feature/js-sdk-contrib/issues/1147)) ([7f310fe](https://github.com/open-feature/js-sdk-contrib/commit/7f310fe87101b8aa793e1436e63c7602ccc202e3))
* update ofrep peer ([#1211](https://github.com/open-feature/js-sdk-contrib/issues/1211)) ([b3abb35](https://github.com/open-feature/js-sdk-contrib/commit/b3abb3551cb39e73046bc6fae77106225c96015d))
* update sdks, absorb changes ([#1119](https://github.com/open-feature/js-sdk-contrib/issues/1119)) ([456be7c](https://github.com/open-feature/js-sdk-contrib/commit/456be7c81547478062ef16ac86ad05be71ab6c80))

## [0.3.1](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.3.0...ofrep-web-provider-v0.3.1) (2024-07-28)


### 🧹 Chore

* fix readme examples ([#1027](https://github.com/open-feature/js-sdk-contrib/issues/1027)) ([23fa0a0](https://github.com/open-feature/js-sdk-contrib/commit/23fa0a01ae6753a95a8e4850cdcce736b0391f18))

## [0.3.0](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.2.0...ofrep-web-provider-v0.3.0) (2024-07-11)


### ⚠ BREAKING CHANGES

* use native headers, optional query params ([#1003](https://github.com/open-feature/js-sdk-contrib/issues/1003))

### ✨ New Features

* use native headers, optional query params ([#1003](https://github.com/open-feature/js-sdk-contrib/issues/1003)) ([383f4f3](https://github.com/open-feature/js-sdk-contrib/commit/383f4f310d0eeed8a72f73ed8a539aeab46e3177))

## [0.2.0](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.5...ofrep-web-provider-v0.2.0) (2024-07-08)


### ⚠ BREAKING CHANGES

* resolver signatures changes for easier overrides, cache exposure ([#990](https://github.com/open-feature/js-sdk-contrib/issues/990))

### ✨ New Features

* resolver signatures changes for easier overrides, cache exposure ([#990](https://github.com/open-feature/js-sdk-contrib/issues/990)) ([deb67c1](https://github.com/open-feature/js-sdk-contrib/commit/deb67c15d043ae0c7cf545ef15c6bb641067d105))

## [0.1.5](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.4...ofrep-web-provider-v0.1.5) (2024-06-18)


### 🐛 Bug Fixes

* update ofrep-code ([896406a](https://github.com/open-feature/js-sdk-contrib/commit/896406afbf5652bf44b6f78f1dc847bbdb1d4ae9))

## [0.1.4](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.3...ofrep-web-provider-v0.1.4) (2024-06-18)


### 🐛 Bug Fixes

* **OFREP-Web:** typo in the readme ([#898](https://github.com/open-feature/js-sdk-contrib/issues/898)) ([97c5b56](https://github.com/open-feature/js-sdk-contrib/commit/97c5b56a4f12a5c8ef6a0b7f2127fd3c807e7485))


### ✨ New Features

* support relative baseUrls ([#950](https://github.com/open-feature/js-sdk-contrib/issues/950)) ([ceb42cb](https://github.com/open-feature/js-sdk-contrib/commit/ceb42cb335518963a3ca5d21f15f9b439c481f2f))


### 📚 Documentation

* update example in readme ([c89a4d8](https://github.com/open-feature/js-sdk-contrib/commit/c89a4d803928ded1410ef5396832e088d69bf572))

## [0.1.3](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.2...ofrep-web-provider-v0.1.3) (2024-04-16)


### 🧹 Chore

* update ofrep-core ([#884](https://github.com/open-feature/js-sdk-contrib/issues/884)) ([f663eae](https://github.com/open-feature/js-sdk-contrib/commit/f663eae89fb75628e965eec775d0fccb354e494c))

## [0.1.2](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.1...ofrep-web-provider-v0.1.2) (2024-04-14)


### 🐛 Bug Fixes

* typo in the OFREP web readme ([#865](https://github.com/open-feature/js-sdk-contrib/issues/865)) ([58ae6f4](https://github.com/open-feature/js-sdk-contrib/commit/58ae6f409c7445d7d3acf05cc078a64dfe567b32))


### 🧹 Chore

* bump ofrep-core to ^0.1.2 ([#871](https://github.com/open-feature/js-sdk-contrib/issues/871)) ([ce1c71c](https://github.com/open-feature/js-sdk-contrib/commit/ce1c71c4a8b44e4d1354b455793b25088d43982e))

## [0.1.1](https://github.com/open-feature/js-sdk-contrib/compare/ofrep-web-provider-v0.1.0...ofrep-web-provider-v0.1.1) (2024-04-05)


### ✨ New Features

* OFREP web provider ([#776](https://github.com/open-feature/js-sdk-contrib/issues/776)) ([9626ef4](https://github.com/open-feature/js-sdk-contrib/commit/9626ef43ae8f5252219b3a9bff51b83c4c5e6230))
