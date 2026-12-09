import { getEcuTuneSpec } from '../data/ecuTunes';
import {
  BRIDGE_JOINT_SPACING_M,
  HIGHWAY_LANE_GROUND_Y,
  HIGHWAY_PIXELS_PER_METER,
  lerpHighwayLaneScale,
  lerpHighwayLaneY,
  type TrafficCarEntity,
} from '../engine/HighwayPhysics';
import { CAR_BLUEPRINTS, type CarBlueprint } from './carBlueprints';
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
  VehicleTelemetryState,
} from '../types/game';

export type { TrafficCarEntity } from '../engine/HighwayPhysics';

interface HighwaySmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  maxAge: number;
  density: number;
}

export interface HighwayFloatingPopup {
  id: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface GuardrailSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
}

export interface HighwayRenderFrame {
  playerCar: Car;
  playerUpgrades: CarVisualUpgrades;
  playerState: VehicleTelemetryState;
  /** Dynamic speed look-ahead screen anchor X (shifted left at higher speeds) */
  playerAnchorX: number;
  /** Continuous lateral position across the 3-lane highway (-0.18..2.18) */
  playerLateralY: number;
  /** Subtle heading tilt angle in radians (±3°..±4°) proportional to lateralVelocity */
  playerTiltRad: number;
  /** Wheel-locked chassis squat/dive pitch in radians */
  playerPitchRad: number;
  /** True while braking pedal is actively depressed */
  playerIsBraking: boolean;
  /** High-speed chassis micro-vibration + bridge joint suspension hop (px) */
  playerVibrationY: number;
  /** Subtle near-miss Doppler camera shake X/Y (scene units) */
  screenShakeX: number;
  screenShakeY: number;
  /** Active turn signal side while steering */
  turnSignal: 'up' | 'down' | null;
  /** Aerodynamic slipstream intensity (0..1) and lead vehicle coordinates */
  slipstreamFactor: number;
  slipstreamLeadDistanceM: number | null;
  slipstreamLeadLane: number | null;
  /** Orange guardrail scrape sparks when brushing top/bottom barriers */
  sparks: GuardrailSpark[];
  /** Invulnerability blink timer after traffic collision */
  collisionBlinkSec: number;
  /** Headlight flash timer when flashing high beams (Selektör) */
  headlightFlashSec: number;
  traffic: TrafficCarEntity[];
  rivalCar: Car | null;
  rivalUpgrades: CarVisualUpgrades | null;
  rivalState: VehicleTelemetryState | null;
  rivalVisualLane: number;
  /** World distance of 400m rolling sprint finish line, or null when cruising */
  rollFinishDistanceM: number | null;
  rollCountdownLabel: string | null;
  popups: HighwayFloatingPopup[];
  elapsedSec: number;
}

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const BASE_W = 768;
const SCENE_SCALE = LOGICAL_WIDTH / BASE_W; // exact 5/3 HD scale
const PIXELS_PER_METER = HIGHWAY_PIXELS_PER_METER;
const LANE_GROUND_Y = HIGHWAY_LANE_GROUND_Y;

const STOCK_TRAFFIC_UPGRADES: CarVisualUpgrades = {
  intercoolerSize: 'none',
  hasTitaniumExhaust: false,
  exhaustLevel: 0,
  hasCarbonHood: false,
  hasCarbonWing: false,
};

/**
 * 768x432 crisp 32-bit pixel-art Midnight Expressway Renderer
 * (Wangan Midnight / Tokyo Xtreme Racer atmosphere):
 * - Multi-layer parallax night sky, illuminated suspension bridge, lit city skyline & viaduct piers
 * - Concrete Jersey barriers on both sides, overhead steel gantries with Turkish directional signs
 *   (KADIKÖY / BOĞAZ KÖPRÜSÜ, OTOBAN ÇIKIŞI), sodium streetlights & warm pavement reflections
 * - Continuous analog car steering tilt, blinking turn signals, guardrail scrape sparks,
 *   taillight glow trails, and right-edge approaching traffic `!` warning indicators
 */
export class HighwayRenderer {
  public static readonly LOGICAL_WIDTH = LOGICAL_WIDTH;
  public static readonly LOGICAL_HEIGHT = LOGICAL_HEIGHT;

  private readonly carRenderer: PixelArtCarRenderer;
  private readonly exhaustSmoke: HighwaySmokePuff[] = [];
  private lastElapsedSec = 0;
  private smokeSpawnAccumSec = 0;

  constructor() {
    this.carRenderer = new PixelArtCarRenderer();
  }

  public render(ctx: CanvasRenderingContext2D, frame: HighwayRenderFrame): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(SCENE_SCALE, SCENE_SCALE);
    if (
      Math.abs(frame.screenShakeX) > 0.05 ||
      Math.abs(frame.screenShakeY) > 0.05
    ) {
      ctx.translate(frame.screenShakeX, frame.screenShakeY);
    }

    const cameraWorldX = frame.playerState.distanceM;
    const playerAnchorX = frame.playerAnchorX;
    const worldToScreenX = (worldM: number): number =>
      Math.round(playerAnchorX + (worldM - cameraWorldX) * PIXELS_PER_METER);

    // 1. Deep Midnight Sky, Stars, Illuminated Suspension Bridge & City Skyline
    this.drawSkyBridgeAndSkyline(ctx, cameraWorldX, frame.elapsedSec);

    // 2. Elevated Viaduct Concrete Pillars (mid-ground parallax)
    this.drawViaductPillars(ctx, cameraWorldX);

    // 3. Upper Concrete Jersey Barrier, Tall Sodium Streetlights & Overhead Turkish Gantries
    this.drawUpperExpresswayArchitecture(ctx, cameraWorldX);

    // 4. 3-Lane Fine-Grained Asphalt, Bridge Expansion Joints, Reflections & 400m Roll Finish
    this.drawThreeLaneHighway(
      ctx,
      cameraWorldX,
      worldToScreenX,
      frame.rollFinishDistanceM
    );

