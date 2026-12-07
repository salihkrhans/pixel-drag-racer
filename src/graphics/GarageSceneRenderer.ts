import { computeCarPerformance } from '../engine/PerformanceCalculator';
import { CAR_BLUEPRINTS } from './carBlueprints';
import { PixelArtCarRenderer, type CarRenderState } from './PixelArtCarRenderer';
import type {
  Car,
  CarBodyStyle,
  CarVisualConfig,
  CarVisualUpgrades,
  DrivetrainType,
  GarageThemeId,
  PaintColorId,
  PerformanceClass,
} from '../types/game';

const GARAGE_CAR_TRANSITION_SEC = 0.28;
const GARAGE_SLIDE_DISTANCE_PX = 140;
const GARAGE_PAINT_TRANSITION_SEC = 0.18;
const GARAGE_ENTRY_DURATION_SEC = 1.35;
const GARAGE_ENTRY_DISTANCE_PX = 680;

export interface NightMeetNpcSpec {
  id: string;
  name: string;
  performanceClass: PerformanceClass;
  performanceRating: number;
  drivetrain: DrivetrainType;
  peakHorsepowerBg: number;
  peakTorqueNm: number;
  totalWeightKg: number;
  maxBoostPsi: number;
  nosBonusHp: number;
  nosDurationSec: number;
  bodyStyle: CarBodyStyle;
  fallbackBodyStyle: CarBodyStyle;
  paintColorId: PaintColorId;
  wheelStyleId: CarVisualConfig['wheelStyleId'];
  caliperColor: string;
  rideHeightPx: number;
  upgrades: CarVisualUpgrades;
  centerX: number;
  groundY: number;
  scale: number;
  verticalScale: number;
  flipX: boolean;
  hitbox: RectBox;
}

/**
 * 5 pre-tuned underground meet show cars arranged symmetrically in Left & Right
 * parking columns with a completely open center wet-asphalt aisle (x = 488..792).
 * Left column faces right toward the aisle; Right column faces left toward the aisle.
 */
export const NIGHT_MEET_NPC_CARS: ReadonlyArray<NightMeetNpcSpec> = [
  // 1. Back-Left Stall (supra-rz, Tuned Green Supra MK4)
  {
    id: 'npc-supra',
    name: '1995 Supra RZ Twin-Turbo',
    performanceClass: 'S',
    performanceRating: 685,
    drivetrain: 'RWD',
    peakHorsepowerBg: 640,
    peakTorqueNm: 710,
    totalWeightKg: 1420,
    maxBoostPsi: 26,
    nosBonusHp: 120,
    nosDurationSec: 4,
    bodyStyle: 'supra-rz',
    fallbackBodyStyle: 'nsx-r',
    paintColorId: 'sunburst-yellow', // British Racing Green
    wheelStyleId: 'te37-6spoke',
    caliperColor: '#ef4444',
    rideHeightPx: -3,
    upgrades: {
      intercoolerSize: 'large',
      exhaustLevel: 2,
      hasTitaniumExhaust: true,
      hasCarbonHood: true,
      hasCarbonWing: true,
    },
    centerX: 315,
    groundY: 484,
    scale: 0.34,
    verticalScale: 0.9,
    flipX: false,
    hitbox: { x: 182, y: 400, w: 266, h: 90 },
  },
  // 2. Back-Right Stall (skyline-r32, Tuned Purple Skyline R32 GT-R)
  {
    id: 'npc-r32',
    name: '1992 Skyline GT-R R32',
    performanceClass: 'A',
    performanceRating: 590,
    drivetrain: 'AWD',
    peakHorsepowerBg: 545,
    peakTorqueNm: 605,
    totalWeightKg: 1390,
    maxBoostPsi: 22,
    nosBonusHp: 80,
    nosDurationSec: 3.5,
    bodyStyle: 'skyline-r32',
    fallbackBodyStyle: 'evo-vii',
    paintColorId: 'midnight-purple',
    wheelStyleId: 'bbs-mesh',
    caliperColor: '#f59e0b',
    rideHeightPx: -3,
    upgrades: {
      intercoolerSize: 'large',
      exhaustLevel: 2,
      hasTitaniumExhaust: true,
      hasCarbonHood: false,
      hasCarbonWing: false,
    },
    centerX: 965,
    groundY: 484,
    scale: 0.34,
    verticalScale: 0.9,
    flipX: true,
    hitbox: { x: 832, y: 400, w: 266, h: 90 },
  },
  // 3. Mid-Left Stall (rx7-fd, Tuned Red Mazda RX-7 FD)
  {
    id: 'npc-rx7',
    name: '1997 RX-7 FD3S Tek Turbo',
    performanceClass: 'A',
    performanceRating: 545,
    drivetrain: 'RWD',
    peakHorsepowerBg: 495,
    peakTorqueNm: 465,
    totalWeightKg: 1210,
    maxBoostPsi: 20,
    nosBonusHp: 60,
    nosDurationSec: 3,
    bodyStyle: 'rx7-fd',
    fallbackBodyStyle: 'nsx-r',
    paintColorId: 'milano-red',
    wheelStyleId: 'deep-5spoke',
    caliperColor: '#facc15',
    rideHeightPx: -3,
    upgrades: {
      intercoolerSize: 'medium',
      exhaustLevel: 2,
      hasTitaniumExhaust: true,
      hasCarbonHood: true,
      hasCarbonWing: true,
    },
    centerX: 285,
    groundY: 554,
    scale: 0.41,
    verticalScale: 0.9,
    flipX: false,
    hitbox: { x: 126, y: 454, w: 318, h: 106 },
  },
  // 4. Mid-Right Stall (silvia-s15, Tuned Blue Silvia S15 Spec-R)
  {
    id: 'npc-s15',
    name: '2000 Silvia S15 Spec-R',
    performanceClass: 'B',
    performanceRating: 470,
    drivetrain: 'RWD',
    peakHorsepowerBg: 410,
    peakTorqueNm: 445,
    totalWeightKg: 1195,
    maxBoostPsi: 18,
    nosBonusHp: 0,
    nosDurationSec: 0,
    bodyStyle: 'silvia-s15',
    fallbackBodyStyle: 'porsche-930',
    paintColorId: 'bayside-blue',
    wheelStyleId: 'te37-6spoke',
    caliperColor: '#38bdf8',
    rideHeightPx: -3,
    upgrades: {
      intercoolerSize: 'large',
      exhaustLevel: 2,
      hasTitaniumExhaust: true,
      hasCarbonHood: false,
      hasCarbonWing: true,
    },
    centerX: 995,
    groundY: 554,
    scale: 0.41,
    verticalScale: 0.9,
    flipX: true,
    hitbox: { x: 836, y: 454, w: 318, h: 106 },
  },
  // 5. Front-Left Stall (e30-coupe, Tuned White BMW E30 M3)
  {
    id: 'npc-e30',
    name: '1989 Bimmer E30 M-Tech',
    performanceClass: 'B',
    performanceRating: 420,
    drivetrain: 'RWD',
    peakHorsepowerBg: 355,
    peakTorqueNm: 385,
    totalWeightKg: 1160,
    maxBoostPsi: 14,
    nosBonusHp: 0,
    nosDurationSec: 0,
    bodyStyle: 'e30-coupe',
    fallbackBodyStyle: 'm3-e46',
    paintColorId: 'championship-white',
    wheelStyleId: 'bbs-mesh',
    caliperColor: '#ef4444',
    rideHeightPx: -3,
    upgrades: {
      intercoolerSize: 'medium',
      exhaustLevel: 1,
      hasTitaniumExhaust: false,
      hasCarbonHood: false,
      hasCarbonWing: false,
    },
    centerX: 240,
    groundY: 640,
    scale: 0.5,
    verticalScale: 0.9,
    flipX: false,
    hitbox: { x: 46, y: 518, w: 388, h: 128 },
  },
];

export const NIGHT_MEET_HERO_HITBOX: RectBox = {
  x: 846,
  y: 518,
  w: 388,
  h: 128,
};

export function hitTestNightMeetScene(px: number, py: number): string | 'hero' | null {
  // Check hero car first since it sits closest in the foreground
  if (
    px >= NIGHT_MEET_HERO_HITBOX.x &&
    px <= NIGHT_MEET_HERO_HITBOX.x + NIGHT_MEET_HERO_HITBOX.w &&
    py >= NIGHT_MEET_HERO_HITBOX.y &&
    py <= NIGHT_MEET_HERO_HITBOX.y + NIGHT_MEET_HERO_HITBOX.h
  ) {
    return 'hero';
  }
  // Check NPC cars front-to-back so closer cars win overlapping boundary clicks
  for (let i = NIGHT_MEET_NPC_CARS.length - 1; i >= 0; i--) {
    const npc = NIGHT_MEET_NPC_CARS[i];
    const b = npc.hitbox;
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
      return npc.id;
    }
  }
  return null;
}

export type GarageViewMode = 'exterior' | 'interior';
export type GarageHoverTarget =
  | 'workshop-door'
  | 'dyno-door'
  | 'race-zone'
  | string
  | null;

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExteriorGarageRenderState {
  garageCars: Car[];
  activeCarId: string;
  hoveredTarget: GarageHoverTarget;
  elapsedSec: number;
}

export interface InteriorGarageRenderState {
  carId: string;
  theme: GarageThemeId;
  visual: CarVisualConfig;
  bodyStyle: CarBodyStyle;
  upgrades: CarVisualUpgrades;
  liveryPixels?: Record<string, string>;
  wheelAngleRad: number;
  idleBouncePx: number;
  transitionDirection?: 1 | -1;
  entryTriggerId?: number;
  hoveredNpcId?: string | null;
  selectedNpcId?: string | null;
  elapsedSec: number;
}

