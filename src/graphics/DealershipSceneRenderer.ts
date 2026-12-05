import { PixelArtCarRenderer, type CarRenderState } from './PixelArtCarRenderer';
import type { Car, CarVisualUpgrades, PaintColorId } from '../types/game';

export const SHOWROOM_WIDTH = 1280;
export const SHOWROOM_HEIGHT = 720;

const CAR_TRANSITION_SEC = 0.32;
const CAR_SLIDE_DISTANCE_PX = 95;
const PAINT_TRANSITION_SEC = 0.18;

export interface DealershipShowroomFrame {
  car: Car;
  paintOverrideId?: PaintColorId;
  upgrades?: CarVisualUpgrades;
  isUsedLot?: boolean;
  /** Carousel navigation direction: 1 = next (right-to-left glide), -1 = prev (left-to-right glide) */
  transitionDirection?: 1 | -1;
  elapsedSec: number;
}

// Module-level optional custom 1280x720 showroom-bg.png loader (zero 404 when absent)
let showroomBgLoadStarted = false;
let customShowroomBgImage: HTMLImageElement | null = null;

function preloadCustomShowroomBgOnce(): void {
  if (showroomBgLoadStarted || typeof window === 'undefined') return;
  showroomBgLoadStarted = true;

  fetch('./sprites/showroom.json')
    .then((res) => (res.ok ? res.json() : null))
    .then((meta: { bgPath?: string | null } | null) => {
      if (!meta?.bgPath) return;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        customShowroomBgImage = img;
      };
      img.src = meta.bgPath;
    })
    .catch(() => {
      // Seamlessly use native 1280x720 procedural Gran Turismo 7 showroom fallback
    });
}

/**
 * Native 1280x720 High-Definition Gran Turismo 7 / Brand Central Luxury Showroom.
 * Architectural dark-slate & brushed-steel framing, panoramic floor-to-ceiling
 * glass windows overlooking a moody twilight skyline, overhead recessed LED
 * softbox ceiling panels with volumetric light beams, and a dark polished granite
 * circular turntable with soft mirror reflection under the 1:1 960x324 HD vehicle.
 */
export class DealershipSceneRenderer {
  public static readonly WIDTH = SHOWROOM_WIDTH;
  public static readonly HEIGHT = SHOWROOM_HEIGHT;

  private readonly carRenderer: PixelArtCarRenderer;
  private readonly staticNewBg: HTMLCanvasElement;
  private readonly staticUsedBg: HTMLCanvasElement;

  // Smooth 320ms car slide/crossfade transition state
  private activeCarKey: string | null = null;
  private lastCarState: CarRenderState | null = null;
  private outgoingCarState: CarRenderState | null = null;
  private carTransitionStartSec = -10;
  private carTransitionDir: 1 | -1 = 1;

  // Smooth 180ms factory paint-swatch color interpolation state
  private lastPaintId: PaintColorId | null = null;
  private outgoingPaintId: PaintColorId | null = null;
  private paintTransitionStartSec = -10;

