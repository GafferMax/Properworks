import gsap from "gsap";
import { debounce, isReducedMotion } from "./motion-prefs";
import { syncLenisMode } from "./scroll-engine";

let pageCleanups: Array<() => void> = [];

export function teardownPageEffects(): void {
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
            { y: -12, duration: 0.25, stagger: 0.05, ease: "power3.in" },
          )
          .fromTo(
            shapes,
            { y: 12 },
            { y: 0, duration: 0.28, stagger: 0.05, ease: "power3.out" },
          );
      }
      gsap.to(shapes, {
        fill: "#eaff00",
        duration: isReducedMotion() ? 0.01 : 0.22,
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
        duration: isReducedMotion() ? 0.01 : 0.22,
        overwrite: "auto",
      });
    },
    { signal },
  );
}

function mountParallaxHover(signal: AbortSignal): void {
  const cards = document.querySelectorAll<HTMLElement>("[data-parallax-card]");
  for (const card of cards) {
    const img = card.querySelector<HTMLElement>("[data-parallax-image]");
    if (!img) continue;

    card.addEventListener(
      "mouseenter",
      () => {
        if (isReducedMotion()) return;
        gsap.to(img, {
          scale: 1.05,
          x: -10,
          duration: 0.5,
          ease: "power2.out",
          overwrite: "auto",
        });
      },
      { signal },
    );
    card.addEventListener(
      "mouseleave",
      () => {
        if (isReducedMotion()) return;
        gsap.to(img, {
          scale: 1,
          x: 0,
          duration: 0.5,
          ease: "power2.out",
          overwrite: "auto",
        });
      },
      { signal },
    );
  }
}

export function mountPageEffects(): void {
  teardownPageEffects();
  const controller = new AbortController();
  pageCleanups.push(() => controller.abort());

  mountLogoHover(controller.signal);
  mountParallaxHover(controller.signal);

  const onResize = debounce(() => {
    syncLenisMode();
  }, 150);
  window.addEventListener("resize", onResize, { signal: controller.signal });
  pageCleanups.push(() => onResize.cancel());

  void hydrateDashboardSpotlight(controller.signal);
}
