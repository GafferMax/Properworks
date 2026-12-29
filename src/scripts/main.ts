import SwupBodyClassPlugin from "@swup/body-class-plugin";
import SwupHeadPlugin from "@swup/head-plugin";
import SwupJsPlugin from "@swup/js-plugin";
import gsap from "gsap";
import Swup from "swup";
import { mountPageEffects, teardownPageEffects } from "./dashboard";
import {
  animatePageIn,
  animatePageOut,
} from "./dashboard/dashboard-transitions";
import { isReducedMotion, reducedMotionQuery } from "./motion-prefs";
import { clearRevealObservers, mountRevealBlocks } from "./reveals";
import {
  initScrollEngine,
  refreshLenis,
  scrollToAnchor,
  scrollToTop,
  syncLenisMode,
} from "./scroll-engine";

declare global {
  interface Window {
    __SWUP__?: Swup;
    Astro?: {
      load?: (loader: () => Promise<() => Promise<void>>) => Promise<void>;
    };
  }
}

function getActionState(pathname: string): "explore" | "close" | "back" {
  if (pathname === "/") return "explore";
  if (pathname.startsWith("/dashboard")) return "close";
  return "back";
}

function syncActionButton(targetPath?: string): void {
  const btn = document.querySelector<HTMLAnchorElement>(
    '[data-module="button-action"]',
  );
  if (!btn) return;
  const pathname = targetPath
    ? new URL(targetPath, window.location.origin).pathname
    : window.location.pathname;
  const state = getActionState(pathname);
  btn.dataset.state = state;
  btn.href = state === "close" ? "/" : "/dashboard/";
}

function playWhenReady(event: Event): void {
  void (event.currentTarget as HTMLVideoElement).play().catch(() => {});
}

function pauseVideo(video: HTMLVideoElement): void {
  // A listener left waiting would start the video again after this pause.
  video.removeEventListener("canplay", playWhenReady);
  video.pause();
}

function playMutedVideo(video: HTMLVideoElement): void {
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  // Inner pages ship the address in data-src only: WebKit downloads a named
  // source even with preload="none".
  if (video.dataset.src) {
    video.src = video.dataset.src;
    delete video.dataset.src;
  }
  void video.play().catch(() => {});
  if (video.readyState < 2) {
    video.addEventListener("canplay", playWhenReady, { once: true });
  }
}

function syncBackgroundVideo(pathname: string): void {
  const wrapper = document.querySelector<HTMLElement>(
    "[data-background-video-wrapper]",
  );
  const video = document.querySelector<HTMLVideoElement>(
    "[data-background-video]",
  );
  if (!wrapper || !video) return;

  const isHome = pathname === "/";
  const isDashboard = pathname.startsWith("/dashboard");
  const reduced = isReducedMotion();
  const duration = reduced ? 0.01 : 0.35;

  if (isHome) {
    gsap.to(wrapper, { opacity: 1, duration, ease: "none", overwrite: "auto" });
    gsap.to(video, {
      opacity: 1,
      duration,
      ease: "none",
      overwrite: "auto",
      onStart: () => {
        video.style.filter = "none";
        if (reduced) {
          pauseVideo(video);
        } else {
          playMutedVideo(video);
        }
      },
    });
  } else {
    // Avoid live CSS filter: blur(12px) on a full-viewport 1080p <video> layer,
    // which causes compositor stalls while scrolling /dashboard/ and inner pages.
    gsap.to(wrapper, {
      opacity: isDashboard ? 0.24 : 0.32,
      duration,
      ease: "none",
      overwrite: "auto",
    });
    gsap.to(video, {
      opacity: isDashboard ? 0.35 : 0.55,
      duration,
      ease: "none",
      overwrite: "auto",
      onStart: () => {
        video.style.filter = "none";
        pauseVideo(video);
      },
    });
  }
}

