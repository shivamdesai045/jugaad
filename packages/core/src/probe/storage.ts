import {
  coarseField,
  exactField,
  unknownField,
  type ProbeError,
  type ProbeNavigatorLike,
  type StorageProfile,
} from "./types.js";

function emptyStorage(note: string): StorageProfile {
  return {
    quotaBytes: unknownField(note),
    usageBytes: unknownField(note),
    freeBytes: unknownField(note),
    persisted: unknownField(note),
  };
}

export async function probeStorage(
  nav: ProbeNavigatorLike | undefined,
  errors: ProbeError[],
  runWithTimeout: <T>(promise: Promise<T>, label: string) => Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean }>,
): Promise<StorageProfile> {
  let storageApi: ProbeNavigatorLike["storage"];
  try {
    storageApi = nav?.storage;
  } catch (err) {
    errors.push({
      stage: "storage",
      message: err instanceof Error ? err.message : String(err),
    });
    return emptyStorage("Error accessing navigator.storage");
  }

  if (!storageApi) {
    return emptyStorage("navigator.storage unavailable");
  }

  const estimatePromise = (async () => {
    if (typeof storageApi.estimate !== "function") {
      return null;
    }
    return storageApi.estimate();
  })();

  const persistedPromise = (async () => {
    if (typeof storageApi.persisted !== "function") {
      return null;
    }
    return storageApi.persisted();
  })();

  const [estRes, persRes] = await Promise.all([
    runWithTimeout(estimatePromise, "storage.estimate").catch((err: unknown) => {
      errors.push({
        stage: "storage",
        message: err instanceof Error ? err.message : String(err),
      });
      return { ok: false as const, timedOut: false };
    }),
    runWithTimeout(persistedPromise, "storage.persisted").catch((err: unknown) => {
      errors.push({
        stage: "storage",
        message: err instanceof Error ? err.message : String(err),
      });
      return { ok: false as const, timedOut: false };
    }),
  ]);

  let quotaBytes = unknownField<number>("storage.estimate unavailable");
  let usageBytes = unknownField<number>("storage.estimate unavailable");
  let freeBytes = unknownField<number>("storage.estimate unavailable");

  if (!estRes.ok) {
    if (estRes.timedOut) {
      errors.push({
        stage: "storage",
        message: "storage.estimate exceeded probe budget",
        timedOut: true,
      });
      quotaBytes = unknownField("Timed out");
      usageBytes = unknownField("Timed out");
      freeBytes = unknownField("Timed out");
    }
  } else if (estRes.value) {
    const quota = estRes.value.quota;
    const usage = estRes.value.usage;
    if (typeof quota === "number" && Number.isFinite(quota) && quota >= 0) {
      quotaBytes = coarseField(quota, "Browser-reported quota may be rounded or capped in private mode.");
    }
    if (typeof usage === "number" && Number.isFinite(usage) && usage >= 0) {
      usageBytes = coarseField(usage, "Browser-reported usage may be padded for privacy.");
    }
    if (quotaBytes.value !== null && usageBytes.value !== null) {
      freeBytes = coarseField(
        Math.max(0, quotaBytes.value - usageBytes.value),
        "Derived from coarse storage.estimate() values.",
      );
    }
  }

  let persisted = unknownField<boolean>("storage.persisted unavailable");
  if (!persRes.ok) {
    if (persRes.timedOut) {
      errors.push({
        stage: "storage",
        message: "storage.persisted exceeded probe budget",
        timedOut: true,
      });
      persisted = unknownField("Timed out");
    }
  } else if (typeof persRes.value === "boolean") {
    persisted = exactField(persRes.value);
  }

  return { quotaBytes, usageBytes, freeBytes, persisted };
}
