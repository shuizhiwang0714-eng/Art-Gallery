import * as THREE from 'three';
import type { ArtworkItem } from '../data/artworks';

export const PARTICLE_COUNT = 18000;

export interface PreparedArtwork {
  id: string;
  aspectRatio: number;
  thumbnailUrl: string;
  texture: THREE.CanvasTexture;
  /** Normalized u,v in [-0.5, 0.5] interleaved [u0, v0, u1, v1, ...] */
  particleUVs: Float32Array;
  /** Linear RGB in [0, 1] interleaved [r0, g0, b0, ...] */
  particleColors: Float32Array;
  /** Meta attributes [edgeFactor, detailRank, phaseSeed, luminance] */
  particleMeta: Float32Array;
}

const preparedCache = new Map<string, Promise<PreparedArtwork>>();

/**
 * Renders a rich, atmospheric Romanticism oil painting for "Wanderer above the Sea of Fog"
 * and provides authentic painterly fallbacks if any image fails to load.
 */
function renderPainterlyFallback(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: ArtworkItem['fallbackStyle']
) {
  const rand = (() => {
    let s = style.charCodeAt(0) * 997 + style.charCodeAt(1) * 131;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  })();

  const palettes: Record<ArtworkItem['fallbackStyle'], [string, string, string, string]> = {
    parasol: ['#5C89B6', '#DCE6EE', '#476A47', '#E2DFCE'],
    cafe: ['#152B4D', '#2A4E78', '#E9B949', '#6B421D'],
    pearl: ['#1C1712', '#264E86', '#D4A24E', '#EBD3BA'],
    dance: ['#496852', '#EED9DF', '#233252', '#D8A84E'],
    wave: ['#E6D8C3', '#15345B', '#2E5B88', '#F4F1EA'],
    court: ['#B6945A', '#C84B31', '#2B241D', '#EADAC0'],
  };
  const [c1, c2, c3, c4] = palettes[style];
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, c1);
  g.addColorStop(0.55, c2);
  g.addColorStop(1, c4);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 800; i++) {
    const col = [c1, c2, c3, c4][Math.floor(rand() * 4)];
    ctx.save();
    ctx.translate(rand() * w, rand() * h);
    ctx.rotate(rand() * Math.PI);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 + rand() * 26, 5 + rand() * 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Builds canvas texture, thumbnail URL, and stratified edge-aware particle buffers.
 */
function sampleParticlesFromCanvas(
  canvas: HTMLCanvasElement,
  seedOffset: number
): {
  particleUVs: Float32Array;
  particleColors: Float32Array;
  particleMeta: Float32Array;
} {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, w, h);

  const particleUVs = new Float32Array(PARTICLE_COUNT * 2);
  const particleColors = new Float32Array(PARTICLE_COUNT * 3);
  const particleMeta = new Float32Array(PARTICLE_COUNT * 4);

  // Deterministic PRNG for repeatable, flicker-free sampling
  let s = 1337 + seedOffset * 7919;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Precompute edge-gradient map at 1/4 resolution for contour-guided assembly
  const gw = Math.max(32, Math.floor(w / 4));
  const gh = Math.max(32, Math.floor(h / 4));
  const gradPoints: Array<{ px: number; py: number; strength: number }> = [];

  for (let gy = 1; gy < gh - 1; gy++) {
    for (let gx = 1; gx < gw - 1; gx++) {
      const px = Math.min(w - 2, gx * 4);
      const py = Math.min(h - 2, gy * 4);
      const idx = (py * w + px) * 4;
      const idxR = (py * w + Math.min(w - 1, px + 3)) * 4;
      const idxD = (Math.min(h - 1, py + 3) * w + px) * 4;
      const lum = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
      const lumR = (data[idxR] * 0.299 + data[idxR + 1] * 0.587 + data[idxR + 2] * 0.114) / 255;
      const lumD = (data[idxD] * 0.299 + data[idxD + 1] * 0.587 + data[idxD + 2] * 0.114) / 255;
      const diff = Math.abs(lum - lumR) + Math.abs(lum - lumD);
      if (diff > 0.11) {
        gradPoints.push({ px, py, strength: diff });
      }
    }
  }

  // Tier 1: Coarse structural color-block grid (5400 particles)
  const coarseCount = 5400;
  const cols = Math.round(Math.sqrt(coarseCount * (w / h)));
  const rows = Math.ceil(coarseCount / cols);

  // Tier 2: Contour / high-contrast edge strokes (3600 particles)
  const contourCount = 3600;

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    let px = 0;
    let py = 0;
    let detailRank = 0.5;

    if (i < coarseCount) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const uCell = (col + 0.15 + rand() * 0.7) / cols;
      const vCell = (row + 0.15 + rand() * 0.7) / rows;
      px = Math.min(w - 1, Math.max(0, Math.floor(uCell * w)));
      py = Math.min(h - 1, Math.max(0, Math.floor(vCell * h)));
      detailRank = rand() * 0.3;
    } else if (i < coarseCount + contourCount && gradPoints.length > 0) {
      const gp = gradPoints[Math.floor(rand() * gradPoints.length)];
      px = Math.min(w - 1, Math.max(0, Math.floor(gp.px + (rand() - 0.5) * 6)));
      py = Math.min(h - 1, Math.max(0, Math.floor(gp.py + (rand() - 0.5) * 6)));
      detailRank = 0.15 + rand() * 0.32;
    } else {
      px = Math.floor(rand() * w);
      py = Math.floor(rand() * h);
      detailRank = 0.42 + rand() * 0.58;
    }

    const u = px / (w - 1) - 0.5;
    const v = 0.5 - py / (h - 1);

    const idx = (py * w + px) * 4;
    const r = srgbToLinear(data[idx]);
    const g = srgbToLinear(data[idx + 1]);
    const b = srgbToLinear(data[idx + 2]);
    const luminance = r * 0.2126 + g * 0.7152 + b * 0.0722;

    const dx = Math.abs(u) * 2;
    const dy = Math.abs(v) * 2;
    const distFromEdge = Math.min(1 - dx, 1 - dy);
    const radialDist = 1 - Math.min(1, Math.hypot(dx, dy) * 0.72);
    const edgeFactor = THREE.MathUtils.clamp(distFromEdge * 0.65 + radialDist * 0.35, 0, 1);

    particleUVs[i * 2] = u;
    particleUVs[i * 2 + 1] = v;

    particleColors[i * 3] = r;
    particleColors[i * 3 + 1] = g;
    particleColors[i * 3 + 2] = b;

    particleMeta[i * 4] = edgeFactor;
    particleMeta[i * 4 + 1] = detailRank;
    particleMeta[i * 4 + 2] = rand();
    particleMeta[i * 4 + 3] = luminance;
  }

  return { particleUVs, particleColors, particleMeta };
}

