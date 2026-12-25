import gsap from "gsap";
import { isReducedMotion } from "./motion-prefs";

const activeObservers = new Set<IntersectionObserver>();
const activeTimelines = new Set<gsap.core.Timeline>();

export function clearRevealObservers(): void {
  for (const observer of activeObservers) {
    observer.disconnect();
  }
  activeObservers.clear();
  for (const tl of activeTimelines) {
    tl.kill();
  }
  activeTimelines.clear();
}

function getScrollRoot(el: Element): HTMLElement | null {
  const wrapper = el.closest<HTMLElement>("[data-scroll-wrapper]");
  if (!wrapper || wrapper.clientHeight <= 0) return null;
  if (wrapper.scrollHeight <= wrapper.clientHeight + 1) return null;
  const overflowY = getComputedStyle(wrapper).overflowY;
  return overflowY === "auto" || overflowY === "scroll" ? wrapper : null;
}

export function observeReveal(
  el: HTMLElement,
  onEnter: (target: HTMLElement) => void,
  triggerRatio = 0.6,
): void {
  if (!el.isConnected) return;
  if (isReducedMotion()) {
    onEnter(el);
    return;
  }

  const root = getScrollRoot(el);
  const rootRect = root
    ? root.getBoundingClientRect()
    : { top: 0, height: window.innerHeight };
  const rect = el.getBoundingClientRect();

  if (
    rect.top <= rootRect.top + rootRect.height * triggerRatio &&
    rect.bottom >= rootRect.top
  ) {
    onEnter(el);
    return;
  }

  if (typeof IntersectionObserver === "undefined") {
    onEnter(el);
    return;
  }

  const bottomMarginPct = Math.round(
    Math.max(0, Math.min(25, (1 - triggerRatio) * 50)),
  );
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer.unobserve(el);
          observer.disconnect();
          activeObservers.delete(observer);
          onEnter(el);
          break;
        }
      }
    },
    {
      root,
      rootMargin: `0px 0px -${bottomMarginPct}% 0px`,
      threshold: 0.01,
    },
  );

  activeObservers.add(observer);
  observer.observe(el);
}

export function mountRevealBlocks(): void {
  clearRevealObservers();
  const blocks = document.querySelectorAll<HTMLElement>("[data-reveal-block]");
  if (!blocks.length) return;

  if (isReducedMotion()) {
    for (const block of blocks) {
      const items = block.querySelectorAll<HTMLElement>(
        "[data-reveal-item], [data-reveal-media]",
      );
      gsap.set(items, { opacity: 1, x: 0, y: 0, scale: 1 });
    }
    return;
  }

  for (const block of blocks) {
    const items = Array.from(
      block.querySelectorAll<HTMLElement>("[data-reveal-item]"),
    );
    const media = Array.from(
      block.querySelectorAll<HTMLElement>("[data-reveal-media]"),
    );
    if (!items.length && !media.length) continue;

    gsap.set(items, { y: 28, opacity: 0 });
    gsap.set(media, { scale: 1.05, opacity: 0 });

    observeReveal(
      block,
      () => {
        const tl = gsap.timeline({
          onComplete: () => {
            activeTimelines.delete(tl);
          },
        });
        activeTimelines.add(tl);
        if (items.length) {
          tl.to(items, {
            y: 0,
            opacity: 1,
            duration: 0.75,
            stagger: 0.08,
            ease: "power3.out",
          });
        }
        if (media.length) {
          tl.to(
            media,
            {
              scale: 1,
              opacity: 1,
              duration: 1.0,
              stagger: 0.08,
              ease: "power3.out",
            },
            "<0.05",
          );
        }
      },
      0.6,
    );
  }
}
