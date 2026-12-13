# Project status — ShyPie privacy-first workflow

**Last updated:** 2026-11-27
**Scope:** the whole project — the DeepSeek Harness bundle, the Magpie middleware, the shared
libraries, publication and marketplace state.
**Update this file after every package release, PR merge, or marketplace change.**

## 1. The initial goal (the contract)

The project started from this brief:

> Design a privacy-first workflow as a plugin combo for **DeepSeek Harness (DSH) + Magpie** — with
> PII masking in mind, all PII stays local and is masked if it has to be sent to LLM providers.
> PDF and OCR tool use should be local and converted to text locally; if that is not possible,
> block the data transfer.

In one sentence: **convert and mask locally, and fail closed when a local layer cannot do it.**

The working model after the filter-mode redesign is narrower:

- **DSH ShyPie** is the conversation entry point: it extracts images/PDFs locally, keeps the local
  transcript readable by default, blocks unmaskable content, and enforces the provider allowlist.
- **Magpie ShyPie** is the gateway structural gate: it rejects or withholds binary content, and
  **Magpie's built-in Privacy masking** does the text masking.

## 2. Alignment verdict

The goal is **implemented and verified on the reference machine**, and the main distribution steps
have moved forward:

- the local ingestion half is published and live-tested;
- the Magpie egress half is merged in-tree at magpie-community/plugins; **`0.4.0`** adds per-agent
  controls and a page/panel/action UI and is in review in [PR #1111](https://github.com/magpie-community/plugins/pull/1111);
  it still awaits its first community npm publish;
- the DSH catalog entry is **merged**;
- `pii-core` and `local-extract` are **published at `0.3.0`**, and DSH is **published at `0.3.1`**, including
  filter mode, image/PDF extraction and the composer switch; the ShyPie-scoped Magpie mirror is
  **published at `0.4.0`** with per-agent controls;
- the legacy personal-scope npm package is retired in the docs but its npm deprecation is still
  pending;
- the formerly open Magpie guide-mode metadata issue
  ([#795](https://github.com/magpie-community/plugins/issues/795)) is **closed**, fixed by `0.3.1`.

This is a **best-effort privacy design, not an absolute guarantee**. The named residuals in
[docs/design.md §12](docs/design.md#12-known-limitations) remain part of the status.

## 3. Goal → implementation → evidence

| Initial requirement | How it is implemented | Evidence | Status |
|---|---|---|---|
| **PII stays local and is masked before it reaches an LLM** | `pii-core` detectors + keyed placeholders; default `textPolicy: filter` keeps raw local text while Magpie's Privacy masking masks the gateway text path; `mask` restores local redaction; DSH Gate 1/3 and `llm/stream` enforce the filter | `pii-core` 61 top-level tests (60 pass, 1 platform skip); DSH gate 155/155; e2e 11/11; live DSH + Magpie runs | Met for the documented scope; free-text names, the raw submitted prompt and Magpie's masking journal remain named residuals |
| **PDF / Office / OCR conversion is local** | `local-extract` CLI and the DSH `privacy_extract` / `privacy_ocr` tools; images/PDFs attached to a DSH message are converted before logging; `pdftotext`/`pdftoppm`/`pdfinfo`, Windows `Windows.Media.Ocr`, optional tesseract adapter | `local-extract` 49/49; DSH 155/155 includes OCR plus PDF/file attachment tests; measured scan OCR ~0.65–0.78 s for 2 pages, ~2.9–3.3 s full CLI; all block reasons tested | Met on Windows; no cloud converter is ever called |
| **If local conversion or masking is impossible, block the transfer** | DSH tool errors and guards fail closed; the DSH `llm/stream` guard blocks before dispatch; Magpie returns 403 for binary parts/blobs/disallowed models by default, or withholds binary parts in guide mode; `onProvider` blanks content when it cannot reject | Magpie 76 in-tree checks at `0.4.0` (72 middleware + 4 page/policy); mirror `npm test` 72/72; live image 403; guide-mode image withheld with HTTP 200; model-allowlist live 403; vendor-signature replays 200 | Met; the bounded text scan and the engine timeout fail-open are documented limits (the guide-MIME issue is closed) |
| **DSH + Magpie plugin combo** | DSH host bundle (`@shypie_privacy/dsh-privacy-gate`) plus Magpie gateway middleware (`@magpie-community/middleware-privacy-gate`) | DSH bundle installs into `headless` and `desktop` profiles; live two-turn DeepSeek and Copilot sessions; merged middleware loaded in a live Magpie gateway | Met in code; Magpie package is merged in-tree, with `0.4.0` per-agent controls in PR #1111, but not yet on npm |
| **A usable, maintained distribution** | `pii-core` and `local-extract` published at `0.3.0`; DSH published at `0.3.1`; ShyPie-scoped Magpie mirror published at `0.4.0` with per-agent controls; community Magpie `0.4.0` in review (PR #1111); DSH catalog PR #12308 merged; latest tag `v0.3.0` | `npm view` for the packages; [PR #685](https://github.com/magpie-community/plugins/pull/685), [PR #798](https://github.com/magpie-community/plugins/pull/798), [PR #838](https://github.com/magpie-community/plugins/pull/838); [DSH catalog PR #12308](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/12308); this repository's tags | Met for ShyPie; community npm is outside ShyPie control |
| **Honest limits, not a false guarantee** | design §12, security review with resolution table, bounded-scan/summary wording, explicit "does not mask text" scope | [docs/design.md](docs/design.md), [docs/research/security-review.md](docs/research/security-review.md), Magpie registry summary | Met; see §6 for open items |

## 4. Component status

| Component | Version / source | Distribution | State |
|---|---|---|---|
| `@shypie_privacy/pii-core` | `0.3.0`, `packages/pii-core` | npm published | ✅ |
| `@shypie_privacy/local-extract` | `0.3.0`, `packages/local-extract` | npm published | ✅ |
| `@shypie_privacy/dsh-privacy-gate` | source `0.3.2`, `plugins/dsh-privacy-gate`; npm `0.3.1` published | DSH 0.3 compatibility fix in source | ✅ filter mode, image/PDF extraction, composer switch, stable egress code, tool-registry control blocks; 155/155 tests |
| `@magpie-community/middleware-privacy-gate` | upstream **`0.4.0`** in review ([PR #1111](https://github.com/magpie-community/plugins/pull/1111)) after `0.3.1` at `d34785a` | npm not published; upstream merge/publish outside ShyPie control | 🟡 per-agent controls in review; 76 checks in-tree, 72 mirror cases; guide-MIME issue #795 closed |
| legacy `@shypie_privacy/magpie-privacy-gate` | source and npm `0.4.0`, `plugins/magpie-privacy-gate` | published to npm; mirror of canonical community package | ✅ 0.4.0 published with page/panel/action; old `0.3.0` deprecation and `0.1.1` stage cleanup pending |
| marketplace entries | `marketplace/magpie/registry-entry.json`, `marketplace/dsh/…yml` | Magpie PR #685 merged; DSH catalog PR #12308 merged | ✅ both merged |
| brand assets | `assets/brand/shypie/` | SVG + PNG + favicon + platform exports | ✅ source-of-truth vector package |

## 5. Verification snapshot

### Automated

- `pii-core`: 61 top-level tests, 60 pass, 1 platform skip.
- `local-extract`: 49/49.
- `dsh-privacy-gate`: 155/155; activation check registers **3 listeners, 1 guard, 5 tools**.
- `e2e`: 11/11.
- Magpie middleware (upstream, **not run by this repo's runner**): **72 canonical middleware cases
  + 4 page/policy checks (76)** at `0.4.0`; `bun scripts/check.mjs` validates the merged registry.
  The ShyPie mirror runs the 72 canonical cases with `npm test`. Measured in moejs: 2,000 tool
  turns / 3.5 MB / ~40k values = 76 ms (403 at cap); 200 turns / 350 KB = 38 ms (pass); guide-mode
  media-class, per-agent bypass and protocol-site cases included.

### Live (reference machine, 2026-11-03/06)

- DSH 0.2.1-rc.5 headless with the bundle installed from npm; a two-turn DeepSeek session through a
  live Magpie gateway.
- **2026-11-05, new workspace session (`session-a430510a`):** DSH read a synthetic fixture through
  the `read` tool; the persisted tool result and `session.v4` events contain placeholders for email,
  IBAN, phone and card and **no raw values**. The free-text name `Alex Example` remained, matching
  the documented PERSON/free-text residual. Magpie recorded a 200 for `deepseek-flash`.
- **2026-11-05, filter mode (`session-909d6a95`):** a synthetic email and IBAN stayed raw in the
  local transcript (by design); Magpie returned 200. This verifies the DSH filter + Magpie masking
  split.
- **2026-11-05, fail-closed session (`session-422c5754`):** with
  `egressAllowProviders: ["definitely-not-magpie"]`, the new turn failed with
  `code: PRIVACY_EGRESS_BLOCKED`; Magpie's usage row did not change.
- **2026-11-05, Magpie direct:** image and 600-char base64 requests each returned 403 permission
  errors without reaching a provider.
- **2026-11-06, guide mode merged:** an image request returned HTTP 200 with the image withheld;
  the model asked how to process it locally. The malicious-`allowModels` guard returned 403 in the
  live gateway.
- Copilot-routed OpenAI Responses `encrypted_content` (5,208 chars) and Anthropic thinking
  `signature` (892 chars) replayed through the live gateway and returned HTTP 200.
- Magpie engine fail-open confirmed ([`yetone/magpie#5305`](https://github.com/yetone/magpie/issues/5305)):
  `requestLimit` is 250 ms and a timed-out `onRequest` is logged, then the request continues
  unchanged. Reproduced with a 3.59 MB / 60k-message body at `maxNodes: 500000`: the log said
  `onRequest: took too long`, the gate did not answer, and the request reached the upstream (400 for
  the deliberately invalid model). At the default `maxNodes: 40000`, a 30k-message body returned
  403 in 0.21 s wall and 200k 400-char runs in 0.015 s, so the measured issue bodies no longer time
  out — but a slower host or a body under a raised budget can still fail open.
- A DSH headless session patched to `copilot/gpt-6.1-sol` resumed a second turn through the same
  gateway.
- DSH egress guard live: a provider-allowlist denial made the turn fail with
  `privacy-gate: egress blocked (PROVIDER)` and Magpie received no request; a normal turn completed
  with `EGRESS-OK` through the same profile.
- Not exercised: the DSH GUI session, real streaming paths against a real upstream, and CI live tests.

## 6. Open items / blockers

1. **Magpie engine fail-open on hook timeout** — [`yetone/magpie#5305`](https://github.com/yetone/magpie/issues/5305)
   is confirmed and not fixed by this project. The gate's budgets reduce the chance of a timeout but
   cannot turn an engine timeout into a rejection; the fix belongs in Magpie (gate declaration or a
   gate-specific budget).
2. **Magpie npm publication** — `@magpie-community/middleware-privacy-gate` does not exist on npm
   yet. The registry entry is merged; the community workflow must publish the package after the
   0.4.0 per-agent PR #1111 is merged.
3. ~~**Guide-mode MIME metadata** — [issue #795](https://github.com/magpie-community/plugins/issues/795)~~ —
   **closed 2026-11-07** by `0.3.1`. `guideMime` was replaced with `guideMediaClass`: the guide prompt
   now names a fixed coarse class (`image`, `pdf`, `office`, `audio`, `video`, `unknown`) and never
   echoes a raw `media_type`, which was the reported metadata-validation defect.
4. **`@shypie_privacy` publication** — complete. `pii-core` and `local-extract` are at `0.3.0`; DSH is at `0.3.1`;
   the Magpie mirror is published at `0.4.0`. The `0.3.0` release is tagged `v0.3.0`.
5. **Legacy npm cleanup** — the published `@shypie_privacy/magpie-privacy-gate` mirror is now `0.4.0`;
   its old `0.1.1` stage and the `0.3.0` line still need cleanup. Both require an authenticated npm
   write: `npm stage reject a9792716-3890-46a2-ae6f-c92e0fcf3aae` and
   `npm deprecate "@shypie_privacy/magpie-privacy-gate@0.3.0" "…"`.
6. **ShyPie legacy middleware source** — `plugins/magpie-privacy-gate` is a published 0.4.0 mirror
   with the per-agent page/panel/action and the canonical 72 cases; the canonical source remains the
   in-tree community package.
7. **GitHub releases** — tag `v0.3.0` is pushed; the GitHub release is still to be created. `v0.2.0` and `v0.1.1` are previous tags.

## 7. Definition of done for the initial goal

- [x] Local document/OCR conversion with fail-closed blocking.
- [x] DSH ingestion filtering/extraction tools.
- [x] Magpie structural gate, including valid multi-turn vendor-signature replays.
- [x] `pii-core`, `local-extract`, `dsh-privacy-gate` published.
- [x] Magpie community package merged in-tree and registry entry merged.
- [ ] Magpie 0.4.0 per-agent controls merged (PR #1111).
- [x] ShyPie mirror synchronized to 0.4.0 source with 72/72 mirror tests.
- [x] Both marketplace listings merged.
- [ ] Magpie community package published on npm.
- [x] `pii-core` and `local-extract` published at `0.3.0`; DSH published at `0.3.1`; Magpie mirror published at `0.4.0`; `v0.3.0` tagged.
- [x] Guide-mode MIME issue fixed/closed (upstream `0.3.1`, #795 closed 2026-11-07).
- [ ] Legacy `0.3.0` deprecated and old `0.1.1` stage rejected.
- [x] Tag `v0.3.0` pushed.
- [ ] GitHub release created from `v0.3.0`.

## 8. Sources of truth

- Interfaces and residual limits: [docs/interface-contract.md](docs/interface-contract.md),
  [docs/design.md](docs/design.md).
- Install and verification: [docs/install.md](docs/install.md).
- Release, stage IDs and marketplace state: [docs/publish.md](docs/publish.md).
- Magpie submission: [PR #685](https://github.com/magpie-community/plugins/pull/685); `0.3.0` release
  [PR #798](https://github.com/magpie-community/plugins/pull/798), `0.3.1` guide-media fix
  [PR #838](https://github.com/magpie-community/plugins/pull/838), and `0.4.0` per-agent controls
  [PR #1111](https://github.com/magpie-community/plugins/pull/1111).
- Magpie guide-MIME issue (closed by `0.3.1`):
  [issue #795](https://github.com/magpie-community/plugins/issues/795).
- Magpie engine timeout fail-open: [yetone/magpie#5305](https://github.com/yetone/magpie/issues/5305).
- Security review (historical + addendum):
  [docs/research/security-review.md](docs/research/security-review.md).
