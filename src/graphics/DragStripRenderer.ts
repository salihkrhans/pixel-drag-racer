import { getEcuTuneSpec } from '../data/ecuTunes';
import { CAR_BLUEPRINTS } from './carBlueprints';
import {
  drawHeadlightBeamAndRoadWash,
  drawHeadlightLensBloom,
  drawTaillightLensGlow,
  drawTaillightRoadAndMist,
} from './headlightRenderer';
import { PixelArtCarRenderer } from './PixelArtCarRenderer';
import type {
  Car,
  CarVisualUpgrades,
  ChristmasTreeState,
  TrackConditionId,
  VehicleTelemetryState,
} from '../types/game';

interface SmokeParticle {
  worldX: number;
  screenY: number;
  vxWorld: number;
  vyScreen: number;
  size: number;
  age: number;
  maxAge: number;
  lane: 'player' | 'rival';
  isWaterSpray?: boolean;
  blackSmokeDensity?: number;
}

interface FlameParticle {
  worldX: number;
  screenY: number;
  vxWorld: number;
  vyScreen: number;
  age: number;
  maxAge: number;
  lane: 'player' | 'rival';
}

export interface DragStripRenderFrame {
  playerCar: Car;
  playerUpgrades: CarVisualUpgrades;
  playerState: VehicleTelemetryState;
  rivalCar: Car;
  rivalUpgrades: CarVisualUpgrades;
  rivalState: VehicleTelemetryState;
  treeState: ChristmasTreeState;
  raceDistanceM: number;
  trackCondition: TrackConditionId;
  elapsedSec: number;
}

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const BASE_W = 768;
const BASE_H = 432;
const SCENE_SCALE = LOGICAL_WIDTH / BASE_W; // exact 5/3 HD scale
const PIXELS_PER_METER = 60;
const RIVAL_GROUND_Y = 314;
const PLAYER_GROUND_Y = 400;
// 960x324 HD car sprite scaled into 768x432 scene units -> 501px & 416px wide on 1280x720 HD canvas!
const PLAYER_BASE_SCALE = 0.94 / 3;
const RIVAL_BASE_SCALE = 0.78 / 3;

/**
 * 1280x720 High-Definition parallax drag strip renderer.
 * Supports Day/Overcast (Dry), Night (Dry with headlights & spotlights),
 * and Rainy Night (Wet reflections, diagonal rain & tire water spray),
 * as well as 402m / 804m / 1609m multi-distance markers & finish gantries.
 */
export class DragStripRenderer {
  public static readonly LOGICAL_WIDTH = LOGICAL_WIDTH;
  public static readonly LOGICAL_HEIGHT = LOGICAL_HEIGHT;

  private readonly carRenderer: PixelArtCarRenderer;
  private readonly smokeParticles: SmokeParticle[] = [];
  private readonly flameParticles: FlameParticle[] = [];
  private currentZoom = 1;

  constructor() {
    this.carRenderer = new PixelArtCarRenderer();
  }

  public resetEffects(): void {
    this.smokeParticles.length = 0;
    this.flameParticles.length = 0;
    this.currentZoom = 1;
  }

  public spawnTireSmoke(
    car: Car,
    state: VehicleTelemetryState,
    lane: 'player' | 'rival',
    intensity: number
  ): void {
    if (intensity <= 0.05) return;
    const count = intensity > 0.65 ? 3 : intensity > 0.3 ? 2 : 1;
    const scale = lane === 'player' ? PLAYER_BASE_SCALE : RIVAL_BASE_SCALE;
    const bp = CAR_BLUEPRINTS[car.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
    const wheelOffsetPx =
      (car.drivetrain === 'FWD'
        ? bp.frontWheelX - PixelArtCarRenderer.SPRITE_WIDTH * 0.5
        : bp.rearWheelX - PixelArtCarRenderer.SPRITE_WIDTH * 0.5) * scale;
    const wheelOffsetM = wheelOffsetPx / PIXELS_PER_METER;
    const baseY = lane === 'player' ? PLAYER_GROUND_Y - 5 : RIVAL_GROUND_Y - 4;

    for (let i = 0; i < count; i++) {
      this.smokeParticles.push({
        worldX: state.distanceM + wheelOffsetM + (Math.random() - 0.5) * 0.35,
        screenY: baseY - Math.random() * 6,
        vxWorld: -1.8 - Math.random() * 2.6 - intensity * 1.5,
        vyScreen: -16 - Math.random() * 22,
        size: 4 + Math.floor(Math.random() * 4),
        age: 0,
        maxAge: 0.45 + Math.random() * 0.38,
        lane,
      });
    }

    if (this.smokeParticles.length > 240) {
      this.smokeParticles.splice(0, this.smokeParticles.length - 240);
    }
  }

  public spawnBlackExhaustSmoke(
    car: Car,
    state: VehicleTelemetryState,
    lane: 'player' | 'rival',
    throttleLoad: number
  ): void {
    const spec = getEcuTuneSpec(car.ecuTuneStage);
    if (spec.smokeIntensity <= 0 || throttleLoad <= 0.08) return;
    // Throttle spawn rate slightly on Stage 1, dense continuous stream on Stage 2/3
    const spawnChance = Math.min(1, (0.35 + spec.smokeIntensity * 0.72) * throttleLoad);
    if (Math.random() > spawnChance) return;

    const scale = lane === 'player' ? PLAYER_BASE_SCALE : RIVAL_BASE_SCALE;
    const bp = CAR_BLUEPRINTS[car.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
    const exhaustOffsetM =
      ((bp.exhaustX - PixelArtCarRenderer.SPRITE_WIDTH * 0.5) * scale) /
      PIXELS_PER_METER;
    const rideShiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(car.visual.rideHeightPx) * scale
    );
    const groundY = lane === 'player' ? PLAYER_GROUND_Y : RIVAL_GROUND_Y;
    const exhaustY =
      groundY - (PixelArtCarRenderer.GROUND_Y - bp.exhaustY) * scale + rideShiftY;

    const count = spec.smokeIntensity >= 0.9 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.smokeParticles.push({
        worldX: state.distanceM + exhaustOffsetM - Math.random() * 0.14,
        screenY: exhaustY + (Math.random() - 0.5) * 3,
        vxWorld:
          state.speedMs * 0.25 - (2.2 + spec.smokeIntensity * 2.8 + Math.random() * 2.2),
        vyScreen: -5 - Math.random() * 14,
        size: 5 + spec.smokeIntensity * 5 + Math.random() * 3,
        age: 0,
        maxAge: 0.48 + spec.smokeIntensity * 0.36 + Math.random() * 0.2,
        lane,
        blackSmokeDensity: spec.smokeIntensity,
      });
    }

    if (this.smokeParticles.length > 240) {
      this.smokeParticles.splice(0, this.smokeParticles.length - 240);
    }
  }

