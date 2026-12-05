import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const RAW_DIR = path.resolve('assets/raw-sprites');
const RAW_BG_DIR = path.resolve('assets/raw-backgrounds');
const OUT_DIR = path.resolve('public/sprites/cars');
const OUT_SPRITES_DIR = path.resolve('public/sprites');

const CANVAS_W = 960;
const CANVAS_H = 324;
const GROUND_Y = 300;
const MAX_CAR_W = 882;
const MAX_CAR_H = 252;

const SUPPORTED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/**
 * Smart filename-to-modelId normalizer: resolves descriptive filenames
 * (e.g. "1988 Porsche 911930 Turbo.webp", "Ford Transit 350L (Sleeper Van).webp")
 * into canonical CarBodyStyle / spriteId stems without manual renaming.
 */
const FILENAME_RULES = [
  { match: /911\s*930|930\s*turbo|stuttgart[-_\s]*930|porsche/i, id: 'stuttgart-930' },
  { match: /mustang|foxbody|fox[-_\s]*body/i, id: 'mustang-fox' },
  { match: /e30/i, id: 'bimmer-e30' },
  { match: /e46/i, id: 'bimmer-e46' },
  { match: /rx[-_\s]*7|fd3s/i, id: 'rx7-fd' },
  { match: /evo[-_\s]*vii|evolution\s*vii|lancer/i, id: 'evo-vii' },
  { match: /nsx/i, id: 'nsx-r' },
  { match: /charger/i, id: 'charger-rt' },
  { match: /fiorino/i, id: 'fiat-fiorino' },
  { match: /\buno\b/i, id: 'fiat-uno' },
  { match: /fd2/i, id: 'civic-fd2' },
  { match: /linea/i, id: 'fiat-linea' },
  { match: /corsa/i, id: 'opel-corsa' },
  { match: /transit/i, id: 'ford-transit' },
  { match: /kanjo|ej1/i, id: 'kanjo-coupe' },
  { match: /civic[-_\s]*hatch|eg6/i, id: 'civic-hatch' },
  { match: /silvia|s15/i, id: 'silvia-s15' },
  { match: /skyline|r32/i, id: 'skyline-r32' },
  { match: /supra|mk4|a80/i, id: 'supra-mk4' },
];

/** Models whose raw illustration faces LEFT and must be horizontally flipped to face RIGHT */
const FLIP_HORIZONTAL_IDS = new Set([
  'civic-hatch',
  'kanjo-coupe',
  'charger-rt',
  'rx7-fd',
  'evo-vii',
  'nsx-r',
  'fiat-uno',
]);

/** Extension priority when duplicate formats exist for the same modelId */
const EXT_PRIORITY = {
  '.webp': 3,
  '.png': 2,
  '.jpeg': 1,
  '.jpg': 1,
};

function resolveModelId(fileName) {
  const stem = path.basename(fileName, path.extname(fileName));
  for (const rule of FILENAME_RULES) {
    if (rule.match.test(stem)) {
      return rule.id;
    }
  }
  return stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isMagentaKey(r, g, b, strict = false) {
  if (strict) {
    return r >= 165 && b >= 165 && g <= 115 && r - g >= 65 && b - g >= 65;
  }
  return r >= 120 && b >= 120 && g <= 145 && r - g >= 34 && b - g >= 34;
}

function isGreenKey(r, g, b, strict = false) {
  if (strict) {
    return g >= 165 && r <= 115 && b <= 115 && g - r >= 65 && g - b >= 65;
  }
  return g >= 120 && g - r >= 38 && g - b >= 38;
}

function isWhiteBg(r, g, b) {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC - minC <= 14 && minC >= 242;
}

function isCheckerboardBg(r, g, b) {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC - minC <= 18 && minC >= 182;
}

/**
 * Detects background type from border samples:
 * 'transparent' | 'magenta' | 'green' | 'checkerboard' | 'white'
 */
function detectBackgroundMode(data, w, h) {
  const samples = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [Math.min(w - 1, 24), 0],
    [Math.min(w - 1, 48), 0],
    [Math.min(w - 1, 24), h - 1],
    [0, Math.min(h - 1, 24)],
  ];

  let transparentVotes = 0;
  let magentaVotes = 0;
  let greenVotes = 0;
  let midGreyVotes = 0;
  let whiteVotes = 0;

  for (const [x, y] of samples) {
    const i = (y * w + x) * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 32) {
      transparentVotes++;
    } else if (isMagentaKey(r, g, b, false)) {
      magentaVotes++;
    } else if (isGreenKey(r, g, b, false)) {
      greenVotes++;
    } else {
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const minC = Math.min(r, g, b);
      if (sat <= 18 && minC >= 185 && minC <= 235) {
        midGreyVotes++;
      } else if (sat <= 16 && minC > 235) {
        whiteVotes++;
      }
    }
  }

  if (transparentVotes >= 4) return 'transparent';
  if (magentaVotes >= 3) return 'magenta';
  if (greenVotes >= 3) return 'green';
  if (midGreyVotes >= 1 && whiteVotes >= 1) return 'checkerboard';
  if (midGreyVotes >= 3) return 'checkerboard';
  return 'white';
}

/**
 * Flood-fill removes outer background (magenta, green, white, or baked grey/white
 * checkerboard) using a 2px-dilated contour barrier so thin 1px anti-aliased roof,
 * hood, or bumper highlights never leak background removal into the car body.
 * Also restores any enclosed interior/roof gaps from rawOriginal and cleanly clears
 * intentional air pockets under rear spoilers and roof rails.
 */
