# Jugaad.js — Implementation Plan

## Initial Repository Inspection
- Path: `d:\Projects\Juggad`
- Status at start: **empty directory** (no existing files, no `.git` directory yet).
- Local environment: Node.js `v24.20.0` (satisfies `>= 20.19`), npm `11.19.0`, corepack `0.35.0`, git `2.55.0.windows.4`. `pnpm` not yet installed globally (will install/enable via npm/corepack).
- No existing work was modified, deleted, or overwritten.

## Product Overview
Jugaad.js makes in-browser AI run reliably on any phone — cheap or expensive — through a five-stage pipeline:

```text
Probe → Decide → Load → Run → Learn
```

1. **Jugaad library (`@jugaad/core`)**: probes device capabilities, selects the right-sized model via policy rules (and later learned JSON weights), downloads weights safely (chunked HTTP Range resume, hash verification, offline Cache API/OPFS + Service Worker), and executes inference in a Web Worker.
2. **Device Atlas (`atlas-web` + `atlas-api`)**: opt-in public benchmarking page (`/bench`) feeding a public dashboard and open dataset (CSV export), powering empirical updates to the model-picking policy.

## Stack & Pinning Strategy
- **Language & Build**: TypeScript (strict), pnpm workspaces, Vite (+ React for dashboard/demo), `tsdown` for `@jugaad/core` library bundling. Node.js >= 20.19.
- **AI Engines (lazy-loaded)**: Transformers.js v4 (`@huggingface/transformers`, WebGPU with WASM fallback) as primary; WebLLM (`@mlc-ai/web-llm`) as secondary. Future optional feature-detect: `wllama`, Chrome Prompt API.
- **Runtime Isolation & Storage**: Web Workers for inference; Cache API / OPFS + Service Worker for offline app shell & model weights.
- **Backend & Hosting**: Cloudflare Workers + D1 (validated with `zod`), Cloudflare Pages.
- **Testing & CI**: Vitest (unit tests with mocked `navigator` and real device-profile fixtures), Playwright (Chromium), GitHub Actions.
  - **CI Browser Note**: Local Windows runs reuse the locally installed Google Chrome via `scripts/run-e2e.mjs` when `CI` is unset. CI workflows **must** run `pnpm exec playwright install chromium` (or `npx playwright install --with-deps chromium` on Linux runners) before executing `pnpm run test:e2e`.
- **Exact Pinning**: All dependencies pinned to exact versions (no `^` or `~`) checked directly against npm before installation.

## Repository Layout
```text
.
├── PLAN.md
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── eslint.config.mjs
├── playwright.config.ts
├── packages/
│   ├── core/          # @jugaad/core: probe, policy, loader, runtimes, types
│   ├── atlas-web/     # Vite + React: Device Atlas dashboard + /bench page
│   ├── atlas-api/     # Cloudflare Worker + D1 + zod validation
│   └── demo/          # Showcase demo app (Phase 0 hello pages evolve into Phase 6 demo)
├── analysis/          # Python notebooks for Device Atlas analysis & policy v2 fitting
├── docs/              # TEST_REPORT.md, architecture notes, manual phone checklists
└── .github/workflows/ # CI (added/wired in Phase 6; base checks runnable locally from Phase 0)
```

## Phase-by-Phase Plan

### Phase 0 — Foundations
- Initialize pnpm workspace, strict TypeScript base config, ESLint flat config, Vitest, Playwright (Chromium), and `tsdown` build for `packages/core`.
- Create minimal package shells for `core`, `atlas-web`, `atlas-api`, `demo`, plus `analysis/` and `docs/` placeholders.
- Build two standalone hello pages (hosted in `packages/demo`):
  1. `hello-transformers.html` — loads `@huggingface/transformers` (v4, lazy dynamic import inside a worker/page flow), detects and prints the actual backend (`webgpu` or `wasm`) and status.
  2. `hello-webllm.html` — loads `@mlc-ai/web-llm` (lazy dynamic import), checks WebGPU availability/adapter, and prints the backend status honestly (reports unavailability if WebGPU is absent).
- Establish testing pipeline: type-check, lint, unit tests, Playwright smoke/offline/throttle tests, core gzipped bundle size report, and `docs/TEST_REPORT.md`.

### Phase 1 — `probe()`
- Implement `probe(options?)` in `@jugaad/core` returning a `DeviceProfile` covering:
  - CPU logical cores (`hardwareConcurrency`)
  - Approx RAM (`deviceMemory`)
  - WebGPU adapter availability, vendor/architecture buckets (non-fingerprinting), and adapter limits (`maxBufferSize`, `maxStorageBufferBindingSize`, `maxComputeWorkgroupStorageSize`, `maxTextureDimension2D`, etc.)
  - WASM features (basic, SIMD, threads/SharedArrayBuffer, `crossOriginIsolated`)
  - Storage estimate (`quota`, `usage`, free bytes)
  - Browser/OS family & coarse version (from UA-CH with UA fallback)
  - 200–300 ms micro-benchmark (WASM/typed-array matmul + memory bandwidth proxy; WebGPU compute micro-bench if available within budget)
- Every field carries `{ value, confidence: 'exact' | 'coarse' | 'unknown' }`.
- Hard 3 s timeout budget via `AbortController` / `Promise.race`; never throws; always returns partial results with per-field confidence and `errors`/`timings`.
- Unit tests with mocked `navigator` and realistic device-profile fixtures (budget Android, mid-range Android, flagship iOS, laptop w/o WebGPU, desktop w/ WebGPU, Safari private mode).

