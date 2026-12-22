import type { ProbeNavigatorLike } from "./types.js";

export interface DeviceFixture {
  readonly name: string;
  readonly description: string;
  readonly crossOriginIsolated: boolean;
  readonly navigator: ProbeNavigatorLike;
}

/**
 * Representative device fixtures used in Vitest suites and demo simulation.
 * Note: hardware limits below are representative capability shapes — NOT real
 * benchmark measurements. Real phone benchmarks will use Device Atlas data.
 */
export const DEVICE_FIXTURES: Readonly<Record<string, DeviceFixture>> = {
  budgetAndroid: {
    name: "Budget Android (Chrome, 2 GiB bucket, no WebGPU)",
    description: "Entry-level Android phone with 4 cores, 2 GiB deviceMemory, tight storage.",
    crossOriginIsolated: true,
    navigator: {
      hardwareConcurrency: 4,
      deviceMemory: 2,
      userAgent:
        "Mozilla/5.0 (Linux; Android 12; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      userAgentData: {
        brands: [{ brand: "Google Chrome", version: "130" }],
        mobile: true,
        platform: "Android",
      },
      storage: {
        estimate: async () => ({ quota: 1_200_000_000, usage: 700_000_000 }),
        persisted: async () => false,
      },
    },
  },
  midRangeAndroid: {
    name: "Mid-range Android (Chrome, 4 GiB bucket, Adreno WebGPU)",
    description: "Typical mid-range Android device with WebGPU and shader-f16.",
    crossOriginIsolated: true,
    navigator: {
      hardwareConcurrency: 8,
      deviceMemory: 4,
      userAgentData: {
        brands: [{ brand: "Google Chrome", version: "134" }],
        mobile: true,
        platform: "Android",
      },
      gpu: {
        requestAdapter: async () => ({
          limits: {
            maxBufferSize: 268_435_456,
            maxStorageBufferBindingSize: 134_217_728,
            maxComputeWorkgroupStorageSize: 16_384,
            maxComputeInvocationsPerWorkgroup: 256,
            maxComputeWorkgroupsPerDimension: 65_535,
            maxTextureDimension2D: 8_192,
            maxBindGroups: 4,
          },
          features: { has: (f: string) => f === "shader-f16" },
          info: {
            vendor: "qualcomm",
            architecture: "adreno-7xx",
            isFallbackAdapter: false,
          },
        }),
      },
      storage: {
        estimate: async () => ({ quota: 6_000_000_000, usage: 800_000_000 }),
        persisted: async () => false,
      },
    },
  },
  flagshipIosSafari: {
    name: "Flagship iPhone (Safari, no deviceMemory, Apple WebGPU)",
    description: "Safari omits navigator.deviceMemory; exposes Apple GPU adapter.",
    crossOriginIsolated: false,
    navigator: {
      hardwareConcurrency: 6,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
      gpu: {
        requestAdapter: async () => ({
          limits: {
            maxBufferSize: 536_870_912,
            maxStorageBufferBindingSize: 134_217_728,
            maxComputeWorkgroupStorageSize: 32_768,
            maxComputeInvocationsPerWorkgroup: 512,
            maxComputeWorkgroupsPerDimension: 65_535,
            maxTextureDimension2D: 16_384,
            maxBindGroups: 4,
          },
          features: { has: (f: string) => f === "shader-f16" },
          info: { vendor: "apple", architecture: "metal-3", isFallbackAdapter: false },
        }),
      },
      storage: {
        estimate: async () => ({ quota: 2_000_000_000, usage: 150_000_000 }),
        persisted: async () => false,
      },
    },
  },
  laptopNoWebGpu: {
    name: "Older Laptop (Firefox, no WebGPU, no deviceMemory)",
    description: "Desktop browser without WebGPU or deviceMemory API.",
    crossOriginIsolated: true,
    navigator: {
      hardwareConcurrency: 8,
      userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
      storage: {
        estimate: async () => ({ quota: 20_000_000_000, usage: 1_500_000_000 }),
        persisted: async () => false,
      },
    },
  },
  desktopWebGpu: {
    name: "Desktop (Chrome, 8 GiB cap, NVIDIA WebGPU)",
    description: "High-capability desktop browser with full WebGPU limits and persisted storage.",
    crossOriginIsolated: true,
    navigator: {
      hardwareConcurrency: 16,
      deviceMemory: 8,
      userAgentData: {
        brands: [{ brand: "Google Chrome", version: "136" }],
        mobile: false,
        platform: "Windows",
      },
      gpu: {
        requestAdapter: async () => ({
          limits: {
            maxBufferSize: 2_147_483_648,
            maxStorageBufferBindingSize: 1_073_741_824,
            maxComputeWorkgroupStorageSize: 32_768,
            maxComputeInvocationsPerWorkgroup: 1024,
            maxComputeWorkgroupsPerDimension: 65_535,
            maxTextureDimension2D: 16_384,
            maxBindGroups: 4,
          },
          features: { has: (f: string) => f === "shader-f16" },
          info: { vendor: "nvidia", architecture: "ampere", isFallbackAdapter: false },
        }),
      },
      storage: {
        estimate: async () => ({ quota: 50_000_000_000, usage: 2_000_000_000 }),
        persisted: async () => true,
      },
    },
  },
  safariPrivateMode: {
    name: "Safari Private Mode (restricted storage, no adapter)",
    description: "Private browsing where storage API rejects and WebGPU returns null.",
    crossOriginIsolated: false,
    navigator: {
      hardwareConcurrency: 4,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
      gpu: {
        requestAdapter: async () => null,
      },
      storage: {
        estimate: async () => {
          throw new DOMException("Storage unavailable in private mode", "SecurityError");
        },
        persisted: async () => {
          throw new DOMException("Storage unavailable", "SecurityError");
        },
      },
    },
  },
};