function removeBackgroundSmooth(data, w, h, mode, rawOriginal = null, modelId = '') {
  if (mode === 'transparent') return;

  const matchOuter =
    mode === 'magenta'
      ? (r, g, b) => isMagentaKey(r, g, b, false)
      : mode === 'green'
        ? (r, g, b) => isGreenKey(r, g, b, false)
        : mode === 'checkerboard'
          ? isCheckerboardBg
          : isWhiteBg;

  const visited = new Uint8Array(w * h);
  const removed = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);

  // 1. Build temporary 2px-dilated contour barrier sealing thin anti-aliased outline gaps
  // (e.g. bimmer-e30 roof highlight & rear bumper edge) for white/checkerboard modes.
  let barrier = null;
  if (mode === 'white' || mode === 'checkerboard') {
    const rawContour = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) {
      const i = p * 4;
      if (data[i + 3] < 32) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Mark dark/mid-tone ink contours, colored parts, and shaded body panels
      if (!matchOuter(r, g, b) || lum < 178 || sat > 14) {
        rawContour[p] = 1;
      }
    }
    // Dilate by 2px (Chebyshev radius 2) to seal any 1-3px outline gaps
    barrier = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - 2);
      const y1 = Math.min(h - 1, y + 2);
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!rawContour[p]) continue;
        const x0 = Math.max(0, x - 2);
        const x1 = Math.min(w - 1, x + 2);
        for (let ny = y0; ny <= y1; ny++) {
          const rowOff = ny * w;
          for (let nx = x0; nx <= x1; nx++) {
            barrier[rowOff + nx] = 1;
          }
        }
      }
    }
  }

  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    if (barrier && barrier[p]) return;
    const i = p * 4;
    if (data[i + 3] < 32 || matchOuter(data[i], data[i + 1], data[i + 2])) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    removed[p] = 1;
    data[p * 4 + 3] = 0;

    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < w) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < h) enqueue(x, y + 1);
  }

  // Peel the exact 2px dilated background halo cleanly right up to the dark ink outline
  // (never crosses ink contour lum < 178, and only advances 2 layers deep so it cannot leak)
  if (barrier) {
    for (let peel = 0; peel < 2; peel++) {
      const toPeel = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (removed[p]) continue;
          const adjRemoved =
            removed[p - 1] || removed[p + 1] || removed[p - w] || removed[p + w];
          if (!adjRemoved) continue;
          const i = p * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (data[i + 3] < 32 || matchOuter(r, g, b)) {
            toPeel.push(p);
          }
        }
      }
      for (const p of toPeel) {
        removed[p] = 1;
        data[p * 4 + 3] = 0;
      }
    }
  }

  // Enclosed interior / roof restoration pass:
  // If any thin roof strip, highlight gap, or bumper notch (<= 14px enclosed vertically
  // or horizontally between opaque car body pixels) got erased, restore original RGB+alpha.
  if (rawOriginal && (mode === 'white' || mode === 'checkerboard')) {
    const boundsPre = findOpaqueBounds(data, w, h);
    const maxGap = 16;
    const toRestore = [];
    for (let y = boundsPre.minY; y <= boundsPre.maxY; y++) {
      for (let x = boundsPre.minX; x <= boundsPre.maxX; x++) {
        const p = y * w + x;
        if (!removed[p]) continue;
        // Check vertical enclosure within <= 26px above (roof outline) and <= 26px below (cabin/door)
        let hasAbove = false;
        let hasBelow = false;
        for (let dy = 1; dy <= 26 && y - dy >= boundsPre.minY; dy++) {
          if (data[((y - dy) * w + x) * 4 + 3] > 128) {
            hasAbove = true;
            break;
          }
        }
        if (hasAbove) {
          for (let dy = 1; dy <= 26 && y + dy <= boundsPre.maxY; dy++) {
            if (data[((y + dy) * w + x) * 4 + 3] > 128) {
              hasBelow = true;
              break;
            }
          }
        }
        // Or horizontal enclosure within <= 14px left & right
        let enclosedHoriz = false;
        if (!(hasAbove && hasBelow)) {
          let hasLeft = false;
          let hasRight = false;
          for (let dx = 1; dx <= maxGap && x - dx >= boundsPre.minX; dx++) {
            if (data[(y * w + (x - dx)) * 4 + 3] > 128) {
              hasLeft = true;
              break;
            }
          }
          if (hasLeft) {
            for (let dx = 1; dx <= maxGap && x + dx <= boundsPre.maxX; dx++) {
              if (data[(y * w + (x + dx)) * 4 + 3] > 128) {
                hasRight = true;
                break;
              }
            }
          }
          enclosedHoriz = hasLeft && hasRight;
        }

        if ((hasAbove && hasBelow) || enclosedHoriz) {
          // Do not restore bright checkerboard background trapped under an overhang
          // unless pixel is genuinely part of car silhouette (not far left rear-wing gap)
          const isRearWingAirGap =
            x < boundsPre.minX + Math.round((boundsPre.maxX - boundsPre.minX) * 0.18) &&
            y < boundsPre.minY + Math.round((boundsPre.maxY - boundsPre.minY) * 0.42);
          if (!isRearWingAirGap) {
            toRestore.push(p);
          }
        }
      }
    }
    for (const p of toRestore) {
      const i = p * 4;
      removed[p] = 0;
      data[i] = rawOriginal[i];
      data[i + 1] = rawOriginal[i + 1];
      data[i + 2] = rawOriginal[i + 2];
      data[i + 3] = 255;
    }
  }

  // Clear strict interior chroma pockets (e.g. gap under rear spoiler) for magenta/green
  if (mode === 'magenta' || mode === 'green') {
    const matchStrict =
      mode === 'magenta'
        ? (r, g, b) => isMagentaKey(r, g, b, true)
        : (r, g, b) => isGreenKey(r, g, b, true);
    for (let p = 0; p < w * h; p++) {
      if (removed[p]) continue;
      const i = p * 4;
      if (matchStrict(data[i], data[i + 1], data[i + 2])) {
        removed[p] = 1;
        data[i + 3] = 0;
      }
    }
  } else {
    // For white/checkerboard backgrounds: detect ONLY legitimate enclosed air gaps:
    // (a) under rear spoilers/wings in the rear 22% of the car (evo-vii, civic-fd2, supra-mk4, etc.)
    // (b) between the roof-rack rails on fiat-fiorino ONLY.
    // Never touch painted silver roofs, A/C pillars, or bright hood highlights!
    const bounds = findOpaqueBounds(data, w, h);
    const cropW = Math.max(1, bounds.maxX - bounds.minX + 1);
    const cropH = Math.max(1, bounds.maxY - bounds.minY + 1);
    const isFiorino = modelId === 'fiat-fiorino';
    const wingMaxX = bounds.minX + Math.round(cropW * 0.22);
    const wingMaxY = bounds.minY + Math.round(cropH * 0.34);
    const railMaxY = bounds.minY + Math.round(cropH * 0.14);
    const upperLimitY = isFiorino ? Math.max(wingMaxY, railMaxY) : wingMaxY;
    const compVisited = new Uint8Array(w * h);
    const compQueue = new Int32Array(w * h);

    for (let y = bounds.minY; y <= upperLimitY; y++) {
      const scanMaxX = isFiorino ? bounds.maxX : wingMaxX;
      for (let x = bounds.minX; x <= scanMaxX; x++) {
        const startP = y * w + x;
        if (removed[startP] || compVisited[startP]) continue;
        const si = startP * 4;
        if (data[si + 3] < 32 || !matchOuter(data[si], data[si + 1], data[si + 2])) {
          continue;
        }

        // BFS this interior background-colored component
        let cHead = 0;
        let cTail = 0;
        compVisited[startP] = 1;
        compQueue[cTail++] = startP;

        let maxCompX = x;
        let maxCompY = y;
        let borderTotal = 0;
        let borderDark = 0;

        while (cHead < cTail) {
          const cp = compQueue[cHead++];
          const cx = cp % w;
          const cy = (cp - cx) / w;
          if (cx > maxCompX) maxCompX = cx;
          if (cy > maxCompY) maxCompY = cy;

          const neighbors = [
            cx > 0 ? cp - 1 : -1,
            cx + 1 < w ? cp + 1 : -1,
            cy > 0 ? cp - w : -1,
            cy + 1 < h ? cp + w : -1,
          ];

          for (const np of neighbors) {
            if (np < 0 || removed[np]) continue;
            const ni = np * 4;
            if (matchOuter(data[ni], data[ni + 1], data[ni + 2])) {
              if (!compVisited[np]) {
                compVisited[np] = 1;
                compQueue[cTail++] = np;
              }
            } else {
              borderTotal++;
              const lum = 0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2];
              if (lum < 158) borderDark++;
            }
          }
        }

        const inRearWingGap = maxCompX <= wingMaxX && maxCompY <= wingMaxY;
        const inFiorinoRailGap = isFiorino && maxCompY <= railMaxY;

        if (
          (inRearWingGap || inFiorinoRailGap) &&
          cTail >= 12 &&
          cTail <= w * cropH * 0.035 &&
          borderTotal > 0 &&
          borderDark / borderTotal >= 0.72
        ) {
          for (let k = 0; k < cTail; k++) {
            const rp = compQueue[k];
            removed[rp] = 1;
            data[rp * 4 + 3] = 0;
          }
        }
      }
    }
  }

  // Smooth anti-aliased perimeter despill & fringe cleanup
  for (let pass = 0; pass < 2; pass++) {
    const toClear = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (removed[p]) continue;
        const nearBg =
          removed[p - 1] || removed[p + 1] || removed[p - w] || removed[p + w];
        if (!nearBg) continue;

        const i = p * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        if (mode === 'magenta') {
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 52 && r > 125 && b > 125) {
            toClear.push(p);
          } else if (magentaExcess > 12) {
            const lum = Math.round(r * 0.22 + g * 0.56 + b * 0.22);
            data[i] = Math.min(r, lum);
            data[i + 2] = Math.min(b, lum);
            if (magentaExcess > 28) {
              data[i + 3] = Math.max(96, Math.round(255 - (magentaExcess - 28) * 4));
            }
          }
        } else if (mode === 'green') {
          const greenExcess = g - Math.max(r, b);
          if (greenExcess > 52 && g > 125) {
            toClear.push(p);
          } else if (greenExcess > 12) {
            const lum = Math.round((r + b) * 0.5);
            data[i + 1] = Math.min(g, lum);
            if (greenExcess > 28) {
              data[i + 3] = Math.max(96, Math.round(255 - (greenExcess - 28) * 4));
            }
          }
        } else {
          // Softly feather any bright white/grey anti-aliased fringe outside the dark ink outline
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (sat <= 16 && lum >= 188) {
            toClear.push(p);
          } else if (sat <= 16 && lum >= 145) {
            data[i + 3] = Math.min(data[i + 3], Math.max(80, Math.round((210 - lum) * 3.8)));
          }
        }
      }
    }
    for (const p of toClear) {
      removed[p] = 1;
      data[p * 4 + 3] = 0;
    }
  }
}

