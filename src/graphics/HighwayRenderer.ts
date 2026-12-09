import { getEcuTuneSpec } from '../data/ecuTunes';
import { CAR_BLUEPRINTS } from './carBlueprints';
import { PixelArtCarRenderer } from './PixelArtCarRenderer';
import type {
  Car,
  CarVisualUpgrades,
  VehicleTelemetryState,
} from '../types/game';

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

export type TrafficVehicleKind = 'sedan' | 'hatch' | 'van';

export interface TrafficCarEntity {
  id: number;
  lane: number; // 0 (top), 1 (mid), 2 (bottom)
  distanceM: number;
  speedMs: number;
  colorHex: string;
  roofHex: string;
  kind: TrafficVehicleKind;
  nearMissAwarded: boolean;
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
  /** Continuous lateral position across the 3-lane highway (-0.18..2.18) */
  playerLateralY: number;
  /** Subtle heading tilt angle in radians (±3°..±4°) proportional to lateralVelocity */
  playerTiltRad: number;
  /** Active turn signal side while steering */
  turnSignal: 'up' | 'down' | null;
  /** Orange guardrail scrape sparks when brushing top/bottom barriers */
  sparks: GuardrailSpark[];
  /** Invulnerability blink timer after traffic collision */
  collisionBlinkSec: number;
  /** Headlight flash timer when calling out a rolling race */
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
const PIXELS_PER_METER = 42;

const LANE_GROUND_Y = [282, 344, 404];
// 960x324 HD car sprites scaled into 768x432 scene units -> crisp 363px..480px on 1280x720 HD canvas
const LANE_SCALE = [0.68 / 3, 0.79 / 3, 0.9 / 3];

function lerpLaneY(laneFloat: number): number {
  const clamped = Math.max(-0.22, Math.min(2.22, laneFloat));
  if (clamped <= 1) {
    return LANE_GROUND_Y[0] + (LANE_GROUND_Y[1] - LANE_GROUND_Y[0]) * clamped;
  }
  return LANE_GROUND_Y[1] + (LANE_GROUND_Y[2] - LANE_GROUND_Y[1]) * (clamped - 1);
}

function lerpLaneScale(laneFloat: number): number {
  const clamped = Math.max(-0.22, Math.min(2.22, laneFloat));
  if (clamped <= 1) {
    return LANE_SCALE[0] + (LANE_SCALE[1] - LANE_SCALE[0]) * clamped;
  }
  return LANE_SCALE[1] + (LANE_SCALE[2] - LANE_SCALE[1]) * (clamped - 1);
}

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

    const cameraWorldX = frame.playerState.distanceM;
    const playerAnchorX = 198;
    const worldToScreenX = (worldM: number): number =>
      Math.round(playerAnchorX + (worldM - cameraWorldX) * PIXELS_PER_METER);

    // 1. Deep Midnight Sky, Stars, Illuminated Suspension Bridge & City Skyline
    this.drawSkyBridgeAndSkyline(ctx, cameraWorldX, frame.elapsedSec);

    // 2. Elevated Viaduct Concrete Pillars (mid-ground parallax)
    this.drawViaductPillars(ctx, cameraWorldX);

    // 3. Upper Concrete Jersey Barrier, Tall Sodium Streetlights & Overhead Turkish Gantries
    this.drawUpperExpresswayArchitecture(ctx, cameraWorldX);

    // 4. 3-Lane Fine-Grained Asphalt, Rumble Strips, Streetlight Reflections & 400m Roll Finish
    this.drawThreeLaneHighway(
      ctx,
      cameraWorldX,
      worldToScreenX,
      frame.rollFinishDistanceM
    );

    // 5. Depth-sorted vehicles (Civilian Traffic, Rolling Rival, Player)
    type DrawItem = { y: number; draw: () => void };
    const drawQueue: DrawItem[] = [];

    for (const tc of frame.traffic) {
      const sx = worldToScreenX(tc.distanceM);
      if (sx < -220 || sx > BASE_W + 220) continue;
      const gy = LANE_GROUND_Y[tc.lane] ?? LANE_GROUND_Y[1];
      const sc = (LANE_SCALE[tc.lane] ?? LANE_SCALE[1]) * 3;
      drawQueue.push({
        y: gy,
        draw: () =>
          this.drawCivilianTrafficCar(
            ctx,
            sx,
            gy,
            sc,
            tc,
            frame.playerState.speedMs
          ),
      });
    }

