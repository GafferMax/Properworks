import gsap from "gsap";
import type { ServiceDemoKey } from "../../content/properworks";
import { MOTION_DURATION, MOTION_EASE } from "../motion/motion-tokens";
import type { AutomotiveOpticalUniforms } from "./automotive-shader";

export interface ServiceMaterialController {
  setServiceState(mode: ServiceDemoKey, animate?: boolean): void;
  triggerInspectionSweep(): void;
  dispose(): void;
}

/**
 * Orchestrates smooth photorealistic crossfades between the 4 studio optical
 * clearcoat modes in the custom GLSL shader:
 * - detailing: high-CRI moving inspection cone revealing & correcting micro-swirls
 * - wash: dynamic trickling water streams + wet-sheen studio rinse
 * - coating: 3-scale crystal-clear high-contact-angle hydrophobic water pearls
 * - ppf: 8-mil optical-grade urethane film laydown smoothing factory orange peel
 */
export function createServiceStateController(
  uniforms: AutomotiveOpticalUniforms,
  markDirty: () => void,
): ServiceMaterialController {
  const state = {
    detailing: 1,
    wash: 0,
    coating: 0,
    ppf: 0,
    ppfProgress: 0,
    sweep: 0,
  };

  let activeTl: gsap.core.Timeline | null = null;
  let sweepTl: gsap.core.Timeline | null = null;

  const syncUniforms = () => {
    uniforms.uDetailing.value = state.detailing;
    uniforms.uWash.value = state.wash;
    uniforms.uCoating.value = state.coating;
    uniforms.uPpf.value = state.ppf;
    uniforms.uPpfProgress.value = state.ppfProgress;
    uniforms.uSweep.value = state.sweep;
    markDirty();
  };

  const triggerInspectionSweep = () => {
    sweepTl?.kill();
    sweepTl = gsap.timeline({
      onUpdate: () => {
        uniforms.uSweep.value = state.sweep;
        markDirty();
      },
    });
    sweepTl
      .fromTo(
        state,
        { sweep: -0.95 },
        {
          sweep: 0.9,
          duration: MOTION_DURATION.lightSweep,
          ease: MOTION_EASE.symmetric,
        },
      )
      .to(state, {
        sweep: 0,
        duration: 0.72,
        ease: MOTION_EASE.primary,
      });
  };

  const setServiceState = (mode: ServiceDemoKey, animate = true) => {
    activeTl?.kill();
    const dur = animate ? 0.75 : 0.01;

    activeTl = gsap.timeline({ onUpdate: syncUniforms });

    const targets = {
      detailing: mode === "detailing" ? 1 : 0,
      wash: mode === "wash" ? 1 : 0,
      coating: mode === "coating" ? 1 : 0,
      ppf: mode === "ppf" ? 1 : 0,
    };

    if (mode === "ppf") {
      activeTl
        .to(
          state,
          {
            ...targets,
            sweep: 0.25,
            duration: dur,
            ease: MOTION_EASE.primary,
          },
          0,
        )
        .fromTo(
          state,
          { ppfProgress: 0 },
          {
            ppfProgress: 1,
            duration: animate ? 1.35 : 0.01,
            ease: MOTION_EASE.cinematic,
          },
          0,
        )
        .to(
          state,
          {
            sweep: 0,
            duration: animate ? 0.65 : 0.01,
            ease: MOTION_EASE.primary,
          },
          animate ? 0.85 : 0,
        );
      return;
    }

    if (mode === "detailing") {
      activeTl
        .to(
          state,
          {
            ...targets,
            ppfProgress: 0,
            sweep: -0.65,
            duration: animate ? 0.45 : 0.01,
            ease: MOTION_EASE.primary,
          },
          0,
        )
        .to(
          state,
          {
            sweep: 0.65,
            duration: animate ? 1.15 : 0.01,
            ease: MOTION_EASE.symmetric,
          },
          animate ? 0.42 : 0,
        )
        .to(
          state,
          {
            sweep: 0,
            duration: animate ? 0.6 : 0.01,
            ease: MOTION_EASE.primary,
          },
          animate ? 1.55 : 0,
        );
      return;
    }

    activeTl.to(state, {
      ...targets,
      ppfProgress: 0,
      sweep: mode === "coating" ? -0.18 : 0.18,
      duration: dur,
      ease: MOTION_EASE.primary,
    });
  };

  return {
    setServiceState,
    triggerInspectionSweep,
    dispose() {
      activeTl?.kill();
      sweepTl?.kill();
    },
  };
}