  public spawnWaterSpray(
    state: VehicleTelemetryState,
    lane: 'player' | 'rival'
  ): void {
    if (state.speedMs < 5) return;
    const intensity = Math.min(1, state.speedMs / 35);
    if (Math.random() > 0.35 + intensity * 0.55) return;

    const scale = lane === 'player' ? PLAYER_BASE_SCALE : RIVAL_BASE_SCALE;
    const rearWheelOffsetM =
      ((PixelArtCarRenderer.REAR_WHEEL_X - PixelArtCarRenderer.SPRITE_WIDTH * 0.5 - 30) *
        scale) /
      PIXELS_PER_METER;
    const baseY = lane === 'player' ? PLAYER_GROUND_Y - 3 : RIVAL_GROUND_Y - 3;

    this.smokeParticles.push({
      worldX: state.distanceM + rearWheelOffsetM,
      screenY: baseY - Math.random() * 6,
      vxWorld: state.speedMs * 0.35 - (3 + Math.random() * 4),
      vyScreen: -13 - Math.random() * 22,
      size: 3 + Math.floor(Math.random() * 3),
      age: 0,
      maxAge: 0.24 + Math.random() * 0.18,
      lane,
      isWaterSpray: true,
    });
  }

  public spawnExhaustFlame(
    car: Car,
    state: VehicleTelemetryState,
    lane: 'player' | 'rival'
  ): void {
    const scale = lane === 'player' ? PLAYER_BASE_SCALE : RIVAL_BASE_SCALE;
    const rearOffsetM =
      (-(PixelArtCarRenderer.SPRITE_WIDTH * 0.5 - 18) * scale) / PIXELS_PER_METER;
    const rideShiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(car.visual.rideHeightPx) * scale
    );
    const groundY = lane === 'player' ? PLAYER_GROUND_Y : RIVAL_GROUND_Y;
    const exhaustY =
      groundY -
      (PixelArtCarRenderer.GROUND_Y - PixelArtCarRenderer.EXHAUST_TIP_Y) * scale +
      rideShiftY;

