import * as THREE from 'three';

export interface GalleryMaterialBundle {
  wallMaterial: THREE.MeshStandardMaterial;
  goldOuterMaterial: THREE.MeshPhysicalMaterial;
  goldCarvedMaterial: THREE.MeshPhysicalMaterial;
  baroqueFrameMaterial: THREE.MeshPhysicalMaterial;
  bronzeFilletMaterial: THREE.MeshStandardMaterial;
  linenMatMaterial: THREE.MeshStandardMaterial;
  dadoTrimMaterial: THREE.MeshStandardMaterial;
  floorMaterial: THREE.MeshStandardMaterial;
  brassFixtureMaterial: THREE.MeshStandardMaterial;
  canvasBumpTexture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a subtle matte limewash cerulean-blue gallery wall albedo + bump pair.
 */
function createCeruleanPlasterTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Soft, desaturated museum cerulean blue base (#627E96)
  cCtx.fillStyle = '#627E96';
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let s = 4201;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Gentle cloudy limewash tonal clouds
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 30 + rand() * 85;
    const g = cCtx.createRadialGradient(x, y, 2, x, y, r);
    const light = rand() > 0.5;
    g.addColorStop(0, light ? 'rgba(118, 146, 170, 0.065)' : 'rgba(72, 97, 118, 0.065)');
    g.addColorStop(1, 'rgba(98, 126, 150, 0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const bg = bCtx.createRadialGradient(x, y, 2, x, y, r * 0.7);
    bg.addColorStop(0, light ? 'rgba(155,155,155,0.08)' : 'rgba(100,100,100,0.08)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral grain
  const imgData = cCtx.getImageData(0, 0, size, size);
  const bumpData = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const n = (rand() - 0.5) * 6;
    imgData.data[i] = Math.min(255, Math.max(0, imgData.data[i] + n));
    imgData.data[i + 1] = Math.min(255, Math.max(0, imgData.data[i + 1] + n));
    imgData.data[i + 2] = Math.min(255, Math.max(0, imgData.data[i + 2] + n));
    const bn = (rand() - 0.5) * 18;
    const bv = Math.min(255, Math.max(0, bumpData.data[i] + bn));
    bumpData.data[i] = bv;
    bumpData.data[i + 1] = bv;
    bumpData.data[i + 2] = bv;
  }
  cCtx.putImageData(imgData, 0, 0);
  bCtx.putImageData(bumpData, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);

  return { map, bumpMap };
}

/**
 * Generates ornate baroque acanthus & beaded relief bump + roughness maps for the gold frame.
 */
function createCarvedGoldTextures(): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  colorMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 128;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const cCtx = colCanvas.getContext('2d')!;

  // Base recessed antique gold tone
  bCtx.fillStyle = '#484848';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#888888'; // ~0.53 roughness in recesses
  rCtx.fillRect(0, 0, w, h);

  cCtx.fillStyle = '#B88E3D';
  cCtx.fillRect(0, 0, w, h);

  // Longitudinal fluted grooves & ridges
  const bands = [
    { y: 12, h: 10, val: '#C8C8C8', rough: '#424242', col: '#DFBC64' },
    { y: 26, h: 6, val: '#303030', rough: '#989898', col: '#8D6725' },
    { y: 94, h: 8, val: '#D4D4D4', rough: '#3E3E3E', col: '#E3C36E' },
    { y: 108, h: 10, val: '#B0B0B0', rough: '#4C4C4C', col: '#D4AF56' },
  ];
  for (const band of bands) {
    bCtx.fillStyle = band.val;
    bCtx.fillRect(0, band.y, w, band.h);
    rCtx.fillStyle = band.rough;
    rCtx.fillRect(0, band.y, w, band.h);
    cCtx.fillStyle = band.col;
    cCtx.fillRect(0, band.y, w, band.h);
  }

  // Carved repeating Baroque acanthus scrolls & floral leaves along center band
  const motifs = 8;
  const step = w / motifs;
  for (let i = 0; i < motifs; i++) {
    const cx = i * step + step * 0.5;
    const cy = 60;

    // Raised S-scroll acanthus leaves
    for (const dir of [-1, 1]) {
      bCtx.save();
      bCtx.translate(cx, cy);
      bCtx.scale(dir, 1);
      const grad = bCtx.createRadialGradient(12, -4, 2, 12, -4, 26);
      grad.addColorStop(0, '#F5F5F5');
      grad.addColorStop(0.65, '#B8B8B8');
      grad.addColorStop(1, 'rgba(90,90,90,0)');
      bCtx.fillStyle = grad;
      bCtx.beginPath();
      bCtx.ellipse(14, -6, 22, 11, 0.35, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.beginPath();
      bCtx.ellipse(16, 10, 18, 9, -0.4, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();

      rCtx.save();
      rCtx.translate(cx, cy);
      rCtx.scale(dir, 1);
      rCtx.fillStyle = '#383838'; // Burnished bright gold highlights on raised carvings
      rCtx.beginPath();
      rCtx.ellipse(14, -6, 18, 8, 0.35, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();

      cCtx.save();
      cCtx.translate(cx, cy);
      cCtx.scale(dir, 1);
      cCtx.fillStyle = '#E8CA74';
      cCtx.beginPath();
      cCtx.ellipse(14, -6, 18, 8, 0.35, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();
    }

    // Center cabochon pearl boss
    bCtx.fillStyle = '#FFFFFF';
    bCtx.beginPath();
    bCtx.arc(cx, cy, 8, 0, Math.PI * 2);
    bCtx.fill();
    rCtx.fillStyle = '#2E2E2E';
    rCtx.beginPath();
    rCtx.arc(cx, cy, 8, 0, Math.PI * 2);
    rCtx.fill();
    cCtx.fillStyle = '#F2D98A';
    cCtx.beginPath();
    cCtx.arc(cx, cy, 8, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Fine beaded pearl fillet along inner lip
  for (let x = 6; x < w; x += 12) {
    bCtx.fillStyle = '#EAEAEA';
    bCtx.beginPath();
    bCtx.arc(x, 118, 3.6, 0, Math.PI * 2);
    bCtx.fill();
    cCtx.fillStyle = '#ECD182';
    cCtx.beginPath();
    cCtx.arc(x, 118, 3.6, 0, Math.PI * 2);
    cCtx.fill();
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3, 1);
    return tex;
  };

  return {
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
    colorMap: configure(colCanvas, true),
  };
}

/**
 * Generates woven oil-canvas linen texture for subtle raking-light impasto relief.
 */
function createCanvasWeaveBump(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(205, 205, 205, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

/**
 * Generates warm French herringbone oak floor texture.
 */
function createOakFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5B4532';
  ctx.fillRect(0, 0, size, size);

  let s = 8191;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const plankW = 64;
  const plankH = 128;
  for (let y = 0; y < size; y += plankH) {
    for (let x = 0; x < size; x += plankW) {
      const tone = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${88 + tone}, ${66 + Math.floor(tone * 0.7)}, ${47 + Math.floor(tone * 0.5)})`;
      ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);
      ctx.strokeStyle = 'rgba(35, 24, 15, 0.45)';
      ctx.strokeRect(x, y, plankW, plankH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export function createGalleryMaterials(maxAnisotropy: number): GalleryMaterialBundle {
  const plaster = createCeruleanPlasterTextures();
  plaster.map.anisotropy = maxAnisotropy;

  const wallMaterial = new THREE.MeshStandardMaterial({
    map: plaster.map,
    bumpMap: plaster.bumpMap,
    bumpScale: 0.018,
    roughness: 0.92,
    metalness: 0.0,
  });

  const goldMaps = createCarvedGoldTextures();
  goldMaps.colorMap.anisotropy = maxAnisotropy;

  const goldOuterMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D9B35C'),
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.25,
    clearcoatRoughness: 0.3,
    bumpMap: goldMaps.bumpMap,
    bumpScale: 0.012,
  });

  const goldCarvedMaterial = new THREE.MeshPhysicalMaterial({
    map: goldMaps.colorMap,
    bumpMap: goldMaps.bumpMap,
    bumpScale: 0.048,
    roughnessMap: goldMaps.roughnessMap,
    metalness: 0.92,
    roughness: 0.55,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
  });

  const baroqueFrameMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#FFFAEE'),
    map: goldMaps.colorMap,
    bumpMap: goldMaps.bumpMap,
    bumpScale: 0.028,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: goldMaps.roughnessMap,
    metalness: 0.96,
    roughness: 0.84,
    anisotropy: 0.74,
    anisotropyRotation: 0.38,
    clearcoat: 0.36,
    clearcoatRoughness: 0.19,
    ior: 1.9,
    envMapIntensity: 1.58,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#FFEAC0'),
  });

  baroqueFrameMaterial.customProgramCacheKey = () => 'baroque-fresnel-rim-v2';
  baroqueFrameMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float baroqueNdotV = clamp(abs(dot(normalize(geometryNormal), normalize(geometryViewDir))), 0.0, 1.0);
      float baroqueFresnel = pow(1.0 - baroqueNdotV, 3.0);
      float baroqueTopBias = 0.45 + 0.55 * clamp(geometryNormal.y * 0.8 + 0.35, 0.0, 1.0);
      outgoingLight += vec3(1.0, 0.88, 0.56) * baroqueFresnel * 0.19 * baroqueTopBias * (0.35 + 0.65 * metalnessFactor);
      #include <opaque_fragment>
      `
    );
  };

  // Load high-resolution vintage Baroque carved gilded frame photo and derive PBR relief + Sobel normal maps
  let baroqueColorTex: THREE.CanvasTexture | null = null;
  let baroqueBumpTex: THREE.CanvasTexture | null = null;
  let baroqueNormalTex: THREE.CanvasTexture | null = null;
  let baroqueRoughTex: THREE.CanvasTexture | null = null;
  let baroqueMetalTex: THREE.CanvasTexture | null = null;
  let disposed = false;

  const frameImg = new Image();
  frameImg.crossOrigin = 'anonymous';
  frameImg.onload = () => {
    if (disposed) return;
    const fw = frameImg.naturalWidth || 928;
    const fh = frameImg.naturalHeight || 1152;

    const cCanvas = document.createElement('canvas');
    cCanvas.width = fw;
    cCanvas.height = fh;
    const cCtx = cCanvas.getContext('2d', { willReadFrequently: true })!;
    cCtx.drawImage(frameImg, 0, 0, fw, fh);

    const bCanvas = document.createElement('canvas');
    bCanvas.width = fw;
    bCanvas.height = fh;
    const bCtx = bCanvas.getContext('2d')!;

    const nCanvas = document.createElement('canvas');
    nCanvas.width = fw;
    nCanvas.height = fh;
    const nCtx = nCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = fw;
    rCanvas.height = fh;
    const rCtx = rCanvas.getContext('2d')!;

    const mCanvas = document.createElement('canvas');
    mCanvas.width = fw;
    mCanvas.height = fh;
    const mCtx = mCanvas.getContext('2d')!;

    const src = cCtx.getImageData(0, 0, fw, fh);
    const bumpImg = bCtx.createImageData(fw, fh);
    const normalImg = nCtx.createImageData(fw, fh);
    const roughImg = rCtx.createImageData(fw, fh);
    const metalImg = mCtx.createImageData(fw, fh);
    const heightBuf = new Float32Array(fw * fh);

    for (let y = 0; y < fh; y++) {
      const nyNorm = y / fh;
      const nearVertBorder = nyNorm < 0.065 || nyNorm > 0.935;
      for (let x = 0; x < fw; x++) {
        const i = (y * fw + x) * 4;
        const r = src.data[i];
        const g = src.data[i + 1];
        const b = src.data[i + 2];

        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const lum = r * 0.299 + g * 0.587 + b * 0.114;

        // Clean any neutral wall-background pixels on the sculpted outer edge to warm antique bronze
        const nxNorm = x / fw;
        const nearHorizBorder = nxNorm < 0.065 || nxNorm > 0.935;
        let effectiveLum = lum;
        if ((nearHorizBorder || nearVertBorder) && sat < 0.14 && lum > 132) {
          src.data[i] = 84;
          src.data[i + 1] = 62;
          src.data[i + 2] = 28;
          effectiveLum = 65;
        }

        const heightVal = Math.min(255, Math.max(0, (effectiveLum - 36) * 1.48));
        heightBuf[y * fw + x] = heightVal / 255;

        bumpImg.data[i] = heightVal;
        bumpImg.data[i + 1] = heightVal;
        bumpImg.data[i + 2] = heightVal;
        bumpImg.data[i + 3] = 255;

        // Burnished gold peaks reach glossy specular (~0.17), antique recesses stay velvety matte (~0.89)
        const roughVal = Math.min(228, Math.max(44, 240 - heightVal * 0.77));
        roughImg.data[i] = roughVal;
        roughImg.data[i + 1] = roughVal;
        roughImg.data[i + 2] = roughVal;
        roughImg.data[i + 3] = 255;

        // Raised 24k gold leaf ridges hit high metalness (~0.90-0.98), crevices drop to antique bronze (~0.38)
        const metalVal = Math.min(250, Math.max(96, 96 + heightVal * 0.6));
        metalImg.data[i] = metalVal;
        metalImg.data[i + 1] = metalVal;
        metalImg.data[i + 2] = metalVal;
        metalImg.data[i + 3] = 255;
      }
    }

    // Derive tangent-space Sobel normal map from carved relief heightfield for crisp 3D micro-sculpting
    const hAt = (px: number, py: number) => {
      const cx = Math.min(fw - 1, Math.max(0, px));
      const cy = Math.min(fh - 1, Math.max(0, py));
      return heightBuf[cy * fw + cx];
    };
    const normalStrength = 2.4;
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const tl = hAt(x - 1, y - 1);
        const tc = hAt(x, y - 1);
        const tr = hAt(x + 1, y - 1);
        const ml = hAt(x - 1, y);
        const mr = hAt(x + 1, y);
        const bl = hAt(x - 1, y + 1);
        const bc = hAt(x, y + 1);
        const br = hAt(x + 1, y + 1);

        const dx = tr + 2 * mr + br - (tl + 2 * ml + bl);
        const dy = bl + 2 * bc + br - (tl + 2 * tc + tr);
        let nx = -dx * normalStrength;
        let ny = dy * normalStrength;
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const i = (y * fw + x) * 4;
        normalImg.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
        normalImg.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        normalImg.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        normalImg.data[i + 3] = 255;
      }
    }

    cCtx.putImageData(src, 0, 0);
    bCtx.putImageData(bumpImg, 0, 0);
    nCtx.putImageData(normalImg, 0, 0);
    rCtx.putImageData(roughImg, 0, 0);
    mCtx.putImageData(metalImg, 0, 0);

    baroqueColorTex = new THREE.CanvasTexture(cCanvas);
    baroqueColorTex.colorSpace = THREE.SRGBColorSpace;
    baroqueColorTex.anisotropy = maxAnisotropy;
    baroqueColorTex.wrapS = THREE.ClampToEdgeWrapping;
    baroqueColorTex.wrapT = THREE.ClampToEdgeWrapping;

    baroqueBumpTex = new THREE.CanvasTexture(bCanvas);
    baroqueBumpTex.anisotropy = maxAnisotropy;
    baroqueBumpTex.wrapS = THREE.ClampToEdgeWrapping;
    baroqueBumpTex.wrapT = THREE.ClampToEdgeWrapping;

    baroqueNormalTex = new THREE.CanvasTexture(nCanvas);
    baroqueNormalTex.anisotropy = maxAnisotropy;
    baroqueNormalTex.wrapS = THREE.ClampToEdgeWrapping;
    baroqueNormalTex.wrapT = THREE.ClampToEdgeWrapping;

    baroqueRoughTex = new THREE.CanvasTexture(rCanvas);
    baroqueRoughTex.anisotropy = maxAnisotropy;
    baroqueRoughTex.wrapS = THREE.ClampToEdgeWrapping;
    baroqueRoughTex.wrapT = THREE.ClampToEdgeWrapping;

    baroqueMetalTex = new THREE.CanvasTexture(mCanvas);
    baroqueMetalTex.anisotropy = maxAnisotropy;
    baroqueMetalTex.wrapS = THREE.ClampToEdgeWrapping;
    baroqueMetalTex.wrapT = THREE.ClampToEdgeWrapping;

    baroqueFrameMaterial.map = baroqueColorTex;
    baroqueFrameMaterial.bumpMap = baroqueBumpTex;
    baroqueFrameMaterial.normalMap = baroqueNormalTex;
    baroqueFrameMaterial.roughnessMap = baroqueRoughTex;
    baroqueFrameMaterial.metalnessMap = baroqueMetalTex;
    baroqueFrameMaterial.roughness = 0.84;
    baroqueFrameMaterial.needsUpdate = true;
  };
  frameImg.src = '/assets/aistudio/1-____________d23ce54a.jpeg';

  const bronzeFilletMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4B3A1E'),
    metalness: 0.65,
    roughness: 0.56,
  });

  const linenMatMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#EAE3D5'),
    roughness: 0.9,
    metalness: 0.0,
  });

