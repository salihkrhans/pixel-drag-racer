import type { CarBodyStyle, PaintColorId, WheelStyleId } from '../types/game';

export type TrafficTurnSignal = 'left' | 'right' | null;
export type HighwayLaneIndex = 0 | 1 | 2;

export interface TrafficPreset {
  presetId: string;
  bodyStyle: CarBodyStyle;
  paintColorId: PaintColorId;
  wheelStyleId: WheelStyleId;
  caliperColor: string;
  rideHeightPx: number;
  wheelRadiusM: number;
  opaqueWidthPx: number;
}

export interface TrafficCarEntity {
  id: number;
  presetId: string;
  bodyStyle: CarBodyStyle;
  paintColorId: PaintColorId;
  wheelStyleId: WheelStyleId;
  caliperColor: string;
  rideHeightPx: number;
  wheelRadiusM: number;
  /** Target discrete lane (0 = left/fast, 1 = middle, 2 = right/slow) */
  lane: HighwayLaneIndex;
  /** Continuous vertical lane position (0..2) for smooth lane-change glide & Y-sorting */
  visualLane: number;
  laneVelocity: number;
  distanceM: number;
  speedMs: number;
  cruiseSpeedMs: number;
  wheelAngleRad: number;
  isBraking: boolean;
  turnSignal: TrafficTurnSignal;
  signalTimerSec: number;
  pendingTargetLane: HighwayLaneIndex | null;
  laneChangeCooldownSec: number;
  yieldTriggered: boolean;
  nearMissAwarded: boolean;
}

export interface HighwayHandlingParams {
  lateralAccel: number;
  maxLateralVel: number;
  lateralDamping: number;
  maxTiltRad: number;
}

export interface SlipstreamResult {
  factor: number;
  aeroDragMultiplier: number;
  extraAccelMs2: number;
  leadCarId: number | null;
  leadCarDistanceM: number | null;
  leadCarLane: number | null;
}

export interface TrafficInteractionResult {
  collided: boolean;
  nearMiss: boolean;
  closingSpeedKmh: number;
}

export const HIGHWAY_PIXELS_PER_METER = 42;
export const HIGHWAY_LANE_GROUND_Y = [282, 344, 404] as const;
export const HIGHWAY_LANE_SCALE = [0.68 / 3, 0.79 / 3, 0.9 / 3] as const;
export const BRIDGE_JOINT_SPACING_M = 180;

export const SPRITE_OPAQUE_WIDTH_PX: Record<CarBodyStyle, number> = {
  'kanjo-coupe': 726,
  'civic-hatch': 673,
  'civic-fd2': 755,
  'silvia-s14': 836,
  'silvia-s15': 836,
  'supra-rz': 788,
  'skyline-r32': 768,
  'skyline-gtr': 768,
  'e30-coupe': 750,
  'm3-e46': 781,
  'porsche-930': 768,
  'foxbody-v8': 764,
  'charger-v8': 860,
  'rx7-fd': 831,
  'evo-vii': 732,
  'nsx-r': 848,
  'fiat-uno': 632,
  'fiat-fiorino': 615,
  'fiat-linea': 710,
  'ford-transit': 626,
  'opel-corsa': 637,
};

/**
 * Curated reusable HD traffic pool (14 fixed presets) so static tinted sprite cache
 * stays warm at 60 FPS with zero frame-time cache thrashing.
 */
export const TRAFFIC_POOL_BY_LANE: Readonly<
  Record<HighwayLaneIndex, ReadonlyArray<TrafficPreset>>
