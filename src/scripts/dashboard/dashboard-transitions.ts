import gsap from "gsap";
import { isReducedMotion } from "../motion-prefs";
import { MOTION_DURATION, MOTION_EASE } from "../motion/motion-tokens";

interface TransitionContext {
  fromUrl: string;
  toUrl: string;
}

function normalizePath(url: string): string {
  try {
    return new URL(url, window.location.origin).pathname;
  } catch {
    return url;
  }
}

/**
 * Coordinates Swup 4 page transitions without duplicating animation ownership.
 * - Home (/) -> Dashboard (/dashboard/): lifts homepage headline, preserves video,
 *   reveals dashboard with a crisp vertical mask, then triggers an initial light sweep.
 * - Dashboard -> Inner page: gently settles surrounding modules for clean handoff.
 */
export async function animatePageOut(ctx: TransitionContext): Promise<void> {
  const container = document.querySelector<HTMLElement>("#swup");
  if (!container || isReducedMotion()) return;

  const fromPath = normalizePath(ctx.fromUrl);
  const toPath = normalizePath(ctx.toUrl);

  if (fromPath === "/" && toPath.startsWith("/dashboard")) {
    const headline = container.querySelector<HTMLElement>(
      '[data-module="text-intro"]',
    );
    const tl = gsap.timeline();
    if (headline) {
      tl.to(
        headline,
        {
          opacity: 0,
          y: -24,
          duration: 0.28,
          ease: MOTION_EASE.primary,
        },
        0,
      );
    }
    tl.to(
      container,
      {
        opacity: 0,
        duration: 0.24,
        ease: "power2.in",
      },
      0.06,
    );
    await tl.then();
    return;
  }

  await gsap.to(container, {
    opacity: 0,
    y: 10,
    duration: MOTION_DURATION.pageOut,
    ease: "power2.in",
  });
}

export async function animatePageIn(ctx: TransitionContext): Promise<void> {
  const container = document.querySelector<HTMLElement>("#swup");
  if (!container) return;

  if (isReducedMotion()) {
    gsap.set(container, { opacity: 1, y: 0, clearProps: "clipPath,transform" });
    return;
  }

  const fromPath = normalizePath(ctx.fromUrl);
  const toPath = normalizePath(ctx.toUrl);

  if (fromPath === "/" && toPath.startsWith("/dashboard")) {
    await gsap.fromTo(
      container,
      {
        opacity: 0,
        clipPath: "inset(4% 0% 0% 0%)",
      },
      {
        opacity: 1,
        clipPath: "inset(0% 0% 0% 0%)",
        duration: MOTION_DURATION.pageIn,
        ease: MOTION_EASE.precision,
        clearProps: "clipPath,transform",
      },
    );
    window.dispatchEvent(new CustomEvent("pw:inspection-sweep"));
    return;
  }

  await gsap.fromTo(
    container,
    { opacity: 0, y: 12 },
    {
      opacity: 1,
      y: 0,
      duration: 0.36,
      ease: MOTION_EASE.primary,
      clearProps: "transform",
    },
  );
}
