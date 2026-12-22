import {
  coarseField,
  unknownField,
  type BrowserFamily,
  type OsFamily,
  type PlatformProfile,
  type ProbeError,
  type ProbeNavigatorLike,
} from "./types.js";

function parseOsFromString(raw: string): OsFamily {
  const s = raw.toLowerCase();
  if (s.includes("android")) return "android";
  if (s.includes("iphone") || s.includes("ipad") || s.includes("ipod") || s === "ios") {
    return "ios";
  }
  if (s.includes("cros") || s.includes("chrome os")) return "chromeos";
  if (s.includes("windows") || s.includes("win")) return "windows";
  if (s.includes("mac os") || s.includes("macos") || s.includes("darwin")) return "macos";
  if (s.includes("linux")) return "linux";
  return s.trim().length > 0 ? "other" : "unknown";
}

function parseBrowserFromUa(ua: string): { family: BrowserFamily; major: number | null } {
  const patterns: ReadonlyArray<{ family: BrowserFamily; regex: RegExp }> = [
    { family: "samsung", regex: /SamsungBrowser\/(\d+)/i },
    { family: "edge", regex: /Edg(?:A|iOS)?\/(\d+)/i },
    { family: "opera", regex: /(?:OPR|Opera)\/(\d+)/i },
    { family: "firefox", regex: /(?:Firefox|FxiOS)\/(\d+)/i },
    { family: "chrome", regex: /(?:Chrome|CriOS)\/(\d+)/i },
    { family: "safari", regex: /Version\/(\d+).*Safari\//i },
  ];
  for (const { family, regex } of patterns) {
    const match = regex.exec(ua);
    if (match?.[1]) {
      const major = Number.parseInt(match[1], 10);
      return { family, major: Number.isFinite(major) ? major : null };
    }
  }
  return { family: ua.trim().length > 0 ? "other" : "unknown", major: null };
}

function parseBrowserFromBrands(
  brands: readonly { readonly brand: string; readonly version: string }[],
): { family: BrowserFamily; major: number | null } | null {
  const matchers: ReadonlyArray<{ family: BrowserFamily; test: RegExp }> = [
    { family: "samsung", test: /samsung/i },
    { family: "edge", test: /microsoft edge/i },
    { family: "opera", test: /opera/i },
    { family: "chrome", test: /google chrome/i },
    { family: "chrome", test: /^chromium$/i },
  ];
  for (const matcher of matchers) {
    const found = brands.find((b) => matcher.test.test(b.brand));
    if (found) {
      const parsed = Number.parseInt(found.version, 10);
      return { family: matcher.family, major: Number.isFinite(parsed) ? parsed : null };
    }
  }
  return null;
}

/**
 * Privacy-preserving coarse browser/OS detection.
 * Intentionally never calls `userAgentData.getHighEntropyValues()`.
 */
export function probePlatform(
  nav: ProbeNavigatorLike | undefined,
  errors: ProbeError[],
): PlatformProfile {
  try {
    const uaData = nav?.userAgentData;
    const ua = typeof nav?.userAgent === "string" ? nav.userAgent : "";

    const brandInfo =
      uaData?.brands && uaData.brands.length > 0 ? parseBrowserFromBrands(uaData.brands) : null;
    const uaInfo = ua ? parseBrowserFromUa(ua) : { family: "unknown" as const, major: null };

    const browserFamilyValue =
      brandInfo && brandInfo.family !== "unknown" ? brandInfo.family : uaInfo.family;
    const browserMajorValue = brandInfo?.major ?? uaInfo.major;

    const osFromUad =
      typeof uaData?.platform === "string" ? parseOsFromString(uaData.platform) : "unknown";
    const osFamilyValue = osFromUad !== "unknown" ? osFromUad : parseOsFromString(ua);

    let isMobileValue: boolean | null = null;
    if (typeof uaData?.mobile === "boolean") {
      isMobileValue = uaData.mobile;
    } else if (ua) {
      isMobileValue = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
    }

    return {
      browserFamily:
        browserFamilyValue === "unknown"
          ? unknownField("Browser family unavailable")
          : coarseField(browserFamilyValue, "Low-entropy UA-CH or coarse UA parse."),
      browserMajor:
        browserMajorValue === null
          ? unknownField("Browser major version unavailable")
          : coarseField(browserMajorValue, "Major version only; no full version string stored."),
      osFamily:
        osFamilyValue === "unknown"
          ? unknownField("OS family unavailable")
          : coarseField(osFamilyValue, "OS family bucket only."),
      isMobile:
        isMobileValue === null
          ? unknownField("Mobile flag unavailable")
          : coarseField(isMobileValue),
    };
  } catch (err) {
    errors.push({
      stage: "platform",
      message: err instanceof Error ? err.message : String(err),
    });
    return {
      browserFamily: unknownField("Error reading platform metadata"),
      browserMajor: unknownField(),
      osFamily: unknownField(),
      isMobile: unknownField(),
    };
  }
}
