import * as THREE from 'three';
import { PARTICLE_COUNT, type PreparedArtwork } from '../utils/artworkRenderer';

export interface WorldRect {
  center: THREE.Vector3;
  width: number;
  height: number;
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aSrcPos;
  attribute vec3 aDstPos;
  attribute vec3 aColor;
  attribute vec4 aMeta; // x: edgeFactor (0=edge,1=center), y: detailRank (0=coarse,1=fine), z: seed, w: luminance

  uniform float uDissolve;
  uniform float uFlight;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uDirection; // 1.0 = thumb->stage, -1.0 = stage->thumb
  uniform vec3 uClusterCenter;
  uniform float uOpacity;
  uniform float uBloomPulse;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vDensityGlow;
  varying float vSphereShade;
  varying float vBloomPulse;

  float easeInOutCubic(float t) {
    return t < 0.5
      ? 4.0 * t * t * t
      : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
  }

  float easeInOutQuint(float t) {
    return t < 0.5
      ? 16.0 * t * t * t * t * t
      : 1.0 - pow(-2.0 * t + 2.0, 5.0) * 0.5;
  }

  void main() {
    float edgeFactor = aMeta.x;
    float detailRank = aMeta.y;
    float seed = aMeta.z;
    float lum = aMeta.w;

    // 1. Emergence & Condensation: pixels lift organically off the original image
    //    and compress tightly into a small, dense, 3D spherical particle cluster.
    float liftStart = (1.0 - edgeFactor) * 0.16 + seed * 0.22;
    float liftRaw = clamp((uDissolve - liftStart) / 0.62, 0.0, 1.0);
    float lift = easeInOutCubic(liftRaw);

    // Compact 3D volumetric sphere with multi-axis orbital swirling
    float angleA = seed * 81.6814 + uTime * (1.55 + detailRank * 0.85);
    float cosPhi = 1.0 - 2.0 * fract(seed * 11.37 + edgeFactor * 0.53);
    float sinPhi = sqrt(max(0.0, 1.0 - cosPhi * cosPhi));
    float radius = pow(fract(seed * 23.19 + detailRank * 0.41), 0.72) * 0.064;

    vec3 rawSphere = vec3(
      sinPhi * cos(angleA),
      cosPhi,
      sinPhi * sin(angleA)
    );

    // Tilt orbital plane so particles visibly sweep front-to-back in 3D space
    float tilt = 0.55 + fract(seed * 7.13) * 0.45;
    float cT = cos(tilt);
    float sT = sin(tilt);
    vec3 tiltedSphere = vec3(
      rawSphere.x,
      rawSphere.y * cT - rawSphere.z * sT,
      rawSphere.y * sT + rawSphere.z * cT
    );

    vec3 clusterOffset = tiltedSphere * radius;
    vec3 sphereNormal = normalize(tiltedSphere + vec3(0.0001));
    float lightDot = dot(sphereNormal, normalize(vec3(0.32, 0.58, 0.75)));
    float depthCue = clamp(tiltedSphere.z, -1.0, 1.0);

    // Subtle forward pop as pixels detach from the canvas surface before condensing
    float detachArc = sin(lift * 3.14159265) * 0.16;
    vec3 condensedPos = mix(aSrcPos, uClusterCenter + clusterOffset, lift)
      + vec3(0.0, 0.0, detachArc);

    // 2. Unfolding & Precise Alignment:
    //    Dense particle cluster expands outward and arranges by target shape, contours, and color.
    float arriveDelay = detailRank * 0.28;
    float localFlight = clamp((uFlight - arriveDelay) / (1.0 - arriveDelay), 0.0, 1.0);
    float unfold = easeInOutQuint(localFlight);

    // Ceremonial outward burst impulse right as the orb opens toward the canvas
    vec3 burstImpulse = sphereNormal * (uBloomPulse * (0.045 + 0.075 * seed) * (1.0 - unfold));
    float unfoldArc = sin(unfold * 3.14159265) * (0.28 + 0.12 * (1.0 - detailRank));
    vec3 pos = mix(condensedPos, aDstPos, unfold) + burstImpulse + vec3(0.0, 0.0, unfoldArc);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Particle size shrinks sharply as pixels compress into the tight 3D sphere, with front/back depth scaling
    float clusterDensity = lift * (1.0 - unfold);
    float depthSizeFactor = mix(1.0, 1.0 + depthCue * 0.24, clusterDensity);
    float emergingSize = mix(4.2, 1.55, lift) * depthSizeFactor;
    float settledSize = mix(4.0, 2.8, detailRank);
    float baseSize = mix(emergingSize, settledSize, unfold) * (1.0 + uBloomPulse * 0.42);

    gl_PointSize = clamp(baseSize * uPixelRatio * (4.4 / max(1.0, -mvPosition.z)), 1.05, 20.0);

    // Preserve original pixel color; add 3D spherical lighting chiaroscuro & inner density glow
    vColor = aColor;
    vDensityGlow = clusterDensity * (0.48 + 0.52 * lum);
    vSphereShade = mix(1.0, 0.86 + 0.36 * lightDot, clusterDensity);
    vBloomPulse = uBloomPulse * (0.65 + 0.35 * lum);

    float visibility = max(smoothstep(0.0, 0.08, uDissolve), step(0.001, uFlight));
    vAlpha = visibility * uOpacity * mix(0.90, 0.99, clusterDensity);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDensityGlow;
  varying float vSphereShade;
  varying float vBloomPulse;

  void main() {
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;

    float core = exp(-r2 * 3.2);
    vec3 warmSpark = vec3(1.0, 0.91, 0.70);
    vec3 pulseGold = vec3(1.0, 0.95, 0.82);
    // Keep true pixel color while adding 3D spherical lighting, dense orb glow, and transient burst shimmer
    vec3 shaded = vColor * vSphereShade * (1.0 + vDensityGlow * 0.68 + vBloomPulse * 0.35)
      + warmSpark * (vDensityGlow * 0.26 * core)
      + pulseGold * (vBloomPulse * 0.52 * core);
    vec3 srgbCol = pow(max(shaded, vec3(0.0)), vec3(1.0 / 2.2));

    float alpha = clamp(core * vAlpha * (1.0 + vBloomPulse * 0.18), 0.0, 1.0);
    gl_FragColor = vec4(srgbCol, alpha);
  }
`;

const BLOOM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLOOM_FRAGMENT_SHADER = /* glsl */ `
  uniform float uBloomPulse;
  uniform float uBloomProgress;
  varying vec2 vUv;

  float easeOutCubic(float t) {
    float inv = 1.0 - clamp(t, 0.0, 1.0);
    return 1.0 - inv * inv * inv;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float edgeMask = smoothstep(1.0, 0.68, r);

    // Multi-layered radial museum light bloom
    float coreGlow = exp(-r * r * 14.0);
    float softAura = exp(-r * r * 3.8) * 0.52;

    // Expanding subtle ceremonial wave ring synced with particles opening outward
    float easedProg = easeOutCubic(uBloomProgress);
    float ringRadius = mix(0.06, 0.68, easedProg);
    float ringWidth = mix(0.055, 0.135, uBloomProgress);
    float ringFade = 1.0 - smoothstep(0.45, 1.0, uBloomProgress);
    float haloRing = exp(-pow((r - ringRadius) / ringWidth, 2.0)) * ringFade * 0.34;

    // Delicate anamorphic optical flare cross
    float rayH = exp(-abs(p.y) * 14.0) * exp(-r * 2.5) * 0.16;
    float rayV = exp(-abs(p.x) * 16.0) * exp(-r * 2.9) * 0.12;

    vec3 warmCore = vec3(1.0, 0.97, 0.89);
    vec3 warmAmber = vec3(1.0, 0.85, 0.54);
    vec3 col = mix(warmAmber, warmCore, clamp(coreGlow * 1.2 + haloRing * 0.5, 0.0, 1.0));

    float intensity = (coreGlow * 0.78 + softAura + haloRing + rayH + rayV) * edgeMask * uBloomPulse;
    gl_FragColor = vec4(col * intensity, intensity);
  }
`;

export interface PaintingParticleSystem {
  points: THREE.Points;
  bloomMesh: THREE.Mesh;
  configureTransition: (
    artwork: PreparedArtwork,
    srcRect: WorldRect,
    dstRect: WorldRect,
    direction: 1 | -1
  ) => void;
  updateRects: (srcRect: WorldRect, dstRect: WorldRect) => void;
  setUniforms: (params: {
    dissolve: number;
    flight: number;
    time: number;
    opacity: number;
    clusterCenter: THREE.Vector3;
    bloomPulse?: number;
    bloomProgress?: number;
    bloomCenter?: THREE.Vector3;
  }) => void;
  dispose: () => void;
}

export function createPaintingParticleSystem(pixelRatio: number): PaintingParticleSystem {
  const geometry = new THREE.BufferGeometry();

  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const srcPos = new Float32Array(PARTICLE_COUNT * 3);
  const dstPos = new Float32Array(PARTICLE_COUNT * 3);
  const colors = new Float32Array(PARTICLE_COUNT * 3);
  const meta = new Float32Array(PARTICLE_COUNT * 4);

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSrcPos', new THREE.BufferAttribute(srcPos, 3));
  geometry.setAttribute('aDstPos', new THREE.BufferAttribute(dstPos, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDissolve: { value: 0 },
      uFlight: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uDirection: { value: 1 },
      uClusterCenter: { value: new THREE.Vector3(0, 0.4, 1.05) },
      uOpacity: { value: 1 },
      uBloomPulse: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 20;

  // Additive radial bloom halo mesh triggered transiently as particles unfurl into the painting
  const bloomGeometry = new THREE.PlaneGeometry(1.6, 1.6);
  const bloomMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uBloomPulse: { value: 0 },
      uBloomProgress: { value: 0 },
    },
    vertexShader: BLOOM_VERTEX_SHADER,
    fragmentShader: BLOOM_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const bloomMesh = new THREE.Mesh(bloomGeometry, bloomMaterial);
  bloomMesh.frustumCulled = false;
  bloomMesh.visible = false;
  bloomMesh.renderOrder = 21;

  let activeArtwork: PreparedArtwork | null = null;

  const writePositions = (artwork: PreparedArtwork, srcRect: WorldRect, dstRect: WorldRect) => {
    const uvs = artwork.particleUVs;
    const srcAttr = geometry.getAttribute('aSrcPos') as THREE.BufferAttribute;
    const dstAttr = geometry.getAttribute('aDstPos') as THREE.BufferAttribute;
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;

    const srcArr = srcAttr.array as Float32Array;
    const dstArr = dstAttr.array as Float32Array;
    const posArr = posAttr.array as Float32Array;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const u = uvs[i * 2];
      const v = uvs[i * 2 + 1];

      const sx = srcRect.center.x + u * srcRect.width;
      const sy = srcRect.center.y + v * srcRect.height;
      const sz = srcRect.center.z;

      const dx = dstRect.center.x + u * dstRect.width;
      const dy = dstRect.center.y + v * dstRect.height;
      const dz = dstRect.center.z;

      const i3 = i * 3;
      srcArr[i3] = sx;
      srcArr[i3 + 1] = sy;
      srcArr[i3 + 2] = sz;

      dstArr[i3] = dx;
      dstArr[i3 + 1] = dy;
      dstArr[i3 + 2] = dz;

      posArr[i3] = sx;
      posArr[i3 + 1] = sy;
      posArr[i3 + 2] = sz;
    }

    srcAttr.needsUpdate = true;
    dstAttr.needsUpdate = true;
    posAttr.needsUpdate = true;
  };

  return {
    points,
    bloomMesh,
    configureTransition: (artwork, srcRect, dstRect, direction) => {
      activeArtwork = artwork;
      material.uniforms.uDirection.value = direction;

      const colAttr = geometry.getAttribute('aColor') as THREE.BufferAttribute;
      (colAttr.array as Float32Array).set(artwork.particleColors);
      colAttr.needsUpdate = true;

      const metaAttr = geometry.getAttribute('aMeta') as THREE.BufferAttribute;
      (metaAttr.array as Float32Array).set(artwork.particleMeta);
      metaAttr.needsUpdate = true;

      writePositions(artwork, srcRect, dstRect);
      points.visible = true;
    },
    updateRects: (srcRect, dstRect) => {
      if (!activeArtwork) return;
      writePositions(activeArtwork, srcRect, dstRect);
    },
    setUniforms: ({
      dissolve,
      flight,
      time,
      opacity,
      clusterCenter,
      bloomPulse = 0,
      bloomProgress = 0,
      bloomCenter,
    }) => {
      material.uniforms.uDissolve.value = dissolve;
      material.uniforms.uFlight.value = flight;
      material.uniforms.uTime.value = time;
      material.uniforms.uOpacity.value = opacity;
      material.uniforms.uClusterCenter.value.copy(clusterCenter);
      material.uniforms.uBloomPulse.value = bloomPulse;
      points.visible = opacity > 0.005 && (dissolve > 0.005 || flight > 0.005);

      bloomMaterial.uniforms.uBloomPulse.value = bloomPulse;
      bloomMaterial.uniforms.uBloomProgress.value = bloomProgress;
      bloomMesh.position.copy(bloomCenter ?? clusterCenter);
      bloomMesh.scale.setScalar(0.58 + bloomProgress * 1.18);
      bloomMesh.visible = bloomPulse > 0.004 && opacity > 0.005;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
      bloomGeometry.dispose();
      bloomMaterial.dispose();
    },
  };
}