/**
 * Strips any thin horizontal black floor line / ground contact shadow beneath
 * or between the tires without ever slicing off the round bottoms of the tires.
 * Works on both raw high-res images and final 960x324 sprites.
 */
function removeThinFloorLine(data, w, h, bgMode = 'transparent', maxScanRowsOverride = 0) {
  const bounds = findOpaqueBounds(data, w, h);
  if (bounds.maxY <= bounds.minY) return false;

  const isBgColor =
    bgMode === 'magenta'
      ? (r, g, b) => isMagentaKey(r, g, b, false)
      : bgMode === 'green'
        ? (r, g, b) => isGreenKey(r, g, b, false)
        : bgMode === 'checkerboard'
          ? isCheckerboardBg
          : bgMode === 'white'
            ? isWhiteBg
            : () => false;

  const cropW = bounds.maxX - bounds.minX + 1;
  const cropH = bounds.maxY - bounds.minY + 1;
  const midStart = bounds.minX + Math.round(cropW * 0.42);
  const midEnd = bounds.minX + Math.round(cropW * 0.58);
  const maxFloorRows =
    maxScanRowsOverride > 0
      ? Math.min(maxScanRowsOverride, cropH - 1)
      : Math.max(16, Math.round(cropH * 0.075));

  // Find rows near the bottom that contain a dark horizontal ground shadow line
  // spanning across the open undercarriage gap between rear and front tires
  let floorTopY = bounds.maxY + 1;
  for (let y = bounds.maxY; y >= bounds.maxY - maxFloorRows; y--) {
    let midDark = 0;
    for (let x = midStart; x <= midEnd; x++) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 48) {
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum < 105) midDark++;
      }
    }
    if (midDark > Math.round((midEnd - midStart) * 0.26)) {
      floorTopY = y;
    } else if (floorTopY <= bounds.maxY) {
      break;
    }
  }

  if (floorTopY > bounds.maxY) return false;

  // Clear floor-line pixels ONLY where there is open air (transparent OR trapped
  // background color) just above the floor bar. This removes the entire horizontal
  // bar between, behind, and in front of the wheels while preserving round tires.
  const checkAboveOffset = Math.max(16, Math.round(cropH * 0.07));
  const clearFromY = Math.max(bounds.minY, floorTopY - 2);
  let clearedAny = false;

  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    let hasAirAbove = false;
    const probeTop = Math.max(bounds.minY, floorTopY - checkAboveOffset);
    for (let py = floorTopY - 2; py >= probeTop; py--) {
      const pi = (py * w + x) * 4;
      if (data[pi + 3] < 48 || isBgColor(data[pi], data[pi + 1], data[pi + 2])) {
        hasAirAbove = true;
        break;
      }
    }
    if (!hasAirAbove) continue;

    for (let y = clearFromY; y <= bounds.maxY; y++) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 0) {
        data[idx + 3] = 0;
        clearedAny = true;
      }
    }
  }

  // Strip any ultra-thin 1-3px ground shadow line overhanging below the tire tangents
  for (let y = bounds.maxY; y >= Math.max(bounds.minY, bounds.maxY - 3); y--) {
    let midCount = 0;
    for (let x = midStart; x <= midEnd; x++) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 48 && !isBgColor(data[idx], data[idx + 1], data[idx + 2])) {
        midCount++;
      }
    }
    if (midCount > 0) {
      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        data[(y * w + x) * 4 + 3] = 0;
      }
      clearedAny = true;
    }
  }

  // Strip any tiny disconnected bottom-tangent shadow nubs (<= 14px wide) in the bottom 5 rows
  for (let y = bounds.maxY; y >= Math.max(bounds.minY, bounds.maxY - 5); y--) {
    let x = bounds.minX;
    while (x <= bounds.maxX) {
      if (data[(y * w + x) * 4 + 3] <= 48) {
        x++;
        continue;
      }
      const runStart = x;
      while (x <= bounds.maxX && data[(y * w + x) * 4 + 3] > 48) x++;
      const runLen = x - runStart;
      if (runLen <= 14) {
        for (let rx = runStart; rx < x; rx++) {
          data[(y * w + rx) * 4 + 3] = 0;
        }
        clearedAny = true;
      }
    }
  }

  return clearedAny;
}

