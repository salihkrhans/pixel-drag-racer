import {
  BASE_IDEAL_TEMP_MAX_C,
  BASE_IDEAL_TEMP_MIN_C,
  BASE_TIRE_MU,
} from './PerformanceCalculator';
import type {
  Car,
  ComputedCarPerformance,
  EngineSpec,
  RaceControlInput,
  RaceDistanceId,
  RacePhase,
  TrackConditionId,
  VehicleTelemetryState,
} from '../types/game';

export const QUARTER_MILE_METERS = 402;
export const HALF_MILE_METERS = 804;
export const ONE_MILE_METERS = 1609;
export const AMBIENT_TIRE_TEMP_C = 30;
export const IDEAL_TIRE_TEMP_MIN_C = BASE_IDEAL_TEMP_MIN_C;
export const IDEAL_TIRE_TEMP_MAX_C = BASE_IDEAL_TEMP_MAX_C;
export const MAX_TIRE_TEMP_C = 135;

export interface RaceDistanceOption {
  id: RaceDistanceId;
  meters: number;
  labelTr: string;
  shortLabelTr: string;
  rewardMultiplier: number;
}

export const RACE_DISTANCE_OPTIONS: RaceDistanceOption[] = [
  {
    id: 'quarter',
    meters: QUARTER_MILE_METERS,
    labelTr: '1/4 MİL (402m)',
    shortLabelTr: '1/4 Mil',
    rewardMultiplier: 1.0,
  },
  {
    id: 'half',
    meters: HALF_MILE_METERS,
    labelTr: '1/2 MİL (804m)',
    shortLabelTr: '1/2 Mil',
    rewardMultiplier: 1.45,
  },
  {
    id: 'mile',
    meters: ONE_MILE_METERS,
    labelTr: '1 MİL (1609m)',
    shortLabelTr: '1 Mil',
    rewardMultiplier: 2.0,
  },
];

export interface TrackConditionOption {
  id: TrackConditionId;
  labelTr: string;
  gripMultiplier: number;
  isNight: boolean;
  isRain: boolean;
}

export const TRACK_CONDITION_OPTIONS: TrackConditionOption[] = [
  {
    id: 'day-dry',
    labelTr: 'Gündüz (Kuru)',
    gripMultiplier: 1.0,
    isNight: false,
    isRain: false,
  },
  {
    id: 'night-dry',
    labelTr: 'Gece (Kuru)',
    gripMultiplier: 1.0,
    isNight: true,
    isRain: false,
  },
  {
    id: 'night-rain',
    labelTr: 'Yağmurlu Gece (Islak)',
    gripMultiplier: 0.78,
    isNight: true,
    isRain: true,
  },
];

export function getDistanceOption(id: RaceDistanceId): RaceDistanceOption {
  return RACE_DISTANCE_OPTIONS.find((d) => d.id === id) ?? RACE_DISTANCE_OPTIONS[0];
}

export function getTrackConditionOption(id: TrackConditionId): TrackConditionOption {
  return (
    TRACK_CONDITION_OPTIONS.find((c) => c.id === id) ?? TRACK_CONDITION_OPTIONS[0]
  );
}

const AIR_DENSITY_KG_M3 = 1.225;
const GRAVITY_MS2 = 9.81;
const ROLLING_RESISTANCE_COEFF = 0.015;

export interface PhysicsStepContext {
  phase: RacePhase;
  raceElapsedFromGreenSec: number;
  allowForwardMotion: boolean;
  raceDistanceM?: number;
  surfaceGripMultiplier?: number;
  /** Multiplier for aerodynamic drag (< 1.0 when drafting in slipstream) */
  aeroDragMultiplier?: number;
  /** Enables gear-dependent highway engine braking on coasting */
  highwayEngineBraking?: boolean;
}

export interface PhysicsStepEvents {
  spawnTireSmoke: number; // 0..1 intensity
  triggeredBackfire: boolean;
  triggeredFalseStart: boolean;
  justCrossedFinish: boolean;
}

