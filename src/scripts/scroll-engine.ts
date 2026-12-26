import Lenis from "lenis";
import { isReducedMotion, reducedMotionQuery } from "./motion-prefs";

declare global {
  interface Window {
    __LENIS__?: Lenis;
    __ACTIVE_LENIS__?: Lenis | null;
  }
}

let rootLenis: Lenis | null = null;
let innerLenis: Lenis | null = null;
let innerCleanups: Array<() => void> = [];
let rafId: number | null = null;
let refreshRafId: number | null = null;

function stopRafLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function startRafLoop(): void {
  if (rafId !== null || isReducedMotion()) return;
  const tick = (time: number) => {
    if (isReducedMotion()) {
      rafId = null;
      return;
    }
    if (innerLenis && !innerLenis.isStopped) {
      innerLenis.raf(time);
    } else if (rootLenis && !rootLenis.isStopped) {
      rootLenis.raf(time);
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

export function isScrollableWrapper(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  const overflowY = getComputedStyle(el).overflowY;
  return (
    (overflowY === "auto" || overflowY === "scroll") &&
    el.clientHeight > 0 &&
    el.scrollHeight > el.clientHeight + 1
  );
}

export function destroyInnerLenis(): void {
  for (const cleanup of innerCleanups) {
    cleanup();
  }
  innerCleanups = [];
  if (innerLenis) {
    innerLenis.destroy();
    innerLenis = null;
  }
}

export function refreshLenis(): void {
  if (refreshRafId !== null) return;
  refreshRafId = requestAnimationFrame(() => {
    refreshRafId = null;
    if (innerLenis && !innerLenis.isStopped) innerLenis.resize();
    if (rootLenis && !rootLenis.isStopped) rootLenis.resize();
  });
}

export function syncLenisMode(): void {
  destroyInnerLenis();

  if (isReducedMotion()) {
    rootLenis?.stop();
    stopRafLoop();
    window.__ACTIVE_LENIS__ = null;
    return;
  }

  const wrappers = Array.from(
    document.querySelectorAll<HTMLElement>("[data-scroll-wrapper]"),
  ).filter(isScrollableWrapper);

  const primary = wrappers[0] ?? null;
  const content =
    primary?.querySelector<HTMLElement>("[data-scroll-content]") ?? null;

  if (primary && content) {
    rootLenis?.stop();
    const eventsTarget =
      primary.dataset.scrollUseWindowEvents === "true" ? window : primary;
    const instance = new Lenis({
      wrapper: primary,
      content,
      eventsTarget,
      smoothWheel: true,
      lerp: 0.1,
    });
    innerLenis = instance;
    window.__ACTIVE_LENIS__ = instance;

    const ro = new ResizeObserver(() => refreshLenis());
    ro.observe(primary);
    ro.observe(content);
    innerCleanups.push(() => ro.disconnect());
    startRafLoop();
    refreshLenis();
    return;
  }

  if (rootLenis) {
    rootLenis.start();
    rootLenis.resize();
    window.__ACTIVE_LENIS__ = rootLenis;
    startRafLoop();
  }
}

export function initScrollEngine(): void {
  if (rootLenis) return;

  rootLenis = new Lenis({
    smoothWheel: true,
    lerp: 0.1,
  });
  window.__LENIS__ = rootLenis;
  window.__ACTIVE_LENIS__ = rootLenis;

  window.addEventListener("lenis:refresh", refreshLenis);
  reducedMotionQuery?.addEventListener("change", () => syncLenisMode());
  syncLenisMode();
}

export function getActiveLenis(): Lenis | null {
  return window.__ACTIVE_LENIS__ ?? null;
}

export function resolveAnchorTarget(hash: string): HTMLElement | null {
  const clean = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!clean) return null;
  const decoded = decodeURIComponent(clean);
  return (
    document.getElementById(clean) ??
    document.getElementById(decoded) ??
    document.querySelector<HTMLElement>(`a[name="${CSS.escape(decoded)}"]`)
  );
}

export function scrollToAnchor(hash: string, immediate = false): boolean {
  const target = resolveAnchorTarget(hash);
  if (!target) return false;

  if (target.id === "swup" && target.tabIndex < 0) {
    target.focus({ preventScroll: true });
  }

  const shouldJump = immediate || isReducedMotion();
  const scrollMarginTop =
    Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;

  if (
    innerLenis &&
    !innerLenis.isStopped &&
    innerLenis.options.wrapper instanceof HTMLElement &&
    innerLenis.options.wrapper.contains(target)
  ) {
    innerLenis.resize();
    innerLenis.scrollTo(target, { immediate: shouldJump });
    return true;
  }

  if (
    rootLenis &&
    !rootLenis.isStopped &&
    window.__ACTIVE_LENIS__ === rootLenis
  ) {
    rootLenis.resize();
    rootLenis.scrollTo(target, { immediate: shouldJump });
    return true;
  }

  const wrapper = target.closest<HTMLElement>("[data-scroll-wrapper]");
  if (isScrollableWrapper(wrapper)) {
    const top = Math.max(
      0,
      wrapper.scrollTop +
        target.getBoundingClientRect().top -
        wrapper.getBoundingClientRect().top -
        scrollMarginTop,
    );
    wrapper.scrollTo({ top, behavior: "instant" });
    return true;
  }

  const top = Math.max(
    0,
    window.scrollY + target.getBoundingClientRect().top - scrollMarginTop,
  );
  window.scrollTo({ top, left: 0, behavior: "instant" });
  return true;
}

export function scrollToTop(): boolean {
  const active = getActiveLenis();
  if (active && !active.isStopped) {
    active.scrollTo(0, { immediate: true });
  }
  for (const wrapper of document.querySelectorAll<HTMLElement>(
    "[data-scroll-wrapper]",
  )) {
    wrapper.scrollTop = 0;
  }
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  return true;
}

export function teardownScrollEngine(): void {
  destroyInnerLenis();
  stopRafLoop();
}
