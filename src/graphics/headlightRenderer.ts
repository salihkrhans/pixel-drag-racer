import type { CarBlueprint, HeadlightTone } from './carBlueprints';
import { PixelArtCarRenderer } from './PixelArtCarRenderer';

export type HeadlightBeamVariant = HeadlightTone | 'highbeam';

export interface VehicleLightDrawParams {
  carCenterX: number;
  groundY: number;
  scale: number;
  bp: CarBlueprint;
  rideHeightPx: number;
  idleBouncePx?: number;
  pitchRad?: number;
  tiltRad?: number;
  flipX?: boolean;
  isHighBeam?: boolean;
  isTraffic?: boolean;
  isBraking?: boolean;
  isRain?: boolean;
  speedMs?: number;
  elapsedSec?: number;
}

const BEAM_TEX_W = 256;
const BEAM_TEX_H = 128;
const WISP_TEX_W = 256;
const WISP_TEX_H = 96;
const MIST_TEX_W = 144;
const MIST_TEX_H = 96;

const beamTextureCache = new Map<HeadlightBeamVariant, HTMLCanvasElement>();
const wispTextureCache = new Map<HeadlightBeamVariant, HTMLCanvasElement>();
const rearMistTextureCache = new Map<'cruise' | 'brake', HTMLCanvasElement>();

function getBeamVariantPalette(variant: HeadlightBeamVariant): {
  coreRgb: readonly [number, number, number];
  outerRgb: readonly [number, number, number];
  poolColor: string;
  haloInner: string;
  haloOuter: string;
  coreHot: string;
} {
  if (variant === 'highbeam') {
    return {
      coreRgb: [255, 255, 255],
      outerRgb: [224, 244, 255],
      poolColor: '240, 248, 255',
      haloInner: 'rgba(255, 255, 255, 0.90)',
      haloOuter: 'rgba(205, 234, 255, 0)',
      coreHot: 'rgba(255, 255, 255, 0.96)',
    };
  }
  if (variant === 'xenon') {
    return {
      coreRgb: [248, 253, 255],
      outerRgb: [212, 236, 255],
      poolColor: '226, 242, 255',
      haloInner: 'rgba(248, 253, 255, 0.84)',
      haloOuter: 'rgba(186, 224, 255, 0)',
      coreHot: 'rgba(255, 255, 255, 0.92)',
    };
  }
  return {
    coreRgb: [255, 245, 220],
    outerRgb: [255, 222, 166],
    poolColor: '255, 234, 188',
    haloInner: 'rgba(255, 245, 220, 0.82)',
    haloOuter: 'rgba(255, 212, 148, 0)',
    coreHot: 'rgba(255, 251, 238, 0.90)',
  };
}

/**
 * Generates and caches a 256x128 whisper-soft Gaussian-feathered atmospheric mist cone.
 * Top, bottom, and far boundaries dissolve invisibly to alpha=0 with zero hard edges.
 */