> = {
  // Left / Fast Lane: 145-185 km/h sport coupes & sedans
  0: [
    {
      presetId: 'fast-m3-e46-blue',
      bodyStyle: 'm3-e46',
      paintColorId: 'bayside-blue',
      wheelStyleId: 'bbs-mesh',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.315,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['m3-e46'],
    },
    {
      presetId: 'fast-e30-red',
      bodyStyle: 'e30-coupe',
      paintColorId: 'milano-red',
      wheelStyleId: 'bbs-mesh',
      caliperColor: '#eab308',
      rideHeightPx: 0,
      wheelRadiusM: 0.3,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['e30-coupe'],
    },
    {
      presetId: 'fast-silvia-purple',
      bodyStyle: 'silvia-s15',
      paintColorId: 'midnight-purple',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.31,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['silvia-s15'],
    },
    {
      presetId: 'fast-porsche-grey',
      bodyStyle: 'porsche-930',
      paintColorId: 'gunmetal-grey',
      wheelStyleId: 'deep-5spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.315,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['porsche-930'],
    },
    {
      presetId: 'fast-supra-white',
      bodyStyle: 'supra-rz',
      paintColorId: 'championship-white',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.32,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['supra-rz'],
    },
    {
      presetId: 'fast-rx7-yellow',
      bodyStyle: 'rx7-fd',
      paintColorId: 'sunburst-yellow',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.31,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['rx7-fd'],
    },
  ],
  // Middle Lane: 110-145 km/h cruisers, sedans & hot-hatches
  1: [
    {
      presetId: 'mid-linea-grey',
      bodyStyle: 'fiat-linea',
      paintColorId: 'gunmetal-grey',
      wheelStyleId: 'bbs-mesh',
      caliperColor: '#64748b',
      rideHeightPx: 0,
      wheelRadiusM: 0.305,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['fiat-linea'],
    },
    {
      presetId: 'mid-corsa-blue',
      bodyStyle: 'opel-corsa',
      paintColorId: 'bayside-blue',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#38bdf8',
      rideHeightPx: 0,
      wheelRadiusM: 0.3,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['opel-corsa'],
    },
    {
      presetId: 'mid-civic-hatch-white',
      bodyStyle: 'civic-hatch',
      paintColorId: 'championship-white',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.295,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['civic-hatch'],
    },
    {
      presetId: 'mid-civic-fd2-red',
      bodyStyle: 'civic-fd2',
      paintColorId: 'milano-red',
      wheelStyleId: 'te37-6spoke',
      caliperColor: '#ef4444',
      rideHeightPx: 0,
      wheelRadiusM: 0.308,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['civic-fd2'],
    },
  ],
  // Right / Slow Lane: 80-110 km/h commercial vans & everyday commuters
  2: [
    {
      presetId: 'slow-fiorino-white',
      bodyStyle: 'fiat-fiorino',
      paintColorId: 'championship-white',
      wheelStyleId: 'bbs-mesh',
      caliperColor: '#64748b',
      rideHeightPx: 0,
      wheelRadiusM: 0.295,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['fiat-fiorino'],
    },
    {
      presetId: 'slow-transit-grey',
      bodyStyle: 'ford-transit',
      paintColorId: 'gunmetal-grey',
      wheelStyleId: 'deep-5spoke',
      caliperColor: '#64748b',
      rideHeightPx: 0,
      wheelRadiusM: 0.33,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['ford-transit'],
    },
    {
      presetId: 'slow-uno-red',
      bodyStyle: 'fiat-uno',
      paintColorId: 'milano-red',
      wheelStyleId: 'deep-5spoke',
      caliperColor: '#64748b',
      rideHeightPx: 0,
      wheelRadiusM: 0.285,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['fiat-uno'],
    },
    {
      presetId: 'slow-fiorino-grey',
      bodyStyle: 'fiat-fiorino',
      paintColorId: 'gunmetal-grey',
      wheelStyleId: 'bbs-mesh',
      caliperColor: '#64748b',
      rideHeightPx: 0,
      wheelRadiusM: 0.295,
      opaqueWidthPx: SPRITE_OPAQUE_WIDTH_PX['fiat-fiorino'],
    },
  ],
};

export function lerpHighwayLaneY(laneFloat: number): number {
  const clamped = Math.max(-0.22, Math.min(2.22, laneFloat));
  if (clamped <= 1) {
    return (
      HIGHWAY_LANE_GROUND_Y[0] +
      (HIGHWAY_LANE_GROUND_Y[1] - HIGHWAY_LANE_GROUND_Y[0]) * clamped
    );
  }
  return (
    HIGHWAY_LANE_GROUND_Y[1] +
    (HIGHWAY_LANE_GROUND_Y[2] - HIGHWAY_LANE_GROUND_Y[1]) * (clamped - 1)
  );
}

