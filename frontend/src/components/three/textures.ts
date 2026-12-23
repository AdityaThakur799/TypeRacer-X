import * as THREE from 'three';

/**
 * Procedural CanvasTexture generators for crisp, realistic PBR materials
 * with zero external asset downloads.
 */

const cache = new Map<string, THREE.CanvasTexture>();

export function getAsphaltTexture(mapId: string): THREE.CanvasTexture {
  const key = `asphalt:${mapId}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const baseColor =
    mapId === 'desert-racing'
      ? '#342e2a'
      : mapId === 'mountain-highway'
        ? '#39404b'
        : mapId === 'forest-road'
          ? '#2a302d'
          : mapId === 'racing-circuit'
            ? '#232934'
            : mapId === 'space-station'
              ? '#111b30'
              : '#151c29';

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  // Fine aggregate asphalt grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 18 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${v + 40}, ${v + 42}, ${v + 48}, ${0.06 + Math.random() * 0.12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle longitudinal tire wear tracks along 4 lanes
  const lanes = [0.22, 0.31, 0.45, 0.55, 0.69, 0.78];
  lanes.forEach((u) => {
    const grad = ctx.createLinearGradient((u - 0.03) * size, 0, (u + 0.03) * size, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect((u - 0.03) * size, 0, 0.06 * size, size);
  });

  // Crisp shoulder lines
  const edgeCol =
    mapId === 'neon-cyber-city'
      ? '#00e5ff'
      : mapId === 'tokyo-night'
        ? '#38bdf8'
        : mapId === 'desert-racing'
          ? '#fbbf24'
          : mapId === 'space-station'
            ? '#22d3ee'
            : '#e2e8f0';
  ctx.fillStyle = edgeCol;
  ctx.fillRect(10, 0, 6, size);
  ctx.fillRect(size - 16, 0, 6, size);

  // Subtle dashed inner lane lines
  const laneCol =
    mapId === 'neon-cyber-city'
      ? 'rgba(0, 229, 255, 0.78)'
      : mapId === 'tokyo-night'
        ? 'rgba(244, 63, 94, 0.78)'
        : mapId === 'desert-racing'
          ? 'rgba(251, 191, 36, 0.85)'
          : mapId === 'space-station'
            ? 'rgba(129, 140, 248, 0.85)'
            : 'rgba(241, 245, 249, 0.8)';
  ctx.fillStyle = laneCol;
  for (const lx of [size * 0.333, size * 0.666]) {
    ctx.fillRect(lx - 3, 28, 6, 175);
    ctx.fillRect(lx - 3, 284, 6, 175);
  }

  // Space station magnetic glowing center seam
  if (mapId === 'space-station') {
    ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
    ctx.fillRect(size * 0.5 - 2, 0, 4, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 18);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

export function getAsphaltBumpTexture(): THREE.CanvasTexture {
  const key = 'asphalt-bump';
  const cached = cache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 9000; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 24);
  cache.set(key, tex);
  return tex;
}

export function getBuildingTexture(variant: number, accent: string, isTokyo: boolean): THREE.CanvasTexture {
  const key = `bldg:${variant}:${accent}:${isTokyo}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = variant % 2 === 0 ? '#0b1222' : '#0f172a';
  ctx.fillRect(0, 0, 256, 512);

  // Architectural mullions
  ctx.fillStyle = '#18243c';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 4, 512);
  }

  // Lit window grid
  for (let y = 12; y < 500; y += 22) {
    for (let x = 8; x < 248; x += 32) {
      const lit = Math.sin(x * 12.9898 + y * 78.233 + variant * 17.3) * 43758.5453;
      const frac = lit - Math.floor(lit);
      if (frac > 0.36) {
        if (frac > 0.88) {
          ctx.fillStyle = accent;
        } else if (isTokyo && frac > 0.72) {
          ctx.fillStyle = '#fef08a';
        } else {
          ctx.fillStyle = frac > 0.58 ? '#bae6fd' : '#475569';
        }
        ctx.fillRect(x, y, 20, 12);
      } else {
        ctx.fillStyle = '#070c18';
        ctx.fillRect(x, y, 20, 12);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

export function getCheckeredTexture(): THREE.CanvasTexture {
  const key = 'checkered';
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const sq = 16;
  for (let y = 0; y < canvas.height; y += sq) {
    for (let x = 0; x < canvas.width; x += sq) {
      ctx.fillStyle = ((x / sq) + (y / sq)) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  cache.set(key, tex);
  return tex;
}

export function getSkyGradientTexture(topHex: string, midHex: string, horizonHex: string): THREE.CanvasTexture {
  const key = `sky:${topHex}:${midHex}:${horizonHex}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, midHex);
  grad.addColorStop(1, horizonHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

export function getGroundTexture(mapId: string): THREE.CanvasTexture {
  const key = `ground:${mapId}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const colors: Record<string, [string, string]> = {
    'mountain-highway': ['#3b5a38', '#4f6e49'],
    'desert-racing': ['#c87c42', '#e09a5c'],
    'forest-road': ['#1f3b24', '#2b4f30'],
    'racing-circuit': ['#203b28', '#294d34'],
    'neon-cyber-city': ['#090f20', '#12203b'],
    'tokyo-night': ['#0a0f1f', '#151c33'],
    'space-station': ['#0c1428', '#1c2a4a'],
  };
  const [base, alt] = colors[mapId] || ['#090f20', '#12203b'];
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  if (mapId === 'neon-cyber-city' || mapId === 'space-station' || mapId === 'tokyo-night') {
    ctx.strokeStyle = mapId === 'space-station' ? 'rgba(129,140,248,0.18)' : 'rgba(56,189,248,0.12)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = alt;
      ctx.globalAlpha = 0.08 + Math.random() * 0.14;
      ctx.fillRect(Math.random() * size, Math.random() * size, 6, 6);
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}
