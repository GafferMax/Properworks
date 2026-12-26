import gsap from "gsap";
import { isReducedMotion } from "../motion-prefs";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
} from "../motion/motion-tokens";

/**
 * Orchestrates restrained dashboard entry choreography:
 * prioritizes hero + reservation CTA first, then supporting panels with 55ms stagger.
 */
export function mountDashboardMotion(root: HTMLElement): () => void {
  if (isReducedMotion()) {
    return () => {};
  }

  const ctx = gsap.context(() => {
    const header = root.querySelector<HTMLElement>(
      '[data-dash-entry="header"]',
    );
    const hero = root.querySelector<HTMLElement>('[data-dash-entry="hero"]');
    const reservation = root.querySelector<HTMLElement>(
      '[data-dash-entry="reservation"]',
    );
    const spotlight = root.querySelector<HTMLElement>(
      '[data-dash-entry="spotlight"]',
    );
    const packages = root.querySelector<HTMLElement>(
      '[data-dash-entry="packages"]',
    );
    const secondary = [
      root.querySelector<HTMLElement>('[data-dash-entry="process"]'),
      root.querySelector<HTMLElement>('[data-dash-entry="services"]'),
      root.querySelector<HTMLElement>('[data-dash-entry="events"]'),
    ].filter((el): el is HTMLElement => Boolean(el));

    const row3 = Array.from(
      root.querySelectorAll<HTMLElement>('[data-dash-entry="row3"]'),
    );

    const media = Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-automotive-fallback], [data-parallax-image]",
      ),
    );

    const priorityTargets = [header, hero, reservation].filter(
      (el): el is HTMLElement => Boolean(el),
    );
    const rightSupport = [spotlight, packages].filter((el): el is HTMLElement =>
      Boolean(el),
    );

    const tl = gsap.timeline({
      defaults: { ease: MOTION_EASE.primary },
    });

    if (priorityTargets.length) {
      tl.fromTo(
        priorityTargets,
        { opacity: 0, y: 16 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION_DURATION.panelReveal,
          stagger: 0.05,
          clearProps: "transform,opacity",
        },
        0,
      );
    }

    if (media.length) {
      tl.fromTo(
        media,
        { scale: 1.06 },
        {
          scale: 1,
          duration: 0.85,
          ease: MOTION_EASE.precision,
          clearProps: "transform",
        },
        0.04,
      );
    }

    if (rightSupport.length) {
      tl.fromTo(
        rightSupport,
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION_DURATION.panelReveal,
          stagger: MOTION_STAGGER.panels,
          clearProps: "transform,opacity",
        },
        0.1,
      );
    }

    if (secondary.length) {
      tl.fromTo(
        secondary,
        { opacity: 0, y: 20 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION_DURATION.panelReveal,
          stagger: MOTION_STAGGER.panels,
          clearProps: "transform,opacity",
        },
        0.18,
      );
    }

    if (row3.length) {
      tl.fromTo(
        row3,
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION_DURATION.panelReveal,
          stagger: MOTION_STAGGER.row3,
          clearProps: "transform,opacity",
        },
        0.28,
      );
    }
  }, root);

  return () => {
    ctx.revert();
  };
}
