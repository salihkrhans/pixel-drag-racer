import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import {
  computeAiRivalInput,
  createAiRivalDriverConfig,
  createInitialVehicleState,
  shiftVehicleGear,
  stepVehiclePhysics,
  type AiRivalDriverConfig,
} from '../engine/DragPhysicsEngine';
import { GameLoop } from '../engine/GameLoop';
import {
  computeCarPerformance,
  createTierMatchedRivalCar,
} from '../engine/PerformanceCalculator';
import {
  HighwayRenderer,
  type GuardrailSpark,
  type HighwayFloatingPopup,
  type TrafficCarEntity,
  type TrafficVehicleKind,
} from '../graphics/HighwayRenderer';
import type {
  Car,
  ComputedCarPerformance,
  PerformanceClass,
  VehicleTelemetryState,
} from '../types/game';

interface HighwayScreenProps {
  car: Car;
  onAddCash: (amount: number) => void;
}

type RollRaceState = 'none' | 'alongside' | 'countdown' | 'racing';

interface HighwayHudSnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  boostPsi: number;
  nosRemainingSec: number;
  nosMaxSec: number;
  nosActive: boolean;
  lateralY: number;
  comboCount: number;
  comboTimerSec: number;
  sessionCashEarned: number;
  rollState: RollRaceState;
  rollPrizeCash: number;
  rollProgressM: number;
  rollRivalName: string;
  rollResultBanner: { won: boolean; text: string } | null;
}

const ROLL_SPRINT_DISTANCE_M = 400;

// Smooth analog lateral steering constants (continuous 3-lane highway span)
const LATERAL_MIN = -0.18; // Top concrete Jersey barrier contact
const LATERAL_MAX = 2.18; // Bottom concrete Jersey barrier contact
const LATERAL_ACCEL = 8.4; // units/s^2 when steering held
const MAX_LATERAL_VEL = 2.15; // max lateral velocity (units/s)
const LATERAL_DAMPING = 9.5; // realistic tire lateral damping when input released
const MAX_STEER_TILT_RAD = (3.6 * Math.PI) / 180; // ±3.6° subtle visual chassis yaw

const TRAFFIC_PALETTE: Array<{ body: string; roof: string; kind: TrafficVehicleKind }> = [
  { body: '#64748b', roof: '#94a3b8', kind: 'sedan' },
  { body: '#cbd5e1', roof: '#e2e8f0', kind: 'hatch' },
  { body: '#d97706', roof: '#f59e0b', kind: 'sedan' },
  { body: '#334155', roof: '#475569', kind: 'van' },
  { body: '#7f1d1d', roof: '#991b1b', kind: 'sedan' },
  { body: '#1e3a8a', roof: '#1d4ed8', kind: 'hatch' },
];

function getRollRacePrize(perfClass: PerformanceClass): number {
  switch (perfClass) {
    case 'R2':
    case 'X':
      return 2200;
    case 'S':
      return 1900;
    case 'A':
      return 1450;
    case 'B':
      return 1050;
    case 'C':
      return 800;
    default:
      return 600;
  }
}

function getLaneZoneLabelTr(lateralY: number): string {
  if (lateralY < 0.52) return 'SOL / ÜST ŞERİT';
  if (lateralY > 1.48) return 'SAĞ / ALT ŞERİT';
  return 'ORTA ŞERİT';
}