  constructor() {
    preloadCustomShowroomBgOnce();
    this.carRenderer = new PixelArtCarRenderer();

    this.staticNewBg = document.createElement('canvas');
    this.staticNewBg.width = SHOWROOM_WIDTH;
    this.staticNewBg.height = SHOWROOM_HEIGHT;
    const newCtx = this.staticNewBg.getContext('2d');
    if (!newCtx) throw new Error('Failed to initialize showroom backdrop canvas');
    newCtx.imageSmoothingEnabled = true;
    newCtx.imageSmoothingQuality = 'high';
    this.bakeLuxuryShowroomBackdrop(newCtx, false);

    this.staticUsedBg = document.createElement('canvas');
    this.staticUsedBg.width = SHOWROOM_WIDTH;
    this.staticUsedBg.height = SHOWROOM_HEIGHT;
    const usedCtx = this.staticUsedBg.getContext('2d');
    if (!usedCtx) throw new Error('Failed to initialize used-lot backdrop canvas');
    usedCtx.imageSmoothingEnabled = true;
    usedCtx.imageSmoothingQuality = 'high';
    this.bakeLuxuryShowroomBackdrop(usedCtx, true);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    frame: DealershipShowroomFrame
  ): void {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. Custom 1280x720 showroom-bg.png full-bleed backdrop (or procedural GT7 showroom fallback)
    if (customShowroomBgImage) {
      ctx.drawImage(customShowroomBgImage, 0, 0, SHOWROOM_WIDTH, SHOWROOM_HEIGHT);
      if (frame.isUsedLot) {
        // Subtle warm tungsten showroom tint overlay for Used & Project Market
        ctx.fillStyle = 'rgba(217, 119, 6, 0.08)';
        ctx.fillRect(0, 0, SHOWROOM_WIDTH, SHOWROOM_HEIGHT);
      }
    } else {
      ctx.drawImage(frame.isUsedLot ? this.staticUsedBg : this.staticNewBg, 0, 0);
      // 2. Soft volumetric studio light beams cascading from overhead LED ceiling panels
      this.drawVolumetricLedBeams(ctx, frame.elapsedSec, Boolean(frame.isUsedLot));
    }

    // Stage focal center shifted slightly left of widescreen center so the hero car & granite
    // turntable remain 100% unobstructed beside the right floating frosted-glass spec panel
    const stageCx = 486;
    const turntableCy = 574;

    // 3. Soft radial spotlight pool on the dark polished granite turntable floor
    const poolGrad = ctx.createRadialGradient(stageCx, turntableCy, 40, stageCx, turntableCy, 440);
    if (frame.isUsedLot) {
      poolGrad.addColorStop(0, 'rgba(251, 191, 36, 0.14)');
      poolGrad.addColorStop(0.55, 'rgba(217, 119, 6, 0.05)');
      poolGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    } else {
      poolGrad.addColorStop(0, 'rgba(224, 242, 254, 0.13)');
      poolGrad.addColorStop(0.55, 'rgba(6, 182, 212, 0.05)');
      poolGrad.addColorStop(1, 'rgba(6, 182, 212, 0)');
    }
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 2, 446, 50, 0, 0, Math.PI * 2);
    ctx.fillStyle = poolGrad;
    ctx.fill();
    ctx.restore();

    // 4. High-definition 960x324 showcase vehicle + polished granite mirror reflection
    const carScale = 0.88; // 845px wide -> sits cleanly inside x = 63..909 with zero panel overlap
    const platformFloorY = 568;
    const destX = Math.round(
      stageCx - (PixelArtCarRenderer.SPRITE_WIDTH * carScale) / 2
    );
    const destY = platformFloorY - Math.round(PixelArtCarRenderer.GROUND_Y * carScale);

    const visual = frame.paintOverrideId
      ? { ...frame.car.visual, paintColorId: frame.paintOverrideId, headlightsOn: false }
      : { ...frame.car.visual, headlightsOn: false };

    const carKey = `${frame.car.id}:${frame.car.bodyStyle}`;
    const currentPaintId = visual.paintColorId;

    const carState: CarRenderState = {
      visual,
      bodyStyle: frame.car.bodyStyle,
      upgrades: frame.upgrades,
      liveryPixels: frame.car.liveryPixels,
      wheelAngleRad: 0.25,
      elapsedSec: frame.elapsedSec,
    };

    // Detect vehicle change -> trigger 320ms cubic ease-out horizontal slide & crossfade
    if (this.activeCarKey !== null && this.activeCarKey !== carKey && this.lastCarState) {
      this.outgoingCarState = {
        ...this.lastCarState,
        visual: { ...this.lastCarState.visual },
      };
      this.carTransitionStartSec = frame.elapsedSec;
      this.carTransitionDir = frame.transitionDirection ?? 1;
      // Clear any pending paint fade when changing cars
      this.outgoingPaintId = null;
      this.lastPaintId = currentPaintId;
    } else if (
      this.activeCarKey === carKey &&
      this.lastPaintId !== null &&
      this.lastPaintId !== currentPaintId
    ) {
      // Same vehicle, different paint swatch -> trigger 180ms smooth metallic clear-coat lerp
      this.outgoingPaintId = this.lastPaintId;
      this.paintTransitionStartSec = frame.elapsedSec;
      this.lastPaintId = currentPaintId;
    } else if (this.activeCarKey === null) {
      this.lastPaintId = currentPaintId;
    }
    this.activeCarKey = carKey;
    this.lastCarState = carState;

