import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GalleryMaterialBundle } from './galleryMaterials';

export interface OrnateFrameHandle {
  group: THREE.Group;
  paintingMesh: THREE.Mesh;
  paintingMaterial: THREE.MeshBasicMaterial;
  setDimensions: (canvasW: number, canvasH: number) => void;
  setPaintingTexture: (texture: THREE.Texture | null) => void;
  setCanvasReveal: (opacity: number) => void;
  getCanvasWorldBounds: (outCenter: THREE.Vector3) => { width: number; height: number };
  dispose: () => void;
}

/**
 * 9-slice normalized coordinates for /assets/aistudio/1-____________d23ce54a.jpeg
 * (v is Three.js bottom-up texture space: 0 = bottom, 1 = top).
 * Inner bounds are calibrated strictly within the carved gilded frame perimeter
 * so zero pixels from the reference photo's inner canvas ever appear on the frame.
 */
const SLICE = {
  uMin: 0.008,
  uInL: 0.165,
  uCorL: 0.305,
  uCorR: 0.695,
  uInR: 0.834,
  uMax: 0.992,
  vMin: 0.008,
  vInB: 0.138,
  vCorB: 0.255,
  vCorT: 0.745,
  vInT: 0.861,
  vMax: 0.992,
};

function mapPiecewise(
  val: number,
  x0: number,
  x1: number,
  x2: number,
  u0: number,
  u1: number,
  u2: number
): number {
  if (val <= x1) {
    const t = Math.abs(x1 - x0) < 1e-6 ? 0 : (val - x0) / (x1 - x0);
    return THREE.MathUtils.lerp(u0, u1, THREE.MathUtils.clamp(t, 0, 1));
  }
  const t = Math.abs(x2 - x1) < 1e-6 ? 1 : (val - x1) / (x2 - x1);
  return THREE.MathUtils.lerp(u1, u2, THREE.MathUtils.clamp(t, 0, 1));
}

function mapLinearClamped(
  val: number,
  a0: number,
  a1: number,
  b0: number,
  b1: number
): number {
  const t = Math.abs(a1 - a0) < 1e-6 ? 0 : (val - a0) / (a1 - a0);
  return THREE.MathUtils.lerp(b0, b1, THREE.MathUtils.clamp(t, 0, 1));
}

/**
 * Symmetric Baroque cartouche contour along a center rail/stile (u in [-1, 1]).
 * Matches the reference frame silhouette: bold central shell crest, subtle flanking scroll lobes,
 * and graceful inward S-scroll waists before flaring into the corner medallions.
 */
function centerCrestOffset(u: number, crestAmp = 0.052): number {
  const a = Math.abs(u);
  const mainCrest = Math.exp(-a * a * 16.5) * crestAmp;
  const sideLobes = Math.exp(-Math.pow(a - 0.36, 2) * 28.0) * (crestAmp * 0.44);
  const waistDip = -Math.sin(Math.pow(a, 0.85) * Math.PI) * (crestAmp * 0.48);
  const endNeck = Math.cos(a * Math.PI * 0.5);
  return (mainCrest + sideLobes + waistDip) * (0.18 + 0.82 * endNeck);
}

/**
 * Generates corner contour points from the horizontal rail junction to the vertical stile junction
 * (parameter t in [0, 1]), producing a sculpted Rococo acanthus shoulder, pinched cove,
 * and rounded scalloped corner medallion matching the reference gilded frame.
 */
function buildCornerArcPoints(
  sx: number,
  sy: number,
  hw: number,
  hh: number,
  extX: number,
  extY: number,
  outW: number,
  outH: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const xStart = sx * (hw - extX);
  const xCorner = sx * outW;
  const yCorner = sy * outH;
  const yEnd = sy * (hh - extY);
  const cornerCut = 0.068;

  // Segment A: horizontal shoulder swelling outward with a delicate cove before the corner shell
  const segA = 10;
  for (let i = 1; i <= segA; i++) {
    const a = i / segA;
    const px = THREE.MathUtils.lerp(xStart, xCorner - sx * cornerCut, a);
    const swell = Math.sin(a * Math.PI) * 0.028 - Math.sin(a * Math.PI * 2.0) * 0.006;
    const py = sy * (outH + swell);
    pts.push([px, py]);
  }

  // Segment B: rounded scalloped Baroque corner ear with twin C-scroll lobes
  const segB = 14;
  for (let i = 1; i <= segB; i++) {
    const a = i / segB;
    const ang = a * Math.PI * 0.5;
    const lobe = 1.04 + 0.22 * Math.sin(a * Math.PI * 2.0) * Math.sin(a * Math.PI);
    const px = xCorner - sx * cornerCut * (1 - Math.sin(ang) * lobe);
    const py = yCorner - sy * cornerCut * (1 - Math.cos(ang) * lobe);
    pts.push([px, py]);
  }

  // Segment C: vertical shoulder sweeping down into the side stile junction
  const segC = 10;
  for (let i = 1; i <= segC; i++) {
    const a = i / segC;
    const py = THREE.MathUtils.lerp(yCorner - sy * cornerCut, yEnd, a);
    const swell = Math.sin(a * Math.PI) * 0.028 - Math.sin(a * Math.PI * 2.0) * 0.006;
    const px = sx * (outW + swell);
    pts.push([px, py]);
  }

  pts[pts.length - 1] = [xCorner, yEnd];
  return pts;
}