export function lerpHighwayLaneScale(laneFloat: number): number {
  const clamped = Math.max(-0.22, Math.min(2.22, laneFloat));
  if (clamped <= 1) {
    return (
      HIGHWAY_LANE_SCALE[0] +
      (HIGHWAY_LANE_SCALE[1] - HIGHWAY_LANE_SCALE[0]) * clamped
    );
  }
  return (
    HIGHWAY_LANE_SCALE[1] +
    (HIGHWAY_LANE_SCALE[2] - HIGHWAY_LANE_SCALE[1]) * (clamped - 1)
  );
}

export function getLaneTierSpeedRangeKmh(
  lane: HighwayLaneIndex
): readonly [number, number] {
  if (lane === 0) return [145, 185];
  if (lane === 1) return [110, 145];
  return [80, 110];
}

/**
 * Returns a vehicle's rendered bumper-to-bumper length in highway world meters
 * for accurate hitboxes and near-miss spacing across all models and lanes.
 */
export function getVehicleVisualLengthM(
  bodyStyle: CarBodyStyle,
  laneFloat: number
): number {
  const opaqueW = SPRITE_OPAQUE_WIDTH_PX[bodyStyle] ?? 750;
  const sc = lerpHighwayLaneScale(laneFloat);
  return (opaqueW * sc) / HIGHWAY_PIXELS_PER_METER;
}

export function spawnTrafficCar(
  nextId: number,
  playerDistanceM: number,
  existingTraffic: ReadonlyArray<TrafficCarEntity>,
  rng: () => number = Math.random,
  preferredLane?: HighwayLaneIndex
): TrafficCarEntity | null {
  const lane: HighwayLaneIndex =
    preferredLane ?? (Math.min(2, Math.floor(rng() * 3)) as HighwayLaneIndex);
  const spawnDist = playerDistanceM + 62 + rng() * 32;

  const hasConflict = existingTraffic.some(
    (t) =>
      (t.lane === lane || Math.abs(t.visualLane - lane) < 0.65) &&
      Math.abs(t.distanceM - spawnDist) < 28
  );
  if (hasConflict) return null;

  const pool = TRAFFIC_POOL_BY_LANE[lane];
  const preset = pool[Math.floor(rng() * pool.length) % pool.length];
  const [minKmh, maxKmh] = getLaneTierSpeedRangeKmh(lane);
  const cruiseSpeedMs = (minKmh + rng() * (maxKmh - minKmh)) / 3.6;

  return {
    id: nextId,
    presetId: preset.presetId,
    bodyStyle: preset.bodyStyle,
    paintColorId: preset.paintColorId,
    wheelStyleId: preset.wheelStyleId,
    caliperColor: preset.caliperColor,
    rideHeightPx: preset.rideHeightPx,
    wheelRadiusM: preset.wheelRadiusM,
    lane,
    visualLane: lane,
    laneVelocity: 0,
    distanceM: spawnDist,
    speedMs: cruiseSpeedMs,
    cruiseSpeedMs,
    wheelAngleRad: rng() * Math.PI * 2,
    isBraking: false,
    turnSignal: null,
    signalTimerSec: 0,
    pendingTargetLane: null,
    laneChangeCooldownSec: 2.5 + rng() * 4.5,
    yieldTriggered: false,
    nearMissAwarded: false,
  };
}

function isLaneClearForChange(
  actor: TrafficCarEntity,
  targetLane: HighwayLaneIndex,
  allTraffic: ReadonlyArray<TrafficCarEntity>,
  playerDistanceM: number,
  playerLateralY: number
): boolean {
  if (
    Math.abs(playerLateralY - targetLane) < 0.68 &&
    Math.abs(playerDistanceM - actor.distanceM) < 13
  ) {
    return false;
  }

  for (const other of allTraffic) {
    if (other.id === actor.id) continue;
    const occupiesTarget =
      other.lane === targetLane ||
      other.pendingTargetLane === targetLane ||
      Math.abs(other.visualLane - targetLane) < 0.65;
    if (!occupiesTarget) continue;
    if (Math.abs(other.distanceM - actor.distanceM) < 18) {
      return false;
    }
  }
  return true;
}

/**
 * Advances traffic car longitudinal speeds, following-distance braking,
 * blinking 1.5-2.0s lane-change signaling, smooth lateral glides, and wheel rotation.
 */
