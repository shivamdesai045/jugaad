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

## Notes for Future Phases
- **Phase 4 (`@jugaad/atlas-web` + `@jugaad/atlas-api`)**: `atlas-web` will deploy as its own Cloudflare Pages project (with its own `public/_headers`), and `atlas-api` will deploy as a Cloudflare Worker bound to a D1 database.