export interface AiRivalDriverConfig {
  reactionTimeSec: number;
  shiftRpmOffset: number;
  launchRpm: number;
}

/**
 * Creates a clean initial telemetry snapshot for a vehicle at the start line.
 */
export function createInitialVehicleState(
  car: Car,
  perf?: ComputedCarPerformance,
  initialTireTempC = AMBIENT_TIRE_TEMP_C,
  initialGear = 1
): VehicleTelemetryState {
  const engine = perf?.effectiveEngine ?? car.engine;
  const nosMaxSec = perf?.nosDurationSec ?? 0;

  return {
    distanceM: 0,
    speedMs: 0,
    rpm: engine.idleRpm,
    gear: initialGear,
    tireTempC: initialTireTempC,
    wheelSlip: 0,
    wheelAngleRad: 0,
    shiftTimerSec: 0,
    revLimiterActive: false,
    backfireTimerSec: 0,
    boostPsi: 0,
    nosRemainingSec: nosMaxSec,
    nosMaxSec,
    nosActive: false,
    hasLaunched: false,
    reactionTimeSec: null,
    finished: false,
    finishTimeSec: null,
    trapSpeedKmh: null,
  };
}

/**
 * Linearly interpolates engine torque (Nm) from the car's sorted torque curve.
 */
export function interpolateEngineTorque(engine: EngineSpec, rpm: number): number {
  const curve = engine.torqueCurve;
  if (curve.length === 0) return engine.peakTorqueNm;
  if (rpm <= curve[0].rpm) return curve[0].torqueNm;
  if (rpm >= curve[curve.length - 1].rpm) {
    return curve[curve.length - 1].torqueNm;
  }

  for (let i = 0; i < curve.length - 1; i++) {
    const p0 = curve[i];
    const p1 = curve[i + 1];
    if (rpm >= p0.rpm && rpm <= p1.rpm) {
      const span = p1.rpm - p0.rpm;
      const t = span > 0 ? (rpm - p0.rpm) / span : 0;
      return p0.torqueNm + (p1.torqueNm - p0.torqueNm) * t;
    }
  }
  return engine.peakTorqueNm;
}

/**
 * Returns tire grip multiplier based on temperature and the equipped tire's ideal window:
 * - Cold (30°C): ~0.60 grip -> prone to wheelspin
 * - Ideal window (default 85°C–105°C, widened by Semi-Slick/Drag Slick): 1.00–1.04 peak grip
 * - Overheated (>idealMax): gradual greasy drop down to 0.78
 */
export function computeTireGripFactor(
  tireTempC: number,
  idealMinC = BASE_IDEAL_TEMP_MIN_C,
  idealMaxC = BASE_IDEAL_TEMP_MAX_C
): number {
  if (tireTempC < idealMinC) {
    const norm = Math.max(
      0,
      (tireTempC - AMBIENT_TIRE_TEMP_C) / Math.max(1, idealMinC - AMBIENT_TIRE_TEMP_C)
    );
    return 0.6 + norm * 0.4;
  }
  if (tireTempC <= idealMaxC) {
    const mid = (idealMinC + idealMaxC) * 0.5;
    const halfSpan = Math.max(1, (idealMaxC - idealMinC) * 0.5);
    const dist = Math.abs(tireTempC - mid) / halfSpan;
    return 1.04 - dist * 0.04;
  }
  const overheatNorm = Math.min(
    1,
    (tireTempC - idealMaxC) / Math.max(1, MAX_TIRE_TEMP_C - idealMaxC)
  );
  return 1.0 - overheatNorm * 0.22;
}

/**
 * Attempts a gear change (delta = +1 or -1).
 * Applies clutch/shift delay and triggers exhaust backfire flames on high-RPM upshifts.
 */
