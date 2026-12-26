import * as THREE from "three";

export interface AutomotiveOpticalUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uPointer: THREE.IUniform<THREE.Vector2>;
  uSweep: THREE.IUniform<number>;
  uDetailing: THREE.IUniform<number>;
  uWash: THREE.IUniform<number>;
  uCoating: THREE.IUniform<number>;
  uPpf: THREE.IUniform<number>;
  uPpfProgress: THREE.IUniform<number>;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying vec2 vHoodXZ;

  void main() {
    vUv = uv;
    vHoodXZ = position.xz;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uSweep;
  uniform float uDetailing;
  uniform float uWash;
  uniform float uCoating;
  uniform float uPpf;
  uniform float uPpfProgress;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying vec2 vHoodXZ;

  const float PI = 3.14159265359;

  // Deterministic high-precision hashes (zero texture fetches, infinite crispness)
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Analytical dark automotive detailing studio reflection environment
  vec3 evalStudioEnv(vec3 R, float rough, vec2 shift, vec3 stripTint, float envBoost) {
    vec3 col = vec3(0.008, 0.010, 0.014);

    // Subtle dark architectural horizon & ceiling gradient
    float up = clamp(R.y, -1.0, 1.0);
    col += vec3(0.020, 0.025, 0.034) * smoothstep(-0.15, 0.75, up);

    // Project reflected ray onto studio ceiling plane (y = 2.6) for physically curved strip reflections
    if (R.y > 0.02) {
      vec2 ceilHit = R.xz / max(R.y, 0.08);
      ceilHit -= shift;

      // Rotate light bars diagonally to sweep dramatically across the hood power domes
      float c = 0.88;
      float s = 0.47;
      vec2 p = vec2(ceilHit.x * c - ceilHit.y * s, ceilHit.x * s + ceilHit.y * c);

      float edgeSoft = mix(0.025, 0.38, rough);

      // Strip 1: Primary elongated architectural overhead LED tube
      float s1DistX = abs(p.x + 0.32);
      float s1Len = smoothstep(2.9, 2.1, abs(p.y - 0.1));
      float strip1 = (1.0 - smoothstep(0.07, 0.07 + edgeSoft, s1DistX)) * s1Len;
      float strip1Glow = exp(-s1DistX * mix(5.5, 1.8, rough)) * s1Len * 0.24;

      // Strip 2: Secondary parallel overhead LED tube
      float s2DistX = abs(p.x - 0.78);
      float s2Len = smoothstep(2.6, 1.8, abs(p.y + 0.25));
      float strip2 = (1.0 - smoothstep(0.055, 0.055 + edgeSoft, s2DistX)) * s2Len;
      float strip2Glow = exp(-s2DistX * mix(6.2, 2.0, rough)) * s2Len * 0.16;

      // Strip 3: Distant cross-bay softbox ceiling diffuser
      float softbox =
        (1.0 - smoothstep(0.55, 0.55 + edgeSoft * 2.2, abs(p.x - 0.15))) *
        (1.0 - smoothstep(1.3, 2.1, abs(p.y + 1.55))) *
        0.34;

      col += stripTint * (strip1 * 3.1 + strip1Glow + strip2 * 2.1 + strip2Glow);
      col += vec3(0.58, 0.67, 0.80) * softbox;
    }

    // Cool architectural side rim light catching outer fender haunches
    float sideRim = pow(max(0.0, dot(R, normalize(vec3(0.84, 0.34, -0.42)))), mix(28.0, 5.0, rough));
    col += vec3(0.45, 0.58, 0.76) * sideRim * 0.72;

    // Ultra-restrained Properworks yellow grazing bounce on lower far-right contour
    float accentRim = pow(max(0.0, dot(R, normalize(vec3(0.76, 0.12, 0.64)))), mix(42.0, 9.0, rough));
    col += vec3(0.92, 1.0, 0.0) * accentRim * 0.16;

    return col * envBoost;
  }

  // =========================================================================
  // REALISTIC OPTICAL WATER DROPLETS (02 WASH: dynamic trickling rain + wet trails)
  // Returns vec4(gradX, gradZ, mask, rimDarkening)
  // =========================================================================
  vec4 evalSlidingWashLayer(vec2 p, float t, vec2 aspect, float densityBias) {
    vec2 st = p * aspect;
    // Slide down the hood nose (+Z direction)
    float colId = floor(st.x);
    float colRand = hash12(vec2(colId, 19.73));
    float speed = 0.22 + colRand * 0.26;
    st.y -= t * speed + colRand * 7.0;

    vec2 cell = floor(st);
    vec2 f = fract(st) - 0.5;

    vec2 rnd = hash22(cell + vec2(3.1, 7.7));
    if (rnd.x > densityBias) {
      return vec4(0.0);
    }

    // Organic horizontal wiggle as water drop snakes down curved clearcoat
    float wiggle = sin(st.y * 2.4 + rnd.y * 6.28) * 0.16 * (0.5 - abs(f.y));
    vec2 dropPos = vec2((rnd.x - 0.5) * 0.55 + wiggle, sin(t * 0.7 + rnd.y * 6.28) * 0.18);

    vec2 d = (f - dropPos) / vec2(1.0, 1.48); // teardrop elongation along slope
    float radius = 0.12 + rnd.y * 0.14;
    float dist = length(d);

    vec4 outDrop = vec4(0.0);
    if (dist < radius) {
      float nr = dist / radius;
      // Spherical dome gradient (optical water lens)
      float dome = sqrt(max(0.0001, 1.0 - nr * nr));
      vec2 grad = -(d / max(radius, 0.001)) / max(dome, 0.32);
      float mask = smoothstep(1.0, 0.84, nr);
      float rim = smoothstep(0.62, 0.98, nr) * mask;
      outDrop = vec4(grad * mask * 0.62, mask, rim);
    }

    // Tiny micro-beads left behind in the wet trail above the sliding drop
    vec2 trailUv = vec2(f.x - dropPos.x, fract(f.y * 5.0) - 0.5);
    float aboveDrop = smoothstep(dropPos.y + 0.06, dropPos.y + 0.45, f.y);
    float trailDist = length(trailUv * vec2(2.6, 1.0));
    float trailRadius = 0.16 * aboveDrop;
    if (trailDist < trailRadius) {
      float tr = trailDist / max(trailRadius, 0.001);
      float tMask = smoothstep(1.0, 0.72, tr) * 0.65;
      vec2 tGrad = -(trailUv * 2.0) * tMask * 0.35;
      outDrop.xy += tGrad;
      outDrop.z = max(outDrop.z, tMask);
      outDrop.w = max(outDrop.w, smoothstep(0.55, 0.98, tr) * tMask * 0.7);
    }

    return outDrop;
  }

  // =========================================================================
  // REALISTIC HYDROPHOBIC CERAMIC WATER PEARLS (03 COATING: multi-scale Voronoi lenses)
  // High contact angle (> 110 deg) crystal-clear water domes, zero gray fill!
  // Returns vec4(gradX, gradZ, mask, rimDarkening)
  // =========================================================================
  vec4 evalHydrophobicBeadLayer(vec2 p, float scale, float fillProb, float sizeMin, float sizeMax, float sharpness) {
    vec2 sp = p * scale;
    vec2 i = floor(sp);
    vec2 f = fract(sp);

    vec4 res = vec4(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 neighbor = vec2(float(x), float(y));
        vec2 cellId = i + neighbor;
        vec2 rnd = hash22(cellId);
        float prob = hash12(cellId + vec2(41.3, 17.9));
        if (prob > fillProb) continue;

        vec2 center = neighbor + 0.18 + rnd * 0.64;
        vec2 delta = f - center;

        // Slight natural oval variation so beads never look computer-cloned
        vec2 aniso = vec2(1.0 + (rnd.x - 0.5) * 0.22, 1.0 + (rnd.y - 0.5) * 0.22);
        vec2 d = delta * aniso;

        float radius = mix(sizeMin, sizeMax, fract(prob * 13.7));
        float dist = length(d);

        if (dist < radius) {
          float nr = dist / radius;
          // Steep high-contact-angle spherical water pearl lens
          float dome = sqrt(max(0.0001, 1.0 - nr * nr));
          vec2 grad = -(d / max(radius, 0.001)) / max(dome, 0.26);
          float mask = smoothstep(1.0, 1.0 - sharpness, nr);
          float rim = smoothstep(0.68, 0.98, nr) * mask;

          // Keep strongest bead if overlapping
          if (mask > res.z) {
            res = vec4(grad * mask * 0.85, mask, rim);
          }
        }
      }
    }
    return res;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Construct tangent frame along hood axes for physically accurate surface micro-normals
    vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x);
    vec3 B = normalize(cross(N, T));

    // Smooth resting studio breath + pointer/sweep light offset
    float breath = sin(uTime * 0.45) * 0.08;
    vec2 lightShift = vec2(uPointer.x * 0.65 + uSweep * 0.85 + breath, uPointer.y * 0.42);

    // Local hood showcase mask (keeps left typography zone calm & dark while highlighting center-right)
    float showcaseMask = smoothstep(-2.15, -0.35, vHoodXZ.x);

    // =========================================================================
    // 1. BASE AUTOMOTIVE PAINT MICRO-TEXTURES (Metallic flake + subtle orange peel)
    // =========================================================================
    // Realistic subtle factory clearcoat orange peel (noticeably smoothed out under PPF!)
    float pe1 = valueNoise(vHoodXZ * 11.5) - 0.5;
    float pe2 = valueNoise(vHoodXZ * 11.5 + vec2(0.08, 0.0)) - 0.5;
    float pe3 = valueNoise(vHoodXZ * 11.5 + vec2(0.0, 0.08)) - 0.5;
    vec2 orangePeelGrad = vec2(pe2 - pe1, pe3 - pe1) * 1.15;

    // Ultra-fine metallic basecoat flake glint
    float flake = hash12(floor(vHoodXZ * 260.0));
    float flakeSparkle = smoothstep(0.965, 1.0, flake);

    // =========================================================================
    // 2. MODE 04 — PPF OPTICAL-GRADE 8-MIL FILM LAYDOWN & BEVEL REFRACTION EDGE
    // =========================================================================
    // Diagonal curved seam sweeping smoothly across the center-right power dome
    float seamSweep = mix(-0.95, 0.18, uPpfProgress) + sin(uTime * 0.55) * 0.04 * uPpf;
    float diagCoord = vHoodXZ.x + vHoodXZ.y * 0.34 - seamSweep;

    float ppfCovered = smoothstep(-0.012, 0.012, diagCoord) * uPpf;
    // Physically accurate 8-mil film edge normal step (bends overhead LED reflections cleanly!)
    float seamBand = exp(-pow(diagCoord / 0.016, 2.0)) * uPpf;
    // Delicate inner shadow crease right next to the 8-mil film thickness step
    float seamShadow = exp(-pow((diagCoord + 0.018) / 0.014, 2.0)) * uPpf;
    // Slight directional normal tilt along the diagonal edge tangent
    vec2 ppfEdgeGrad = normalize(vec2(1.0, 0.34)) * (seamBand * 0.82);

    // =========================================================================
    // 3. MODE 02 — PREMIUM WASH (Trickling water drops + wet rinse sheet ripple)
    // =========================================================================
    vec4 washDrop1 = vec4(0.0);
    vec4 washDrop2 = vec4(0.0);
    vec2 washWaveGrad = vec2(0.0);
    if (uWash > 0.01) {
      washDrop1 = evalSlidingWashLayer(vHoodXZ + vec2(0.4, 0.0), uTime, vec2(2.6, 1.05), 0.72);
      washDrop2 = evalSlidingWashLayer(vHoodXZ + vec2(1.9, 2.3), uTime * 0.78 + 1.4, vec2(4.4, 1.85), 0.65);

      // Subtle flowing translucent rinse sheet ripples gliding down the hood slope
      float w1 = valueNoise(vec2(vHoodXZ.x * 3.2, vHoodXZ.y * 2.2 - uTime * 0.65));
      float w2 = valueNoise(vec2(vHoodXZ.x * 3.2 + 0.05, vHoodXZ.y * 2.2 - uTime * 0.65));
      float w3 = valueNoise(vec2(vHoodXZ.x * 3.2, vHoodXZ.y * 2.2 - uTime * 0.65 + 0.05));
      washWaveGrad = vec2(w2 - w1, w3 - w1) * 1.45 * uWash * showcaseMask;
    }
    vec4 washCombined = washDrop1.z > washDrop2.z ? washDrop1 : washDrop2;
    washCombined *= uWash * showcaseMask;

    // =========================================================================
    // 4. MODE 03 — NANO CERAMIC COATING (3-scale crystal-clear hydrophobic pearls)
    // =========================================================================
    vec4 coatBead = vec4(0.0);
    if (uCoating > 0.01) {
      vec4 bMacro = evalHydrophobicBeadLayer(vHoodXZ, 2.35, 0.44, 0.11, 0.24, 0.16);
      vec4 bMid = evalHydrophobicBeadLayer(vHoodXZ + vec2(11.3, 4.7), 5.2, 0.56, 0.10, 0.22, 0.18);
      vec4 bMicro = evalHydrophobicBeadLayer(vHoodXZ + vec2(27.1, 19.4), 10.8, 0.52, 0.10, 0.20, 0.22);

      coatBead = bMacro;
      if (bMid.z > coatBead.z) coatBead = bMid;
      if (bMicro.z > coatBead.z) coatBead = bMicro;
      coatBead *= uCoating * showcaseMask;
    }

    // Combine optical water normal & masks (100% transparent refractive water physics)
    vec2 waterGrad = washCombined.xy + coatBead.xy + washWaveGrad;
    float waterMask = clamp(washCombined.z + coatBead.z, 0.0, 1.0);
    float waterRim = clamp(washCombined.w + coatBead.w, 0.0, 1.0);

    // =========================================================================
    // 5. COMPOSE FINAL CLEARCOAT NORMAL & ROUGHNESS
    // =========================================================================
    // PPF dramatically levels factory orange peel to dead-flat optical urethane!
    float peelWeight = mix(0.24, 0.03, ppfCovered) * mix(1.0, 0.35, uCoating);
    vec2 totalGrad = orangePeelGrad * peelWeight + ppfEdgeGrad + waterGrad;
    vec3 N_coat = normalize(N + T * totalGrad.x + B * totalGrad.y);

    // Reflected view vectors (basecoat vs perturbed clearcoat/water lens)
    vec3 R_base = reflect(-V, N);
    vec3 R_coat = reflect(-V, N_coat);
    float NoV = max(0.001, dot(N_coat, V));

    // Dynamic clearcoat roughness & studio color temperature per service
    float coatRough = 0.035;
    coatRough = mix(coatRough, 0.048, uWash);
    coatRough = mix(coatRough, 0.014, uCoating);
    coatRough = mix(coatRough, 0.016, ppfCovered);
    // Inside liquid water droplets, optical surface is pure specular glass
    coatRough = mix(coatRough, 0.008, waterMask);

    vec3 stripTint = vec3(0.96, 0.98, 1.0);
    stripTint = mix(stripTint, vec3(1.0, 0.96, 0.90), uDetailing * 0.7); // High-CRI warm studio white
    stripTint = mix(stripTint, vec3(0.86, 0.94, 1.0), uWash * 0.85);     // Crisp 6200K wash bay
    stripTint = mix(stripTint, vec3(0.98, 0.99, 1.0), uCoating);         // Pure ceramic mirror white

    float envBoost = 1.18 + uCoating * 0.42 + uWash * 0.14 + ppfCovered * 0.18;

    // Evaluate dual-layer automotive paint lighting
    vec3 envCoat = evalStudioEnv(R_coat, coatRough, lightShift, stripTint, envBoost);
    vec3 envBase = evalStudioEnv(R_base, 0.28, lightShift, stripTint, envBoost * 0.65);

    // Basecoat obsidian metallic pigment (#05070B)
    vec3 baseAlbedo = vec3(0.011, 0.014, 0.019);
    // Ceramic coating & PPF deepen black optical richness
    baseAlbedo *= (1.0 - uCoating * 0.26 - ppfCovered * 0.16);

    float fresnel = 0.045 + (1.0 - 0.045) * pow(1.0 - NoV, 5.0);
    vec3 color = baseAlbedo + envBase * (0.14 + flakeSparkle * 0.16) * (1.0 - fresnel);

    // Subtle SiO2 ceramic / urethane thin-film optical depth ONLY at steep grazing Fresnel
    vec3 thinFilm = vec3(0.75, 0.88, 1.0) * pow(1.0 - NoV, 4.0) * (uCoating * 0.18 + ppfCovered * 0.12);
    color += envCoat * (fresnel * 1.15 + 0.16) + thinFilm;

    // =========================================================================
    // 6. MODE 01 — DETAILING HIGH-CRI INSPECTION SPOTLIGHT & 50/50 SWIRL CORRECTION
    // =========================================================================
    if (uDetailing > 0.01) {
      // Smooth continuous Scangrip inspection light gliding across the hood
      float scanPhase = sin(uTime * 0.72) * 0.85 + uPointer.x * 0.45;
      vec2 spotCenter = vec2(0.42 + scanPhase, 0.05 + uPointer.y * 0.35);
      vec2 toSpot = vHoodXZ - spotCenter;
      float spotDist = length(toSpot);

      // Tight realistic circular high-CRI inspection lamp cone
      float spotCone = exp(-(spotDist * spotDist) / 0.36);

      // 50/50 Before/After correction line sweeping with the light:
      // Left of beam = uncorrected micro-swirl cobweb; Right of beam = mirror-corrected paint!
      float uncorrectedZone = smoothstep(0.18, -0.18, toSpot.x) * showcaseMask;

      // Physically inspired concentric spiderweb swirl reflection around light hotspot
      float angle = atan(toSpot.y, toSpot.x);
      float radialRings =
        sin(spotDist * 96.0 + sin(angle * 3.0) * 1.4) * 0.5 + 0.5;
      float radialRings2 =
        sin(spotDist * 165.0 - cos(angle * 5.0) * 1.2) * 0.5 + 0.5;
      // Micro-breaks along circular scratches so they look like real wash-mitt swirls, not solid circles
      float scratchBreak = valueNoise(vec2(angle * 7.0, spotDist * 14.0));
      float swirls =
        pow(radialRings, 7.0) * smoothstep(0.32, 0.78, scratchBreak) +
        pow(radialRings2, 9.0) * 0.65 * smoothstep(0.40, 0.82, 1.0 - scratchBreak);

      // Swirls ONLY catch harsh warm-white light inside the inspection spotlight!
      vec3 swirlLight = vec3(1.0, 0.96, 0.88) * swirls * spotCone * uncorrectedZone * 0.92;
      // Subtle matte swirl haze on the uncorrected side vs deep obsidian contrast on corrected side
      vec3 haze = vec3(0.055, 0.054, 0.058) * spotCone * uncorrectedZone;
      // Pure warm-white pinpoint LED hotspot reflection on the corrected side
      float mirrorHotspot = exp(-(spotDist * spotDist) / 0.032) * (1.0 - uncorrectedZone * 0.65);

      color += (swirlLight + haze + vec3(1.0, 0.97, 0.92) * mirrorHotspot * 0.85) * uDetailing;
    }

    // =========================================================================
    // 7. OPTICAL WATER DROPLET CAUSTICS, CONTACT SHADOW & SPECULAR SPARKLE
    // =========================================================================
    if (waterMask > 0.01) {
      // Realistic dark total-internal-reflection meniscus ring under droplet edge
      color *= mix(1.0, 0.32, waterRim * (0.65 + uCoating * 0.35));

      // Directional micro-caustic refraction glow on opposite side of droplet from overhead strip
      vec2 lightDir2D = normalize(vec2(-0.55 + uPointer.x * 0.35, -0.82));
      float caustic = max(0.0, dot(normalize(waterGrad + vec2(0.0001)), -lightDir2D));
      float causticArc = pow(caustic, 4.0) * waterRim * waterMask;

      // Razor-sharp pinpoint studio specular highlight on each water lens dome
      vec3 specDir = normalize(vec3(-0.35 + lightShift.x * 0.4, 0.86, -0.25 + lightShift.y * 0.3));
      vec3 H = normalize(specDir + V);
      float dropSpec = pow(max(0.0, dot(N_coat, H)), mix(90.0, 260.0, uCoating)) * waterMask;

      color += stripTint * (dropSpec * (2.6 + uCoating * 2.2) + causticArc * (0.28 + uCoating * 0.24));
    }

    // =========================================================================
    // 8. PPF OPTICAL BEVEL EDGE SPECULAR CATCH (Zero neon, pure realistic film edge)
    // =========================================================================
    if (uPpf > 0.01) {
      // Darken microscopic contact edge right alongside the 8-mil urethane cut
      color *= mix(1.0, 0.48, seamShadow * 0.72);

      // Subtle optical glass sheen across the film edge ONLY where studio light strikes it
      vec3 edgeLightDir = normalize(vec3(-0.3 + lightShift.x * 0.5, 0.85, 0.25));
      float edgeCatch = 0.25 + 0.75 * pow(max(0.0, dot(N_coat, normalize(edgeLightDir + V))), 10.0);
      color += vec3(0.88, 0.93, 1.0) * seamBand * edgeCatch * 0.62;
    }

    // Soft perimeter studio vignette so sculpted hood melts organically into #050505 canvas
    float edgeFadeX = smoothstep(2.7, 1.95, abs(vHoodXZ.x));
    float edgeFadeZ = smoothstep(1.9, 1.25, abs(vHoodXZ.y));
    float alpha = clamp(edgeFadeX * edgeFadeZ, 0.0, 1.0);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface AutomotiveOpticalMaterial {
  material: THREE.ShaderMaterial;
  uniforms: AutomotiveOpticalUniforms;
  dispose(): void;
}

export function createAutomotiveOpticalMaterial(): AutomotiveOpticalMaterial {
  const uniforms: AutomotiveOpticalUniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uSweep: { value: 0 },
    uDetailing: { value: 1 },
    uWash: { value: 0 },
    uCoating: { value: 0 },
    uPpf: { value: 0 },
    uPpfProgress: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
  });

  return {
    material,
    uniforms,
    dispose() {
      material.dispose();
    },
  };
}