    if (frame.rivalCar && frame.rivalState && frame.rivalUpgrades) {
      const rCar = frame.rivalCar;
      const rState = frame.rivalState;
      const rUpgrades = frame.rivalUpgrades;
      const sx = worldToScreenX(rState.distanceM);
      if (sx > -300 && sx < BASE_W + 300) {
        const gy = lerpLaneY(frame.rivalVisualLane);
        const sc = lerpLaneScale(frame.rivalVisualLane);
        drawQueue.push({
          y: gy,
          draw: () => {
            this.drawHeadlightCone(ctx, sx, gy, sc, rCar.visual.rideHeightPx, false, 0);
            this.drawTaillightTrail(
              ctx,
              sx,
              gy,
              sc,
              rCar.visual.rideHeightPx,
              rState.speedMs
            );
            const dx = Math.round(sx - (PixelArtCarRenderer.SPRITE_WIDTH * sc) / 2);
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
            // Crisp cyan rival chevron indicator
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(sx - 5, dy + 10, 10, 3);
            ctx.fillRect(sx - 2, dy + 13, 4, 3);
          },
        });
      }
    }

    // Player Car with continuous analog lateral Y, heading tilt & turn signals
    const playerGy = lerpLaneY(frame.playerLateralY);
    const playerSc = lerpLaneScale(frame.playerLateralY);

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
      const bp = CAR_BLUEPRINTS[frame.playerCar.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
      const pSpriteW = PixelArtCarRenderer.SPRITE_WIDTH * playerSc;
      const pDx = Math.round(playerAnchorX - pSpriteW / 2);
      const pDy = Math.round(playerGy - PixelArtCarRenderer.GROUND_Y * playerSc);
      const pRideShift = Math.round(
        PixelArtCarRenderer.getRideShiftY(frame.playerCar.visual.rideHeightPx) * playerSc
      );
      const tipX = pDx + bp.exhaustX * playerSc;
      const tipY = pDy + bp.exhaustY * playerSc + pRideShift;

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
      y: playerGy + 0.1,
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
        this.drawHeadlightCone(
          ctx,
          playerAnchorX,
          playerGy,
          playerSc,
          frame.playerCar.visual.rideHeightPx,
          flashing,
          frame.playerTiltRad
        );
        this.drawTaillightTrail(
          ctx,
          playerAnchorX,
          playerGy,
          playerSc,
          frame.playerCar.visual.rideHeightPx,
          frame.playerState.speedMs
        );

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
            idleBouncePx:
              frame.playerState.nosActive || frame.playerState.revLimiterActive
                ? Math.sin(frame.elapsedSec * 48) * 0.6
                : 0,
            elapsedSec: frame.elapsedSec,
          },
          playerSc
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
            frame.playerCar.visual.rideHeightPx,
            frame.turnSignal
          );
        }

        if (frame.playerState.nosActive) {
          this.drawExhaustFlame(
            ctx,
            dx,
            dy,
            frame.playerCar.visual.rideHeightPx,
            playerSc,
            true
          );
        } else if (frame.playerState.backfireTimerSec > 0) {
          this.drawExhaustFlame(
            ctx,
            dx,
            dy,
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

    // 8. Approaching Traffic Edge Warning Indicators (`!`) on right side of screen
    this.drawApproachingTrafficIndicators(
      ctx,
      frame.traffic,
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

    // 10. Floating Near-Miss & Collision Popups
    for (const pop of frame.popups) {
      const t = pop.age / pop.maxAge;
      const py = Math.round(Math.max(44, playerGy - 94 - t * 34));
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

  private drawCivilianTrafficCar(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    groundY: number,
    scale: number,
    tc: TrafficCarEntity,
    playerSpeedMs: number
  ): void {
    const w = Math.round((tc.kind === 'van' ? 114 : tc.kind === 'hatch' ? 94 : 104) * scale);
    const h = Math.round((tc.kind === 'van' ? 42 : 34) * scale);
    const left = Math.round(centerX - w / 2);
    const top = Math.round(groundY - h);

    // Forward headlight cone on dark asphalt
    const beamLen = Math.round(74 * scale);
    ctx.fillStyle = 'rgba(254, 249, 195, 0.11)';
    ctx.beginPath();
    ctx.moveTo(left + w, top + Math.round(h * 0.45));
    ctx.lineTo(left + w + beamLen, top + Math.round(h * 0.25));
    ctx.lineTo(left + w + beamLen, groundY + 3);
    ctx.lineTo(left + w, top + Math.round(h * 0.62));
    ctx.closePath();
    ctx.fill();

    // Red taillight glow trail streaking behind civilian car
    const trailLen = Math.round(22 + Math.min(44, Math.abs(playerSpeedMs - tc.speedMs) * 1.1));
    ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
    ctx.fillRect(left - trailLen, top + Math.round(h * 0.46), trailLen, 6);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.1)';
    ctx.fillRect(left - trailLen - 18, top + Math.round(h * 0.44), 18, 10);

    // Ground contact shadow
    ctx.fillStyle = 'rgba(4, 7, 13, 0.76)';
    ctx.fillRect(left - 3, groundY - 3, w + 6, 6);

    // Lower body + metallic shoulder crease
    ctx.fillStyle = '#090b10';
    ctx.fillRect(left - 1, top + Math.round(h * 0.36), w + 2, Math.round(h * 0.52));
    ctx.fillStyle = tc.colorHex;
    ctx.fillRect(left, top + Math.round(h * 0.38), w, Math.round(h * 0.48));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(left + 3, top + Math.round(h * 0.4), w - 6, 2);

    // Cabin roof & smoked windows
    const cabLeft = left + Math.round(w * (tc.kind === 'van' ? 0.08 : 0.2));
    const cabW = Math.round(w * (tc.kind === 'van' ? 0.72 : 0.48));
    ctx.fillStyle = tc.roofHex;
    ctx.fillRect(cabLeft, top + 3, cabW, Math.round(h * 0.4));
    ctx.fillStyle = '#0d1422';
    ctx.fillRect(cabLeft + 5, top + 7, cabW - 10, Math.round(h * 0.28));
    ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.fillRect(cabLeft + 7, top + 8, Math.round((cabW - 14) * 0.35), 2);

    // Crisp taillights & headlights
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(left, top + Math.round(h * 0.46), 4, 6);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(left + 1, top + Math.round(h * 0.48), 2, 2);

    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(left + w - 4, top + Math.round(h * 0.46), 4, 6);

    // Wheels
    const wheelR = Math.max(7, Math.round(8.5 * scale));
    const rwX = left + Math.round(w * 0.2);
    const fwX = left + Math.round(w * 0.78);
    for (const wx of [rwX, fwX]) {
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(wx - wheelR, groundY - wheelR * 2 + 2, wheelR * 2, wheelR * 2 - 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(wx - Math.round(wheelR * 0.5), groundY - wheelR - 3, wheelR, wheelR);
      ctx.fillStyle = '#334155';
      ctx.fillRect(wx - 2, groundY - wheelR, 4, 4);
    }
  }

  private drawHeadlightCone(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    groundY: number,
    scale: number,
    rideHeightPx: number,
    isFlashing: boolean,
    tiltRad: number
  ): void {
    const drawX = Math.round(centerX - (PixelArtCarRenderer.SPRITE_WIDTH * scale) / 2);
    const drawY = Math.round(groundY - PixelArtCarRenderer.GROUND_Y * scale);
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const lampX = Math.round(drawX + PixelArtCarRenderer.HEADLIGHT_X * scale);
    const lampY = Math.round(drawY + PixelArtCarRenderer.HEADLIGHT_Y * scale + shiftY);
    const visScale = scale * 3;
    const beamLen = Math.round((isFlashing ? 290 : 205) * visScale);
    const tiltOffsetY = Math.round(Math.sin(tiltRad) * beamLen);

    ctx.fillStyle = isFlashing
      ? 'rgba(255, 255, 255, 0.38)'
      : 'rgba(224, 242, 254, 0.15)';
    ctx.beginPath();
    ctx.moveTo(lampX, lampY - 3);
    ctx.lineTo(
      lampX + beamLen,
      lampY - Math.round((isFlashing ? 22 : 12) * visScale) + tiltOffsetY
    );
    ctx.lineTo(lampX + beamLen, groundY + Math.round(6 * visScale) + tiltOffsetY);
    ctx.lineTo(lampX, lampY + 5);
    ctx.closePath();
    ctx.fill();
  }

  private drawTaillightTrail(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    groundY: number,
    scale: number,
    rideHeightPx: number,
    speedMs: number
  ): void {
    if (speedMs < 14) return;
    const drawX = Math.round(centerX - (PixelArtCarRenderer.SPRITE_WIDTH * scale) / 2);
    const drawY = Math.round(groundY - PixelArtCarRenderer.GROUND_Y * scale);
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const tailX = Math.round(drawX + 54 * scale);
    const tailY = Math.round(drawY + 162 * scale + shiftY);
    const len = Math.min(96, Math.round((speedMs - 10) * 1.4));

    ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
    ctx.fillRect(tailX - len, tailY - 1, len, 5);
    ctx.fillStyle = 'rgba(248, 113, 113, 0.12)';
    ctx.fillRect(tailX - len - 24, tailY - 2, 24, 7);
  }

  private drawTurnSignals(
    ctx: CanvasRenderingContext2D,
    carDrawX: number,
    carDrawY: number,
    scale: number,
    rideHeightPx: number,
    direction: 'up' | 'down'
  ): void {
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const yBias = direction === 'up' ? -2 : 2;
    const frontX = Math.round(carDrawX + 852 * scale);
    const frontY = Math.round(carDrawY + 174 * scale + shiftY + yBias);
    const rearX = Math.round(carDrawX + 66 * scale);
    const rearY = Math.round(carDrawY + 168 * scale + shiftY + yBias);

    // Warm amber turn-signal halo + bright core on both front corner & rear indicator
    for (const [bx, by] of [
      [frontX, frontY],
      [rearX, rearY],
    ]) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.42)';
      ctx.fillRect(bx - 4, by - 3, 12, 9);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx - 1, by - 1, 6, 5);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(bx, by, 4, 3);
    }
  }

  private drawApproachingTrafficIndicators(
    ctx: CanvasRenderingContext2D,
    traffic: TrafficCarEntity[],
    worldToScreenX: (m: number) => number,
    elapsedSec: number
  ): void {
    const laneClosestDx: Record<number, number> = {};

    for (const tc of traffic) {
      const sx = worldToScreenX(tc.distanceM);
      // Show warning when vehicle is off-screen right and approaching within ~950px
      if (sx > BASE_W - 12 && sx < BASE_W + 960) {
        const distAheadPx = sx - BASE_W;
        if (
          laneClosestDx[tc.lane] === undefined ||
          distAheadPx < laneClosestDx[tc.lane]
        ) {
          laneClosestDx[tc.lane] = distAheadPx;
        }
      }
    }

    for (const [laneKey, distAheadPx] of Object.entries(laneClosestDx)) {
      const laneIdx = Number(laneKey);
      const gy = LANE_GROUND_Y[laneIdx] ?? LANE_GROUND_Y[1];
      const indicatorY = Math.round(gy - 22);
      const urgent = distAheadPx < 360;
      const blinkRate = urgent ? 12 : 5;
      const lit = Math.floor(elapsedSec * blinkRate) % 2 === 0;

      const bx = BASE_W - 28;
      ctx.fillStyle = lit
        ? urgent
          ? 'rgba(220, 38, 38, 0.92)'
          : 'rgba(185, 28, 28, 0.78)'
        : 'rgba(127, 29, 29, 0.48)';
      ctx.fillRect(bx, indicatorY - 12, 22, 24);
      ctx.fillStyle = urgent ? '#fca5a5' : '#ef4444';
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
    rideHeightPx: number,
    scale: number,
    isNosBlue: boolean
  ): void {
    const shiftY = Math.round(PixelArtCarRenderer.getRideShiftY(rideHeightPx) * scale);
    const tipX = Math.round(carDrawX + (PixelArtCarRenderer.EXHAUST_TIP_X - 9) * scale);
    const tipY = Math.round(carDrawY + PixelArtCarRenderer.EXHAUST_TIP_Y * scale + shiftY);
    const len = Math.max(14, Math.round((isNosBlue ? 34 : 20) * scale * 3));

    ctx.fillStyle = isNosBlue ? '#2563eb' : '#ea580c';
    ctx.fillRect(tipX - len, tipY - 3, len, 7);
    ctx.fillStyle = isNosBlue ? '#38bdf8' : '#facc15';
    ctx.fillRect(tipX - Math.round(len * 0.6), tipY - 2, Math.round(len * 0.6), 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipX - 6, tipY - 1, 6, 3);
  }
}