/**
 * Ensures Astro 5's inline `self.Astro.load` and `customElements.define("astro-island", ...)`
 * run once if a visitor first landed on an island-free page (e.g. `/tentang/`) and later
 * navigated via Swup to an island page (`/reservasi/`, `/paket/`, `/edukasi/`, `/dashboard/`).
 */
function bootstrapAstroIslands(): void {
  const container = document.querySelector<HTMLElement>("#swup");
  if (!container) return;

  const needsLoad = typeof window.Astro?.load !== "function";
  const needsElement = !customElements.get("astro-island");
  if (!needsLoad && !needsElement) return;

  const scripts = container.querySelectorAll<HTMLScriptElement>(
    "script:not([src]):not([type='application/ld+json'])",
  );
  for (const oldScript of scripts) {
    const code = oldScript.textContent || "";
    const isLoadBootstrap = needsLoad && code.includes("self.Astro");
    const isIslandDef = needsElement && code.includes("astro-island");
    if (!isLoadBootstrap && !isIslandDef) continue;

    const fresh = document.createElement("script");
    fresh.textContent = code;
    oldScript.replaceWith(fresh);
  }
}

let pendingHash: string | null = null;

let lastTransitionFrom = "/";
let lastTransitionTo = "/";

function initApp(): void {
  gsap.config({ nullTargetWarn: false });
  initScrollEngine();

  const swup = new Swup({
    containers: ["#swup"],
    plugins: [
      new SwupHeadPlugin({ persistAssets: true }),
      new SwupBodyClassPlugin(),
      new SwupJsPlugin({
        animations: [
          {
            from: "(.*)",
            to: "(.*)",
            out: async () => {
              await animatePageOut({
                fromUrl: lastTransitionFrom,
                toUrl: lastTransitionTo,
              });
            },
            in: async () => {
              await animatePageIn({
                fromUrl: lastTransitionFrom,
                toUrl: lastTransitionTo,
              });
            },
          },
        ],
      }),
    ],
  });

  window.__SWUP__ = swup;

  swup.hooks.on("visit:start", (visit) => {
    lastTransitionFrom = visit.from.url;
    lastTransitionTo = visit.to.url;
    clearRevealObservers();
    teardownPageEffects();
  });

  swup.hooks.on("animation:out:start", (visit) => {
    syncActionButton(visit.to.url);
    syncBackgroundVideo(new URL(visit.to.url, window.location.origin).pathname);
  });

  // Back/Forward visits skip the animation, so the hook above never fires.
  swup.hooks.on("animation:skip", (visit) => {
    syncBackgroundVideo(new URL(visit.to.url, window.location.origin).pathname);
  });

  swup.hooks.replace("scroll:anchor", (_visit, { hash }) =>
    scrollToAnchor(hash),
  );
  swup.hooks.replace("scroll:top", () => scrollToTop());

  swup.hooks.on("content:replace", (visit) => {
    clearRevealObservers();
    // Notify Astro islands that DOM swap occurred so disconnected React 19 roots unmount cleanly.
    document.dispatchEvent(new Event("astro:after-swap"));
    bootstrapAstroIslands();
    syncActionButton(visit.to.url);
    pendingHash = visit.to.hash || null;
  });

  swup.hooks.on("page:view", () => {
    syncLenisMode();
    mountPageEffects();
    mountRevealBlocks();
    if (pendingHash) {
      const targetHash = pendingHash;
      pendingHash = null;
      requestAnimationFrame(() => scrollToAnchor(targetHash));
    }
  });

  swup.hooks.on("visit:end", () => {
    refreshLenis();
  });

  reducedMotionQuery?.addEventListener("change", () => {
    syncBackgroundVideo(window.location.pathname);
  });

  if (window.location.hash) {
    pendingHash = window.location.hash;
  }

  syncActionButton();
  syncBackgroundVideo(window.location.pathname);
  mountPageEffects();
  mountRevealBlocks();

  if (pendingHash) {
    const initialHash = pendingHash;
    pendingHash = null;
    requestAnimationFrame(() => scrollToAnchor(initialHash));
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp, { once: true });
} else {
  initApp();
}
