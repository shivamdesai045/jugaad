import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defaultClientConditions, defineConfig } from "vite";

function readOrtWebVersion(): string {
  const lockfilePath = resolve(import.meta.dirname, "../../pnpm-lock.yaml");
  const lockfile = readFileSync(lockfilePath, "utf8");
  const match = lockfile.match(/^\s*['"]?onnxruntime-web@([^'":\s]+)['"]?:/m);
  if (!match?.[1]) {
    throw new Error("Could not find exact onnxruntime-web version in pnpm-lock.yaml");
  }
  return match[1];
}

const ortWebVersion = readOrtWebVersion();

export default defineConfig({
  define: {
    __ORT_WASM_VERSION__: JSON.stringify(ortWebVersion),
  },
  resolve: {
    // Use onnxruntime-web's external-WASM entry (ort.webgpu.min.mjs) instead of
    // ort.webgpu.bundle.min.mjs so Vite does not emit the 25.6 MiB .wasm asset
    // into dist/ (exceeds Cloudflare Pages' 25 MiB per-file limit).
    conditions: ["onnxruntime-web-use-extern-wasm", ...defaultClientConditions],
  },
  worker: {
    format: "es",
  },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        probe: resolve(import.meta.dirname, "probe.html"),
        models: resolve(import.meta.dirname, "models.html"),
        transformers: resolve(import.meta.dirname, "hello-transformers.html"),
        webllm: resolve(import.meta.dirname, "hello-webllm.html"),
      },
    },
  },
  server: {
    port: 4173,
    strictPort: true,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
});