/**
 * Builds the 3D ornate vintage gilded carved Baroque frame as a single continuous beveled
 * ExtrudeGeometry with sculpted Rococo outer contours, tangent-space normal mapping & anisotropy.
 * The painting canvas sits flush inside the rabbet with slight edge tuck behind the frame lip
 * so there is zero gap from any angle.
 */
export function createOrnateFrame(materials: GalleryMaterialBundle): OrnateFrameHandle {
  const group = new THREE.Group();
  group.name = 'OrnateBaroqueMuseumFrame';

  // Exact-fidelity un-tonemapped painting surface preserving original brightness/saturation/clarity
  const paintingMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0,
  });

  const paintingGeo = new THREE.PlaneGeometry(1, 1);
  const paintingMesh = new THREE.Mesh(paintingGeo, paintingMaterial);
  // Seated directly behind the front frame rabbet lip (z = 0.094) for an airtight physical fit
  paintingMesh.position.z = 0.088;
  paintingMesh.layers.enable(1);
  group.add(paintingMesh);

  // Dark museum backing board flush behind the canvas inside the frame
  const backingMat = new THREE.MeshStandardMaterial({
    color: 0x181512,
    roughness: 0.94,
    metalness: 0.0,
  });
  const backingMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backingMat);
  backingMesh.position.z = 0.082;
  backingMesh.receiveShadow = true;
  group.add(backingMesh);

  const framePartsGroup = new THREE.Group();
  group.add(framePartsGroup);

  let currentW = 1.26;
  let currentH = 1.56;
  const disposableGeos: THREE.BufferGeometry[] = [];

  const clearFrameParts = () => {
    while (framePartsGroup.children.length > 0) {
      framePartsGroup.remove(framePartsGroup.children[0]);
    }
    while (disposableGeos.length > 0) {
      disposableGeos.pop()?.dispose();
    }
  };

  const bevelSize = 0.011;
  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize,
    bevelSegments: 6,
  };

  const applyPlanarUVs = (
    geo: THREE.BufferGeometry,
    mapUV: (x: number, y: number) => [number, number]
  ) => {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const [u, v] = mapUV(pos.getX(i), pos.getY(i));
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  };

  const rebuildFrameGeometry = (w: number, h: number) => {
    clearFrameParts();
    currentW = w;
    currentH = h;

    // Slight 0.024 tuck behind the frame's inner rabbet edge guarantees zero visible gap from any camera angle
    paintingMesh.scale.set(w + 0.024, h + 0.024, 1);
    backingMesh.scale.set(w + 0.04, h + 0.04, 1);

    const hw = w * 0.5;
    const hh = h * 0.5;
    // Offset shape inner hole outward by bevelSize so extruded bevel stops cleanly at ±hw, ±hh
    const inW = hw + bevelSize;
    const inH = hh + bevelSize;
    // Frame border width proportional to vintage Baroque museum frame
    const B = 0.285;
    const outW = hw + B - bevelSize;
    const outH = hh + B - bevelSize;
    const extX = Math.min(0.22, w * 0.31);
    const extY = Math.min(0.22, h * 0.31);
    const maxOutX = hw + B + 0.042;
    const maxOutY = hh + B + 0.044;

    const zBase = 0.022;
    const barSteps = 32;

    // Build unified CCW outer Baroque contour with zero internal seams
    const outerPts: Array<[number, number]> = [];

    // 1. Top center rail (right -> left)
    for (let i = 0; i <= barSteps; i++) {
      const s = 1 - i / barSteps;
      const x = THREE.MathUtils.lerp(-hw + extX, hw - extX, s);
      const y = outH + centerCrestOffset(s * 2 - 1, 0.052);
      outerPts.push([x, y]);
    }

    // 2. Top-Left corner (horizontal junction -> vertical junction, CCW)
    outerPts.push(...buildCornerArcPoints(-1, 1, hw, hh, extX, extY, outW, outH));

    // 3. Left center stile (top -> bottom)
    for (let i = 1; i <= barSteps; i++) {
      const s = 1 - i / barSteps;
      const y = THREE.MathUtils.lerp(-hh + extY, hh - extY, s);
      const x = -outW - centerCrestOffset(s * 2 - 1, 0.05);
      outerPts.push([x, y]);
    }

    // 4. Bottom-Left corner (vertical junction -> horizontal junction, reversed to stay CCW)
    const blArc = buildCornerArcPoints(-1, -1, hw, hh, extX, extY, outW, outH);
    for (let i = blArc.length - 2; i >= 0; i--) {
      outerPts.push(blArc[i]);
    }
    outerPts.push([-(hw - extX), -outH]);

    // 5. Bottom center rail (left -> right)
    for (let i = 1; i <= barSteps; i++) {
      const s = i / barSteps;
      const x = THREE.MathUtils.lerp(-hw + extX, hw - extX, s);
      const y = -outH - centerCrestOffset(s * 2 - 1, 0.052);
      outerPts.push([x, y]);
    }

    // 6. Bottom-Right corner (horizontal junction -> vertical junction, CCW)
    outerPts.push(...buildCornerArcPoints(1, -1, hw, hh, extX, extY, outW, outH));

    // 7. Right center stile (bottom -> top)
    for (let i = 1; i <= barSteps; i++) {
      const s = i / barSteps;
      const y = THREE.MathUtils.lerp(-hh + extY, hh - extY, s);
      const x = outW + centerCrestOffset(s * 2 - 1, 0.05);
      outerPts.push([x, y]);
    }

    // 8. Top-Right corner (vertical junction -> horizontal junction, reversed to stay CCW)
    const trArc = buildCornerArcPoints(1, 1, hw, hh, extX, extY, outW, outH);
    for (let i = trArc.length - 2; i >= 0; i--) {
      outerPts.push(trArc[i]);
    }

    const frameShape = new THREE.Shape();
    frameShape.moveTo(outerPts[0][0], outerPts[0][1]);
    for (let i = 1; i < outerPts.length; i++) {
      frameShape.lineTo(outerPts[i][0], outerPts[i][1]);
    }
    frameShape.closePath();

    // Inner rectangular opening hole (CW winding for ExtrudeGeometry hole)
    const innerHole = new THREE.Path();
    innerHole.moveTo(-inW, -inH);
    innerHole.lineTo(-inW, inH);
    innerHole.lineTo(inW, inH);
    innerHole.lineTo(inW, -inH);
    innerHole.closePath();
    frameShape.holes.push(innerHole);

    const rawGeo = new THREE.ExtrudeGeometry(frameShape, extrudeOpts);
    applyPlanarUVs(rawGeo, (x, y) => {
      let u: number;
      if (x <= -hw + extX) {
        u = mapPiecewise(x, -maxOutX, -hw, -hw + extX, SLICE.uMin, SLICE.uInL, SLICE.uCorL);
      } else if (x >= hw - extX) {
        u = mapPiecewise(x, hw - extX, hw, maxOutX, SLICE.uCorR, SLICE.uInR, SLICE.uMax);
      } else {
        u = mapLinearClamped(x, -hw + extX, hw - extX, SLICE.uCorL, SLICE.uCorR);
      }

      let v: number;
      if (y <= -hh + extY) {
        v = mapPiecewise(y, -maxOutY, -hh, -hh + extY, SLICE.vMin, SLICE.vInB, SLICE.vCorB);
      } else if (y >= hh - extY) {
        v = mapPiecewise(y, hh - extY, hh, maxOutY, SLICE.vCorT, SLICE.vInT, SLICE.vMax);
      } else {
        v = mapLinearClamped(y, -hh + extY, hh - extY, SLICE.vCorB, SLICE.vCorT);
      }

      // Clamp inner rabbet bevel vertices strictly outside the photo's inner canvas region
      if (Math.abs(y) < hh - 0.002) {
        if (x < 0) u = Math.min(u, SLICE.uInL);
        else u = Math.max(u, SLICE.uInR);
      }
      if (Math.abs(x) < hw - 0.002) {
        if (y < 0) v = Math.min(v, SLICE.vInB);
        else v = Math.max(v, SLICE.vInT);
      }
      return [u, v];
    });

    // Index vertices so BufferGeometry.computeTangents() builds smooth tangent vectors for normalMap + anisotropy
    const geo = mergeVertices(rawGeo, 1e-4);
    rawGeo.dispose();
    geo.computeTangents();
    disposableGeos.push(geo);

    const frameMesh = new THREE.Mesh(geo, materials.baroqueFrameMaterial);
    frameMesh.position.z = zBase;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    framePartsGroup.add(frameMesh);
  };

  rebuildFrameGeometry(currentW, currentH);

  return {
    group,
    paintingMesh,
    paintingMaterial,
    setDimensions: (canvasW: number, canvasH: number) => {
      if (Math.abs(canvasW - currentW) > 0.005 || Math.abs(canvasH - currentH) > 0.005) {
        rebuildFrameGeometry(canvasW, canvasH);
      }
    },
    setPaintingTexture: (texture: THREE.Texture | null) => {
      paintingMaterial.map = texture;
      paintingMaterial.needsUpdate = true;
    },
    setCanvasReveal: (opacity: number) => {
      paintingMaterial.opacity = THREE.MathUtils.clamp(opacity, 0, 1);
    },
    getCanvasWorldBounds: (outCenter: THREE.Vector3) => {
      paintingMesh.getWorldPosition(outCenter);
      return { width: currentW, height: currentH };
    },
    dispose: () => {
      clearFrameParts();
      paintingGeo.dispose();
      paintingMaterial.dispose();
      backingMesh.geometry.dispose();
      backingMat.dispose();
    },
  };
}