export function stepTrafficVehicles(
  traffic: TrafficCarEntity[],
  playerDistanceM: number,
  playerLateralY: number,
  dt: number,
  rng: () => number = Math.random
): void {
  for (const tc of traffic) {
    if (tc.laneChangeCooldownSec > 0) {
      tc.laneChangeCooldownSec = Math.max(0, tc.laneChangeCooldownSec - dt);
    }

    // 1. Find closest leading car sharing the active path
    let leadCar: TrafficCarEntity | null = null;
    let leadGapM = Infinity;
    for (const other of traffic) {
      if (other.id === tc.id) continue;
      if (Math.abs(other.visualLane - tc.visualLane) > 0.55) continue;
      const gap = other.distanceM - tc.distanceM;
      if (gap > 0 && gap < leadGapM) {
        leadGapM = gap;
        leadCar = other;
      }
    }

    const safeFollowM = 12 + tc.speedMs * 0.42;
    let targetSpeedMs = tc.cruiseSpeedMs;
    let braking = false;

    if (leadCar && leadGapM < safeFollowM) {
      const matchSpeed = Math.max(18, leadCar.speedMs - 1.2);
      if (tc.speedMs > matchSpeed + 0.6 || leadGapM < safeFollowM * 0.72) {
        braking = true;
      }
      targetSpeedMs = Math.min(tc.cruiseSpeedMs, matchSpeed);
    }

    tc.isBraking = braking;
    const accelRate = braking ? 9.5 : 3.4;
    if (tc.speedMs > targetSpeedMs) {
      tc.speedMs = Math.max(targetSpeedMs, tc.speedMs - accelRate * dt);
    } else if (tc.speedMs < targetSpeedMs) {
      tc.speedMs = Math.min(targetSpeedMs, tc.speedMs + 2.8 * dt);
    }

    tc.distanceM += tc.speedMs * dt;
    tc.wheelAngleRad =
      (tc.wheelAngleRad + (tc.speedMs / Math.max(0.24, tc.wheelRadiusM)) * dt) %
      (Math.PI * 2);

    // 2. Pre-announce lane changes with a 1.5-2.0s blinker before gliding across
    const isGliding = Math.abs(tc.visualLane - tc.lane) >= 0.04;
    if (tc.pendingTargetLane !== null) {
      tc.signalTimerSec -= dt;
      if (tc.signalTimerSec <= 0) {
        const target = tc.pendingTargetLane;
        if (
          isLaneClearForChange(tc, target, traffic, playerDistanceM, playerLateralY)
        ) {
          tc.lane = target;
          const [minKmh, maxKmh] = getLaneTierSpeedRangeKmh(target);
          if (tc.yieldTriggered) {
            tc.cruiseSpeedMs = Math.min(tc.cruiseSpeedMs, maxKmh / 3.6);
          } else {
            tc.cruiseSpeedMs = (minKmh + rng() * (maxKmh - minKmh)) / 3.6;
          }
          tc.pendingTargetLane = null;
          tc.laneChangeCooldownSec = 4.5 + rng() * 4.5;
        } else {
          // Keep signal blinking briefly or abort if blocked too long
          if (tc.signalTimerSec < -1.8) {
            tc.pendingTargetLane = null;
            tc.turnSignal = null;
            tc.yieldTriggered = false;
            tc.laneChangeCooldownSec = 2.0 + rng() * 2.5;
          }
        }
      }
    } else if (!isGliding && tc.laneChangeCooldownSec <= 0) {
      const blockedAhead = Boolean(
        leadCar && leadGapM < safeFollowM * 1.15 && leadCar.speedMs < tc.cruiseSpeedMs - 1.5
      );
      const relToPlayer = tc.distanceM - playerDistanceM;
      const shouldConsiderSwitch =
        relToPlayer > 8 &&
        relToPlayer < 85 &&
        (blockedAhead || rng() < dt * 0.24);

      if (shouldConsiderSwitch) {
        const candidates: HighwayLaneIndex[] =
          tc.lane === 0
            ? [1]
            : tc.lane === 2
              ? [1]
              : blockedAhead
                ? [0, 2]
                : rng() < 0.5
                  ? [0, 2]
                  : [2, 0];

        const chosen = candidates.find((cand) =>
          isLaneClearForChange(tc, cand, traffic, playerDistanceM, playerLateralY)
        );
        if (chosen !== undefined) {
          tc.pendingTargetLane = chosen;
          tc.turnSignal = chosen < tc.lane ? 'left' : 'right';
          tc.signalTimerSec = 1.5 + rng() * 0.5;
        } else {
          tc.laneChangeCooldownSec = 1.6 + rng() * 1.8;
        }
      }
    }

    // 3. Smooth continuous lateral glide toward target lane
    const laneErr = tc.lane - tc.visualLane;
    if (Math.abs(laneErr) > 0.005) {
      const prevLane = tc.visualLane;
      const step = laneErr * Math.min(1, dt * 3.4);
      tc.visualLane += step;
      tc.laneVelocity = step / Math.max(0.001, dt);
      tc.turnSignal = laneErr < 0 ? 'left' : 'right';
      if (Math.abs(tc.lane - prevLane) <= 0.01) {
        tc.visualLane = tc.lane;
      }
    } else {
      tc.visualLane = tc.lane;
      tc.laneVelocity = 0;
      if (tc.pendingTargetLane === null) {
        tc.turnSignal = null;
        tc.yieldTriggered = false;
      }
    }
  }
}

