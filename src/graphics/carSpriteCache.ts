import type { PaintColorId, PaintPreset } from '../types/game';

export const SPRITE_WIDTH = 960;
export const SPRITE_HEIGHT = 324;
export const MAX_TINTED_SPRITE_CACHE = 48;

// Blueprint coordinates in carBlueprints.ts are authored in 320x108 and scaled 3x into 960x324 HD
const BP_SCALE = 3;

export interface SpriteManifestEntry {
  modelId: string;
  spritePath: string;
  rearWheelX: number;
  frontWheelX: number;
  wheelY: number;
  wheelRadius: number;
  /** Calibrated alloy rim radius divided by outer tire radius (0.56..0.74) */
  innerRimRatio?: number;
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

// Module-level HD PNG sprite preload & LRU tint cache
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

export function preloadSpriteManifestOnce(): void {
  if (manifestLoadStarted || typeof window === 'undefined') return;
  manifestLoadStarted = true;

  fetch('./sprites/cars/manifest.json?v=4', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((manifest: Record<string, SpriteManifestEntry> | null) => {
      if (!manifest || typeof manifest !== 'object') return;
      for (const entry of Object.values(manifest)) {
        if (!entry || !entry.modelId || !entry.spritePath) continue;
        spriteManifestMap.set(entry.modelId, entry);

        const img = new Image();
        img.decoding = 'async';
        const onReady = () => {
          spriteImageCache.set(entry.modelId, img);
          notifySpriteListeners();
        };
        img.onload = () => {
          if (typeof img.decode === 'function') {
            img.decode().then(onReady, onReady);
          } else {
            onReady();
          }
        };
        img.src = entry.spritePath;
      }
    })
    .catch(() => {
      // Seamlessly render HD 960x324 vector automotive blueprints if manifest is absent
    });
}

export function addSpriteLoadListener(listener: () => void): () => void {
  preloadSpriteManifestOnce();
  spriteLoadListeners.add(listener);
  return () => {
    spriteLoadListeners.delete(listener);
  };
}

export function getSpriteImage(spriteId: string): HTMLImageElement | undefined {
  return spriteImageCache.get(spriteId);
}

export function getSpriteManifestEntry(
  spriteId: string
): SpriteManifestEntry | undefined {
  return spriteManifestMap.get(spriteId);
}

export function getSpriteBodyMask(spriteId: string): HTMLCanvasElement | undefined {
  return spriteBodyMaskCache.get(spriteId);
}

type Point2D = readonly [number, number];

/**
 * Calibrated native 960x324 light-housing polygons for models whose headlight lenses
 * have light anti-aliased edge pixels bridging into the painted fender/hood during
 * flood-fill detection. Vertices sit strictly along dark ink bezels so body paint
 * never bleeds onto crystal glass without leaving unpainted fender halos.
 */
const MODEL_LIGHT_HOUSING_POLYGONS: Readonly<
  Record<string, ReadonlyArray<ReadonlyArray<Point2D>>>
> = {
  'fiat-fiorino': [
    // Front swept-back headlight lens
    [
      [700, 157],
      [718, 158],
      [733, 163],
      [746, 171],
      [755, 180],
      [759, 188],
      [744, 188],
      [726, 183],
      [712, 177],
      [705, 168],
    ],
    // Front fender amber side turn marker + clear housing
    [
      [636, 168],
      [647, 168],
      [647, 173],
      [636, 173],
    ],
    // Rear vertical taillight + clear reverse lens
    [
      [181, 132],
      [198, 135],
      [199, 164],
      [194, 188],
      [181, 188],
    ],
  ],
  'opel-corsa': [
    // Tall swept-back front headlight cluster
    [
      [712, 149],
      [726, 151],
      [742, 157],
      [758, 166],
      [771, 176],
      [780, 188],
      [785, 198],
      [776, 199],
      [761, 194],
      [746, 186],
      [731, 175],
      [719, 162],
    ],
    // Rear taillight + inner clear reverse lens
    [
      [184, 152],
      [190, 140],
      [202, 134],
      [225, 131],
      [224, 136],
      [202, 157],
      [181, 169],
      [180, 161],
    ],
  ],
  'stuttgart-930': [
    // Upright front headlight glass + chrome bezel (strictly above painted nose slope)
    [
      [798, 149],
      [808, 151],
      [814, 157],
      [820, 172],
      [824, 187],
      [824, 196],
      [821, 196],
      [815, 185],
      [808, 170],
      [802, 158],
    ],
    // Rear taillight + amber signal + vertical chrome divider
    [
      [123, 189],
      [159, 189],
      [166, 204],
      [123, 204],
    ],
  ],
};

function pointInPolygon(
  x: number,
  y: number,
  poly: ReadonlyArray<Point2D>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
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
  bodyMaxY: number,
  spriteId?: string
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

  const calibratedPolys = spriteId ? MODEL_LIGHT_HOUSING_POLYGONS[spriteId] : undefined;
  if (calibratedPolys) {
    const scaleX = w / SPRITE_WIDTH;
    const scaleY = h / SPRITE_HEIGHT;
    for (const poly of calibratedPolys) {
      const scaledPoly: Point2D[] =
        scaleX === 1 && scaleY === 1
          ? (poly as Point2D[])
          : poly.map(([px, py]) => [px * scaleX, py * scaleY] as const);
      let minPX = w;
      let maxPX = 0;
      let minPY = h;
      let maxPY = 0;
      for (const [px, py] of scaledPoly) {
        if (px < minPX) minPX = px;
        if (px > maxPX) maxPX = px;
        if (py < minPY) minPY = py;
        if (py > maxPY) maxPY = py;
      }
      const xStart = Math.max(0, Math.floor(minPX));
      const xEnd = Math.min(w - 1, Math.ceil(maxPX));
      const yStart = Math.max(0, Math.floor(minPY));
      const yEnd = Math.min(h - 1, Math.ceil(maxPY));
      for (let py = yStart; py <= yEnd; py++) {
        for (let px = xStart; px <= xEnd; px++) {
          const p = py * w + px;
          if (data[p * 4 + 3] < 24) continue;
          if (pointInPolygon(px, py, scaledPoly)) {
            mask[p] = 1;
          }
        }
      }
    }
  }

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

export function getOrBuildTintedPngSprite(
  spriteId: string,
  img: HTMLImageElement,
  paintId: PaintColorId,
  paint: PaintPreset,
  axles: { rearWheelX: number; frontWheelX: number; wheelY: number; wheelRadius: number },
  mirrorAnchor: { x: number; y: number }
): HTMLCanvasElement {
  const cacheKey = `${spriteId}:${paintId}`;
  const cached = tintedSpriteCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order on cache hit
    tintedSpriteCache.delete(cacheKey);
    tintedSpriteCache.set(cacheKey, cached);
    return cached;
  }

  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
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
    bodyMaxY,
    spriteId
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
  if (tintedSpriteCache.size >= MAX_TINTED_SPRITE_CACHE) {
    const oldestKey = tintedSpriteCache.keys().next().value;
    if (oldestKey !== undefined) {
      tintedSpriteCache.delete(oldestKey);
    }
  }
  tintedSpriteCache.set(cacheKey, canvas);
  return canvas;
}
