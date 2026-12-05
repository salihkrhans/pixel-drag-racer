import { PAINT_PRESET_MAP, WHEEL_PRESET_MAP } from '../data/starterData';
import {
  CAR_BLUEPRINTS,
  sampleContourY,
  type CarBlueprint,
} from './carBlueprints';
import type {
  CarBodyStyle,
  CarVisualConfig,
  CarVisualUpgrades,
  PaintColorId,
  PaintPreset,
  WheelStyleId,
} from '../types/game';

interface SpriteManifestEntry {
  modelId: string;
  spritePath: string;
  rearWheelX: number;
  frontWheelX: number;
  wheelY: number;
  wheelRadius: number;
}

export interface CarRenderState {
  visual: CarVisualConfig;
  /** Vehicle side-profile blueprint ID */
  bodyStyle?: CarBodyStyle;
  /** Visual upgrade cues from equipped performance parts */
  upgrades?: CarVisualUpgrades;
  /** Optional custom livery decals keyed by "x,y" in 320x108 logical decal grid */
  liveryPixels?: Record<string, string>;
  /** Wheel rotation angle in radians (clockwise positive) */
  wheelAngleRad: number;
  /** Optional angular speed (rad/s) for speed-dependent rotational spoke-blur arc */
  wheelSpinSpeed?: number;
  /** Subtle vertical chassis vibration offset */
  idleBouncePx?: number;
  /** Elapsed simulation seconds for subtle exhaust/light accents */
  elapsedSec?: number;
}

type RgbTuple = [number, number, number];

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const u = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

// Blueprint coordinates in carBlueprints.ts are authored in 320x108 and scaled 3x into 960x324 HD
const BP_SCALE = 3;

// Module-level HD PNG sprite preload cache
const spriteManifestMap = new Map<string, SpriteManifestEntry>();
const spriteImageCache = new Map<string, HTMLImageElement>();
const tintedSpriteCache = new Map<string, HTMLCanvasElement>();
const spriteBodyMaskCache = new Map<string, HTMLCanvasElement>();
const spriteLoadListeners = new Set<() => void>();
let manifestLoadStarted = false;

function notifySpriteListeners(): void {
  for (const fn of spriteLoadListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function preloadSpriteManifestOnce(): void {
  if (manifestLoadStarted || typeof window === 'undefined') return;
  manifestLoadStarted = true;

  fetch('./sprites/cars/manifest.json')
    .then((res) => (res.ok ? res.json() : null))
    .then((manifest: Record<string, SpriteManifestEntry> | null) => {
      if (!manifest || typeof manifest !== 'object') return;
      for (const entry of Object.values(manifest)) {
        if (!entry || !entry.modelId || !entry.spritePath) continue;
        spriteManifestMap.set(entry.modelId, entry);

        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          spriteImageCache.set(entry.modelId, img);
          notifySpriteListeners();
        };
        img.src = entry.spritePath;
      }
    })
    .catch(() => {
      // Seamlessly render HD 960x324 vector automotive blueprints if manifest is absent
    });
}

/**
 * Builds a fast per-sprite mask protecting enclosed headlight, foglight,
 * front grille, and taillight lens housings inside the front ~14.5% and rear ~11.5%
 * of the car's body length so dynamic body paint never bleeds onto crystal glass,
 * projector housings, or chrome trims.
 */
function buildLightHousingMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  bodyMinX: number,
  bodyMaxX: number,
  bodyMinY: number,
  bodyMaxY: number
): Uint8Array {
  const mask = new Uint8Array(w * h);
  const bodyW = Math.max(1, bodyMaxX - bodyMinX + 1);
  const bodyH = Math.max(1, bodyMaxY - bodyMinY + 1);

  const frontZoneMinX = Math.max(bodyMinX, Math.round(bodyMaxX - bodyW * 0.148));
  const frontZoneMinY = Math.round(bodyMinY + bodyH * 0.34);
  const frontZoneMaxY = Math.round(bodyMinY + bodyH * 0.82);
  const frontBeltMaxY = Math.round(bodyMinY + bodyH * 0.68);

  const rearZoneMaxX = Math.min(bodyMaxX, Math.round(bodyMinX + bodyW * 0.118));
  const rearZoneMinY = Math.round(bodyMinY + bodyH * 0.28);
  const rearZoneMaxY = Math.round(bodyMinY + bodyH * 0.68);

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);

  const scanZone = (zx0: number, zx1: number, zy0: number, zy1: number, isFront: boolean) => {
    for (let y = zy0; y <= zy1; y++) {
      for (let x = zx0; x <= zx1; x++) {
        const startP = y * w + x;
        if (visited[startP]) continue;
        const si = startP * 4;
        if (data[si + 3] < 80) continue;
        const sLum = (0.299 * data[si] + 0.587 * data[si + 1] + 0.114 * data[si + 2]) / 255;
        // Stop at dark ink bezels & rubber outlines that separate light housings from painted panels
        if (sLum < 0.34) continue;

        let head = 0;
        let tail = 0;
        visited[startP] = 1;
        queue[tail++] = startP;

        let escapesZone = false;
        let minCX = x;
        let maxCX = x;
        let minCY = y;
        let maxCY = y;

        while (head < tail) {
          const cp = queue[head++];
          const cx = cp % w;
          const cy = (cp - cx) / w;
          if (cx < minCX) minCX = cx;
          if (cx > maxCX) maxCX = cx;
          if (cy < minCY) minCY = cy;
          if (cy > maxCY) maxCY = cy;

          // If this bright region connects back into the main painted fender/bumper
          // beyond the light zone boundary, it is body paint, not a light lens!
          if (isFront ? cx <= zx0 : cx >= zx1) {
            escapesZone = true;
          }
          if (cy <= zy0 || cy >= zy1) {
            escapesZone = true;
          }

          const neighbors = [
            cx > 0 ? cp - 1 : -1,
            cx + 1 < w ? cp + 1 : -1,
            cy > 0 ? cp - w : -1,
            cy + 1 < h ? cp + w : -1,
          ];
          for (const np of neighbors) {
            if (np < 0 || visited[np]) continue;
            const nx = np % w;
            const ny = (np - nx) / w;
            if (nx < zx0 || nx > zx1 || ny < zy0 || ny > zy1) {
              const ni = np * 4;
              if (data[ni + 3] >= 80) {
                const nLum =
                  (0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2]) / 255;
                if (nLum >= 0.34) escapesZone = true;
              }
              continue;
            }
            const ni = np * 4;
            if (data[ni + 3] < 80) continue;
            const nLum =
              (0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2]) / 255;
            if (nLum >= 0.34) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          }
        }

        // Enclosed headlight/taillight lens in beltline zone, OR compact lower foglight (< 550px)
        // Below beltline, larger painted lower bumper valences (e.g. Foxbody chin under rub-strip) must tint!
        const compW = maxCX - minCX + 1;
        const compH = maxCY - minCY + 1;
        const isLowerBumperRegion = isFront && minCY > frontBeltMaxY;
        const maxAllowedArea = isLowerBumperRegion ? 550 : 5200;
        if (
          !escapesZone &&
          tail >= 12 &&
          tail <= maxAllowedArea &&
          compW <= bodyW * 0.14 &&
          compH <= bodyH * 0.42
        ) {
          for (let k = 0; k < tail; k++) {
            const mp = queue[k];
            mask[mp] = 1;
            // Also protect 1px anti-aliased edge around the lens interior
            const mx = mp % w;
            const my = (mp - mx) / w;
            if (mx > 0) mask[mp - 1] = 1;
            if (mx + 1 < w) mask[mp + 1] = 1;
            if (my > 0) mask[mp - w] = 1;
            if (my + 1 < h) mask[mp + w] = 1;
          }
        }
      }
    }
  };

  scanZone(frontZoneMinX, bodyMaxX, frontZoneMinY, frontZoneMaxY, true);
  scanZone(bodyMinX, rearZoneMaxX, rearZoneMinY, rearZoneMaxY, false);
  return mask;
}

/**
 * Detects large matte dark charcoal/black plastic & rubber components
 * (bumpers on fiat-uno, lower cladding on ford-transit, moldings on fiat-fiorino
 * & mustang-fox, whale-tail rubber lip & bumper bellows on stuttgart-930, and
 * dark B-pillars / window frames across all 19 vehicles) where sat < 16 and
 * lum < 0.36 so they stay true matte charcoal/black instead of absorbing body paint.
 */
function buildDarkPlasticTrimMask(
  data: Uint8ClampedArray,
  w: number,
  h: number
): Uint8Array {
  const mask = new Uint8Array(w * h);
  const isDarkNeutral = new Uint8Array(w * h);

  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (data[i + 3] < 48) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (sat < 16 && lum > 0.08 && lum < 0.36) {
      isDarkNeutral[p] = 1;
    }
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);

  for (let p = 0; p < w * h; p++) {
    if (!isDarkNeutral[p] || visited[p]) continue;
    let head = 0;
    let tail = 0;
    visited[p] = 1;
    queue[tail++] = p;

    while (head < tail) {
      const cp = queue[head++];
      const cx = cp % w;
      const cy = (cp - cx) / w;
      if (cx > 0 && isDarkNeutral[cp - 1] && !visited[cp - 1]) {
        visited[cp - 1] = 1;
        queue[tail++] = cp - 1;
      }
      if (cx + 1 < w && isDarkNeutral[cp + 1] && !visited[cp + 1]) {
        visited[cp + 1] = 1;
        queue[tail++] = cp + 1;
      }
      if (cy > 0 && isDarkNeutral[cp - w] && !visited[cp - w]) {
        visited[cp - w] = 1;
        queue[tail++] = cp - w;
      }
      if (cy + 1 < h && isDarkNeutral[cp + w] && !visited[cp + w]) {
        visited[cp + w] = 1;
        queue[tail++] = cp + w;
      }
    }

    // Genuine matte black/charcoal plastic parts, moldings, bumpers, cladding & B-pillars
    // form cohesive regions (>= 60px); thin 1-3px dark metallic creases stay paint-tinted.
    if (tail >= 60) {
      for (let k = 0; k < tail; k++) {
        mask[queue[k]] = 1;
      }
    }
  }

  return mask;
}

/**
 * Detects each sprite's enclosed side-mirror housing cap near the front corner of
 * the greenhouse so custom livery stripes & decals never paint over side mirrors.
 */
function buildSideMirrorMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  bodyMinX: number,
  bodyMaxX: number,
  bodyMinY: number,
  bodyMaxY: number,
  bpMirrorX: number,
  bpMirrorY: number
): Uint8Array {
  const mask = new Uint8Array(w * h);
  const bodyW = Math.max(1, bodyMaxX - bodyMinX + 1);
  const bodyH = Math.max(1, bodyMaxY - bodyMinY + 1);

  // 1. Detect enclosed bright mirror-cap components inside the front window-corner zone
  const mx0 = Math.round(bodyMinX + bodyW * 0.48);
  const mx1 = Math.round(bodyMaxX - bodyW * 0.16);
  const my0 = Math.round(bodyMinY + bodyH * 0.22);
  const my1 = Math.round(bodyMinY + bodyH * 0.56);

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);

  for (let y = my0; y <= my1; y++) {
    for (let x = mx0; x <= mx1; x++) {
      const startP = y * w + x;
      if (visited[startP]) continue;
      const si = startP * 4;
      if (data[si + 3] < 80) continue;
      const sLum = (0.299 * data[si] + 0.587 * data[si + 1] + 0.114 * data[si + 2]) / 255;
      if (sLum < 0.36) continue;

      let head = 0;
      let tail = 0;
      visited[startP] = 1;
      queue[tail++] = startP;

      let escapes = false;
      let minCX = x;
      let maxCX = x;
      let minCY = y;
      let maxCY = y;

      while (head < tail) {
        const cp = queue[head++];
        const cx = cp % w;
        const cy = (cp - cx) / w;
        if (cx < minCX) minCX = cx;
        if (cx > maxCX) maxCX = cx;
        if (cy < minCY) minCY = cy;
        if (cy > maxCY) maxCY = cy;
        if (cx <= mx0 || cx >= mx1 || cy <= my0 || cy >= my1) {
          escapes = true;
        }
        const neighbors = [
          cx > 0 ? cp - 1 : -1,
          cx + 1 < w ? cp + 1 : -1,
          cy > 0 ? cp - w : -1,
          cy + 1 < h ? cp + w : -1,
        ];
        for (const np of neighbors) {
          if (np < 0 || visited[np]) continue;
          const nx = np % w;
          const ny = (np - nx) / w;
          if (nx < mx0 || nx > mx1 || ny < my0 || ny > my1) {
            escapes = true;
            continue;
          }
          const ni = np * 4;
          if (data[ni + 3] < 80) continue;
          const nLum =
            (0.299 * data[ni] + 0.587 * data[ni + 1] + 0.114 * data[ni + 2]) / 255;
          if (nLum >= 0.36) {
            visited[np] = 1;
            queue[tail++] = np;
          }
        }
      }

      // Compact enclosed side-mirror cap bounded cleanly by dark outline (25..2400px)
      const compW = maxCX - minCX + 1;
      const compH = maxCY - minCY + 1;
      if (!escapes && tail >= 25 && tail <= 2400 && compW <= 72 && compH <= 56) {
        for (let k = 0; k < tail; k++) {
          const mp = queue[k];
          mask[mp] = 1;
          const px = mp % w;
          const py = (mp - px) / w;
          if (px > 0) mask[mp - 1] = 1;
          if (px + 1 < w) mask[mp + 1] = 1;
          if (py > 0) mask[mp - w] = 1;
          if (py + 1 < h) mask[mp + w] = 1;
        }
      }
    }
  }

  // 2. Also guard a compact ellipse around the blueprint's side-mirror anchor
  const mcx = bpMirrorX * BP_SCALE + 14;
  const mcy = bpMirrorY * BP_SCALE + 14;
  const rx = 24;
  const ry = 18;
  for (let y = Math.max(0, mcy - ry); y <= Math.min(h - 1, mcy + ry); y++) {
    for (let x = Math.max(0, mcx - rx); x <= Math.min(w - 1, mcx + rx); x++) {
      const dx = (x - mcx) / rx;
      const dy = (y - mcy) / ry;
      if (dx * dx + dy * dy <= 1) {
        mask[y * w + x] = 1;
      }
    }
  }

  return mask;
}

