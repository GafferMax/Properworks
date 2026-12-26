import * as THREE from "three";

export const HOOD_WIDTH = 5.4;
export const HOOD_DEPTH = 3.8;

/**
 * Analytical sculpted GT automotive hood surface height y(x, z).
 * Produces compound curvature, twin power-dome ridges, central crease,
 * fender shoulders, and beveled perimeter tuck-under.
 */
export function evaluateHoodHeight(x: number, z: number): number {
  const u = x / (HOOD_WIDTH * 0.5); // -1 .. 1 (left .. right)
  const v = z / (HOOD_DEPTH * 0.5); // -1 (cowl/rear) .. 1 (front nose)

  // Longitudinal hood slope dropping gracefully toward the front nose
  const noseDrop = -0.34 * ((v + 1) * 0.5) ** 1.85;
  const longitudinalArch = 0.24 * Math.cos(v * 1.15);

  // Broad transverse compound crown
  const crown = 0.36 * Math.cos(u * 1.18) * (1 - 0.16 * Math.max(0, v));

  // Twin sculpted power-dome character ridges sweeping inward toward the nose
  const ridgeTrack = 0.36 - 0.08 * v;
  const ridgeDist = Math.abs(u) - ridgeTrack;
  const powerDome =
    0.095 * Math.exp(-(ridgeDist * ridgeDist) / 0.024) * (1 - 0.3 * v * v);

  // Subtle central precision spine crease
  const centerSpine =
    0.024 * Math.exp(-(u * u) / 0.0055) * (0.85 - 0.35 * Math.max(0, v));

  // Muscular outer fender shoulder flares catching side rim light
  const fenderDist = Math.abs(u) - 0.78;
  const fenderFlare =
    0.11 *
    Math.exp(-(fenderDist * fenderDist) / 0.028) *
    (0.95 - 0.25 * Math.abs(v));

  // Smooth beveled perimeter tuck along front/side edges
  const edgeX = Math.max(0, (Math.abs(u) - 0.88) / 0.12);
  const edgeZ = Math.max(0, (v - 0.84) / 0.16);
  const bevelDrop = -0.14 * (edgeX * edgeX + edgeZ * edgeZ);

  return (
    noseDrop +
    longitudinalArch +
    crown +
    powerDome +
    centerSpine +
    fenderFlare +
    bevelDrop
  );
}

/**
 * Finite-difference surface normal for aligning water droplets and PPF edges flush to the hood.
 */
export function evaluateHoodNormal(
  x: number,
  z: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const eps = 0.012;
  const hx = evaluateHoodHeight(x + eps, z) - evaluateHoodHeight(x - eps, z);
  const hz = evaluateHoodHeight(x, z + eps) - evaluateHoodHeight(x, z - eps);
  return target.set(-hx, 2 * eps, -hz).normalize();
}

export function createAutomotiveHoodGeometry(
  segmentsX: number,
  segmentsZ: number,
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(
    HOOD_WIDTH,
    HOOD_DEPTH,
    segmentsX,
    segmentsZ,
  );
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, evaluateHoodHeight(x, z));
  }

  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}
