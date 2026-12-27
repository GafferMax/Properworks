import gsap from "gsap";
import type { ServiceDemoKey } from "../content/properworks";
import { mountDashboardInteractions } from "./dashboard/dashboard-interactions";
import { mountDashboardMotion } from "./dashboard/dashboard-motion";
import { debounce, isReducedMotion, reducedMotionQuery } from "./motion-prefs";
import {
  isScrollActive,
  onScrollActivity,
  syncLenisMode,
} from "./scroll-engine";
import type { AutomotiveSceneHandle } from "./webgl/automotive-scene";

let pageCleanups: Array<() => void> = [];
let activeScene: AutomotiveSceneHandle | null = null;
let mountGeneration = 0;

export function teardownPageEffects(): void {
  mountGeneration += 1;
  if (activeScene) {
    activeScene.dispose();
    activeScene = null;
  }
  for (const fn of pageCleanups) {
    fn();
  }
  pageCleanups = [];
}

interface CotmResponse {
  car?: {
    name?: string;
    make?: string;
    imageSrc?: string;
  };
}

interface EventItem {
  title?: string;
  startDate?: string;
  details?: string;
  description?: string;
  imageSrc?: string;
  postponed?: boolean;
}

async function hydrateDashboardSpotlight(signal: AbortSignal): Promise<void> {
  const cotmPanel = document.querySelector<HTMLElement>("[data-cotm-panel]");
  if (!cotmPanel) return;

  const eventPanel = document.querySelector<HTMLElement>("[data-event-panel]");
  const nameEl = cotmPanel.querySelector<HTMLElement>("[data-cotm-name]");
  const makeEl = cotmPanel.querySelector<HTMLElement>("[data-cotm-make]");
  const imgEl = cotmPanel.querySelector<HTMLImageElement>("[data-cotm-image]");

  try {
    const eventsRes = await fetch("/api/events/", { signal });
    if (eventsRes.ok) {
      const payload = (await eventsRes.json()) as { events?: EventItem[] };
      const upcoming = payload.events?.find((ev) => !ev.postponed && ev.title);
      if (upcoming && eventPanel) {
        const titleEl =
          eventPanel.querySelector<HTMLElement>("[data-event-title]");
        const descEl = eventPanel.querySelector<HTMLElement>(
          "[data-event-description]",
        );
        if (titleEl && upcoming.title) titleEl.textContent = upcoming.title;
        if (descEl && upcoming.description)
          descEl.textContent = upcoming.description;
        eventPanel.dataset.hide = "false";
        cotmPanel.dataset.hide = "true";
        return;
      }
    }
  } catch {
    // Fall through to Car of the Month spotlight.
  }

  try {
    const cotmRes = await fetch("/api/car-of-the-month/", { signal });
    if (cotmRes.ok) {
      const { car } = (await cotmRes.json()) as CotmResponse;
      if (car) {
        if (nameEl && car.name) nameEl.textContent = car.name;
        if (makeEl && car.make) makeEl.textContent = car.make;
        if (imgEl && car.imageSrc) {
          if (imgEl.getAttribute("src") !== car.imageSrc) {
            imgEl.removeAttribute("srcset");
            imgEl.removeAttribute("sizes");
          }
          imgEl.src = car.imageSrc;
          imgEl.alt = `Sorotan Properworks: ${car.name ?? "Detailing"}`;
        }
      }
    }
  } catch {
    // Preserve SSR fallback image and labels.
  }

  cotmPanel.dataset.hide = "false";
  if (eventPanel) eventPanel.dataset.hide = "true";
}

function mountLogoHover(signal: AbortSignal): void {
  const logoPanel = document.querySelector<HTMLElement>('[data-panel="logo"]');
  const shapes =
    logoPanel?.querySelectorAll<SVGPathElement>("[data-logo-shape]");
  if (!logoPanel || !shapes?.length) return;

  let tl: gsap.core.Timeline | null = null;
  pageCleanups.push(() => {
    tl?.kill();
    tl = null;
  });

  logoPanel.addEventListener(
    "mouseenter",
    () => {
      if (!isReducedMotion()) {
        tl?.kill();
        tl = gsap
          .timeline()
          .fromTo(
            shapes,
            { y: 0 },
            { y: -10, duration: 0.22, stagger: 0.04, ease: "power3.in" },
          )
          .fromTo(
            shapes,
            { y: 10 },
            { y: 0, duration: 0.25, stagger: 0.04, ease: "power3.out" },
          );
      }
      gsap.to(shapes, {
        fill: "#eaff00",
        duration: isReducedMotion() ? 0.01 : 0.2,
        overwrite: "auto",
      });
    },
    { signal },
  );

  logoPanel.addEventListener(
    "mouseleave",
    () => {
      gsap.to(shapes, {
        fill: "#ffffff",
        duration: isReducedMotion() ? 0.01 : 0.2,
        overwrite: "auto",
      });
    },
    { signal },
  );
}