export function shiftVehicleGear(
  car: Car,
  state: VehicleTelemetryState,
  delta: 1 | -1,
  perf?: ComputedCarPerformance
): boolean {
  const engine = perf?.effectiveEngine ?? car.engine;
  const backfireBonus = perf?.backfireBonus ?? 0;
  const maxGear = car.gearbox.gearRatios.length;
  const targetGear = Math.max(0, Math.min(maxGear, state.gear + delta));
  if (targetGear === state.gear) return false;

  const prevGear = state.gear;
  // Upgraded exhausts/turbos lower the RPM threshold and intensify backfire flame bursts
  const thresholdRatio = Math.max(0.62, 0.78 - backfireBonus * 0.16);
  const highRpmUpshift =
    delta > 0 && prevGear >= 1 && state.rpm >= engine.redlineRpm * thresholdRatio;

  state.gear = targetGear;

  if (prevGear >= 1 && targetGear >= 1) {
    const shiftMs = perf?.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs;
    state.shiftTimerSec = shiftMs / 1000;
    // Brief turbo blow-off pressure drop between shifts
    state.boostPsi *= 0.45;
  }

  if (highRpmUpshift) {
    state.backfireTimerSec = 0.24 + backfireBonus * 0.14;
  }

  return true;
}

/**
 * Advances longitudinal drag physics for a single vehicle by one fixed 60 FPS step.
 */
