import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a deterministic procedural wood grain or matte laminate CanvasTexture.
 * Uses SRGBColorSpace and RepeatWrapping for sharp architectural CAD visuals with zero external assets.
 */
export function getProceduralBoardTexture(
  baseHex: string,
  grainHex: string,
  hasGrain: boolean,
  maxAnisotropy = 8,
): THREE.CanvasTexture {
  const key = `${baseHex}_${grainHex}_${hasGrain ? 'g' : 's'}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    if (hasGrain) {
      // Subtle organic wood fibers running vertically along Y (length)
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      // Broad tonal bands
      for (let i = 0; i < 28; i++) {
        const x = rand() * size;
        const w = 8 + rand() * 34;
        ctx.fillStyle = grainHex;
        ctx.globalAlpha = 0.04 + rand() * 0.06;
        ctx.fillRect(x, 0, w, size);
      }

      // Fine curved wood grain streaks
      ctx.strokeStyle = grainHex;
      for (let i = 0; i < 160; i++) {
        const xBase = rand() * size;
        const freq = 0.008 + rand() * 0.012;
        const amp = 1.5 + rand() * 5.0;
        const phase = rand() * Math.PI * 2;
        ctx.lineWidth = 0.6 + rand() * 1.4;
        ctx.globalAlpha = 0.08 + rand() * 0.14;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 16) {
          const x = xBase + Math.sin(y * freq + phase) * amp;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else {
      // Subtle micro-satin sheen variation for Acrylic / WPB / Matte Laminate
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, 'rgba(255,255,255,0.06)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.015)');
      grad.addColorStop(1, 'rgba(255,255,255,0.04)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;

  textureCache.set(key, texture);
  return texture;
}