    const rawCarT =
      this.outgoingCarState !== null
        ? Math.max(0, Math.min(1, (frame.elapsedSec - this.carTransitionStartSec) / CAR_TRANSITION_SEC))
        : 1;
    const carEased = 1 - Math.pow(1 - rawCarT, 3); // Cubic ease-out
    if (rawCarT >= 1) {
      this.outgoingCarState = null;
    }

    const rawPaintT =
      this.outgoingPaintId !== null
        ? Math.max(0, Math.min(1, (frame.elapsedSec - this.paintTransitionStartSec) / PAINT_TRANSITION_SEC))
        : 1;
    const paintEased = 1 - Math.pow(1 - rawPaintT, 2); // Smooth quadratic ease-out
    if (rawPaintT >= 1) {
      this.outgoingPaintId = null;
    }

    const drawVehicleWithShadow = (
      stateToDraw: CarRenderState,
      dxPx: number,
      alpha: number,
      fadeFromPaintId: PaintColorId | null,
      fadeProgress: number
    ) => {
      if (alpha <= 0.005) return;
      const x = destX + dxPx;
      const cx = stageCx + dxPx;

      // Grounded studio ambient-occlusion contact shadow directly under chassis
      ctx.save();
      ctx.globalAlpha = alpha;
      const shadowGrad = ctx.createRadialGradient(
        cx,
        platformFloorY + 2,
        20,
        cx,
        platformFloorY + 2,
        365
      );
      shadowGrad.addColorStop(0, 'rgba(2, 5, 11, 0.74)');
      shadowGrad.addColorStop(0.65, 'rgba(2, 5, 11, 0.36)');
      shadowGrad.addColorStop(1, 'rgba(2, 5, 11, 0)');
      ctx.beginPath();
      ctx.ellipse(cx, platformFloorY + 3, 370, 15, 0, 0, Math.PI * 2);
      ctx.fillStyle = shadowGrad;
      ctx.fill();
      ctx.restore();

      if (fadeFromPaintId && fadeProgress < 1) {
        const prevPaintState: CarRenderState = {
          ...stateToDraw,
          visual: { ...stateToDraw.visual, paintColorId: fadeFromPaintId },
        };
        // Smooth per-pixel clear-coat color lerp on reflection & body
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          platformFloorY,
          prevPaintState,
          carScale,
          0.28 * alpha * (1 - fadeProgress)
        );
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          platformFloorY,
          stateToDraw,
          carScale,
          0.28 * alpha * fadeProgress
        );

