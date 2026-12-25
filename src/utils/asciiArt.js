// Deterministic Painted ASCII Art generator & custom image sampler
// Inspired by @unvalley_'s soft-blurred underpainting + luminance-mapped colored ASCII technique.

import { randRange, randInt } from './prng';

export const ASCII_RAMPS = {
  classic: ' .:+*ox%#@',
  minimal: ' .:-=+*#%@',
  blocks: ' .·:░▒▓█',
};

export const ASCII_SCENES = [
  { id: 'meadow', label: 'Meadow' },
  { id: 'sky', label: 'Sky' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'nocturne', label: 'Nocturne' },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(lerp(c1[0], c2[0], k)),
    Math.round(lerp(c1[1], c2[1], k)),
    Math.round(lerp(c1[2], c2[2], k)),
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic 2D hash-based value noise (no Math.random)
function hash2(ix, iy, seedOffset) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seedOffset, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x, y, seedOffset) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seedOffset);
  const b = hash2(ix + 1, iy, seedOffset);
  const c = hash2(ix, iy + 1, seedOffset);
  const d = hash2(ix + 1, iy + 1, seedOffset);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

function fbm2D(x, y, seedOffset, octaves = 3) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, y * freq, seedOffset + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return value / norm;
}

/**
 * Generates a deterministic impressionist landscape color grid of size cols × rows.
 * Returns { cols, rows, cells } where each cell is [r, g, b] in 0..255.
 */