function getOrBuildTintedPngSprite(
  spriteId: string,
  img: HTMLImageElement,
  paintId: PaintColorId,
  paint: PaintPreset,
  axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number },
  mirrorAnchor: { x: number; y: number }
): HTMLCanvasElement {
  const cacheKey = `${spriteId}:${paintId}`;
  const cached = tintedSpriteCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = PixelArtCarRenderer.SPRITE_WIDTH;
  canvas.height = PixelArtCarRenderer.SPRITE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;

  const cShadow = hexToRgb(paint.palette.shadow);
  const cBase = hexToRgb(paint.palette.base);
  const cHi = hexToRgb(paint.palette.highlight);

  // Rich saturated deep shadow for dark metallic body creases (never muddy grey)
  const cDeepSaturated: RgbTuple = [
    Math.round(cBase[0] * 0.24),
    Math.round(cBase[1] * 0.24),
    Math.round(cBase[2] * 0.24),
  ];
  // Paint-tinted glossy metallic specular highlight (never raw #ffffff white-out lines)
  const cPaintSpecular: RgbTuple = lerpRgb(cBase, [255, 255, 255], 0.52);

  // Perceptual luminance of the selected base paint (detects Championship White / light silver)
  const paintLum = (0.299 * cBase[0] + 0.587 * cBase[1] + 0.114 * cBase[2]) / 255;
  const isLightWhitePaint = paintLum > 0.78;

  const wheelClearR = axles.wheelRadius + 4;
  const wheelClearRSq = wheelClearR * wheelClearR;
  const w = canvas.width;
  const h = canvas.height;

  // Measure exact opaque body silhouette bounds for proportional light/greenhouse zoning
  let bodyMinX = w;
  let bodyMaxX = 0;
  let bodyMinY = h;
  let bodyMaxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 60) {
        if (x < bodyMinX) bodyMinX = x;
        if (x > bodyMaxX) bodyMaxX = x;
        if (y < bodyMinY) bodyMinY = y;
        if (y > bodyMaxY) bodyMaxY = y;
      }
    }
  }
  const bodyW = Math.max(1, bodyMaxX - bodyMinX + 1);
  const bodyH = Math.max(1, bodyMaxY - bodyMinY + 1);
  const greenhouseMaxY = bodyMinY + Math.round(bodyH * 0.49);
  const frontLightZoneX = bodyMaxX - Math.round(bodyW * 0.145);
  const rearLightZoneX = bodyMinX + Math.round(bodyW * 0.115);
  const beltMinY = bodyMinY + Math.round(bodyH * 0.34);
  const beltMaxY = bodyMinY + Math.round(bodyH * 0.78);

  const lightHousingMask = buildLightHousingMask(
    data,
    w,
    h,
    bodyMinX,
    bodyMaxX,
    bodyMinY,
    bodyMaxY
  );
  const darkPlasticTrimMask = buildDarkPlasticTrimMask(data, w, h);

  // Build reusable paintable-metal body mask once per spriteId so custom liveries
  // & racing stripes strictly clip to painted metal panels (excluding windows, side mirrors,
  // headlights, taillights, dark plastic trims, and wheel wells)
  const needsBodyMask = !spriteBodyMaskCache.has(spriteId);
  const sideMirrorMask = needsBodyMask
    ? buildSideMirrorMask(
        data,
        w,
        h,
        bodyMinX,
        bodyMaxX,
        bodyMinY,
        bodyMaxY,
        mirrorAnchor.x,
        mirrorAnchor.y
      )
    : null;
  let maskData: Uint8ClampedArray | null = null;
  let maskCanvas: HTMLCanvasElement | null = null;
  let maskCtx: CanvasRenderingContext2D | null = null;
  let maskImgData: ImageData | null = null;
  if (needsBodyMask) {
    maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    maskCtx = maskCanvas.getContext('2d');
    if (maskCtx) {
      maskImgData = maskCtx.createImageData(w, h);
      maskData = maskImgData.data;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      const a = data[idx + 3];
      if (a < 24) continue;

      // Protect dynamic wheel-well regions
      const drx = x - axles.rearWheelX;
      const dry = y - axles.wheelY;
      if (drx * drx + dry * dry <= wheelClearRSq) continue;
      const dfx = x - axles.frontWheelX;
      if (dfx * dfx + dry * dry <= wheelClearRSq) continue;

      // Protect enclosed headlight, foglight, chrome grille & taillight lens assemblies
      if (lightHousingMask[p]) continue;

      // Protect matte black/charcoal plastic bumpers, lower cladding, moldings,
      // rubber spoiler lips & B-pillars so they stay neutral charcoal/black
      if (darkPlasticTrimMask[p]) continue;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Keep true black ink outlines & deep panel seams crisp black
      if (lum <= 0.15) continue;

      // Preserve smoked cabin glass, dark pillars, Fiorino roof rails & NSX-R black canopy roof
      if (y <= greenhouseMaxY) {
        if (lum < 0.54 && sat < 24) continue;
        if (lum < 0.54 && r > g + 8 && b > g + 6) continue;
        if (lum < 0.66 && b > r + 10 && b > g + 4) continue;
      }

      // Preserve red taillights, amber side markers, turn signals & colored emblems
      if (r > g + 16 && r > b + 16) continue;
      if (r > b + 24 && g > b + 12) continue;
      if (sat > 42) continue;

      // Extra protection in front headlight & rear taillight beltline zones for crystal/chrome glass
      if (
        (x >= frontLightZoneX || x <= rearLightZoneX) &&
        y >= beltMinY &&
        y <= beltMaxY
      ) {
        if (r > g + 14) continue;
        if (sat < 28 && lum < 0.44) continue;
      }

      // Record paintable metal pixels (excluding side mirrors & deep outline seams) for livery clipping
      if (maskData && lum >= 0.26 && (!sideMirrorMask || !sideMirrorMask[p])) {
        maskData[idx] = 255;
        maskData[idx + 1] = 255;
        maskData[idx + 2] = 255;
        maskData[idx + 3] = lum < 0.34 ? Math.round(((lum - 0.26) / 0.08) * a) : a;
      }

      let tr: number;
      let tg: number;
      let tb: number;

      if (isLightWhitePaint) {
        // Sculptural white / light silver metallic shading across 0.58 -> 0.98 luminance
        // so door seams, fender flares, and body contours stay crisp instead of flat white
        const t = Math.max(0, Math.min(1, (lum - 0.16) / 0.82));
        const targetLum =
          lum < 0.34
            ? 0.26 + ((lum - 0.16) / 0.18) * 0.32
            : 0.58 + Math.pow(Math.max(0, Math.min(1, (lum - 0.34) / 0.64)), 0.88) * 0.4;
        const scale = targetLum / Math.max(0.1, paintLum);
        // Subtle warm pearl tint from Championship White base
        tr = Math.max(0, Math.min(255, Math.round(cBase[0] * scale)));
        tg = Math.max(0, Math.min(255, Math.round(cBase[1] * scale)));
        tb = Math.max(0, Math.min(255, Math.round(cBase[2] * scale)));
        if (t > 0.88) {
          const specMix = ((t - 0.88) / 0.12) * 0.35;
          tr = Math.round(tr + (252 - tr) * specMix);
          tg = Math.round(tg + (252 - tg) * specMix);
          tb = Math.round(tb + (250 - tb) * specMix);
        }
      } else {
        // Rich metallic clear-coat ramp with saturated deep creases (lum 0.16..0.34)
        // and smooth paint-tinted specular highlights (never jagged white lines!)
        let rgb: RgbTuple;
        if (lum < 0.34) {
          // Deep saturated dark paint crease (paintColor * 0.24 -> shadow), zero muddy grey
          const u = Math.max(0, Math.min(1, (lum - 0.15) / 0.19));
          rgb = lerpRgb(cDeepSaturated, cShadow, u);
        } else if (lum < 0.62) {
          const u = (lum - 0.34) / 0.28;
          rgb = lerpRgb(cShadow, cBase, u);
        } else if (lum < 0.84) {
          const u = (lum - 0.62) / 0.22;
          rgb = lerpRgb(cBase, cHi, u);
        } else {
          // Smooth glossy metallic clear-coat reflection toward paint-tinted specular
          const u = Math.min(1, (lum - 0.84) / 0.16);
          const smoothU = u * u * (3 - 2 * u);
          rgb = lerpRgb(cHi, cPaintSpecular, smoothU * 0.88);
        }

        // Subtle perceptual depth boost keeping sculpted fender & door curves rich
        const depthGain = 0.94 + 0.12 * Math.max(0, Math.min(1, (lum - 0.25) / 0.7));
        tr = Math.min(255, Math.round(rgb[0] * depthGain));
        tg = Math.min(255, Math.round(rgb[1] * depthGain));
        tb = Math.min(255, Math.round(rgb[2] * depthGain));
      }

      data[idx] = tr;
      data[idx + 1] = tg;
      data[idx + 2] = tb;
    }
  }

  if (maskCanvas && maskCtx && maskImgData) {
    maskCtx.putImageData(maskImgData, 0, 0);
    spriteBodyMaskCache.set(spriteId, maskCanvas);
  }

  ctx.putImageData(imgData, 0, 0);
  tintedSpriteCache.set(cacheKey, canvas);
  return canvas;
}

/**
 * High-Definition 960x324 2D Automotive Side-Profile Renderer & PNG Sprite Compositor.
 * Renders smooth anti-aliased multi-stage metallic clear-coat gradients, sky-horizon
 * reflections, 132x132 forged wheels with cross-drilled/slotted ventilated steel rotors
 * & multi-piston Brembo calipers, woven carbon fiber parts, aluminum intercoolers,
 * heat-blued titanium exhausts, and dynamic custom liveries.
 */
export class PixelArtCarRenderer {
  public static readonly SPRITE_WIDTH = 960;
  public static readonly SPRITE_HEIGHT = 324;
  public static readonly GROUND_Y = 300;
  public static readonly REAR_WHEEL_X = 216;
  public static readonly FRONT_WHEEL_X = 732;
  public static readonly WHEEL_RADIUS = 66; // 132x132 HD wheels
  public static readonly WHEEL_CENTER_Y =
    PixelArtCarRenderer.GROUND_Y - PixelArtCarRenderer.WHEEL_RADIUS; // 234

  /** Logical decal grid dimensions used by LiveryEditorModal (scaled 3x onto 960x324) */
  public static readonly LIVERY_GRID_WIDTH = 320;
  public static readonly LIVERY_GRID_HEIGHT = 108;

  /** Exhaust tip anchor in 960x324 HD sprite coordinates */
  public static readonly EXHAUST_TIP_X = 36;
  public static readonly EXHAUST_TIP_Y = 240;
  /** Headlight emitter anchor in 960x324 HD sprite coordinates */
  public static readonly HEADLIGHT_X = 894;
  public static readonly HEADLIGHT_Y = 174;

  /** Converts CarVisualConfig.rideHeightPx (-4..+4) into 960x324 HD vertical offset */
  public static getRideShiftY(rideHeightPx: number, idleBouncePx = 0): number {
    return Math.round(-rideHeightPx * 4.5 + idleBouncePx * 3);
  }