    for (let i = 0; i < 4; i++) {
      this.flameParticles.push({
        worldX: state.distanceM + rearOffsetM - Math.random() * 0.15,
        screenY: exhaustY + (Math.random() - 0.5) * 3,
        vxWorld: state.speedMs - (6 + Math.random() * 7),
        vyScreen: (Math.random() - 0.5) * 9,
        age: 0,
        maxAge: 0.11 + Math.random() * 0.08,
        lane,
      });
    }
  }

  public updateParticles(dt: number, playerSpeedMs: number): void {
    const speedRatio = Math.min(1, playerSpeedMs / 52);
    const targetZoom = 1.0 - speedRatio * 0.16;
    this.currentZoom += (targetZoom - this.currentZoom) * Math.min(1, dt * 4.5);

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.smokeParticles.splice(i, 1);
        continue;
      }
      p.worldX += p.vxWorld * dt;
      p.vxWorld *= 0.96;
      p.screenY += p.vyScreen * dt;
      p.vyScreen *= p.isWaterSpray ? 0.92 : 0.95;
      p.size += dt * (p.isWaterSpray ? 7 : 12);
    }

    for (let i = this.flameParticles.length - 1; i >= 0; i--) {
      const f = this.flameParticles[i];
      f.age += dt;
      if (f.age >= f.maxAge) {
        this.flameParticles.splice(i, 1);
        continue;
      }
      f.worldX += f.vxWorld * dt;
      f.screenY += f.vyScreen * dt;
    }
  }

  public render(ctx: CanvasRenderingContext2D, frame: DragStripRenderFrame): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(SCENE_SCALE, SCENE_SCALE);

    const isNight =
      frame.trackCondition === 'night-dry' || frame.trackCondition === 'night-rain';
    const isRain = frame.trackCondition === 'night-rain';

    const zoom = this.currentZoom;
    const effectivePpm = PIXELS_PER_METER * zoom;
    const playerAnchorX = Math.round(220 - (1 - zoom) * 64);
    const cameraWorldX = frame.playerState.distanceM;

    const worldToScreenX = (worldM: number): number =>
      Math.round(playerAnchorX + (worldM - cameraWorldX) * effectivePpm);

    // 1. Mature atmospheric sky gradient (Overcast Dusk / Night / Stormy Rain)
    this.drawSkyAndClouds(ctx, cameraWorldX, frame.elapsedSec, isNight, isRain);

    // 2. Distant industrial city skyline
    this.drawCitySkyline(ctx, cameraWorldX, frame.elapsedSec, isNight);

    // 3. Grandstands & stadium floodlights (with night spotlights)
    this.drawGrandstandsAndLights(ctx, cameraWorldX, isNight);

    // 4. Concrete barrier + distance markers scaled for 402m / 804m / 1609m
    this.drawBarrierAndMarkers(
      ctx,
      worldToScreenX,
      cameraWorldX,
      effectivePpm,
      frame.raceDistanceM,
      isNight
    );

    // 5. Two-lane asphalt strip (with glossy wet reflections in Rainy Night)
    this.drawAsphaltStrip(
      ctx,
      worldToScreenX,
      cameraWorldX,
      effectivePpm,
      frame.raceDistanceM,
      isNight,
      isRain,
      frame.elapsedSec
    );

    // 6. Soft volumetric night headlight beams + rear taillight mist (Rival lane)
    if (isNight) {
      const rivalBp =
        CAR_BLUEPRINTS[frame.rivalCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
      const rivalBounce =
        frame.rivalState.revLimiterActive || frame.rivalState.wheelSlip > 0.2
          ? Math.sin(frame.elapsedSec * 45) * 0.6
          : 0;
      const rivalLightParams = {
        carCenterX: worldToScreenX(frame.rivalState.distanceM),
        groundY: RIVAL_GROUND_Y,
        scale: RIVAL_BASE_SCALE * zoom,
        bp: rivalBp,
        rideHeightPx: frame.rivalCar.visual.rideHeightPx,
        idleBouncePx: rivalBounce,
        isRain,
        isBraking: frame.rivalState.finished,
        speedMs: frame.rivalState.speedMs,
        elapsedSec: frame.elapsedSec,
      };
      drawHeadlightBeamAndRoadWash(ctx, rivalLightParams);
      drawTaillightRoadAndMist(ctx, rivalLightParams);
    }

    // 7. Rival Car (Background Lane) + smoke/spray/flames
    this.drawRivalLaneEffectsAndCar(ctx, frame, worldToScreenX, zoom, isNight);

    // 8. Pixel-art Christmas Tree staging post
    this.drawChristmasTree(ctx, worldToScreenX(5.4), frame.treeState, zoom);

    // 9. Finish Line Overhead Gantry
    this.drawFinishGantry(ctx, worldToScreenX(frame.raceDistanceM), frame.raceDistanceM, zoom);

    // 10. Soft volumetric night headlight beams + rear taillight mist (Player lane)
    if (isNight) {
      const playerBp =
        CAR_BLUEPRINTS[frame.playerCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
      const playerSquat =
        frame.playerState.wheelSlip > 0.15 ||
        frame.playerState.revLimiterActive ||
        frame.playerState.nosActive
          ? Math.sin(frame.elapsedSec * 52) * 0.7
          : 0;
      const playerLightParams = {
        carCenterX: worldToScreenX(frame.playerState.distanceM),
        groundY: PLAYER_GROUND_Y,
        scale: PLAYER_BASE_SCALE * zoom,
        bp: playerBp,
        rideHeightPx: frame.playerCar.visual.rideHeightPx,
        idleBouncePx: playerSquat,
        isRain,
        isBraking: frame.playerState.finished,
        speedMs: frame.playerState.speedMs,
        elapsedSec: frame.elapsedSec,
      };
      drawHeadlightBeamAndRoadWash(ctx, playerLightParams);
      drawTaillightRoadAndMist(ctx, playerLightParams);
    }

    // 11. Player Car (Foreground Lane) + smoke/spray/flames
    this.drawPlayerLaneEffectsAndCar(ctx, frame, worldToScreenX, zoom, isNight);

    // 12. Animated diagonal pixel rain streaks (Yağmurlu Gece)
    if (isRain) {
      this.drawPixelRain(ctx, frame.elapsedSec, frame.playerState.speedMs);
    }

    // 13. Subtle speed streaks at high velocity (>110 km/h)
    const speedKmh = frame.playerState.speedMs * 3.6;
    if (speedKmh > 110) {
      this.drawHighSpeedStreaks(ctx, speedKmh, frame.elapsedSec);
    }

    ctx.restore();
  }

  private drawSkyAndClouds(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    elapsedSec: number,
    isNight: boolean,
    isRain: boolean
  ): void {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 192);
    if (isRain) {
      skyGrad.addColorStop(0, '#040710');
      skyGrad.addColorStop(0.5, '#0c1428');
      skyGrad.addColorStop(1, '#203050');
    } else if (isNight) {
      skyGrad.addColorStop(0, '#050814');
      skyGrad.addColorStop(0.5, '#0d1532');
      skyGrad.addColorStop(1, '#283361');
    } else {
      skyGrad.addColorStop(0, '#101624');
      skyGrad.addColorStop(0.45, '#26344d');
      skyGrad.addColorStop(0.75, '#595565');
      skyGrad.addColorStop(1, '#8a6f62');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, BASE_W, 192);

    if (isNight) {
      if (!isRain) {
        // Fine starfield & realistic pale crescent moon
        for (let i = 0; i < 42; i++) {
          const sx = (i * 89 + 19) % BASE_W;
          const sy = 8 + ((i * 31) % 98);
          const twinkle = Math.floor(elapsedSec * 2 + i) % 3 !== 0;
          ctx.fillStyle = twinkle ? '#cbd5e1' : '#475569';
          ctx.fillRect(sx, sy, 1, 1);
        }
        const moonX = 620;
        const moonY = 44;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
        ctx.fillRect(moonX - 18, moonY - 18, 36, 36);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(moonX - 9, moonY - 9, 18, 18);
        ctx.fillStyle = '#080e22';
        ctx.fillRect(moonX - 3, moonY - 8, 12, 14);
      }
    } else {
      // Subtle diffused dusk horizon haze (no cartoon sun block)
      const glowX = 590 - Math.round((cameraWorldX * 0.08) % 80);
      ctx.fillStyle = 'rgba(217, 155, 102, 0.14)';
      ctx.fillRect(glowX - 72, 134, 144, 58);
      ctx.fillStyle = 'rgba(245, 195, 138, 0.16)';
      ctx.fillRect(glowX - 36, 150, 72, 42);
    }

    // Low realistic stratus cloud bands
    const cloudOffset = Math.round(cameraWorldX * 0.65 + elapsedSec * (isRain ? 7 : 2.2));
    const clouds = [
      { x: 48, y: 42, w: 120, h: 12 },
      { x: 245, y: 66, w: 148, h: 14 },
      { x: 465, y: 34, w: 132, h: 11 },
      { x: 675, y: 74, w: 112, h: 12 },
    ];
    for (const c of clouds) {
      const cx = ((((c.x - cloudOffset) % 880) + 880) % 880) - 120;
      ctx.fillStyle = isRain ? '#0f172a' : isNight ? '#162040' : '#2a3448';
      ctx.fillRect(cx, c.y, c.w, c.h);
      ctx.fillStyle = isRain ? '#1a2744' : isNight ? '#213059' : '#404c63';
      ctx.fillRect(cx + 12, c.y + 2, c.w - 24, 3);
      ctx.fillStyle = isRain ? '#141f38' : isNight ? '#1b284d' : '#57586b';
      ctx.fillRect(cx + 20, c.y + c.h - 2, c.w - 38, 2);
    }
  }

  private drawCitySkyline(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    elapsedSec: number,
    isNight: boolean
  ): void {
    const horizonY = 192;
    const parallaxPx = Math.round(cameraWorldX * 3.0);
    const tileW = 384;
    const startTile = Math.floor(parallaxPx / tileW) - 1;

    const buildings = [
      { x: 6, w: 34, h: 62 },
      { x: 44, w: 26, h: 38 },
      { x: 74, w: 44, h: 86 },
      { x: 122, w: 28, h: 48 },
      { x: 156, w: 50, h: 72 },
      { x: 214, w: 32, h: 42 },
      { x: 252, w: 42, h: 92 },
      { x: 300, w: 36, h: 56 },
      { x: 342, w: 36, h: 66 },
    ];

    for (let t = startTile; t <= startTile + 3; t++) {
      const baseX = t * tileW - parallaxPx;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const bx = baseX + b.x;
        const by = horizonY - b.h;
        if (bx + b.w < -16 || bx > BASE_W + 16) continue;

        ctx.fillStyle = isNight
          ? i % 2 === 0
            ? '#0a0f1f'
            : '#10182e'
          : i % 2 === 0
            ? '#2b3547'
            : '#374257';
        ctx.fillRect(bx, by, b.w, b.h);

        // Subtle side rim light
        ctx.fillStyle = isNight ? '#1a2545' : '#4f5d75';
        ctx.fillRect(bx + b.w - 3, by, 3, b.h);
        // Roof parapet ledge
        ctx.fillStyle = isNight ? '#16203b' : '#475569';
        ctx.fillRect(bx - 1, by, b.w + 2, 2);

        // Crisp 32-bit office windows
        for (let wy = by + 7; wy < horizonY - 8; wy += 8) {
          for (let wx = bx + 5; wx < bx + b.w - 6; wx += 7) {
            if ((wx + wy + i) % (isNight ? 2 : 5) === 0) {
              ctx.fillStyle = isNight
                ? (wx + i) % 3 === 0
                  ? '#38bdf8'
                  : '#f59e0b'
                : '#94a3b8';
              ctx.fillRect(wx, wy, 3, 2);
            }
          }
        }

        if (b.h >= 80) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(bx + Math.floor(b.w / 2), by - 14, 2, 14);
          if (Math.floor(elapsedSec * 2 + i) % 2 === 0) {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(bx + Math.floor(b.w / 2) - 1, by - 16, 4, 3);
          }
        }
      }
    }
  }

  private drawGrandstandsAndLights(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    isNight: boolean
  ): void {
    const parallaxPx = Math.round(cameraWorldX * 13.6);
    const segmentW = 256;
    const startSeg = Math.floor(parallaxPx / segmentW) - 1;

    ctx.fillStyle = isNight ? '#090d18' : '#192231';
    ctx.fillRect(0, 189, BASE_W, 35);

    for (let s = startSeg; s <= startSeg + 4; s++) {
      const sx = s * segmentW - parallaxPx;
      if (sx + segmentW < -32 || sx > BASE_W + 32) continue;

      const poleX = sx + 20;
      // Steel floodlight mast
      ctx.fillStyle = isNight ? '#1e293b' : '#3f4c61';
      ctx.fillRect(poleX, 98, 6, 126);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(poleX + 1, 98, 2, 126);

      // Light bank housing
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(poleX - 12, 88, 30, 12);
      ctx.fillStyle = isNight ? '#ffffff' : '#fef3c7';
      ctx.fillRect(poleX - 9, 91, 6, 6);
      ctx.fillRect(poleX, 91, 6, 6);
      ctx.fillRect(poleX + 9, 91, 6, 6);

      if (isNight) {
        // Dramatic stadium spotlight beam
        ctx.fillStyle = 'rgba(224, 242, 254, 0.07)';
        ctx.beginPath();
        ctx.moveTo(poleX - 10, 100);
        ctx.lineTo(poleX + 16, 100);
        ctx.lineTo(poleX + 84, 262);
        ctx.lineTo(poleX - 78, 262);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(254, 249, 195, 0.2)';
        ctx.fillRect(poleX - 18, 84, 42, 20);
      }

      // Grandstands
      const gx = sx + 48;
      const gw = 190;
      ctx.fillStyle = isNight ? '#111827' : '#2b3547';
      ctx.fillRect(gx - 4, 156, gw + 8, 8);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(gx - 4, 163, gw + 8, 3);
      ctx.fillStyle = '#475569';
      ctx.fillRect(gx + 3, 166, 5, 58);
      ctx.fillRect(gx + gw - 8, 166, 5, 58);
      ctx.fillStyle = isNight ? '#0b0f19' : '#182030';
      ctx.fillRect(gx + 8, 166, gw - 16, 58);

      const crowdColors = ['#cbd5e1', '#dc2626', '#38bdf8', '#d97706', '#94a3b8'];
      for (let row = 0; row < 5; row++) {
        const ry = 174 + row * 10;
        ctx.fillStyle = isNight ? '#1a2232' : '#2d3748';
        ctx.fillRect(gx + 8, ry + 5, gw - 16, 3);
        for (let cx = gx + 12; cx < gx + gw - 16; cx += 8) {
          if ((cx + row * 7 + s) % 3 !== 0) {
            ctx.fillStyle = crowdColors[(cx + row + Math.abs(s)) % crowdColors.length];
            ctx.fillRect(cx, ry, 3, 5);
          }
        }
      }
    }
  }

  private drawBarrierAndMarkers(
    ctx: CanvasRenderingContext2D,
    worldToScreenX: (m: number) => number,
    cameraWorldX: number,
    effectivePpm: number,
    raceDistanceM: number,
    isNight: boolean
  ): void {
    const barrierY = 224;
    const barrierH = 29;

    ctx.fillStyle = isNight ? '#333d4f' : '#5b687d';
    ctx.fillRect(0, barrierY, BASE_W, 5);
    ctx.fillStyle = isNight ? '#222936' : '#404b5e';
    ctx.fillRect(0, barrierY + 5, BASE_W, 18);
    ctx.fillStyle = isNight ? '#141923' : '#2c3445';
    ctx.fillRect(0, barrierY + 23, BASE_W, 6);

    const stripeShift = Math.floor(cameraWorldX * effectivePpm);
    const blockW = 38;
    for (let x = -blockW; x < BASE_W + blockW; x += blockW) {
      const worldIndex = Math.floor((x + stripeShift) / blockW);
      const drawX = x - (((stripeShift % blockW) + blockW) % blockW);
      ctx.fillStyle = worldIndex % 2 === 0 ? '#b91c1c' : isNight ? '#94a3b8' : '#cbd5e1';
      ctx.fillRect(drawX, barrierY + 8, blockW, 5);
      ctx.fillStyle = '#151a24';
      ctx.fillRect(drawX, barrierY, 2, barrierH);
    }

    // Multi-distance marker boards (402m, 804m, 1609m)
    const stepM = raceDistanceM >= 1500 ? 400 : raceDistanceM >= 750 ? 200 : 100;
    const markers: Array<{ distM: number; label: string; highlight: boolean }> = [
      { distM: 0, label: 'BAŞLA', highlight: false },
    ];
    for (let d = stepM; d < raceDistanceM - 40; d += stepM) {
      markers.push({ distM: d, label: `${d}m`, highlight: false });
    }
    markers.push({
      distM: raceDistanceM,
      label: `${raceDistanceM}m BİTİŞ`,
      highlight: true,
    });

    for (const m of markers) {
      const sx = worldToScreenX(m.distM);
      if (sx < -108 || sx > BASE_W + 108) continue;

      const boardW = m.highlight ? 96 : 58;
      const boardX = sx - Math.floor(boardW / 2);
      const boardY = barrierY - 30;

      ctx.fillStyle = '#64748b';
      ctx.fillRect(sx - 2, barrierY - 10, 4, 16);

      ctx.fillStyle = m.highlight ? '#f59e0b' : '#cbd5e1';
      ctx.fillRect(boardX, boardY, boardW, 21);
      ctx.fillStyle = m.highlight ? '#111827' : '#0f172a';
      ctx.fillRect(boardX + 2, boardY + 2, boardW - 4, 17);

      ctx.fillStyle = m.highlight ? '#fde047' : '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.label, sx, boardY + 11);
    }
  }

  private drawAsphaltStrip(
    ctx: CanvasRenderingContext2D,
    worldToScreenX: (m: number) => number,
    cameraWorldX: number,
    effectivePpm: number,
    raceDistanceM: number,
    isNight: boolean,
    isRain: boolean,
    elapsedSec: number
  ): void {
    // Background lane (Rival)
    ctx.fillStyle = isRain ? '#131925' : isNight ? '#191f2b' : '#2a313e';
    ctx.fillRect(0, 253, BASE_W, 69);

    // Rubber launch groove (Rival)
    ctx.fillStyle = isRain ? '#0e131d' : isNight ? '#131721' : '#212732';
    ctx.fillRect(0, 298, BASE_W, 18);

    // Center divider strip
    ctx.fillStyle = '#131721';
    ctx.fillRect(0, 322, BASE_W, 8);

    // Foreground lane (Player)
    ctx.fillStyle = isRain ? '#161d2b' : isNight ? '#1e2533' : '#303847';
    ctx.fillRect(0, 330, BASE_W, 90);

    // Rubber launch groove (Player)
    ctx.fillStyle = isRain ? '#101621' : isNight ? '#171d29' : '#262d3a';
    ctx.fillRect(0, 380, BASE_W, 22);

    // Bottom concrete curb
    ctx.fillStyle = isNight ? '#2a3242' : '#4a5568';
    ctx.fillRect(0, 420, BASE_W, 3);
    ctx.fillStyle = '#11151f';
    ctx.fillRect(0, 423, BASE_W, 9);

    const scrollPx = Math.floor(cameraWorldX * effectivePpm);

    // Wet asphalt shimmer reflections in Rainy Night
    if (isRain) {
      const reflPeriod = 102;
      const reflOffset = ((scrollPx % reflPeriod) + reflPeriod) % reflPeriod;
      for (let x = -reflPeriod; x < BASE_W + reflPeriod; x += reflPeriod) {
        const rx = x - reflOffset;
        const shimmer = Math.sin(elapsedSec * 7 + rx * 0.08) > 0 ? 0.12 : 0.06;
        ctx.fillStyle = `rgba(147, 197, 253, ${shimmer.toFixed(2)})`;
        ctx.fillRect(rx + 12, 266, 36, 3);
        ctx.fillRect(rx + 44, 342, 44, 3);
        ctx.fillRect(rx + 20, 396, 38, 3);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.07)';
        ctx.fillRect(rx + 64, 285, 22, 4);
        ctx.fillRect(rx + 72, 364, 26, 4);
      }
    }

    // Scrolling dashed yellow centerline
    const dashPeriod = 58;
    const dashOffset = ((scrollPx % dashPeriod) + dashPeriod) % dashPeriod;
    ctx.fillStyle = isNight ? '#ca8a04' : '#eab308';
    for (let x = -dashPeriod; x < BASE_W + dashPeriod; x += dashPeriod) {
      ctx.fillRect(x - dashOffset, 325, 28, 3);
    }

    // Fine asphalt grain streaks
    const grainPeriod = 76;
    const grainOffset = ((scrollPx % grainPeriod) + grainPeriod) % grainPeriod;
    for (let x = -grainPeriod; x < BASE_W + grainPeriod; x += grainPeriod) {
      const gx = x - grainOffset;
      ctx.fillStyle = isNight ? '#263042' : '#3a4456';
      ctx.fillRect(gx + 10, 275, 11, 2);
      ctx.fillRect(gx + 38, 348, 16, 2);
      ctx.fillRect(gx + 58, 371, 10, 2);
      ctx.fillRect(gx + 22, 408, 12, 1);
    }

    // Start line staging beam & burnout pad
    const startX = worldToScreenX(0) + Math.round(48 * this.currentZoom);
    if (startX > -192 && startX < BASE_W + 192) {
      ctx.fillStyle = 'rgba(10, 15, 28, 0.45)';
      ctx.fillRect(startX - 154, 260, 116, 58);
      ctx.fillRect(startX - 154, 336, 116, 76);

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(startX, 253, 5, 167);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(startX - 8, 253, 3, 167);
    }

    // Checkered Finish Line painted at raceDistanceM
    const finishX = worldToScreenX(raceDistanceM);
    if (finishX > -48 && finishX < BASE_W + 48) {
      const sq = 6;
      for (let row = 0; row < 28; row++) {
        for (let col = 0; col < 3; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
          ctx.fillRect(finishX + col * sq, 253 + row * sq, sq, sq);
        }
      }
    }
  }

  private drawChristmasTree(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    treeState: ChristmasTreeState,
    zoom: number
  ): void {
    if (screenX < -64 || screenX > BASE_W + 64) return;

    const baseY = 326;
    const postH = Math.round(118 * zoom);
    const topY = baseY - postH;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(screenX - 6, topY, 13, postH);
    ctx.fillStyle = '#334155';
    ctx.fillRect(screenX - 5, topY + 2, 11, postH - 4);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(screenX - 3, topY + 2, 3, postH - 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(screenX - 11, baseY - 5, 23, 6);

    const stagedLit = treeState !== 'off';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(screenX - 13, topY - 6, 27, 11);
    ctx.fillStyle = stagedLit ? '#e0f2fe' : '#1e293b';
    ctx.fillRect(screenX - 10, topY - 3, 7, 5);
    ctx.fillRect(screenX + 4, topY - 3, 7, 5);

    const drawBulb = (
      by: number,
      lit: boolean,
      onColor: string,
      offColor: string,
      haloRgba: string
    ) => {
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(screenX - 11, by - 2, 23, 11);
      if (lit) {
        ctx.fillStyle = haloRgba;
        ctx.fillRect(screenX - 16, by - 5, 33, 17);
      }
      ctx.fillStyle = lit ? onColor : offColor;
      ctx.fillRect(screenX - 8, by, 6, 7);
      ctx.fillRect(screenX + 3, by, 6, 7);
      if (lit) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(screenX - 6, by + 2, 3, 3);
        ctx.fillRect(screenX + 5, by + 2, 3, 3);
      }
    };

    const amber1 =
      treeState === 'amber1' || treeState === 'amber2' || treeState === 'amber3';
    const amber2 = treeState === 'amber2' || treeState === 'amber3';
    const amber3 = treeState === 'amber3';
    const green = treeState === 'green';
    const foul = treeState === 'foul';

    drawBulb(topY + 13, amber1, '#fbbf24', '#422006', 'rgba(251, 191, 36, 0.35)');
    drawBulb(topY + 30, amber2, '#fbbf24', '#422006', 'rgba(251, 191, 36, 0.35)');
    drawBulb(topY + 47, amber3, '#fbbf24', '#422006', 'rgba(251, 191, 36, 0.35)');
    drawBulb(topY + 67, green, '#22c55e', '#052e16', 'rgba(34, 197, 94, 0.45)');
    drawBulb(topY + 86, foul, '#ef4444', '#450a0a', 'rgba(239, 68, 68, 0.45)');
  }

  private drawFinishGantry(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    raceDistanceM: number,
    zoom: number
  ): void {
    if (screenX < -104 || screenX > BASE_W + 104) return;

    const topY = Math.round(172 + (1 - zoom) * 26);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(screenX - 5, topY, 11, 90);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(screenX - 3, topY, 3, 90);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(screenX - 48, topY - 19, 96, 26);
    for (let i = 0; i < 15; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(screenX - 45 + i * 6, topY - 16, 6, 5);
    }
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`BİTİŞ ${raceDistanceM}m`, screenX, topY - 3);
  }

  private drawRivalLaneEffectsAndCar(
    ctx: CanvasRenderingContext2D,
    frame: DragStripRenderFrame,
    worldToScreenX: (m: number) => number,
    zoom: number,
    forceHeadlights: boolean
  ): void {
    const scale = RIVAL_BASE_SCALE * zoom;
    const carCenterX = worldToScreenX(frame.rivalState.distanceM);
    const drawX = Math.round(carCenterX - (PixelArtCarRenderer.SPRITE_WIDTH * scale) / 2);
    const drawY = Math.round(RIVAL_GROUND_Y - PixelArtCarRenderer.GROUND_Y * scale);

    this.drawParticlesForLane(ctx, 'rival', worldToScreenX);

    if (drawX + PixelArtCarRenderer.SPRITE_WIDTH * scale > -32 && drawX < BASE_W + 32) {
      const idleBounce =
        frame.rivalState.revLimiterActive || frame.rivalState.wheelSlip > 0.2
          ? Math.sin(frame.elapsedSec * 45) * 0.6
          : 0;

      const visual = forceHeadlights
        ? { ...frame.rivalCar.visual, headlightsOn: true }
        : frame.rivalCar.visual;

      this.carRenderer.renderTo(
        ctx,
        drawX,
        drawY,
        {
          visual,
          bodyStyle: frame.rivalCar.bodyStyle,
          upgrades: frame.rivalUpgrades,
          liveryPixels: frame.rivalCar.liveryPixels,
          wheelAngleRad: frame.rivalState.wheelAngleRad,
          wheelSpinSpeed:
            (frame.rivalState.speedMs / Math.max(0.24, frame.rivalCar.wheelRadiusM)) *
              (1 + frame.rivalState.wheelSlip * 0.75) +
            frame.rivalState.wheelSlip * 12,
          idleBouncePx: idleBounce,
          elapsedSec: frame.elapsedSec,
        },
        scale
      );

      if (visual.headlightsOn) {
        const rivalBp =
          CAR_BLUEPRINTS[frame.rivalCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
        const rivalGlowParams = {
          carCenterX,
          groundY: RIVAL_GROUND_Y,
          scale,
          bp: rivalBp,
          rideHeightPx: frame.rivalCar.visual.rideHeightPx,
          idleBouncePx: idleBounce,
          isBraking: frame.rivalState.finished,
          elapsedSec: frame.elapsedSec,
        };
        drawHeadlightLensBloom(ctx, rivalGlowParams);
        drawTaillightLensGlow(ctx, rivalGlowParams);
      }

      if (frame.rivalState.nosActive) {
        this.drawNosBlueFlameCone(
          ctx,
          drawX,
          drawY,
          frame.rivalCar.visual.rideHeightPx,
          scale,
          frame.rivalUpgrades.hasTitaniumExhaust
        );
      } else if (frame.rivalState.backfireTimerSec > 0) {
        this.drawAttachedBackfireCone(
          ctx,
          drawX,
          drawY,
          frame.rivalCar.visual.rideHeightPx,
          scale,
          frame.rivalState.backfireTimerSec,
          frame.rivalUpgrades.hasTitaniumExhaust
        );
      }
    }
  }

  private drawPlayerLaneEffectsAndCar(
    ctx: CanvasRenderingContext2D,
    frame: DragStripRenderFrame,
    worldToScreenX: (m: number) => number,
    zoom: number,
    forceHeadlights: boolean
  ): void {
    const scale = PLAYER_BASE_SCALE * zoom;
    const carCenterX = worldToScreenX(frame.playerState.distanceM);
    const drawX = Math.round(carCenterX - (PixelArtCarRenderer.SPRITE_WIDTH * scale) / 2);
    const drawY = Math.round(PLAYER_GROUND_Y - PixelArtCarRenderer.GROUND_Y * scale);

    this.drawParticlesForLane(ctx, 'player', worldToScreenX);

    const launchSquat =
      frame.playerState.wheelSlip > 0.15 ||
      frame.playerState.revLimiterActive ||
      frame.playerState.nosActive
        ? Math.sin(frame.elapsedSec * 52) * 0.7
        : 0;

    const visual = forceHeadlights
      ? { ...frame.playerCar.visual, headlightsOn: true }
      : frame.playerCar.visual;

    this.carRenderer.renderTo(
      ctx,
      drawX,
      drawY,
      {
        visual,
        bodyStyle: frame.playerCar.bodyStyle,
        upgrades: frame.playerUpgrades,
        liveryPixels: frame.playerCar.liveryPixels,
        wheelAngleRad: frame.playerState.wheelAngleRad,
        wheelSpinSpeed:
          (frame.playerState.speedMs / Math.max(0.24, frame.playerCar.wheelRadiusM)) *
            (1 + frame.playerState.wheelSlip * 0.75) +
          frame.playerState.wheelSlip * 12,
        idleBouncePx: launchSquat,
        elapsedSec: frame.elapsedSec,
      },
      scale
    );

    if (visual.headlightsOn) {
      const playerBp =
        CAR_BLUEPRINTS[frame.playerCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
      const playerGlowParams = {
        carCenterX,
        groundY: PLAYER_GROUND_Y,
        scale,
        bp: playerBp,
        rideHeightPx: frame.playerCar.visual.rideHeightPx,
        idleBouncePx: launchSquat,
        isBraking: frame.playerState.finished,
        elapsedSec: frame.elapsedSec,
      };
      drawHeadlightLensBloom(ctx, playerGlowParams);
      drawTaillightLensGlow(ctx, playerGlowParams);
    }

    if (frame.playerState.nosActive) {
      this.drawNosBlueFlameCone(
        ctx,
        drawX,
        drawY,
        frame.playerCar.visual.rideHeightPx,
        scale,
        frame.playerUpgrades.hasTitaniumExhaust
      );
    } else if (frame.playerState.backfireTimerSec > 0) {
      this.drawAttachedBackfireCone(
        ctx,
        drawX,
        drawY,
        frame.playerCar.visual.rideHeightPx,
        scale,
        frame.playerState.backfireTimerSec,
        frame.playerUpgrades.hasTitaniumExhaust
      );
    }
  }

  private drawNosBlueFlameCone(
    ctx: CanvasRenderingContext2D,
    carDrawX: number,
    carDrawY: number,
    rideHeightPx: number,
    scale: number,
    hasTitaniumExhaust: boolean
  ): void {
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const tipX = Math.round(
      carDrawX +
        (hasTitaniumExhaust
          ? PixelArtCarRenderer.EXHAUST_TIP_X - 12
          : PixelArtCarRenderer.EXHAUST_TIP_X) *
          scale
    );
    const tipY = Math.round(carDrawY + PixelArtCarRenderer.EXHAUST_TIP_Y * scale + shiftY);
    const len = Math.max(16, Math.round((24 + Math.random() * 14) * scale * 3));

    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(tipX - len, tipY - 5, len, 10);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(tipX - Math.round(len * 0.85), tipY - 3, Math.round(len * 0.85), 7);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(tipX - Math.round(len * 0.65), tipY - 2, Math.round(len * 0.65), 4);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(tipX - Math.round(len * 0.35), tipY - 1, Math.round(len * 0.35), 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipX - 7, tipY - 1, 7, 3);
  }

  private drawAttachedBackfireCone(
    ctx: CanvasRenderingContext2D,
    carDrawX: number,
    carDrawY: number,
    rideHeightPx: number,
    scale: number,
    timerSec: number,
    hasTitaniumExhaust = false
  ): void {
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const tipX = Math.round(
      carDrawX +
        (hasTitaniumExhaust
          ? PixelArtCarRenderer.EXHAUST_TIP_X - 12
          : PixelArtCarRenderer.EXHAUST_TIP_X) *
          scale
    );
    const tipY = Math.round(carDrawY + PixelArtCarRenderer.EXHAUST_TIP_Y * scale + shiftY);
    const intensity = Math.min(1, timerSec / 0.22);
    const bonusLen = hasTitaniumExhaust ? 6 : 0;
    const len = Math.max(
      8,
      Math.round((13 + bonusLen + Math.random() * 8) * intensity * scale * 3)
    );

    ctx.fillStyle = '#ea580c';
    ctx.fillRect(tipX - len, tipY - 4, len, 9);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(tipX - Math.round(len * 0.8), tipY - 5, Math.round(len * 0.8), 11);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(tipX - Math.round(len * 0.55), tipY - 2, Math.round(len * 0.55), 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(tipX - Math.round(len * 0.35), tipY - 1, Math.round(len * 0.35), 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipX - 5, tipY - 1, 5, 3);
  }

  private drawParticlesForLane(
    ctx: CanvasRenderingContext2D,
    lane: 'player' | 'rival',
    worldToScreenX: (m: number) => number
  ): void {
    for (const p of this.smokeParticles) {
      if (p.lane !== lane) continue;
      const sx = worldToScreenX(p.worldX);
      if (sx < -36 || sx > BASE_W + 36) continue;

      const t = p.age / p.maxAge;
      const sz = Math.max(3, Math.round(p.size));
      if (p.isWaterSpray) {
        const alpha = Math.max(0, (1 - t) * 0.55);
        ctx.fillStyle = `rgba(186, 230, 253, ${alpha.toFixed(2)})`;
        ctx.fillRect(
          Math.round(sx - sz / 2),
          Math.round(p.screenY - sz / 2),
          sz,
          Math.max(2, sz - 1)
        );
      } else if (p.blackSmokeDensity && p.blackSmokeDensity > 0) {
        const d = p.blackSmokeDensity;
        const fade = Math.max(0, (1 - t) * (1 - t * 0.3));
        const outerR = Math.max(4, p.size * 0.85);
        const outerAlpha = Math.min(0.84, fade * (0.36 + d * 0.44));
        const coreAlpha = Math.min(0.92, fade * (0.3 + d * 0.55));
        ctx.fillStyle = `rgba(26, 30, 38, ${outerAlpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, p.screenY, outerR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(8, 10, 14, ${coreAlpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, p.screenY, outerR * 0.58, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const alpha = Math.max(0, (1 - t) * 0.7);
        const shade =
          t < 0.25 ? '241, 245, 249' : t < 0.6 ? '203, 213, 225' : '148, 163, 184';
        ctx.fillStyle = `rgba(${shade}, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(sx - sz / 2), Math.round(p.screenY - sz / 2), sz, sz);
      }
    }

    for (const f of this.flameParticles) {
      if (f.lane !== lane) continue;
      const sx = worldToScreenX(f.worldX);
      const t = f.age / f.maxAge;
      ctx.fillStyle = t < 0.35 ? '#38bdf8' : t < 0.7 ? '#fb923c' : '#ef4444';
      ctx.fillRect(Math.round(sx), Math.round(f.screenY), 4, 3);
    }
  }

  private drawPixelRain(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number,
    playerSpeedMs: number
  ): void {
    const slantDx = -6 - Math.min(12, Math.round(playerSpeedMs * 0.34));
    const speedY = 360;
    const speedX = 176 + playerSpeedMs * 13;

    for (let i = 0; i < 96; i++) {
      const seedX = (i * 107 + 23) % (BASE_W + 120);
      const seedY = (i * 67 + 17) % (BASE_H + 60);
      const rx =
        ((((seedX - elapsedSec * speedX) % (BASE_W + 120)) + (BASE_W + 120)) %
          (BASE_W + 120)) -
        60;
      const ry = ((seedY + elapsedSec * speedY) % (BASE_H + 30)) - 15;

      ctx.fillStyle = i % 3 === 0 ? 'rgba(186, 230, 253, 0.52)' : 'rgba(147, 197, 253, 0.32)';
      const steps = 4;
      for (let s = 0; s < steps; s++) {
        ctx.fillRect(
          Math.round(rx + (slantDx * s) / steps),
          Math.round(ry + s * 3),
          1,
          3
        );
      }
    }
  }

  private drawHighSpeedStreaks(
    ctx: CanvasRenderingContext2D,
    speedKmh: number,
    elapsedSec: number
  ): void {
    const intensity = Math.min(1, (speedKmh - 110) / 70);
    ctx.fillStyle = `rgba(226, 232, 240, ${(0.08 + intensity * 0.14).toFixed(2)})`;
    for (let i = 0; i < 10; i++) {
      const y = 38 + ((i * 39) % 336);
      const x =
        BASE_W -
        ((((elapsedSec * (830 + i * 110) + i * 145) % (BASE_W + 140)) +
          (BASE_W + 140)) %
          (BASE_W + 140));
      ctx.fillRect(Math.round(x), y, 26 + (i % 3) * 16, 1);
    }
  }
}
