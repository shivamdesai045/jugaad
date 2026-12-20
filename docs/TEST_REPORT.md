# Test Report — Phase 0 (Foundations)

Date: 2026-12-20
Environment: Windows, Node.js `v24.20.0`, pnpm `12.30.1`, local Chrome `159.0.8154.112` (headless via Playwright).

## Summary

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Type-check | `pnpm run type-check` | **PASS** | `@jugaad/core` built + `tsc -p tsconfig.json` passed on `@jugaad/core` and `@jugaad/demo` |
| Lint | `pnpm run lint` | **PASS** | `eslint .` (ESLint 10 + `typescript-eslint` strict) exited 0 with no errors/warnings |
| Unit tests | `pnpm run test` | **PASS** | Vitest `5.1.2`: 1 test file, **3 passed**, 0 failed (813 ms) |
| Build | `pnpm run build` | **PASS** | `@jugaad/core` (`tsdown`, 1.23 s) and `@jugaad/demo` (`vite build`, 1.07 s) succeeded |
| Bundle size | `pnpm run size` | **PASS** | `@jugaad/core` `index.mjs`: **860 B raw / 496 B gzip** |
| E2E (Playwright) | `pnpm run test:e2e` | **PASS** | **6 passed**, 0 failed, 0 skipped (5.7 s) via `scripts/run-e2e.mjs` + Chrome `159.0.8154.112` |

## Playwright E2E Breakdown (`e2e/phase0.spec.ts`)
- **PASS**: `index page renders links and @jugaad/core info` (1.6 s)
- **PASS**: `WebGPU adapter smoke check (skips honestly if unavailable)` (1.8 s) — **not skipped** because headless Chrome `159.0.8154.112` on this Windows host returned a WebGPU adapter.
- **PASS**: `hello-transformers page detects backend and lazy-loads runtime` (2.1 s)
- **PASS**: `hello-webllm page detects backend and lazy-loads runtime` (3.3 s)
- **PASS**: `offline navigation fails cleanly before Phase 3 Service Worker` (643 ms)
- **PASS**: `page renders and detects backend under slow 3G network throttling` (2.5 s)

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
1. **`pnpm install` exits with `ERR_PNPM_IGNORED_BUILDS`**: pnpm 12 blocks lifecycle scripts for `onnxruntime-node@1.30.0` and `protobufjs@7.6.6` until reviewed via `pnpm approve-builds`. These native Node postinstall scripts are not required for browser builds/tests.
2. **Playwright bundled Chromium not installed locally**: `%LOCALAPPDATA%\ms-playwright` is empty. `scripts/run-e2e.mjs` falls back to locally installed Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) when `CI` is unset, and manages the `vite preview` server lifecycle cleanly on Windows to avoid Playwright `webServer` hang issues. Run `pnpm exec playwright install chromium` when setting up CI or machines without Chrome.
3. **Vite large-chunk warning**: Expected for the lazy-loaded `@huggingface/transformers` and `@mlc-ai/web-llm` runtime chunks; neither is in the initial page bundle.
4. **No git repository initialized yet**: `d:\Projects\Juggad` was empty and does not currently have a `.git` directory.

## Manual Real-Phone Checks Required
See [MANUAL_PHONE_CHECKS.md](./MANUAL_PHONE_CHECKS.md) for the Phase 0 checklist across budget Android, mid-range/flagship Android, iPhone Safari, and Airplane Mode.