export async function prepareArtwork(
  artwork: ArtworkItem,
  maxAnisotropy = 4,
  seedOffset = 0
): Promise<PreparedArtwork> {
  const existing = preparedCache.get(artwork.id);
  if (existing) return existing;

  const promise = (async () => {
    let resolvedRatio = artwork.aspectRatio;
    let loadedImg: HTMLImageElement | null = null;

    if (artwork.imageUrl) {
      try {
        loadedImg = await loadHtmlImage(artwork.imageUrl);
        if (loadedImg.naturalWidth > 0 && loadedImg.naturalHeight > 0) {
          resolvedRatio = loadedImg.naturalWidth / loadedImg.naturalHeight;
        }
      } catch {
        loadedImg = null;
      }
    }

    const maxNative = loadedImg
      ? Math.max(loadedImg.naturalWidth, loadedImg.naturalHeight)
      : 1024;
    const baseSize = Math.min(1600, Math.max(768, maxNative));

    const width = resolvedRatio >= 1 ? baseSize : Math.round(baseSize * resolvedRatio);
    const height = resolvedRatio >= 1 ? Math.round(baseSize / resolvedRatio) : baseSize;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (loadedImg) {
      const inset = artwork.cropInset ?? 0;
      const sx = loadedImg.naturalWidth * inset;
      const sy = loadedImg.naturalHeight * inset;
      const sw = loadedImg.naturalWidth * (1 - inset * 2);
      const sh = loadedImg.naturalHeight * (1 - inset * 2);
      ctx.drawImage(loadedImg, sx, sy, sw, sh, 0, 0, width, height);
    } else {
      renderPainterlyFallback(ctx, width, height, artwork.fallbackStyle);
    }

    // Generate uniform 3:4 cover-cropped thumbnail URL for the top selector strip
    const thumbW = 240;
    const thumbH = 320;
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const tCtx = thumbCanvas.getContext('2d')!;
    const targetRatio = thumbW / thumbH;
    let cropX = 0;
    let cropY = 0;
    let cropW = width;
    let cropH = height;
    if (resolvedRatio > targetRatio) {
      cropW = height * targetRatio;
      cropX = (width - cropW) * 0.5;
    } else if (resolvedRatio < targetRatio) {
      cropH = width / targetRatio;
      cropY = (height - cropH) * 0.5;
    }
    tCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, thumbW, thumbH);
    const thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.92);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;

    const { particleUVs, particleColors, particleMeta } = sampleParticlesFromCanvas(
      canvas,
      seedOffset
    );

    return {
      id: artwork.id,
      aspectRatio: resolvedRatio,
      thumbnailUrl,
      texture,
      particleUVs,
      particleColors,
      particleMeta,
    };
  })();

  preparedCache.set(artwork.id, promise);
  return promise;
}
