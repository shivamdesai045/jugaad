import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "transformers.worker": "src/runtime/workers/transformers.worker.ts",
    "webllm.worker": "src/runtime/workers/webllm.worker.ts",
  },
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  target: "es2022",
  treeshake: true,
  minify: true,
  deps: {
    neverBundle: ["@huggingface/transformers", "@mlc-ai/web-llm"],
  },
});