/**
 * Detects enclosed smoked cabin glass panes inside the upper greenhouse that
 * contain baked-in grey/dark checkerboard squares (Δlum ~ 8–38 in an 8–22px grid)
 * and applies a strictly glass-masked separable smoothing filter so the window
 * renders as silky uniform smoked tint while pillars, outlines, and seats stay sharp.
 */
function cleanWindowCheckerboard(data, w, h) {
  const bounds = findOpaqueBounds(data, w, h);
  if (bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) return false;

  const cropW = bounds.maxX - bounds.minX + 1;
  const cropH = bounds.maxY - bounds.minY + 1;
  const winMinY = bounds.minY + Math.round(cropH * 0.02);
  const winMaxY = bounds.minY + Math.round(cropH * 0.52);
  const winMinX = bounds.minX + Math.round(cropW * 0.1);
  const winMaxX = bounds.maxX - Math.round(cropW * 0.14);

  const isSmokedGlassPixel = (p) => {
    const i = p * 4;
    if (data[i + 3] < 180) return false;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC > 22) return false;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum >= 44 && lum <= 152;
  };

  const visited = new Uint8Array(w * h);
  const glassMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const minPaneArea = Math.max(260, Math.round(cropW * cropH * 0.0008));
  let cleanedPanes = 0;

  for (let y = winMinY; y <= winMaxY; y++) {
    for (let x = winMinX; x <= winMaxX; x++) {
      const startP = y * w + x;
      if (visited[startP] || !isSmokedGlassPixel(startP)) continue;

      let head = 0;
      let tail = 0;
      visited[startP] = 1;
      queue[tail++] = startP;

      let minCY = y;
      let maxCY = y;
      let borderTotal = 0;
      let borderDark = 0;
      let touchesOutside = false;

      while (head < tail) {
        const cp = queue[head++];
        const cx = cp % w;
        const cy = (cp - cx) / w;
        if (cy < minCY) minCY = cy;
        if (cy > maxCY) maxCY = cy;

        const neighbors = [
          cx > 0 ? cp - 1 : -1,
          cx + 1 < w ? cp + 1 : -1,
          cy > 0 ? cp - w : -1,
          cy + 1 < h ? cp + w : -1,
        ];

        for (const np of neighbors) {
          if (np < 0) {
            touchesOutside = true;
            continue;
          }
          const ni = np * 4;
          if (data[ni + 3] < 90) {
            touchesOutside = true;
            continue;
          }
          const nx = np % w;
          const ny = (np - nx) / w;
          if (
            ny >= winMinY &&
            ny <= winMaxY + 8 &&
            nx >= winMinX &&
            nx <= winMaxX &&
            isSmokedGlassPixel(np)
          ) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else {
            borderTotal++;
            const lum = 0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2];
            if (lum < 72) borderDark++;
          }
        }
      }

      // Valid enclosed cabin window pane: sizable area, upper greenhouse, bounded by dark trim
      if (
        !touchesOutside &&
        tail >= minPaneArea &&
        maxCY <= winMaxY + 6 &&
        borderTotal > 0 &&
        borderDark / borderTotal >= 0.48
      ) {
        // Measure local checkerboard step transitions inside this glass pane
        let stepCount = 0;
        let sampleCount = 0;
        for (let k = 0; k < tail; k += 3) {
          const gp = queue[k];
          const gx = gp % w;
          const gy = (gp - gx) / w;
          if (gx + 14 < w && gy + 14 < h) {
            const pRight = gp + 14;
            const pDown = gp + 14 * w;
            if (isSmokedGlassPixel(pRight) && isSmokedGlassPixel(pDown)) {
              sampleCount++;
              const l0 =
                0.299 * data[gp * 4] + 0.587 * data[gp * 4 + 1] + 0.114 * data[gp * 4 + 2];
              const lr =
                0.299 * data[pRight * 4] +
                0.587 * data[pRight * 4 + 1] +
                0.114 * data[pRight * 4 + 2];
              const ld =
                0.299 * data[pDown * 4] +
                0.587 * data[pDown * 4 + 1] +
                0.114 * data[pDown * 4 + 2];
              const dx = Math.abs(l0 - lr);
              const dy = Math.abs(l0 - ld);
              if ((dx >= 5 && dx <= 42) || (dy >= 5 && dy <= 42)) {
                stepCount++;
              }
            }
          }
        }

        // Smooth any glass pane exhibiting checkerboard contrast transitions
        if (sampleCount > 10 && stepCount / sampleCount >= 0.08) {
          for (let k = 0; k < tail; k++) {
            glassMask[queue[k]] = 1;
          }
          cleanedPanes++;
        }
      }
    }
  }

  if (cleanedPanes === 0) return false;

  // Apply 2 passes of strictly glass-masked separable bilateral box smoothing
  // (radius 22px in raw ~1584px image spans >1 full checkerboard cycle, canceling
  // alternating +A/-A tiles cleanly while preserving vertical glass sky-tint gradient
  // and keeping pillars/outlines/seats razor sharp).
  const radius = Math.max(14, Math.min(26, Math.round(cropW * 0.017)));
  const lumTol = 36;
  const temp = new Uint8Array(data.length);

  for (let pass = 0; pass < 2; pass++) {
    // Horizontal pass
    temp.set(data);
    for (let y = winMinY; y <= winMaxY + 6; y++) {
      for (let x = winMinX; x <= winMaxX; x++) {
        const p = y * w + x;
        if (!glassMask[p]) continue;
        const ci = p * 4;
        const cLum = 0.299 * data[ci] + 0.587 * data[ci + 1] + 0.114 * data[ci + 2];
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const x0 = Math.max(winMinX, x - radius);
        const x1 = Math.min(winMaxX, x + radius);
        for (let nx = x0; nx <= x1; nx++) {
          const np = y * w + nx;
          if (!glassMask[np]) continue;
          const ni = np * 4;
          const nLum = 0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2];
          if (Math.abs(nLum - cLum) > lumTol) continue;
          sumR += data[ni];
          sumG += data[ni + 1];
          sumB += data[ni + 2];
          count++;
        }
        if (count > 0) {
          temp[ci] = Math.round(sumR / count);
          temp[ci + 1] = Math.round(sumG / count);
          temp[ci + 2] = Math.round(sumB / count);
        }
      }
    }

    // Vertical pass
    data.set(temp);
    for (let y = winMinY; y <= winMaxY + 6; y++) {
      for (let x = winMinX; x <= winMaxX; x++) {
        const p = y * w + x;
        if (!glassMask[p]) continue;
        const ci = p * 4;
        const cLum = 0.299 * temp[ci] + 0.587 * temp[ci + 1] + 0.114 * temp[ci + 2];
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const y0 = Math.max(winMinY, y - radius);
        const y1 = Math.min(winMaxY + 6, y + radius);
        for (let ny = y0; ny <= y1; ny++) {
          const np = ny * w + x;
          if (!glassMask[np]) continue;
          const ni = np * 4;
          const nLum = 0.299 * temp[ni] + 0.587 * temp[ni + 1] + 0.114 * temp[ni + 2];
          if (Math.abs(nLum - cLum) > lumTol) continue;
          sumR += temp[ni];
          sumG += temp[ni + 1];
          sumB += temp[ni + 2];
          count++;
        }
        if (count > 0) {
          data[ci] = Math.round(sumR / count);
          data[ci + 1] = Math.round(sumG / count);
          data[ci + 2] = Math.round(sumB / count);
        }
      }
    }
  }

  return true;
}