/**
 * Triggers a slower traffic car ahead in the player's lane to signal right
 * and yield into the right lane when the player flashes high beams (Selektör).
 */
export function triggerHighBeamYield(
  traffic: TrafficCarEntity[],
  playerDistanceM: number,
  playerLateralY: number
): TrafficCarEntity | null {
  let closest: TrafficCarEntity | null = null;
  let closestDist = Infinity;

  for (const tc of traffic) {
    if (tc.lane >= 2) continue;
    const relDist = tc.distanceM - playerDistanceM;
    if (relDist <= 3 || relDist >= 48) continue;
    if (Math.abs(tc.visualLane - playerLateralY) > 0.56) continue;
    if (relDist < closestDist) {
      closestDist = relDist;
      closest = tc;
    }
  }

  if (!closest) return null;

  const targetLane = Math.min(2, closest.lane + 1) as HighwayLaneIndex;
  if (targetLane === closest.lane) return null;

  closest.yieldTriggered = true;
  closest.pendingTargetLane = targetLane;
  closest.turnSignal = 'right';
  // Brief polite signal reaction before moving over to the right lane
  closest.signalTimerSec = 0.72;
  closest.laneChangeCooldownSec = 5.0;
  return closest;
}

/**
 * Speed-sensitive lateral steering & suspension/tire mod-driven handling.
 * Agile at 80-120 km/h, progressively heavier and more planted at 220-320+ km/h.
 */
export function computeHighwayHandlingParams(
  speedKmh: number,
  tireGripMu: number,
  suspensionPartId?: string
): HighwayHandlingParams {
  // Agility peaks around 80-120 km/h and weights up progressively toward 320+ km/h
  const highSpeedNorm = Math.max(0, Math.min(1, (speedKmh - 110) / 210));
  const speedWeightFactor = 1.0 - highSpeedNorm * 0.42;

  const suspBonusMap: Record<string, number> = {
    'susp-stock': 0,
    'susp-sport': 0.08,
    'susp-coilover': 0.16,
    'susp-full-custom': 0.24,
  };
  const suspBonus = suspBonusMap[suspensionPartId ?? 'susp-stock'] ?? 0;
  const tireFactor = Math.max(0.88, Math.min(1.42, 0.74 + tireGripMu * 0.34));
  const combinedGrip = tireFactor * (1 + suspBonus);

  return {
    lateralAccel: 8.2 * speedWeightFactor * combinedGrip,
    maxLateralVel: (2.15 - highSpeedNorm * 0.35) * Math.min(1.28, 0.9 + combinedGrip * 0.14),
    lateralDamping: (9.2 + highSpeedNorm * 3.0) * (1 + suspBonus * 0.65),
    maxTiltRad: ((3.6 - highSpeedNorm * 0.9) * Math.PI) / 180,
  };
}

