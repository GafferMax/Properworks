import { isReducedMotion } from "../motion-prefs";

export type RenderTier = "desktop" | "mobile" | "fallback";

export interface WebGLCapabilities {
  tier: RenderTier;
  maxDpr: number;
  segmentsX: number;
  segmentsZ: number;
  enableServiceEffects: boolean;
}

function hasWebGLSupport(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      testCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      testCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return true;
  } catch {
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
      maxDpr: 1.25,
      segmentsX: 56,
      segmentsZ: 40,
      enableServiceEffects: true,
    };
  }

  return {
    tier: "desktop",
    maxDpr: 1.5,
    segmentsX: 112,
    segmentsZ: 80,
    enableServiceEffects: true,
  };
}