  public static onSpriteLoaded(listener: () => void): () => void {
    preloadSpriteManifestOnce();
    spriteLoadListeners.add(listener);
    return () => {
      spriteLoadListeners.delete(listener);
    };
  }

  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly chassisCanvas: HTMLCanvasElement;
  private readonly chassisCtx: CanvasRenderingContext2D;
  private readonly liveryCanvas: HTMLCanvasElement;
  private readonly liveryCtx: CanvasRenderingContext2D;
  private readonly carbonPattern: CanvasPattern | null;

  constructor() {
    preloadSpriteManifestOnce();

    this.offscreen = document.createElement('canvas');
    this.offscreen.width = PixelArtCarRenderer.SPRITE_WIDTH;
    this.offscreen.height = PixelArtCarRenderer.SPRITE_HEIGHT;
    const offCtx = this.offscreen.getContext('2d');
    if (!offCtx) {
      throw new Error('Failed to initialize HD offscreen 2D context');
    }
    offCtx.imageSmoothingEnabled = true;
    offCtx.imageSmoothingQuality = 'high';
    this.offCtx = offCtx;

    this.chassisCanvas = document.createElement('canvas');
    this.chassisCanvas.width = PixelArtCarRenderer.SPRITE_WIDTH;
    this.chassisCanvas.height = PixelArtCarRenderer.SPRITE_HEIGHT;
    const chassisCtx = this.chassisCanvas.getContext('2d');
    if (!chassisCtx) {
      throw new Error('Failed to initialize HD chassis 2D context');
    }
    chassisCtx.imageSmoothingEnabled = true;
    chassisCtx.imageSmoothingQuality = 'high';
    this.chassisCtx = chassisCtx;

    this.liveryCanvas = document.createElement('canvas');
    this.liveryCanvas.width = PixelArtCarRenderer.SPRITE_WIDTH;
    this.liveryCanvas.height = PixelArtCarRenderer.SPRITE_HEIGHT;
    const liveryCtx = this.liveryCanvas.getContext('2d');
    if (!liveryCtx) {
      throw new Error('Failed to initialize HD livery 2D context');
    }
    liveryCtx.imageSmoothingEnabled = true;
    liveryCtx.imageSmoothingQuality = 'high';
    this.liveryCtx = liveryCtx;

    // Pre-build subtle diagonal woven carbon-fiber pattern tile (8x8)
    const tile = document.createElement('canvas');
    tile.width = 8;
    tile.height = 8;
    const tctx = tile.getContext('2d');
    if (tctx) {
      tctx.fillStyle = '#141922';
      tctx.fillRect(0, 0, 8, 8);
      tctx.fillStyle = '#252e3e';
      tctx.fillRect(0, 0, 4, 2);
      tctx.fillRect(4, 2, 4, 2);
      tctx.fillRect(0, 4, 4, 2);
      tctx.fillRect(4, 6, 4, 2);
      tctx.fillStyle = '#364257';
      tctx.fillRect(0, 0, 2, 1);
      tctx.fillRect(4, 2, 2, 1);
      tctx.fillRect(0, 4, 2, 1);
      tctx.fillRect(4, 6, 2, 1);
    }
    this.carbonPattern = chassisCtx.createPattern(tile, 'repeat');
  }

  public renderReflectionTo(
    targetCtx: CanvasRenderingContext2D,
    destX: number,
    floorY: number,
    state: CarRenderState,
    scale = 1,
    alpha = 0.24
  ): void {
    this.composeCarToOffscreen(state, false);

    targetCtx.save();
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'high';
    const drawW = this.offscreen.width * scale;
    const drawH = this.offscreen.height * scale;
    const reflScaleY = 0.56;

    targetCtx.beginPath();
    targetCtx.rect(
      destX - 8,
      floorY,
      drawW + 16,
      drawH * reflScaleY + 8
    );
    targetCtx.clip();

    targetCtx.globalAlpha = alpha;
    targetCtx.translate(destX, floorY);
    targetCtx.scale(1, -reflScaleY);
    targetCtx.drawImage(
      this.offscreen,
      0,
      -PixelArtCarRenderer.GROUND_Y * scale,
      drawW,
      drawH
    );
    targetCtx.restore();
  }

  public renderTo(
    targetCtx: CanvasRenderingContext2D,
    destX: number,
    destY: number,
    state: CarRenderState,
    scale = 1
  ): void {
    this.composeCarToOffscreen(state, true);

    targetCtx.save();
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'high';
    const drawW = this.offscreen.width * scale;
    const drawH = this.offscreen.height * scale;
    targetCtx.drawImage(this.offscreen, destX, destY, drawW, drawH);
    targetCtx.restore();
  }

  private composeCarToOffscreen(
    state: CarRenderState,
    includeGroundShadow: boolean
  ): void {
    const ctx = this.offCtx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, this.offscreen.width, this.offscreen.height);

    const paint = PAINT_PRESET_MAP[state.visual.paintColorId];
    const upgrades: CarVisualUpgrades = state.upgrades ?? {
      intercoolerSize: 'none',
      hasTitaniumExhaust: false,
      hasCarbonHood: false,
      hasCarbonWing: state.visual.carbonWingEnabled,
    };
    const bodyStyle: CarBodyStyle = state.bodyStyle ?? 'kanjo-coupe';
    const bp = CAR_BLUEPRINTS[bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
    const rideShiftY = PixelArtCarRenderer.getRideShiftY(
      state.visual.rideHeightPx,
      state.idleBouncePx ?? 0
    );

    const pngSprite = spriteImageCache.get(bp.spriteId);
    const manifestAxles = spriteManifestMap.get(bp.spriteId);
    const axles = pngSprite
      ? {
          rearWheelX: manifestAxles?.rearWheelX ?? bp.rearWheelX,
          frontWheelX: manifestAxles?.frontWheelX ?? bp.frontWheelX,
          wheelY: manifestAxles?.wheelY ?? bp.wheelY,
          wheelRadius: manifestAxles?.wheelRadius ?? bp.wheelRadius,
        }
      : {
          rearWheelX: PixelArtCarRenderer.REAR_WHEEL_X,
          frontWheelX: PixelArtCarRenderer.FRONT_WHEEL_X,
          wheelY: PixelArtCarRenderer.WHEEL_CENTER_Y,
          wheelRadius: PixelArtCarRenderer.WHEEL_RADIUS,
        };

    // Layer 1: Soft multi-stage HD ground contact shadow
    if (includeGroundShadow) {
      this.drawGroundShadowHd(ctx, state.visual.rideHeightPx, bp, axles);
    }

    // Layer 2: Deep recessed wheel-well arch liners & aftermarket exhaust tip
    this.drawWheelWellBackingsHd(ctx, rideShiftY, axles);
    const exhaustLevel: 0 | 1 | 2 =
      upgrades.exhaustLevel ?? (upgrades.hasTitaniumExhaust ? 2 : 0);
    if (pngSprite) {
      // HD PNG sprites keep their clean factory rear bumper when stock exhaust is equipped;
      // only render a compact proportional aftermarket tip when upgraded.
      if (exhaustLevel > 0) {
        this.drawAftermarketExhaustTipHd(
          ctx,
          bp.exhaustX,
          bp.exhaustY + rideShiftY,
          exhaustLevel === 2,
          state.elapsedSec ?? 0
        );
      }
    } else {
      this.drawExhaustHd(
        ctx,
        rideShiftY,
        state.elapsedSec ?? 0,
        upgrades.hasTitaniumExhaust,
        bp.rearX * BP_SCALE
      );
    }

    // Layer 3: Ultra-detailed 132x132 spinning wheels, cross-drilled/slotted rotors & Brembo calipers
    const wheelSpinSpeed = state.wheelSpinSpeed ?? 0;
    this.drawWheelAssemblyHd(
      ctx,
      axles.rearWheelX,
      axles.wheelY,
      axles.wheelRadius,
      state.visual.wheelStyleId,
      state.visual.caliperColor,
      state.wheelAngleRad,
      false,
      wheelSpinSpeed
    );
    this.drawWheelAssemblyHd(
      ctx,
      axles.frontWheelX,
      axles.wheelY,
      axles.wheelRadius,
      state.visual.wheelStyleId,
      state.visual.caliperColor,
      state.wheelAngleRad,
      true,
      wheelSpinSpeed
    );

    // Layer 4: HD PNG Sprite Compositor OR Smooth HD 2D Automotive Blueprint Renderer
    if (pngSprite) {
      this.renderPngChassisHd(
        bp,
        pngSprite,
        state.visual.paintColorId,
        paint,
        state.visual.headlightsOn,
        rideShiftY,
        upgrades,
        axles,
        state.liveryPixels
      );
    } else {
      this.renderBlueprintChassisHd(
        paint,
        state.visual.headlightsOn,
        rideShiftY,
        upgrades,
        bp,
        axles,
        state.liveryPixels
      );
    }

    ctx.drawImage(this.chassisCanvas, 0, 0);

    // Layer 5: Opaque rotor backing + crisp rotating alloy wheel assembly clipped strictly
    // inside (rearWheelX/frontWheelX, wheelY, wheelRadius * 0.76) so static PNG spokes never ghost through
    this.drawDynamicWheelFaceOverlayHd(
      ctx,
      axles.rearWheelX,
      axles.wheelY,
      axles.wheelRadius,
      state.visual.wheelStyleId,
      state.visual.caliperColor,
      state.wheelAngleRad,
      false,
      wheelSpinSpeed
    );
    this.drawDynamicWheelFaceOverlayHd(
      ctx,
      axles.frontWheelX,
      axles.wheelY,
      axles.wheelRadius,
      state.visual.wheelStyleId,
      state.visual.caliperColor,
      state.wheelAngleRad,
      true,
      wheelSpinSpeed
    );
  }

