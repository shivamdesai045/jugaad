# Test Report — Phase 0 (Cloudflare Pages 25 MiB Fix)

Date: 2026-12-21
Environment: Windows, Node.js `v24.20.0`, pnpm `12.30.1`, local Chrome `159.0.8154.112` (headless via Playwright).

## Root Cause & Fix
- **Root cause:** `packages/demo/src/hello-transformers.ts` dynamically imports `@huggingface/transformers@4.3.2`, whose `dist/transformers.web.js:8493` imports `onnxruntime-web/webgpu`. By default that resolves to `ort.webgpu.bundle.min.mjs`, which contains a static `new URL("ort-wasm-simd-threaded.asyncify.wasm", import.meta.url)` reference causing Vite to emit `ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm` (**25.62 MiB / 26,861,777 B**), exceeding Cloudflare Pages' 25 MiB per-file limit.
- **File > 20 MiB before fix:** only `packages/demo/dist/assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm` (**25.62 MiB**).
- **Fix (no deletion, no `wasm-opt`):**
  - Enabled `onnxruntime-web`'s built-in external-WASM export condition (`onnxruntime-web-use-extern-wasm`) in `packages/demo/vite.config.ts` so Vite bundles `ort.webgpu.min.mjs` (66.5 kB) with zero local `.wasm` assets emitted.
  - Read exact installed `onnxruntime-web` version from `pnpm-lock.yaml` (`1.31.0-dev.20260914-8d85527a0`, no `"latest"`) and injected `__ORT_WASM_VERSION__`.
  - Explicitly set `transformers.env.backends.onnx.wasm.wasmPaths` in `packages/demo/src/hello-transformers.ts` to the pinned jsDelivr CDN URLs (`.mjs` and `.wasm`).
  - Added `<link rel="icon" href="data:," />` to the three demo HTML pages to eliminate the `/favicon.ico` 404 console error.

## Summary

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Type-check | `pnpm run type-check` | **PASS** | `@jugaad/core` built (`tsdown`, 994 ms) + `tsc -p tsconfig.json` passed on `@jugaad/core` and `@jugaad/demo` |
| Lint | `pnpm run lint` | **PASS** | `eslint .` exited 0 with 0 errors and 0 warnings |
| Unit tests | `pnpm run test` | **PASS** | Vitest `5.1.2`: 1 test file, **3 passed**, 0 failed (921 ms) |
| Build | `pnpm run build` | **PASS** | `@jugaad/core` (`tsdown`, 922 ms) and `@jugaad/demo` (`vite build`, 920 ms) succeeded |
| Bundle size | `pnpm run size` | **PASS** | `@jugaad/core` `index.mjs`: **860 B raw / 496 B gzip** |
| E2E (Playwright) | `pnpm run test:e2e` | **PASS** | **7 passed**, 0 failed, 0 skipped (14.8 s) via Chrome `159.0.8154.112` (live jsDelivr CDN check under `COOP: same-origin` / `COEP: require-corp`) |

## Top 5 Largest Files in `packages/demo/dist`
All files are well below Cloudflare Pages' 25 MiB limit (no `.wasm` files emitted):

| Rank | File | Size (MiB) | Size (bytes) |
| --- | --- | --- | --- |
| 1 | `assets/lib-Ppwc0xND.js` (WebLLM lazy chunk) | 5.85 MiB | 6,138,245 B |
| 2 | `assets/transformers.web-CPDgnzUS.js` (Transformers.js lazy chunk) | 0.50 MiB | 528,360 B |
| 3 | `assets/transformers-qpAvYAsO.js` | 0.00 MiB | 1,963 B |
| 4 | `index.html` | 0.00 MiB | 1,847 B |
| 5 | `assets/preload-helper-BX4g8YCu.js` | 0.00 MiB | 1,700 B |

## Playwright E2E Breakdown (`e2e/phase0.spec.ts`)
- **PASS**: `index page renders links and @jugaad/core info` (2.1 s)
- **PASS**: `hello-transformers page detects backend and lazy-loads runtime` (3.3 s)
- **PASS**: `hello-webllm page detects backend and lazy-loads runtime` (4.8 s)
- **PASS**: `CDN ORT wasm and mjs load cleanly under COOP/COEP with no console errors` (8.4 s) — verified `crossOriginIsolated === true`, pinned version `1.31.0-dev.20260914-8d85527a0`, HTTP 200 on both `.wasm` and `.mjs`, `content-type: application/wasm`, `cross-origin-resource-policy: cross-origin`, valid `\0asm` header, `> 20 MiB`, 0 failed responses, 0 console errors, 0 page errors.
- **PASS**: `WebGPU adapter smoke check (skips honestly if unavailable)` (1.5 s) — **not skipped** because headless Chrome `159.0.8154.112` on this Windows host exposed a WebGPU adapter.
- **PASS**: `offline navigation fails cleanly before Phase 3 Service Worker` (2.7 s)
- **PASS**: `page renders and detects backend under slow 3G network throttling` (2.3 s)

## jsDelivr Header Verification (COEP Compatibility)
Checked live via `curl.exe -sI` on `onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort-wasm-simd-threaded.asyncify.{wasm,mjs}`:
- Status: `HTTP/1.1 200 OK`
- `access-control-allow-origin: *`
- `cross-origin-resource-policy: cross-origin`
- `Cache-Control: public, max-age=31536000, s-maxage=31536000, immutable`
- `Content-Type: application/wasm` (`.wasm`), `application/javascript; charset=utf-8` (`.mjs`)

## Skipped / Not Yet Applicable Tests
- **60% download cut & HTTP Range resume test**: Not yet implemented — depends on the Phase 3 resumable loader.
- **WASM-only fallback E2E test**: Not separately forced in Phase 0 because headless Chrome on this host exposed WebGPU. Scheduled for Phase 1/2.
- **Offline CDN WASM caching**: Scheduled for Phase 3 (Service Worker / OPFS).

## Known Issues
1. The new live CDN E2E test requires outbound internet access to `cdn.jsdelivr.net` (runs in CI and outside offline sandboxes).
2. Local `pnpm run test:e2e` uses installed Chrome; CI must run `pnpm exec playwright install chromium` (see `PLAN.md`).
3. Vite large-chunk warning remains for the lazy-loaded WebLLM (`lib-*.js`, 2.19 MB gzip) and Transformers.js (`transformers.web-*.js`, 146.95 kB gzip) chunks; page entry bundles remain `< 1.1 kB gzip`.
