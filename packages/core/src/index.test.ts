import { describe, expect, it } from "vitest";
import { checkAvailableBackends, JUGAAD_VERSION, PIPELINE_STAGES } from "./index.js";

describe("@jugaad/core foundations", () => {
  it("exposes version and pipeline stages", () => {
    expect(JUGAAD_VERSION).toBe("0.0.0");
    expect(PIPELINE_STAGES).toEqual(["probe", "decide", "load", "run", "learn"]);
  });

  it("prefers webgpu when navigator.gpu is present", () => {
    const mockNav = { gpu: {} } as unknown as Navigator;
    const result = checkAvailableBackends(mockNav);
    expect(result.webgpu).toBe(true);
    expect(result.preferred).toBe("webgpu");
  });

  it("falls back to wasm when navigator.gpu is missing", () => {
    const mockNav = {} as Navigator;
    const result = checkAvailableBackends(mockNav);
    expect(result.webgpu).toBe(false);
    expect(result.wasm).toBe(true);
    expect(result.preferred).toBe("wasm");
  });
});
