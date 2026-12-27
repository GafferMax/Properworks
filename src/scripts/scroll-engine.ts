import gsap from "gsap";
import Lenis from "lenis";
import { isReducedMotion, reducedMotionQuery } from "./motion-prefs";

declare global {
  interface Window {
    __LENIS__?: Lenis;
    __ACTIVE_LENIS__?: Lenis | null;
  }
}

type ScrollActivityListener = (active: boolean) => void;

const SCROLL_IDLE_DELAY_MS = 140;

let activeLenis: Lenis | null = null;
let activeMode: "root" | "inner" | null = null;
let activeCleanups: Array<() => void> = [];
let refreshRafId: number | null = null;
let scrollActive = false;
let scrollIdleTimer: number | null = null;
let initialized = false;
let tickerBound = false;

const scrollActivityListeners = new Set<ScrollActivityListener>();

function setScrollActive(next: boolean): void {
  if (scrollActive === next) return;
  scrollActive = next;
  for (const listener of scrollActivityListeners) {
    listener(scrollActive);
  }
}

function pulseScrollActivity(): void {
  setScrollActive(true);
  if (scrollIdleTimer !== null) {
    window.clearTimeout(scrollIdleTimer);
  }
  scrollIdleTimer = window.setTimeout(() => {
    scrollIdleTimer = null;
    setScrollActive(false);
  }, SCROLL_IDLE_DELAY_MS);
}

export function isScrollActive(): boolean {
  return scrollActive;
}

export function onScrollActivity(listener: ScrollActivityListener): () => void {
  scrollActivityListeners.add(listener);
  return () => {
    scrollActivityListeners.delete(listener);
  };
}

// Single unified clock: advance Lenis in lockstep with GSAP's ticker
// so scroll interpolation and animations never fight across separate rAF loops.
const onGsapTick = (timeSec: number): void => {
  if (!activeLenis || activeLenis.isStopped) return;
  activeLenis.raf(timeSec * 1000);
};

function bindTicker(): void {
  if (tickerBound) return;
  tickerBound = true;
  gsap.ticker.lagSmoothing(0);
  gsap.ticker.add(onGsapTick);
}

function unbindTicker(): void {
  if (!tickerBound) return;
  tickerBound = false;
  gsap.ticker.remove(onGsapTick);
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

function destroyActiveLenis(): void {
  for (const cleanup of activeCleanups) {
    cleanup();
  }
  activeCleanups = [];
  if (activeLenis) {
    activeLenis.destroy();
    activeLenis = null;
  }
  activeMode = null;
  window.__ACTIVE_LENIS__ = null;
}

export function destroyInnerLenis(): void {
  if (activeMode === "inner") {
    destroyActiveLenis();
  }
}

export function refreshLenis(): void {
  if (refreshRafId !== null) return;
  refreshRafId = requestAnimationFrame(() => {
    refreshRafId = null;
    if (!activeLenis || activeLenis.isStopped) return;
    // Refresh scroll bounds without snapping targetScroll during active glide.
    if (activeLenis.isScrolling === "smooth") {
      activeLenis.dimensions.resize();
    } else {
      activeLenis.resize();
    }
  });
}

function bindScrollActivity(
  instance: Lenis,
  wrapper: HTMLElement | Window,
): void {
  const onActivity = () => pulseScrollActivity();
  const offLenisScroll = instance.on("scroll", onActivity);
  window.addEventListener("wheel", onActivity, { passive: true });
  wrapper.addEventListener("scroll", onActivity, { passive: true });

  activeCleanups.push(() => {
    offLenisScroll();
    window.removeEventListener("wheel", onActivity);
    wrapper.removeEventListener("scroll", onActivity);
  });
}

export function syncLenisMode(): void {
  destroyActiveLenis();

  if (isReducedMotion()) {
    unbindTicker();
    setScrollActive(false);
    return;
  }

  const wrappers = Array.from(
    document.querySelectorAll<HTMLElement>("[data-scroll-wrapper]"),
  ).filter(isScrollableWrapper);

  const primary = wrappers[0] ?? null;
  const content =
    primary?.querySelector<HTMLElement>("[data-scroll-content]") ?? null;

  // Single active Lenis instance at all times (zero competing window wheel listeners).
  if (primary && content) {
    const eventsTarget =
      primary.dataset.scrollUseWindowEvents === "true" ? window : primary;
    const instance = new Lenis({
      wrapper: primary,
      content,
      eventsTarget,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
      autoResize: true,
      lerp: 0.09,
      wheelMultiplier: 1,
      respectReducedMotion: true,
    });
    activeLenis = instance;
    activeMode = "inner";
    window.__LENIS__ = instance;
    window.__ACTIVE_LENIS__ = instance;
    bindScrollActivity(instance, primary);
    bindTicker();
    return;
  }

  const instance = new Lenis({
    smoothWheel: true,
    syncTouch: false,
    autoRaf: false,
    autoResize: true,
    lerp: 0.09,
    wheelMultiplier: 1,
    respectReducedMotion: true,
  });
  activeLenis = instance;
  activeMode = "root";
  window.__LENIS__ = instance;
  window.__ACTIVE_LENIS__ = instance;
  bindScrollActivity(instance, window);
  bindTicker();
}

export function initScrollEngine(): void {
  if (initialized) return;
  initialized = true;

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
    activeMode === "inner" &&
    activeLenis &&
    !activeLenis.isStopped &&
    activeLenis.options.wrapper instanceof HTMLElement &&
    activeLenis.options.wrapper.contains(target)
  ) {
    activeLenis.dimensions.resize();
    activeLenis.scrollTo(target, { immediate: shouldJump });
    return true;
  }

  if (activeMode === "root" && activeLenis && !activeLenis.isStopped) {
    activeLenis.dimensions.resize();
    activeLenis.scrollTo(target, { immediate: shouldJump });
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
  if (refreshRafId !== null) {
    cancelAnimationFrame(refreshRafId);
    refreshRafId = null;
  }
  if (scrollIdleTimer !== null) {
    window.clearTimeout(scrollIdleTimer);
    scrollIdleTimer = null;
  }
  setScrollActive(false);
  unbindTicker();
  destroyActiveLenis();
}
