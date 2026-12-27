import { isReducedMotion } from "../motion-prefs";

export type RenderTier = "desktop" | "mobile" | "fallback";

export interface WebGLCapabilities {
  tier: RenderTier;
  maxDpr: number;
  segmentsX: number;
  segmentsZ: number;
  enableServiceEffects: boolean;
}

let cachedWebGLSupport: boolean | null = null;

function hasWebGLSupport(): boolean {
  if (typeof document === "undefined") return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      testCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      testCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    cachedWebGLSupport = true;
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

export function detectWebGLCapabilities(): WebGLCapabilities {
  if (typeof window === "undefined" || isReducedMotion()) {
    return {
      tier: "fallback",
      maxDpr: 1,
      segmentsX: 0,
      segmentsZ: 0,
      enableServiceEffects: false,
    };
  }

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };

  if (nav.connection?.saveData) {
    return {
      tier: "fallback",
      maxDpr: 1,
      segmentsX: 0,
      segmentsZ: 0,
      enableServiceEffects: false,
    };
  }

  if (!hasWebGLSupport()) {
    return {
      tier: "fallback",
      maxDpr: 1,
      segmentsX: 0,
      segmentsZ: 0,
      enableServiceEffects: false,
    };
  }

  const isNarrow = window.innerWidth < 768;
  const isCoarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  const lowCores =
    typeof navigator.hardwareConcurrency === "number" &&
    navigator.hardwareConcurrency <= 2;
  const lowMemory =
    typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;

  if (lowCores && lowMemory) {
    return {
      tier: "fallback",
      maxDpr: 1,
      segmentsX: 0,
      segmentsZ: 0,
      enableServiceEffects: false,
    };
  }

  if (isNarrow || isCoarse) {
    return {
      tier: "mobile",
      maxDpr: 1,
      segmentsX: 40,
      segmentsZ: 30,
      enableServiceEffects: true,
    };
  }

  return {
    tier: "desktop",
    maxDpr: 1.25,
    segmentsX: 64,
    segmentsZ: 48,
    enableServiceEffects: true,
  };
}