/**
 * Removes tiny disconnected stray pixels/speckles (e.g. faint checkerboard smudges)
 * so findOpaqueBounds tightly hugs the true car silhouette.
 */
function removeIsolatedSpeckles(data, w, h) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);

  for (let p = 0; p < w * h; p++) {
    if (visited[p] || data[p * 4 + 3] <= 40) continue;
    let head = 0;
    let tail = 0;
    visited[p] = 1;
    queue[tail++] = p;

    while (head < tail) {
      const cp = queue[head++];
      const cx = cp % w;
      const cy = (cp - cx) / w;
      const neighbors = [
        cx > 0 ? cp - 1 : -1,
        cx + 1 < w ? cp + 1 : -1,
        cy > 0 ? cp - w : -1,
        cy + 1 < h ? cp + w : -1,
      ];
      for (const np of neighbors) {
        if (np >= 0 && !visited[np] && data[np * 4 + 3] > 40) {
          visited[np] = 1;
          queue[tail++] = np;
        }
      }
    }

    // Any tiny disconnected smudge (< 600 px on 1584x672 canvas) is noise, not the car
    if (tail < 600) {
      for (let k = 0; k < tail; k++) {
        data[queue[k] * 4 + 3] = 0;
      }
    }
  }
}

/**
 * Neutralizes subtle magenta bounce reflections inside dark smoked cabin glass
 * so tinted windows look like realistic motorsport dark slate glass.
 */