export function stepVehiclePhysics(
  car: Car,
  state: VehicleTelemetryState,
  input: RaceControlInput,
  dt: number,
  ctx: PhysicsStepContext,
  perf?: ComputedCarPerformance
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    spawnTireSmoke: 0,
    triggeredBackfire: false,
    triggeredFalseStart: false,
    justCrossedFinish: false,
  };

  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));
  const nosPressed = Boolean(input.nos);

  const engine = perf?.effectiveEngine ?? car.engine;
  const gearbox = car.gearbox;
  const totalWeightKg = perf?.totalWeightKg ?? car.weightKg;
  const tireGripMu = perf?.tireGripMu ?? BASE_TIRE_MU;
  const idealMinC = perf?.idealTireTempMinC ?? BASE_IDEAL_TEMP_MIN_C;
  const idealMaxC = perf?.idealTireTempMaxC ?? BASE_IDEAL_TEMP_MAX_C;
  const maxBoostPsi = perf?.maxBoostPsi ?? 0;
  const nosBonusHp = perf?.nosBonusHp ?? 0;

  state.nosActive = false;

  if (state.backfireTimerSec > 0) {
    state.backfireTimerSec = Math.max(0, state.backfireTimerSec - dt);
  }
  if (state.shiftTimerSec > 0) {
    state.shiftTimerSec = Math.max(0, state.shiftTimerSec - dt);
  }

  const activeGearRatio = state.gear >= 1 ? gearbox.gearRatios[state.gear - 1] : 0;
  const totalRatio = activeGearRatio * gearbox.finalDrive;

  // Live Turbo PSI Spool Helper
  const updateTurboSpool = (underLoad: boolean) => {
    if (maxBoostPsi <= 0) {
      state.boostPsi = 0;
      return;
    }
    const rpmSpool = Math.max(0, Math.min(1, (state.rpm - 2200) / 3000));
    const loadMult = underLoad ? 1.0 : 0.45;
    const targetPsi =
      throttle > 0.1 && state.shiftTimerSec <= 0
        ? maxBoostPsi * rpmSpool * throttle * loadMult
        : 0;
    const spoolRate = targetPsi > state.boostPsi ? 5.2 : 9.5;
    state.boostPsi += (targetPsi - state.boostPsi) * Math.min(1, dt * spoolRate);
  };

  // --- STAGE 1: BURNOUT BOX SIMULATION ---
  if (ctx.phase === 'burnout') {
    const isLineLockBurnout = throttle > 0.2 && brake > 0.2 && state.gear >= 1;
    if (isLineLockBurnout) {
      const targetRpm =
        engine.idleRpm + throttle * (engine.redlineRpm - engine.idleRpm) * 0.94;
      state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * 8);
      applyRevLimiter(engine, state);

      const slipIntensity = Math.min(
        1,
        Math.max(0.25, (state.rpm - 2200) / (engine.redlineRpm - 2200))
      );
      state.wheelSlip = slipIntensity;
      const wheelAngularVel = 24 + slipIntensity * 58;
      state.wheelAngleRad = (state.wheelAngleRad + wheelAngularVel * dt) % (Math.PI * 2);

      state.tireTempC = Math.min(
        MAX_TIRE_TEMP_C,
        state.tireTempC + (11 + slipIntensity * 14) * dt
      );
      events.spawnTireSmoke = slipIntensity;
      updateTurboSpool(true);
    } else {
      const freeRevTarget =
        throttle > 0.05
          ? engine.idleRpm + throttle * (engine.redlineRpm - engine.idleRpm) * 0.72
          : engine.idleRpm;
      const revRate = throttle > 0.05 ? 6.5 : 4.2;
      state.rpm += (freeRevTarget - state.rpm) * Math.min(1, dt * revRate);
      applyRevLimiter(engine, state);
      state.wheelSlip = Math.max(0, state.wheelSlip - dt * 4);
      state.tireTempC = Math.max(AMBIENT_TIRE_TEMP_C, state.tireTempC - 1.4 * dt);
      updateTurboSpool(false);
    }

    state.speedMs = 0;
    state.distanceM = 0;
    return events;
  }

  // --- STAGE 2: CHRISTMAS TREE STAGING ---
  if (ctx.phase === 'staging') {
    state.tireTempC = Math.max(AMBIENT_TIRE_TEMP_C, state.tireTempC - 0.45 * dt);
    state.wheelSlip = 0;
    state.speedMs = 0;
    state.distanceM = 0;

    if (!ctx.allowForwardMotion && state.gear >= 1 && throttle > 0.35 && brake < 0.25) {
      events.triggeredFalseStart = true;
      return events;
    }

    const canRevInPlace = state.gear === 0 || brake >= 0.25;
    if (canRevInPlace && throttle > 0.05) {
      const capRpm =
        state.gear >= 1 ? engine.redlineRpm * 0.8 : engine.redlineRpm * 0.98;
      const targetRpm = engine.idleRpm + throttle * (capRpm - engine.idleRpm);
      state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * 9);
      applyRevLimiter(engine, state);
      updateTurboSpool(state.gear >= 1);
    } else {
      state.rpm += (engine.idleRpm - state.rpm) * Math.min(1, dt * 5);
      state.revLimiterActive = false;
      updateTurboSpool(false);
    }
    return events;
  }

  // --- FALSE START FREEZE / COAST ---
  if (ctx.phase === 'false_start') {
    state.rpm += (engine.idleRpm - state.rpm) * Math.min(1, dt * 5);
    state.revLimiterActive = false;
    state.wheelSlip = 0;
    state.boostPsi = Math.max(0, state.boostPsi - 18 * dt);
    state.speedMs = Math.max(0, state.speedMs - 14 * dt);
    state.distanceM += state.speedMs * dt;
    state.wheelAngleRad =
      (state.wheelAngleRad + (state.speedMs / car.wheelRadiusM) * dt) % (Math.PI * 2);
    return events;
  }

  // --- STAGE 3 & POST-FINISH COAST: FULL LONGITUDINAL DYNAMICS ---
  const effectiveThrottle = state.finished ? 0 : throttle;
  const effectiveBrake = state.finished ? 0.32 : brake;

  // Brake hold at standstill (e.g. holding brake on the start line until releasing to launch)
  if (effectiveBrake >= 0.35 && state.speedMs < 0.25) {
    state.speedMs = 0;
    state.wheelSlip = 0;
    const capRpm =
      state.gear >= 1 ? engine.redlineRpm * 0.82 : engine.redlineRpm * 0.98;
    const holdRpm =
      effectiveThrottle > 0.05
        ? engine.idleRpm + effectiveThrottle * (capRpm - engine.idleRpm)
        : engine.idleRpm;
    state.rpm += (holdRpm - state.rpm) * Math.min(1, dt * 10);
    applyRevLimiter(engine, state);
    updateTurboSpool(effectiveThrottle > 0.2);
    return events;
  }

  // Record launch & reaction time on first forward engagement after green light
  if (
    !state.hasLaunched &&
    ctx.phase === 'racing' &&
    state.gear >= 1 &&
    effectiveThrottle > 0.15 &&
    effectiveBrake < 0.35
  ) {
    state.hasLaunched = true;
    state.reactionTimeSec = Math.max(0.001, ctx.raceElapsedFromGreenSec);
  }

  const wheelRpmFromGround =
    (state.speedMs / (2 * Math.PI * car.wheelRadiusM)) * 60;
  const coupledEngineRpm =
    state.gear >= 1 ? wheelRpmFromGround * totalRatio : engine.idleRpm;

  const clutchDisengaged = state.gear === 0 || state.shiftTimerSec > 0;
  let driveForceN = 0;

  if (clutchDisengaged) {
    state.wheelSlip = Math.max(0, state.wheelSlip - dt * 5);
    updateTurboSpool(false);
    if (state.gear === 0) {
      const targetRpm =
        engine.idleRpm + effectiveThrottle * (engine.redlineRpm - engine.idleRpm);
      const rate = effectiveThrottle > 0.05 ? 9.5 : 4.2;
      state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * rate);
      applyRevLimiter(engine, state);
    } else {
      const syncTarget = Math.max(engine.idleRpm, coupledEngineRpm);
      state.rpm += (syncTarget - state.rpm) * Math.min(1, dt * 11);
      state.revLimiterActive = false;
    }
  } else {
    if (state.rpm >= engine.redlineRpm) {
      state.revLimiterActive = true;
    } else if (state.rpm < engine.redlineRpm - 180) {
      state.revLimiterActive = false;
    }

    updateTurboSpool(effectiveThrottle > 0.15);

    // Check active NOS injection
    const canFireNos =
      ctx.phase === 'racing' &&
      !state.finished &&
      nosPressed &&
      nosBonusHp > 0 &&
      state.nosRemainingSec > 0 &&
      effectiveThrottle > 0.25 &&
      !state.revLimiterActive;

    let nosExtraTorqueNm = 0;
    if (canFireNos) {
      state.nosActive = true;
      state.nosRemainingSec = Math.max(0, state.nosRemainingSec - dt);
      // Convert NOS BG shot cleanly to torque at active RPM
      nosExtraTorqueNm = (nosBonusHp * 7023.5) / Math.max(2800, state.rpm);
    }

    const rawTorqueNm = interpolateEngineTorque(engine, state.rpm) + nosExtraTorqueNm;
    const engineTorqueNm = state.revLimiterActive
      ? rawTorqueNm * 0.12
      : rawTorqueNm * effectiveThrottle;

    const engineBrakeTorqueNm =
      effectiveThrottle < 0.05 && state.speedMs > 1
        ? ctx.highwayEngineBraking && state.speedMs > 2.5
          ? -(22 + Math.max(0, 6 - state.gear) * 9)
          : -22
        : 0;

    // Drivetrain physics (FWD / RWD / AWD):
    // - AWD: Superior off-the-line launch traction (+26% grip below 110 km/h), slight 4% high-speed parasitic loss
    // - RWD: Dynamic rear weight-transfer grip bonus under hard acceleration (shines in high-HP builds)
    // - FWD: Lightweight front-bias handling; weight shifts off front axle on launch, strong top-end efficiency
    const speedKmh = state.speedMs * 3.6;
    const drivetrainTopEndMult =
      car.drivetrain === 'AWD' && speedKmh > 145
        ? 0.96
        : car.drivetrain === 'FWD' && speedKmh > 120
          ? 1.02
          : 1.0;

    const netEngineTorqueNm = engineTorqueNm + engineBrakeTorqueNm;
    const effDrivetrain =
      perf?.effectiveDrivetrainEfficiency ?? gearbox.drivetrainEfficiency;
    const requestedWheelForceN =
      ((netEngineTorqueNm * totalRatio * effDrivetrain) / car.wheelRadiusM) *
      drivetrainTopEndMult;

    const gripFactor = computeTireGripFactor(state.tireTempC, idealMinC, idealMaxC);
    const surfaceGripMult = ctx.surfaceGripMultiplier ?? 1.0;

    let drivetrainGripMult = 1.0;
    if (car.drivetrain === 'AWD') {
      // Superior AWD launch traction tapering smoothly above 110 km/h
      const lowSpeedBias = Math.max(0, 1 - speedKmh / 140);
      drivetrainGripMult = 1.08 + lowSpeedBias * 0.18;
    } else if (car.drivetrain === 'RWD') {
      // Dynamic rear weight-transfer grip bonus proportional to thrust load
      const loadFactor = Math.min(1, Math.max(0, requestedWheelForceN / (totalWeightKg * GRAVITY_MS2)));
      drivetrainGripMult = 1.04 + loadFactor * 0.14;
    } else {
      // FWD front weight-unloading penalty on hard launches, recovers cleanly at speed
      const launchUnload = Math.max(0, 1 - speedKmh / 75);
      drivetrainGripMult = 1.0 - launchUnload * 0.08;
    }

    const maxTractiveForceN =
      totalWeightKg *
      GRAVITY_MS2 *
      tireGripMu *
      gripFactor *
      surfaceGripMult *
      drivetrainGripMult;

    const launchSlipPenalty =
      car.drivetrain === 'AWD'
        ? 1.0
        : state.speedMs < 9 && state.rpm > 5400 && effectiveThrottle > 0.7
          ? car.drivetrain === 'FWD'
            ? 0.76
            : 0.84
          : 1.0;
    const effectiveMaxTractionN = maxTractiveForceN * launchSlipPenalty;

    if (requestedWheelForceN > effectiveMaxTractionN && effectiveThrottle > 0.25) {
      const excessRatio =
        (requestedWheelForceN - effectiveMaxTractionN) /
        Math.max(1, effectiveMaxTractionN);
      state.wheelSlip = Math.min(1, 0.2 + excessRatio * 0.78);
      driveForceN = effectiveMaxTractionN * (0.9 - state.wheelSlip * 0.14);

      state.tireTempC = Math.min(
        MAX_TIRE_TEMP_C,
        state.tireTempC + state.wheelSlip * 4.5 * dt
      );
      events.spawnTireSmoke = Math.min(0.85, state.wheelSlip * 0.9);
    } else {
      state.wheelSlip = Math.max(0, state.wheelSlip - dt * 5.5);
      driveForceN = requestedWheelForceN;
      state.tireTempC = Math.max(AMBIENT_TIRE_TEMP_C, state.tireTempC - 0.6 * dt);
    }

    const slipRpmBoost = state.wheelSlip * 1850;
    const clutchSlipFloor =
      state.speedMs < 7 && effectiveThrottle > 0.2
        ? Math.max(coupledEngineRpm, 2400 + effectiveThrottle * 2400)
        : Math.max(engine.idleRpm, coupledEngineRpm);

    const targetEngagedRpm = clutchSlipFloor + slipRpmBoost;
    const rpmTrackRate = state.wheelSlip > 0.1 ? 14 : 22;
    state.rpm += (targetEngagedRpm - state.rpm) * Math.min(1, dt * rpmTrackRate);
    applyRevLimiter(engine, state);
  }

  const aeroDragN =
    0.5 *
    AIR_DENSITY_KG_M3 *
    car.dragCoefficient *
    car.frontalAreaM2 *
    state.speedMs *
    state.speedMs *
    (ctx.aeroDragMultiplier ?? 1.0);

  const rollingResistN =
    state.speedMs > 0.05 ? ROLLING_RESISTANCE_COEFF * totalWeightKg * GRAVITY_MS2 : 0;

  const brakeForceN =
    state.speedMs > 0.02 ? effectiveBrake * totalWeightKg * GRAVITY_MS2 * 0.95 : 0;

  const netForceN = driveForceN - aeroDragN - rollingResistN - brakeForceN;
  const accelMs2 = netForceN / totalWeightKg;

  const prevDistanceM = state.distanceM;
  state.speedMs = Math.max(0, state.speedMs + accelMs2 * dt);
  state.distanceM += state.speedMs * dt;

  const wheelAngularVel =
    (state.speedMs / car.wheelRadiusM) * (1 + state.wheelSlip * 0.75) +
    state.wheelSlip * 12;
  state.wheelAngleRad = (state.wheelAngleRad + wheelAngularVel * dt) % (Math.PI * 2);

  const targetDistanceM = ctx.raceDistanceM ?? QUARTER_MILE_METERS;
  if (!state.finished && state.distanceM >= targetDistanceM && ctx.phase === 'racing') {
    const stepDist = Math.max(0.0001, state.distanceM - prevDistanceM);
    const frac = Math.max(0, Math.min(1, (targetDistanceM - prevDistanceM) / stepDist));
    const exactTotalSec = ctx.raceElapsedFromGreenSec - dt * (1 - frac);
    const rt = state.reactionTimeSec ?? 0.2;

    state.finished = true;
    state.finishTimeSec = Math.max(0.1, exactTotalSec - rt);
    state.trapSpeedKmh = state.speedMs * 3.6;
    events.justCrossedFinish = true;
  }

  if (state.backfireTimerSec > 0.2) {
    events.triggeredBackfire = true;
  }

  return events;
}

