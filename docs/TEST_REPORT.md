# Test Report — Phase 2 (Runtime Interface, Adapters & `models.json`)

Date: 2026-12-22
Environment: Windows, Node.js `v24.20.0`, pnpm `12.30.1`, local Chrome `159.0.8154.112` (headless via Playwright).

## Summary

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Lockfile sync | `pnpm install` | **PASS** | Exit 0 (2.8 s) after adding optional `peerDependencies` (`@huggingface/transformers`, `@mlc-ai/web-llm`) |
| Type-check | `pnpm run type-check` | **PASS** | `@jugaad/core` built (`tsdown`, 1.86 s) + `tsc -p tsconfig.json` passed on `@jugaad/core` and `@jugaad/demo` |
| Lint | `pnpm run lint` | **PASS** | `eslint .` exited 0 with 0 errors and 0 warnings |
| Unit tests | `pnpm run test` | **PASS** | Vitest `5.1.2`: 3 test files, **25 passed**, 0 failed (1.17 s) |
| Build | `pnpm run build` | **PASS** | `@jugaad/core` (`tsdown`, 2.02 s) and `@jugaad/demo` (`vite build`, 895 ms) succeeded |
| Bundle size | `pnpm run size` | **PASS** | `@jugaad/core` `index.mjs`: **26,008 B raw / 7,704 B gzip**; workers: **1,340 B** & **1,054 B** gzip |
| E2E (Playwright) | `pnpm run test:e2e` | **PASS** | **12 passed**, 0 failed, 0 skipped (6.0 s) via Chrome `159.0.8154.112` |

## `@jugaad/core` Bundle Breakdown (`pnpm run size`)
- `index.mjs`: **26,008 B raw / 7,704 B gzip** (~7.5 KiB gzip — includes `probe()`, `models.json`, Prompt API feature-detect, `TransformersAdapter`, `WebLLMAdapter`)
- `transformers.worker.mjs`: **2,971 B raw / 1,340 B gzip** (lazy-imports `@huggingface/transformers`)
- `webllm.worker.mjs`: **2,169 B raw / 1,054 B gzip** (lazy-imports `@mlc-ai/web-llm`)
- Total across all 3 entries: **31,148 B raw / 10,098 B gzip**

## Verified Model Catalog (`packages/core/models.json` — 11 builds)
All Hugging Face repos checked live (`gated: false`, exact `blobs=true` byte sums, `config.json` `max_position_embeddings`, and model-card licences). All WebLLM IDs verified against `@mlc-ai/web-llm@0.2.89` `prebuiltAppConfig`:
- **Transformers.js (6)**: `gemma-3-270m-it-ONNX` (`gemma`), `SmolLM2-360M-Instruct-ONNX` (`apache-2.0`), `Qwen3-0.6B-ONNX` (`apache-2.0`), `Llama-3.2-1B-Instruct-ONNX` (`llama3.2`), `Qwen3-1.7B-ONNX` (`apache-2.0`), `gemma-4-E2B-it-ONNX` (`apache-2.0`).
- **WebLLM (5)**: `SmolLM2-360M-Instruct-q4f16_1-MLC` (`apache-2.0`), `Qwen3-0.6B-q4f16_1-MLC` (`apache-2.0`), `Llama-3.2-1B-Instruct-q4f16_1-MLC` (`llama3.2`), `Qwen3-1.7B-q4f16_1-MLC` (`apache-2.0`), `gemma-4-E2B-it-q4f16_1-MLC` (`apache-2.0`).
- **Note**: Gemma 3 270M IT has **no prebuilt WebLLM build** in `@mlc-ai/web-llm@0.2.89`, so it is listed for `transformers` only.

## Unit Test Breakdown (`vitest`)
- `packages/core/src/index.test.ts` (**3 passed**): version `0.2.0`, pipeline stages, backend detection.
- `packages/core/src/probe.test.ts` (**12 passed**): 6 device fixtures, hard 3 s budget clamp, timeout/partial return, hostile getters, privacy checks, 200–300 ms micro-benchmark, `crossOriginIsolated: false`.
- `packages/core/src/runtime.test.ts` (**10 passed**): catalog schema/licences/URLs/tiers, Gemma 3 270M transformers-only invariant, filtering, `detectChromePromptApi()` (modern, legacy, absent, throwing), mock-Worker `TransformersAdapter` full lifecycle (`load` + progress + `generate` token stream + `stats` + `unload`), engine mismatch guard, `WebLLMAdapter` `AbortController` cancel, worker load error propagation.

## Playwright E2E Breakdown (`12 passed, 6.0 s`)
- `e2e/phase0.spec.ts` (**7 passed**): index (updated selector to `a[href="./hello-webllm.html"]`), hello-transformers, hello-webllm, live jsDelivr CDN ORT wasm/mjs under COOP/COEP (`3.4 s`), WebGPU smoke check (**not skipped** — adapter available on Chrome `159.0.8154.112`), offline navigation fails cleanly before Phase 3 SW, slow 3G throttling.
- `e2e/phase1.spec.ts` (**3 passed**): `probe()` page under COOP/COEP, forced WASM-only fallback (`navigator.gpu` masked), slow 3G throttling.
- `e2e/phase2.spec.ts` (**2 passed**): `/models.html` renders all 11 verified builds across 4 tiers + Prompt API status with 0 console/page errors; slow 3G throttling.

## Top 5 Largest Files in `packages/demo/dist`
All files remain well under Cloudflare Pages' 25 MiB per-file limit (no `.wasm` emitted):

| Rank | File | MiB | Bytes |
| --- | --- | --- | --- |
| 1 | `assets/lib-Bz4lV_5z.js` (WebLLM worker lazy chunk) | 5.85 | 6,138,882 |
| 2 | `assets/lib-Ppwc0xND.js` (WebLLM hello page lazy chunk) | 5.85 | 6,138,245 |
| 3 | `assets/transformers.web-CPAw1u95.js` (Transformers worker lazy chunk) | 0.51 | 530,725 |
| 4 | `assets/transformers.web-CPDgnzUS.js` (Transformers hello page lazy chunk) | 0.50 | 528,360 |
| 5 | `assets/dist-Dlso3jjU.js` (`@jugaad/core`) | 0.02 | 20,030 |

## Skipped / Not Yet Applicable Tests
- **60% download cut & HTTP Range resume test**: Scheduled for **Phase 3** (resilient loader).
- **Live multi-hundred-MB model download & inference test**: Not run in automated CI/unit tests to avoid downloading GBs of weights. All TTFT / tokens/s benchmark metrics remain `[X]` placeholders until Phase 4 Device Atlas runs on real devices.

## Known Issues
1. `packages/demo/dist` currently emits two separate lazy WebLLM chunks (`~5.85 MiB` each) and two Transformers.js chunks (`~0.5 MiB` each) because the Phase 0 hello pages import engines directly on the main thread while Phase 2 adapters import them inside ES module Workers. Consolidating onto the Worker adapters in Phase 6 will remove the duplicate chunks.
2. `transformers.worker.ts` currently uses soft abort (`aborted = true` stops emitting tokens); true mid-decode interruption depends on upstream `StoppingCriteria` / model support.
3. Transformers.js `peakMemoryBytes` values are conservative estimates (`peakMemorySource: "estimated-from-weights"`) until real-phone memory data is gathered in Phase 4.
4. Live CDN E2E test requires outbound internet access to `cdn.jsdelivr.net`.

## Manual Real-Phone Checks Required
See [MANUAL_PHONE_CHECKS.md](./MANUAL_PHONE_CHECKS.md) for Phase 2 checks.