/**
 * Computes aerodynamic drafting (Hava Koridoru) intensity when tucked closely behind
 * a traffic car or rival in the same lane at > 100 km/h.
 */
export function computeSlipstreamFactor(
  playerDistanceM: number,
  playerLateralY: number,
  playerSpeedKmh: number,
  traffic: ReadonlyArray<TrafficCarEntity>,
  rival?: { distanceM: number; lane: number; bodyStyle: CarBodyStyle } | null
): SlipstreamResult {
  if (playerSpeedKmh < 100) {
    return {
      factor: 0,
      aeroDragMultiplier: 1,
      extraAccelMs2: 0,
      leadCarId: null,
      leadCarDistanceM: null,
      leadCarLane: null,
    };
  }

  let bestGap = Infinity;
  let bestId: number | null = null;
  let bestDist: number | null = null;
  let bestLane: number | null = null;

  for (const tc of traffic) {
    if (Math.abs(tc.visualLane - playerLateralY) > 0.44) continue;
    const gap = tc.distanceM - playerDistanceM;
    if (gap >= 4.2 && gap <= 23 && gap < bestGap) {
      bestGap = gap;
      bestId = tc.id;
      bestDist = tc.distanceM;
      bestLane = tc.visualLane;
    }
  }

  if (rival && Math.abs(rival.lane - playerLateralY) <= 0.44) {
    const gap = rival.distanceM - playerDistanceM;
    if (gap >= 4.2 && gap <= 23 && gap < bestGap) {
      bestGap = gap;
      bestId = -1;
      bestDist = rival.distanceM;
      bestLane = rival.lane;
    }
  }

  if (bestDist === null) {
    return {
      factor: 0,
      aeroDragMultiplier: 1,
      extraAccelMs2: 0,
      leadCarId: null,
      leadCarDistanceM: null,
      leadCarLane: null,
    };
  }

  // Peak drafting between 6m and 14m, fading cleanly out to 23m
  const normalized =
    bestGap <= 14
      ? Math.max(0.25, Math.min(1, (bestGap - 3.5) / 4.5))
      : Math.max(0, 1 - (bestGap - 14) / 9);

  return {
    factor: normalized,
    aeroDragMultiplier: 1 - normalized * 0.42,
    extraAccelMs2: normalized * 0.95,
    leadCarId: bestId,
    leadCarDistanceM: bestDist,
    leadCarLane: bestLane,
  };
}

/**
 * Evaluates tight per-model bumper collision and clean near-miss detection.
 */
export function evaluateTrafficInteraction(
  playerBodyStyle: CarBodyStyle,
  playerDistanceM: number,
  playerLateralY: number,
  playerSpeedMs: number,
  tc: TrafficCarEntity
): TrafficInteractionResult {
  const playerLenM = getVehicleVisualLengthM(playerBodyStyle, playerLateralY);
  const trafficLenM = getVehicleVisualLengthM(tc.bodyStyle, tc.visualLane);
  const halfCombinedLenM = (playerLenM + trafficLenM) * 0.5;
  const relDist = tc.distanceM - playerDistanceM;
  const lateralDist = Math.abs(playerLateralY - tc.visualLane);
  const closingSpeedKmh = Math.max(0, (playerSpeedMs - tc.speedMs) * 3.6);

  const collided =
    lateralDist < 0.38 && Math.abs(relDist) < halfCombinedLenM * 0.86;

  const playerSpeedKmh = playerSpeedMs * 3.6;
  const nearMiss =
    !collided &&
    !tc.nearMissAwarded &&
    playerSpeedKmh >= 100 &&
    lateralDist >= 0.38 &&
    lateralDist <= 1.2 &&
    relDist < -halfCombinedLenM * 0.35 &&
    relDist > -(halfCombinedLenM + 3.2);

  return {
    collided,
    nearMiss,
    closingSpeedKmh,
  };
}

/**
 * Shifts the camera anchor smoothly leftward as speed rises from 150 to 310+ km/h
 * so oncoming traffic ahead stays clearly readable.
 */
export function computeLookAheadAnchorX(speedKmh: number): number {
  const t = Math.max(0, Math.min(1, (speedKmh - 150) / 160));
  // 212 at <=150 km/h -> 142 at >=310 km/h
  return 212 - t * 70;
}
