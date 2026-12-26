/**
 * Shared physical motion constants for Properworks studio UI & WebGL light sweeps.
 * Character: smooth acceleration, controlled deceleration, minimal overshoot, precise stop.
 */
export const MOTION_DURATION = {
  micro: 0.18,
  hover: 0.36,
  panelReveal: 0.62,
  pageOut: 0.26,
  pageIn: 0.56,
  lightSweep: 1.15,
} as const;

export const MOTION_EASE = {
  primary: "power3.out",
  precision: "power4.out",
  cinematic: "expo.out",
  symmetric: "power2.inOut",
} as const;

export const MOTION_STAGGER = {
  panels: 0.055,
  row3: 0.05,
} as const;