function neutralizeGlassMagentaTint(data, w, h) {
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (data[i + 3] < 90) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const magentaCast = Math.min(r, b) - g;
    if (r < 145 && b < 145 && magentaCast > 8) {
      const lum = Math.round(r * 0.28 + g * 0.52 + b * 0.2);
      data[i] = Math.max(0, Math.min(255, Math.round(lum * 0.88)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(lum * 0.95)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(lum * 1.08)));
    }
  }
}

function findOpaqueBounds(data, w, h) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > 90) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Automatically detects exact rear & front wheel axle centers and outer wheel radius
 * in 960x324 HD coordinates by combining lower-tire contact-patch centering with
 * 2D alloy/steel rim hub detection (accurate to ±1px across coupes, hatches & vans).
 */
function measureWheelAxlesHd(data, w, h) {
  const isOpaque = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    return data[(y * w + x) * 4 + 3] > 128;
  };

  const measureTireInBand = (xStart, xEnd) => {
    // 1. Find exact horizontal contact-patch center of the rubber tire near GROUND_Y
    let sumX = 0;
    let count = 0;
    for (let y = GROUND_Y - 10; y <= Math.min(h - 1, GROUND_Y); y++) {
      for (let x = xStart; x <= xEnd; x++) {
        if (isOpaque(x, y)) {
          sumX += x;
          count++;
        }
      }
    }
    const baseCx = count > 0 ? Math.round(sumX / count) : Math.round((xStart + xEnd) / 2);

    // 2. Initial chord estimate for search window scale
    const radii = [];
    for (const dh of [8, 12, 16, 20, 24]) {
      const y = GROUND_Y - dh;
      let leftX = baseCx;
      while (leftX > xStart && isOpaque(leftX - 1, y)) leftX--;
      let rightX = baseCx;
      while (rightX < xEnd && isOpaque(rightX + 1, y)) rightX++;
      const halfW = Math.min(baseCx - leftX, rightX - baseCx);
      if (halfW >= 14 && halfW <= 76) {
        const r = (halfW * halfW + dh * dh) / (2 * dh);
        if (r >= 32 && r <= 72) radii.push(r);
      }
    }
    radii.sort((a, b) => a - b);
    const approxR =
      radii.length > 0 ? Math.round(radii[Math.floor(radii.length / 2)]) : 56;
    const approxY = GROUND_Y - approxR;

    // 3. Refine exact vertical hub center (wheelY) using the bright metallic rim
    // inside the dark rubber tire ring (stays well clear of outer painted fenders)
    const rSearchX = Math.max(20, Math.min(48, Math.round(approxR * 0.78)));
    const rSearchY = Math.max(24, Math.min(54, Math.round(approxR * 0.92)));
    let topRimY = h;
    let botRimY = 0;
    let leftRimX = w;
    let rightRimX = 0;
    for (
      let y = Math.max(0, approxY - rSearchY);
      y <= Math.min(h - 1, approxY + rSearchY);
      y++
    ) {
      for (
        let x = Math.max(0, baseCx - rSearchX);
        x <= Math.min(w - 1, baseCx + rSearchX);
        x++
      ) {
        const i = (y * w + x) * 4;
        if (data[i + 3] < 200) continue;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum > 102) {
          if (y < topRimY) topRimY = y;
          if (y > botRimY) botRimY = y;
          if (x < leftRimX) leftRimX = x;
          if (x > rightRimX) rightRimX = x;
        }
      }
    }

    let cy = approxY;
    let cx = baseCx;
    if (botRimY > topRimY + 18 && rightRimX > leftRimX + 18) {
      const rimCy = Math.round((topRimY + botRimY) / 2);
      const rimCx = Math.round((leftRimX + rightRimX) / 2);
      // Accept rim vertical center when it sits cleanly inside tire bounds
      const candidateR = GROUND_Y - rimCy;
      if (candidateR >= 34 && candidateR <= 70) {
        cy = rimCy;
      }
      if (Math.abs(rimCx - baseCx) <= 2) {
        cx = rimCx;
      }
    }

    const radius = Math.max(34, Math.min(70, GROUND_Y - cy));
    return { cx, cy: GROUND_Y - radius, radius };
  };

  const rear = measureTireInBand(64, 460);
  const front = measureTireInBand(500, 896);
  const wheelRadius = Math.round((rear.radius + front.radius) / 2);
  const wheelY = GROUND_Y - wheelRadius;

  return {
    rearWheelX: rear.cx,
    frontWheelX: front.cx,
    wheelY,
    wheelRadius,
  };
}