export const EXTERIOR_WIDTH = 1280;
export const EXTERIOR_HEIGHT = 720;

export const INTERIOR_WIDTH = 1280;
export const INTERIOR_HEIGHT = 720;

const BASE_SCENE_W = 768;
const BASE_SCENE_H = 432;
const SCENE_SCALE = EXTERIOR_WIDTH / BASE_SCENE_W; // exact 5/3 (1.6667x)

type BackdropKey = 'exterior' | GarageThemeId;

const BACKDROP_PATHS: Record<BackdropKey, string> = {
  exterior: './sprites/garage-exterior-bg.webp',
  workshop: './sprites/garage-interior-bg.webp',
  'night-meet': './sprites/garage-night-meet-bg.webp',
};

// Module-level preload cache for opaque 1280x720 32-bit pixel-art garage backdrops
const loadedBackdrops = new Map<BackdropKey, HTMLImageElement>();
let backdropPreloadStarted = false;

function preloadGarageBackdropsOnce(): void {
  if (backdropPreloadStarted || typeof window === 'undefined') return;
  backdropPreloadStarted = true;
  (Object.keys(BACKDROP_PATHS) as BackdropKey[]).forEach((key) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        loadedBackdrops.set(key, img);
      }
    };
    img.src = BACKDROP_PATHS[key];
  });
}

/** Clickable left warm-amber workshop bay door (MODİFİYE ATÖLYESİ) in 1280x720 */
export const EXTERIOR_WORKSHOP_DOOR_RECT: RectBox = {
  x: 370,
  y: 292,
  w: 234,
  h: 192,
};

/** Clickable right cyan dyno & transmission bay door (DYNO & ŞANZIMAN) in 1280x720 */
export const EXTERIOR_DYNO_DOOR_RECT: RectBox = {
  x: 716,
  y: 292,
  w: 238,
  h: 192,
};

/** Clickable right-hand yellow-and-black striped launch zone (PİSTE ÇIK) in 1280x720 */
export const EXTERIOR_RACE_ZONE_RECT: RectBox = {
  x: 855,
  y: 496,
  w: 425,
  h: 224,
};

/** 6 grounded asphalt parking bays along the left/center lot in 1280x720 HD */
export const EXTERIOR_PARKING_SLOTS: Array<{
  centerX: number;
  groundY: number;
  hitbox: RectBox;
}> = [
  // Row 0 (upper asphalt, aligned beside the left parking lines & glowing bays)
  { centerX: 215, groundY: 552, hitbox: { x: 26, y: 468, w: 378, h: 88 } },
  { centerX: 605, groundY: 552, hitbox: { x: 416, y: 468, w: 378, h: 88 } },
  // Row 1 (mid asphalt)
  { centerX: 230, groundY: 628, hitbox: { x: 41, y: 544, w: 378, h: 88 } },
  { centerX: 625, groundY: 628, hitbox: { x: 436, y: 544, w: 378, h: 88 } },
  // Row 2 (lower foreground asphalt)
  { centerX: 245, groundY: 704, hitbox: { x: 56, y: 620, w: 378, h: 88 } },
  { centerX: 645, groundY: 704, hitbox: { x: 456, y: 620, w: 378, h: 88 } },
];

/**
 * High-density 768x432 crisp 32-bit underground motorsport Garage Renderer:
 * - View A (Exterior Tuning Yard, 768x432): Overcast dusk sky, shaded cypress/pine
 *   foliage silhouettes, elevated highway overpass, shipping containers, chain-link fence,
 *   sodium-vapor streetlights, clean damp-asphalt parking bays with subtle reflections,
 *   and illuminated GARAJ sign. No AKTİF badges or hazard-striped race boxes.
 * - View B (Interior Performance Workshop, 768x432): High-detail dark poured-concrete
 *   walls, steel I-beams, 2-post hydraulic lift, stainless workbench with glowing ECU
 *   laptop & billet turbo, matte-black/dark-red tool chests, stacked drag slicks, nitrogen
 *   cylinders, and dark polished concrete floor with soft mirror reflection under the car.
 */
export class GarageSceneRenderer {
  private readonly carRenderer: PixelArtCarRenderer;
  private readonly exteriorBg: HTMLCanvasElement;
  private readonly interiorBg: HTMLCanvasElement;

  // Smooth 280ms horizontal glide + crossfade when cycling owned cars in Interior Bay
  private activeInteriorCarKey: string | null = null;
  private lastInteriorCarState: CarRenderState | null = null;
  private outgoingInteriorCarState: CarRenderState | null = null;
  private interiorTransitionStartSec = -10;
  private interiorTransitionDir: 1 | -1 = 1;

  // Smooth 180ms metallic paint crossfade inside Garage BOYA drawer
  private lastInteriorPaintId: PaintColorId | null = null;
  private outgoingInteriorPaintId: PaintColorId | null = null;
  private interiorPaintStartSec = -10;

  // Smooth 750ms cubic-out driving arrival animation when entering Interior or switching themes
  private lastEntryTriggerId: number | null = null;
  private entryStartSec = -10;
  // Explicit per-frame wheelSpinRad integration (deltaX / effectiveWheelRadiusPx)
  private interiorWheelSpinRad = 0;
  private lastEntryOffsetX = 0;
  private lastEntryOffsetY = 0;
  private lastSlideOffsetX = 0;
  private lastInteriorElapsedSec = 0;

  constructor() {
    preloadGarageBackdropsOnce();
    this.carRenderer = new PixelArtCarRenderer();

    this.exteriorBg = document.createElement('canvas');
    this.exteriorBg.width = EXTERIOR_WIDTH;
    this.exteriorBg.height = EXTERIOR_HEIGHT;
    const extCtx = this.exteriorBg.getContext('2d');
    if (!extCtx) throw new Error('Failed to create Exterior Garage offscreen canvas');
    extCtx.imageSmoothingEnabled = true;
    extCtx.imageSmoothingQuality = 'high';
    this.bakeExteriorStatic(extCtx);

    this.interiorBg = document.createElement('canvas');
    this.interiorBg.width = INTERIOR_WIDTH;
    this.interiorBg.height = INTERIOR_HEIGHT;
    const intCtx = this.interiorBg.getContext('2d');
    if (!intCtx) throw new Error('Failed to create Interior Garage offscreen canvas');
    intCtx.imageSmoothingEnabled = true;
    intCtx.imageSmoothingQuality = 'high';
    this.bakeInteriorStatic(intCtx);
  }

  // =========================================================================
  // VIEW A — EXTERIOR DUSK/OVERCAST TUNING YARD (1280x720 HD)
  // =========================================================================

  public renderExterior(
    ctx: CanvasRenderingContext2D,
    state: ExteriorGarageRenderState
  ): void {
    // Strictly reset composite/filter/alpha so backdrop and car paint never bleed
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;

    const extImg = loadedBackdrops.get('exterior');
    const workshopDoorHovered = state.hoveredTarget === 'workshop-door';
    const dynoDoorHovered = state.hoveredTarget === 'dyno-door';
    const raceHovered = state.hoveredTarget === 'race-zone';

    if (extImg) {
      // Render 1280x720 32-bit pixel-art exterior backdrop with crisp pixel edges
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(extImg, 0, 0, EXTERIOR_WIDTH, EXTERIOR_HEIGHT);
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.exteriorBg, 0, 0);
      ctx.save();
      ctx.scale(SCENE_SCALE, SCENE_SCALE);
      this.drawOverpassDistantTraffic(ctx, state.elapsedSec);
      this.drawSodiumStreetlightPools(ctx, state.elapsedSec);
      this.drawIlluminatedGarageSign(
        ctx,
        state.elapsedSec,
        workshopDoorHovered || dynoDoorHovered
      );
      ctx.restore();
    }