        ctx.save();
        ctx.globalAlpha = alpha;
        this.carRenderer.renderTo(ctx, x, destY, prevPaintState, carScale);
        ctx.globalAlpha = alpha * fadeProgress;
        this.carRenderer.renderTo(ctx, x, destY, stateToDraw, carScale);
        ctx.restore();
      } else {
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          platformFloorY,
          stateToDraw,
          carScale,
          0.28 * alpha
        );
        ctx.save();
        ctx.globalAlpha = alpha;
        this.carRenderer.renderTo(ctx, x, destY, stateToDraw, carScale);
        ctx.restore();
      }
    };

    if (this.outgoingCarState && rawCarT < 1) {
      const outDx = Math.round(-this.carTransitionDir * CAR_SLIDE_DISTANCE_PX * carEased);
      const inDx = Math.round(this.carTransitionDir * CAR_SLIDE_DISTANCE_PX * (1 - carEased));
      drawVehicleWithShadow(this.outgoingCarState, outDx, 1 - carEased, null, 1);
      drawVehicleWithShadow(carState, inDx, carEased, null, 1);
    } else {
      drawVehicleWithShadow(carState, 0, 1, this.outgoingPaintId, paintEased);
    }

    // 5. Subtle animated front turntable rim accent glow (pure GT7 finish)
    const rimPulse = 0.56 + Math.sin(frame.elapsedSec * 1.4) * 0.1;
    ctx.save();
    ctx.strokeStyle = frame.isUsedLot
      ? `rgba(245, 158, 11, ${rimPulse.toFixed(2)})`
      : `rgba(6, 182, 212, ${rimPulse.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 2, 456, 50, 0, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  private drawVolumetricLedBeams(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number,
    isUsedLot: boolean
  ): void {
    const pulse = 0.072 + Math.sin(elapsedSec * 1.25) * 0.008;
    const panels = [
      { cx: 240, w: 220 },
      { cx: 510, w: 250 },
      { cx: 780, w: 220 },
    ];

    for (const p of panels) {
      const grad = ctx.createLinearGradient(p.cx, 82, p.cx, 595);
      if (isUsedLot) {
        grad.addColorStop(0, `rgba(254, 243, 199, ${(pulse * 1.25).toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(245, 158, 11, ${(pulse * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      } else {
        grad.addColorStop(0, `rgba(224, 242, 254, ${(pulse * 1.2).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(125, 211, 252, ${(pulse * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(p.cx - p.w / 2, 82);
      ctx.lineTo(p.cx + p.w / 2, 82);
      ctx.lineTo(p.cx + p.w * 0.95, 595);
      ctx.lineTo(p.cx - p.w * 0.95, 595);
      ctx.closePath();
      ctx.fill();
    }
  }

  private bakeLuxuryShowroomBackdrop(
    ctx: CanvasRenderingContext2D,
    isUsedLot: boolean
  ): void {
    const W = SHOWROOM_WIDTH;
    const H = SHOWROOM_HEIGHT;
    const floorHorizonY = 474;

    // 1. Moody Twilight Panoramic Sky Behind Floor-to-Ceiling Showroom Glass (y = 76..474)
    const skyGrad = ctx.createLinearGradient(0, 76, 0, floorHorizonY);
    if (isUsedLot) {
      skyGrad.addColorStop(0, '#05070e');
      skyGrad.addColorStop(0.35, '#0f1322');
      skyGrad.addColorStop(0.7, '#1f2033');
      skyGrad.addColorStop(0.92, '#34262b');
      skyGrad.addColorStop(1, '#1b171f');
    } else {
      skyGrad.addColorStop(0, '#040711');
      skyGrad.addColorStop(0.38, '#0b1326');
      skyGrad.addColorStop(0.72, '#14223d');
      skyGrad.addColorStop(0.92, '#1e3252');
      skyGrad.addColorStop(1, '#121b2d');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 76, W, floorHorizonY - 76);

    // Subtle atmospheric horizon band haze
    const hazeGrad = ctx.createRadialGradient(640, 440, 80, 640, 440, 620);
    hazeGrad.addColorStop(
      0,
      isUsedLot ? 'rgba(217, 119, 6, 0.16)' : 'rgba(56, 189, 248, 0.14)'
    );
    hazeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, 220, W, floorHorizonY - 220);

    // 2. Distant Metropolitan Twilight Skyline (2 depth layers through panoramic glass)
    const farTowers = [
      [18, 56, 196],
      [82, 42, 148],
      [136, 74, 238],
      [226, 52, 168],
      [294, 68, 212],
      [386, 48, 152],
      [452, 62, 188],
      [764, 58, 182],
      [838, 66, 222],
      [924, 50, 160],
      [992, 78, 248],
      [1086, 56, 174],
      [1156, 62, 218],
      [1228, 44, 154],
    ];
    for (const [bx, bw, bh] of farTowers) {
      const by = floorHorizonY - bh;
      ctx.fillStyle = isUsedLot ? '#0d101b' : '#0a1020';
      ctx.fillRect(bx, by, bw, bh);
      // Crisp rim catchlight on right edge
      ctx.fillStyle = isUsedLot ? '#1c2033' : '#16233d';
      ctx.fillRect(bx + bw - 3, by, 3, bh);
      // Distant illuminated office windows
      for (let wy = by + 14; wy < floorHorizonY - 26; wy += 14) {
        for (let wx = bx + 8; wx < bx + bw - 10; wx += 11) {
          if ((wx * 3 + wy) % 5 === 0) {
            ctx.fillStyle =
              (wx + wy) % 2 === 0
                ? 'rgba(251, 191, 36, 0.34)'
                : 'rgba(125, 211, 252, 0.28)';
            ctx.fillRect(wx, wy, 4, 2);
          }
        }
      }
      // Subtle rooftop aviation beacon on tall skyscrapers
      if (bh >= 210) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
        ctx.fillRect(bx + Math.floor(bw / 2) - 1, by - 4, 3, 3);
      }
    }

    // 3. Architectural Dark-Slate Side Piers & Panoramic Curtain-Wall Glass Framing
    // Subtle translucent glass tint + diagonal studio specular glare across panoramic bays
    const bayCount = 6;
    const bayW = W / bayCount;
    for (let i = 0; i < bayCount; i++) {
      const bx = Math.round(i * bayW);
      // Soft diagonal glass curtain-wall sheen
      const glareGrad = ctx.createLinearGradient(bx, 82, bx + bayW * 0.75, floorHorizonY);
      glareGrad.addColorStop(0, 'rgba(226, 232, 240, 0.045)');
      glareGrad.addColorStop(0.5, 'rgba(226, 232, 240, 0.015)');
      glareGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = glareGrad;
      ctx.beginPath();
      ctx.moveTo(bx + 14, 82);
      ctx.lineTo(bx + 78, 82);
      ctx.lineTo(bx + 32, floorHorizonY);
      ctx.lineTo(bx + 6, floorHorizonY);
      ctx.closePath();
      ctx.fill();

      // Brushed-steel vertical structural mullion
      if (i > 0) {
        ctx.fillStyle = '#0d111a';
        ctx.fillRect(bx - 5, 76, 10, floorHorizonY - 76);
        ctx.fillStyle = '#242d3e';
        ctx.fillRect(bx - 3, 76, 3, floorHorizonY - 76);
        ctx.fillStyle = '#3b4861';
        ctx.fillRect(bx - 2, 76, 1, floorHorizonY - 76);
      }
    }

    // Sleek horizontal aluminum structural transom bars across panoramic glass
    for (const ty of [212, 348]) {
      ctx.fillStyle = '#0d111a';
      ctx.fillRect(0, ty, W, 6);
      ctx.fillStyle = '#293347';
      ctx.fillRect(0, ty + 1, W, 2);
    }

    // Left & Right Dark Brushed-Slate Architectural Side Columns framing the showroom
    for (const colX of [0, W - 36]) {
      const colGrad = ctx.createLinearGradient(colX, 0, colX + 36, 0);
      colGrad.addColorStop(0, '#0c1018');
      colGrad.addColorStop(0.5, '#19202e');
      colGrad.addColorStop(1, '#0b0e16');
      ctx.fillStyle = colGrad;
      ctx.fillRect(colX, 76, 36, floorHorizonY - 76);
    }

    // Lower interior architectural parapet / gallery baseboard beneath glass (y = 446..474)
    ctx.fillStyle = '#101520';
    ctx.fillRect(0, 446, W, 28);
    ctx.fillStyle = '#283347';
    ctx.fillRect(0, 446, W, 2);
    ctx.fillStyle = isUsedLot
      ? 'rgba(245, 158, 11, 0.32)'
      : 'rgba(56, 189, 248, 0.28)';
    ctx.fillRect(36, 471, W - 72, 2);

    // 4. Architectural Dark-Slate Ceiling Canopy & Overhead Recessed LED Softbox Panels (y = 0..84)
    const ceilGrad = ctx.createLinearGradient(0, 0, 0, 84);
    ceilGrad.addColorStop(0, '#07090f');
    ceilGrad.addColorStop(0.7, '#111622');
    ceilGrad.addColorStop(1, '#1a2232');
    ctx.fillStyle = ceilGrad;
    ctx.fillRect(0, 0, W, 84);

    // Brushed steel lower ceiling lip
    ctx.fillStyle = '#2d374c';
    ctx.fillRect(0, 81, W, 2);
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 83, W, 2);

    // 3 Recessed Studio LED Softbox Light Panels centered above the hero turntable stage
    const ledPanels = [
      { cx: 240, w: 220 },
      { cx: 510, w: 250 },
      { cx: 780, w: 220 },
    ];
    for (const lp of ledPanels) {
      const lx = Math.round(lp.cx - lp.w / 2);
      ctx.fillStyle = '#07090e';
      ctx.fillRect(lx - 6, 65, lp.w + 12, 16);
      // Luminous LED diffuser bar
      ctx.fillStyle = isUsedLot ? '#fde68a' : '#e0f2fe';
      ctx.fillRect(lx, 70, lp.w, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx + 8, 72, lp.w - 16, 4);
      // Soft fixture bloom halo
      ctx.fillStyle = isUsedLot
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(6, 182, 212, 0.22)';
      ctx.fillRect(lx - 12, 68, lp.w + 24, 14);
    }

    // 5. Dark Polished Granite / Epoxy Showroom Floor (y = 474..720)
    const floorGrad = ctx.createLinearGradient(0, floorHorizonY, 0, H);
    floorGrad.addColorStop(0, '#0d121c');
    floorGrad.addColorStop(0.24, '#141b29');
    floorGrad.addColorStop(0.55, '#172030');
    floorGrad.addColorStop(0.84, '#0f1420');
    floorGrad.addColorStop(1, '#070a11');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorHorizonY, W, H - floorHorizonY);

    // Subtle perspective architectural granite tile joint lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = 1;
    for (const fy of [508, 560, 628, 696]) {
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(W, fy);
      ctx.stroke();
    }
    for (let i = -3; i <= 3; i++) {
      const topX = W / 2 + i * 190;
      const botX = W / 2 + i * 310;
      ctx.beginPath();
      ctx.moveTo(topX, floorHorizonY);
      ctx.lineTo(botX, H);
      ctx.stroke();
    }

    // Fine polished granite mineral grain
    for (let i = 0; i < 650; i++) {
      const gx = (i * 113 + 29) % W;
      const gy = floorHorizonY + 4 + ((i * 47) % (H - floorHorizonY - 6));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 163, 184, 0.05)' : 'rgba(2, 6, 12, 0.35)';
      ctx.fillRect(gx, gy, 2, 1);
    }

    // 6. Signature Gran Turismo 7 Circular Granite & Brushed-Steel Turntable (aligned with stageCx = 486)
    const stageCx = 486;
    const turntableCy = 574;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 6, 474, 56, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#06080f';
    ctx.fill();

    // Chamfered brushed-steel turntable outer bezel
    const bezelGrad = ctx.createLinearGradient(stageCx - 460, 520, stageCx + 460, 635);
    bezelGrad.addColorStop(0, '#1e2738');
    bezelGrad.addColorStop(0.5, '#3b4a66');
    bezelGrad.addColorStop(1, '#18202e');
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 2, 464, 52, 0, 0, Math.PI * 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();

    // Inner dark polished obsidian-granite turntable top plate
    const plateGrad = ctx.createLinearGradient(stageCx, 524, stageCx, 624);
    plateGrad.addColorStop(0, '#151d2c');
    plateGrad.addColorStop(0.48, '#1e283c');
    plateGrad.addColorStop(1, '#0e1420');
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 1, 454, 48, 0, 0, Math.PI * 2);
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Subtle concentric brushed turntable calibration ring
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(stageCx, turntableCy + 1, 392, 38, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