async function processSingleSprite(fileName) {
  const modelId = resolveModelId(fileName);
  const srcPath = path.join(RAW_DIR, fileName);
  const outPath = path.join(OUT_DIR, `${modelId}.png`);

  let pipeline = sharp(srcPath).ensureAlpha();
  if (FLIP_HORIZONTAL_IDS.has(modelId)) {
    pipeline = pipeline.flop();
  }

  const { data: rawBuf, info } = await pipeline
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const data = Uint8Array.from(rawBuf);
  const rawOriginal = Uint8Array.from(rawBuf);

  const bgMode = detectBackgroundMode(data, w, h);
  removeBackgroundSmooth(data, w, h, bgMode, rawOriginal, modelId);
  const removedFloor = removeThinFloorLine(data, w, h, bgMode);
  if (removedFloor && bgMode !== 'transparent') {
    // Re-flood through the newly opened undercarriage gap between the two tires
    removeBackgroundSmooth(data, w, h, bgMode, rawOriginal, modelId);
  }
  if (bgMode === 'magenta') {
    neutralizeGlassMagentaTint(data, w, h);
  }
  const cleanedGlass = cleanWindowCheckerboard(data, w, h);
  removeIsolatedSpeckles(data, w, h);

  const bounds = findOpaqueBounds(data, w, h);
  if (bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) {
    throw new Error(`No opaque car pixels remained in ${fileName} (bgMode=${bgMode})`);
  }

  const cropW = bounds.maxX - bounds.minX + 1;
  const cropH = bounds.maxY - bounds.minY + 1;

  const scale = Math.min(MAX_CAR_W / cropW, MAX_CAR_H / cropH);
  const targetW = Math.max(1, Math.round(cropW * scale));
  const targetH = Math.max(1, Math.round(cropH * scale));

  // Extract tight cropped car & resize with Lanczos3 HD interpolation
  const resizedCarBuf = await sharp(Buffer.from(data), {
    raw: { width: w, height: h, channels: 4 },
  })
    .extract({ left: bounds.minX, top: bounds.minY, width: cropW, height: cropH })
    .resize({ width: targetW, height: targetH, kernel: sharp.kernel.lanczos3 })
    .raw()
    .toBuffer();

  const destX = Math.round((CANVAS_W - targetW) / 2);
  const destY = GROUND_Y - targetH + 1;

  // Composite onto clean 960x324 transparent HD canvas
  const canvasData = new Uint8Array(CANVAS_W * CANVAS_H * 4);
  for (let y = 0; y < targetH; y++) {
    const outY = destY + y;
    if (outY < 0 || outY >= CANVAS_H) continue;
    for (let x = 0; x < targetW; x++) {
      const outX = destX + x;
      if (outX < 0 || outX >= CANVAS_W) continue;
      const srcIdx = (y * targetW + x) * 4;
      const dstIdx = (outY * CANVAS_W + outX) * 4;
      let a = resizedCarBuf[srcIdx + 3];
      if (a < 18) a = 0;
      else if (a > 240) a = 255;
      canvasData[dstIdx] = resizedCarBuf[srcIdx];
      canvasData[dstIdx + 1] = resizedCarBuf[srcIdx + 1];
      canvasData[dstIdx + 2] = resizedCarBuf[srcIdx + 2];
      canvasData[dstIdx + 3] = a;
    }
  }

  // Final safety pass on bottom 18 rows of the 960x324 canvas to strip any
  // residual thin horizontal ground shadow line beneath or between the tires
  removeThinFloorLine(canvasData, CANVAS_W, CANVAS_H, 'transparent', 18);

  // Strip any tiny disconnected bottom-tangent ground-line nubs (<= 14px wide)
  for (let y = GROUND_Y + 2; y >= GROUND_Y - 4; y--) {
    if (y < 0 || y >= CANVAS_H) continue;
    let x = 0;
    while (x < CANVAS_W) {
      if (canvasData[(y * CANVAS_W + x) * 4 + 3] <= 48) {
        x++;
        continue;
      }
      const runStart = x;
      while (x < CANVAS_W && canvasData[(y * CANVAS_W + x) * 4 + 3] > 48) x++;
      if (x - runStart <= 14) {
        for (let rx = runStart; rx < x; rx++) {
          canvasData[(y * CANVAS_W + rx) * 4 + 3] = 0;
        }
      }
    }
  }

  const axles = measureWheelAxlesHd(canvasData, CANVAS_W, CANVAS_H);

  await sharp(Buffer.from(canvasData), {
    raw: { width: CANVAS_W, height: CANVAS_H, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(outPath);

  console.log(
    `[HD OK] ${modelId}.png (${bgMode}${FLIP_HORIZONTAL_IDS.has(modelId) ? ', flipped' : ''}${cleanedGlass ? ', glass-cleaned' : ''}${removedFloor ? ', floor-cleaned' : ''}) -> ${targetW}x${targetH} @ (${destX},${destY}) | rearX=${axles.rearWheelX}, frontX=${axles.frontWheelX}, wheelY=${axles.wheelY}, r=${axles.wheelRadius}`
  );

  return {
    modelId,
    spritePath: `./sprites/cars/${modelId}.png`,
    ...axles,
  };
}

async function processShowroomBackdropIfPresent() {
  const candidates = [];
  for (const dir of [RAW_DIR, path.resolve('public/sprites')]) {
    try {
      const entries = await fs.readdir(dir);
      for (const name of entries) {
        const ext = path.extname(name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;
        if (/^showroom[-_\s]*bg/i.test(path.basename(name, ext))) {
          candidates.push({ filePath: path.join(dir, name), ext });
        }
      }
    } catch {
      // ignore missing directory
    }
  }

  const showroomMetaPath = path.resolve('public/sprites/showroom.json');
  if (candidates.length === 0) {
    await fs.writeFile(
      showroomMetaPath,
      JSON.stringify({ bgPath: null }, null, 2),
      'utf-8'
    );
    return;
  }

  candidates.sort((a, b) => (EXT_PRIORITY[b.ext] ?? 0) - (EXT_PRIORITY[a.ext] ?? 0));
  const best = candidates[0];
  const outPath = path.resolve('public/sprites/showroom-bg.png');
  if (path.resolve(best.filePath) !== outPath) {
    await sharp(best.filePath)
      .resize(1280, 720, { fit: 'cover', position: 'centre', kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 9 })
      .toFile(outPath);
    console.log(`[SHOWROOM OK] showroom-bg.png (1280x720) <- ${path.basename(best.filePath)}`);
  }
  await fs.writeFile(
    showroomMetaPath,
    JSON.stringify({ bgPath: './sprites/showroom-bg.png' }, null, 2),
    'utf-8'
  );
}

const GARAGE_BACKDROP_IDS = [
  'garage-exterior-bg',
  'garage-interior-bg',
  'garage-night-meet-bg',
  'garage-lab-bg',
];

/**
 * Converts the 4 raw garage backdrops from assets/raw-backgrounds/ directly into
 * full-bleed opaque 1280x720 sRGB PNGs in public/sprites/ without any alpha
 * stripping, flood-fill, thresholding, or color remapping.
 */
async function processGarageBackdrops() {
  let entries = [];
  try {
    entries = await fs.readdir(RAW_BG_DIR);
  } catch {
    return;
  }

  for (const bgId of GARAGE_BACKDROP_IDS) {
    const matches = entries
      .filter((name) => {
        const ext = path.extname(name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) return false;
        const stem = path.basename(name, ext).toLowerCase();
        return stem === bgId;
      })
      .map((name) => ({
        name,
        ext: path.extname(name).toLowerCase(),
        filePath: path.join(RAW_BG_DIR, name),
      }));

    if (matches.length === 0) continue;
    matches.sort((a, b) => (EXT_PRIORITY[b.ext] ?? 0) - (EXT_PRIORITY[a.ext] ?? 0));
    const best = matches[0];
    const outPath = path.join(OUT_SPRITES_DIR, `${bgId}.png`);

    await sharp(best.filePath)
      .toColorspace('srgb')
      .removeAlpha()
      .resize(1280, 720, {
        fit: 'cover',
        position: 'centre',
        kernel: sharp.kernel.lanczos3,
      })
      .png({ compressionLevel: 9 })
      .toFile(outPath);

    console.log(`[GARAGE BG OK] ${bgId}.png (1280x720 opaque sRGB) <- ${best.name}`);
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await processShowroomBackdropIfPresent();
  await processGarageBackdrops();

  let files = [];
  try {
    files = await fs.readdir(RAW_DIR);
  } catch {
    console.log(`Raw sprites directory not found: ${RAW_DIR}`);
    return;
  }

  const candidateFiles = files
    .filter((f) => {
      const ext = path.extname(f).toLowerCase();
      if (!SUPPORTED_EXTS.has(ext)) return false;
      if (/^showroom[-_\s]*bg/i.test(path.basename(f, ext))) return false;
      return true;
    })
    .sort();

  // Deduplicate by modelId, always preferring newer .webp/.png over older .jpg
  const bestByModel = new Map();
  for (const file of candidateFiles) {
    const id = resolveModelId(file);
    const ext = path.extname(file).toLowerCase();
    const prio = EXT_PRIORITY[ext] ?? 0;
    const prev = bestByModel.get(id);
    if (!prev || prio > prev.prio) {
      bestByModel.set(id, { file, prio });
    }
  }

  const spriteFiles = Array.from(bestByModel.values())
    .map((v) => v.file)
    .sort();

  if (spriteFiles.length === 0) {
    console.log('No raw sprites found in assets/raw-sprites/.');
    return;
  }

  const manifest = {};
  for (const file of spriteFiles) {
    const info = await processSingleSprite(file);
    manifest[info.modelId] = info;
  }

  await fs.writeFile(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );
  console.log(
    `\nProcessed ${Object.keys(manifest).length} HD 960x324 car sprite(s) into ${OUT_DIR}`
  );
}

main().catch((err) => {
  console.error('Sprite processing failed:', err);
  process.exit(1);
});