    // Switch back to smooth high-quality rendering for interactive glows, shadows & 960x324 cars
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Crisp hover highlight strictly on Left Warm-Amber Bay Door (MODİFİYE ATÖLYESİ)
    if (workshopDoorHovered) {
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.fillRect(
        EXTERIOR_WORKSHOP_DOOR_RECT.x,
        EXTERIOR_WORKSHOP_DOOR_RECT.y,
        EXTERIOR_WORKSHOP_DOOR_RECT.w,
        EXTERIOR_WORKSHOP_DOOR_RECT.h
      );
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        EXTERIOR_WORKSHOP_DOOR_RECT.x + 1,
        EXTERIOR_WORKSHOP_DOOR_RECT.y + 1,
        EXTERIOR_WORKSHOP_DOOR_RECT.w - 2,
        EXTERIOR_WORKSHOP_DOOR_RECT.h - 2
      );
      ctx.restore();
    }

    // Crisp hover highlight strictly on Right Cyan Bay Door (DYNO & ŞANZIMAN)
    if (dynoDoorHovered) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 182, 212, 0.09)';
      ctx.fillRect(
        EXTERIOR_DYNO_DOOR_RECT.x,
        EXTERIOR_DYNO_DOOR_RECT.y,
        EXTERIOR_DYNO_DOOR_RECT.w,
        EXTERIOR_DYNO_DOOR_RECT.h
      );
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.92)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        EXTERIOR_DYNO_DOOR_RECT.x + 1,
        EXTERIOR_DYNO_DOOR_RECT.y + 1,
        EXTERIOR_DYNO_DOOR_RECT.w - 2,
        EXTERIOR_DYNO_DOOR_RECT.h - 2
      );
      ctx.restore();
    }

    // Crisp hover highlight along Right Yellow-Black Striped Launch Lane (PİSTE ÇIK)
    if (raceHovered) {
      ctx.save();
      const grad = ctx.createLinearGradient(855, 500, 1280, 720);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.06)');
      grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.16)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.26)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(780, 496);
      ctx.lineTo(1280, 496);
      ctx.lineTo(1280, 720);
      ctx.lineTo(1065, 720);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Render all player-owned vehicles (up to 6) side-by-side along the left/center asphalt bays
    const parkedCars = state.garageCars.slice(0, 6);
    const carScale = 0.38; // 960 * 0.38 = 365px wide cleanly inside 378px bay

    for (let i = 0; i < EXTERIOR_PARKING_SLOTS.length; i++) {
      const slot = EXTERIOR_PARKING_SLOTS[i];
      const car = parkedCars[i];
      if (!car) continue;

      const isActive = car.id === state.activeCarId;
      const isHovered = state.hoveredTarget === car.id;
      const perf = computeCarPerformance(car);

      // Grounded tire contact shadow on asphalt
      ctx.save();
      const shadowGrad = ctx.createRadialGradient(
        slot.centerX,
        slot.groundY + 2,
        24,
        slot.centerX,
        slot.groundY + 2,
        168
      );
      shadowGrad.addColorStop(0, 'rgba(3, 5, 10, 0.72)');
      shadowGrad.addColorStop(0.7, 'rgba(3, 5, 10, 0.38)');
      shadowGrad.addColorStop(1, 'rgba(3, 5, 10, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(slot.centerX, slot.groundY + 2, 168, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle active amber-gold underglow marker beneath the currently selected car
      if (isActive) {
        const pulse = 0.26 + Math.sin(state.elapsedSec * 2.6) * 0.05;
        const glowGrad = ctx.createRadialGradient(
          slot.centerX,
          slot.groundY + 3,
          18,
          slot.centerX,
          slot.groundY + 3,
          172
        );
        glowGrad.addColorStop(0, `rgba(245, 158, 11, ${pulse.toFixed(3)})`);
        glowGrad.addColorStop(0.65, `rgba(245, 158, 11, ${(pulse * 0.35).toFixed(3)})`);
        glowGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.ellipse(slot.centerX, slot.groundY + 3, 174, 15, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (isHovered) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(slot.centerX, slot.groundY + 2, 162, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const drawX = Math.round(
        slot.centerX - (PixelArtCarRenderer.SPRITE_WIDTH * carScale) / 2
      );
      const drawY = Math.round(
        slot.groundY - PixelArtCarRenderer.GROUND_Y * carScale
      );

      const renderState: CarRenderState = {
        visual: { ...car.visual, headlightsOn: false },
        bodyStyle: car.bodyStyle,
        upgrades: perf.visualUpgrades,
        liveryPixels: car.liveryPixels,
        wheelAngleRad: 0.25,
        elapsedSec: state.elapsedSec,
      };

      // Damp asphalt reflection beneath parked car
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      this.carRenderer.renderReflectionTo(
        ctx,
        drawX,
        slot.groundY,
        renderState,
        carScale,
        isActive ? 0.2 : 0.13
      );

      this.carRenderer.renderTo(ctx, drawX, drawY, renderState, carScale);
    }
  }

  private bakeExteriorStatic(ctx: CanvasRenderingContext2D): void {
    const W = BASE_SCENE_W;
    const H = BASE_SCENE_H;

    ctx.save();
    ctx.scale(SCENE_SCALE, SCENE_SCALE);

    // 1. Smooth HD overcast twilight sky gradient (y = 0..190)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 190);
    skyGrad.addColorStop(0, '#070a11');
    skyGrad.addColorStop(0.28, '#0f1626');
    skyGrad.addColorStop(0.62, '#1f293c');
    skyGrad.addColorStop(0.86, '#2f3445');
    skyGrad.addColorStop(1, '#3d363b');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, 190);

    // Subtle stratified dusk cloud bands (realistic muted slate, no cartoon puffs)
    ctx.fillStyle = 'rgba(13, 18, 29, 0.52)';
    ctx.fillRect(0, 34, 290, 12);
    ctx.fillRect(360, 22, 340, 14);
    ctx.fillRect(140, 74, 410, 10);
    ctx.fillStyle = 'rgba(71, 85, 105, 0.14)';
    ctx.fillRect(20, 44, 240, 3);
    ctx.fillRect(390, 34, 280, 3);

    // 2. Distant city skyline & dockside port gantry cranes
    const towers = [
      [16, 40, 56],
      [68, 30, 40],
      [144, 52, 66],
      [560, 44, 58],
      [614, 36, 72],
      [662, 46, 48],
      [718, 38, 62],
    ];
    for (const [bx, bw, bh] of towers) {
      ctx.fillStyle = '#111622';
      ctx.fillRect(bx, 186 - bh, bw, bh);
      ctx.fillStyle = '#192132';
      ctx.fillRect(bx + bw - 3, 186 - bh, 3, bh);
      // Tiny distant amber/cyan building windows
      for (let wy = 186 - bh + 8; wy < 176; wy += 9) {
        for (let wx = bx + 6; wx < bx + bw - 7; wx += 8) {
          if ((wx + wy) % 3 === 0) {
            ctx.fillStyle = (wx + wy) % 2 === 0 ? 'rgba(245, 158, 11, 0.38)' : 'rgba(56, 189, 248, 0.25)';
            ctx.fillRect(wx, wy, 3, 2);
          }
        }
      }
    }

    // Industrial port crane silhouette on right horizon
    ctx.fillStyle = '#141b29';
    ctx.fillRect(646, 86, 4, 96);
    ctx.fillRect(678, 86, 4, 96);
    ctx.fillRect(618, 98, 92, 4);
    this.drawLine(ctx, 648, 88, 620, 98, '#1e2738');
    this.drawLine(ctx, 680, 88, 708, 98, '#1e2738');
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(647, 83, 2, 3);
    ctx.fillRect(679, 83, 2, 3);

    // 3. Detailed Shaded Realistic Trees & Dusk Foliage Silhouettes behind perimeter
    this.drawShadedDuskTreeLine(ctx);

    // 4. Elevated Concrete Highway Overpass Deck & Support Piers (y = 44..220)
    const deckY = 44;
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(0, deckY, W, 22);
    ctx.fillStyle = '#2b3344';
    ctx.fillRect(0, deckY, W, 3);
    ctx.fillStyle = '#0d1118';
    ctx.fillRect(0, deckY + 18, W, 4);
    // Overhead highway light poles
    for (let lx = 54; lx < W; lx += 152) {
      ctx.fillStyle = '#333d50';
      ctx.fillRect(lx, deckY - 16, 3, 16);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(lx - 2, deckY - 18, 7, 3);
    }
    // Weathered poured-concrete bridge piers
    const pierXs = [36, 182, 566, 712];
    for (const px of pierXs) {
      ctx.fillStyle = '#171c26';
      ctx.fillRect(px, deckY + 22, 28, 152);
      ctx.fillStyle = '#232a38';
      ctx.fillRect(px + 3, deckY + 22, 8, 152);
      ctx.fillStyle = '#0f131b';
      ctx.fillRect(px + 22, deckY + 22, 6, 152);
      ctx.fillStyle = '#242c3b';
      ctx.fillRect(px - 8, deckY + 22, 44, 9);
    }

    // 5. Weathered Industrial Shipping Containers on left & right dock edges
    this.drawShippingContainer(ctx, 6, 166, 134, 54, '#212b3a', '#151c27');
    this.drawShippingContainer(ctx, 24, 118, 116, 48, '#422023', '#2a1315');
    this.drawShippingContainer(ctx, 586, 166, 174, 54, '#242c38', '#161b24');
    this.drawShippingContainer(ctx, 608, 118, 138, 48, '#1b2c38', '#111d26');

    // 6. Fine Chain-Link Perimeter Fence (y = 182..230)
    ctx.fillStyle = '#333d4f';
    ctx.fillRect(0, 182, W, 2);
    ctx.fillRect(0, 226, W, 3);
    for (let fx = 0; fx < W; fx += 38) {
      ctx.fillStyle = '#3d485c';
      ctx.fillRect(fx, 180, 3, 50);
    }
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let fy = 185; fy < 225; fy += 4) {
      for (let fx = (fy % 8); fx < W; fx += 8) {
        ctx.fillRect(fx, fy, 1, 1);
        ctx.fillRect(fx + 3, fy + 2, 1, 1);
      }
    }

    // 7. Gritty Concrete & Steel Underground Garage Building (x = 224..548, y = 74..232)
    this.drawUndergroundGarageBuilding(ctx, 224, 74, 324, 158);

    // 8. Industrial Sodium-Vapor Streetlight Poles
    this.drawSodiumLampPole(ctx, 102, 82, 232, true);
    this.drawSodiumLampPole(ctx, 658, 82, 232, false);

    // 9. Damp Dark Obsidian Asphalt Parking Lot (y = 232..432)
    ctx.fillStyle = '#232935';
    ctx.fillRect(0, 232, W, 8);
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 240, W, 3);

    ctx.fillStyle = '#11151e';
    ctx.fillRect(0, 243, W, H - 243);

    // Subtle damp tarmac tonal depth bands & fine 32-bit asphalt aggregate texture
    ctx.fillStyle = '#151a25';
    ctx.fillRect(0, 260, W, 42);
    ctx.fillRect(0, 336, W, 52);
    for (let i = 0; i < 620; i++) {
      const ax = (i * 73 + 17) % W;
      const ay = 244 + ((i * 37) % (H - 246));
      ctx.fillStyle = i % 3 === 0 ? '#1d2432' : '#0b0e14';
      ctx.fillRect(ax, ay, i % 5 === 0 ? 2 : 1, 1);
    }

    ctx.restore();

    // 10. Clean Minimalist White/Grey Asphalt Parking Bay Lines (6 stalls in native 1280x720 HD)
    for (let i = 0; i < EXTERIOR_PARKING_SLOTS.length; i++) {
      const box = EXTERIOR_PARKING_SLOTS[i].hitbox;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.fillRect(box.x, box.y, box.w, 1.5);
      ctx.fillRect(box.x, box.y + box.h - 1.5, box.w, 1.5);
      ctx.fillRect(box.x, box.y, 1.5, box.h);
      ctx.fillRect(box.x + box.w - 1.5, box.y, 1.5, box.h);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(`0${i + 1}`, box.x + box.w - 10, box.y + 8);
    }
  }

  private drawShadedDuskTreeLine(ctx: CanvasRenderingContext2D): void {
    // Detailed, mature multi-shaded dark pine & dusk canopy silhouettes behind perimeter fence
    const treeGroups = [
      { cx: 148, baseY: 192, h: 48, w: 30 },
      { cx: 172, baseY: 192, h: 58, w: 34 },
      { cx: 204, baseY: 192, h: 44, w: 28 },
      { cx: 560, baseY: 192, h: 52, w: 32 },
      { cx: 588, baseY: 192, h: 62, w: 36 },
      { cx: 618, baseY: 192, h: 46, w: 28 },
    ];

    for (const t of treeGroups) {
      // Dark trunk
      ctx.fillStyle = '#141317';
      ctx.fillRect(t.cx - 2, t.baseY - 12, 4, 14);
      // Layered tapered dusk-pine needle tiers (deep muted evergreen, not bright cartoon green!)
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const tierTop = t.baseY - t.h + i * Math.floor((t.h - 10) / tiers);
        const tierH = Math.floor(t.h / 3.2);
        const halfW = Math.round((t.w * 0.25) + (i / tiers) * (t.w * 0.45));
        for (let row = 0; row < tierH; row++) {
          const span = Math.round(halfW * ((row + 2) / (tierH + 1)));
          // Deep shadow canopy
          ctx.fillStyle = '#111f1b';
          ctx.fillRect(t.cx - span, tierTop + row, span * 2, 1);
          // Mid muted forest evergreen
          ctx.fillStyle = '#182d26';
          ctx.fillRect(t.cx - span + 1, tierTop + row, Math.max(1, Math.round(span * 1.4)), 1);
          // Subtle warm dusk rim highlight on left/top edge
          if (row < 3 && span > 3) {
            ctx.fillStyle = '#254238';
            ctx.fillRect(t.cx - span + 2, tierTop + row, Math.max(2, Math.round(span * 0.6)), 1);
          }
        }
      }
    }
  }

  private drawShippingContainer(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    baseHex: string,
    shadeHex: string
  ): void {
    ctx.fillStyle = shadeHex;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = baseHex;
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    for (let rx = x + 6; rx < x + w - 6; rx += 7) {
      ctx.fillStyle = shadeHex;
      ctx.fillRect(rx, y + 4, 3, h - 8);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(rx + 3, y + 4, 1, h - 8);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(x, y, w, 1);
  }

  private drawUndergroundGarageBuilding(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    // Weathered dark poured-concrete facade with fine panel seams & roof fascia
    ctx.fillStyle = '#181c24';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#242b38';
    ctx.fillRect(x, y, w, 8);
    ctx.fillStyle = '#364154';
    ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = '#0e1118';
    ctx.fillRect(x, y + 8, w, 3);

    // Fine weathered brick corner accents
    for (const bx of [x, x + w - 16]) {
      ctx.fillStyle = '#2a2224';
      ctx.fillRect(bx, y + 11, 16, h - 11);
      for (let by = y + 11; by < y + h; by += 6) {
        ctx.fillStyle = '#171316';
        ctx.fillRect(bx, by, 16, 1);
        ctx.fillStyle = '#382c2f';
        ctx.fillRect(bx + ((by % 12) === 0 ? 2 : 7), by + 1, 7, 4);
      }
    }

    // Concrete seam joints
    for (let sx = x + 36; sx < x + w - 20; sx += 36) {
      ctx.fillStyle = '#12161e';
      ctx.fillRect(sx, y + 11, 1, h - 11);
    }

    // Wide matte gunmetal roll-up steel shutter (kepenk) on left half
    const shX = x + 24;
    const shY = y + 36;
    const shW = 182;
    const shH = h - 36;
    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(shX - 3, shY - 3, shW + 6, shH + 3);
    for (let sy = shY; sy < shY + shH - 4; sy += 7) {
      ctx.fillStyle = '#272f3d';
      ctx.fillRect(shX, sy, shW, 6);
      ctx.fillStyle = '#354052';
      ctx.fillRect(shX, sy, shW, 1);
      ctx.fillStyle = '#1b212c';
      ctx.fillRect(shX, sy + 5, shW, 1);
    }
    // Subtle warm workshop interior light leaking under shutter edge
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.fillRect(shX + 6, shY + shH - 2, shW - 12, 2);

    // Industrial steel entry door on right half
    const dX = x + 232;
    const dY = y + 64;
    const dW = 60;
    const dH = h - 64;
    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(dX - 3, dY - 3, dW + 6, dH + 3);
    ctx.fillStyle = '#242b38';
    ctx.fillRect(dX, dY, dW, dH);
    ctx.fillStyle = '#333d4f';
    ctx.fillRect(dX + 2, dY + 2, dW - 4, 2);
    // Warm tungsten-lit glass window in entry door
    ctx.fillStyle = '#111620';
    ctx.fillRect(dX + 16, dY + 14, dW - 32, 24);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.fillRect(dX + 18, dY + 16, dW - 36, 20);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(dX + 20, dY + 18, dW - 40, 7);
    // Brushed steel lever handle
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(dX + dW - 12, dY + 48, 6, 3);
  }

  private drawSodiumLampPole(
    ctx: CanvasRenderingContext2D,
    x: number,
    topY: number,
    bottomY: number,
    armRight: boolean
  ): void {
    ctx.fillStyle = '#2b3342';
    ctx.fillRect(x, topY, 4, bottomY - topY);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, topY, 1, bottomY - topY);

    const armX = armRight ? x : x - 26;
    ctx.fillStyle = '#333e50';
    ctx.fillRect(armX, topY, 30, 3);
    const bulbX = armRight ? x + 20 : x - 24;
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(bulbX, topY + 3, 8, 3);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(bulbX + 2, topY + 3, 4, 2);
  }

  private drawOverpassDistantTraffic(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number
  ): void {
    const t1 = Math.round((elapsedSec * 82) % (BASE_SCENE_W + 60)) - 30;
    const t2 =
      BASE_SCENE_W - (Math.round((elapsedSec * 96 + 280) % (BASE_SCENE_W + 60)) - 30);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
    ctx.fillRect(t1, 41, 8, 2);
    ctx.fillStyle = 'rgba(254, 243, 199, 0.65)';
    ctx.fillRect(t2, 41, 8, 2);
  }

  private drawSodiumStreetlightPools(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number
  ): void {
    const pulse = 0.08 + Math.sin(elapsedSec * 1.4) * 0.008;
    const lamps = [
      { x: 126, y: 86 },
      { x: 638, y: 86 },
    ];
    for (const lamp of lamps) {
      ctx.fillStyle = `rgba(217, 119, 6, ${pulse.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(lamp.x - 6, lamp.y);
      ctx.lineTo(lamp.x + 6, lamp.y);
      ctx.lineTo(lamp.x + 108, 308);
      ctx.lineTo(lamp.x - 108, 308);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(245, 158, 11, 0.07)';
      ctx.fillRect(lamp.x - 70, 250, 140, 36);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.055)';
      ctx.fillRect(lamp.x - 36, 260, 72, 16);
    }
  }

  private drawIlluminatedGarageSign(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number,
    isHovered: boolean
  ): void {
    const sx = 442;
    const sy = 98;
    const sw = 88;
    const sh = 26;
    const glow = 0.17 + Math.sin(elapsedSec * 2.2) * 0.03;

    ctx.fillStyle = `rgba(245, 158, 11, ${(isHovered ? 0.3 : glow).toFixed(2)})`;
    ctx.fillRect(sx - 8, sy - 6, sw + 16, sh + 12);

    ctx.fillStyle = '#0d1017';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = isHovered ? '#fde68a' : '#d97706';
    ctx.fillRect(sx, sy, sw, 1);
    ctx.fillRect(sx, sy + sh - 1, sw, 1);
    ctx.fillRect(sx, sy, 1, sh);
    ctx.fillRect(sx + sw - 1, sy, 1, sh);

    ctx.fillStyle = isHovered ? '#ffffff' : '#fef3c7';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GARAJ', sx + sw / 2, sy + sh / 2 + 1);
  }

  // =========================================================================
  // VIEW B — INTERIOR DARK CONCRETE PERFORMANCE WORKSHOP (1280x720 HD)
  // =========================================================================

  public renderInterior(
    ctx: CanvasRenderingContext2D,
    state: InteriorGarageRenderState
  ): void {
    // Strictly reset composite/filter/alpha so backdrop and car paint never bleed
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;

    const themeKey: GarageThemeId =
      state.theme === 'night-meet' ? 'night-meet' : 'workshop';
    const themeImg = loadedBackdrops.get(themeKey);

    if (themeImg) {
      // Render selected 1280x720 32-bit pixel-art interior backdrop with crisp pixel edges
      ctx.imageSmoothingEnabled = false;
      if (themeKey === 'night-meet') {
        // Crop top 36px of Night Meet backdrop to pitch the camera downward onto the wet deck
        ctx.drawImage(
          themeImg,
          0,
          36,
          INTERIOR_WIDTH,
          INTERIOR_HEIGHT - 36,
          0,
          0,
          INTERIOR_WIDTH,
          INTERIOR_HEIGHT
        );
      } else {
        ctx.drawImage(themeImg, 0, 0, INTERIOR_WIDTH, INTERIOR_HEIGHT);
      }
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.interiorBg, 0, 0);
      ctx.save();
      ctx.scale(SCENE_SCALE, SCENE_SCALE);
      this.drawWorkbenchLaptopEcu(ctx, state.elapsedSec);
      this.drawInteriorTungstenLighting(ctx, state.elapsedSec);
      this.drawInteriorPropReflections(ctx);
      ctx.restore();
    }

    // Reset state cleanly before drawing hero car, floor shadow & mirror reflection
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const isNightMeet = themeKey === 'night-meet';

    // In GECE BULUŞMASI, populate elevated parking stalls with 5 pre-tuned interactive NPC show cars
    if (isNightMeet) {
      this.renderNightMeetNpcCars(
        ctx,
        state.bodyStyle,
        state.hoveredNpcId ?? null,
        state.selectedNpcId ?? null,
        state.elapsedSec
      );
    }

    // Detect arrival trigger (entering Interior from Exterior or switching ATÖLYE <-> GECE BULUŞMASI)
    const triggerId = state.entryTriggerId ?? 0;
    if (this.lastEntryTriggerId === null || this.lastEntryTriggerId !== triggerId) {
      this.lastEntryTriggerId = triggerId;
      this.entryStartSec = state.elapsedSec;
      this.outgoingInteriorCarState = null;
      this.lastEntryOffsetX = isNightMeet ? -400 : -GARAGE_ENTRY_DISTANCE_PX;
      this.lastEntryOffsetY = isNightMeet ? -168 : 0;
      this.lastSlideOffsetX = 0;
    }

    const entryRawT = Math.max(
      0,
      Math.min(1, (state.elapsedSec - this.entryStartSec) / GARAGE_ENTRY_DURATION_SEC)
    );
    const entryEased = 1 - Math.pow(1 - entryRawT, 3);

    // In GECE BULUŞMASI: car drives down the open center aisle (640, 472, 0.33) into Front-Right Hero Stall (1040, 640, 0.50)
    // In ATÖLYE: car drives horizontally from left (-680px -> 0px) into center bay (566, 594, 0.78)
    const targetScale = isNightMeet ? 0.5 : 0.78;
    const carScale = isNightMeet ? 0.33 + (targetScale - 0.33) * entryEased : targetScale;
    const carVerticalScale = isNightMeet ? 0.9 : 0.93;
    const targetCenterX = isNightMeet ? 1040 : 566;
    const targetFloorY = isNightMeet ? 640 : 594;

    const entryOffsetX = isNightMeet
      ? -400 * (1 - entryEased)
      : -GARAGE_ENTRY_DISTANCE_PX * (1 - entryEased);
    const entryOffsetY = isNightMeet ? -168 * (1 - entryEased) : 0;

    const carFloorY = Math.round(targetFloorY + entryOffsetY);
    const carDestX = Math.round(
      targetCenterX - (PixelArtCarRenderer.SPRITE_WIDTH * carScale) / 2
    );
    const carDestY = carFloorY - Math.round(PixelArtCarRenderer.GROUND_Y * carScale);
    const baseReflectionAlpha = isNightMeet ? 0.25 : 0.23;

    const bp = CAR_BLUEPRINTS[state.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
    const effectiveWheelRadiusPx = Math.max(20, bp.wheelRadius * carScale);
    const dtFrame = Math.max(
      1 / 120,
      Math.min(0.05, state.elapsedSec - this.lastInteriorElapsedSec)
    );
    this.lastInteriorElapsedSec = state.elapsedSec;

    const entryDeltaX = entryOffsetX - this.lastEntryOffsetX;
    const entryDeltaY = entryOffsetY - this.lastEntryOffsetY;
    this.lastEntryOffsetX = entryOffsetX;
    this.lastEntryOffsetY = entryOffsetY;
    const entryStepDist = Math.hypot(entryDeltaX, entryDeltaY);
    if (entryStepDist > 0.001) {
      const spinDir = isNightMeet ? 1.55 : Math.sign(entryDeltaX) || 1;
      this.interiorWheelSpinRad += (entryStepDist * spinDir) / effectiveWheelRadiusPx;
    }
    const entrySpinSpeed =
      entryRawT < 1
        ? ((entryStepDist * (isNightMeet ? 1.55 : 1)) / effectiveWheelRadiusPx) / dtFrame
        : 0;

    // Subtle brake suspension nose-dip & settle near the end of arrival
    let entryBrakePitchRad = 0;
    let entrySettleBouncePx = 0;
    if (entryRawT > 0.58 && entryRawT < 1) {
      const bt = (entryRawT - 0.58) / 0.42;
      const damp = 1 - bt;
      entryBrakePitchRad = Math.sin(bt * Math.PI * 1.45) * 0.011 * damp;
      entrySettleBouncePx = Math.sin(bt * Math.PI * 1.7) * 1.6 * damp;
    }

    const carKey = `${state.carId}:${state.bodyStyle}`;
    const currentPaintId = state.visual.paintColorId;
    const incomingState: CarRenderState = {
      visual: {
        ...state.visual,
        headlightsOn: isNightMeet ? true : false,
      },
      bodyStyle: state.bodyStyle,
      upgrades: state.upgrades,
      liveryPixels: state.liveryPixels,
      wheelAngleRad: state.wheelAngleRad + this.interiorWheelSpinRad,
      wheelSpinSpeed: entrySpinSpeed,
      idleBouncePx: state.idleBouncePx + entrySettleBouncePx,
      elapsedSec: state.elapsedSec,
    };

    if (
      this.activeInteriorCarKey !== null &&
      this.activeInteriorCarKey !== carKey &&
      this.lastInteriorCarState
    ) {
      this.outgoingInteriorCarState = {
        ...this.lastInteriorCarState,
        visual: { ...this.lastInteriorCarState.visual },
      };
      this.interiorTransitionStartSec = state.elapsedSec;
      this.interiorTransitionDir = state.transitionDirection ?? 1;
      this.lastSlideOffsetX = this.interiorTransitionDir * GARAGE_SLIDE_DISTANCE_PX;
      this.outgoingInteriorPaintId = null;
      this.lastInteriorPaintId = currentPaintId;
    } else if (
      this.activeInteriorCarKey === carKey &&
      this.lastInteriorPaintId !== null &&
      this.lastInteriorPaintId !== currentPaintId
    ) {
      this.outgoingInteriorPaintId = this.lastInteriorPaintId;
      this.interiorPaintStartSec = state.elapsedSec;
      this.lastInteriorPaintId = currentPaintId;
    } else if (this.activeInteriorCarKey === null) {
      this.lastInteriorPaintId = currentPaintId;
    }
    this.activeInteriorCarKey = carKey;
    this.lastInteriorCarState = incomingState;

    const rawCarT =
      this.outgoingInteriorCarState !== null
        ? Math.max(
            0,
            Math.min(
              1,
              (state.elapsedSec - this.interiorTransitionStartSec) /
                GARAGE_CAR_TRANSITION_SEC
            )
          )
        : 1;
    const carEased = 1 - Math.pow(1 - rawCarT, 3);
    if (rawCarT >= 1) {
      this.outgoingInteriorCarState = null;
    }

    const rawPaintT =
      this.outgoingInteriorPaintId !== null
        ? Math.max(
            0,
            Math.min(
              1,
              (state.elapsedSec - this.interiorPaintStartSec) /
                GARAGE_PAINT_TRANSITION_SEC
            )
          )
        : 1;
    const paintEased = 1 - Math.pow(1 - rawPaintT, 2);
    if (rawPaintT >= 1) {
      this.outgoingInteriorPaintId = null;
    }

    const drawBayCar = (
      renderState: CarRenderState,
      dxPx: number,
      alpha: number,
      fadeFromPaintId: PaintColorId | null,
      fadeProgress: number
    ) => {
      if (alpha <= 0.005) return;
      const x = carDestX + dxPx;
      const centerX = x + (PixelArtCarRenderer.SPRITE_WIDTH * carScale) / 2;

      ctx.save();
      // In GECE BULUŞMASI, mirror the Front-Right hero car horizontally so it faces left
      // toward the open center aisle symmetrically with the Right Parking Column
      if (isNightMeet) {
        ctx.translate(centerX * 2, 0);
        ctx.scale(-1, 1);
      }

      // Grounded radial contact shadow beneath the hero vehicle
      const shadowRx = Math.round(PixelArtCarRenderer.SPRITE_WIDTH * carScale * 0.46);
      const shadowRy = Math.max(12, Math.round(24 * carScale));
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.globalAlpha = alpha;
      const shGrad = ctx.createRadialGradient(
        centerX,
        carFloorY + 3,
        Math.round(shadowRx * 0.14),
        centerX,
        carFloorY + 3,
        shadowRx
      );
      shGrad.addColorStop(0, 'rgba(2, 4, 10, 0.78)');
      shGrad.addColorStop(0.65, 'rgba(3, 6, 12, 0.42)');
      shGrad.addColorStop(1, 'rgba(3, 6, 12, 0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(centerX, carFloorY + 3, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const drawCarWithPitch = (
        rState: CarRenderState,
        drawAlpha: number
      ) => {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'none';
        ctx.globalAlpha = drawAlpha;
        // Apply subtle elevated-camera vertical foreshortening anchored at ground line
        ctx.translate(0, carFloorY);
        ctx.scale(1, carVerticalScale);
        ctx.translate(0, -carFloorY);
        if (Math.abs(entryBrakePitchRad) > 0.0002) {
          const pivotX = x + PixelArtCarRenderer.SPRITE_WIDTH * carScale * 0.55;
          const pivotY = carFloorY - 26;
          ctx.translate(pivotX, pivotY);
          ctx.rotate(entryBrakePitchRad);
          ctx.translate(-pivotX, -pivotY);
        }
        this.carRenderer.renderTo(ctx, x, carDestY, rState, carScale);

        // Crisp overhead top-edge roof/hood specular strip in GECE BULUŞMASI
        if (isNightMeet) {
          const rideShift = PixelArtCarRenderer.getRideShiftY(
            rState.visual.rideHeightPx,
            rState.idleBouncePx ?? 0
          );
          const roofY = carDestY + (88 + rideShift) * carScale;
          const hoodY = carDestY + (142 + rideShift) * carScale;
          const specGrad = ctx.createLinearGradient(
            centerX - shadowRx * 0.4,
            roofY,
            centerX + shadowRx * 0.4,
            roofY
          );
          specGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
          specGrad.addColorStop(0.5, 'rgba(224, 242, 254, 0.34)');
          specGrad.addColorStop(1, 'rgba(254, 240, 175, 0)');
          ctx.fillStyle = specGrad;
          ctx.fillRect(centerX - shadowRx * 0.32, roofY, shadowRx * 0.64, Math.max(1.5, 2.5 * carScale));
          ctx.fillRect(centerX + shadowRx * 0.16, hoodY, shadowRx * 0.38, Math.max(1.2, 2 * carScale));
        }
        ctx.restore();
      };

      if (fadeFromPaintId && fadeProgress < 1) {
        const prevState: CarRenderState = {
          ...renderState,
          visual: { ...renderState.visual, paintColorId: fadeFromPaintId },
        };
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          carFloorY,
          prevState,
          carScale,
          baseReflectionAlpha * alpha * (1 - fadeProgress)
        );
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          carFloorY,
          renderState,
          carScale,
          baseReflectionAlpha * alpha * fadeProgress
        );
        drawCarWithPitch(prevState, alpha);
        drawCarWithPitch(renderState, alpha * fadeProgress);
      } else {
        this.carRenderer.renderReflectionTo(
          ctx,
          x,
          carFloorY,
          renderState,
          carScale,
          baseReflectionAlpha * alpha
        );
        drawCarWithPitch(renderState, alpha);
      }

      // GECE BULUŞMASI: Dual warm headlight beams + wet asphalt projection pool
      if (isNightMeet && alpha > 0.15) {
        const rideShiftY = PixelArtCarRenderer.getRideShiftY(
          renderState.visual.rideHeightPx,
          renderState.idleBouncePx ?? 0
        );
        const noseX = x + PixelArtCarRenderer.HEADLIGHT_X * carScale;
        const headY = carDestY + (PixelArtCarRenderer.HEADLIGHT_Y + rideShiftY) * carScale;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.filter = 'none';
        ctx.globalAlpha = alpha;

        // Primary forward warm beam cone onto wet asphalt
        const beamGrad = ctx.createLinearGradient(noseX, headY, noseX + 340, headY + 54);
        beamGrad.addColorStop(0, 'rgba(255, 244, 198, 0.42)');
        beamGrad.addColorStop(0.35, 'rgba(253, 224, 145, 0.22)');
        beamGrad.addColorStop(0.75, 'rgba(251, 191, 36, 0.08)');
        beamGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(noseX - 4, headY - 8);
        ctx.lineTo(noseX + 350, headY - 26);
        ctx.lineTo(noseX + 350, carFloorY + 46);
        ctx.lineTo(noseX - 4, headY + 12);
        ctx.closePath();
        ctx.fill();

        // Secondary lower fog/headlight tight beam
        const lowBeamGrad = ctx.createLinearGradient(noseX, headY + 6, noseX + 260, carFloorY + 28);
        lowBeamGrad.addColorStop(0, 'rgba(255, 251, 235, 0.36)');
        lowBeamGrad.addColorStop(0.5, 'rgba(254, 240, 138, 0.14)');
        lowBeamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = lowBeamGrad;
        ctx.beginPath();
        ctx.moveTo(noseX, headY + 2);
        ctx.lineTo(noseX + 275, carFloorY - 6);
        ctx.lineTo(noseX + 260, carFloorY + 34);
        ctx.lineTo(noseX, headY + 16);
        ctx.closePath();
        ctx.fill();

        // Warm glowing lens core & wet-asphalt specular reflection pool
        const lensGlow = ctx.createRadialGradient(noseX + 2, headY + 2, 2, noseX + 2, headY + 2, 28);
        lensGlow.addColorStop(0, 'rgba(255, 255, 240, 0.85)');
        lensGlow.addColorStop(0.4, 'rgba(254, 240, 138, 0.38)');
        lensGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = lensGlow;
        ctx.beginPath();
        ctx.arc(noseX + 2, headY + 2, 28, 0, Math.PI * 2);
        ctx.fill();

        const wetPool = ctx.createRadialGradient(
          noseX + 125,
          carFloorY + 14,
          14,
          noseX + 125,
          carFloorY + 14,
          160
        );
        wetPool.addColorStop(0, 'rgba(254, 240, 175, 0.24)');
        wetPool.addColorStop(0.6, 'rgba(245, 198, 92, 0.09)');
        wetPool.addColorStop(1, 'rgba(245, 198, 92, 0)');
        ctx.fillStyle = wetPool;
        ctx.beginPath();
        ctx.ellipse(noseX + 125, carFloorY + 14, 160, 22, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };

    if (this.outgoingInteriorCarState && rawCarT < 1 && entryRawT >= 1) {
      const outDx = -this.interiorTransitionDir * GARAGE_SLIDE_DISTANCE_PX * carEased;
      const inDx = this.interiorTransitionDir * GARAGE_SLIDE_DISTANCE_PX * (1 - carEased);
      const slideDeltaX = inDx - this.lastSlideOffsetX;
      this.lastSlideOffsetX = inDx;
      if (Math.abs(slideDeltaX) > 0.001) {
        this.interiorWheelSpinRad += slideDeltaX / effectiveWheelRadiusPx;
      }
      const slideSpinSpeed = (slideDeltaX / effectiveWheelRadiusPx) / dtFrame;

      const outState: CarRenderState = {
        ...this.outgoingInteriorCarState,
        wheelAngleRad:
          this.outgoingInteriorCarState.wheelAngleRad + outDx / effectiveWheelRadiusPx,
        wheelSpinSpeed: slideSpinSpeed,
      };
      const inState: CarRenderState = {
        ...incomingState,
        wheelAngleRad: state.wheelAngleRad + this.interiorWheelSpinRad,
        wheelSpinSpeed: slideSpinSpeed,
      };

      drawBayCar(outState, Math.round(outDx), 1 - carEased, null, 1);
      drawBayCar(inState, Math.round(inDx), carEased, null, 1);
    } else {
      drawBayCar(
        incomingState,
        Math.round(entryOffsetX),
        1,
        this.outgoingInteriorPaintId,
        paintEased
      );
    }
  }

  private renderNightMeetNpcCars(
    ctx: CanvasRenderingContext2D,
    playerBodyStyle: CarBodyStyle,
    hoveredNpcId: string | null,
    selectedNpcId: string | null,
    elapsedSec: number
  ): void {
    for (const npc of NIGHT_MEET_NPC_CARS) {
      const bodyStyle =
        npc.bodyStyle === playerBodyStyle ? npc.fallbackBodyStyle : npc.bodyStyle;
      const scaledW = PixelArtCarRenderer.SPRITE_WIDTH * npc.scale;
      const drawX = Math.round(npc.centerX - scaledW / 2);
      const drawY = Math.round(
        npc.groundY - PixelArtCarRenderer.GROUND_Y * npc.scale
      );
      const isHovered = hoveredNpcId === npc.id;
      const isSelected = selectedNpcId === npc.id;

      const renderState: CarRenderState = {
        visual: {
          paintColorId: npc.paintColorId,
          wheelStyleId: npc.wheelStyleId,
          rideHeightPx: npc.rideHeightPx,
          caliperColor: npc.caliperColor,
          headlightsOn: true,
          carbonWingEnabled: npc.upgrades.hasCarbonWing,
        },
        bodyStyle,
        upgrades: npc.upgrades,
        wheelAngleRad: 0.35,
        elapsedSec,
      };

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Crisp cyan/amber ground selection halo when hovered or inspected
      if (isHovered || isSelected) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 4.5);
        const haloRx = scaledW * 0.44;
        const haloRy = Math.max(12, Math.round(24 * npc.scale));
        ctx.save();
        ctx.strokeStyle = isSelected
          ? `rgba(34, 211, 238, ${(0.78 + pulse * 0.22).toFixed(2)})`
          : `rgba(251, 191, 36, ${(0.72 + pulse * 0.22).toFixed(2)})`;
        ctx.lineWidth = isSelected ? 2.8 : 2.2;
        ctx.fillStyle = isSelected
          ? 'rgba(34, 211, 238, 0.14)'
          : 'rgba(251, 191, 36, 0.1)';
        ctx.beginPath();
        ctx.ellipse(npc.centerX, npc.groundY + 2, haloRx, haloRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Subtle elevated ~22-deg vertical foreshortening anchored cleanly at groundY
      if (npc.verticalScale < 1) {
        ctx.translate(0, npc.groundY);
        ctx.scale(1, npc.verticalScale);
        ctx.translate(0, -npc.groundY);
      }

      if (npc.flipX) {
        ctx.translate(npc.centerX * 2, 0);
        ctx.scale(-1, 1);
      }

      // Grounded wet-asphalt contact shadow beneath parked meet car
      const shadowRx = scaledW * 0.46;
      const shadowRy = Math.max(8, Math.round(18 * npc.scale));
      const shGrad = ctx.createRadialGradient(
        npc.centerX,
        npc.groundY + 2,
        16,
        npc.centerX,
        npc.groundY + 2,
        shadowRx
      );
      shGrad.addColorStop(0, 'rgba(2, 4, 10, 0.78)');
      shGrad.addColorStop(0.65, 'rgba(3, 6, 12, 0.42)');
      shGrad.addColorStop(1, 'rgba(3, 6, 12, 0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(npc.centerX, npc.groundY + 2, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wet-asphalt vertical mirror reflection
      this.carRenderer.renderReflectionTo(
        ctx,
        drawX,
        npc.groundY,
        renderState,
        npc.scale,
        0.2
      );

      // Render intact HD tuned NPC car sprite
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      this.carRenderer.renderTo(ctx, drawX, drawY, renderState, npc.scale);

      // Subtle overhead top-edge roof/hood specular highlight strip for elevated angle depth
      const npcRideShift = PixelArtCarRenderer.getRideShiftY(npc.rideHeightPx);
      const npcRoofY = drawY + (88 + npcRideShift) * npc.scale;
      const npcHoodY = drawY + (142 + npcRideShift) * npc.scale;
      const npcSpec = ctx.createLinearGradient(
        npc.centerX - shadowRx * 0.36,
        npcRoofY,
        npc.centerX + shadowRx * 0.36,
        npcRoofY
      );
      npcSpec.addColorStop(0, 'rgba(224, 242, 254, 0)');
      npcSpec.addColorStop(0.5, 'rgba(224, 242, 254, 0.28)');
      npcSpec.addColorStop(1, 'rgba(254, 240, 175, 0)');
      ctx.fillStyle = npcSpec;
      ctx.fillRect(
        npc.centerX - shadowRx * 0.3,
        npcRoofY,
        shadowRx * 0.6,
        Math.max(1.2, 2.2 * npc.scale)
      );
      ctx.fillRect(
        npc.centerX + shadowRx * 0.14,
        npcHoodY,
        shadowRx * 0.34,
        Math.max(1, 1.8 * npc.scale)
      );

      // Subtle warm parking-light halo & wet-tarmac light sheen
      const rideShiftY = PixelArtCarRenderer.getRideShiftY(npc.rideHeightPx);
      const headX = drawX + PixelArtCarRenderer.HEADLIGHT_X * npc.scale;
      const headY =
        drawY + (PixelArtCarRenderer.HEADLIGHT_Y + rideShiftY) * npc.scale;
      ctx.globalCompositeOperation = 'screen';
      const parkGlow = ctx.createRadialGradient(
        headX + 2,
        headY + 2,
        1,
        headX + 2,
        headY + 2,
        Math.round(32 * npc.scale)
      );
      parkGlow.addColorStop(0, 'rgba(255, 248, 210, 0.74)');
      parkGlow.addColorStop(0.45, 'rgba(253, 224, 130, 0.28)');
      parkGlow.addColorStop(1, 'rgba(253, 224, 130, 0)');
      ctx.fillStyle = parkGlow;
      ctx.beginPath();
      ctx.arc(headX + 2, headY + 2, Math.round(32 * npc.scale), 0, Math.PI * 2);
      ctx.fill();

      const floorGlow = ctx.createRadialGradient(
        headX + 52 * npc.scale,
        npc.groundY + 6,
        6,
        headX + 52 * npc.scale,
        npc.groundY + 6,
        Math.round(96 * npc.scale)
      );
      floorGlow.addColorStop(0, 'rgba(254, 240, 175, 0.17)');
      floorGlow.addColorStop(1, 'rgba(254, 240, 175, 0)');
      ctx.fillStyle = floorGlow;
      ctx.beginPath();
      ctx.ellipse(
        headX + 52 * npc.scale,
        npc.groundY + 6,
        Math.round(96 * npc.scale),
        Math.round(14 * npc.scale),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
    }
  }

  private bakeInteriorStatic(ctx: CanvasRenderingContext2D): void {
    const W = BASE_SCENE_W;
    const H = BASE_SCENE_H;
    const HY = 294;

    ctx.save();
    ctx.scale(SCENE_SCALE, SCENE_SCALE);

    // 1. Dark weathered poured-concrete back wall (y = 0..HY) at full 768x432 resolution
    ctx.fillStyle = '#191e27';
    ctx.fillRect(0, 0, W, HY);

    // Architectural poured-concrete panel joints & tie-rod recesses
    for (let wx = 0; wx < W; wx += 96) {
      ctx.fillStyle = '#12161e';
      ctx.fillRect(wx, 0, 2, HY);
      ctx.fillStyle = '#222936';
      ctx.fillRect(wx + 2, 0, 1, HY);
      // Formwork tie holes
      ctx.fillStyle = '#0d1017';
      ctx.fillRect(wx + 24, 68, 3, 3);
      ctx.fillRect(wx + 68, 68, 3, 3);
      ctx.fillRect(wx + 24, 158, 3, 3);
      ctx.fillRect(wx + 68, 158, 3, 3);
    }
    // Fine concrete surface micro-texture
    for (let i = 0; i < 340; i++) {
      const px = (i * 67 + 13) % W;
      const py = (i * 31 + 19) % (HY - 20);
      ctx.fillStyle = i % 2 === 0 ? '#1f2632' : '#141922';
      ctx.fillRect(px, py, 8 + (i % 12), 2);
    }

    // Exposed structural steel I-beam roof girders & trusses
    ctx.fillStyle = '#10141b';
    ctx.fillRect(0, 0, W, 32);
    for (let tx = 0; tx < W; tx += 84) {
      ctx.fillStyle = '#1c222e';
      ctx.fillRect(tx, 0, 8, 26);
      this.drawLine(ctx, tx + 8, 4, tx + 82, 24, '#1a202c');
    }
    ctx.fillStyle = '#252d3c';
    ctx.fillRect(0, 24, W, 11);
    ctx.fillStyle = '#384357';
    ctx.fillRect(0, 24, W, 2);
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 34, W, 3);

    // Warm tungsten suspended industrial shop light fixtures
    const lamps = [164, 384, 604];
    for (const lx of lamps) {
      ctx.fillStyle = '#333d4f';
      ctx.fillRect(lx - 42, 36, 84, 6);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(lx - 34, 42, 68, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx - 26, 43, 52, 2);
    }

    // Concrete dado baseboard curb
    ctx.fillStyle = '#232a37';
    ctx.fillRect(0, HY - 11, W, 11);
    ctx.fillStyle = '#333e52';
    ctx.fillRect(0, HY - 11, W, 1);
    ctx.fillStyle = '#0d1017';
    ctx.fillRect(0, HY - 2, W, 2);

    // 2. Industrial Brushed-Steel 2-Post Hydraulic Lift (wide stance framing 448px hero car)
    this.drawIndustrialTwoPostLift(ctx, 114, 626, HY);

    // 3. Matte-Black & Dark-Red Rolling Mechanic Tool Chest + Dark Tool Rack (Left)
    this.drawDarkToolRack(ctx, 18, 58);
    this.drawMatteToolChest(ctx, 14, 164);

    // 4. Brushed Stainless-Steel Workbench with ECU Laptop & Billet Turbo (Center-Left)
    this.drawStainlessWorkbench(ctx, 184, 182);

    // 5. Stacked Wide Drag Slicks + Forged Alloy Wheel (Right)
    this.drawDragSlickStack(ctx, 476, 214);

    // 6. Industrial Nitrogen Cylinders (N2) + Heavy Steel Service Door (Far Right)
    this.drawNitrogenCylinders(ctx, 640, 134);
    this.drawSteelServiceDoor(ctx, 696, 72, HY - 72);

    // 7. Dark Polished Concrete Floor (y = HY..H)
    ctx.fillStyle = '#131720';
    ctx.fillRect(0, HY, W, H - HY);

    const floorBands: Array<[number, number, string]> = [
      [HY, 20, '#11151d'],
      [HY + 20, 28, '#151a24'],
      [HY + 48, 38, '#1a202d'],
      [HY + 86, 28, '#141923'],
      [HY + 114, 24, '#0f131b'],
    ];
    for (const [fy, fh, col] of floorBands) {
      ctx.fillStyle = col;
      ctx.fillRect(0, fy, W, fh);
    }

    // Crisp polished concrete expansion joints & fine aggregate sheen
    ctx.fillStyle = '#0a0d13';
    ctx.fillRect(0, HY + 34, W, 2);
    ctx.fillRect(0, HY + 90, W, 2);
    for (let jx = 96; jx < W; jx += 192) {
      this.drawLine(ctx, jx, HY, jx + Math.round((jx - W / 2) * 0.22), H, '#0b0e15');
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.04)';
    ctx.fillRect(140, HY + 14, 488, 56);

    ctx.restore();
  }

  private drawIndustrialTwoPostLift(
    ctx: CanvasRenderingContext2D,
    leftX: number,
    rightX: number,
    HY: number
  ): void {
    // Overhead steel hydraulic crossbar
    ctx.fillStyle = '#1e2533';
    ctx.fillRect(leftX, 48, rightX - leftX + 28, 11);
    ctx.fillStyle = '#333e52';
    ctx.fillRect(leftX + 2, 48, rightX - leftX + 24, 2);

    const cols = [leftX, rightX];
    for (const px of cols) {
      const h = HY - 48 + 14;
      ctx.fillStyle = '#1c2330';
      ctx.fillRect(px, 48, 28, h);
      ctx.fillStyle = '#333f54';
      ctx.fillRect(px + 2, 48, 7, h);
      ctx.fillStyle = '#11151e';
      ctx.fillRect(px + 21, 48, 7, h);
      // Inner hydraulic cylinder chrome rod & lock ladder
      ctx.fillStyle = '#0c0f16';
      ctx.fillRect(px + 11, 66, 7, h - 32);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 13, 102, 3, h - 72);
      ctx.fillStyle = '#475569';
      for (let ly = 80; ly < HY - 16; ly += 14) {
        ctx.fillRect(px + 11, ly, 7, 2);
      }

      // Subtle industrial amber/slate base caution plate
      ctx.fillStyle = '#b45309';
      ctx.fillRect(px - 2, HY - 2, 32, 11);
      ctx.fillStyle = '#11141b';
      for (let s = 2; s < 28; s += 8) {
        ctx.fillRect(px + s, HY - 2, 4, 11);
      }

      // Heavy steel anchor baseplate
      ctx.fillStyle = '#252d3c';
      ctx.fillRect(px - 6, HY + 9, 40, 7);
      ctx.fillStyle = '#3c475c';
      ctx.fillRect(px - 5, HY + 9, 38, 1);
    }
  }

  private drawDarkToolRack(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = '#10141c';
    ctx.fillRect(x, y, 100, 76);
    ctx.fillStyle = '#1c222e';
    ctx.fillRect(x + 3, y + 3, 94, 70);
    // Fine peg holes
    ctx.fillStyle = '#11151e';
    for (let px = x + 8; px < x + 94; px += 7) {
      for (let py = y + 8; py < y + 70; py += 7) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
    // Graduated chrome wrenches
    for (let i = 0; i < 6; i++) {
      const wx = x + 10 + i * 11;
      const len = 24 + i * 6;
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(wx, y + 14, 4, len);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(wx - 1, y + 11, 6, 4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(wx + 2, y + 15, 2, len - 2);
    }
    // Dark red screwdriver
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(x + 82, y + 14, 6, 15);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 84, y + 29, 2, 24);
  }

  private drawMatteToolChest(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = '#12161f';
    ctx.fillRect(x, y, 106, 128);
    ctx.fillStyle = '#2d3647';
    ctx.fillRect(x, y, 106, 5);

    const heights = [14, 14, 19, 24, 29];
    let dy = y + 9;
    for (const dh of heights) {
      ctx.fillStyle = '#5c1419';
      ctx.fillRect(x + 6, dy, 94, dh);
      ctx.fillStyle = '#7f1d22';
      ctx.fillRect(x + 8, dy + 2, 90, dh - 4);
      // Brushed stainless handle strip
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 16, dy + 4, 74, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x + 16, dy + 6, 74, 1);
      dy += dh + 3;
    }
    ctx.fillStyle = '#0a0d14';
    ctx.fillRect(x + 10, y + 128, 12, 8);
    ctx.fillRect(x + 84, y + 128, 12, 8);
  }

  private drawStainlessWorkbench(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x, y, 208, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x, y, 208, 2);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, y + 8, 208, 2);

    ctx.fillStyle = '#1e2430';
    ctx.fillRect(x + 5, y + 10, 8, 102);
    ctx.fillRect(x + 195, y + 10, 8, 102);
    ctx.fillStyle = '#2a3242';
    ctx.fillRect(x + 13, y + 66, 182, 7);

    // ECU Dyno Telemetry Laptop frame
    ctx.fillStyle = '#10141c';
    ctx.fillRect(x + 14, y - 38, 62, 38);
    ctx.fillStyle = '#333d4f';
    ctx.fillRect(x + 16, y - 36, 58, 32);
    ctx.fillStyle = '#07111a';
    ctx.fillRect(x + 20, y - 32, 50, 24);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x + 10, y - 3, 70, 3);

    // Machined Billet Aluminum Turbocharger & Tubular Manifold
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 112, y - 16, 62, 9);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 116, y - 21, 54, 7);
    this.drawCircle(ctx, x + 132, y - 18, 12, '#94a3b8');
    this.drawCircle(ctx, x + 130, y - 20, 8, '#e2e8f0');
    this.drawCircle(ctx, x + 132, y - 18, 3, '#1e2430');
    ctx.fillStyle = '#92400e';
    ctx.fillRect(x + 148, y - 22, 34, 4);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(x + 152, y - 14, 30, 4);

    // Oil & racing fluid cans under bench
    const cans = [
      { cx: x + 28, col: '#7f1d22', hi: '#b91c1c' },
      { cx: x + 52, col: '#1e3a5f', hi: '#2563eb' },
      { cx: x + 78, col: '#2a3242', hi: '#475569' },
      { cx: x + 104, col: '#78350f', hi: '#b45309' },
    ];
    for (const c of cans) {
      ctx.fillStyle = c.col;
      ctx.fillRect(c.cx, y + 40, 16, 26);
      ctx.fillStyle = c.hi;
      ctx.fillRect(c.cx + 2, y + 42, 5, 22);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(c.cx + 3, y + 36, 10, 4);
    }
  }

  private drawDragSlickStack(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    for (let i = 0; i < 3; i++) {
      const ty = y + 58 - i * 24;
      ctx.fillStyle = '#12151c';
      ctx.fillRect(x, ty, 68, 22);
      ctx.fillStyle = '#222834';
      ctx.fillRect(x + 4, ty + 2, 60, 7);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x + 14, ty + 10, 16, 2);
    }
    const rx = x + 62;
    const ry = y + 60;
    this.drawCircle(ctx, rx, ry, 22, '#12151c');
    this.drawCircle(ctx, rx, ry, 17, '#94a3b8');
    this.drawCircle(ctx, rx, ry, 12, '#1e2430');
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(rx - 10, ry - 1, 21, 2);
    ctx.fillRect(rx - 1, ry - 10, 2, 21);
  }

  private drawNitrogenCylinders(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const tanks = [
      { tx: x, body: '#1e3a5f', hi: '#3b6ea5' },
      { tx: x + 28, body: '#27303f', hi: '#475569' },
    ];
    for (const t of tanks) {
      ctx.fillStyle = t.body;
      ctx.fillRect(t.tx, y + 14, 22, 148);
      ctx.fillRect(t.tx + 4, y + 6, 14, 10);
      ctx.fillStyle = t.hi;
      ctx.fillRect(t.tx + 4, y + 16, 5, 140);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(t.tx + 7, y - 3, 8, 9);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(t.tx + 2, y + 42, 18, 4);
    }
  }

  private drawSteelServiceDoor(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    h: number
  ): void {
    const w = 64;
    ctx.fillStyle = '#10141c';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 2);
    ctx.fillStyle = '#242b38';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#333d4f';
    ctx.fillRect(x + 2, y + 2, w - 4, 2);
    ctx.fillStyle = '#11151d';
    ctx.fillRect(x + 20, y + 24, 24, 44);
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(x + 22, y + 26, 20, 40);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 10, y + 116, 12, 4);
  }

  private drawWorkbenchLaptopEcu(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number
  ): void {
    const sx = 204;
    const sy = 150;
    ctx.fillStyle = '#07121c';
    ctx.fillRect(sx, sy, 50, 24);
    ctx.fillStyle = '#0f2738';
    ctx.fillRect(sx, sy + 8, 50, 1);
    ctx.fillRect(sx, sy + 16, 50, 1);

    const sweep = Math.floor((elapsedSec * 16) % 42) + 4;
    for (let i = 0; i < Math.min(42, sweep); i++) {
      const h = Math.round(Math.sin((i / 42) * Math.PI * 0.78) * 16);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(sx + 4 + i, sy + 19 - h, 2, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(sx + 4 + i, sy + 21 - Math.max(2, h - 4), 2, 1);
    }
  }

  private drawInteriorTungstenLighting(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number
  ): void {
    const pulse = 0.04 + Math.sin(elapsedSec * 1.1) * 0.004;
    const lamps = [164, 384, 604];
    for (const lx of lamps) {
      ctx.fillStyle = `rgba(245, 158, 11, ${pulse.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(lx - 34, 46);
      ctx.lineTo(lx + 34, 46);
      ctx.lineTo(lx + 130, 372);
      ctx.lineTo(lx - 130, 372);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawInteriorPropReflections(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#5c1419';
    ctx.fillRect(14, 296, 106, 48);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(30, 310, 74, 2);
    ctx.fillRect(30, 326, 74, 2);

    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(640, 298, 22, 52);
    ctx.fillStyle = '#27303f';
    ctx.fillRect(668, 298, 22, 52);
    ctx.restore();
  }

  private drawCircle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    const rSq = r * r;
    for (let dy = -r; dy <= r; dy++) {
      const rem = rSq - dy * dy;
      if (rem < 0) continue;
      const dx = Math.floor(Math.sqrt(rem));
      ctx.fillRect(Math.round(cx - dx), Math.round(cy + dy), dx * 2 + 1, 1);
    }
  }

  private drawLine(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (steps === 0) return;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      ctx.fillRect(
        Math.round(x0 + (x1 - x0) * t),
        Math.round(y0 + (y1 - y0) * t),
        1,
        1
      );
    }
  }
}