export function generateProceduralAsciiGrid(scene, cols, rows, rng) {
  const seedOffset = randInt(rng, 1, 999999);
  const phaseX = randRange(rng, 0, 100);
  const phaseY = randRange(rng, 0, 100);
  const horizonBase = randRange(rng, 0.44, 0.54);

  // Pre-generate deterministic tree clusters (for meadow) or cloud/star anchors
  const treeCount = randInt(rng, 5, 9);
  const trees = [];
  for (let i = 0; i < treeCount; i++) {
    trees.push({
      x: randRange(rng, 0.04, 0.96),
      w: randRange(rng, 0.04, 0.13),
      h: randRange(rng, 0.12, 0.34),
      tone: randRange(rng, 0, 1),
    });
  }

  // Poppy / wildflower patches for Monet-style meadow
  const patchCount = randInt(rng, 10, 18);
  const patches = [];
  for (let i = 0; i < patchCount; i++) {
    patches.push({
      x: randRange(rng, 0.04, 0.96),
      y: randRange(rng, horizonBase + 0.06, 0.96),
      rx: randRange(rng, 0.04, 0.14),
      ry: randRange(rng, 0.05, 0.14),
      kind: i % 5 === 0 ? 'blue' : i % 3 === 0 ? 'ochre' : 'poppy',
    });
  }

  // Sun / moon position for sky, sunset, nocturne
  const orbX = randRange(rng, 0.22, 0.78);
  const orbY = randRange(rng, 0.18, 0.42);

  const cells = new Array(cols * rows);

  for (let row = 0; row < rows; row++) {
    const v = (row + 0.5) / rows;
    for (let col = 0; col < cols; col++) {
      const u = (col + 0.5) / cols;
      let rgb;

      if (scene === 'sky') {
        // Painted azure sky with cumulus clouds (unvalley/ascii-sky inspired)
        const skyGrad = lerpRgb([112, 174, 232], [218, 238, 252], smoothstep(0.0, 0.95, v));
        const n1 = fbm2D(u * 4.2 + phaseX, v * 2.6 + phaseY, seedOffset, 4);
        const n2 = fbm2D(u * 8.5 - phaseX * 0.4, v * 4.8 + phaseY * 0.6, seedOffset + 31, 3);
        const cloudDensity = smoothstep(0.44, 0.76, n1 * 0.72 + n2 * 0.28 + (v - 0.3) * 0.15);
        // Shadowed cloud bellies vs sunlit white tops
        const underside = smoothstep(0.35, 0.75, fbm2D(u * 4.2 + phaseX, (v - 0.09) * 2.6 + phaseY, seedOffset, 3));
        const cloudCol = lerpRgb([252, 253, 255], [164, 184, 212], underside * 0.65);
        rgb = lerpRgb(skyGrad, cloudCol, cloudDensity);
      } else if (scene === 'sunset') {
        // Warm golden/coral sunset over rolling dusk hills
        const skyTop = [52, 62, 118];
        const skyMid = [226, 118, 128];
        const skyLow = [252, 198, 124];
        const skyBase =
          v < 0.35
            ? lerpRgb(skyTop, skyMid, v / 0.35)
            : lerpRgb(skyMid, skyLow, (v - 0.35) / 0.45);
        const dx = (u - orbX) * 2.1;
        const dy = v - orbY;
        const sunGlow = Math.exp(-(dx * dx + dy * dy) * 7.5);
        const cloud = smoothstep(0.48, 0.74, fbm2D(u * 4.8 + phaseX, v * 3.1 + phaseY, seedOffset, 3));
        let colRgb = lerpRgb(skyBase, [255, 240, 206], clamp(sunGlow * 0.85, 0, 1));
        colRgb = lerpRgb(colRgb, [242, 152, 134], cloud * 0.45 * (1 - smoothstep(0.55, 0.75, v)));

        const ridge1 = horizonBase + 0.04 + 0.07 * Math.sin(u * 5.2 + phaseX) + 0.05 * fbm2D(u * 4 + phaseX, 1.2, seedOffset, 3);
        const ridge2 = horizonBase + 0.16 + 0.06 * Math.cos(u * 4.1 - phaseX) + 0.04 * fbm2D(u * 5 - phaseX, 3.4, seedOffset + 19, 3);
        if (v > ridge2) {
          const tex = fbm2D(u * 10 + phaseX, v * 8 + phaseY, seedOffset + 77, 2);
          colRgb = lerpRgb([36, 30, 56], [84, 48, 78], tex);
        } else if (v > ridge1) {
          const tex = fbm2D(u * 8 + phaseX, v * 6 + phaseY, seedOffset + 41, 2);
          colRgb = lerpRgb([112, 66, 98], [168, 92, 108], tex);
        }
        rgb = colRgb;
      } else if (scene === 'nocturne') {
        // Deep starlit indigo sky over dark mountain silhouettes & moon glow
        const nightGrad = lerpRgb([18, 28, 58], [54, 86, 128], smoothstep(0.0, 0.78, v));
        const dx = (u - orbX) * 2.2;
        const dy = v - orbY;
        const moonGlow = Math.exp(-(dx * dx + dy * dy) * 14);
        const nebula = fbm2D(u * 4.4 + phaseX, v * 3.0 + phaseY, seedOffset, 3);
        let colRgb = lerpRgb(nightGrad, [92, 148, 178], smoothstep(0.48, 0.78, nebula) * 0.45);
        colRgb = lerpRgb(colRgb, [238, 246, 255], clamp(moonGlow * 0.92, 0, 1));

        const ridge = horizonBase + 0.08 + 0.09 * fbm2D(u * 4.6 + phaseX, 2.0, seedOffset + 13, 3);
        if (v > ridge) {
          const water = smoothstep(ridge + 0.12, 0.95, v);
          const ripple = fbm2D(u * 14 + phaseX, v * 20 + phaseY, seedOffset + 61, 2);
          const landCol = lerpRgb([16, 24, 38], [32, 52, 68], ripple);
          const waterCol = lerpRgb([24, 46, 76], [130, 176, 212], ripple * Math.exp(-dx * dx * 3.5));
          colRgb = lerpRgb(landCol, waterCol, water);
        }
        rgb = colRgb;
      } else {
        // Default: 'meadow' — Monet-inspired poppy meadow, dark tree-line & airy cloud sky
        const skyBase = lerpRgb([178, 218, 246], [244, 249, 253], smoothstep(0.0, horizonBase, v));
        const cloud = fbm2D(u * 4.5 + phaseX, v * 2.8 + phaseY, seedOffset, 4);
        const cloudMix = smoothstep(0.42, 0.75, cloud);
        const skyCol = lerpRgb(skyBase, [252, 254, 255], cloudMix * 0.85);

        const horizonWave =
          horizonBase +
          0.03 * Math.sin(u * 6.5 + phaseX) +
          0.025 * (fbm2D(u * 5.0 + phaseX, 0.5, seedOffset + 7, 2) - 0.5);

        // Compute tree silhouette height above horizon
        let treeMask = 0;
        let treeShade = 0;
        for (let i = 0; i < trees.length; i++) {
          const tr = trees[i];
          const dx = (u - tr.x) / tr.w;
          if (Math.abs(dx) < 1.6) {
            const crown = Math.max(0, 1 - dx * dx * 0.65);
            const canopyNoise = fbm2D(u * 14 + i * 7, v * 12 + phaseY, seedOffset + 53, 3);
            const topY = horizonWave - tr.h * crown * (0.65 + 0.55 * canopyNoise);
            if (v >= topY && v <= horizonWave + 0.05) {
              const inside = smoothstep(topY - 0.02, topY + 0.04, v);
              if (inside > treeMask) {
                treeMask = inside;
                treeShade = tr.tone * 0.4 + canopyNoise * 0.6;
              }
            }
          }
        }

        if (v < horizonWave + 0.015) {
          // Sky + tree canopies
          const treeRgb = lerpRgb([24, 38, 20], [82, 108, 48], treeShade);
          rgb = lerpRgb(skyCol, treeRgb, treeMask);
        } else {
          // Sunlit impressionist meadow with painterly color patches
          const depth = clamp((v - horizonWave) / (1 - horizonWave), 0, 1);
          const grassNoise = fbm2D(u * 9.5 + phaseX, v * 7.5 + phaseY, seedOffset + 101, 3);
          const warmGrass = lerpRgb([124, 152, 74], [192, 186, 108], grassNoise);
          const coolGrass = lerpRgb([86, 128, 72], [156, 174, 138], grassNoise);
          let meadowRgb = lerpRgb(warmGrass, coolGrass, smoothstep(0.25, 0.85, u + (grassNoise - 0.5) * 0.4));

          // Soft shadow right under the tree-line
          const edgeShadow = 1 - smoothstep(0, 0.12, depth);
          meadowRgb = lerpRgb(meadowRgb, [48, 68, 34], edgeShadow * 0.55);

          // Impressionist poppy / ochre / wildflower splashes
          for (let i = 0; i < patches.length; i++) {
            const p = patches[i];
            const dx = (u - p.x) / p.rx;
            const dy = (v - p.y) / p.ry;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1.5) {
              const w = Math.exp(-d2 * 1.9) * (0.55 + 0.45 * grassNoise);
              const flowerCol =
                p.kind === 'poppy'
                  ? [214, 72, 48]
                  : p.kind === 'blue'
                    ? [64, 126, 202]
                    : [218, 146, 62];
              meadowRgb = lerpRgb(meadowRgb, flowerCol, clamp(w * 0.78, 0, 0.82));
            }
          }

          // Blend tree trunks/bases softly into top of meadow
          if (treeMask > 0) {
            meadowRgb = lerpRgb(meadowRgb, [36, 52, 26], treeMask * 0.7);
          }

          rgb = meadowRgb;
        }
      }

      cells[row * cols + col] = rgb;
    }
  }

  return { cols, rows, cells };
}