  const dadoTrimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D4CFC4'),
    roughness: 0.78,
    metalness: 0.02,
  });

  const floorTex = createOakFloorTexture();
  floorTex.anisotropy = maxAnisotropy;
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.42,
    metalness: 0.04,
  });

  const brassFixtureMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#C9A452'),
    metalness: 0.94,
    roughness: 0.2,
  });

  const canvasBumpTexture = createCanvasWeaveBump();

  return {
    wallMaterial,
    goldOuterMaterial,
    goldCarvedMaterial,
    baroqueFrameMaterial,
    bronzeFilletMaterial,
    linenMatMaterial,
    dadoTrimMaterial,
    floorMaterial,
    brassFixtureMaterial,
    canvasBumpTexture,
    dispose: () => {
      disposed = true;
      plaster.map.dispose();
      plaster.bumpMap.dispose();
      goldMaps.bumpMap.dispose();
      goldMaps.roughnessMap.dispose();
      goldMaps.colorMap.dispose();
      baroqueColorTex?.dispose();
      baroqueBumpTex?.dispose();
      baroqueNormalTex?.dispose();
      baroqueRoughTex?.dispose();
      baroqueMetalTex?.dispose();
      floorTex.dispose();
      canvasBumpTexture.dispose();
      wallMaterial.dispose();
      goldOuterMaterial.dispose();
      goldCarvedMaterial.dispose();
      baroqueFrameMaterial.dispose();
      bronzeFilletMaterial.dispose();
      linenMatMaterial.dispose();
      dadoTrimMaterial.dispose();
      floorMaterial.dispose();
      brassFixtureMaterial.dispose();
    },
  };
}
