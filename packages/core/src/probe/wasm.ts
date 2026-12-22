import { exactField, unknownField, type ProbeError, type WasmProfile } from "./types.js";

// Minimal valid WebAssembly module with a single v128.const SIMD instruction.
const WASM_SIMD_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b,
  0x03, 0x02, 0x01, 0x00, 0x0a, 0x0a, 0x01, 0x08, 0x00, 0x41, 0x00, 0xfd, 0x0f, 0x0b,
]);

// Minimal valid WebAssembly module with i32x4.relaxed_trunc_f32x4_s (0xfd 0x101).
const WASM_RELAXED_SIMD_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b,
  0x03, 0x02, 0x01, 0x00, 0x0a, 0x13, 0x01, 0x11, 0x00, 0xfd, 0x0c, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xfd, 0x81, 0x02, 0x0b,
]);

function safeValidate(bytes: Uint8Array<ArrayBuffer>): boolean | null {
  try {
    if (typeof WebAssembly === "undefined" || typeof WebAssembly.validate !== "function") {
      return null;
    }
    return WebAssembly.validate(bytes);
  } catch {
    return null;
  }
}

export function probeWasm(
  isolatedOverride: boolean | undefined,
  errors: ProbeError[],
): WasmProfile {
  try {
    const supported =
      typeof WebAssembly === "object" &&
      WebAssembly !== null &&
      typeof WebAssembly.instantiate === "function";

    const isolatedValue =
      typeof isolatedOverride === "boolean"
        ? isolatedOverride
        : typeof globalThis.crossOriginIsolated === "boolean"
          ? globalThis.crossOriginIsolated
          : null;

    if (!supported) {
      return {
        supported: exactField(false),
        simd: exactField(false),
        relaxedSimd: exactField(false),
        threads: exactField(false),
        crossOriginIsolated:
          isolatedValue === null ? unknownField() : exactField(isolatedValue),
      };
    }

    const simd = safeValidate(WASM_SIMD_PROBE);
    const relaxedSimd = safeValidate(WASM_RELAXED_SIMD_PROBE);
    const hasSab = typeof SharedArrayBuffer !== "undefined";
    const hasAtomics = typeof Atomics !== "undefined";
    const threads =
      isolatedValue === null ? null : Boolean(hasSab && hasAtomics && isolatedValue);

    return {
      supported: exactField(true),
      simd: simd === null ? unknownField() : exactField(simd),
      relaxedSimd: relaxedSimd === null ? unknownField() : exactField(relaxedSimd),
      threads:
        threads === null
          ? unknownField("crossOriginIsolated is unavailable")
          : exactField(
              threads,
              threads
                ? "SharedArrayBuffer, Atomics, and crossOriginIsolated are enabled."
                : "Requires SharedArrayBuffer, Atomics, and COOP/COEP crossOriginIsolated.",
            ),
      crossOriginIsolated:
        isolatedValue === null ? unknownField() : exactField(isolatedValue),
    };
  } catch (err) {
    errors.push({
      stage: "wasm",
      message: err instanceof Error ? err.message : String(err),
    });
    return {
      supported: unknownField("Error probing WebAssembly"),
      simd: unknownField(),
      relaxedSimd: unknownField(),
      threads: unknownField(),
      crossOriginIsolated: unknownField(),
    };
  }
}