/**
 * Computes the character and tuned RGB hex color for a single cell.
 */
export function mapCellToGlyph(rgb, ramp, isLightSurface) {
  const [r, g, b] = rgb;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  // On light surfaces: dark pixels -> dense glyphs (@, #, %); bright sky -> sparse (., :, space)
  // On dark surfaces: preserve high-contrast structure with luminous ink
  const density = isLightSurface ? 1 - lum : clamp(0.18 + lum * 0.82, 0, 1);
  const idx = clamp(Math.round(density * (ramp.length - 1)), 0, ramp.length - 1);
  const ch = ramp[idx];

  // Tune ink contrast so glyphs read crisply over the blurred underpainting
  let tr;
  let tg;
  let tb;
  if (isLightSurface) {
    // Slightly deepen & boost saturation so characters pop cleanly over light pastel wash
    const avg = (r + g + b) / 3;
    const sat = 1.24;
    const darken = 0.76;
    tr = clamp(Math.round((avg + (r - avg) * sat) * darken), 0, 255);
    tg = clamp(Math.round((avg + (g - avg) * sat) * darken), 0, 255);
    tb = clamp(Math.round((avg + (b - avg) * sat) * darken), 0, 255);
  } else {
    // Slightly brighten & saturate so characters glow over dimmed dark-mode underpainting
    const avg = (r + g + b) / 3;
    const sat = 1.28;
    const lift = 1.18;
    tr = clamp(Math.round((avg + (r - avg) * sat) * lift + 18), 0, 255);
    tg = clamp(Math.round((avg + (g - avg) * sat) * lift + 18), 0, 255);
    tb = clamp(Math.round((avg + (b - avg) * sat) * lift + 18), 0, 255);
  }

  return { ch, color: `rgb(${tr},${tg},${tb})` };
}

