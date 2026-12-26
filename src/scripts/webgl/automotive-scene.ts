import * as THREE from "three";
import type { ServiceDemoKey } from "../../content/properworks";
import { createAutomotiveHoodGeometry } from "./automotive-geometry";
import { createAutomotiveOpticalMaterial } from "./automotive-shader";
import { detectWebGLCapabilities } from "./capabilities";
import { createRendererController } from "./renderer-controller";
import { createServiceStateController } from "./service-states";

export interface AutomotiveSceneHandle {
  setServiceMode(mode: ServiceDemoKey): void;
  triggerSweep(): void;
  dispose(): void;
}

/**
 * Mounts the single signature Three.js sculpted black clearcoat studio scene
 * inside the Properworks dashboard hero, driven by an analytical optical GLSL
 * clearcoat shader (1 draw call, zero texture bloat, photorealistic water
 * refraction, high-CRI swirl inspection, and 8-mil PPF edge optics).
 */
export function mountAutomotiveScene(
  heroRoot: HTMLElement,
  signal: AbortSignal,
): AutomotiveSceneHandle | null {
  const stage = heroRoot.querySelector<HTMLElement>(
    "[data-automotive-canvas-stage]",
  );
  const canvas = heroRoot.querySelector<HTMLCanvasElement>(
    "[data-automotive-canvas]",
  );
  if (!stage || !canvas) return null;

  const capabilities = detectWebGLCapabilities();
  if (capabilities.tier === "fallback") {
    stage.dataset.webglReady = "false";
    return null;
  }

  const isMobile = capabilities.tier === "mobile";
  const scene = new THREE.Scene();

  // Restrained 28-deg lens framed close-up with generous left negative space for typography
  const camera = new THREE.PerspectiveCamera(28, 16 / 10, 0.1, 30);
  const baseCamPos = new THREE.Vector3(
    isMobile ? 0.52 : 0.68,
    isMobile ? 1.82 : 1.68,
    isMobile ? 4.35 : 3.92,
  );
  const lookTarget = new THREE.Vector3(isMobile ? 0.0 : -0.34, 0.06, 0.18);
  camera.position.copy(baseCamPos);
  camera.lookAt(lookTarget);

  // Sculpted automotive hood mesh angled dramatically into studio overhead light strips
  const hoodGroup = new THREE.Group();
  hoodGroup.position.set(isMobile ? 0.25 : 0.62, -0.22, -0.05);
  hoodGroup.rotation.set(0.14, -0.44, -0.04);
  scene.add(hoodGroup);

  const hoodGeometry = createAutomotiveHoodGeometry(
    capabilities.segmentsX,
    capabilities.segmentsZ,
  );
  const opticalBundle = createAutomotiveOpticalMaterial();
  const hoodMesh = new THREE.Mesh(hoodGeometry, opticalBundle.material);
  hoodGroup.add(hoodMesh);

  // Smooth damped pointer & camera state (max ~3 deg camera rotation)
  const targetPointer = { x: 0, y: 0 };
  const currentPointer = { x: 0, y: 0 };
  let elapsed = 0;

  const controller = createRendererController(
    canvas,
    scene,
    camera,
    capabilities,
    (dt) => {
      elapsed += dt;
      opticalBundle.uniforms.uTime.value = elapsed;

      const damping = 1 - Math.exp(-dt * 7.5);
      const dx = targetPointer.x - currentPointer.x;
      const dy = targetPointer.y - currentPointer.y;

      currentPointer.x += dx * damping;
      currentPointer.y += dy * damping;
      opticalBundle.uniforms.uPointer.value.set(
        currentPointer.x,
        currentPointer.y,
      );

      // Subtle camera parallax (approx 2.5 - 3.5 deg around lookTarget)
      camera.position.set(
        baseCamPos.x + currentPointer.x * 0.26,
        baseCamPos.y - currentPointer.y * 0.14,
        baseCamPos.z,
      );
      camera.lookAt(lookTarget);

      // Keep smooth realistic optical motion alive while hero is visible (pauses automatically when hidden/offscreen)
      return true;
    },
    () => {
      stage.dataset.webglReady = "false";
    },
    () => {
      stage.dataset.webglReady = "true";
    },
  );

  const services = createServiceStateController(opticalBundle.uniforms, () =>
    controller.markDirty(),
  );

  // Resize handling
  const updateSize = () => {
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      controller.resize(rect.width, rect.height);
    }
  };
  updateSize();

  const ro = new ResizeObserver(() => updateSize());
  ro.observe(stage);

  // Pause rendering automatically when hero scrolls out of viewport
  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) controller.setVisible(entry.isIntersecting);
      },
      { threshold: 0.02 },
    );
    io.observe(stage);
  }

  // Pointer interaction (desktop mouse + deliberate horizontal touch drag without trapping vertical scroll)
  const onPointerMove = (ev: PointerEvent) => {
    if (ev.pointerType === "touch") return;
    const rect = heroRoot.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    targetPointer.x = Math.max(
      -1,
      Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1),
    );
    targetPointer.y = Math.max(
      -1,
      Math.min(1, ((ev.clientY - rect.top) / rect.height) * 2 - 1),
    );
    controller.markDirty();
  };

  const onPointerLeave = () => {
    targetPointer.x = 0;
    targetPointer.y = 0;
    controller.markDirty();
  };

  let touchStartX = 0;
  let touchStartY = 0;
  const onTouchStart = (ev: TouchEvent) => {
    const touch = ev.touches[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  };
  const onTouchMove = (ev: TouchEvent) => {
    const touch = ev.touches[0];
    if (!touch) return;
    const deltaX = touch.clientX - touchStartX;
    const deltaY = touch.clientY - touchStartY;
    if (Math.abs(deltaX) > Math.abs(deltaY) * 1.35) {
      const width = Math.max(200, heroRoot.clientWidth);
      targetPointer.x = Math.max(-1, Math.min(1, (deltaX / width) * 2.2));
      controller.markDirty();
    }
  };
  const onTouchEnd = () => {
    targetPointer.x = 0;
    targetPointer.y = 0;
    controller.markDirty();
  };

  heroRoot.addEventListener("pointermove", onPointerMove, {
    signal,
    passive: true,
  });
  heroRoot.addEventListener("pointerleave", onPointerLeave, {
    signal,
    passive: true,
  });
  heroRoot.addEventListener("touchstart", onTouchStart, {
    signal,
    passive: true,
  });
  heroRoot.addEventListener("touchmove", onTouchMove, {
    signal,
    passive: true,
  });
  heroRoot.addEventListener("touchend", onTouchEnd, { signal, passive: true });

  // Reveal WebGL canvas smoothly over photographic fallback + perform opening inspection sweep
  stage.dataset.webglReady = "true";
  controller.markDirty();
  services.setServiceState("detailing", true);

  const onExternalSweep = () => {
    services.triggerInspectionSweep();
  };
  window.addEventListener("pw:inspection-sweep", onExternalSweep, { signal });

  return {
    setServiceMode(mode: ServiceDemoKey) {
      services.setServiceState(mode, true);
    },
    triggerSweep() {
      services.triggerInspectionSweep();
    },
    dispose() {
      stage.dataset.webglReady = "false";
      ro.disconnect();
      io?.disconnect();
      services.dispose();
      scene.remove(hoodGroup);
      hoodMesh.dispose();
      hoodGeometry.dispose();
      opticalBundle.dispose();
      controller.dispose();
    },
  };
}
