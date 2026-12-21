# Deploying to Cloudflare Pages

This guide covers deploying the Phase 0 `@jugaad/demo` app (and later the Phase 4 `atlas-web` app) to Cloudflare Pages with the COOP/COEP headers required for `crossOriginIsolated` and WASM threads (`SharedArrayBuffer`).

## Build Settings (Cloudflare Pages Dashboard)

| Setting | Value |
| --- | --- |
| Framework preset | None (or Vite) |
| Root directory | `/` (repo root) |
| Build command | `pnpm install --frozen-lockfile && pnpm --filter @jugaad/core build && pnpm --filter @jugaad/demo build` |
| Build output directory | `packages/demo/dist` |
| Node.js version | `>= 20.19` (set `NODE_VERSION=22` or `24` in Environment Variables) |

> **Headers:** Vite copies `packages/demo/public/_headers` directly into `packages/demo/dist/_headers`. Cloudflare Pages automatically serves:
> ```text
> Cross-Origin-Opener-Policy: same-origin
> Cross-Origin-Embedder-Policy: require-corp
> ```
> Verify after deploy in browser DevTools console that `crossOriginIsolated === true`.

## Deploy via CLI (`wrangler`)

From the repo root after building:

```bash
pnpm install --frozen-lockfile
pnpm --filter @jugaad/core build
pnpm --filter @jugaad/demo build
npx wrangler pages deploy packages/demo/dist --project-name=jugaad-demo
```

## Deploy via Git Integration

1. Push the repository to GitHub (`shivamdesai045/Juggad`).
2. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the repository and `main` branch.
4. Enter the Build Settings from the table above and deploy.

## Cloudflare Pages 25 MiB File Limit (ORT WASM)
Cloudflare Pages rejects individual files larger than **25 MiB**. By default, `onnxruntime-web/webgpu` resolves to `ort.webgpu.bundle.min.mjs`, which causes Vite to emit `ort-wasm-simd-threaded.asyncify-*.wasm` (**25.62 MiB**) into `packages/demo/dist/assets/`.

To avoid this cleanly (without deleting files or running `wasm-opt`):
1. `packages/demo/vite.config.ts` enables `onnxruntime-web`'s built-in external-WASM export condition (`onnxruntime-web-use-extern-wasm`), which resolves `ort.webgpu.min.mjs` (no bundled `.wasm` asset).
2. The exact installed `onnxruntime-web` version is read from `pnpm-lock.yaml` at build time (no `"latest"`) and injected as `__ORT_WASM_VERSION__` (currently `1.31.0-dev.20260914-8d85527a0`).
3. `packages/demo/src/hello-transformers.ts` explicitly sets `env.backends.onnx.wasm.wasmPaths` to:
   - `https://cdn.jsdelivr.net/npm/onnxruntime-web@<version>/dist/ort-wasm-simd-threaded.asyncify.mjs`
   - `https://cdn.jsdelivr.net/npm/onnxruntime-web@<version>/dist/ort-wasm-simd-threaded.asyncify.wasm`
4. Verified live jsDelivr headers satisfy `COEP: require-corp`: `access-control-allow-origin: *` and `cross-origin-resource-policy: cross-origin`.
5. Largest file in `packages/demo/dist` after this change is `lib-Ppwc0xND.js` at **5.85 MiB** (well under the 25 MiB limit).

> **Note for Phase 3 (offline):** Because ORT WASM is loaded from jsDelivr CDN, Phase 3's resilient loader / Service Worker will cache the pinned CDN assets in OPFS / Cache API for offline inference.

## Notes for Future Phases
- **Phase 4 (`@jugaad/atlas-web` + `@jugaad/atlas-api`)**: `atlas-web` will deploy as its own Cloudflare Pages project (with its own `public/_headers`), and `atlas-api` will deploy as a Cloudflare Worker bound to a D1 database.