export function HighwayScreen({ car, onAddCash }: HighwayScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerPerf = useMemo(() => computeCarPerformance(car), [car]);
  const rollPrize = useMemo(
    () => getRollRacePrize(playerPerf.performanceClass),
    [playerPerf.performanceClass]
  );

  const [steerUpPressed, setSteerUpPressed] = useState(false);
  const [steerDownPressed, setSteerDownPressed] = useState(false);
  const [gasPressed, setGasPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [nosPressed, setNosPressed] = useState(false);

  const [hud, setHud] = useState<HighwayHudSnapshot>(() => ({
    speedKmh: 60,
    rpm: playerPerf.effectiveEngine.idleRpm,
    gear: 2,
    boostPsi: 0,
    nosRemainingSec: playerPerf.nosDurationSec,
    nosMaxSec: playerPerf.nosDurationSec,
    nosActive: false,
    lateralY: 1.0,
    comboCount: 0,
    comboTimerSec: 0,
    sessionCashEarned: 0,
    rollState: 'none',
    rollPrizeCash: rollPrize,
    rollProgressM: 0,
    rollRivalName: '',
    rollResultBanner: null,
  }));

  const carRef = useRef(car);
  const perfRef = useRef(playerPerf);
  const rollPrizeRef = useRef(rollPrize);
  const onAddCashRef = useRef(onAddCash);

  useEffect(() => {
    carRef.current = car;
    perfRef.current = playerPerf;
    rollPrizeRef.current = rollPrize;
  }, [car, playerPerf, rollPrize]);

  useEffect(() => {
    onAddCashRef.current = onAddCash;
  }, [onAddCash]);

  const simRef = useRef<{
    playerState: VehicleTelemetryState;
    lateralY: number;
    lateralVelocity: number;
    sparks: GuardrailSpark[];
    collisionBlinkSec: number;
    headlightFlashSec: number;
    traffic: TrafficCarEntity[];
    nextTrafficId: number;
    spawnAccumSec: number;
    comboCount: number;
    comboTimerSec: number;
    sessionCashEarned: number;
    popups: HighwayFloatingPopup[];
    nextPopupId: number;
    // Rolling-start street race state
    rollState: RollRaceState;
    rivalSpawnCooldownSec: number;
    rivalCar: Car | null;
    rivalPerf: ComputedCarPerformance | null;
    rivalState: VehicleTelemetryState | null;
    rivalDriver: AiRivalDriverConfig;
    rivalTargetLane: number;
    rivalVisualLane: number;
    rollCountdownSec: number;
    lastCountdownInt: number;
    rollStartDistanceM: number;
    rollFinishDistanceM: number | null;
    rollResultBanner: { won: boolean; text: string } | null;
    rollResultTimerSec: number;
    keys: {
      steerUp: boolean;
      steerDown: boolean;
      gas: boolean;
      brake: boolean;
      nos: boolean;
    };
    pointer: {
      steerUp: boolean;
      steerDown: boolean;
      gas: boolean;
      brake: boolean;
      nos: boolean;
    };
  }>({
    playerState: createInitialVehicleState(car, playerPerf, 92, 2),
    lateralY: 1.0,
    lateralVelocity: 0,
    sparks: [],
    collisionBlinkSec: 0,
    headlightFlashSec: 0,
    traffic: [],
    nextTrafficId: 1,
    spawnAccumSec: 0,
    comboCount: 0,
    comboTimerSec: 0,
    sessionCashEarned: 0,
    popups: [],
    nextPopupId: 1,
    rollState: 'none',
    rivalSpawnCooldownSec: 7.5,
    rivalCar: null,
    rivalPerf: null,
    rivalState: null,
    rivalDriver: createAiRivalDriverConfig(),
    rivalTargetLane: 0,
    rivalVisualLane: 0,
    rollCountdownSec: 0,
    lastCountdownInt: 4,
    rollStartDistanceM: 0,
    rollFinishDistanceM: null,
    rollResultBanner: null,
    rollResultTimerSec: 0,
    keys: { steerUp: false, steerDown: false, gas: false, brake: false, nos: false },
    pointer: { steerUp: false, steerDown: false, gas: false, brake: false, nos: false },
  });

  const ensureAudio = useCallback(() => {
    soundEngine.unlock();
    soundEngine.startEngine();
  }, []);

  const pushPopup = useCallback((text: string, color: string) => {
    const sim = simRef.current;
    sim.popups.push({
      id: sim.nextPopupId++,
      text,
      color,
      age: 0,
      maxAge: 1.35,
    });
    if (sim.popups.length > 6) {
      sim.popups.shift();
    }
  }, []);

  const handleShift = useCallback(
    (delta: 1 | -1) => {
      ensureAudio();
      const sim = simRef.current;
      const prevBoost = sim.playerState.boostPsi;
      const shifted = shiftVehicleGear(
        carRef.current,
        sim.playerState,
        delta,
        perfRef.current
      );
      if (shifted && delta > 0) {
        if (perfRef.current.maxBoostPsi > 0 && prevBoost > 2.5) {
          soundEngine.playTurboBov(prevBoost);
        }
        if (sim.playerState.backfireTimerSec > 0.18) {
          soundEngine.playExhaustBackfire();
        }
      }
    },
    [ensureAudio]
  );

  const handleFlashHeadlightsRollRace = useCallback(() => {
    ensureAudio();
    const sim = simRef.current;
    sim.headlightFlashSec = 0.6;
    if (sim.rollState !== 'alongside' || !sim.rivalState || !sim.rivalCar) return;

    const rollingSpeedMs = Math.max(sim.playerState.speedMs, 60 / 3.6);
    sim.playerState.speedMs = rollingSpeedMs;
    sim.rivalState.speedMs = rollingSpeedMs;
    sim.rivalState.distanceM = sim.playerState.distanceM;
    sim.rivalState.gear = Math.max(2, sim.playerState.gear);
    sim.rollState = 'countdown';
    sim.rollCountdownSec = 3.0;
    sim.lastCountdownInt = 4;
    pushPopup('SELEKTÖR! ROLL YARIŞ BAŞLIYOR!', '#fde047');
  }, [ensureAudio, pushPopup]);

  // Reset cruise cleanly when active car changes
  useEffect(() => {
    const sim = simRef.current;
    sim.playerState = createInitialVehicleState(car, playerPerf, 92, 2);
    sim.playerState.speedMs = 60 / 3.6;
    sim.lateralY = 1.0;
    sim.lateralVelocity = 0;
    sim.sparks = [];
    sim.traffic = [];
    sim.comboCount = 0;
    sim.comboTimerSec = 0;
    sim.rollState = 'none';
    sim.rivalCar = null;
    sim.rivalState = null;
    sim.rollFinishDistanceM = null;
  }, [car.id, playerPerf]);

  // Conflict-free Analog Controls:
  // W / ArrowUp = Sola Kay (Yukarı), S / ArrowDown = Sağa Kay (Aşağı)
  // D / ArrowRight = Gaz, A / ArrowLeft = Fren, E = Vites+, Q = Vites-, Space = NOS, F = Selektör
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (
        key === 'arrowup' ||
        key === 'arrowdown' ||
        key === 'arrowleft' ||
        key === 'arrowright' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      if (key === 'w' || key === 'arrowup') {
        ensureAudio();
        simRef.current.keys.steerUp = true;
        setSteerUpPressed(true);
      } else if (key === 's' || key === 'arrowdown') {
        ensureAudio();
        simRef.current.keys.steerDown = true;
        setSteerDownPressed(true);
      } else if (key === 'd' || key === 'arrowright') {
        ensureAudio();
        simRef.current.keys.gas = true;
        setGasPressed(true);
      } else if (key === 'a' || key === 'arrowleft') {
        ensureAudio();
        simRef.current.keys.brake = true;
        setBrakePressed(true);
      } else if (key === 'e' && !e.repeat) {
        handleShift(1);
      } else if (key === 'q' && !e.repeat) {
        handleShift(-1);
      } else if (e.code === 'Space') {
        ensureAudio();
        simRef.current.keys.nos = true;
        setNosPressed(true);
      } else if (key === 'f' && !e.repeat) {
        handleFlashHeadlightsRollRace();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w' || key === 'arrowup') {
        simRef.current.keys.steerUp = false;
        setSteerUpPressed(simRef.current.pointer.steerUp);
      } else if (key === 's' || key === 'arrowdown') {
        simRef.current.keys.steerDown = false;
        setSteerDownPressed(simRef.current.pointer.steerDown);
      } else if (key === 'd' || key === 'arrowright') {
        simRef.current.keys.gas = false;
        setGasPressed(simRef.current.pointer.gas);
      } else if (key === 'a' || key === 'arrowleft') {
        simRef.current.keys.brake = false;
        setBrakePressed(simRef.current.pointer.brake);
      } else if (e.code === 'Space') {
        simRef.current.keys.nos = false;
        setNosPressed(simRef.current.pointer.nos);
      }
    };

    const onBlur = () => {
      simRef.current.keys = {
        steerUp: false,
        steerDown: false,
        gas: false,
        brake: false,
        nos: false,
      };
      simRef.current.pointer = {
        steerUp: false,
        steerDown: false,
        gas: false,
        brake: false,
        nos: false,
      };
      setSteerUpPressed(false);
      setSteerDownPressed(false);
      setGasPressed(false);
      setBrakePressed(false);
      setNosPressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [ensureAudio, handleShift, handleFlashHeadlightsRollRace]);

  // 60 FPS Continuous Highway Simulation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const renderer = new HighwayRenderer();
    let hudSyncAccum = 0;

    simRef.current.playerState.speedMs = 60 / 3.6;
    simRef.current.playerState.gear = 2;

    const spawnGuardrailSparks = (isTopWall: boolean, speedMs: number) => {
      if (speedMs < 8) return;
      const sim = simRef.current;
      const sparkY = isTopWall ? 232 : 412;
      const count = speedMs > 30 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        sim.sparks.push({
          x: 155 + Math.random() * 88,
          y: sparkY + (Math.random() - 0.5) * 4,
          vx: -140 - speedMs * 4.2 - Math.random() * 90,
          vy: (isTopWall ? 1 : -1) * (18 + Math.random() * 54),
          age: 0,
          maxAge: 0.18 + Math.random() * 0.14,
        });
      }
      if (sim.sparks.length > 48) {
        sim.sparks.splice(0, sim.sparks.length - 48);
      }
    };

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const sim = simRef.current;
        const pCar = carRef.current;
        const pPerf = perfRef.current;

        // 1. Smooth Continuous Analog Lateral Steering Physics
        const steerUp = sim.keys.steerUp || sim.pointer.steerUp;
        const steerDown = sim.keys.steerDown || sim.pointer.steerDown;
        const steerInput = (steerDown ? 1 : 0) - (steerUp ? 1 : 0);

        // Steering responsiveness scales gently with road speed
        const speedResponsiveness = Math.max(
          0.35,
          Math.min(1.0, sim.playerState.speedMs / 16)
        );

        if (steerInput !== 0) {
          sim.lateralVelocity += steerInput * LATERAL_ACCEL * speedResponsiveness * dt;
          sim.lateralVelocity = Math.max(
            -MAX_LATERAL_VEL,
            Math.min(MAX_LATERAL_VEL, sim.lateralVelocity)
          );
        } else {
          // Realistic tire lateral damping: settles smoothly onto current line with zero snap
          sim.lateralVelocity *= Math.exp(-LATERAL_DAMPING * dt);
          if (Math.abs(sim.lateralVelocity) < 0.015) {
            sim.lateralVelocity = 0;
          }
        }

        sim.lateralY += sim.lateralVelocity * dt;

        // Clamp against top & bottom concrete Jersey barriers + guardrail scrape sparks
        if (sim.lateralY <= LATERAL_MIN) {
          sim.lateralY = LATERAL_MIN;
          if (steerUp || sim.lateralVelocity < -0.15) {
            spawnGuardrailSparks(true, sim.playerState.speedMs);
            sim.playerState.speedMs *= Math.max(0.95, 1 - dt * 0.35);
          }
          sim.lateralVelocity = Math.max(0, sim.lateralVelocity);
        } else if (sim.lateralY >= LATERAL_MAX) {
          sim.lateralY = LATERAL_MAX;
          if (steerDown || sim.lateralVelocity > 0.15) {
            spawnGuardrailSparks(false, sim.playerState.speedMs);
            sim.playerState.speedMs *= Math.max(0.95, 1 - dt * 0.35);
          }
          sim.lateralVelocity = Math.min(0, sim.lateralVelocity);
        }

        // Update guardrail scrape sparks
        for (let i = sim.sparks.length - 1; i >= 0; i--) {
          const sp = sim.sparks[i];
          sp.age += dt;
          if (sp.age >= sp.maxAge) {
            sim.sparks.splice(i, 1);
            continue;
          }
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy *= 0.94;
        }

        // Smooth rival lateral interpolation
        sim.rivalVisualLane +=
          (sim.rivalTargetLane - sim.rivalVisualLane) * Math.min(1, dt * 6.5);

        if (sim.collisionBlinkSec > 0) {
          sim.collisionBlinkSec = Math.max(0, sim.collisionBlinkSec - dt);
        }
        if (sim.headlightFlashSec > 0) {
          sim.headlightFlashSec = Math.max(0, sim.headlightFlashSec - dt);
        }
        if (sim.rollResultTimerSec > 0) {
          sim.rollResultTimerSec = Math.max(0, sim.rollResultTimerSec - dt);
          if (sim.rollResultTimerSec === 0) {
            sim.rollResultBanner = null;
          }
        }

        // Combo decay timer
        if (sim.comboTimerSec > 0) {
          sim.comboTimerSec = Math.max(0, sim.comboTimerSec - dt);
          if (sim.comboTimerSec === 0) {
            sim.comboCount = 0;
          }
        }

        // 2. Step Player Longitudinal Vehicle Physics
        const playerInput = {
          throttle: sim.keys.gas || sim.pointer.gas ? 1 : 0,
          brake: sim.keys.brake || sim.pointer.brake ? 1 : 0,
          nos: sim.keys.nos || sim.pointer.nos,
        };

        sim.playerState.tireTempC = 92;
        if (
          sim.rollState !== 'racing' &&
          !sim.playerState.nosActive &&
          sim.playerState.nosMaxSec > 0
        ) {
          sim.playerState.nosRemainingSec = Math.min(
            sim.playerState.nosMaxSec,
            sim.playerState.nosRemainingSec + dt * 0.25
          );
        }

        stepVehiclePhysics(
          pCar,
          sim.playerState,
          playerInput,
          dt,
          {
            phase: 'racing',
            raceElapsedFromGreenSec: 1,
            allowForwardMotion: true,
            raceDistanceM: 9_999_999,
            surfaceGripMultiplier: 1.0,
          },
          pPerf
        );

        // Hold smooth ~60 km/h rolling start pace during 3-2-1 countdown
        if (sim.rollState === 'countdown') {
          const paceMs = Math.max(60 / 3.6, Math.min(72 / 3.6, sim.playerState.speedMs));
          sim.playerState.speedMs = paceMs;
        }

        // Update Web Audio engine synth
        soundEngine.updateEngine({
          rpm: sim.playerState.rpm,
          maxRpm: pPerf.effectiveEngine.redlineRpm,
          throttle: playerInput.throttle,
          revLimiterActive: sim.playerState.revLimiterActive,
          wheelSlip: sim.playerState.wheelSlip,
          nosActive: sim.playerState.nosActive,
          boostPsi: sim.playerState.boostPsi,
        });

        // 3. Civilian Traffic Spawning, Continuous Collisions & Near-Miss Combos
        sim.spawnAccumSec += dt;
        const spawnInterval = Math.max(0.75, 1.75 - (sim.playerState.speedMs / 65) * 0.8);
        if (sim.spawnAccumSec >= spawnInterval && sim.traffic.length < 7) {
          sim.spawnAccumSec = 0;
          const lane = Math.floor(Math.random() * 3);
          const spawnDist = sim.playerState.distanceM + 52 + Math.random() * 24;
          const tooClose = sim.traffic.some(
            (t) => t.lane === lane && Math.abs(t.distanceM - spawnDist) < 23
          );
          if (!tooClose) {
            const style =
              TRAFFIC_PALETTE[Math.floor(Math.random() * TRAFFIC_PALETTE.length)];
            const laneBaseKmh = lane === 0 ? 88 : lane === 1 ? 72 : 58;
            sim.traffic.push({
              id: sim.nextTrafficId++,
              lane,
              distanceM: spawnDist,
              speedMs: (laneBaseKmh + Math.random() * 10) / 3.6,
              colorHex: style.body,
              roofHex: style.roof,
              kind: style.kind,
              nearMissAwarded: false,
            });
          }
        }

        const playerSpeedKmh = sim.playerState.speedMs * 3.6;

        for (let i = sim.traffic.length - 1; i >= 0; i--) {
          const tc = sim.traffic[i];
          tc.distanceM += tc.speedMs * dt;

          const relDist = tc.distanceM - sim.playerState.distanceM;
          if (relDist < -26 || relDist > 125) {
            sim.traffic.splice(i, 1);
            continue;
          }

          // Continuous lateral distance between player and traffic car
          const lateralDist = Math.abs(sim.lateralY - tc.lane);
          if (
            lateralDist < 0.4 &&
            Math.abs(relDist) < 3.5 &&
            sim.collisionBlinkSec <= 0
          ) {
            sim.collisionBlinkSec = 1.25;
            sim.playerState.speedMs = Math.max(
              25 / 3.6,
              Math.min(sim.playerState.speedMs * 0.52, tc.speedMs * 0.85)
            );
            sim.comboCount = 0;
            sim.comboTimerSec = 0;
            soundEngine.playExhaustBackfire();
            pushPopup('ÇARPIŞMA! KOMBO SIFIRLANDI', '#fb7185');
            tc.distanceM = sim.playerState.distanceM + 5.2;
            continue;
          }

          // Continuous Near-Miss Combo check: weave tightly past traffic above 100 km/s
          if (
            !tc.nearMissAwarded &&
            playerSpeedKmh >= 100 &&
            relDist < -1.4 &&
            relDist > -6.5 &&
            lateralDist >= 0.4 &&
            lateralDist <= 1.22
          ) {
            tc.nearMissAwarded = true;
            sim.comboCount = Math.min(5, sim.comboCount + 1);
            sim.comboTimerSec = 4.5;
            const bonus = 50 * sim.comboCount;
            sim.sessionCashEarned += bonus;
            onAddCashRef.current(bonus);
            soundEngine.playTreeBeep('amber');
            const label =
              sim.comboCount > 1
                ? `YAKIN GEÇİŞ! +${bonus} $ (x${sim.comboCount})`
                : `YAKIN GEÇİŞ! +${bonus} $`;
            pushPopup(label, '#4ade80');
          }
        }

        // 4. Rolling-Start Street Callouts & 400m Rolling Sprint
        const nearestPlayerLane = Math.max(0, Math.min(2, Math.round(sim.lateralY)));

        if (sim.rollState === 'none') {
          if (playerSpeedKmh >= 45) {
            sim.rivalSpawnCooldownSec -= dt;
          }
          if (sim.rivalSpawnCooldownSec <= 0) {
            const matched = createTierMatchedRivalCar(pCar, pPerf);
            sim.rivalCar = matched.rivalCar;
            sim.rivalPerf = matched.rivalPerf;
            sim.rivalDriver = createAiRivalDriverConfig();
            sim.rivalTargetLane = nearestPlayerLane === 0 ? 1 : nearestPlayerLane - 1;
            sim.rivalVisualLane = sim.rivalTargetLane;
            sim.rivalState = createInitialVehicleState(
              matched.rivalCar,
              matched.rivalPerf,
              94,
              2
            );
            sim.rivalState.distanceM = sim.playerState.distanceM - 10;
            sim.rivalState.speedMs = sim.playerState.speedMs + 6;
            sim.rollState = 'alongside';
            sim.rollFinishDistanceM = null;
          }
        } else if (sim.rollState === 'alongside' && sim.rivalState) {
          const desiredDist = sim.playerState.distanceM + 0.5;
          sim.rivalState.distanceM +=
            (desiredDist - sim.rivalState.distanceM) * Math.min(1, dt * 3.5);
          sim.rivalState.speedMs = sim.playerState.speedMs;
          sim.rivalState.wheelAngleRad =
            (sim.rivalState.wheelAngleRad + (sim.rivalState.speedMs / 0.305) * dt) %
            (Math.PI * 2);

          // Keep rival in a clean adjacent lane if player steers toward it
          if (Math.abs(sim.lateralY - sim.rivalTargetLane) < 0.55) {
            sim.rivalTargetLane = sim.lateralY < 1.0 ? 2 : 0;
          }
        } else if (sim.rollState === 'countdown' && sim.rivalState) {
          sim.rollCountdownSec -= dt;
          const ceilNum = Math.ceil(sim.rollCountdownSec);
          if (ceilNum < sim.lastCountdownInt && ceilNum >= 1) {
            sim.lastCountdownInt = ceilNum;
            soundEngine.playTreeBeep('amber');
          }
          sim.rivalState.distanceM = sim.playerState.distanceM;
          sim.rivalState.speedMs = sim.playerState.speedMs;
          sim.rivalState.wheelAngleRad =
            (sim.rivalState.wheelAngleRad + (sim.rivalState.speedMs / 0.305) * dt) %
            (Math.PI * 2);

          if (sim.rollCountdownSec <= 0) {
            sim.rollState = 'racing';
            sim.rollStartDistanceM = sim.playerState.distanceM;
            sim.rollFinishDistanceM = sim.playerState.distanceM + ROLL_SPRINT_DISTANCE_M;
            soundEngine.playTreeBeep('green');
            pushPopup('BAS! 400m ROLL YARIŞ!', '#4ade80');
          }
        } else if (
          sim.rollState === 'racing' &&
          sim.rivalCar &&
          sim.rivalPerf &&
          sim.rivalState &&
          sim.rollFinishDistanceM !== null
        ) {
          const trafficAhead = sim.traffic.find(
            (t) =>
              t.lane === sim.rivalTargetLane &&
              t.distanceM > sim.rivalState!.distanceM &&
              t.distanceM - sim.rivalState!.distanceM < 17
          );
          if (trafficAhead) {
            const altLane = [0, 1, 2].find(
              (l) => l !== sim.rivalTargetLane && Math.abs(l - sim.lateralY) > 0.6
            );
            if (altLane !== undefined) sim.rivalTargetLane = altLane;
          }

          const rivalInput = computeAiRivalInput(
            sim.rivalCar,
            sim.rivalPerf,
            sim.rivalState,
            sim.rivalDriver,
            'racing',
            2.0
          );
          stepVehiclePhysics(
            sim.rivalCar,
            sim.rivalState,
            rivalInput,
            dt,
            {
              phase: 'racing',
              raceElapsedFromGreenSec: 2.0,
              allowForwardMotion: true,
              raceDistanceM: 9_999_999,
              surfaceGripMultiplier: 1.0,
            },
            sim.rivalPerf
          );

          const playerCrossed = sim.playerState.distanceM >= sim.rollFinishDistanceM;
          const rivalCrossed = sim.rivalState.distanceM >= sim.rollFinishDistanceM;
          if (playerCrossed || rivalCrossed) {
            const won =
              playerCrossed &&
              (!rivalCrossed ||
                sim.playerState.distanceM >= sim.rivalState.distanceM);
            const prize = won ? rollPrizeRef.current : 0;
            if (won) {
              sim.sessionCashEarned += prize;
              onAddCashRef.current(prize);
              soundEngine.playTreeBeep('green');
              sim.rollResultBanner = {
                won: true,
                text: `ROLL YARIŞI KAZANDIN! +${prize.toLocaleString('tr-TR')} $`,
              };
            } else {
              soundEngine.playTreeBeep('foul');
              sim.rollResultBanner = {
                won: false,
                text: `ROLL YARIŞI KAYBETTİN! (${sim.rivalCar.name} önde bitirdi)`,
              };
            }
            sim.rollResultTimerSec = 4.0;
            sim.rollState = 'none';
            sim.rivalCar = null;
            sim.rivalState = null;
            sim.rollFinishDistanceM = null;
            sim.rivalSpawnCooldownSec = 10 + Math.random() * 5;
          }
        }

        // Update popups
        for (let i = sim.popups.length - 1; i >= 0; i--) {
          sim.popups[i].age += dt;
          if (sim.popups[i].age >= sim.popups[i].maxAge) {
            sim.popups.splice(i, 1);
          }
        }

        // Sync HUD (~30 Hz)
        hudSyncAccum += dt;
        if (hudSyncAccum >= 1 / 30) {
          hudSyncAccum = 0;
          setHud({
            speedKmh: sim.playerState.speedMs * 3.6,
            rpm: sim.playerState.rpm,
            gear: sim.playerState.gear,
            boostPsi: sim.playerState.boostPsi,
            nosRemainingSec: sim.playerState.nosRemainingSec,
            nosMaxSec: sim.playerState.nosMaxSec,
            nosActive: sim.playerState.nosActive,
            lateralY: sim.lateralY,
            comboCount: sim.comboCount,
            comboTimerSec: sim.comboTimerSec,
            sessionCashEarned: sim.sessionCashEarned,
            rollState: sim.rollState,
            rollPrizeCash: rollPrizeRef.current,
            rollProgressM:
              sim.rollState === 'racing'
                ? Math.max(
                    0,
                    Math.min(
                      ROLL_SPRINT_DISTANCE_M,
                      sim.playerState.distanceM - sim.rollStartDistanceM
                    )
                  )
                : 0,
            rollRivalName: sim.rivalCar?.name ?? '',
            rollResultBanner: sim.rollResultBanner,
          });
        }
      },
      onRender: (_alpha, elapsedSec) => {
        const sim = simRef.current;
        const countdownLabel =
          sim.rollState === 'countdown'
            ? `${Math.max(1, Math.ceil(sim.rollCountdownSec))}...`
            : null;
        const tiltRad =
          (sim.lateralVelocity / MAX_LATERAL_VEL) * MAX_STEER_TILT_RAD;
        const steerUp = sim.keys.steerUp || sim.pointer.steerUp;
        const steerDown = sim.keys.steerDown || sim.pointer.steerDown;
        const turnSignal: 'up' | 'down' | null =
          steerUp || sim.lateralVelocity < -0.25
            ? 'up'
            : steerDown || sim.lateralVelocity > 0.25
              ? 'down'
              : null;

        renderer.render(ctx, {
          playerCar: carRef.current,
          playerUpgrades: perfRef.current.visualUpgrades,
          playerState: sim.playerState,
          playerLateralY: sim.lateralY,
          playerTiltRad: tiltRad,
          turnSignal,
          sparks: sim.sparks,
          collisionBlinkSec: sim.collisionBlinkSec,
          headlightFlashSec: sim.headlightFlashSec,
          traffic: sim.traffic,
          rivalCar: sim.rivalCar,
          rivalUpgrades: sim.rivalPerf?.visualUpgrades ?? null,
          rivalState: sim.rivalState,
          rivalVisualLane: sim.rivalVisualLane,
          rollFinishDistanceM: sim.rollFinishDistanceM,
          rollCountdownLabel: countdownLabel,
          popups: sim.popups,
          elapsedSec,
        });
      },
    });

    loop.start();
    return () => {
      loop.stop();
      soundEngine.stopEngine();
    };
  }, [pushPopup]);

  const setSteerUpPtr = (active: boolean) => {
    if (active) ensureAudio();
    simRef.current.pointer.steerUp = active;
    setSteerUpPressed(active || simRef.current.keys.steerUp);
  };

  const setSteerDownPtr = (active: boolean) => {
    if (active) ensureAudio();
    simRef.current.pointer.steerDown = active;
    setSteerDownPressed(active || simRef.current.keys.steerDown);
  };

  const setGasPtr = (active: boolean) => {
    if (active) ensureAudio();
    simRef.current.pointer.gas = active;
    setGasPressed(active || simRef.current.keys.gas);
  };

  const setBrakePtr = (active: boolean) => {
    if (active) ensureAudio();
    simRef.current.pointer.brake = active;
    setBrakePressed(active || simRef.current.keys.brake);
  };

  const setNosPtr = (active: boolean) => {
    if (active) ensureAudio();
    simRef.current.pointer.nos = active;
    setNosPressed(active || simRef.current.keys.nos);
  };

  const redlineRpm = playerPerf.effectiveEngine.redlineRpm;
  const rpmPct = Math.min(100, (hud.rpm / redlineRpm) * 100);
  const nosPct =
    hud.nosMaxSec > 0 ? Math.min(100, (hud.nosRemainingSec / hud.nosMaxSec) * 100) : 0;

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-2.5 p-2.5 sm:p-3">
      {/* TOP HIGHWAY TELEMETRY & ROLLING CALLOUT BAR */}
      <section className="pixel-panel grid grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12 lg:items-center">
        {/* Near-Miss Combo & Session Earnings */}
        <div className="flex items-center justify-between gap-2.5 lg:col-span-4">
          <div className="pixel-inset flex-1 px-3 py-1.5">
            <div className="text-[10px] text-slate-400">YAKIN GEÇİŞ KOMBOSU</div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-base font-bold text-emerald-400">
                {hud.comboCount > 0 ? `x${hud.comboCount}` : '—'}
              </span>
              <span className="text-[10px] text-slate-400">
                {hud.comboCount > 0
                  ? `${hud.comboTimerSec.toFixed(1)} sn`
                  : '100+ km/s ile makas at!'}
              </span>
            </div>
          </div>

          <div className="pixel-inset px-3 py-1.5 text-right">
            <div className="text-[10px] text-slate-400">OTOBAN KAZANCI</div>
            <div className="font-mono text-sm font-bold text-amber-400">
              +{hud.sessionCashEarned.toLocaleString('tr-TR')} $
            </div>
          </div>
        </div>

        {/* Center Rolling-Start Callout / Roll Race Progress */}
        <div className="lg:col-span-5">
          {hud.rollState === 'alongside' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-amber-500/80 bg-amber-950/50 px-3 py-2">
              <div>
                <div className="font-pixel text-xs text-amber-300">
                  SOKAK RAKİBİ YANINDA! ({hud.rollRivalName})
                </div>
                <div className="text-[11px] text-amber-100/90">
                  400m Rolling Yarış Ödülü:{' '}
                  <strong>{hud.rollPrizeCash.toLocaleString('tr-TR')} $</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleFlashHeadlightsRollRace}
                className="pixel-btn border-amber-300 bg-amber-500 px-3 py-1.5 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                SELEKTÖR YAP (ROLL YARIŞ) [F]
              </button>
            </div>
          ) : hud.rollState === 'racing' ? (
            <div className="space-y-1 border border-emerald-500/80 bg-emerald-950/45 px-3 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-pixel text-emerald-300">
                  400m ROLL YARIŞ AKTİF!
                </span>
                <span className="font-mono font-bold text-white">
                  {Math.round(hud.rollProgressM)} m / 400 m
                </span>
              </div>
              <div className="h-2.5 w-full border border-emerald-700 bg-slate-950">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${(hud.rollProgressM / ROLL_SPRINT_DISTANCE_M) * 100}%` }}
                />
              </div>
            </div>
          ) : hud.rollResultBanner ? (
            <div
              className={`border px-3 py-2 text-center font-pixel text-xs ${
                hud.rollResultBanner.won
                  ? 'border-emerald-500/80 bg-emerald-950/60 text-emerald-300'
                  : 'border-rose-500/80 bg-rose-950/60 text-rose-200'
              }`}
            >
              {hud.rollResultBanner.text}
            </div>
          ) : (
            <div className="pixel-inset px-3 py-2 text-xs text-slate-300">
              <span className="font-pixel text-sky-300">GECE OTOBANI (O-4):</span>{' '}
              W/S veya ↑/↓ ile akıcı yön ver, D/→ ile gazla, trafikte makas at ve yanına
              gelen rakiplere [F] selektör yap!
            </div>
          )}
        </div>

        {/* Continuous Lateral Position Telemetry */}
        <div className="pixel-inset flex items-center justify-between px-3 py-2 lg:col-span-3">
          <span className="font-pixel text-[10px] tracking-wider text-slate-400">
            YOL KONUMU
          </span>
          <span className="font-pixel text-xs text-sky-300">
            {getLaneZoneLabelTr(hud.lateralY)}
          </span>
        </div>
      </section>

      {/* MAIN 768x432 MIDNIGHT EXPRESSWAY CANVAS */}
      <section className="pixel-panel relative flex min-h-[220px] flex-1 items-center justify-center overflow-hidden p-2">
        <div className="pixel-inset relative flex h-full w-full items-center justify-center overflow-hidden bg-[#040710]">
          <canvas
            ref={canvasRef}
            width={HighwayRenderer.LOGICAL_WIDTH}
            height={HighwayRenderer.LOGICAL_HEIGHT}
            className="pixel-canvas aspect-video max-h-full max-w-full w-full object-contain"
          />
        </div>
      </section>

      {/* BOTTOM HIGHWAY COCKPIT CONTROLS (Hold-to-Steer Analog Controls) */}
      <section className="pixel-panel grid grid-cols-1 gap-2.5 p-3 md:grid-cols-12 md:items-center">
        {/* Left: Continuous Hold-to-Steer (SOLA KAY / SAĞA KAY) + Brake */}
        <div className="grid grid-cols-3 gap-1.5 md:col-span-4">
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setSteerUpPtr(true);
            }}
            onPointerUp={() => setSteerUpPtr(false)}
            onPointerCancel={() => setSteerUpPtr(false)}
            className={`pixel-btn flex h-16 select-none flex-col items-center justify-center ${
              steerUpPressed
                ? 'border-sky-400 bg-sky-600/35 text-white'
                : 'bg-[#121826] text-sky-200 hover:border-sky-400/70'
            }`}
          >
            <span className="font-pixel text-[11px]">SOLA KAY</span>
            <span className="text-[9px] text-slate-400">[W / ↑]</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setSteerDownPtr(true);
            }}
            onPointerUp={() => setSteerDownPtr(false)}
            onPointerCancel={() => setSteerDownPtr(false)}
            className={`pixel-btn flex h-16 select-none flex-col items-center justify-center ${
              steerDownPressed
                ? 'border-sky-400 bg-sky-600/35 text-white'
                : 'bg-[#121826] text-sky-200 hover:border-sky-400/70'
            }`}
          >
            <span className="font-pixel text-[11px]">SAĞA KAY</span>
            <span className="text-[9px] text-slate-400">[S / ↓]</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setBrakePtr(true);
            }}
            onPointerUp={() => setBrakePtr(false)}
            onPointerCancel={() => setBrakePtr(false)}
            className={`pixel-btn flex h-16 select-none flex-col items-center justify-center ${
              brakePressed
                ? 'border-rose-400 bg-rose-600/45 text-white'
                : 'bg-[#1a131d] text-rose-200 hover:border-rose-400/70'
            }`}
          >
            <span className="font-pixel text-xs">FREN</span>
            <span className="text-[9px] text-slate-400">[A / ←]</span>
          </button>
        </div>

        {/* Center: Compact Digital Highway Cluster (KM/S, Gear, RPM Bar, Turbo PSI, NOS) */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 md:col-span-4">
          <div className="pixel-inset flex flex-1 flex-col gap-1.5 px-3 py-2">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="font-mono text-2xl font-bold text-sky-300">
                  {Math.round(hud.speedKmh)}
                </span>
                <span className="ml-1 font-pixel text-[10px] text-slate-400">KM/S</span>
              </div>
              <div className="flex items-center gap-2">
                {playerPerf.maxBoostPsi > 0 && (
                  <span className="font-mono text-[11px] text-cyan-300">
                    {hud.boostPsi.toFixed(1)} PSI
                  </span>
                )}
                <span className="border border-amber-500/60 bg-slate-900 px-2 py-0.5 font-mono text-sm font-bold text-amber-400">
                  {hud.gear === 0 ? 'N' : hud.gear}
                </span>
              </div>
            </div>

            {/* Crisp RPM bar */}
            <div className="h-3 w-full border border-[#2a3242] bg-slate-950">
              <div
                className={`h-full transition-[width] duration-75 ${
                  rpmPct >= 90
                    ? 'bg-rose-500'
                    : rpmPct >= 78
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${rpmPct}%` }}
              />
            </div>
            <div className="flex justify-between font-mono text-[9px] text-slate-400">
              <span>{Math.round(hud.rpm)} RPM</span>
              <span>REDLINE {redlineRpm}</span>
            </div>
          </div>

          {hud.nosMaxSec > 0 && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setNosPtr(true);
              }}
              onPointerUp={() => setNosPtr(false)}
              onPointerCancel={() => setNosPtr(false)}
              className={`pixel-btn flex h-16 w-20 select-none flex-col items-center justify-center ${
                nosPressed || hud.nosActive
                  ? 'border-cyan-200 bg-cyan-500/60 text-white'
                  : 'border-cyan-400 bg-blue-950/80 text-cyan-200'
              }`}
            >
              <span className="font-pixel text-xs">NOS</span>
              <span className="font-mono text-[9px]">{Math.round(nosPct)}%</span>
            </button>
          )}
        </div>

        {/* Right: Vites-, Vites+, Gaz */}
        <div className="grid grid-cols-3 gap-1.5 md:col-span-4">
          <button
            type="button"
            onClick={() => handleShift(-1)}
            className="pixel-btn flex h-16 flex-col items-center justify-center bg-[#141c2b] text-slate-100 hover:border-sky-400"
          >
            <span className="font-pixel text-xs">VİTES -</span>
            <span className="text-[9px] text-slate-400">[Q]</span>
          </button>

          <button
            type="button"
            onClick={() => handleShift(1)}
            className={`pixel-btn flex h-16 flex-col items-center justify-center ${
              rpmPct >= 86
                ? 'border-emerald-400 bg-emerald-900/45 text-emerald-100'
                : 'bg-[#141c2b] text-slate-100 hover:border-amber-400'
            }`}
          >
            <span className="font-pixel text-xs">VİTES +</span>
            <span className="text-[9px] text-slate-400">[E]</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setGasPtr(true);
            }}
            onPointerUp={() => setGasPtr(false)}
            onPointerCancel={() => setGasPtr(false)}
            className={`pixel-btn flex h-16 select-none flex-col items-center justify-center ${
              gasPressed
                ? 'border-emerald-400 bg-emerald-600/45 text-white'
                : 'bg-[#12211c] text-emerald-200 hover:border-emerald-400/70'
            }`}
          >
            <span className="font-pixel text-xs">GAZ</span>
            <span className="text-[9px] text-slate-400">[D / →]</span>
          </button>
        </div>
      </section>
    </div>
  );
}
