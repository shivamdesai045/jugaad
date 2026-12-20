# Test Report — Phase 0 (Foundations & Wrap-Up)

Date: 2026-12-20
Environment: Windows, Node.js `v24.20.0`, pnpm `12.30.1`, local Chrome `159.0.8154.112` (headless via Playwright).

## Summary

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Clean install | `pnpm install --frozen-lockfile` | **PASS** | After removing all `node_modules`, exited 0 in 1 s (`198/198` reused from store). Uses pnpm 12 `allowBuilds` (`onnxruntime-node: false`, `protobufjs: false`) in `pnpm-workspace.yaml`. |
| Type-check | `pnpm run type-check` | **PASS** | `@jugaad/core` built (`tsdown`, 1.36 s) + `tsc -p tsconfig.json` passed on `@jugaad/core` and `@jugaad/demo` |
| Lint | `pnpm run lint` | **PASS** | Fixed `no-useless-assignment` in `scripts/run-e2e.mjs`; `eslint .` exited 0 with 0 errors and 0 warnings |
| Unit tests | `pnpm run test` | **PASS** | Vitest `5.1.2`: 1 test file, **3 passed**, 0 failed (552 ms) |
| Build | `pnpm run build` | **PASS** | `@jugaad/core` (`tsdown`, 620 ms) and `@jugaad/demo` (`vite build`, 1.06 s) succeeded |
| Cloudflare Pages headers | `Test-Path packages/demo/dist/_headers` | **PASS** | `True` — COOP/COEP headers copied from `packages/demo/public/_headers` |
| Bundle size | `pnpm run size` | **PASS** | `@jugaad/core` `index.mjs`: **860 B raw / 496 B gzip** |
| E2E (Playwright) | `pnpm run test:e2e` | **PASS** | **6 passed**, 0 failed, 0 skipped via `scripts/run-e2e.mjs` + Chrome `159.0.8154.112` |

## Playwright E2E Breakdown (`e2e/phase0.spec.ts`)
- **PASS**: `index page renders links and @jugaad/core info`
- **PASS**: `WebGPU adapter smoke check (skips honestly if unavailable)` — **not skipped** because headless Chrome `159.0.8154.112` on this Windows host returned a WebGPU adapter.
- **PASS**: `hello-transformers page detects backend and lazy-loads runtime`
- **PASS**: `hello-webllm page detects backend and lazy-loads runtime`
- **PASS**: `offline navigation fails cleanly before Phase 3 Service Worker`
- **PASS**: `page renders and detects backend under slow 3G network throttling`

## Skipped / Not Yet Applicable Tests
- **60% download cut & HTTP Range resume test**: Not yet implemented — depends on the Phase 3 resumable loader (`packages/core`). Scheduled for Phase 3.
- **WASM-only fallback E2E test**: Not separately forced yet in Phase 0 because this host's headless Chrome exposed WebGPU. Will be explicitly exercised in Phase 1/2 by disabling WebGPU / mocking missing `navigator.gpu` in E2E as well as unit tests.
- **Model inference benchmarks**: No model downloads or inference runs exist in Phase 0. All benchmark numbers remain `[X]` placeholders.

## Lazy-Load Verification (`packages/demo` build)
- Page entry chunks (loaded initially):
  - `dist/assets/transformers-BghT3TBR.js`: 1.53 kB raw / **0.81 kB gzip**
  - `dist/assets/webllm-DL96gHdZ.js`: 1.41 kB raw / **0.76 kB gzip**
- Engine chunks (loaded only on button click via dynamic `import()`):
  - `dist/assets/transformers.web-BxH5MhMu.js`: 579.49 kB raw / **164.72 kB gzip**
  - `dist/assets/lib-Ppwc0xND.js` (WebLLM): 6,138.24 kB raw / **2,193.42 kB gzip**
  - `dist/assets/ort-wasm-simd-threaded.asyncify-*.wasm`: 26,861.77 kB raw / **6,762.79 kB gzip**

## Known Issues
1. **`pnpm` 12 `ignoredBuiltDependencies` vs `allowBuilds`**: pnpm `12.30.1` ignored `ignoredBuiltDependencies` and uses `allowBuilds: { onnxruntime-node: false, protobufjs: false }` (generated via `pnpm approve-builds !onnxruntime-node !protobufjs`). Clean install now exits 0. Note: `tsdown` still prints a non-fatal notice `Packages awaiting approval: tsdown skills` (does not fail install).
2. **Playwright bundled Chromium not installed locally**: `%LOCALAPPDATA%\ms-playwright` is empty. Local runs reuse installed Chrome via `scripts/run-e2e.mjs`. CI must run `pnpm exec playwright install chromium` (documented in `PLAN.md`).
3. **Vite large-chunk warning**: Expected for the lazy-loaded `@huggingface/transformers` and `@mlc-ai/web-llm` runtime chunks; neither is in the initial page bundle.
4. **Git remote configured, not pushed**: Commit `"Phase 0: foundations"` created on `main` with remote `origin` set to `https://github.com/shivamdesai045/Juggad.git` (not pushed).

## Manual Real-Phone Checks Required
See [MANUAL_PHONE_CHECKS.md](./MANUAL_PHONE_CHECKS.md) for the Phase 0 checklist across budget Android, mid-range/flagship Android, iPhone Safari, and Airplane Mode.