    // 5. Strict Depth-Sorted Vehicles (Y ascending: upper lanes sit behind lower lanes)
    type DrawItem = { y: number; draw: () => void };
    const drawQueue: DrawItem[] = [];

    for (const tc of frame.traffic) {
      const sx = worldToScreenX(tc.distanceM);
      if (sx < -260 || sx > BASE_W + 260) continue;
      const gy = lerpHighwayLaneY(tc.visualLane);
      const sc = lerpHighwayLaneScale(tc.visualLane);
      drawQueue.push({
        y: gy,
        draw: () =>
          this.drawTrafficVehicle(ctx, sx, gy, sc, tc, frame.elapsedSec),
      });
    }

    if (frame.rivalCar && frame.rivalState && frame.rivalUpgrades) {
      const rCar = frame.rivalCar;
      const rState = frame.rivalState;
      const rUpgrades = frame.rivalUpgrades;
      const sx = worldToScreenX(rState.distanceM);
      if (sx > -300 && sx < BASE_W + 300) {
        const gy = lerpHighwayLaneY(frame.rivalVisualLane);
        const sc = lerpHighwayLaneScale(frame.rivalVisualLane);
        const rBp =
          CAR_BLUEPRINTS[rCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
        drawQueue.push({
          y: gy,
          draw: () => {
            const rivalLightParams = {
              carCenterX: sx,
              groundY: gy,
              scale: sc,
              bp: rBp,
              rideHeightPx: rCar.visual.rideHeightPx,
              speedMs: rState.speedMs,
              isHighBeam: false,
              elapsedSec: frame.elapsedSec,
            };
            drawHeadlightBeamAndRoadWash(ctx, rivalLightParams);
            drawTaillightRoadAndMist(ctx, rivalLightParams);
            const dx = Math.round(
              sx - (PixelArtCarRenderer.SPRITE_WIDTH * sc) / 2
            );
            const dy = Math.round(gy - PixelArtCarRenderer.GROUND_Y * sc);
            this.carRenderer.renderTo(
              ctx,
              dx,
              dy,
              {
                visual: { ...rCar.visual, headlightsOn: true },
                bodyStyle: rCar.bodyStyle,
                upgrades: rUpgrades,
                liveryPixels: rCar.liveryPixels,
                wheelAngleRad: rState.wheelAngleRad,
                wheelSpinSpeed:
                  (rState.speedMs / Math.max(0.24, rCar.wheelRadiusM)) *
                    (1 + rState.wheelSlip * 0.75) +
                  rState.wheelSlip * 12,
                elapsedSec: frame.elapsedSec,
              },
              sc
            );
            drawHeadlightLensBloom(ctx, rivalLightParams);
            drawTaillightLensGlow(ctx, rivalLightParams);
            // Crisp cyan rival chevron indicator
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(sx - 5, dy + 10, 10, 3);
            ctx.fillRect(sx - 2, dy + 13, 4, 3);
          },
        });
      }
    }

    // Player Car with continuous analog lateral Y, heading tilt, squat/dive & turn signals
    const playerGy = lerpHighwayLaneY(frame.playerLateralY);
    const playerSc = lerpHighwayLaneScale(frame.playerLateralY);
    const playerBp =
      CAR_BLUEPRINTS[frame.playerCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];

    // Update & emit progressive black ECU exhaust smoke behind player car on highway
    const dt = Math.max(0, Math.min(0.05, frame.elapsedSec - this.lastElapsedSec));
    this.lastElapsedSec = frame.elapsedSec;
    for (let i = this.exhaustSmoke.length - 1; i >= 0; i--) {
      const p = this.exhaustSmoke[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.exhaustSmoke.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.radius += dt * (9 + p.density * 13);
    }

    const ecuSpec = getEcuTuneSpec(frame.playerCar.ecuTuneStage);
    if (
      ecuSpec.smokeIntensity > 0 &&
      (frame.playerState.rpm > 3100 || frame.playerState.nosActive)
    ) {
      const load = frame.playerState.nosActive
        ? 1.15
        : Math.max(0.35, Math.min(1, (frame.playerState.rpm - 2600) / 4200));
      this.smokeSpawnAccumSec += dt * (12 + ecuSpec.smokeIntensity * 24) * load;
      const pSpriteW = PixelArtCarRenderer.SPRITE_WIDTH * playerSc;
      const pDx = Math.round(playerAnchorX - pSpriteW / 2);
      const pDy = Math.round(playerGy - PixelArtCarRenderer.GROUND_Y * playerSc);
      const pRideShift = Math.round(
        PixelArtCarRenderer.getRideShiftY(frame.playerCar.visual.rideHeightPx) *
          playerSc
      );
      const tipX = pDx + playerBp.exhaustX * playerSc;
      const tipY = pDy + playerBp.exhaustY * playerSc + pRideShift;

      while (this.smokeSpawnAccumSec >= 1) {
        this.smokeSpawnAccumSec -= 1;
        this.exhaustSmoke.push({
          x: tipX - 3 - Math.random() * 4,
          y: tipY + (Math.random() - 0.5) * 3,
          vx: -(120 + frame.playerState.speedMs * 3.8 + ecuSpec.smokeIntensity * 55),
          vy: -4 - Math.random() * 10,
          radius: 4.5 + ecuSpec.smokeIntensity * 4.5 + Math.random() * 2.5,
          age: 0,
          maxAge: 0.36 + ecuSpec.smokeIntensity * 0.28 + Math.random() * 0.14,
          density: ecuSpec.smokeIntensity,
        });
      }
      if (this.exhaustSmoke.length > 70) {
        this.exhaustSmoke.splice(0, this.exhaustSmoke.length - 70);
      }
    } else {
      this.smokeSpawnAccumSec = 0;
    }

    drawQueue.push({
      y: playerGy,
      draw: () => {
        // Draw trailing dark/black ECU exhaust smoke behind the player car
        if (this.exhaustSmoke.length > 0) {
          ctx.save();
          for (const p of this.exhaustSmoke) {
            const t = Math.max(0, Math.min(1, p.age / p.maxAge));
            const fade = (1 - t) * (1 - t * 0.3);
            const outerAlpha = Math.min(0.82, fade * (0.35 + p.density * 0.44));
            const coreAlpha = Math.min(0.9, fade * (0.28 + p.density * 0.54));
            ctx.fillStyle = `rgba(24, 28, 36, ${outerAlpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(6, 8, 12, ${coreAlpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * 0.58, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        const flashing = frame.headlightFlashSec > 0;
        const revBounce =
          frame.playerState.nosActive || frame.playerState.revLimiterActive
            ? Math.sin(frame.elapsedSec * 48) * 0.45
            : 0;
        const playerIdleBounce = revBounce + frame.playerVibrationY;

        const blinkHide =
          frame.collisionBlinkSec > 0 && Math.floor(frame.elapsedSec * 18) % 2 === 0;
        if (blinkHide) return;

        const spriteW = PixelArtCarRenderer.SPRITE_WIDTH * playerSc;
        const dx = Math.round(playerAnchorX - spriteW / 2);
        const dy = Math.round(playerGy - PixelArtCarRenderer.GROUND_Y * playerSc);

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (Math.abs(frame.playerTiltRad) > 0.002) {
          ctx.translate(playerAnchorX, Math.round(playerGy - 26 * (playerSc * 3)));
          ctx.rotate(frame.playerTiltRad);
          ctx.translate(-playerAnchorX, -Math.round(playerGy - 26 * (playerSc * 3)));
        }

        const playerLampParams = {
          carCenterX: playerAnchorX,
          groundY: playerGy,
          scale: playerSc,
          bp: playerBp,
          rideHeightPx: frame.playerCar.visual.rideHeightPx,
          idleBouncePx: playerIdleBounce,
          pitchRad: frame.playerPitchRad,
          isHighBeam: flashing,
          isBraking: frame.playerIsBraking,
          speedMs: frame.playerState.speedMs,
          elapsedSec: frame.elapsedSec,
        };

        drawHeadlightBeamAndRoadWash(ctx, playerLampParams);
        drawTaillightRoadAndMist(ctx, playerLampParams);

        this.carRenderer.renderTo(
          ctx,
          dx,
          dy,
          {
            visual: { ...frame.playerCar.visual, headlightsOn: true },
            bodyStyle: frame.playerCar.bodyStyle,
            upgrades: frame.playerUpgrades,
            liveryPixels: frame.playerCar.liveryPixels,
            wheelAngleRad: frame.playerState.wheelAngleRad,
            wheelSpinSpeed:
              (frame.playerState.speedMs / Math.max(0.24, frame.playerCar.wheelRadiusM)) *
                (1 + frame.playerState.wheelSlip * 0.75) +
              frame.playerState.wheelSlip * 12,
            idleBouncePx: playerIdleBounce,
            chassisPitchRad: frame.playerPitchRad,
            elapsedSec: frame.elapsedSec,
          },
          playerSc
        );

        drawHeadlightLensBloom(ctx, playerLampParams);
        drawTaillightLensGlow(ctx, playerLampParams);

        // Warm sodium streetlight specular sweep gliding across roof & hood under lamp posts
        this.drawStreetlightCarSpecularSweep(
          ctx,
          cameraWorldX,
          playerAnchorX,
          dx,
          dy,
          playerSc,
          playerBp,
          frame.playerCar.visual.rideHeightPx
        );

        // Automatic blinking amber turn signals on the steering side
        if (
          frame.turnSignal &&
          Math.floor(frame.elapsedSec * 7.5) % 2 === 0
        ) {
          this.drawTurnSignals(
            ctx,
            dx,
            dy,
            playerSc,
            playerBp,
            frame.playerCar.visual.rideHeightPx,
            frame.turnSignal
          );
        }

        if (frame.playerState.nosActive) {
          this.drawExhaustFlame(
            ctx,
            dx,
            dy,
            playerBp,
            frame.playerCar.visual.rideHeightPx,
            playerSc,
            true
          );
        } else if (frame.playerState.backfireTimerSec > 0) {
          this.drawExhaustFlame(
            ctx,
            dx,
            dy,
            playerBp,
            frame.playerCar.visual.rideHeightPx,
            playerSc,
            false
          );
        }
        ctx.restore();
      },
    });

    drawQueue.sort((a, b) => a.y - b.y);
    for (const item of drawQueue) {
      item.draw();
    }

    // 5b. Aerodynamic Slipstream Wind Streaks (Hava Koridoru)
    if (
      frame.slipstreamFactor > 0.15 &&
      frame.slipstreamLeadDistanceM !== null &&
      frame.slipstreamLeadLane !== null
    ) {
      this.drawSlipstreamStreaks(
        ctx,
        playerAnchorX,
        playerGy,
        worldToScreenX(frame.slipstreamLeadDistanceM),
        lerpHighwayLaneY(frame.slipstreamLeadLane),
        frame.slipstreamFactor,
        frame.elapsedSec
      );
    }

    // 6. Foreground Bottom Concrete Jersey Barrier (overlaps bottom edge cleanly)
    this.drawBottomJerseyBarrier(ctx, cameraWorldX);

    // 7. Orange Guardrail Scrape Sparks
    for (const sp of frame.sparks) {
      const t = sp.age / sp.maxAge;
      const sx = Math.round(sp.x);
      const sy = Math.round(sp.y);
      ctx.fillStyle = t < 0.3 ? '#fef08a' : t < 0.7 ? '#f97316' : '#dc2626';
      ctx.fillRect(sx, sy, t < 0.4 ? 3 : 2, 2);
    }

    // 8. Approaching Traffic Edge Warning Indicators (`!`) scaled by Time-To-Impact
    this.drawApproachingTrafficIndicators(
      ctx,
      frame.traffic,
      frame.playerState.distanceM,
      frame.playerState.speedMs,
      worldToScreenX,
      frame.elapsedSec
    );

    // 9. Rolling Race 3-2-1 Countdown Overlay inside canvas
    if (frame.rollCountdownLabel) {
      ctx.fillStyle = 'rgba(5, 9, 18, 0.82)';
      ctx.fillRect(BASE_W / 2 - 118, 84, 236, 54);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(BASE_W / 2 - 118, 84, 236, 3);
      ctx.fillRect(BASE_W / 2 - 118, 135, 236, 3);
      ctx.fillStyle =
        frame.rollCountdownLabel === 'BAS!' ? '#4ade80' : '#fde047';
      ctx.font = 'bold 26px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frame.rollCountdownLabel, BASE_W / 2, 112);
    }

    // 10. Floating Near-Miss & Collision Popups (vertically staggered so concurrent popups never overlap)
    for (let idx = 0; idx < frame.popups.length; idx++) {
      const pop = frame.popups[idx];
      const t = pop.age / pop.maxAge;
      const stackIdx = frame.popups.length - 1 - idx;
      const py = Math.round(Math.max(44, playerGy - 94 - t * 34 - stackIdx * 18));
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#050811';
      ctx.fillText(pop.text, playerAnchorX + 2, py + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, playerAnchorX, py);
      ctx.restore();
    }

    // 11. Subtle High-Speed Wind Streaks (>140 km/s)
    const speedKmh = frame.playerState.speedMs * 3.6;
    if (speedKmh > 140) {
      const alpha = Math.min(0.22, ((speedKmh - 140) / 140) * 0.22);
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
      for (let i = 0; i < 10; i++) {
        const y = 44 + ((i * 36) % 344);
        const x =
          BASE_W -
          ((((frame.elapsedSec * (860 + i * 105) + i * 130) % (BASE_W + 130)) +
            (BASE_W + 130)) %
            (BASE_W + 130));
        ctx.fillRect(Math.round(x), y, 28 + (i % 3) * 16, 1);
      }
    }

    ctx.restore();
  }

  private drawSkyBridgeAndSkyline(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    elapsedSec: number
  ): void {
    // Smooth HD midnight-to-indigo sky gradient (y = 0..194)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 194);
    skyGrad.addColorStop(0, '#03060f');
    skyGrad.addColorStop(0.35, '#091229');
    skyGrad.addColorStop(0.72, '#142048');
    skyGrad.addColorStop(1, '#232b59');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, BASE_W, 194);

    // Fine starfield
    for (let i = 0; i < 46; i++) {
      const sx = (i * 97 + 19) % BASE_W;
      const sy = 7 + ((i * 29) % 88);
      ctx.fillStyle = Math.floor(elapsedSec * 2 + i) % 3 === 0 ? '#475569' : '#cbd5e1';
      ctx.fillRect(sx, sy, 1, 1);
    }

    // --- LAYER 2: DISTANT ILLUMINATED SUSPENSION BRIDGE (Bosphorus / Wangan Bay) ---
    const horizonY = 194;
    const bridgeParallax = Math.round(cameraWorldX * 0.75);
    const bridgePeriod = 920;
    const bridgeOffset =
      ((bridgeParallax % bridgePeriod) + bridgePeriod) % bridgePeriod;

    // Dark bay water band along distant horizon (y = 170..194)
    ctx.fillStyle = '#080e1f';
    ctx.fillRect(0, 170, BASE_W, 24);

    for (let seg = -1; seg <= 1; seg++) {
      const originX = seg * bridgePeriod - bridgeOffset + 120;
      const tower1X = originX + 120;
      const tower2X = originX + 470;
      const deckY = 158;
      const towerTopY = 58;

      if (tower2X + 180 < 0 || tower1X - 180 > BASE_W) continue;

      // Sweeping parabolic main suspension cables (left approach, main span, right approach)
      const drawCableArc = (xStart: number, xEnd: number, sagPx: number) => {
        const steps = Math.max(20, Math.round(Math.abs(xEnd - xStart) / 6));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const cx = Math.round(xStart + (xEnd - xStart) * t);
          const cy = Math.round(towerTopY + 4 + 4 * sagPx * t * (1 - t));
          if (cx < -4 || cx > BASE_W + 4) continue;
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(cx, cy, 2, 1);
          // Periodic glowing amber cable accent LEDs & vertical suspender cables
          if (s % 4 === 0 && cy < deckY) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
            ctx.fillRect(cx, cy + 1, 1, deckY - cy - 1);
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(cx, cy, 1, 1);
          }
        }
      };

      drawCableArc(tower1X - 150, tower1X, 42);
      drawCableArc(tower1X, tower2X, 78);
      drawCableArc(tower2X, tower2X + 150, 42);

      // Bridge illuminated deck & water shimmer reflections
      ctx.fillStyle = '#182238';
      ctx.fillRect(tower1X - 160, deckY, 670, 5);
      for (let lx = tower1X - 150; lx <= tower2X + 150; lx += 18) {
        if (lx < -4 || lx > BASE_W + 4) continue;
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(lx, deckY - 1, 2, 2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
        ctx.fillRect(lx - 1, 174 + ((lx * 3) % 14), 4, 2);
      }

      // Twin tall steel H-frame suspension bridge towers
      for (const tx of [tower1X, tower2X]) {
        if (tx < -40 || tx > BASE_W + 40) continue;
        ctx.fillStyle = '#1a2540';
        ctx.fillRect(tx - 8, towerTopY, 5, horizonY - towerTopY);
        ctx.fillRect(tx + 4, towerTopY, 5, horizonY - towerTopY);
        // Horizontal steel cross-braces
        ctx.fillRect(tx - 6, towerTopY + 8, 13, 4);
        ctx.fillRect(tx - 6, towerTopY + 38, 13, 4);
        ctx.fillRect(tx - 6, towerTopY + 72, 13, 4);
        // Illuminated cyan/white architectural uplighting along tower legs
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(tx - 7, towerTopY + 2, 1, deckY - towerTopY);
        ctx.fillRect(tx + 7, towerTopY + 2, 1, deckY - towerTopY);
        // Blinking red aircraft warning beacons atop towers
        if (Math.floor(elapsedSec * 2) % 2 === 0) {
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(tx - 7, towerTopY - 3, 3, 3);
          ctx.fillRect(tx + 5, towerTopY - 3, 3, 3);
        }
      }
    }

    // --- LAYER 3: LIT METROPOLITAN HIGH-RISE SKYLINE (Medium-Slow Parallax) ---
    const skylineParallax = Math.round(cameraWorldX * 2.1);
    const tileW = 384;
    const startTile = Math.floor(skylineParallax / tileW) - 1;
    const towers = [
      { x: 6, w: 34, h: 66 },
      { x: 46, w: 26, h: 42 },
      { x: 78, w: 46, h: 88 },
      { x: 132, w: 30, h: 52 },
      { x: 170, w: 42, h: 74 },
      { x: 222, w: 34, h: 46 },
      { x: 264, w: 48, h: 94 },
      { x: 322, w: 38, h: 58 },
    ];

    for (let t = startTile; t <= startTile + 3; t++) {
      const baseX = t * tileW - skylineParallax;
      for (let i = 0; i < towers.length; i++) {
        const b = towers[i];
        const bx = baseX + b.x;
        const by = horizonY - b.h;
        if (bx + b.w < -16 || bx > BASE_W + 16) continue;

        ctx.fillStyle = i % 2 === 0 ? '#090e1c' : '#0f172b';
        ctx.fillRect(bx, by, b.w, b.h);
        ctx.fillStyle = '#192442';
        ctx.fillRect(bx + b.w - 3, by, 3, b.h);

        for (let wy = by + 7; wy < horizonY - 8; wy += 8) {
          for (let wx = bx + 5; wx < bx + b.w - 6; wx += 7) {
            if ((wx + wy + i) % 2 === 0) {
              ctx.fillStyle =
                (wx + i) % 3 === 0
                  ? '#38bdf8'
                  : (wx + wy) % 5 === 0
                    ? '#e2e8f0'
                    : '#f59e0b';
              ctx.fillRect(wx, wy, 3, 2);
            }
          }
        }
      }
    }
  }

  private drawViaductPillars(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number
  ): void {
    // Medium parallax elevated concrete viaduct pillars behind the upper guardrail
    const parallaxPx = Math.round(cameraWorldX * 9.5);
    const period = 190;
    const offset = ((parallaxPx % period) + period) % period;

    for (let x = -period; x < BASE_W + period; x += period) {
      const px = x - offset;
      ctx.fillStyle = '#141a26';
      ctx.fillRect(px, 128, 22, 68);
      ctx.fillStyle = '#1f2838';
      ctx.fillRect(px + 2, 128, 6, 68);
      ctx.fillStyle = '#0c1018';
      ctx.fillRect(px + 18, 128, 4, 68);
      // Pillar cap corbel
      ctx.fillStyle = '#252f42';
      ctx.fillRect(px - 6, 124, 34, 6);
    }
  }

  private drawUpperExpresswayArchitecture(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number
  ): void {
    // Textured Upper Concrete Jersey Barrier (y = 194..224)
    const wallY = 194;
    ctx.fillStyle = '#475369';
    ctx.fillRect(0, wallY, BASE_W, 4);
    ctx.fillStyle = '#2c3547';
    ctx.fillRect(0, wallY + 4, BASE_W, 16);
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, wallY + 20, BASE_W, 7);
    ctx.fillStyle = '#10151f';
    ctx.fillRect(0, wallY + 27, BASE_W, 3);

    // Scrolling concrete Jersey barrier panel seams & reflective red/white delineators
    const scrollPx = Math.floor(cameraWorldX * PIXELS_PER_METER);
    const blockPeriod = 64;
    const blockOffset = ((scrollPx % blockPeriod) + blockPeriod) % blockPeriod;
    for (let x = -blockPeriod; x < BASE_W + blockPeriod; x += blockPeriod) {
      const bx = x - blockOffset;
      ctx.fillStyle = '#151b26';
      ctx.fillRect(bx, wallY, 2, 27);
      // Reflective cat's-eye marker
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(bx + 30, wallY + 7, 5, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx + 35, wallY + 7, 3, 3);
    }

    // Tall Expressway Streetlights casting warm sodium-amber light cones
    const lampPeriod = 256;
    const lampOffset = ((scrollPx % lampPeriod) + lampPeriod) % lampPeriod;
    for (let x = -lampPeriod; x < BASE_W + lampPeriod; x += lampPeriod) {
      const px = x - lampOffset;
      ctx.fillStyle = '#3c475c';
      ctx.fillRect(px, 98, 5, 98);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 1, 98, 1, 98);
      ctx.fillRect(px, 98, 30, 3);
      // Sodium lamp fixture
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 22, 101, 9, 4);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + 24, 102, 5, 2);

      // Warm sodium-amber downward cone
      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.beginPath();
      ctx.moveTo(px + 20, 105);
      ctx.lineTo(px + 33, 105);
      ctx.lineTo(px + 96, 252);
      ctx.lineTo(px - 38, 252);
      ctx.closePath();
      ctx.fill();
    }

    // Periodic Overhead Highway Steel Gantries with Green Turkish Directional Signs
    const signPeriod = 920;
    const signIndexBase = Math.floor(scrollPx / signPeriod);
    const signOffset = ((scrollPx % signPeriod) + signPeriod) % signPeriod;

    for (let k = 0; k <= 1; k++) {
      const sx = k * signPeriod - signOffset + 220;
      if (sx < -220 || sx > BASE_W + 220) continue;
      const worldSignIdx = Math.abs(signIndexBase + k);
      const isBridgeSign = worldSignIdx % 2 === 0;
      const signText = isBridgeSign
        ? 'KADIKÖY / BOĞAZ KÖPRÜSÜ  →'
        : 'OTOBAN ÇIKIŞI  ↗';
      const boardW = isBridgeSign ? 210 : 148;

      // Steel truss gantry vertical leg & horizontal overhead beam
      ctx.fillStyle = '#334155';
      ctx.fillRect(sx - Math.floor(boardW / 2) - 10, 106, 6, 90);
      ctx.fillRect(sx + Math.floor(boardW / 2) + 4, 106, 6, 90);
      ctx.fillStyle = '#475569';
      ctx.fillRect(sx - Math.floor(boardW / 2) - 10, 110, boardW + 20, 4);

      // Emerald Turkish motorway directional board
      const bx = sx - Math.floor(boardW / 2);
      ctx.fillStyle = '#065f46';
      ctx.fillRect(bx, 102, boardW, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx, 102, boardW, 2);
      ctx.fillRect(bx, 126, boardW, 2);
      ctx.fillRect(bx, 102, 2, 26);
      ctx.fillRect(bx + boardW - 2, 102, 2, 26);

      // Illuminated sign spotlight glow
      ctx.fillStyle = 'rgba(224, 242, 254, 0.08)';
      ctx.fillRect(bx + 4, 104, boardW - 8, 8);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(signText, sx, 116);
    }
  }

  private drawThreeLaneHighway(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    worldToScreenX: (m: number) => number,
    rollFinishDistanceM: number | null
  ): void {
    // 3-Lane Dark Asphalt Surface (y = 224..414)
    // Lane 0 (top): y = 224..288
    ctx.fillStyle = '#181e2a';
    ctx.fillRect(0, 224, BASE_W, 64);
    // Lane 1 (middle): y = 288..352
    ctx.fillStyle = '#1c2330';
    ctx.fillRect(0, 288, BASE_W, 64);
    // Lane 2 (bottom): y = 352..414
    ctx.fillStyle = '#202837';
    ctx.fillRect(0, 352, BASE_W, 62);

    const scrollPx = Math.floor(cameraWorldX * PIXELS_PER_METER);

    // Subtle warm sodium specular reflections on dark asphalt under streetlights
    const lampPeriod = 256;
    const lampOffset = ((scrollPx % lampPeriod) + lampPeriod) % lampPeriod;
    for (let x = -lampPeriod; x < BASE_W + lampPeriod; x += lampPeriod) {
      const lx = x - lampOffset + 26;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.065)';
      ctx.fillRect(lx - 48, 232, 96, 26);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.045)';
      ctx.fillRect(lx - 26, 240, 52, 10);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.035)';
      ctx.fillRect(lx - 34, 298, 68, 14);
    }

    // Solid amber expressway shoulder lines (top y=227, bottom y=409)
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(0, 227, BASE_W, 3);
    ctx.fillRect(0, 409, BASE_W, 3);

    // Notched Shoulder Rumble Strips along top & bottom edges
    const rumblePeriod = 14;
    const rumbleOffset = ((scrollPx % rumblePeriod) + rumblePeriod) % rumblePeriod;
    ctx.fillStyle = '#10141d';
    for (let x = -rumblePeriod; x < BASE_W + rumblePeriod; x += rumblePeriod) {
      ctx.fillRect(x - rumbleOffset, 224, 6, 2);
      ctx.fillRect(x - rumbleOffset, 412, 6, 2);
    }

    // Scrolling Dashed White Lane Dividers (y = 287 & y = 351)
    const dashPeriod = 62;
    const dashOffset = ((scrollPx % dashPeriod) + dashPeriod) % dashPeriod;
    ctx.fillStyle = '#cbd5e1';
    for (let x = -dashPeriod; x < BASE_W + dashPeriod; x += dashPeriod) {
      ctx.fillRect(x - dashOffset, 287, 30, 3);
      ctx.fillRect(x - dashOffset, 351, 30, 3);
    }

    // Fine-grained asphalt aggregate streaks
    const grainPeriod = 84;
    const grainOffset = ((scrollPx % grainPeriod) + grainPeriod) % grainPeriod;
    ctx.fillStyle = '#293245';
    for (let x = -grainPeriod; x < BASE_W + grainPeriod; x += grainPeriod) {
      const gx = x - grainOffset;
      ctx.fillRect(gx + 14, 254, 14, 1);
      ctx.fillRect(gx + 44, 316, 18, 1);
      ctx.fillRect(gx + 22, 382, 15, 1);
      ctx.fillRect(gx + 62, 270, 9, 1);
      ctx.fillRect(gx + 54, 396, 11, 1);
    }

    // Periodic Bridge Expansion Joints (metallic steel plate + rubber seam across asphalt)
    const firstJointIdx = Math.floor((cameraWorldX - 24) / BRIDGE_JOINT_SPACING_M);
    const lastJointIdx = firstJointIdx + 3;
    for (let j = firstJointIdx; j <= lastJointIdx; j++) {
      if (j <= 0) continue;
      const jx = worldToScreenX(j * BRIDGE_JOINT_SPACING_M);
      if (jx < -18 || jx > BASE_W + 18) continue;
      ctx.fillStyle = '#0c1018';
      ctx.fillRect(jx - 2, 224, 5, 190);
      ctx.fillStyle = '#475569';
      ctx.fillRect(jx - 1, 224, 1, 190);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(jx + 1, 224, 1, 190);
    }

    // 400m Rolling Sprint Finish Line painted across all 3 lanes
    if (rollFinishDistanceM !== null) {
      const fx = worldToScreenX(rollFinishDistanceM);
      if (fx > -38 && fx < BASE_W + 38) {
        const sq = 6;
        for (let row = 0; row < 32; row++) {
          for (let col = 0; col < 3; col++) {
            ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
            ctx.fillRect(fx + col * sq, 224 + row * sq, sq, sq);
          }
        }
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('400m ROLL BİTİŞ', fx + 9, 214);
      }
    }
  }

  private drawBottomJerseyBarrier(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number
  ): void {
    const y = 414;
    ctx.fillStyle = '#3b465c';
    ctx.fillRect(0, y, BASE_W, 4);
    ctx.fillStyle = '#222a38';
    ctx.fillRect(0, y + 4, BASE_W, 10);
    ctx.fillStyle = '#11151f';
    ctx.fillRect(0, y + 14, BASE_W, 4);

    const scrollPx = Math.floor(cameraWorldX * PIXELS_PER_METER * 1.08);
    const blockPeriod = 72;
    const blockOffset = ((scrollPx % blockPeriod) + blockPeriod) % blockPeriod;
    for (let x = -blockPeriod; x < BASE_W + blockPeriod; x += blockPeriod) {
      const bx = x - blockOffset;
      ctx.fillStyle = '#111620';
      ctx.fillRect(bx, y, 2, 18);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx + 32, y + 5, 6, 3);
    }
  }

  private drawTrafficVehicle(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    groundY: number,
    scale: number,
    tc: TrafficCarEntity,
    elapsedSec: number
  ): void {
    const bp = CAR_BLUEPRINTS[tc.bodyStyle] ?? CAR_BLUEPRINTS['fiat-linea'];
    const tiltRad = Math.max(
      -0.06,
      Math.min(0.06, tc.laneVelocity * 0.032)
    );

    ctx.save();
    if (Math.abs(tiltRad) > 0.002) {
      const pivotY = Math.round(groundY - 24 * (scale * 3));
      ctx.translate(centerX, pivotY);
      ctx.rotate(tiltRad);
      ctx.translate(-centerX, -pivotY);
    }

    const trafficLampParams = {
      carCenterX: centerX,
      groundY,
      scale,
      bp,
      rideHeightPx: tc.rideHeightPx,
      isTraffic: true,
      isBraking: tc.isBraking,
      speedMs: tc.speedMs,
      elapsedSec,
    };

    // Soft Gaussian-feathered volumetric headlight beam & flush 3-layer rear taillight
    drawHeadlightBeamAndRoadWash(ctx, trafficLampParams);
    drawTaillightRoadAndMist(ctx, trafficLampParams);

    const spriteW = PixelArtCarRenderer.SPRITE_WIDTH * scale;
    const dx = Math.round(centerX - spriteW / 2);
    const dy = Math.round(groundY - PixelArtCarRenderer.GROUND_Y * scale);

    this.carRenderer.renderTo(
      ctx,
      dx,
      dy,
      {
        visual: {
          paintColorId: tc.paintColorId,
          wheelStyleId: tc.wheelStyleId,
          caliperColor: tc.caliperColor,
          rideHeightPx: tc.rideHeightPx,
          carbonWingEnabled: false,
          headlightsOn: true,
        },
        bodyStyle: tc.bodyStyle,
        upgrades: STOCK_TRAFFIC_UPGRADES,
        wheelAngleRad: tc.wheelAngleRad,
        wheelSpinSpeed: tc.speedMs / Math.max(0.24, tc.wheelRadiusM),
        elapsedSec,
      },
      scale
    );

    drawHeadlightLensBloom(ctx, trafficLampParams);
    drawTaillightLensGlow(ctx, trafficLampParams);

    // Blinking amber turn signal when preparing or executing a lane change
    if (tc.turnSignal && Math.floor(elapsedSec * 7.5) % 2 === 0) {
      this.drawTurnSignals(
        ctx,
        dx,
        dy,
        scale,
        bp,
        tc.rideHeightPx,
        tc.turnSignal === 'left' ? 'up' : 'down'
      );
    }

    ctx.restore();
  }

  private drawStreetlightCarSpecularSweep(
    ctx: CanvasRenderingContext2D,
    cameraWorldX: number,
    playerAnchorX: number,
    carDrawX: number,
    carDrawY: number,
    scale: number,
    bp: CarBlueprint,
    rideHeightPx: number
  ): void {
    const lampPeriod = 256;
    const scrollPx = Math.floor(cameraWorldX * PIXELS_PER_METER);
    const lampOffset = ((scrollPx % lampPeriod) + lampPeriod) % lampPeriod;
    const shiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale
    );
    const carLeft = carDrawX + bp.rearX * 3 * scale;
    const carRight = carDrawX + bp.frontX * 3 * scale;
    const carTop = carDrawY + (bp.wheelY - bp.wheelRadius * 2.15) * scale + shiftY;
    const carRoofW = Math.max(40, carRight - carLeft);

    for (let x = -lampPeriod; x < BASE_W + lampPeriod; x += lampPeriod) {
      const lampCenterX = x - lampOffset + 26;
      const dxFromCenter = lampCenterX - playerAnchorX;
      if (Math.abs(dxFromCenter) > carRoofW * 0.85) continue;

      const proximity = 1 - Math.abs(dxFromCenter) / (carRoofW * 0.85);
      const sweepX = Math.max(
        carLeft + 10 * scale,
        Math.min(carRight - 14 * scale, playerAnchorX + dxFromCenter * 0.65)
      );
      const sweepW = 28 * scale * 3;
      const sweepGrad = ctx.createLinearGradient(
        sweepX - sweepW,
        carTop,
        sweepX + sweepW,
        carTop + 26 * scale
      );
      const peakAlpha = (proximity * 0.24).toFixed(2);
      sweepGrad.addColorStop(0, 'rgba(253, 224, 71, 0)');
      sweepGrad.addColorStop(0.5, `rgba(254, 240, 138, ${peakAlpha})`);
      sweepGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(
        Math.round(sweepX - sweepW),
        Math.round(carTop),
        Math.round(sweepW * 2),
        Math.round(24 * scale * 3)
      );
      ctx.restore();
    }
  }

  private drawSlipstreamStreaks(
    ctx: CanvasRenderingContext2D,
    playerAnchorX: number,
    playerGy: number,
    leadScreenX: number,
    leadGy: number,
    factor: number,
    elapsedSec: number
  ): void {
    const startX = Math.min(leadScreenX - 24, playerAnchorX + 165);
    const endX = playerAnchorX + 22;
    if (startX <= endX + 12) return;

    ctx.save();
    for (let i = 0; i < 4; i++) {
      const offsetRatio = (i - 1.5) * 8;
      const y0 = leadGy - 22 + offsetRatio * 0.6;
      const y1 = playerGy - 20 + offsetRatio * 0.85;
      const phase = ((elapsedSec * 2.8 + i * 0.24) % 1 + 1) % 1;
      const sx = startX - (startX - endX) * phase;
      const sy = y0 + (y1 - y0) * phase;
      const segLen = Math.min(34, sx - endX);
      if (segLen <= 4) continue;

      const alpha = (0.16 + factor * 0.28) * Math.sin(phase * Math.PI);
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(186, 230, 253, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${(alpha * 0.8).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - segLen, sy + (y1 - y0) * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTurnSignals(
    ctx: CanvasRenderingContext2D,
    carDrawX: number,
    carDrawY: number,
    scale: number,
    bp: CarBlueprint,
    rideHeightPx: number,
    direction: 'up' | 'down'
  ): void {
    const shiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale
    );
    const yBias = direction === 'up' ? -2 : 2;
    const frontX = Math.round(carDrawX + (bp.headlightX - 6) * scale);
    const frontY = Math.round(carDrawY + bp.headlightY * scale + shiftY + yBias);
    const rearX = Math.round(carDrawX + bp.taillightX * scale);
    const rearY = Math.round(carDrawY + bp.taillightY * scale + shiftY + yBias);

    // Warm amber turn-signal halo + bright core on both front corner & rear indicator
    for (const [bx, by] of [
      [frontX, frontY],
      [rearX, rearY],
    ]) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.fillRect(bx - 4, by - 3, 11, 8);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx - 1, by - 1, 5, 4);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(bx, by, 3, 2);
    }
  }

  private drawApproachingTrafficIndicators(
    ctx: CanvasRenderingContext2D,
    traffic: TrafficCarEntity[],
    playerDistanceM: number,
    playerSpeedMs: number,
    worldToScreenX: (m: number) => number,
    elapsedSec: number
  ): void {
    interface LaneThreat {
      distPx: number;
      ttiSec: number;
    }
    const laneThreats: Record<number, LaneThreat> = {};

    for (const tc of traffic) {
      const sx = worldToScreenX(tc.distanceM);
      if (sx <= BASE_W - 12 || sx >= BASE_W + 1050) continue;

      const distAheadPx = sx - BASE_W;
      const distM = Math.max(1, tc.distanceM - playerDistanceM);
      const closingMs = Math.max(1.5, playerSpeedMs - tc.speedMs);
      const ttiSec = distM / closingMs;

      const threatLanes =
        tc.pendingTargetLane !== null && tc.pendingTargetLane !== tc.lane
          ? [tc.lane, tc.pendingTargetLane]
          : [tc.lane];

      for (const laneIdx of threatLanes) {
        const existing = laneThreats[laneIdx];
        if (!existing || ttiSec < existing.ttiSec) {
          laneThreats[laneIdx] = { distPx: distAheadPx, ttiSec };
        }
      }
    }

    for (const [laneKey, threat] of Object.entries(laneThreats)) {
      const laneIdx = Number(laneKey);
      const gy = LANE_GROUND_Y[laneIdx] ?? LANE_GROUND_Y[1];
      const indicatorY = Math.round(gy - 22);
      const urgent = threat.ttiSec <= 2.3 || threat.distPx < 240;
      const moderate = !urgent && (threat.ttiSec <= 4.5 || threat.distPx < 480);
      const blinkRate = urgent ? 13 : moderate ? 7 : 3.5;
      const lit = Math.floor(elapsedSec * blinkRate) % 2 === 0;

      const bx = BASE_W - 28;
      ctx.fillStyle = urgent
        ? lit
          ? 'rgba(220, 38, 38, 0.94)'
          : 'rgba(153, 27, 27, 0.56)'
        : moderate
          ? lit
            ? 'rgba(217, 119, 6, 0.9)'
            : 'rgba(146, 64, 14, 0.5)'
          : 'rgba(180, 83, 9, 0.65)';
      ctx.fillRect(bx, indicatorY - 12, 22, 24);
      ctx.fillStyle = urgent ? '#fca5a5' : moderate ? '#fde047' : '#f59e0b';
      ctx.fillRect(bx, indicatorY - 12, 22, 2);
      ctx.fillRect(bx, indicatorY + 10, 22, 2);
      ctx.fillRect(bx, indicatorY - 12, 2, 24);
      ctx.fillRect(bx + 20, indicatorY - 12, 2, 24);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', bx + 11, indicatorY + 1);
    }
  }

  private drawExhaustFlame(
    ctx: CanvasRenderingContext2D,
    carDrawX: number,
    carDrawY: number,
    bp: CarBlueprint,
    rideHeightPx: number,
    scale: number,
    isNosBlue: boolean
  ): void {
    const shiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale
    );
    const tipX = Math.round(carDrawX + (bp.exhaustX - 4) * scale);
    const tipY = Math.round(carDrawY + bp.exhaustY * scale + shiftY);
    const len = Math.max(14, Math.round((isNosBlue ? 34 : 20) * scale * 3));

    ctx.fillStyle = isNosBlue ? '#2563eb' : '#ea580c';
    ctx.fillRect(tipX - len, tipY - 3, len, 7);
    ctx.fillStyle = isNosBlue ? '#38bdf8' : '#facc15';
    ctx.fillRect(tipX - Math.round(len * 0.6), tipY - 2, Math.round(len * 0.6), 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipX - 6, tipY - 1, 6, 3);
  }
}