function mountServiceDemoControls(
  heroRoot: HTMLElement,
  signal: AbortSignal,
): { getSelectedMode(): ServiceDemoKey } {
  const buttons = Array.from(
    heroRoot.querySelectorAll<HTMLButtonElement>("[data-service-demo]"),
  );
  const captionEl = heroRoot.querySelector<HTMLElement>(
    "[data-service-demo-caption]",
  );
  let selectedMode: ServiceDemoKey = "detailing";

  for (const btn of buttons) {
    btn.addEventListener(
      "click",
      () => {
        const mode = btn.dataset.serviceDemo as ServiceDemoKey | undefined;
        if (!mode) return;
        selectedMode = mode;

        for (const other of buttons) {
          other.setAttribute("aria-pressed", other === btn ? "true" : "false");
        }
        if (captionEl && btn.dataset.serviceCaption) {
          captionEl.textContent = btn.dataset.serviceCaption;
          if (!isReducedMotion()) {
            gsap.fromTo(
              captionEl,
              { opacity: 0.35, y: 4 },
              {
                opacity: 1,
                y: 0,
                duration: 0.28,
                ease: "power3.out",
                overwrite: "auto",
              },
            );
          }
        }
        activeScene?.setServiceMode(mode);
      },
      { signal },
    );
  }

  return {
    getSelectedMode() {
      return selectedMode;
    },
  };
}

async function mountDashboardWebGL(
  heroRoot: HTMLElement,
  generation: number,
  signal: AbortSignal,
  getSelectedMode: () => ServiceDemoKey,
): Promise<void> {
  if (isReducedMotion()) return;

  try {
    const mod = await import("./webgl/automotive-scene");
    // Guard against stale async mount after navigation or teardown
    if (
      signal.aborted ||
      generation !== mountGeneration ||
      !heroRoot.isConnected
    ) {
      return;
    }

    if (activeScene) {
      activeScene.dispose();
      activeScene = null;
    }

    const handle = mod.mountAutomotiveScene(heroRoot, signal);
    if (!handle) return;

    if (
      signal.aborted ||
      generation !== mountGeneration ||
      !heroRoot.isConnected
    ) {
      handle.dispose();
      return;
    }

    activeScene = handle;
    const mode = getSelectedMode();
    if (mode !== "detailing") {
      activeScene.setServiceMode(mode);
    }
  } catch {
    // Graceful degradation: photographic studio fallback remains active.
  }
}

export function mountPageEffects(): void {
  teardownPageEffects();
  const currentGeneration = mountGeneration;
  const controller = new AbortController();
  pageCleanups.push(() => controller.abort());

  mountLogoHover(controller.signal);

  const dashboardRoot = document.querySelector<HTMLElement>(
    '[data-module="dashboard"]',
  );
  if (dashboardRoot) {
    pageCleanups.push(mountDashboardMotion(dashboardRoot));
    pageCleanups.push(
      mountDashboardInteractions(dashboardRoot, controller.signal),
    );

    const heroRoot = dashboardRoot.querySelector<HTMLElement>(
      "[data-automotive-hero]",
    );
    if (heroRoot) {
      const demoState = mountServiceDemoControls(heroRoot, controller.signal);

      // Defer WebGL compilation & context creation until after first paint and idle
      // so initial wheel scrolling is never stalled by shader compilation.
      let idleHandle: number | null = null;
      let timerHandle: number | null = null;
      let offWaitScroll: (() => void) | null = null;

      const startMountWhenIdle = () => {
        if (
          controller.signal.aborted ||
          currentGeneration !== mountGeneration
        ) {
          return;
        }
        if (isScrollActive()) {
          offWaitScroll?.();
          offWaitScroll = onScrollActivity((active) => {
            if (!active) {
              offWaitScroll?.();
              offWaitScroll = null;
              startMountWhenIdle();
            }
          });
          return;
        }
        void mountDashboardWebGL(
          heroRoot,
          currentGeneration,
          controller.signal,
          demoState.getSelectedMode,
        );
      };

      const winWithIdle = window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout: number },
        ) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof winWithIdle.requestIdleCallback === "function") {
        idleHandle = winWithIdle.requestIdleCallback(startMountWhenIdle, {
          timeout: 320,
        });
      } else {
        timerHandle = window.setTimeout(startMountWhenIdle, 180);
      }

      pageCleanups.push(() => {
        if (idleHandle !== null) {
          winWithIdle.cancelIdleCallback?.(idleHandle);
        }
        if (timerHandle !== null) {
          window.clearTimeout(timerHandle);
        }
        offWaitScroll?.();
      });

      const onMotionChange = () => {
        if (isReducedMotion() && activeScene) {
          activeScene.dispose();
          activeScene = null;
        }
      };
      reducedMotionQuery?.addEventListener("change", onMotionChange);
      pageCleanups.push(() => {
        reducedMotionQuery?.removeEventListener("change", onMotionChange);
      });
    }
  }

  const onResize = debounce(() => {
    syncLenisMode();
  }, 150);
  window.addEventListener("resize", onResize, { signal: controller.signal });
  pageCleanups.push(() => onResize.cancel());

  void hydrateDashboardSpotlight(controller.signal);
}