const TARGET_ASPECT = 1630 / 652; // 2.5 (5:2)

/**
 * Computes the 5:2 crop window for a given source width/height and normalized pan (0..1).
 */
export function computeCoverCrop(srcWidth, srcHeight, panX = 0.5, panY = 0.5) {
  const srcAspect = srcWidth / srcHeight;
  let sx = 0;
  let sy = 0;
  let sw = srcWidth;
  let sh = srcHeight;

  if (srcAspect > TARGET_ASPECT) {
    sw = srcHeight * TARGET_ASPECT;
    sx = (srcWidth - sw) * clamp(panX, 0, 1);
  } else {
    sh = srcWidth / TARGET_ASPECT;
    sy = (srcHeight - sh) * clamp(panY, 0, 1);
  }

  return {
    sx,
    sy,
    sw,
    sh,
    srcAspect,
    canPanX: srcAspect > TARGET_ASPECT + 0.01,
    canPanY: srcAspect < TARGET_ASPECT - 0.01,
  };
}

/**
 * Synchronously re-crops and re-samples an already-loaded custom image at (panX, panY) in 0..1.
 */
export function reframeAsciiImage(customImage, panX = 0.5, panY = 0.5, targetCols = 96, targetRows = 36) {
  const { sourceCanvas, name } = customImage;
  const nextPanX = clamp(panX, 0, 1);
  const nextPanY = clamp(panY, 0, 1);
  const { sx, sy, sw, sh, srcAspect, canPanX, canPanY } = computeCoverCrop(
    sourceCanvas.width,
    sourceCanvas.height,
    nextPanX,
    nextPanY
  );

  // 1. Sample cell colors at targetCols × targetRows
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = targetCols;
  sampleCanvas.height = targetRows;
  const sCtx = sampleCanvas.getContext('2d');
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, targetCols, targetRows);
  const { data } = sCtx.getImageData(0, 0, targetCols, targetRows);

  const cells = new Array(targetCols * targetRows);
  for (let i = 0; i < targetCols * targetRows; i++) {
    const p = i * 4;
    cells[i] = [data[p], data[p + 1], data[p + 2]];
  }

  // 2. Compact 5:2 underpainting data URL for crisp SVG <image> + feGaussianBlur
  const underCanvas = document.createElement('canvas');
  underCanvas.width = 400;
  underCanvas.height = 160;
  const uCtx = underCanvas.getContext('2d');
  uCtx.imageSmoothingEnabled = true;
  uCtx.imageSmoothingQuality = 'high';
  uCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, 400, 160);
  const underpaintingUrl = underCanvas.toDataURL('image/jpeg', 0.85);

  return {
    name,
    sourceCanvas,
    srcAspect,
    canPanX,
    canPanY,
    panX: nextPanX,
    panY: nextPanY,
    cols: targetCols,
    rows: targetRows,
    cells,
    underpaintingUrl,
  };
}

/**
 * Samples an uploaded image File into a reusable, pannable 5:2 ASCII + underpainting payload.
 * Runs client-side on an offscreen canvas using cover (aspect-fill) cropping.
 */
export function sampleImageFileToAscii(file, targetCols = 96, targetRows = 36) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image'));
      img.onload = () => {
        try {
          // Pre-scale source onto a compact offscreen canvas (max 1200px) for fast live panning
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const sourceCanvas = document.createElement('canvas');
          sourceCanvas.width = Math.max(1, Math.round(img.width * scale));
          sourceCanvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = sourceCanvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, sourceCanvas.width, sourceCanvas.height);

          resolve(
            reframeAsciiImage(
              { name: file.name || 'Uploaded art', sourceCanvas },
              0.5,
              0.5,
              targetCols,
              targetRows
            )
          );
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Resamples a pre-sampled custom image grid to any requested (cols, rows) deterministically.
 */
export function resampleAsciiGrid(customImage, cols, rows) {
  const { cols: srcCols, rows: srcRows, cells: srcCells } = customImage;
  const cells = new Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const sr = Math.min(srcRows - 1, Math.floor(((r + 0.5) / rows) * srcRows));
    for (let c = 0; c < cols; c++) {
      const sc = Math.min(srcCols - 1, Math.floor(((c + 0.5) / cols) * srcCols));
      cells[r * cols + c] = srcCells[sr * srcCols + sc];
    }
  }
  return { cols, rows, cells };
}
