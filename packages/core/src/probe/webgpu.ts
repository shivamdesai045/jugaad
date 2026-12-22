import {
  coarseField,
  exactField,
  unknownField,
  type GpuBucket,
  type MinimalGpuAdapter,
  type ProbeError,
  type ProbeField,
  type ProbeNavigatorLike,
  type WebGpuLimitsProfile,
  type WebGpuProfile,
} from "./types.js";

function emptyLimits(note: string): WebGpuLimitsProfile {
  return {
    maxBufferSize: unknownField(note),
    maxStorageBufferBindingSize: unknownField(note),
    maxComputeWorkgroupStorageSize: unknownField(note),
    maxComputeInvocationsPerWorkgroup: unknownField(note),
    maxComputeWorkgroupsPerDimension: unknownField(note),
    maxTextureDimension2D: unknownField(note),
    maxBindGroups: unknownField(note),
  };
}

function readLimit(
  limits: Readonly<Record<string, number>> | undefined,
  key: string,
): ProbeField<number> {
  if (!limits) return unknownField("Adapter limits unavailable");
  const val = limits[key];
  if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
    return exactField(val);
  }
  return unknownField(`Limit ${key} missing`);
}

function bucketGpu(raw: string): GpuBucket {
  const s = raw.toLowerCase();
  if (!s.trim()) return "unknown";
  if (s.includes("swiftshader") || s.includes("llvmpipe") || s.includes("warp")) {
    return "swiftshader";
  }
  if (s.includes("apple")) return "apple";
  if (s.includes("qualcomm") || s.includes("adreno")) return "qualcomm";
  if (s.includes("arm") || s.includes("mali") || s.includes("immortalis")) return "arm";
  if (s.includes("nvidia") || s.includes("geforce")) return "nvidia";
  if (s.includes("amd") || s.includes("radeon") || s.includes("ati")) return "amd";
  if (s.includes("intel") || s.includes("iris") || s.includes("uhd")) return "intel";
  return "other";
}

async function resolveAdapterBucket(
  adapter: MinimalGpuAdapter,
  runWithTimeout: <T>(
    promise: Promise<T>,
    label: string,
  ) => Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean }>,
): Promise<{ bucket: ProbeField<GpuBucket>; isFallback: ProbeField<boolean> }> {
  let info = adapter.info;
  if (!info && typeof adapter.requestAdapterInfo === "function") {
    const res = await runWithTimeout(adapter.requestAdapterInfo(), "gpu.requestAdapterInfo").catch(
      () => ({ ok: false as const, timedOut: false }),
    );
    if (res.ok) {
      info = res.value;
    }
  }

  const combined = [info?.vendor ?? "", info?.architecture ?? "", info?.description ?? ""].join(" ");
  const bucketValue = bucketGpu(combined);
  const bucket =
    bucketValue === "unknown"
      ? unknownField<GpuBucket>("GPU vendor bucket unavailable")
      : coarseField(bucketValue, "Coarse vendor bucket only; raw adapter string is discarded.");

  const rawFallback =
    typeof adapter.isFallbackAdapter === "boolean"
      ? adapter.isFallbackAdapter
      : typeof info?.isFallbackAdapter === "boolean"
        ? info.isFallbackAdapter
        : null;

  const isFallback =
    rawFallback === null ? unknownField<boolean>("isFallbackAdapter unavailable") : exactField(rawFallback);

  return { bucket, isFallback };
}

export async function probeWebGpu(
  nav: ProbeNavigatorLike | undefined,
  errors: ProbeError[],
  runWithTimeout: <T>(
    promise: Promise<T>,
    label: string,
  ) => Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean }>,
): Promise<WebGpuProfile> {
  let gpuApi: ProbeNavigatorLike["gpu"];
  try {
    gpuApi = nav?.gpu;
  } catch (err) {
    errors.push({
      stage: "webgpu",
      message: err instanceof Error ? err.message : String(err),
    });
    return {
      apiPresent: unknownField("Error accessing navigator.gpu"),
      available: unknownField("Error accessing navigator.gpu"),
      adapterBucket: unknownField(),
      isFallbackAdapter: unknownField(),
      hasShaderF16: unknownField(),
      limits: emptyLimits("Error accessing navigator.gpu"),
    };
  }

  if (!gpuApi || typeof gpuApi.requestAdapter !== "function") {
    return {
      apiPresent: exactField(false),
      available: exactField(false, "navigator.gpu is not exposed."),
      adapterBucket: unknownField("WebGPU unavailable"),
      isFallbackAdapter: unknownField("WebGPU unavailable"),
      hasShaderF16: unknownField("WebGPU unavailable"),
      limits: emptyLimits("WebGPU unavailable"),
    };
  }

  const reqPromise = (async () => gpuApi.requestAdapter?.())();
  const adapterRes = await runWithTimeout(reqPromise, "gpu.requestAdapter").catch(
    (err: unknown) => {
      errors.push({
        stage: "webgpu",
        message: err instanceof Error ? err.message : String(err),
      });
      return { ok: false as const, timedOut: false };
    },
  );

  if (!adapterRes.ok) {
    if (adapterRes.timedOut) {
      errors.push({
        stage: "webgpu",
        message: "navigator.gpu.requestAdapter() exceeded probe budget",
        timedOut: true,
      });
    }
    return {
      apiPresent: exactField(true),
      available: unknownField(adapterRes.timedOut ? "requestAdapter() timed out" : "requestAdapter() failed"),
      adapterBucket: unknownField(),
      isFallbackAdapter: unknownField(),
      hasShaderF16: unknownField(),
      limits: emptyLimits(adapterRes.timedOut ? "Timed out" : "Adapter error"),
    };
  }

  const adapter = adapterRes.value;
  if (!adapter) {
    return {
      apiPresent: exactField(true),
      available: exactField(false, "requestAdapter() returned null."),
      adapterBucket: unknownField("No adapter"),
      isFallbackAdapter: unknownField("No adapter"),
      hasShaderF16: unknownField("No adapter"),
      limits: emptyLimits("No adapter"),
    };
  }

  let hasShaderF16: ProbeField<boolean> = unknownField("adapter.features unavailable");
  try {
    if (adapter.features && typeof adapter.features.has === "function") {
      hasShaderF16 = exactField(adapter.features.has("shader-f16"));
    }
  } catch {
    hasShaderF16 = unknownField("Error reading adapter.features");
  }

  const { bucket, isFallback } = await resolveAdapterBucket(adapter, runWithTimeout);
  let limitsObj: Readonly<Record<string, number>> | undefined;
  try {
    limitsObj = adapter.limits;
  } catch {
    limitsObj = undefined;
  }

  return {
    apiPresent: exactField(true),
    available: exactField(true, "WebGPU adapter acquired."),
    adapterBucket: bucket,
    isFallbackAdapter: isFallback,
    hasShaderF16,
    limits: {
      maxBufferSize: readLimit(limitsObj, "maxBufferSize"),
      maxStorageBufferBindingSize: readLimit(limitsObj, "maxStorageBufferBindingSize"),
      maxComputeWorkgroupStorageSize: readLimit(limitsObj, "maxComputeWorkgroupStorageSize"),
      maxComputeInvocationsPerWorkgroup: readLimit(limitsObj, "maxComputeInvocationsPerWorkgroup"),
      maxComputeWorkgroupsPerDimension: readLimit(limitsObj, "maxComputeWorkgroupsPerDimension"),
      maxTextureDimension2D: readLimit(limitsObj, "maxTextureDimension2D"),
      maxBindGroups: readLimit(limitsObj, "maxBindGroups"),
    },
  };
}
