import * as THREE from "three";
import type { WebGLCapabilities } from "./capabilities";

export interface WebGLMetricsSnapshot {
  tier: WebGLCapabilities["tier"];
  dpr: number;
  triangles: number;
  drawCalls: number;
  geometries: number;
  textures: number;
  rendering: boolean;
}

declare global {
  interface Window {
    __PW_WEBGL_METRICS__?: WebGLMetricsSnapshot;
  }
}

export interface RendererController {
  renderer: THREE.WebGLRenderer;
  markDirty(): void;
  resize(width: number, height: number): void;
  setVisible(visible: boolean): void;
  setScrollPaused(paused: boolean): void;
  setTargetFps(fps: number): void;
  dispose(): void;
}

/**
 * On-demand WebGLRenderer controller:
 * - Pauses cleanly during active page scrolling so scrolling stays 60/120fps.
 * - Pauses automatically on document hidden or when hero is off-screen.
 * - Supports adaptive target FPS (60fps when interactive, 30fps on passive idle).
 * - Adapts DPR down gracefully if sustained frame time exceeds budget.
 * - Handles context loss and full GPU cleanup on teardown.
 */
export function createRendererController(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  capabilities: WebGLCapabilities,
  onStep: (dt: number) => boolean,
  onContextLost: () => void,
  onContextRestored: () => void,
): RendererController {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });

  let currentDpr = Math.min(window.devicePixelRatio || 1, capabilities.maxDpr);
  renderer.setPixelRatio(currentDpr);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000, 0);

  let rafId: number | null = null;
  let visible = true;
  let scrollPaused = false;
  let targetFps = 60;
  let disposed = false;
  let contextLost = false;
  let idleFrames = 0;
  let lastFrameMs = 0;
  let slowFrameStreak = 0;
  let cachedWidth = 1;
  let cachedHeight = 1;

  const canRender = () =>
    !disposed && !contextLost && visible && !scrollPaused && !document.hidden;

  const publishMetrics = (rendering: boolean) => {
    window.__PW_WEBGL_METRICS__ = {
      tier: capabilities.tier,
      dpr: currentDpr,
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      rendering,
    };
  };

  const stopLoop = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    publishMetrics(false);
  };

  const tick = (now: number) => {
    rafId = null;
    if (!canRender()) {
      publishMetrics(false);
      return;
    }

    const minFrameMs = targetFps >= 60 ? 0 : 1000 / targetFps - 1;
    if (lastFrameMs > 0 && minFrameMs > 0 && now - lastFrameMs < minFrameMs) {
      rafId = requestAnimationFrame(tick);
      return;
    }

    const rawDt = lastFrameMs > 0 ? (now - lastFrameMs) / 1000 : 0.016;
    lastFrameMs = now;
    const dt = Math.min(rawDt, 0.05);

    // Adaptive quality guard if sustained frame time exceeds budget
    const slowBudgetSec = targetFps >= 60 ? 0.028 : 0.045;
    if (rawDt > slowBudgetSec && currentDpr > 0.85) {
      slowFrameStreak += 1;
      if (slowFrameStreak >= 14) {
        currentDpr = Math.max(0.85, Number((currentDpr - 0.2).toFixed(2)));
        renderer.setPixelRatio(currentDpr);
        renderer.setSize(cachedWidth, cachedHeight, false);
        slowFrameStreak = 0;
      }
    } else {
      slowFrameStreak = 0;
    }

    const stillMoving = onStep(dt);
    renderer.render(scene, camera);
    publishMetrics(true);

    if (stillMoving) {
      idleFrames = 0;
    } else {
      idleFrames += 1;
    }

    if (idleFrames < 8) {
      rafId = requestAnimationFrame(tick);
    } else {
      publishMetrics(false);
    }
  };

  const markDirty = () => {
    if (!canRender()) return;
    idleFrames = 0;
    if (rafId === null) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const resize = (width: number, height: number) => {
    if (disposed || width <= 0 || height <= 0) return;
    cachedWidth = width;
    cachedHeight = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    markDirty();
  };

  const handleVisibility = () => {
    if (document.hidden) {
      stopLoop();
    } else {
      markDirty();
    }
  };

  const handleLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    stopLoop();
    onContextLost();
  };

  const handleRestored = () => {
    contextLost = false;
    onContextRestored();
    markDirty();
  };

  document.addEventListener("visibilitychange", handleVisibility);
  canvas.addEventListener("webglcontextlost", handleLost);
  canvas.addEventListener("webglcontextrestored", handleRestored);

  return {
    renderer,
    markDirty,
    resize,
    setVisible(nextVisible: boolean) {
      visible = nextVisible;
      if (!visible) {
        stopLoop();
      } else {
        markDirty();
      }
    },
    setScrollPaused(paused: boolean) {
      if (scrollPaused === paused) return;
      scrollPaused = paused;
      if (scrollPaused) {
        stopLoop();
      } else {
        markDirty();
      }
    },
    setTargetFps(fps: number) {
      targetFps = Math.max(15, Math.min(60, fps));
    },
    dispose() {
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleLost);
      canvas.removeEventListener("webglcontextrestored", handleRestored);
      renderer.dispose();
      renderer.forceContextLoss();
      window.__PW_WEBGL_METRICS__ = undefined;
    },
  };
}
