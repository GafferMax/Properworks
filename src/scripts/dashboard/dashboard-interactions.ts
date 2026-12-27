import gsap from "gsap";
import { isReducedMotion } from "../motion-prefs";
import { MOTION_DURATION, MOTION_EASE } from "../motion/motion-tokens";
import { isScrollActive, onScrollActivity } from "../scroll-engine";

function isCoarsePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/**
 * Pointer-reactive photographic card hover + yellow primary CTA light sweep.
 * Automatically yields during active scrolling to avoid forced reflows and
 * main-thread contention, and disables on touch/coarse pointers or reduced motion.
 */
export function mountDashboardInteractions(
  root: HTMLElement,
  signal: AbortSignal,
): () => void {
  if (isReducedMotion() || isCoarsePointer()) {
    return () => {};
  }

  const cleanups: Array<() => void> = [];
  const cardRects = new WeakMap<HTMLElement, DOMRect>();
  const clearCachedRects = () => {
    for (const card of cards) {
      cardRects.delete(card);
    }
  };

  // 1. Photographic cards: image scale 1.045 + subtle pointer tracking + clean reverse
  const cards = Array.from(
    root.querySelectorAll<HTMLElement>("[data-parallax-card]"),
  );

  cleanups.push(
    onScrollActivity((active) => {
      if (active) {
        clearCachedRects();
      }
    }),
  );
  window.addEventListener("resize", clearCachedRects, {
    signal,
    passive: true,
  });

  for (const card of cards) {
    const img = card.querySelector<HTMLElement>("[data-parallax-image]");
    if (!img) continue;

    const moveX = gsap.quickTo(img, "x", {
      duration: MOTION_DURATION.hover,
      ease: MOTION_EASE.primary,
    });
    const moveY = gsap.quickTo(img, "y", {
      duration: MOTION_DURATION.hover,
      ease: MOTION_EASE.primary,
    });

    card.addEventListener(
      "pointerenter",
      () => {
        if (isReducedMotion() || isScrollActive()) return;
        cardRects.set(card, card.getBoundingClientRect());
        gsap.to(img, {
          scale: 1.045,
          duration: MOTION_DURATION.hover,
          ease: MOTION_EASE.primary,
          overwrite: "auto",
        });
      },
      { signal },
    );

    card.addEventListener(
      "pointermove",
      (ev: PointerEvent) => {
        if (isReducedMotion() || isScrollActive()) return;
        let rect = cardRects.get(card);
        if (!rect) {
          rect = card.getBoundingClientRect();
          cardRects.set(card, rect);
        }
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = (ev.clientX - rect.left) / rect.width - 0.5;
        const ny = (ev.clientY - rect.top) / rect.height - 0.5;
        moveX(nx * 14);
        moveY(ny * 10);
      },
      { signal, passive: true },
    );

    card.addEventListener(
      "pointerleave",
      () => {
        cardRects.delete(card);
        if (isReducedMotion()) return;
        moveX(0);
        moveY(0);
        gsap.to(img, {
          scale: 1,
          x: 0,
          y: 0,
          duration: 0.45,
          ease: MOTION_EASE.primary,
          overwrite: "auto",
        });
      },
      { signal },
    );

    cleanups.push(() => {
      cardRects.delete(card);
      gsap.killTweensOf(img);
      gsap.set(img, { clearProps: "transform" });
    });
  }

  // 2. Primary Reservation CTA: understated horizontal specular light sweep
  const cta = root.querySelector<HTMLElement>("[data-pw-cta-booking]");
  const sweep = cta?.querySelector<HTMLElement>("[data-cta-sweep]");
  if (cta && sweep) {
    cta.addEventListener(
      "pointerenter",
      () => {
        if (isReducedMotion() || isScrollActive()) return;
        gsap.killTweensOf(sweep);
        gsap.fromTo(
          sweep,
          { xPercent: -120, opacity: 0.85 },
          {
            xPercent: 140,
            opacity: 0,
            duration: 0.72,
            ease: MOTION_EASE.cinematic,
          },
        );
      },
      { signal },
    );

    cleanups.push(() => {
      gsap.killTweensOf(sweep);
    });
  }

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