### Phase 2 — Runtime Interface + Adapters + `models.json`
- Define `RuntimeAdapter` interface:
  - `load(model, onProgress)`
  - `generate(prompt, options): AsyncIterable<TokenChunk>` (async token stream with cancel/abort)
  - `unload()`
  - `stats()` (load time, TTFT, tokens/s, backend used, peak memory estimate)
- Implement Web Worker-backed adapters for:
  - Transformers.js v4 (WebGPU with automatic WASM fallback)
  - WebLLM (WebGPU)
- Optional feature-detect stubs only (no heavy deps): Chrome Prompt API (`LanguageModel` / `ai.languageModel`).
- Curate `models.json` with verified builds and verified licences from each model card:
  - Fields: `id`, `family`, `params`, `quantization`, `downloadSizeBytes`, `peakMemoryBytes`, `backends`, `contextLength`, `licence`, `sourceUrl`, `engine`, `tier`.
  - Tiers:
    - `tiny`: Gemma 3 270M / SmolLM2-360M
    - `small`: Qwen3-0.6B
    - `medium`: Llama 3.2 1B / Qwen3-1.7B
    - `strong`: Gemma 4 E2B
  - Verify exact artifact availability and licence on Hugging Face / MLC model lists before adding each entry.
- Lazy-load engines via dynamic `import()` so `@jugaad/core` stays tiny.

### Phase 3 — Resilient Loader
- `navigator.storage.estimate()` + `navigator.storage.persist()` request helper with clear UI signals.
- Chunked HTTP `Range` downloads with persistent resume metadata (Cache API or OPFS + IndexedDB manifest).
- Streaming SHA-256 hash verification (Web Crypto / incremental).
- Storage backends: OPFS primary (when supported in worker/main) with Cache API fallback, plus cache-eviction detection and recovery.
- Service Worker for offline app shell + cached model metadata.
- Pre-download size/storage warning hook (`onConfirmLargeDownload`).
- Playwright E2E test using route interception that aborts at 60% of a multi-chunk download, verifies partial bytes persisted, resumes with `Range: bytes=<offset>-`, verifies hash match, and completes cleanly.

### Phase 4 — `/bench` Page + Atlas API + Dashboard
- **`/bench` (`packages/atlas-web`)**:
  - Explicit opt-in consent dialog before any benchmark runs or data leaves the device.
  - Tests models smallest → largest with user-visible progress & abort button.
  - Crash detection: writes a `"trial started"` flag in IndexedDB before model load; clears on clean completion/catch; on reload detects surviving flag and offers to report an OOM/tab crash event.
  - Records: load time, TTFT, tokens/s, success/failure/crash, backend used.
- **`packages/atlas-api` (Cloudflare Workers + D1)**:
  - Strict `zod` validation on all inputs/outputs.
  - Privacy by design: stores only coarse hardware buckets (RAM bucket, CPU bucket, GPU class, OS/browser family, coarse storage bucket) and a random ephemeral session ID. **Never stores IP addresses, exact UA strings, or fingerprinting vectors.**
  - D1 free-tier discipline: batched writes, indexed queries, Cache API / KV / edge caching for dashboard aggregates.
  - Open dataset CSV export endpoint (sanitized, coarse-bucketed).
- **Dashboard (`packages/atlas-web`)**:
  - Public summary tables/charts by device tier & engine, CSV download button, clear data freshness & methodology notes. Zero invented numbers (`[X]` placeholders until real submissions arrive).

### Phase 5 — Policy Engine
- **v1 (rule-based)**: deterministic scoring using `DeviceProfile` confidence labels, free storage, memory budget, backend availability, and micro-benchmark tier. Returns chosen model, fallback chain, and human-readable reasoning array (`reasons[]`) for UI transparency.
- **v2 (learned JSON policy)**: Python notebook in `analysis/` trains a small interpretable decision tree / logistic model on Device Atlas CSV export and exports compact JSON weights loaded by `@jugaad/core`. Falls back cleanly to v1 if dataset is insufficient or JSON is absent.
- **Runtime step-down**: monitors TTFT and initial tokens/s during generation; if below threshold, emits a step-down recommendation/event to switch cleanly to the next smaller tier model.

### Phase 6 — Demo App, npm Release & CI
- Full `packages/demo` experience featuring:
  - Live `probe()` readout with confidence badges
  - **"Why this model?"** explanation panel
  - **"Simulate low-end device"** toggle (overrides `DeviceProfile` with a constrained fixture)
  - Resilient download progress + resume + offline indicator
  - Streaming token output + stats bar + step-down trigger demo
- Prepare `@jugaad/core` for npm publication (`tsdown` ESM + `.d.ts`, `exports`, `sideEffects: false`, `files`, bundle-size budget check).
- GitHub Actions CI workflow: install, type-check, lint, unit tests, build, Playwright E2E (Chromium), gzipped bundle size gate.

## Hard Rules & Guardrails
- **Honesty**: Never fabricate benchmark numbers or fake WebGPU passes. Use `[X]` placeholders until real device data exists. Mark WebGPU tests skipped with explicit reason when headless Chromium lacks WebGPU.
- **Licences**: Verify every model licence directly on its model card before adding to `models.json`.
- **Privacy**: Opt-in only, no IP storage, no fingerprinting, coarse buckets + random session ID only.
- **Size**: Keep `@jugaad/core` small; lazy-load `@huggingface/transformers` and `@mlc-ai/web-llm`.
- **Stop after each phase**: Provide summary, exact commands, test results, known issues, next phase, and wait for user approval.