/**
 * Generates a realistic, fair AI driver config (no rubber-banding).
 */
export function createAiRivalDriverConfig(): AiRivalDriverConfig {
  return {
    reactionTimeSec: 0.21 + Math.random() * 0.12,
    shiftRpmOffset: 180 + Math.random() * 140,
    launchRpm: 4200 + Math.random() * 600,
  };
}

/**
 * Computes pure physics-driven control inputs for the tier-matched AI rival car.
 * Uses the exact same DragPhysicsEngine step with zero artificial catch-up.
 */
export function computeAiRivalInput(
  rivalCar: Car,
  rivalPerf: ComputedCarPerformance,
  rivalState: VehicleTelemetryState,
  driver: AiRivalDriverConfig,
  phase: RacePhase,
  raceElapsedFromGreenSec: number
): RaceControlInput {
  if (phase === 'burnout') {
    if (rivalState.tireTempC < 90) {
      return { throttle: 0.78, brake: 1, nos: false };
    }
    return { throttle: 0, brake: 1, nos: false };
  }

  if (phase === 'staging') {
    const throttleForLaunch = rivalState.rpm < driver.launchRpm ? 0.65 : 0.35;
    return { throttle: throttleForLaunch, brake: 1, nos: false };
  }

  if (phase !== 'racing' || rivalState.finished) {
    return { throttle: 0, brake: rivalState.finished ? 0.35 : 1, nos: false };
  }

  if (raceElapsedFromGreenSec < driver.reactionTimeSec) {
    return { throttle: 0.5, brake: 1, nos: false };
  }

  const shiftPoint = rivalPerf.effectiveEngine.redlineRpm - driver.shiftRpmOffset;
  if (
    rivalState.gear >= 1 &&
    rivalState.gear < rivalCar.gearbox.gearRatios.length &&
    rivalState.shiftTimerSec <= 0 &&
    rivalState.rpm >= shiftPoint
  ) {
    shiftVehicleGear(rivalCar, rivalState, 1, rivalPerf);
  }

  // Higher-tier rivals trigger NOS once traction stabilizes in 3rd gear
  const useNos =
    rivalState.nosRemainingSec > 0 &&
    rivalState.gear >= 3 &&
    rivalState.distanceM >= 115;

  return { throttle: 1, brake: 0, nos: useNos };
}

function applyRevLimiter(engine: EngineSpec, state: VehicleTelemetryState): void {
  if (state.rpm >= engine.redlineRpm) {
    state.revLimiterActive = true;
    if (state.rpm >= engine.redlineRpm + 90) {
      state.rpm = engine.redlineRpm - 240;
    }
  } else if (state.rpm < engine.redlineRpm - 260) {
    state.revLimiterActive = false;
  }
}