function getOrBuildBeamTexture(
  variant: HeadlightBeamVariant
): HTMLCanvasElement | null {
  const existing = beamTextureCache.get(variant);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = BEAM_TEX_W;
  canvas.height = BEAM_TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(BEAM_TEX_W, BEAM_TEX_H);
  const data = imgData.data;
  const palette = getBeamVariantPalette(variant);
  // Subtle airy base peak so dry low-beam stays ~0.10-0.12 alpha rather than milky opaque slabs
  const intensityScale = variant === 'highbeam' ? 0.44 : 0.24;

  for (let y = 0; y < BEAM_TEX_H; y++) {
    for (let x = 0; x < BEAM_TEX_W; x++) {
      const u = x / (BEAM_TEX_W - 1);

      const entryFade = Math.min(1, u / 0.055);
      const lengthFade = Math.pow(Math.max(0, 1 - u), 1.65);

      const axisY = 0.44 + u * 0.14;
      const halfSpread = 0.055 + Math.pow(u, 0.74) * 0.44;
      const dv = (y / (BEAM_TEX_H - 1) - axisY) / halfSpread;

      const outerGauss = Math.exp(-dv * dv * 2.95);
      const innerGauss = Math.exp(-dv * dv * 7.8);
      const edgeGuard = Math.max(
        0,
        1 - Math.pow(Math.abs(y / (BEAM_TEX_H - 1) - 0.5) * 2, 3.8)
      );

      const alpha = Math.min(
        1,
        entryFade *
          lengthFade *
          edgeGuard *
          intensityScale *
          (outerGauss * 0.65 + innerGauss * 0.35)
      );

      if (alpha <= 0.002) continue;

      const coreMix = Math.min(1, innerGauss * (1 - u * 0.52));
      const r = Math.round(
        palette.outerRgb[0] + (palette.coreRgb[0] - palette.outerRgb[0]) * coreMix
      );
      const g = Math.round(
        palette.outerRgb[1] + (palette.coreRgb[1] - palette.outerRgb[1]) * coreMix
      );
      const b = Math.round(
        palette.outerRgb[2] + (palette.coreRgb[2] - palette.outerRgb[2]) * coreMix
      );

      const idx = (y * BEAM_TEX_W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  beamTextureCache.set(variant, canvas);
  return canvas;
}

/**
 * Generates and caches a translucent multi-band atmospheric micro-haze texture
 * drawn gently drifting along the headlight beam to create airy depth.
 */
function getOrBuildMistWispTexture(
  variant: HeadlightBeamVariant
): HTMLCanvasElement | null {
  const existing = wispTextureCache.get(variant);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = WISP_TEX_W;
  canvas.height = WISP_TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(WISP_TEX_W, WISP_TEX_H);
  const data = imgData.data;
  const palette = getBeamVariantPalette(variant);

  for (let y = 0; y < WISP_TEX_H; y++) {
    for (let x = 0; x < WISP_TEX_W; x++) {
      const u = x / (WISP_TEX_W - 1);
      const v = y / (WISP_TEX_H - 1);

      const entryFade = Math.min(1, u / 0.14);
      const lengthFade = Math.pow(Math.max(0, 1 - u), 1.45);
      const axisY = 0.45 + u * 0.13;
      const halfSpread = 0.08 + Math.pow(u, 0.72) * 0.40;
      const dv = (v - axisY) / halfSpread;
      const env = Math.exp(-dv * dv * 3.1);
      const edgeGuard = Math.max(0, 1 - Math.pow(Math.abs(v - 0.5) * 2, 3.6));

      // Smooth organic atmospheric haze ripples (no hard speckles)
      const waveA = 0.5 + 0.5 * Math.sin(u * 21.0 + v * 10.5);
      const waveB = 0.5 + 0.5 * Math.cos(u * 34.0 - v * 15.0 + 1.4);
      const wispDensity = 0.25 + 0.75 * (waveA * 0.6 + waveB * 0.4);

      const alpha = Math.min(
        1,
        entryFade * lengthFade * env * edgeGuard * wispDensity * 0.46
      );
      if (alpha <= 0.002) continue;

      const idx = (y * WISP_TEX_W + x) * 4;
      data[idx] = Math.round((palette.coreRgb[0] + 255) * 0.5);
      data[idx + 1] = Math.round((palette.coreRgb[1] + 255) * 0.5);
      data[idx + 2] = Math.round((palette.coreRgb[2] + 255) * 0.5);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  wispTextureCache.set(variant, canvas);
  return canvas;
}

/**
 * Generates and caches a 144x96 Gaussian-feathered rear crimson mist texture
 * radiating backward from the taillight lens.
 */
function getOrBuildRearMistTexture(
  mode: 'cruise' | 'brake'
): HTMLCanvasElement | null {
  const existing = rearMistTextureCache.get(mode);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = MIST_TEX_W;
  canvas.height = MIST_TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(MIST_TEX_W, MIST_TEX_H);
  const data = imgData.data;
  const peakAlpha = mode === 'brake' ? 0.42 : 0.22;

  for (let y = 0; y < MIST_TEX_H; y++) {
    for (let x = 0; x < MIST_TEX_W; x++) {
      const u = 1 - x / (MIST_TEX_W - 1);
      const entryFade = Math.min(1, u / 0.055);
      const lengthFade = Math.pow(Math.max(0, 1 - u), 1.9);

      const spreadY = 0.14 + Math.pow(u, 0.65) * 0.32;
      const dv = (y / (MIST_TEX_H - 1) - 0.5) / spreadY;
      const gaussY = Math.exp(-dv * dv * 3.1);
      const edgeGuard = Math.max(
        0,
        1 - Math.pow(Math.abs(y / (MIST_TEX_H - 1) - 0.5) * 2, 4.0)
      );

      const alpha = Math.min(1, entryFade * lengthFade * gaussY * edgeGuard * peakAlpha);
      if (alpha <= 0.002) continue;

      const hotMix = Math.exp(-dv * dv * 8.5) * Math.max(0, 1 - u * 1.4);
      const idx = (y * MIST_TEX_W + x) * 4;
      data[idx] = Math.round(235 + 20 * hotMix);
      data[idx + 1] = Math.round(32 + 65 * hotMix);
      data[idx + 2] = Math.round(38 + 65 * hotMix);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  rearMistTextureCache.set(mode, canvas);
  return canvas;
}

function transformBlueprintPoint(
  localX: number,
  localY: number,
  params: VehicleLightDrawParams
): { sx: number; sy: number } {
  const {
    carCenterX,
    groundY,
    scale,
    bp,
    rideHeightPx,
    idleBouncePx = 0,
    pitchRad = 0,
    flipX = false,
  } = params;

  const spriteW = PixelArtCarRenderer.SPRITE_WIDTH * scale;
  const drawX = carCenterX - spriteW / 2;
  const drawY = groundY - PixelArtCarRenderer.GROUND_Y * scale;
  const shiftY = PixelArtCarRenderer.getRideShiftY(rideHeightPx, idleBouncePx);

  let px = localX;
  let py = localY + shiftY;

  if (Math.abs(pitchRad) > 0.0005) {
    const pivotX = (bp.rearWheelX + bp.frontWheelX) * 0.5;
    const pivotY = bp.wheelY;
    const rx = px - pivotX;
    const ry = py - pivotY;
    const cosP = Math.cos(pitchRad);
    const sinP = Math.sin(pitchRad);
    px = pivotX + rx * cosP - ry * sinP;
    py = pivotY + rx * sinP + ry * cosP;
  }

  if (flipX) {
    px = PixelArtCarRenderer.SPRITE_WIDTH - px;
  }

  return {
    sx: drawX + px * scale,
    sy: drawY + py * scale,
  };
}

/**
 * Computes the calibrated screen-space headlight lens coordinates `(lampX, lampY)`.
 */
export function computeHeadlightAnchor(params: VehicleLightDrawParams): {
  lampX: number;
  lampY: number;
  aimAngleRad: number;
} {
  const { sx: lampX, sy: lampY } = transformBlueprintPoint(
    params.bp.headlightX,
    params.bp.headlightY,
    params
  );
  const pitchRad = params.pitchRad ?? 0;
  const tiltRad = params.tiltRad ?? 0;
  const pitchAim = params.flipX ? -pitchRad * 0.65 : pitchRad * 0.65;
  return {
    lampX,
    lampY,
    aimAngleRad: tiltRad + pitchAim,
  };
}

/**
 * Computes the calibrated screen-space rear taillight housing center & dimensions.
 */
export function computeTaillightAnchor(params: VehicleLightDrawParams): {
  tailX: number;
  tailY: number;
  tailW: number;
  tailH: number;
} {
  const { sx: tailX, sy: tailY } = transformBlueprintPoint(
    params.bp.taillightX,
    params.bp.taillightY,
    params
  );
  return {
    tailX,
    tailY,
    tailW: params.bp.taillightW * params.scale,
    tailH: params.bp.taillightH * params.scale,
  };
}

/**
 * Layer 2 & 3 (drawn just behind car sprite):
 * Subtle ground-only elliptical asphalt road illumination pool + whisper-soft
 * translucent drifting atmospheric mist beam.
 */
export function drawHeadlightBeamAndRoadWash(
  ctx: CanvasRenderingContext2D,
  params: VehicleLightDrawParams
): void {
  const isHighBeam = Boolean(params.isHighBeam);
  const isTraffic = Boolean(params.isTraffic);
  const isRain = Boolean(params.isRain);
  const elapsedSec = params.elapsedSec ?? 0;
  const speedMs = params.speedMs ?? 0;
  const variant: HeadlightBeamVariant = isHighBeam
    ? 'highbeam'
    : params.bp.headlightTone;
  const palette = getBeamVariantPalette(variant);

  const { lampX, lampY, aimAngleRad } = computeHeadlightAnchor(params);
  const visScale = params.scale * 3;
  const dir = params.flipX ? -1 : 1;

  const beamLength = Math.round(
    (isHighBeam ? 305 : isTraffic ? 132 : 210) * visScale
  );
  const beamHeight = Math.round(
    (isHighBeam ? 104 : isTraffic ? 60 : 84) * visScale
  );

  // Airy mid-air mist opacity (~0.05 traffic, ~0.11 dry low-beam, ~0.17 rain, ~0.28 Selektör)
  const beamAlpha = isHighBeam
    ? 0.64
    : isTraffic
      ? 0.25
      : isRain
        ? 0.72
        : 0.50;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Layer 3: Ground-Only Asphalt Road Illumination Pool ahead of front tire
  const poolCenterX = lampX + dir * beamLength * (isTraffic ? 0.46 : 0.52);
  const poolCenterY = params.groundY + 1.2 * visScale;
  const poolRx = beamLength * (isHighBeam ? 0.56 : 0.50);
  const poolRy = Math.max(8, (isRain ? 18 : 13) * visScale);

  ctx.save();
  ctx.translate(poolCenterX, poolCenterY);
  ctx.scale(1, poolRy / Math.max(1, poolRx));
  const poolGrad = ctx.createRadialGradient(0, 0, poolRx * 0.08, 0, 0, poolRx);
  const peakPoolA = isHighBeam
    ? 0.24
    : isTraffic
      ? 0.08
      : isRain
        ? 0.19
        : 0.14;
  poolGrad.addColorStop(0, `rgba(${palette.poolColor}, ${peakPoolA.toFixed(2)})`);
  poolGrad.addColorStop(
    0.58,
    `rgba(${palette.poolColor}, ${(peakPoolA * 0.42).toFixed(2)})`
  );
  poolGrad.addColorStop(1, `rgba(${palette.poolColor}, 0)`);
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, poolRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Layer 2: Delicate Translucent Atmospheric Mist + Drifting Micro-Haze Ribbons
  const beamTex = getOrBuildBeamTexture(variant);
  const wispTex = getOrBuildMistWispTexture(variant);

  if (beamTex) {
    ctx.save();
    ctx.translate(lampX, lampY);
    if (params.flipX) {
      ctx.scale(-1, 1);
      ctx.rotate(-aimAngleRad);
    } else {
      ctx.rotate(aimAngleRad);
    }

    // Subtle organic breathing & drifting atmospheric mist ribbons
    const shimmer = 0.94 + 0.06 * Math.sin(elapsedSec * 2.2 + lampX * 0.01);
    ctx.globalAlpha = beamAlpha * shimmer;
    ctx.drawImage(
      beamTex,
      2 * visScale,
      -beamHeight * 0.44,
      beamLength,
      beamHeight
    );

    if (wispTex && !isTraffic) {
      const driftSpeed = 0.42 + Math.min(0.65, speedMs * 0.012);
      const wispPeakAlpha = isHighBeam ? 0.18 : isRain ? 0.13 : 0.09;
      for (let i = 0; i < 2; i++) {
        const phase = ((elapsedSec * driftSpeed + i * 0.5) % 1 + 1) % 1;
        const fade = Math.sin(phase * Math.PI);
        const wispOffsetX = phase * beamLength * 0.14;
        const wispOffsetY =
          Math.sin(elapsedSec * 1.6 + i * 2.4) * 1.6 * visScale;
        ctx.globalAlpha = wispPeakAlpha * fade;
        ctx.drawImage(
          wispTex,
          (4 * visScale + wispOffsetX),
          -beamHeight * 0.39 + wispOffsetY,
          beamLength * 0.92,
          beamHeight * 0.86
        );
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Layer 1 (drawn right AFTER car sprite):
 * Clean Pixel Car Racer–style flush illuminated lens seated strictly inside the
 * headlight glass housing (tight 1-2px rim glow, NO giant white blob in mid-air).
 */
export function drawHeadlightLensBloom(
  ctx: CanvasRenderingContext2D,
  params: VehicleLightDrawParams
): void {
  const isHighBeam = Boolean(params.isHighBeam);
  const isTraffic = Boolean(params.isTraffic);
  const variant: HeadlightBeamVariant = isHighBeam
    ? 'highbeam'
    : params.bp.headlightTone;
  const palette = getBeamVariantPalette(variant);
  const { lampX, lampY } = computeHeadlightAnchor(params);
  const visScale = params.scale * 3;
  const lensRatioY = Math.max(0.75, Math.min(1.4, params.bp.headlightH / 18));

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Tight 1-2px rim glow strictly hugging the glass housing
  const haloR = Math.max(
    3.5,
    (isHighBeam ? 11.5 : isTraffic ? 4.2 : 5.4) * visScale
  );
  const haloGrad = ctx.createRadialGradient(
    lampX,
    lampY,
    Math.max(0.5, 0.9 * visScale),
    lampX,
    lampY,
    haloR
  );
  haloGrad.addColorStop(0, palette.haloInner);
  haloGrad.addColorStop(
    0.35,
    `rgba(${palette.poolColor}, ${isHighBeam ? 0.48 : 0.22})`
  );
  haloGrad.addColorStop(1, palette.haloOuter);

  ctx.save();
  ctx.translate(lampX, lampY);
  ctx.scale(1, 0.84 * lensRatioY);
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp illuminated glass lens core strictly within headlight bounds
  const coreRx = Math.max(1.5, (isHighBeam ? 3.5 : isTraffic ? 1.85 : 2.35) * visScale);
  const coreRy = coreRx * 0.72 * lensRatioY;
  ctx.fillStyle = palette.coreHot;
  ctx.beginPath();
  ctx.ellipse(lampX, lampY, coreRx, coreRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Clean horizontal glint flare ONLY when actively flashing Selektör high-beams
  if (isHighBeam) {
    const glintHalfW = 19 * visScale;
    const glintGrad = ctx.createLinearGradient(
      lampX - glintHalfW,
      lampY,
      lampX + glintHalfW,
      lampY
    );
    glintGrad.addColorStop(0, `rgba(${palette.poolColor}, 0)`);
    glintGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.62)');
    glintGrad.addColorStop(1, `rgba(${palette.poolColor}, 0)`);
    ctx.fillStyle = glintGrad;
    ctx.fillRect(
      lampX - glintHalfW,
      lampY - 0.9 * visScale,
      glintHalfW * 2,
      1.8 * visScale
    );
  }

  ctx.restore();
}

/**
 * Rear Pass 1 (drawn just behind car sprite):
 * Soft crimson asphalt reflection beneath rear overhang + restrained rear crimson mist.
 */
export function drawTaillightRoadAndMist(
  ctx: CanvasRenderingContext2D,
  params: VehicleLightDrawParams
): void {
  const isBraking = Boolean(params.isBraking);
  const isRain = Boolean(params.isRain);
  const isTraffic = Boolean(params.isTraffic);
  const speedMs = params.speedMs ?? 0;
  const { tailX, tailY, tailH } = computeTaillightAnchor(params);
  const visScale = params.scale * 3;
  const dir = params.flipX ? -1 : 1;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Soft Asphalt Red Reflection Pool beneath rear overhang
  const speedExtend = Math.min(22, Math.max(0, speedMs - 10) * 0.45) * visScale;
  const poolRx = (isBraking ? 38 : 24) * visScale + speedExtend * 0.55;
  const poolRy = Math.max(4, (isRain ? 9 : 6.5) * visScale);
  const poolX = tailX - dir * poolRx * 0.35;
  const poolY = params.groundY + 1.0 * visScale;

  ctx.save();
  ctx.translate(poolX, poolY);
  ctx.scale(1, poolRy / Math.max(1, poolRx));
  const poolGrad = ctx.createRadialGradient(0, 0, poolRx * 0.06, 0, 0, poolRx);
  const peakA = (isBraking ? 0.28 : isTraffic ? 0.11 : 0.15) * (isRain ? 1.25 : 1.0);
  poolGrad.addColorStop(0, `rgba(239, 68, 68, ${Math.min(0.36, peakA).toFixed(2)})`);
  poolGrad.addColorStop(0.58, `rgba(220, 38, 38, ${(peakA * 0.36).toFixed(2)})`);
  poolGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, poolRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Restrained rear crimson mist radiating softly backward from taillight lens
  const mistTex = getOrBuildRearMistTexture(isBraking ? 'brake' : 'cruise');
  if (mistTex) {
    const mistW = (isBraking ? 44 : 28) * visScale + speedExtend * 0.6;
    const mistH = Math.max(15 * visScale, tailH * 2.0 + (isBraking ? 12 : 6) * visScale);
    ctx.save();
    ctx.translate(tailX, tailY);
    if (params.flipX) {
      ctx.scale(-1, 1);
    }
    ctx.globalAlpha = isBraking ? 0.88 : isTraffic ? 0.54 : 0.7;
    ctx.drawImage(mistTex, -mistW + 2 * visScale, -mistH * 0.5, mistW, mistH);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Rear Pass 2 (drawn immediately AFTER car sprite):
 * Flush shape-matched glowing crimson lens core seated strictly inside rear taillight housing.
 */
export function drawTaillightLensGlow(
  ctx: CanvasRenderingContext2D,
  params: VehicleLightDrawParams
): void {
  const isBraking = Boolean(params.isBraking);
  const { tailX, tailY, tailW, tailH } = computeTaillightAnchor(params);
  const visScale = params.scale * 3;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const haloRx = Math.max(3.5, tailW * 0.85 + (isBraking ? 6 : 2.5) * visScale);
  const haloRy = Math.max(3.5, tailH * 0.78 + (isBraking ? 5 : 2.2) * visScale);
  ctx.save();
  ctx.translate(tailX, tailY);
  ctx.scale(1, haloRy / Math.max(1, haloRx));
  const haloGrad = ctx.createRadialGradient(0, 0, haloRx * 0.1, 0, 0, haloRx);
  haloGrad.addColorStop(0, isBraking ? 'rgba(255, 108, 108, 0.82)' : 'rgba(255, 54, 54, 0.54)');
  haloGrad.addColorStop(0.5, isBraking ? 'rgba(239, 68, 68, 0.36)' : 'rgba(220, 38, 38, 0.16)');
  haloGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, haloRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Flush glowing lens core matching the taillight housing dimensions
  const coreRx = Math.max(1.4, tailW * 0.45);
  const coreRy = Math.max(1.4, tailH * 0.45);
  ctx.fillStyle = isBraking ? 'rgba(255, 68, 68, 0.90)' : 'rgba(255, 42, 42, 0.72)';
  ctx.beginPath();
  ctx.ellipse(tailX, tailY, coreRx, coreRy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isBraking ? 'rgba(255, 194, 194, 0.92)' : 'rgba(255, 112, 112, 0.68)';
  ctx.beginPath();
  ctx.ellipse(tailX, tailY, coreRx * 0.58, coreRy * 0.54, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
