import {
  coarseField,
  unknownField,
  type ProbeError,
  type ProbeField,
  type ProbeNavigatorLike,
} from "./types.js";

export function probeCpu(
  nav: ProbeNavigatorLike | undefined,
  errors: ProbeError[],
): { logicalCores: ProbeField<number> } {
  try {
    const raw = nav?.hardwareConcurrency;
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return {
        logicalCores: coarseField(
          Math.floor(raw),
          "Browsers may cap or round logical core count for anti-fingerprinting.",
        ),
      };
    }
    return { logicalCores: unknownField("navigator.hardwareConcurrency unavailable") };
  } catch (err) {
    errors.push({
      stage: "cpu",
      message: err instanceof Error ? err.message : String(err),
    });
    return { logicalCores: unknownField("Error reading hardwareConcurrency") };
  }
}

export function probeMemory(
  nav: ProbeNavigatorLike | undefined,
  errors: ProbeError[],
): { deviceMemoryGiB: ProbeField<number> } {
  try {
    const raw = nav?.deviceMemory;
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return {
        deviceMemoryGiB: coarseField(
          raw,
          "Spec buckets deviceMemory to powers of 2 and caps at 8 GiB.",
        ),
      };
    }
    return { deviceMemoryGiB: unknownField("navigator.deviceMemory unavailable") };
  } catch (err) {
    errors.push({
      stage: "memory",
      message: err instanceof Error ? err.message : String(err),
    });
    return { deviceMemoryGiB: unknownField("Error reading deviceMemory") };
  }
}