  private drawGroundShadowHd(
    ctx: CanvasRenderingContext2D,
    rideHeightPx: number,
    bp: CarBlueprint,
    axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number }
  ): void {
    const gy = PixelArtCarRenderer.GROUND_Y;
    const tightness = Math.max(-4, Math.min(4, rideHeightPx));
    const leftX = Math.max(12, bp.rearX * BP_SCALE - 22);
    const rightX = Math.min(948, bp.frontX * BP_SCALE + 22);
    const centerX = (leftX + rightX) * 0.5;
    const radiusX = (rightX - leftX) * 0.52;

    // Soft elliptical underbody ambient shadow gradient
    ctx.save();
    const grad = ctx.createRadialGradient(
      centerX,
      gy + 3,
      radiusX * 0.12,
      centerX,
      gy + 3,
      radiusX
    );
    grad.addColorStop(0, `rgba(2, 4, 9, ${(0.86 - tightness * 0.02).toFixed(2)})`);
    grad.addColorStop(0.7, `rgba(4, 7, 13, ${(0.56 - tightness * 0.025).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(4, 7, 13, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(centerX, gy + 4, radiusX, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Solid dark tire contact patches grounding both wheels firmly
    for (const wx of [axles.rearWheelX, axles.frontWheelX]) {
      ctx.fillStyle = 'rgba(2, 3, 7, 0.94)';
      ctx.beginPath();
      ctx.ellipse(wx, gy + 2, axles.wheelRadius * 0.88, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWheelWellBackingsHd(
    ctx: CanvasRenderingContext2D,
    shiftY: number,
    axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number }
  ): void {
    const archY = axles.wheelY + shiftY;
    const cavityR = axles.wheelRadius + 10;
    for (const wx of [axles.rearWheelX, axles.frontWheelX]) {
      const grad = ctx.createRadialGradient(wx, archY, cavityR * 0.4, wx, archY, cavityR);
      grad.addColorStop(0, '#04060a');
      grad.addColorStop(0.85, '#090d14');
      grad.addColorStop(1, '#121824');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(wx, archY + 6, cavityR, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
  }

  /**
   * Compact, proportional angled aftermarket exhaust tip anchored cleanly at
   * each HD sprite's exact rear bumper lower edge (only shown when Paslanmaz
   * Spor Egzoz or Titanyum Düz Boru is installed).
   */
  private drawAftermarketExhaustTipHd(
    ctx: CanvasRenderingContext2D,
    anchorX: number,
    anchorY: number,
    isTitanium: boolean,
    elapsedSec: number
  ): void {
    const tipW = isTitanium ? 26 : 22;
    const tipH = isTitanium ? 11 : 9;
    const tipX = Math.max(8, anchorX - tipW + 6);
    const tipY = anchorY - Math.round(tipH * 0.55);

    ctx.save();
    ctx.translate(tipX + tipW * 0.5, tipY + tipH * 0.5);
    ctx.rotate(-0.07); // Subtle motorsport upward angle

    if (isTitanium) {
      const tiGrad = ctx.createLinearGradient(-tipW * 0.5, 0, tipW * 0.5, 0);
      tiGrad.addColorStop(0, '#1d4ed8');
      tiGrad.addColorStop(0.28, '#3b82f6');
      tiGrad.addColorStop(0.52, '#7c3aed');
      tiGrad.addColorStop(0.72, '#d97706');
      tiGrad.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = tiGrad;
    } else {
      const ssGrad = ctx.createLinearGradient(0, -tipH * 0.5, 0, tipH * 0.5);
      ssGrad.addColorStop(0, '#f8fafc');
      ssGrad.addColorStop(0.45, '#94a3b8');
      ssGrad.addColorStop(1, '#334155');
      ctx.fillStyle = ssGrad;
    }

    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-tipW * 0.5, -tipH * 0.5, tipW, tipH, 2.5);
    ctx.fill();
    ctx.stroke();

    // Subtle top metallic gleam & dark inner exhaust bore
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(-tipW * 0.5 + 2, -tipH * 0.5 + 1.5, tipW - 4, 2);
    ctx.fillStyle = '#07090f';
    ctx.fillRect(-tipW * 0.5, -tipH * 0.5 + 2, 3, tipH - 4);
    ctx.restore();

    // Subtle idle heat shimmer puff
    const phase = (elapsedSec * 2.2) % 1;
    if (phase < 0.72) {
      const px = tipX - 5 - phase * 14;
      const py = tipY + tipH * 0.45 - phase * 8;
      ctx.save();
      ctx.fillStyle = `rgba(186, 206, 228, ${(0.15 * (1 - phase)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, 3.5 + phase * 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawExhaustHd(
    ctx: CanvasRenderingContext2D,
    shiftY: number,
    elapsedSec: number,
    hasTitaniumExhaust: boolean,
    rearX: number
  ): void {
    const y = 236 + shiftY;
    const tipX = Math.max(10, rearX - 24);

    ctx.save();
    // Underbody muffler canister
    const mGrad = ctx.createLinearGradient(0, y - 4, 0, y + 20);
    mGrad.addColorStop(0, hasTitaniumExhaust ? '#e2e8f0' : '#94a3b8');
    mGrad.addColorStop(0.45, hasTitaniumExhaust ? '#64748b' : '#475569');
    mGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = mGrad;
    ctx.fillRect(rearX + 4, y - 2, 52, 20);

    if (hasTitaniumExhaust) {
      // Heat-blued titanium angled drag cannon tip with realistic rainbow gradient
      const tiGrad = ctx.createLinearGradient(tipX, y, tipX + 44, y);
      tiGrad.addColorStop(0, '#1d4ed8');
      tiGrad.addColorStop(0.28, '#3b82f6');
      tiGrad.addColorStop(0.5, '#7c3aed');
      tiGrad.addColorStop(0.68, '#d97706');
      tiGrad.addColorStop(0.85, '#cbd5e1');
      tiGrad.addColorStop(1, '#94a3b8');

      ctx.fillStyle = tiGrad;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(tipX, y - 2, 44, 18, 3);
      ctx.fill();
      ctx.stroke();

      // Top metallic specular gleam
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(tipX + 2, y, 40, 3);
      // Dark inner exhaust bore
      ctx.fillStyle = '#07090f';
      ctx.fillRect(tipX, y + 2, 4, 10);
    } else {
      // Polished stainless street N1 exhaust tip
      const ssGrad = ctx.createLinearGradient(0, y, 0, y + 15);
      ssGrad.addColorStop(0, '#f1f5f9');
      ssGrad.addColorStop(0.4, '#94a3b8');
      ssGrad.addColorStop(1, '#334155');
      ctx.fillStyle = ssGrad;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(tipX + 6, y, 34, 14, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#07090f';
      ctx.fillRect(tipX + 6, y + 3, 3, 8);
    }

    // Subtle idle heat shimmer puff
    const phase = (elapsedSec * 2.2) % 1;
    if (phase < 0.72) {
      const px = tipX - 6 - phase * 18;
      const py = y + 6 - phase * 10;
      ctx.fillStyle = `rgba(186, 206, 228, ${(0.18 * (1 - phase)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, 5 + phase * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Ultra-detailed 132x132 HD wheel & brake assembly:
   * - Realistic shaded wide rubber tire sidewall + shoulder bevel + curved sidewall lettering
   * - Deep-dish forged polished alloy rim barrel with metallic specular highlight
   * - Cross-drilled & slotted ventilated steel brake rotor with radial brushed finish
   * - Multi-piston colored Brembo-style brake caliper with piston bridge & white logo
   * - Finely shaded 3D forged rotating spokes (`5 Kollu Yarış`, `Çok Kollu Mesh`, `Derin Ofset Klasik`)
   */
  private drawWheelAssemblyHd(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    wheelStyle: WheelStyleId,
    caliperColor: string,
    angleRad: number,
    isFront: boolean,
    spinSpeedRadSec = 0
  ): void {
    const preset = WHEEL_PRESET_MAP[wheelStyle] ?? {
      rimHex: '#cbd5e1',
      spokeHex: '#94a3b8',
      accentHex: '#f1f5f9',
    };
    const r = radius;
    const rimOuterR = r * 0.72;
    const rimInnerR = r * 0.625;
    const rotorOuterR = r * 0.58;
    const rotorHatR = r * 0.25;

    ctx.save();

    // 1. Wide Performance Tire Sidewall with Radial Shading
    const tireGrad = ctx.createRadialGradient(
      cx,
      cy - r * 0.25,
      rimOuterR * 0.9,
      cx,
      cy,
      r
    );
    tireGrad.addColorStop(0, '#2c3442');
    tireGrad.addColorStop(0.55, '#191f29');
    tireGrad.addColorStop(0.9, '#10141c');
    tireGrad.addColorStop(1, '#080b10');
    ctx.fillStyle = tireGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle tire sidewall bead groove & upper studio specular crescent
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.86, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.strokeStyle = '#0d1118';
    ctx.lineWidth = Math.max(1, r * 0.025);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
    ctx.stroke();

    // Curved rotating semi-slick sidewall stencil markings
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.strokeStyle = 'rgba(186, 200, 218, 0.55)';
    ctx.lineWidth = Math.max(1.5, r * 0.032);
    ctx.setLineDash([r * 0.07, r * 0.045]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, -0.36, 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, Math.PI - 0.36, Math.PI + 0.36);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 2. Deep Dark Inner Wheel Barrel
    ctx.fillStyle = '#090c12';
    ctx.beginPath();
    ctx.arc(cx, cy, rimOuterR, 0, Math.PI * 2);
    ctx.fill();

    // 3. Cross-Drilled & Slotted Ventilated Steel Brake Rotor
    const rotorGrad = ctx.createRadialGradient(
      cx - rotorOuterR * 0.15,
      cy - rotorOuterR * 0.2,
      rotorHatR,
      cx,
      cy,
      rotorOuterR
    );
    rotorGrad.addColorStop(0, '#6c7a8d');
    rotorGrad.addColorStop(0.45, '#b4c2d4');
    rotorGrad.addColorStop(0.75, '#8695a9');
    rotorGrad.addColorStop(1, '#4b5566');
    ctx.fillStyle = rotorGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rotorOuterR, 0, Math.PI * 2);
    ctx.fill();

    // Radial machined texture rings, cooling slots & staggered cross-drilled holes (rotating)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.strokeStyle = 'rgba(45, 55, 72, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, rotorOuterR * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    // 6 machined ventilation slots + 12 pairs of cross-drilled rotor holes
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(1.2, r * 0.025);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (rotorHatR + 4), Math.sin(a) * (rotorHatR + 4));
      ctx.lineTo(
        Math.cos(a + 0.14) * (rotorOuterR - 3),
        Math.sin(a + 0.14) * (rotorOuterR - 3)
      );
      ctx.stroke();

      // Cross-drilled hole cluster between slots
      const ha = a + Math.PI / 6;
      ctx.fillStyle = '#1f2937';
      for (const frac of [0.58, 0.72, 0.86]) {
        const rr = rotorOuterR * frac;
        const aa = ha + (frac - 0.72) * 0.35;
        ctx.beginPath();
        ctx.arc(Math.cos(aa) * rr, Math.sin(aa) * rr, Math.max(1.1, r * 0.022), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Dark anodized brake rotor center hat
    ctx.fillStyle = '#1f2633';
    ctx.beginPath();
    ctx.arc(cx, cy, rotorHatR, 0, Math.PI * 2);
    ctx.fill();

    // 4. Multi-Piston Brembo-Style Colored Brake Caliper (stationary)
    const calStart = isFront ? Math.PI * 0.8 : -Math.PI * 0.38;
    const calEnd = isFront ? Math.PI * 1.36 : Math.PI * 0.18;
    this.drawBremboCaliperHd(
      ctx,
      cx,
      cy,
      r * 0.36,
      r * 0.61,
      calStart,
      calEnd,
      caliperColor
    );

    // 5. 3D Shaded Rotating Forged Wheel Spokes (clipped strictly inside inner rim radius * 0.78)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.clip();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    if (wheelStyle === 'te37-6spoke') {
      this.drawSpokesTE37Hd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else if (wheelStyle === 'bbs-mesh') {
      this.drawSpokesBBSMeshHd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else if (wheelStyle === 'deep-5spoke') {
      this.drawSpokesDeep5Hd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else {
      // Stock OEM multi-spoke alloy wheel face fallback
      this.drawSpokesTE37Hd(ctx, r, '#e2e8f0', '#94a3b8', '#ffffff');
    }

    // Crisp rotating multi-lug center hub, valve-stem glint & speed-dependent rotational spoke-blur arc
    if (Math.abs(angleRad) > 0.001) {
      const hubBoltR = r * 0.135;
      const lugDotR = Math.max(1.3, r * 0.026);
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        ctx.fillStyle = i === 0 ? '#f8fafc' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * hubBoltR, Math.sin(a) * hubBoltR, lugDotR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Asymmetric forged rim-barrel specular valve-stem notch so rotation reads at any speed
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.beginPath();
      ctx.arc(rimInnerR * 0.9, 0, Math.max(1.6, r * 0.034), 0, Math.PI * 2);
      ctx.fill();

      // Speed-dependent rotational spoke-blur & cross-drilled rotor glint arcs
      const blurStrength = Math.max(
        0.14,
        Math.min(0.65, Math.abs(spinSpeedRadSec) / 28)
      );
      const blurArcSpan = 0.28 + blurStrength * 0.55;
      for (let k = 0; k < 3; k++) {
        const baseA = (k * Math.PI * 2) / 3;
        ctx.strokeStyle = `rgba(241, 245, 249, ${(0.22 + blurStrength * 0.35).toFixed(2)})`;
        ctx.lineWidth = Math.max(2, r * 0.055);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.48, baseA, baseA + blurArcSpan);
        ctx.stroke();

        ctx.strokeStyle = `rgba(148, 163, 184, ${(0.18 + blurStrength * 0.28).toFixed(2)})`;
        ctx.lineWidth = Math.max(1.5, r * 0.04);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.33, baseA + 0.4, baseA + 0.4 + blurArcSpan * 0.75);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();

    // 6. Deep-Dish Polished Alloy Outer Rim Barrel & Studio Top Specular Arc
    const lipGrad = ctx.createLinearGradient(cx, cy - rimOuterR, cx, cy + rimOuterR);
    lipGrad.addColorStop(0, '#ffffff');
    lipGrad.addColorStop(0.28, preset.rimHex);
    lipGrad.addColorStop(0.7, '#64748b');
    lipGrad.addColorStop(1, '#2d3544');
    ctx.strokeStyle = lipGrad;
    ctx.lineWidth = rimOuterR - rimInnerR;
    ctx.beginPath();
    ctx.arc(cx, cy, (rimOuterR + rimInnerR) * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Renders an opaque cross-drilled rotor backing + stationary colored brake caliper +
   * high-contrast rotating 3D alloy spokes, central hub cap, 5 lug nuts, asymmetric
   * bright rim valve glint, and speed-dependent rotational blur arcs strictly clipped
   * inside (cx, cy, radius * 0.76) for ALL wheel styles (including stock OEM).
   */
  private drawDynamicWheelFaceOverlayHd(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    wheelStyle: WheelStyleId,
    caliperColor: string,
    angleRad: number,
    isFront: boolean,
    spinSpeedRadSec = 0
  ): void {
    const preset = WHEEL_PRESET_MAP[wheelStyle] ?? {
      rimHex: '#e2e8f0',
      spokeHex: '#94a3b8',
      accentHex: '#ffffff',
    };
    const r = radius;
    const clipR = r * 0.76;
    const rimOuterR = r * 0.74;
    const rimInnerR = r * 0.64;
    const rotorOuterR = r * 0.59;
    const rotorHatR = r * 0.24;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;

    // Strictly clip inside inner wheel rim circle so paint/fenders/trim are untouched
    ctx.beginPath();
    ctx.arc(cx, cy, clipR, 0, Math.PI * 2);
    ctx.clip();

    // 1. Solid opaque dark-metallic wheel barrel + cross-drilled rotor backing disc
    const barrelGrad = ctx.createRadialGradient(
      cx - clipR * 0.12,
      cy - clipR * 0.16,
      rotorHatR * 0.4,
      cx,
      cy,
      clipR
    );
    barrelGrad.addColorStop(0, '#2b3342');
    barrelGrad.addColorStop(0.58, '#1d2431');
    barrelGrad.addColorStop(1, '#151922');
    ctx.fillStyle = barrelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, clipR, 0, Math.PI * 2);
    ctx.fill();

    // Cross-drilled ventilated steel rotor surface
    const rotorGrad = ctx.createRadialGradient(
      cx - rotorOuterR * 0.18,
      cy - rotorOuterR * 0.18,
      rotorHatR,
      cx,
      cy,
      rotorOuterR
    );
    rotorGrad.addColorStop(0, '#475569');
    rotorGrad.addColorStop(0.5, '#94a3b8');
    rotorGrad.addColorStop(0.82, '#64748b');
    rotorGrad.addColorStop(1, '#334155');
    ctx.fillStyle = rotorGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rotorOuterR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating rotor cooling slots & cross-drilled holes
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(1.2, r * 0.025);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (rotorHatR + 3), Math.sin(a) * (rotorHatR + 3));
      ctx.lineTo(
        Math.cos(a + 0.14) * (rotorOuterR - 2.5),
        Math.sin(a + 0.14) * (rotorOuterR - 2.5)
      );
      ctx.stroke();

      const ha = a + Math.PI / 6;
      ctx.fillStyle = '#0f172a';
      for (const frac of [0.58, 0.74, 0.88]) {
        const rr = rotorOuterR * frac;
        ctx.beginPath();
        ctx.arc(Math.cos(ha) * rr, Math.sin(ha) * rr, Math.max(1.1, r * 0.02), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Rotor center hat
    ctx.fillStyle = '#181e29';
    ctx.beginPath();
    ctx.arc(cx, cy, rotorHatR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Stationary colored brake caliper (never rotates with wheel)
    const calStart = isFront ? Math.PI * 0.8 : -Math.PI * 0.38;
    const calEnd = isFront ? Math.PI * 1.36 : Math.PI * 0.18;
    this.drawBremboCaliperHd(
      ctx,
      cx,
      cy,
      r * 0.36,
      r * 0.61,
      calStart,
      calEnd,
      caliperColor || '#dc2626'
    );

    // 3. Rotating high-contrast 3D alloy spokes, central hub, 5 lug nuts & asymmetric valve glint
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);

    if (wheelStyle === 'te37-6spoke') {
      this.drawSpokesTE37Hd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else if (wheelStyle === 'bbs-mesh') {
      this.drawSpokesBBSMeshHd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else if (wheelStyle === 'deep-5spoke') {
      this.drawSpokesDeep5Hd(ctx, r, preset.rimHex, preset.spokeHex, preset.accentHex);
    } else {
      // Crisp OEM 6-spoke stock alloy wheel face
      this.drawSpokesTE37Hd(ctx, r, '#e2e8f0', '#94a3b8', '#ffffff');
    }

    // Center hub cap + high-contrast 5 lug nuts
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = preset.accentHex;
    ctx.lineWidth = Math.max(1.2, r * 0.022);
    ctx.stroke();

    const hubBoltR = r * 0.125;
    const lugDotR = Math.max(1.4, r * 0.028);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      ctx.fillStyle = i === 0 ? '#ffffff' : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * hubBoltR, Math.sin(a) * hubBoltR, lugDotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unmistakable asymmetric bright rim glint & chrome valve-stem marker
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(rimInnerR * 0.92, 0, Math.max(2.1, r * 0.042), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(2, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, (rimInnerR + rimOuterR) * 0.5, -0.22, 0.22);
    ctx.stroke();

    // Speed-dependent rotational motion-blur arcs at higher wheel speeds
    const absSpeed = Math.abs(spinSpeedRadSec);
    if (absSpeed > 2.2) {
      const blurIntensity = Math.min(0.72, (absSpeed - 2.2) / 26);
      const blurArc = 0.26 + blurIntensity * 0.65;
      for (let k = 0; k < 3; k++) {
        const baseA = (k * Math.PI * 2) / 3;
        ctx.strokeStyle = `rgba(248, 250, 252, ${(0.18 + blurIntensity * 0.42).toFixed(2)})`;
        ctx.lineWidth = Math.max(2.2, r * 0.06);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.48, baseA, baseA + blurArc);
        ctx.stroke();

        ctx.strokeStyle = `rgba(148, 163, 184, ${(0.14 + blurIntensity * 0.3).toFixed(2)})`;
        ctx.lineWidth = Math.max(1.6, r * 0.04);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, baseA + 0.35, baseA + 0.35 + blurArc * 0.75);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 4. Polished outer alloy rim barrel lip strictly inside clipR
    const lipGrad = ctx.createLinearGradient(cx, cy - rimOuterR, cx, cy + rimOuterR);
    lipGrad.addColorStop(0, '#ffffff');
    lipGrad.addColorStop(0.28, preset.rimHex);
    lipGrad.addColorStop(0.7, '#64748b');
    lipGrad.addColorStop(1, '#2d3544');
    ctx.strokeStyle = lipGrad;
    ctx.lineWidth = Math.max(2.5, rimOuterR - rimInnerR);
    ctx.beginPath();
    ctx.arc(cx, cy, (rimOuterR + rimInnerR) * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawBremboCaliperHd(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rInner: number,
    rOuter: number,
    aStart: number,
    aEnd: number,
    color: string
  ): void {
    const midA = (aStart + aEnd) * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, aStart, aEnd, false);
    ctx.arc(cx, cy, rInner, aEnd, aStart, true);
    ctx.closePath();

    const grad = ctx.createLinearGradient(cx, cy - rOuter, cx, cy + rOuter);
    grad.addColorStop(0, '#fca5a5');
    grad.addColorStop(0.25, color);
    grad.addColorStop(0.85, color);
    grad.addColorStop(1, '#450a0a');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#14080a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Twin dark caliper piston bridge ribs + white Brembo branding stripe
    const midR = (rInner + rOuter) * 0.5;
    for (const off of [-0.15, 0.15]) {
      ctx.strokeStyle = 'rgba(15, 10, 14, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(midA + off) * (rInner + 2), cy + Math.sin(midA + off) * (rInner + 2));
      ctx.lineTo(cx + Math.cos(midA + off) * (rOuter - 2), cy + Math.sin(midA + off) * (rOuter - 2));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, midR, midA - 0.1, midA + 0.1);
    ctx.stroke();
    ctx.restore();
  }

  private drawSpokesTE37Hd(
    ctx: CanvasRenderingContext2D,
    r: number,
    rimHex: string,
    spokeHex: string,
    accentHex: string
  ): void {
    const rimR = r * 0.635;
    const hubR = r * 0.23;

    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 5);

      const halfBase = r * 0.088;
      const halfTip = r * 0.068;

      // Tapered 3D concave bronze forged spoke
      const spGrad = ctx.createLinearGradient(0, -halfBase, 0, halfBase);
      spGrad.addColorStop(0, accentHex);
      spGrad.addColorStop(0.35, spokeHex);
      spGrad.addColorStop(0.75, '#78501f');
      spGrad.addColorStop(1, '#3e270c');

      ctx.fillStyle = spGrad;
      ctx.strokeStyle = '#241607';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hubR * 0.65, -halfBase);
      ctx.lineTo(rimR, -halfTip);
      ctx.lineTo(rimR, halfTip);
      ctx.lineTo(hubR * 0.65, halfBase);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Machined top specular bevel
      ctx.strokeStyle = rimHex;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hubR * 0.8, -halfBase * 0.65);
      ctx.lineTo(rimR - 2, -halfTip * 0.65);
      ctx.stroke();
      ctx.restore();
    }

    // Deep recessed forged lug bowl + 5 chrome lug nuts
    const hubGrad = ctx.createRadialGradient(-2, -2, 2, 0, 0, hubR);
    hubGrad.addColorStop(0, accentHex);
    hubGrad.addColorStop(0.6, '#78501f');
    hubGrad.addColorStop(1, '#2b1b09');
    ctx.fillStyle = hubGrad;
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1b1106';
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.5, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 + 0.3;
      const lx = Math.cos(a) * (hubR * 0.72);
      const ly = Math.sin(a) * (hubR * 0.72);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1.8, r * 0.032), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  private drawSpokesBBSMeshHd(
    ctx: CanvasRenderingContext2D,
    r: number,
    rimHex: string,
    spokeHex: string,
    accentHex: string
  ): void {
    const rimR = r * 0.625;
    const hubR = r * 0.23;

    // Stepped inner alloy ring with 20 polished multi-piece assembly bolts
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = r * 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, rimR * 0.94, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI * 2) / 20;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(
        Math.cos(a) * (rimR * 0.94),
        Math.sin(a) * (rimR * 0.94),
        Math.max(1.2, r * 0.022),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Intricate 8-pair Y-spoke motorsport BBS lattice
    const pairs = 8;
    for (let i = 0; i < pairs; i++) {
      const baseA = (i * Math.PI * 2) / pairs;
      const hx = Math.cos(baseA) * (hubR * 0.95);
      const hy = Math.sin(baseA) * (hubR * 0.95);
      for (const offset of [-0.24, 0.24]) {
        const tipA = baseA + offset;
        const tx = Math.cos(tipA) * (rimR * 0.93);
        const ty = Math.sin(tipA) * (rimR * 0.93);

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = Math.max(2.6, r * 0.055);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.strokeStyle = offset < 0 ? rimHex : spokeHex;
        ctx.lineWidth = Math.max(1.5, r * 0.032);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    }

    // Gold hex center-lock cap
    const capGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, hubR);
    capGrad.addColorStop(0, '#fef08a');
    capGrad.addColorStop(0.55, accentHex);
    capGrad.addColorStop(1, '#713f12');
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.96, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private drawSpokesDeep5Hd(
    ctx: CanvasRenderingContext2D,
    r: number,
    rimHex: string,
    spokeHex: string,
    accentHex: string
  ): void {
    const rimR = r * 0.625;
    const hubR = r * 0.23;

    // Deep-dish inner barrel shadow
    ctx.strokeStyle = '#1e2532';
    ctx.lineWidth = r * 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, rimR * 0.9, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 6);
      const halfBase = r * 0.095;
      const halfTip = r * 0.068;

      const spGrad = ctx.createLinearGradient(0, -halfBase, 0, halfBase);
      spGrad.addColorStop(0, rimHex);
      spGrad.addColorStop(0.4, spokeHex);
      spGrad.addColorStop(0.8, '#384252');
      spGrad.addColorStop(1, '#1a202c');

      ctx.fillStyle = spGrad;
      ctx.strokeStyle = '#0f131b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hubR * 0.65, -halfBase);
      ctx.lineTo(rimR, -halfTip);
      ctx.lineTo(rimR, halfTip);
      ctx.lineTo(hubR * 0.65, halfBase);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Gunmetal racing center hub with crimson anodized ring
    ctx.fillStyle = '#181e28';
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = Math.max(2, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // =========================================================================
  // HD PNG SPRITE COMPOSITOR (960x324)
  // =========================================================================

  private renderPngChassisHd(
    bp: CarBlueprint,
    pngImg: HTMLImageElement,
    paintColorId: PaintColorId,
    paint: PaintPreset,
    headlightsOn: boolean,
    shiftY: number,
    upgrades: CarVisualUpgrades,
    axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number },
    liveryPixels?: Record<string, string>
  ): void {
    const ctx = this.chassisCtx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, this.chassisCanvas.width, this.chassisCanvas.height);

    const tinted = getOrBuildTintedPngSprite(
      bp.spriteId,
      pngImg,
      paintColorId,
      paint,
      axles,
      { x: bp.mirrorX, y: bp.mirrorY }
    );
    ctx.drawImage(tinted, 0, shiftY);

    // Composite custom livery strictly onto the paintable metallic body mask
    // (never painting across smoked windows, headlights, taillights, dark trims, or wheels)
    const bodyMask = spriteBodyMaskCache.get(bp.spriteId);
    this.compositeLiveryPixelsHd(ctx, liveryPixels, shiftY, bodyMask);

    // Sleek, dark-framed front-mount aluminum intercooler clipped strictly inside
    // the front bumper silhouette (never protrudes past the bumper outline)
    if (upgrades.intercoolerSize !== 'none') {
      this.drawClippedSpriteIntercoolerHd(
        ctx,
        bp.intercoolerX,
        bp.intercoolerY + shiftY,
        upgrades.intercoolerSize
      );
    }

    // Punch clean smooth circular wheel arch cutouts so live spinning 132x132 wheels show through
    const cutoutR = axles.wheelRadius + 2.5;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(axles.rearWheelX, axles.wheelY + shiftY, cutoutR, 0, Math.PI * 2);
    ctx.arc(axles.frontWheelX, axles.wheelY + shiftY, cutoutR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle dark arch liner shadow ring
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 3;
    for (const wx of [axles.rearWheelX, axles.frontWheelX]) {
      ctx.beginPath();
      ctx.arc(wx, axles.wheelY + shiftY, cutoutR, Math.PI * 1.02, Math.PI * -0.02);
      ctx.stroke();
    }

    // Trunk-anchored aftermarket carbon GT wing (drawn behind the trunk edge so struts
    // plant solidly onto the rear deck; automatically suppressed on hatchbacks and vans)
    if (upgrades.hasCarbonWing && !bp.suppressTrunkWing) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      this.drawCarbonGtWingHd(ctx, bp.wingX, bp.wingY + shiftY);
      ctx.restore();
    }

    if (headlightsOn) {
      const hlX = Math.min(896, axles.frontWheelX + 130);
      const glow = ctx.createRadialGradient(hlX, 184 + shiftY, 3, hlX, 184 + shiftY, 26);
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      glow.addColorStop(0.45, 'rgba(254, 243, 199, 0.55)');
      glow.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hlX, 184 + shiftY, 26, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // SMOOTH HD 2D AUTOMOTIVE BLUEPRINT RENDERER (960x324)
  // =========================================================================

  private renderBlueprintChassisHd(
    paint: PaintPreset,
    headlightsOn: boolean,
    shiftY: number,
    upgrades: CarVisualUpgrades,
    bp: CarBlueprint,
    axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number },
    liveryPixels?: Record<string, string>
  ): void {
    const ctx = this.chassisCtx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, this.chassisCanvas.width, this.chassisCanvas.height);

    const p = paint.palette;
    const S = BP_SCALE;
    const rearX = bp.rearX * S;
    const frontX = bp.frontX * S;
    const rockerY = bp.rockerY * S + shiftY;
    const archCenterY = axles.wheelY + shiftY;
    const archRadius = axles.wheelRadius + 8.5;

    // 1. Factory Spoiler / Wing & Supercharger Scoop behind silhouette
    this.drawFactoryWingHd(ctx, bp, p, shiftY);

    // 2. Build Smooth Closed Automotive Silhouette Path
    const buildBodyPath = () => {
      ctx.beginPath();
      const first = bp.upperProfile[0];
      ctx.moveTo(first[0] * S, first[1] * S + shiftY);
      for (let i = 1; i < bp.upperProfile.length; i++) {
        const pt = bp.upperProfile[i];
        ctx.lineTo(pt[0] * S, pt[1] * S + shiftY);
      }
      // Front bumper nose curve down to splitter
      ctx.lineTo(frontX + 3, rockerY - 12);
      ctx.quadraticCurveTo(frontX + 4, rockerY, frontX - 8, rockerY);
      // Flat aero underbody rocker line
      ctx.lineTo(rearX + 14, rockerY);
      ctx.quadraticCurveTo(rearX - 2, rockerY - 4, rearX, rockerY - 20);
      ctx.closePath();
    };

    // 3. Multi-Stage Studio Metallic Clear-Coat Paint Fill
    const topMostY = Math.min(...bp.upperProfile.map((pt) => pt[1])) * S + shiftY;
    const shoulderY = bp.shoulderY * S + shiftY;

    ctx.save();
    buildBodyPath();

    const bodyGrad = ctx.createLinearGradient(0, topMostY, 0, rockerY);
    bodyGrad.addColorStop(0.0, p.specular);
    bodyGrad.addColorStop(0.08, p.highlight);
    bodyGrad.addColorStop(0.32, p.base);
    bodyGrad.addColorStop(0.46, p.highlight); // Sky-horizon bright shoulder reflection
    bodyGrad.addColorStop(0.51, p.specular);
    bodyGrad.addColorStop(0.54, p.shadow); // Crisp sculpted character crease
    bodyGrad.addColorStop(0.66, p.base);
    bodyGrad.addColorStop(0.84, p.shadow); // Sculpted lower door contour
    bodyGrad.addColorStop(0.9, p.base); // Subtle ground-reflection bounce
    bodyGrad.addColorStop(0.96, p.deepShadow);
    bodyGrad.addColorStop(1.0, '#0d1118');
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Clip interior panel craftsmanship cleanly inside chassis silhouette
    ctx.clip();

    // NSX-R jet-fighter glossy black roof canopy
    if (bp.window.blackCanopy) {
      const canGrad = ctx.createLinearGradient(0, topMostY, 0, bp.window.bottomY * S + shiftY);
      canGrad.addColorStop(0, '#334155');
      canGrad.addColorStop(0.2, '#141a26');
      canGrad.addColorStop(1, '#090c12');
      ctx.fillStyle = canGrad;
      ctx.fillRect(
        (bp.window.baseLeftX - 12) * S,
        topMostY - 6,
        (bp.window.baseRightX - bp.window.baseLeftX + 26) * S,
        bp.window.bottomY * S + shiftY - topMostY + 4
      );
    }

    // Crisp specular studio reflection glint along roof rail & hood ridge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bp.upperProfile[0][0] * S, bp.upperProfile[0][1] * S + shiftY + 2);
    for (let i = 1; i < bp.upperProfile.length - 1; i++) {
      ctx.lineTo(bp.upperProfile[i][0] * S, bp.upperProfile[i][1] * S + shiftY + 2);
    }
    ctx.stroke();

    // Crisp horizontal studio horizon-reflection highlight band along upper shoulder
    const shGrad = ctx.createLinearGradient(rearX, shoulderY - 8, frontX, shoulderY + 4);
    shGrad.addColorStop(0, 'rgba(255,255,255,0.08)');
    shGrad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    shGrad.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    shGrad.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = shGrad;
    ctx.fillRect(rearX, shoulderY - 8, frontX - rearX, 7);

    // Subtle woven carbon-fiber hood when Carbon Hood upgrade is equipped
    if (upgrades.hasCarbonHood && this.carbonPattern) {
      ctx.save();
      ctx.beginPath();
      const hsx = bp.hoodStartX * S;
      const hex = bp.hoodEndX * S;
      ctx.moveTo(hsx, sampleContourY(bp.upperProfile, bp.hoodStartX) * S + shiftY);
      ctx.lineTo(hex, sampleContourY(bp.upperProfile, bp.hoodEndX) * S + shiftY);
      ctx.lineTo(hex, sampleContourY(bp.upperProfile, bp.hoodEndX) * S + shiftY + 14);
      ctx.lineTo(hsx, sampleContourY(bp.upperProfile, bp.hoodStartX) * S + shiftY + 14);
      ctx.closePath();
      ctx.fillStyle = this.carbonPattern;
      ctx.fill();
      ctx.restore();
    }

    // Matte-carbon lower aero side skirts, front splitter & rear diffuser
    ctx.fillStyle = '#151b26';
    ctx.fillRect(rearX, rockerY - 8, frontX - rearX + 6, 9);
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(rearX + 18, rockerY - 8, frontX - rearX - 30, 2);

    // Custom pixel livery clipped inside body silhouette
    this.compositeLiveryPixelsHd(ctx, liveryPixels, shiftY);

    ctx.restore(); // End chassis clip

    // Iconic Porsche 930 upright fender-top round headlight pod bump
    if (bp.cues.hasPorscheFrogPod) {
      const podGrad = ctx.createLinearGradient(0, 136 + shiftY, 0, 174 + shiftY);
      podGrad.addColorStop(0, p.specular);
      podGrad.addColorStop(0.35, p.highlight);
      podGrad.addColorStop(1, p.base);
      ctx.fillStyle = podGrad;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(810, 168 + shiftY);
      ctx.quadraticCurveTo(845, 132 + shiftY, 886, 146 + shiftY);
      ctx.lineTo(892, 174 + shiftY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Crisp 2.2px sel-out dark exterior body outline
    ctx.save();
    buildBodyPath();
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 4. Smoked Glass Greenhouse, Bucket Seat, Roll-Cage & Pillars
    this.drawWindowsHd(ctx, bp, p, shiftY);

    // 5. Door Panel Seams, Flush Handles, Mirrors, Fuel Door & Model-Specific Vents
    this.drawBodyDetailsHd(ctx, bp, p, shiftY);

    // 6. Front Bumper Mesh, N1 Ducts & Aluminum Intercooler Core + Piping
    this.drawFrontIntakeAndIntercoolerHd(ctx, bp, upgrades, shiftY);

    // 7. Multi-Element Projector Headlights & Layered LED Taillights
    this.drawLightsHd(ctx, bp, headlightsOn, shiftY);

    // 8. Optional Aftermarket Carbon GT Wing
    if (upgrades.hasCarbonWing) {
      const wx = rearX + 42;
      const deckY = sampleContourY(bp.upperProfile, bp.rearX + 14) * S + shiftY;
      this.drawCarbonGtWingHd(ctx, wx, deckY);
    }

    // 9. Carve Smooth Circular Wheel Arch Cutouts & Sculpted Fender Flare Lips
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(axles.rearWheelX, archCenterY, archRadius, 0, Math.PI * 2);
    ctx.arc(axles.frontWheelX, archCenterY, archRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (const wx of [axles.rearWheelX, axles.frontWheelX]) {
      // Sculpted fender flare highlight crest
      const flareW = bp.cues.hasBoxFlares ? 8 : 5;
      ctx.strokeStyle = p.highlight;
      ctx.lineWidth = flareW;
      ctx.beginPath();
      ctx.arc(wx, archCenterY, archRadius + flareW * 0.55, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();

      ctx.strokeStyle = p.specular;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(wx, archCenterY, archRadius + flareW * 0.7, Math.PI * 1.32, Math.PI * 1.68);
      ctx.stroke();

      // Crisp dark wheel-well arch edge
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(wx, archCenterY, archRadius, Math.PI * 1.0, Math.PI * 2.0);
      ctx.stroke();
    }
  }

  private drawWindowsHd(
    ctx: CanvasRenderingContext2D,
    bp: CarBlueprint,
    p: PaintPreset['palette'],
    shiftY: number
  ): void {
    const S = BP_SCALE;
    const w = bp.window;
    const topY = w.topY * S + shiftY;
    const botY = w.bottomY * S + shiftY;
    const rlX = w.roofLeftX * S;
    const rrX = w.roofRightX * S;
    const blX = w.baseLeftX * S;
    const brX = w.baseRightX * S;

    const buildWindowPath = () => {
      ctx.beginPath();
      ctx.moveTo(rlX, topY);
      ctx.lineTo(rrX, topY);
      ctx.lineTo(brX, botY);
      if (w.hasCpillarKink) {
        ctx.lineTo(blX + 18, botY);
        ctx.lineTo(blX + 6, botY - 14);
      } else {
        ctx.lineTo(blX, botY);
      }
      ctx.closePath();
    };

    ctx.save();
    buildWindowPath();
    const glassGrad = ctx.createLinearGradient(0, topY, 0, botY);
    glassGrad.addColorStop(0, '#324863');
    glassGrad.addColorStop(0.35, '#1d2d42');
    glassGrad.addColorStop(0.75, '#111b2a');
    glassGrad.addColorStop(1, '#0a1019');
    ctx.fillStyle = glassGrad;
    ctx.fill();

    ctx.clip();

    // Subtle interior racing bucket seat, headrest & steering wheel
    const bpX = w.bPillarX * S;
    ctx.fillStyle = '#080c13';
    ctx.beginPath();
    ctx.roundRect(bpX + 6, topY + 14, 38, botY - topY, 6);
    ctx.fill();
    ctx.fillStyle = '#1b2434';
    ctx.beginPath();
    ctx.roundRect(bpX + 12, topY + 18, 22, 12, 4);
    ctx.fill();

    // Diagonal brushed-steel roll-cage bar behind B-pillar
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bpX - 10, topY + 4);
    ctx.lineTo(bpX - 72, botY - 2);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bpX - 12, topY + 4);
    ctx.lineTo(bpX - 74, botY - 2);
    ctx.stroke();

    // Dashboard & steering wheel silhouette
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(brX - 52, botY - 22);
    ctx.lineTo(brX - 28, botY);
    ctx.stroke();

    // Diagonal studio specular glass glare streaks
    ctx.fillStyle = 'rgba(186, 214, 245, 0.16)';
    ctx.beginPath();
    ctx.moveTo(bpX + 74, topY);
    ctx.lineTo(bpX + 102, topY);
    ctx.lineTo(bpX + 58, botY);
    ctx.lineTo(bpX + 30, botY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(186, 214, 245, 0.1)';
    ctx.beginPath();
    ctx.moveTo(bpX + 132, topY);
    ctx.lineTo(bpX + 148, topY);
    ctx.lineTo(bpX + 114, botY);
    ctx.lineTo(bpX + 98, botY);
    ctx.closePath();
    ctx.fill();

    // Crisp B-pillar & optional 4-door rear door pillar
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(bpX - 2, topY - 2, 11, botY - topY + 4);
    ctx.fillStyle = '#1e283a';
    ctx.fillRect(bpX + 1, topY, 3, botY - topY);

    if (w.rearDoorPillarX) {
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(w.rearDoorPillarX * S, topY - 2, 8, botY - topY + 4);
    }
    ctx.restore();

    // Rubber window surround molding outline
    ctx.save();
    buildWindowPath();
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 1970 Charger R/T flying-buttress C-pillar sail panel
    if (w.hasFlyingButtress) {
      ctx.fillStyle = p.base;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rlX - 6, topY - 2);
      ctx.lineTo(rlX - 24, topY - 2);
      ctx.lineTo(blX - 66, botY + 2);
      ctx.lineTo(blX - 18, botY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawBodyDetailsHd(
    ctx: CanvasRenderingContext2D,
    bp: CarBlueprint,
    p: PaintPreset['palette'],
    shiftY: number
  ): void {
    const S = BP_SCALE;
    const beltY = (bp.window.bottomY + 1) * S + shiftY;
    const rockerY = bp.rockerY * S + shiftY;

    // Classic side body rub-strip molding
    if (bp.cues.hasSideMolding) {
      ctx.fillStyle = '#131822';
      ctx.fillRect(306, 201 + shiftY, 336, 7);
      ctx.fillStyle = '#2d3748';
      ctx.fillRect(306, 201 + shiftY, 336, 2);
    }

    // Crisp recessed door panel seams & bumper shut lines
    ctx.strokeStyle = 'rgba(9, 12, 18, 0.72)';
    ctx.lineWidth = 1.8;
    const seamXs = [bp.doorRearX * S, bp.doorFrontX * S];
    if (bp.doorMidX) seamXs.push(bp.doorMidX * S);
    for (const sx of seamXs) {
      ctx.beginPath();
      ctx.moveTo(sx, beltY + 2);
      ctx.lineTo(sx, rockerY - 10);
      ctx.stroke();
    }

    // Rear & front bumper shut lines + hood shut line
    ctx.strokeStyle = 'rgba(9, 12, 18, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo((bp.rearX + 26) * S, 184 + shiftY);
    ctx.lineTo((bp.rearX + 26) * S, rockerY - 12);
    ctx.moveTo((bp.frontX - 28) * S, 188 + shiftY);
    ctx.lineTo((bp.frontX - 28) * S, rockerY - 12);
    ctx.moveTo((bp.hoodStartX + 3) * S, beltY + 2);
    ctx.lineTo((bp.hoodStartX + 3) * S, 174 + shiftY);
    ctx.stroke();

    // Flush 3D door handle(s)
    const drawHandle = (hx: number) => {
      ctx.fillStyle = '#0d1118';
      ctx.beginPath();
      ctx.roundRect(hx, beltY + 20, 28, 9, 3);
      ctx.fill();
      ctx.fillStyle = p.highlight;
      ctx.fillRect(hx + 3, beltY + 21, 22, 3);
    };
    drawHandle((bp.doorMidX ? bp.doorMidX + 8 : bp.doorRearX + 9) * S);
    if (bp.doorMidX) {
      drawHandle((bp.doorRearX + 8) * S);
    }

    // Fuel filler flap on rear quarter panel
    const fx = (bp.rearX + 32) * S;
    ctx.strokeStyle = 'rgba(9, 12, 18, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(fx, beltY + 12, 28, 22, 4);
    ctx.stroke();

    // Aerodynamic side wing mirror
    const mx = bp.mirrorX * S;
    const my = bp.mirrorY * S + shiftY;
    const mGrad = ctx.createLinearGradient(0, my, 0, my + 20);
    mGrad.addColorStop(0, p.specular);
    mGrad.addColorStop(0.4, p.base);
    mGrad.addColorStop(1, p.deepShadow);
    ctx.fillStyle = mGrad;
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(mx, my, 36, 19, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0c1018';
    ctx.fillRect(mx + 12, my + 18, 11, 8);

    // Classic chrome bumpers (1970 Charger R/T)
    if (bp.cues.hasChromeBumpers) {
      const chGrad = ctx.createLinearGradient(0, 212 + shiftY, 0, 232 + shiftY);
      chGrad.addColorStop(0, '#ffffff');
      chGrad.addColorStop(0.45, '#cbd5e1');
      chGrad.addColorStop(1, '#475569');
      ctx.fillStyle = chGrad;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bp.rearX * S - 6, 212 + shiftY, 42, 18, 3);
      ctx.roundRect(bp.frontX * S - 28, 212 + shiftY, 38, 18, 3);
      ctx.fill();
      ctx.stroke();
    }

    // BMW M3 E46 signature chrome fender gill vent
    if (bp.cues.hasFenderGillE46) {
      const gx = (bp.doorFrontX + 4) * S;
      const gy = 176 + shiftY;
      ctx.fillStyle = '#0b0e15';
      ctx.beginPath();
      ctx.roundRect(gx, gy, 38, 17, 3);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(gx + 3, gy + 4, 32, 3);
      ctx.fillRect(gx + 3, gy + 10, 32, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(gx + 5, gy + 6, 5, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(gx + 10, gy + 6, 5, 4);
    }

    // Supra MK4 / RX-7 FD brake-cooling fender vent
    if (bp.cues.hasFenderVent) {
      const vx = (bp.doorFrontX + 3) * S;
      const vy = 194 + shiftY;
      ctx.fillStyle = '#0b0f17';
      ctx.beginPath();
      ctx.roundRect(vx, vy, 30, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#2b364a';
      ctx.fillRect(vx + 4, vy + 7, 22, 2);
      ctx.fillRect(vx + 4, vy + 14, 22, 2);
    }

    // NSX-R large mid-engine side air intake scoop
    if (bp.cues.hasMidshipScoop) {
      const sx = 288;
      const sy = 165 + shiftY;
      ctx.fillStyle = '#090c12';
      ctx.beginPath();
      ctx.roundRect(sx, sy, 60, 48, 5);
      ctx.fill();
      ctx.fillStyle = '#182030';
      ctx.fillRect(sx + 6, sy + 6, 46, 36);
      ctx.fillStyle = '#090c12';
      ctx.fillRect(sx + 8, sy + 21, 44, 6);
    }

    // Evo VII hood heat extractor vent
    if (bp.cues.hasHoodVent) {
      const vx = (bp.hoodStartX + 26) * S;
      const vy = sampleContourY(bp.upperProfile, bp.hoodStartX + 26) * S + 8 + shiftY;
      ctx.fillStyle = '#0b0e15';
      ctx.beginPath();
      ctx.roundRect(vx, vy, 58, 12, 3);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(vx + 6, vy + 4, 46, 3);
    }
  }

  private drawFrontIntakeAndIntercoolerHd(
    ctx: CanvasRenderingContext2D,
    bp: CarBlueprint,
    upgrades: CarVisualUpgrades,
    shiftY: number
  ): void {
    const fx = bp.frontX * BP_SCALE;

    if (bp.cues.hasN1BumperDucts) {
      ctx.fillStyle = '#090c12';
      ctx.beginPath();
      ctx.roundRect(fx - 66, 194 + shiftY, 20, 12, 2);
      ctx.roundRect(fx - 40, 194 + shiftY, 20, 12, 2);
      ctx.fill();
    }

    if (upgrades.intercoolerSize !== 'none') {
      this.drawIntercoolerHd(ctx, fx, 210 + shiftY, upgrades.intercoolerSize);
    } else {
      // Fine slatted intake mesh behind front bumper
      ctx.fillStyle = '#090c12';
      ctx.beginPath();
      ctx.roundRect(fx - 64, 212 + shiftY, 64, 28, 3);
      ctx.fill();
      ctx.fillStyle = '#252f42';
      for (let my = 218; my <= 234; my += 6) {
        ctx.fillRect(fx - 60, my + shiftY, 56, 2);
      }
      ctx.fillStyle = '#151c29';
      for (let mx = fx - 54; mx < fx - 4; mx += 12) {
        ctx.fillRect(mx, 214 + shiftY, 2, 24);
      }
    }

    // Upper grille / E30 kidney grille
    if (bp.headlight === 'e30-quad') {
      ctx.fillStyle = '#0b0e15';
      ctx.fillRect(fx - 20, 168 + shiftY, 20, 32);
      ctx.fillStyle = '#475569';
      for (let gy = 174; gy <= 194; gy += 6) {
        ctx.fillRect(fx - 18, gy + shiftY, 16, 2);
      }
    } else {
      ctx.fillStyle = '#0b0e15';
      ctx.fillRect(fx - 28, 192 + shiftY, 28, 8);
    }
  }

  private drawIntercoolerHd(
    ctx: CanvasRenderingContext2D,
    fx: number,
    topY: number,
    size: 'medium' | 'large'
  ): void {
    const w = size === 'large' ? 76 : 62;
    const h = size === 'large' ? 36 : 28;
    ctx.fillStyle = '#080b10';
    ctx.beginPath();
    ctx.roundRect(fx - w - 2, topY - 2, w + 4, h + 4, 3);
    ctx.fill();

    // Aluminum end-tanks & charge pipe
    const aluGrad = ctx.createLinearGradient(0, topY, 0, topY + h);
    aluGrad.addColorStop(0, '#f8fafc');
    aluGrad.addColorStop(0.5, '#cbd5e1');
    aluGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = aluGrad;
    ctx.fillRect(fx - w, topY, w, h);

    // Fine horizontal aluminum intercooler cooling fins
    ctx.fillStyle = '#475569';
    for (let fy = topY + 4; fy < topY + h - 3; fy += 5) {
      ctx.fillRect(fx - w + 9, fy, w - 18, 2);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(fx - w + 2, topY + 1, 7, h - 2);
    // Polished aluminum turbo charge pipe stub
    ctx.fillStyle = aluGrad;
    ctx.beginPath();
    ctx.roundRect(fx - w - 14, topY + Math.round(h * 0.35), 14, 10, 3);
    ctx.fill();
  }

  private drawLightsHd(
    ctx: CanvasRenderingContext2D,
    bp: CarBlueprint,
    headlightsOn: boolean,
    shiftY: number
  ): void {
    const S = BP_SCALE;
    const fx = bp.frontX * S;
    const rx = bp.rearX * S;

    // --- FRONT MULTI-ELEMENT PROJECTOR HEADLIGHT ---
    if (bp.headlight === 'porsche-pod') {
      const cx = 874;
      const cy = 165 + shiftY;
      ctx.fillStyle = '#1a2230';
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.fill();
      const lGrad = ctx.createRadialGradient(cx + 2, cy - 2, 2, cx, cy, 12);
      lGrad.addColorStop(0, '#ffffff');
      lGrad.addColorStop(0.6, headlightsOn ? '#fef08a' : '#cbd5e1');
      lGrad.addColorStop(1, '#475569');
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();
      // Amber bumper indicator
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(fx - 34, 189 + shiftY, 28, 9);
    } else {
      const hlY =
        (bp.headlight === 'e30-quad' || bp.headlight === 'muscle-recessed'
          ? 54
          : bp.headlight === 'sleek-projector'
            ? 57
            : 55) *
          S +
        shiftY;
      const hlH = (bp.headlight === 'sleek-projector' ? 7 : 8) * S;
      const hlW = 64;
      const hlX = fx - hlW;

      ctx.fillStyle = '#121824';
      ctx.beginPath();
      ctx.roundRect(hlX, hlY, hlW, hlH, 4);
      ctx.fill();

      // Amber corner turn indicator lens
      const ambGrad = ctx.createLinearGradient(0, hlY, 0, hlY + hlH);
      ambGrad.addColorStop(0, '#fde68a');
      ambGrad.addColorStop(0.5, '#f59e0b');
      ambGrad.addColorStop(1, '#b45309');
      ctx.fillStyle = ambGrad;
      ctx.fillRect(hlX + 3, hlY + 3, 14, hlH - 6);

      if (headlightsOn) {
        const xeGrad = ctx.createRadialGradient(
          hlX + 42,
          hlY + hlH * 0.5,
          3,
          hlX + 42,
          hlY + hlH * 0.5,
          30
        );
        xeGrad.addColorStop(0, '#ffffff');
        xeGrad.addColorStop(0.55, '#fef3c7');
        xeGrad.addColorStop(1, '#fde68a');
        ctx.fillStyle = xeGrad;
        ctx.fillRect(hlX + 18, hlY + 3, hlW - 20, hlH - 6);
      } else {
        // Clear crystal housing with parabolic chrome reflector & glass projector lens
        const refGrad = ctx.createLinearGradient(0, hlY + 3, 0, hlY + hlH - 3);
        refGrad.addColorStop(0, '#f8fafc');
        refGrad.addColorStop(0.45, '#94a3b8');
        refGrad.addColorStop(1, '#475569');
        ctx.fillStyle = refGrad;
        ctx.fillRect(hlX + 18, hlY + 3, hlW - 21, hlH - 6);
        // Dark circular projector eyeball with blue-white specular glint
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(hlX + 42, hlY + hlH * 0.5, hlH * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(hlX + 44, hlY + hlH * 0.42, hlH * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Amber front fender side marker
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.roundRect((bp.doorFrontX + 13) * S, 186 + shiftY, 18, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect((bp.doorFrontX + 14) * S, 187 + shiftY, 10, 3);

    // --- LAYERED LED REAR TAILLIGHT CLUSTER ---
    const tlY = (sampleContourY(bp.upperProfile, bp.rearX + 4) + 4) * S + shiftY;
    ctx.fillStyle = '#171212';
    ctx.beginPath();
    ctx.roundRect(rx, tlY, 50, 28, 3);
    ctx.fill();

    if (bp.taillight === 'gtr-twin-round') {
      for (const ox of [12, 34]) {
        ctx.strokeStyle = headlightsOn ? '#ef4444' : '#b91c1c';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(rx + ox, tlY + 14, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = headlightsOn ? '#fca5a5' : '#7f1d1d';
        ctx.beginPath();
        ctx.arc(rx + ox, tlY + 14, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (bp.taillight === 'muscle-bar') {
      ctx.fillStyle = headlightsOn ? '#ef4444' : '#991b1b';
      ctx.fillRect(rx + 2, tlY + 4, 44, 20);
      ctx.fillStyle = '#171212';
      ctx.fillRect(rx + 15, tlY + 4, 3, 20);
      ctx.fillRect(rx + 30, tlY + 4, 3, 20);
    } else {
      ctx.fillStyle = headlightsOn ? '#ef4444' : '#991b1b';
      ctx.fillRect(rx + 2, tlY + 3, 44, 11);
      ctx.fillStyle = headlightsOn ? '#fca5a5' : '#dc2626';
      ctx.fillRect(rx + 4, tlY + 5, 36, 4);
      ctx.fillStyle = headlightsOn ? '#dc2626' : '#7f1d1d';
      ctx.fillRect(rx + 2, tlY + 15, 22, 10);
      ctx.fillStyle = headlightsOn ? '#f59e0b' : '#b45309';
      ctx.fillRect(rx + 25, tlY + 15, 14, 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(rx + 40, tlY + 15, 8, 10);
    }
  }

  private drawFactoryWingHd(
    ctx: CanvasRenderingContext2D,
    bp: CarBlueprint,
    p: PaintPreset['palette'],
    shiftY: number
  ): void {
    const S = BP_SCALE;
    const rx = bp.rearX * S;
    const deckY = sampleContourY(bp.upperProfile, bp.rearX + 8) * S + shiftY;

    ctx.save();
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    const paintGrad = ctx.createLinearGradient(0, deckY - 45, 0, deckY + 6);
    paintGrad.addColorStop(0, p.specular);
    paintGrad.addColorStop(0.35, p.highlight);
    paintGrad.addColorStop(0.8, p.base);
    paintGrad.addColorStop(1, p.shadow);

    switch (bp.factoryWing) {
      case 'ducktail':
      case 'csl-ducktail': {
        const lift = bp.factoryWing === 'csl-ducktail' ? 16 : 9;
        ctx.fillStyle = paintGrad;
        ctx.beginPath();
        ctx.moveTo(rx - 6, deckY - lift);
        ctx.quadraticCurveTo(rx + 30, deckY - lift * 0.5, rx + 72, deckY + 2);
        ctx.lineTo(rx, deckY + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'spoon-hatch': {
        const wy = bp.window.topY * S - 6 + shiftY;
        const wx = bp.window.roofLeftX * S - 10;
        ctx.fillStyle = this.carbonPattern ?? '#1e293b';
        ctx.beginPath();
        ctx.moveTo(wx - 48, wy - 8);
        ctx.lineTo(wx + 18, wy + 2);
        ctx.lineTo(wx + 12, wy + 10);
        ctx.lineTo(wx - 36, wy + 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'supra-hoop':
        ctx.fillStyle = paintGrad;
        ctx.beginPath();
        ctx.moveTo(rx - 4, deckY - 40);
        ctx.quadraticCurveTo(rx + 42, deckY - 46, rx + 84, deckY - 36);
        ctx.lineTo(rx + 84, deckY + 4);
        ctx.lineTo(rx + 66, deckY + 4);
        ctx.lineTo(rx + 66, deckY - 26);
        ctx.lineTo(rx + 18, deckY - 26);
        ctx.lineTo(rx + 18, deckY + 4);
        ctx.lineTo(rx, deckY + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'r32-wing':
      case 's14-low':
      case 'fd-99spec':
      case 'tegra-blade':
      case 's15-specr':
      case 'r34-pedestal':
      case 'evo-rally': {
        const h =
          bp.factoryWing === 'evo-rally'
            ? 52
            : bp.factoryWing === 'r34-pedestal'
              ? 42
              : bp.factoryWing === 'tegra-blade' || bp.factoryWing === 's15-specr'
                ? 34
                : 24;
        ctx.fillStyle = paintGrad;
        ctx.fillRect(rx + 6, deckY - h + 6, 12, h);
        ctx.strokeRect(rx + 6, deckY - h + 6, 12, h);
        ctx.fillRect(rx + 52, deckY - h + 6, 12, h);
        ctx.strokeRect(rx + 52, deckY - h + 6, 12, h);
        ctx.beginPath();
        ctx.roundRect(rx - 5, deckY - h, 78, 12, 3);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'e30-lip':
        ctx.fillStyle = '#161c26';
        ctx.beginPath();
        ctx.roundRect(rx - 3, deckY - 9, 58, 10, 2);
        ctx.fill();
        ctx.stroke();
        break;
      case 'nsx-flush':
        ctx.fillStyle = paintGrad;
        ctx.beginPath();
        ctx.roundRect(rx - 5, deckY - 24, 92, 11, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(rx + 2, deckY - 14, 16, 16);
        ctx.fillRect(rx + 72, deckY - 14, 14, 16);
        break;
      case 'whale-tail':
        // Iconic 930 Turbo black-rubber-edged whale-tail spoiler
        ctx.fillStyle = '#141922';
        ctx.beginPath();
        ctx.roundRect(rx - 18, deckY - 28, 116, 14, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = paintGrad;
        ctx.fillRect(rx - 4, deckY - 16, 94, 18);
        ctx.strokeRect(rx - 4, deckY - 16, 94, 18);
        ctx.fillStyle = '#0b0e15';
        ctx.fillRect(rx + 14, deckY - 14, 60, 8);
        break;
      case 'none':
        break;
    }

    // Gleaming chrome V8 supercharger blower scoop on 1970 Charger R/T
    if (bp.cues.hasBlowerScoop) {
      const sx = 648;
      const sy = 102 + shiftY;
      const scGrad = ctx.createLinearGradient(0, sy, 0, sy + 28);
      scGrad.addColorStop(0, '#ffffff');
      scGrad.addColorStop(0.4, '#e2e8f0');
      scGrad.addColorStop(0.8, '#64748b');
      scGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = scGrad;
      ctx.beginPath();
      ctx.roundRect(sx, sy, 100, 28, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(sx + 88, sy + 6, 12, 15);
    }

    ctx.restore();
  }

  /**
   * Sleek, dark-framed aluminum mesh front-mount intercooler tucked neatly inside
   * the lower front bumper grille opening and strictly clipped via source-atop
   * inside the HD sprite silhouette so it never protrudes past the bumper.
   */
  private drawClippedSpriteIntercoolerHd(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number,
    size: 'medium' | 'large'
  ): void {
    const w = size === 'large' ? 40 : 32;
    const h = size === 'large' ? 17 : 13;
    const left = Math.round(centerX - w * 0.5);
    const top = Math.round(centerY - h * 0.5);

    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';

    // Deep dark recessed grille bezel framing the aluminum core
    ctx.fillStyle = 'rgba(7, 10, 16, 0.92)';
    ctx.beginPath();
    ctx.roundRect(left - 2, top - 2, w + 4, h + 4, 2.5);
    ctx.fill();

    // Brushed satin aluminum bar-and-plate core
    const coreGrad = ctx.createLinearGradient(left, top, left, top + h);
    coreGrad.addColorStop(0, '#cbd5e1');
    coreGrad.addColorStop(0.45, '#94a3b8');
    coreGrad.addColorStop(1, '#475569');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, 1.5);
    ctx.fill();

    // Fine horizontal aluminum cooling fins & vertical mesh cross-ribs
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    for (let fy = top + 2.5; fy < top + h - 1.5; fy += 3.2) {
      ctx.fillRect(left + 2, fy, w - 4, 1.2);
    }
    ctx.fillStyle = 'rgba(30, 41, 59, 0.35)';
    for (let fx = left + 5; fx < left + w - 3; fx += 6) {
      ctx.fillRect(fx, top + 1, 1, h - 2);
    }

    // Subtle cast aluminum end-tank glint on inner edge
    ctx.fillStyle = 'rgba(248, 250, 252, 0.42)';
    ctx.fillRect(left + 1, top + 1, 3, h - 2);

    ctx.restore();
  }

  private drawCarbonGtWingHd(
    ctx: CanvasRenderingContext2D,
    wx: number,
    deckY: number
  ): void {
    ctx.save();
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.8;
    // Dual angled forged aluminum wing uprights planted solidly onto the trunk deck
    ctx.fillStyle = '#273041';
    ctx.beginPath();
    ctx.moveTo(wx - 4, deckY + 8);
    ctx.lineTo(wx + 7, deckY + 8);
    ctx.lineTo(wx - 6, deckY - 34);
    ctx.lineTo(wx - 15, deckY - 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Swept woven carbon airfoil blade & compact GT endplate
    ctx.fillStyle = this.carbonPattern ?? '#1b2230';
    ctx.beginPath();
    ctx.roundRect(wx - 50, deckY - 42, 74, 9, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0e131c';
    ctx.beginPath();
    ctx.roundRect(wx - 52, deckY - 46, 17, 18, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(wx - 48, deckY - 41, 4.5, 4.5);
    ctx.restore();
  }

  private compositeLiveryPixelsHd(
    ctx: CanvasRenderingContext2D,
    liveryPixels: Record<string, string> | undefined,
    shiftY: number,
    bodyMask?: HTMLCanvasElement
  ): void {
    if (!liveryPixels) return;
    const entries = Object.entries(liveryPixels);
    if (entries.length === 0) return;

    if (bodyMask) {
      // Render decals onto dedicated livery buffer and mask strictly to paintable metal panels
      const lctx = this.liveryCtx;
      lctx.clearRect(0, 0, this.liveryCanvas.width, this.liveryCanvas.height);
      lctx.save();
      lctx.globalCompositeOperation = 'source-over';
      for (const [coord, color] of entries) {
        const comma = coord.indexOf(',');
        if (comma <= 0) continue;
        const lx = Number(coord.slice(0, comma));
        const ly = Number(coord.slice(comma + 1));
        if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
        lctx.fillStyle = color;
        lctx.fillRect(Math.round(lx * BP_SCALE), Math.round(ly * BP_SCALE + shiftY), BP_SCALE, BP_SCALE);
      }
      lctx.globalCompositeOperation = 'destination-in';
      lctx.drawImage(bodyMask, 0, shiftY);
      lctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.liveryCanvas, 0, 0);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    for (const [coord, color] of entries) {
      const comma = coord.indexOf(',');
      if (comma <= 0) continue;
      const lx = Number(coord.slice(0, comma));
      const ly = Number(coord.slice(comma + 1));
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      ctx.fillStyle = color;
      // Map each logical 320x108 livery decal cell cleanly to 3x3 on the 960x324 HD body
      ctx.fillRect(Math.round(lx * BP_SCALE), Math.round(ly * BP_SCALE + shiftY), BP_SCALE, BP_SCALE);
    }
    ctx.restore();
  }
}
