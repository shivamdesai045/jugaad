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
