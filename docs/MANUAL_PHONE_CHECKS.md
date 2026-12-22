yes# Manual Real-Phone Checks

Headless Chromium on desktop cannot substitute for real mobile hardware (thermal throttling, low-RAM OOM killers, Safari/iOS WebGPU quirks, mobile cellular flakiness, and battery saver modes). Complete these checks on physical phones after each phase.

## Phase 0 — Foundations
1. Serve `packages/demo` over LAN or HTTPS tunnel (`pnpm --filter @jugaad/demo preview --host`).
2. **Budget Android (Chrome, 3–4 GB RAM):**
   - Open `/index.html`, `/hello-transformers.html`, and `/hello-webllm.html`.
   - Tap "Load Transformers.js runtime" — verify it reports `webgpu` or `wasm` honestly without crashing or freezing the tab.
   - Tap "Load WebLLM runtime" — verify it loads cleanly and reports `webgpu` or `unavailable` honestly.
3. **Mid-range / Flagship Android (Chrome):**
   - Verify whether `webgpu` adapter is acquired on both hello pages.
   - Confirm `crossOriginIsolated` behavior matches server COOP/COEP headers.
4. **iPhone (Safari, iOS 18+):**
   - Open both hello pages; verify the backend printed matches actual WebGPU availability on that iOS version.
   - Record exact browser version, OS version, and backend reported (do not guess).
5. **Slow / airplane mode check:**
   - Toggle Airplane Mode and navigate between pages — confirm expected offline failure before Phase 3 Service Worker is added.

## Phase 1 — `probe()`
1. Deploy or serve `packages/demo` over HTTPS and open `/probe.html`.
2. **Budget Android (Chrome, 3–4 GB RAM):**
   - Confirm total probe duration stays `< 3000 ms`, `timedOut=false`, and the page stays responsive.
   - Check confidence badges: `memory.deviceMemoryGiB` is `coarse`, `wasm.simd` and `wasm.threads` are `exact`, `storage.freeBytes` is `coarse`.
   - Record real `mflops` and `memoryBandwidthGBps` (do not invent numbers) and whether `webgpu.available` is `true` or `false`.
3. **Mid-range / Flagship Android (Chrome):**
   - Confirm `webgpu.adapterBucket` shows a coarse bucket (`qualcomm` / `arm` / etc.) with NO raw GPU model string.
   - Verify `webgpu.limits.maxBufferSize` and `hasShaderF16` report `exact` values.
4. **iPhone (Safari, iOS 17/18+):**
   - Confirm `memory.deviceMemoryGiB` shows `—` with `unknown` badge and `meta.partial=true`.
   - Test once in Safari Private Browsing — confirm `probe()` does **not** throw even if storage API rejects.
5. **Thermal / battery saver check:**
   - Run `probe()` twice on a warm phone or with Low Power / Battery Saver enabled; verify duration still respects the 3 s budget.

## Phase 2 — Runtime Interface, Adapters & `models.json`
1. Open `/models.html` on a phone and verify all 11 verified builds render cleanly across `tiny`, `small`, `medium`, and `strong` tiers with readable licence and source links.
2. Check the **Chrome Prompt API** status line on Android Chrome and iOS Safari — confirm it reports availability honestly (feature-detect only, zero unexpected download prompts).
3. Verify Hugging Face source links open without gated-access errors for the models you plan to test.
4. *(Optional real-weight smoke test once Phase 3 resumable loader is wired)*: load `tiny` tier (`SmolLM2-360M-Instruct-ONNX` q4f16 or `gemma-3-270m-it-ONNX` q4f16) and confirm whether WebGPU runs or falls back cleanly to WASM inside the Worker without freezing the UI.
