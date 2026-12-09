import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { ECU_TUNE_STAGES, getEcuTuneSpec } from '../data/ecuTunes';
import { DEFAULT_FINAL_DRIVE, DEFAULT_GEAR_RATIOS } from '../data/starterData';
import { interpolateEngineTorque } from '../engine/DragPhysicsEngine';
import { GameLoop } from '../engine/GameLoop';
import {
  computeCarPerformance,
  getClassBadgeTheme,
  torqueToBg,
} from '../engine/PerformanceCalculator';
import { CAR_BLUEPRINTS } from '../graphics/carBlueprints';
import { PixelArtCarRenderer, type CarRenderState } from '../graphics/PixelArtCarRenderer';
import {
  DRIVETRAIN_LABELS_TR,
  type Car,
  type EcuTuneStage,
  type GearboxSpec,
} from '../types/game';

interface TuningAndDynoScreenProps {
  car: Car;
  cash: number;
  onUpdateGearbox: (patch: Partial<GearboxSpec>) => void;
  onApplyEcuTune: (stage: EcuTuneStage) => void;
  onReturnGarage: () => void;
}

type LabStation = 'none' | 'dyno' | 'gearbox' | 'ecu';
type LabHoverTarget = 'dyno' | 'gearbox' | 'lift' | null;

interface LabSmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  maxAge: number;
  density: number;
}

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LAB_WIDTH = 1280;
const LAB_HEIGHT = 720;
const LAB_FLOOR_Y = 590;
const LAB_CAR_SCALE = 0.74; // 960x324 HD car -> 710px wide on 1280x720 lab floor
const LAB_CENTER_X_IDLE = 640;
const LAB_CENTER_X_SHIFTED = 415;
const LAB_ENTRY_DURATION_SEC = 1.35;
const LAB_ENTRY_DISTANCE_PX = 680;
const HYDRAULIC_LIFT_DURATION_SEC = 0.9;
const HYDRAULIC_LIFT_MAX_PX = 72;
const DYNO_PULL_DURATION_SEC = 3.0;

/** Glowing cyan telemetry waveform wall monitors behind the test pad */
const DYNO_MONITORS_RECT: RectBox = {
  x: 776,
  y: 300,
  w: 154,
  h: 146,
};

/** Right-side telemetry monitor console wall */
const DYNO_RIGHT_WALL_RECT: RectBox = {
  x: 1140,
  y: 220,
  w: 138,
  h: 304,
};

/** Left rolling pit diagnostic cart & tool chests */
const GEARBOX_CART_RECT: RectBox = {
  x: 4,
  y: 382,
  w: 296,
  h: 174,
};

/** Clickable hydraulic lift control station beside the right edge of the lab pad */
const LIFT_CONTROL_RECT: RectBox = {
  x: 1004,
  y: 368,
  w: 112,
  h: 176,
};

const GEAR_SLIDER_BOUNDS: Array<{ min: number; max: number }> = [
  { min: 2.0, max: 4.2 },
  { min: 1.4, max: 3.0 },
  { min: 1.0, max: 2.2 },
  { min: 0.8, max: 1.7 },
  { min: 0.65, max: 1.4 },
  { min: 0.5, max: 1.15 },
];

const GEAR_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#facc15',
];

// Module-level preload cache for the opaque 1280x720 Engineering Lab backdrop
let labBackdropImg: HTMLImageElement | null = null;
let labBackdropLoadStarted = false;

function preloadLabBackdropOnce(): void {
  if (labBackdropLoadStarted || typeof window === 'undefined') return;
  labBackdropLoadStarted = true;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      labBackdropImg = img;
    }
  };
  img.src = './sprites/garage-lab-bg.webp';
}

function pointInRect(px: number, py: number, r: RectBox): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function hitTestLabHotspot(px: number, py: number): LabHoverTarget {
  if (
    pointInRect(px, py, DYNO_MONITORS_RECT) ||
    pointInRect(px, py, DYNO_RIGHT_WALL_RECT)
  ) {
    return 'dyno';
  }
  if (pointInRect(px, py, GEARBOX_CART_RECT)) {
    return 'gearbox';
  }
  if (pointInRect(px, py, LIFT_CONTROL_RECT)) {
    return 'lift';
  }
  return null;
}

function computeGearTopSpeedKmh(
  redlineRpm: number,
  gearRatio: number,
  finalDrive: number,
  wheelRadiusM: number
): number {
  const wheelRpm = redlineRpm / (gearRatio * finalDrive);
  const wheelSpeedMs = (wheelRpm / 60) * (2 * Math.PI * wheelRadiusM);
  return wheelSpeedMs * 3.6;
}

interface DynoSamplePoint {
  rpm: number;
  torqueNm: number;
  bg: number;
}

export function TuningAndDynoScreen({
  car,
  cash,
  onUpdateGearbox,
  onApplyEcuTune,
  onReturnGarage,
}: TuningAndDynoScreenProps) {
  const perf = useMemo(() => computeCarPerformance(car), [car]);
  const stockEcuPerf = useMemo(
    () => computeCarPerformance(car, undefined, 0),
    [car]
  );
  const ecuProjections = useMemo(
    () =>
      ECU_TUNE_STAGES.map((spec) => {
        const projected = computeCarPerformance(car, undefined, spec.stage);
        return {
          spec,
          peakBg: projected.peakHorsepowerBg,
          peakNm: projected.peakTorqueNm,
          deltaBgFromStock: projected.peakHorsepowerBg - stockEcuPerf.peakHorsepowerBg,
          deltaNmFromStock: projected.peakTorqueNm - stockEcuPerf.peakTorqueNm,
        };
      }),
    [car, stockEcuPerf.peakHorsepowerBg, stockEcuPerf.peakTorqueNm]
  );
  const activeEcuStage: EcuTuneStage = car.ecuTuneStage ?? 0;
  const activeEcuSpec = getEcuTuneSpec(activeEcuStage);
  const ownedEcuStages = car.ownedEcuTuneStages ?? [0];
  const classTheme = getClassBadgeTheme(perf.performanceClass);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Strictly closed by default so player enters the unobstructed 1280x720 lab
  const [activeStation, setActiveStation] = useState<LabStation>('none');
  const [liftRaised, setLiftRaised] = useState(false);
  const [hoveredTarget, setHoveredTarget] = useState<LabHoverTarget>(null);
  const [cursorCanvasPos, setCursorCanvasPos] = useState<{ x: number; y: number } | null>(
    null
  );

  // Dyno pull state
  const [dynoRunning, setDynoRunning] = useState(false);
  const [dynoProgress, setDynoProgress] = useState(1);
  const [dynoHasRun, setDynoHasRun] = useState(false);
  const [liveDynoRpm, setLiveDynoRpm] = useState(perf.effectiveEngine.idleRpm);
  const [liveDynoPsi, setLiveDynoPsi] = useState(0);

  // Dense dyno curve samples (every 200 RPM from 1000 to redline)
  const dynoSamples: DynoSamplePoint[] = useMemo(() => {
    const eng = perf.effectiveEngine;
    const pts: DynoSamplePoint[] = [];
    for (let rpm = 1000; rpm <= eng.redlineRpm; rpm += 200) {
      const torqueNm = interpolateEngineTorque(eng, rpm);
      pts.push({
        rpm,
        torqueNm,
        bg: torqueToBg(torqueNm, rpm),
      });
    }
    if (pts.length === 0 || pts[pts.length - 1].rpm < eng.redlineRpm) {
      const torqueNm = interpolateEngineTorque(eng, eng.redlineRpm);
      pts.push({
        rpm: eng.redlineRpm,
        torqueNm,
        bg: torqueToBg(torqueNm, eng.redlineRpm),
      });
    }
    return pts;
  }, [perf.effectiveEngine]);

  // Mutable animation state for decoupled 60 FPS canvas rendering
  const labSimRef = useRef({
    running: false,
    pullTimeSec: 0,
    wheelAngleRad: 0.25,
    wheelSpinSpeed: 0,
    rollerAngleRad: 0,
    flameTimerSec: 0,
    revTestTimerSec: 0,
    smokeSpawnAccumSec: 0,
    smokeParticles: [] as LabSmokePuff[],
    carCenterX: LAB_CENTER_X_IDLE,
    entryElapsedSec: 0,
    lastEntryOffsetX: -LAB_ENTRY_DISTANCE_PX,
    liftProgress: 0,
    liftTarget: 0,
    pendingDynoPull: false,
    activeStation: 'none' as LabStation,
    hoveredTarget: null as LabHoverTarget,
    car,
    perf,
  });

  useEffect(() => {
    labSimRef.current.car = car;
    labSimRef.current.perf = perf;
  }, [car, perf]);

  useEffect(() => {
    labSimRef.current.activeStation = activeStation;
  }, [activeStation]);

  useEffect(() => {
    labSimRef.current.liftTarget = liftRaised ? 1 : 0;
  }, [liftRaised]);

  useEffect(() => {
    labSimRef.current.hoveredTarget = hoveredTarget;
  }, [hoveredTarget]);

  const handleToggleLift = () => {
    if (dynoRunning) return;
    setLiftRaised((prev) => !prev);
  };

  const handleTriggerRevTest = () => {
    soundEngine.unlock();
    const sim = labSimRef.current;
    sim.revTestTimerSec = 1.6;
    if ((sim.car.ecuTuneStage ?? 0) >= 2) {
      sim.flameTimerSec = Math.max(sim.flameTimerSec, 0.16);
      soundEngine.playExhaustBackfire();
    } else if (sim.perf.maxBoostPsi > 0) {
      soundEngine.playTurboBov(Math.max(8, sim.perf.maxBoostPsi * 0.6));
    }
  };

  const handleStartDynoPull = () => {
    soundEngine.unlock();
    const sim = labSimRef.current;
    // If car is raised on the hydraulic lift, lower it smoothly before starting rollers
    if (liftRaised || sim.liftProgress > 0.02) {
      setLiftRaised(false);
      sim.liftTarget = 0;
      sim.pendingDynoPull = true;
      setDynoRunning(true);
      setDynoHasRun(true);
      setDynoProgress(0);
      setLiveDynoRpm(perf.effectiveEngine.idleRpm);
      setLiveDynoPsi(0);
      return;
    }

    soundEngine.startEngine();
    sim.running = true;
    sim.pendingDynoPull = false;
    sim.pullTimeSec = 0;
    sim.flameTimerSec = 0;
    setDynoRunning(true);
    setDynoHasRun(true);
    setDynoProgress(0);
    setLiveDynoRpm(perf.effectiveEngine.idleRpm);
    setLiveDynoPsi(0);
  };

  // 60 FPS Interactive 1280x720 Engineering Lab Canvas Loop
  useEffect(() => {
    preloadLabBackdropOnce();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const carRenderer = new PixelArtCarRenderer();
    let uiSyncAccum = 0;

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const sim = labSimRef.current;
        const eng = sim.perf.effectiveEngine;

        // Drive-in arrival timer (650ms cubic-out roll onto lab pad) + explicit wheelSpinRad integration
        const bp = CAR_BLUEPRINTS[sim.car.bodyStyle] ?? CAR_BLUEPRINTS['kanjo-coupe'];
        const effectiveWheelRadiusPx = Math.max(24, bp.wheelRadius * LAB_CAR_SCALE);
        let frameSpinSpeed = 0;

        if (sim.entryElapsedSec < LAB_ENTRY_DURATION_SEC) {
          sim.entryElapsedSec = Math.min(
            LAB_ENTRY_DURATION_SEC,
            sim.entryElapsedSec + dt
          );
          const entryT = sim.entryElapsedSec / LAB_ENTRY_DURATION_SEC;
          const entryEased = 1 - Math.pow(1 - entryT, 3);
          const nextOffsetX = -LAB_ENTRY_DISTANCE_PX * (1 - entryEased);
          const deltaX = nextOffsetX - sim.lastEntryOffsetX;
          sim.lastEntryOffsetX = nextOffsetX;
          if (Math.abs(deltaX) > 0.001) {
            const dAngle = deltaX / effectiveWheelRadiusPx;
            sim.wheelAngleRad += dAngle;
            frameSpinSpeed = dAngle / Math.max(1 / 120, dt);
          }
        } else if (sim.lastEntryOffsetX !== 0) {
          const deltaX = 0 - sim.lastEntryOffsetX;
          sim.lastEntryOffsetX = 0;
          sim.wheelAngleRad += deltaX / effectiveWheelRadiusPx;
        }

        // Smooth 900ms hydraulic lift pump progress (0 -> 1 or 1 -> 0)
        if (sim.liftProgress !== sim.liftTarget) {
          const step = dt / HYDRAULIC_LIFT_DURATION_SEC;
          if (sim.liftProgress < sim.liftTarget) {
            sim.liftProgress = Math.min(sim.liftTarget, sim.liftProgress + step);
          } else {
            sim.liftProgress = Math.max(sim.liftTarget, sim.liftProgress - step);
          }
        }

        // Launch queued dyno pull as soon as hydraulic lift finishes lowering
        if (sim.pendingDynoPull && sim.liftProgress <= 0.001) {
          sim.pendingDynoPull = false;
          sim.running = true;
          sim.pullTimeSec = 0;
          sim.flameTimerSec = 0;
          soundEngine.startEngine();
        }

        // Smoothly shift car left when a floating right panel is open so it remains fully visible
        const targetCenterX =
          sim.activeStation === 'none' ? LAB_CENTER_X_IDLE : LAB_CENTER_X_SHIFTED;
        sim.carCenterX += (targetCenterX - sim.carCenterX) * Math.min(1, dt * 9);

        if (sim.flameTimerSec > 0) {
          sim.flameTimerSec = Math.max(0, sim.flameTimerSec - dt);
        }
        if (sim.revTestTimerSec > 0) {
          sim.revTestTimerSec = Math.max(0, sim.revTestTimerSec - dt);
        }

        // Update existing progressive black exhaust smoke particles
        for (let i = sim.smokeParticles.length - 1; i >= 0; i--) {
          const p = sim.smokeParticles[i];
          p.age += dt;
          if (p.age >= p.maxAge) {
            sim.smokeParticles.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.96;
          p.vy -= 14 * dt;
          p.radius += dt * (10 + p.density * 14);
        }

        // Emit progressive black exhaust smoke during dyno pull or ECU rev test
        const ecuSpec = getEcuTuneSpec(sim.car.ecuTuneStage);
        const exhaustLoad = sim.running
          ? 0.45 + 0.55 * Math.min(1, sim.pullTimeSec / DYNO_PULL_DURATION_SEC)
          : sim.revTestTimerSec > 0
            ? Math.min(1, 0.35 + (sim.revTestTimerSec / 1.6) * 0.65)
            : 0;
        if (ecuSpec.smokeIntensity > 0 && exhaustLoad > 0.05) {
          const rateHz = 14 + ecuSpec.smokeIntensity * 28;
          sim.smokeSpawnAccumSec += dt * rateHz;
          const entryRaw = Math.max(
            0,
            Math.min(1, sim.entryElapsedSec / LAB_ENTRY_DURATION_SEC)
          );
          const entryOffX = Math.round(
            -LAB_ENTRY_DISTANCE_PX * (1 - (1 - Math.pow(1 - entryRaw, 3)))
          );
          const lpVal = Math.max(0, Math.min(1, sim.liftProgress));
          const liftH = Math.round(lpVal * lpVal * (3 - 2 * lpVal) * HYDRAULIC_LIFT_MAX_PX);
          const scaledCarW = PixelArtCarRenderer.SPRITE_WIDTH * LAB_CAR_SCALE;
          const carDestX = Math.round(sim.carCenterX + entryOffX - scaledCarW / 2);
          const carDestY =
            Math.round(LAB_FLOOR_Y - PixelArtCarRenderer.GROUND_Y * LAB_CAR_SCALE) - liftH;
          const rideShiftY = Math.round(
            PixelArtCarRenderer.getRideShiftY(
              sim.car.visual.rideHeightPx + lpVal * 1.2
            ) * LAB_CAR_SCALE
          );
          const tipX = Math.round(
            carDestX +
              (sim.perf.visualUpgrades.hasTitaniumExhaust
                ? bp.exhaustX - 10
                : bp.exhaustX) *
                LAB_CAR_SCALE
          );
          const tipY = Math.round(carDestY + bp.exhaustY * LAB_CAR_SCALE + rideShiftY);

          while (sim.smokeSpawnAccumSec >= 1) {
            sim.smokeSpawnAccumSec -= 1;
            const puffCount = ecuSpec.smokeIntensity >= 0.9 ? 2 : 1;
            for (let k = 0; k < puffCount; k++) {
              sim.smokeParticles.push({
                x: tipX - 6 - Math.random() * 8,
                y: tipY + (Math.random() - 0.5) * 6,
                vx: -(95 + ecuSpec.smokeIntensity * 90 + Math.random() * 60) * exhaustLoad,
                vy: -8 - Math.random() * 18,
                radius: 6 + ecuSpec.smokeIntensity * 6 + Math.random() * 4,
                age: 0,
                maxAge: 0.65 + ecuSpec.smokeIntensity * 0.45 + Math.random() * 0.25,
                density: ecuSpec.smokeIntensity,
              });
            }
          }
          if (sim.smokeParticles.length > 96) {
            sim.smokeParticles.splice(0, sim.smokeParticles.length - 96);
          }
        } else {
          sim.smokeSpawnAccumSec = 0;
        }

        let currentRpm = eng.idleRpm;
        let currentPsi = 0;

        if (sim.running) {
          sim.pullTimeSec += dt;
          const t = Math.min(1, sim.pullTimeSec / DYNO_PULL_DURATION_SEC);
          const sweep = Math.pow(t, 0.88);
          currentRpm = eng.idleRpm + sweep * (eng.redlineRpm - eng.idleRpm);
          currentPsi =
            sim.perf.maxBoostPsi > 0
              ? sim.perf.maxBoostPsi * Math.max(0, Math.min(1, (currentRpm - 2400) / 3000))
              : 0;

          const angularVel = 8 + sweep * 68;
          sim.wheelAngleRad += angularVel * dt;
          sim.rollerAngleRad = (sim.rollerAngleRad - angularVel * 1.4 * dt) % (Math.PI * 2);
          frameSpinSpeed = angularVel;

          soundEngine.updateEngine({
            rpm: currentRpm,
            maxRpm: eng.redlineRpm,
            throttle: 1,
            revLimiterActive: t >= 0.96,
            wheelSlip: 0,
            nosActive: false,
            boostPsi: currentPsi,
          });

          if (t >= 0.94 && sim.flameTimerSec <= 0) {
            sim.flameTimerSec = 0.36;
            soundEngine.playExhaustBackfire();
            if (sim.perf.maxBoostPsi > 0) {
              soundEngine.playTurboBov(sim.perf.maxBoostPsi);
            }
          }

          if (t >= 1) {
            sim.running = false;
            soundEngine.stopEngine();
            setDynoRunning(false);
            setDynoProgress(1);
            setLiveDynoRpm(eng.redlineRpm);
            setLiveDynoPsi(sim.perf.maxBoostPsi);
          } else {
            uiSyncAccum += dt;
            if (uiSyncAccum >= 1 / 30) {
              uiSyncAccum = 0;
              setDynoProgress(t);
              setLiveDynoRpm(currentRpm);
              setLiveDynoPsi(currentPsi);
            }
          }
        } else if (sim.flameTimerSec > 0) {
          sim.wheelAngleRad += 22 * dt;
          sim.rollerAngleRad = (sim.rollerAngleRad - 30 * dt) % (Math.PI * 2);
          frameSpinSpeed = 22;
        }
        sim.wheelSpinSpeed = frameSpinSpeed;
      },
      onRender: (_alpha, elapsedSec) => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(LAB_WIDTH * dpr);
        const targetH = Math.round(LAB_HEIGHT * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderEngineeringLab(ctx, carRenderer, labSimRef.current, elapsedSec);
      },
    });

    loop.start();
    return () => {
      loop.stop();
      soundEngine.stopEngine();
    };
  }, []);

  const getCanvasCoords = (
    e: React.MouseEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = LAB_WIDTH / Math.max(1, rect.width);
    const scaleY = LAB_HEIGHT / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasCoords(e);
    setCursorCanvasPos(pos);
    setHoveredTarget(hitTestLabHotspot(pos.x, pos.y));
  };

  const handleCanvasMouseLeave = () => {
    setHoveredTarget(null);
    setCursorCanvasPos(null);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasCoords(e);
    const hit = hitTestLabHotspot(pos.x, pos.y);
    if (hit === 'dyno') {
      setActiveStation('dyno');
    } else if (hit === 'gearbox') {
      setActiveStation('gearbox');
    } else if (hit === 'lift') {
      handleToggleLift();
    } else {
      // Empty floor click closes any active floating panel
      setActiveStation('none');
    }
  };

  const handleGearRatioChange = (gearIndex: number, value: number) => {
    const nextRatios = [...car.gearbox.gearRatios] as GearboxSpec['gearRatios'];
    nextRatios[gearIndex] = Number(value.toFixed(3));
    onUpdateGearbox({ gearRatios: nextRatios });
  };

  const handleResetGearbox = () => {
    onUpdateGearbox({
      gearRatios: [...DEFAULT_GEAR_RATIOS],
      finalDrive: DEFAULT_FINAL_DRIVE,
    });
  };

  const gearTopSpeeds = car.gearbox.gearRatios.map((ratio) =>
    computeGearTopSpeedKmh(
      perf.effectiveEngine.redlineRpm,
      ratio,
      car.gearbox.finalDrive,
      car.wheelRadiusM
    )
  );
  const maxChartSpeed = Math.max(
    260,
    Math.ceil((Math.max(...gearTopSpeeds) + 20) / 20) * 20
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-[#06090f] p-0.5 sm:p-1.5">
      <div className="relative aspect-video max-h-full max-w-full w-full max-w-[1400px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-2xl">
        {/* Full-bleed 1280x720 Interactive Engineering Lab Canvas */}
        <canvas
          ref={canvasRef}
          width={LAB_WIDTH}
          height={LAB_HEIGHT}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={handleCanvasMouseLeave}
          onClick={handleCanvasClick}
          className={`h-full w-full object-contain select-none ${
            hoveredTarget ? 'cursor-pointer' : 'cursor-default'
          }`}
        />

        {/* Top-Left Frosted-Glass Car & Lab Badge */}
        <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-3 rounded-xl border border-slate-700/60 bg-slate-950/75 px-3.5 py-2 shadow-xl backdrop-blur-md">
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-pixel text-xs tracking-wide text-slate-100 sm:text-sm">
                  {car.name}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold ${classTheme.borderClass} ${classTheme.textClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${classTheme.bgClass}`} />
                  {perf.performanceClass} {perf.performanceRating}
                </span>
                <span className="rounded border border-slate-700/80 bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {DRIVETRAIN_LABELS_TR[car.drivetrain]}
                </span>
              </div>
              <span className="mt-0.5 font-mono text-[10px] tracking-widest text-cyan-300/90 uppercase">
                MÜHENDİSLİK LABORATUVARI
              </span>
            </div>
          </div>

          {liftRaised && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-400/70 bg-slate-950/80 px-3 py-1.5 font-pixel text-[10px] tracking-wider text-emerald-300 shadow-xl backdrop-blur-md">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              <span>HİDROLİK LİFT: AKTİF</span>
            </div>
          )}
        </div>

        {/* Top-Right Return to Exterior Garage Button */}
        <button
          type="button"
          onClick={onReturnGarage}
          className="absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/80 px-3.5 py-2 font-pixel text-[11px] text-slate-200 shadow-xl backdrop-blur-md transition hover:border-amber-400/80 hover:bg-slate-900/90 hover:text-amber-300"
        >
          <span>&lt; DIŞ GARAJA DÖN</span>
        </button>

        {/* Live Floating Hover Tooltip Pill over Interactive Lab Hotspots */}
        {hoveredTarget && cursorCanvasPos && (
          <div
            className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border px-2.5 py-1 font-pixel text-[10px] tracking-wide whitespace-nowrap shadow-xl backdrop-blur-md ${
              hoveredTarget === 'dyno'
                ? 'border-cyan-400/80 bg-slate-950/90 text-cyan-200'
                : hoveredTarget === 'lift'
                  ? 'border-emerald-400/80 bg-slate-950/90 text-emerald-200'
                  : 'border-amber-400/80 bg-slate-950/90 text-amber-200'
            }`}
            style={{
              left: `${Math.max(12, Math.min(88, (cursorCanvasPos.x / LAB_WIDTH) * 100))}%`,
              top: `${Math.max(12, (cursorCanvasPos.y / LAB_HEIGHT) * 100 - 2.5)}%`,
            }}
          >
            {hoveredTarget === 'dyno'
              ? 'DİNAMOMETRE TESTİ — TIKLA'
              : hoveredTarget === 'lift'
                ? liftRaised
                  ? 'LİFTTEN İNDİR — TIKLA'
                  : 'LİFTE KALDIR — TIKLA'
                : 'ŞANZIMAN AYARLARI — TIKLA'}
          </div>
        )}

        {/* Bottom-Center Frosted-Glass Quick Station Dock */}
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border border-slate-700/60 bg-slate-950/78 px-2.5 py-2 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() =>
              setActiveStation((prev) => (prev === 'dyno' ? 'none' : 'dyno'))
            }
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 font-pixel text-[11px] transition ${
              activeStation === 'dyno'
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                : 'border-slate-700/80 bg-slate-900/75 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            <span>DİNAMOMETRE</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveStation((prev) => (prev === 'gearbox' ? 'none' : 'gearbox'))
            }
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 font-pixel text-[11px] transition ${
              activeStation === 'gearbox'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                : 'border-slate-700/80 bg-slate-900/75 text-slate-200 hover:border-amber-400/70 hover:text-amber-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>ŞANZIMAN</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveStation((prev) => (prev === 'ecu' ? 'none' : 'ecu'))
            }
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 font-pixel text-[11px] transition ${
              activeStation === 'ecu'
                ? 'border-rose-400 bg-rose-500/20 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.28)]'
                : 'border-slate-700/80 bg-slate-900/75 text-slate-200 hover:border-rose-400/70 hover:text-rose-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            <span>YAZILIM</span>
          </button>

          <button
            type="button"
            disabled={dynoRunning}
            onClick={handleToggleLift}
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 font-pixel text-[11px] transition ${
              dynoRunning
                ? 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-500'
                : liftRaised
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-[0_0_16px_rgba(52,211,153,0.28)]'
                  : 'border-slate-700/80 bg-slate-900/75 text-slate-200 hover:border-emerald-400/70 hover:text-emerald-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>{liftRaised ? 'LİFTTEN İNDİR' : 'LİFTE KALDIR'}</span>
          </button>

          {dynoRunning && (
            <div className="ml-1 flex items-center gap-2 rounded-xl border border-cyan-500/50 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px]">
              <span className="font-bold text-amber-300">
                {Math.round(liveDynoRpm).toLocaleString('tr-TR')} RPM
              </span>
              {perf.maxBoostPsi > 0 && (
                <span className="text-cyan-300">{liveDynoPsi.toFixed(1)} PSI</span>
              )}
            </div>
          )}
        </div>

        {/* FLOATING OVERLAY A: DİNAMOMETRE (DYNO TESTİ) */}
        {activeStation === 'dyno' && (
          <aside className="absolute top-16 right-3 bottom-16 z-30 flex w-[430px] max-w-[calc(100%-24px)] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-cyan-500/45 bg-slate-950/85 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-2.5">
              <div>
                <h2 className="font-pixel text-xs tracking-wide text-cyan-300 sm:text-sm">
                  DİNAMOMETRE (DYNO TESTİ)
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Aracının gerçek tekerlek beygir (BG) ve tork (Nm) eğrisini ölç.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveStation('none')}
                className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-pixel text-[10px] text-slate-300 transition hover:border-rose-400/80 hover:text-rose-200"
              >
                ✕ KAPAT
              </button>
            </div>

            {/* Trigger Pull + Live Telemetry */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
              <div className="flex flex-col font-mono text-[11px]">
                <span className="text-[10px] text-slate-400">CANLI TELEMETRİ</span>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="font-bold text-amber-300">
                    {Math.round(liveDynoRpm).toLocaleString('tr-TR')} RPM
                  </span>
                  {perf.maxBoostPsi > 0 && (
                    <span className="rounded border border-cyan-500/40 bg-cyan-950/50 px-1.5 py-0.5 text-[10px] text-cyan-300">
                      {liveDynoPsi.toFixed(1)} PSI
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={dynoRunning}
                onClick={handleStartDynoPull}
                className={`rounded-xl border px-3.5 py-2 font-pixel text-[11px] font-bold transition ${
                  dynoRunning
                    ? 'cursor-wait border-cyan-400/70 bg-cyan-900/40 text-cyan-200'
                    : 'border-amber-400 bg-amber-500 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.3)] hover:bg-amber-400'
                }`}
              >
                {dynoRunning ? 'ÖLÇÜM YAPILIYOR...' : 'DYNO TESTİ BAŞLAT'}
              </button>
            </div>

            {/* Peak Readout Cards */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-amber-500/35 bg-slate-900/75 px-2.5 py-2">
                <div className="text-[9px] tracking-wider text-slate-400">MAKS. GÜÇ</div>
                <div className="mt-0.5 font-pixel text-xs text-amber-300">
                  {perf.peakHorsepowerBg} BG
                </div>
                <div className="font-mono text-[9px] text-slate-400">
                  @ {perf.peakHorsepowerRpm.toLocaleString('tr-TR')} RPM
                </div>
              </div>

              <div className="rounded-xl border border-sky-500/35 bg-slate-900/75 px-2.5 py-2">
                <div className="text-[9px] tracking-wider text-slate-400">MAKS. TORK</div>
                <div className="mt-0.5 font-pixel text-xs text-sky-300">
                  {perf.peakTorqueNm} Nm
                </div>
                <div className="font-mono text-[9px] text-slate-400">
                  @ {perf.peakTorqueRpm.toLocaleString('tr-TR')} RPM
                </div>
              </div>

              <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 px-2.5 py-2">
                <div className="text-[9px] tracking-wider text-slate-400">
                  BESLEME &amp; NİTRO
                </div>
                <div className="mt-0.5 font-pixel text-[10px] leading-snug text-emerald-300">
                  {perf.maxBoostPsi > 0 ? `${perf.maxBoostPsi} PSI Turbo` : 'Atmosferik'}
                  {perf.nosBonusHp > 0 ? ` + ${perf.nosBonusHp} BG NOS` : ''}
                </div>
              </div>
            </div>

            {/* Live BG & Nm Dyno Chart */}
            <div className="flex flex-1 flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="font-pixel text-slate-200">
                  BEYGİR (BG) &amp; TORK (Nm) EĞRİSİ
                </span>
                <div className="flex items-center gap-2.5 font-mono text-[10px]">
                  <span className="flex items-center gap-1 text-amber-300">
                    <span className="inline-block h-2 w-2.5 bg-amber-400" />
                    BG
                  </span>
                  <span className="flex items-center gap-1 text-sky-300">
                    <span className="inline-block h-2 w-2.5 bg-sky-400" />
                    Nm
                  </span>
                </div>
              </div>

              <DynoCurveChart
                samples={dynoSamples}
                revealFraction={dynoHasRun ? dynoProgress : 1}
                redlineRpm={perf.effectiveEngine.redlineRpm}
                peakBg={perf.peakHorsepowerBg}
                peakBgRpm={perf.peakHorsepowerRpm}
                peakTorque={perf.peakTorqueNm}
                peakTorqueRpm={perf.peakTorqueRpm}
                isRunning={dynoRunning}
              />
            </div>
          </aside>
        )}

        {/* FLOATING OVERLAY B: ŞANZIMAN AYARLARI */}
        {activeStation === 'gearbox' && (
          <aside className="absolute top-16 right-3 bottom-16 z-30 flex w-[430px] max-w-[calc(100%-24px)] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-amber-500/45 bg-slate-950/85 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-2.5">
              <div>
                <h2 className="font-pixel text-xs tracking-wide text-amber-300 sm:text-sm">
                  ŞANZIMAN AYARLARI
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Vites oranlarını ve son dişliyi pist stratejine göre ayarla.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetGearbox}
                  className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1 font-pixel text-[9px] text-slate-200 transition hover:border-amber-400 hover:text-amber-300"
                >
                  Varsayılana Sıfırla
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStation('none')}
                  className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-pixel text-[10px] text-slate-300 transition hover:border-rose-400/80 hover:text-rose-200"
                >
                  ✕ KAPAT
                </button>
              </div>
            </div>

            {/* 6 Gear Ratio Sliders + Final Drive */}
            <div className="space-y-1.5">
              {car.gearbox.gearRatios.map((ratio, idx) => {
                const bounds = GEAR_SLIDER_BOUNDS[idx];
                const topKmh = Math.round(gearTopSpeeds[idx]);
                return (
                  <div
                    key={idx}
                    className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/75 px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 font-pixel text-[10px] text-slate-200">
                        <span
                          className="inline-block h-2 w-2 rounded-xs"
                          style={{ backgroundColor: GEAR_COLORS[idx] }}
                        />
                        {idx + 1}. Vites
                      </span>
                      <div className="flex items-center gap-2.5 font-mono text-[10px]">
                        <span className="text-slate-400">
                          Maks: <strong className="text-slate-200">{topKmh} km/s</strong>
                        </span>
                        <span className="min-w-[42px] text-right font-bold text-amber-300">
                          {ratio.toFixed(3)}
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={bounds.min}
                      max={bounds.max}
                      step={0.01}
                      value={ratio}
                      onChange={(e) => handleGearRatioChange(idx, Number(e.target.value))}
                      className="pixel-slider"
                    />
                  </div>
                );
              })}

              {/* Son Dişli (Final Drive) */}
              <div className="space-y-1 rounded-xl border border-amber-500/40 bg-slate-900/80 px-2.5 py-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-pixel text-[10px] text-amber-300">
                    Son Dişli (Final Drive)
                  </span>
                  <span className="font-mono text-[11px] font-bold text-amber-300">
                    {car.gearbox.finalDrive.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={2.8}
                  max={5.5}
                  step={0.05}
                  value={car.gearbox.finalDrive}
                  onChange={(e) =>
                    onUpdateGearbox({ finalDrive: Number(e.target.value) })
                  }
                  className="pixel-slider"
                />
                <div className="flex justify-between text-[9px] text-slate-400">
                  <span>2.80 (Yüksek Son Hız)</span>
                  <span>5.50 (Seri İvmelenme)</span>
                </div>
              </div>
            </div>

            {/* Live Vites - Hız Grafiği */}
            <div className="mt-auto space-y-1 rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-pixel text-sky-300">VİTES – HIZ GRAFİĞİ</span>
                <span className="font-mono text-[10px] text-slate-400">
                  Redline: {perf.effectiveEngine.redlineRpm.toLocaleString('tr-TR')} RPM
                </span>
              </div>
              <GearSpeedChart
                gearRatios={car.gearbox.gearRatios}
                gearTopSpeeds={gearTopSpeeds}
                redlineRpm={perf.effectiveEngine.redlineRpm}
                idleRpm={perf.effectiveEngine.idleRpm}
                maxChartSpeed={maxChartSpeed}
              />
            </div>
          </aside>
        )}

        {/* FLOATING OVERLAY C: ECU YAZILIM HARİTASI */}
        {activeStation === 'ecu' && (
          <aside className="absolute top-16 right-3 bottom-16 z-30 flex w-[430px] max-w-[calc(100%-24px)] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-rose-500/45 bg-slate-950/88 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-2.5">
              <div>
                <h2 className="font-pixel text-xs tracking-wide text-rose-300 sm:text-sm">
                  ECU YAZILIM HARİTASI
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Kademeli yakıt ve ateşleme haritası ile gücü artır; yüksek kademelerde zengin karışım siyah egzoz dumanı üretir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveStation('none')}
                className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-pixel text-[10px] text-slate-300 transition hover:border-rose-400/80 hover:text-rose-200"
              >
                ✕ KAPAT
              </button>
            </div>

            {/* Active Software Summary + Live Smoke Preview Trigger */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
              <div className="flex flex-col">
                <span className="text-[10px] tracking-wider text-slate-400">
                  AKTİF HARİTA • {activeEcuSpec.labelTr}
                </span>
                <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px]">
                  <span className="font-bold text-amber-300">
                    {perf.peakHorsepowerBg} BG
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="font-bold text-sky-300">
                    {perf.peakTorqueNm} Nm
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="text-[10px] text-slate-300">
                    {activeEcuSpec.smokeLabelTr}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTriggerRevTest}
                className="shrink-0 rounded-xl border border-rose-400/80 bg-rose-500/20 px-3 py-1.5 font-pixel text-[10px] font-bold text-rose-200 transition hover:bg-rose-500 hover:text-slate-950"
              >
                GAZ VER / TEST
              </button>
            </div>

            {/* Staged ECU Tune Cards (STOK / YAZILIM 1 / 2 / 3) */}
            <div className="flex flex-1 flex-col gap-2">
              {ecuProjections.map(
                ({ spec, peakBg, peakNm, deltaBgFromStock, deltaNmFromStock }) => {
                  const isActive = activeEcuStage === spec.stage;
                  const isOwned = spec.stage === 0 || ownedEcuStages.includes(spec.stage);
                  const canAfford = cash >= spec.price;

                  return (
                    <div
                      key={spec.stage}
                      className={`flex flex-col gap-1.5 rounded-xl border p-2.5 transition ${
                        isActive
                          ? 'border-rose-400/80 bg-rose-950/25 shadow-[0_0_16px_rgba(244,63,94,0.18)]'
                          : 'border-slate-800 bg-slate-900/75 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-pixel text-[11px] font-bold text-white">
                            {spec.labelTr}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                            {spec.smokeLabelTr}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] font-bold text-emerald-300">
                          {isOwned
                            ? spec.stage === 0
                              ? 'ÜCRETSİZ'
                              : 'SAHİPSİN'
                            : `${spec.price.toLocaleString('tr-TR')} $`}
                        </span>
                      </div>

                      <p className="text-[11px] leading-snug text-slate-400">
                        {spec.subtitleTr}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2 font-mono text-[10px]">
                          <span className="text-amber-300">
                            {peakBg} BG
                            {deltaBgFromStock > 0 && (
                              <strong className="ml-1 text-emerald-400">
                                (+{deltaBgFromStock})
                              </strong>
                            )}
                          </span>
                          <span className="text-slate-600">•</span>
                          <span className="text-sky-300">
                            {peakNm} Nm
                            {deltaNmFromStock > 0 && (
                              <strong className="ml-1 text-emerald-400">
                                (+{deltaNmFromStock})
                              </strong>
                            )}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={isActive || (!isOwned && !canAfford)}
                          onClick={() => onApplyEcuTune(spec.stage)}
                          className={`rounded-lg border px-2.5 py-1 font-pixel text-[9px] font-bold tracking-wider transition ${
                            isActive
                              ? 'cursor-default border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                              : isOwned
                                ? 'border-amber-400/80 bg-amber-500/20 text-amber-200 hover:bg-amber-400 hover:text-slate-950'
                                : canAfford
                                  ? 'border-rose-400 bg-rose-500 text-slate-950 hover:bg-rose-400'
                                  : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-500'
                          }`}
                        >
                          {isActive
                            ? 'AKTİF'
                            : isOwned
                              ? 'YÜKLE'
                              : 'SATIN AL & YÜKLE'}
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

interface GearSpeedChartProps {
  gearRatios: number[];
  gearTopSpeeds: number[];
  redlineRpm: number;
  idleRpm: number;
  maxChartSpeed: number;
}

function GearSpeedChart({
  gearRatios,
  gearTopSpeeds,
  redlineRpm,
  idleRpm,
  maxChartSpeed,
}: GearSpeedChartProps) {
  const W = 400;
  const H = 148;
  const padL = 32;
  const padR = 14;
  const padT = 14;
  const padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOfSpeed = (kmh: number) => padL + (kmh / maxChartSpeed) * plotW;
  const yOfRpm = (rpm: number) => padT + (1 - rpm / (redlineRpm + 500)) * plotH;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[146px] w-full">
      {[2000, 4000, 6000, 8000].map((rpm) => {
        if (rpm > redlineRpm) return null;
        const y = yOfRpm(rpm);
        return (
          <g key={rpm}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padL - 4}
              y={y + 3}
              textAnchor="end"
              fontSize="8"
              fontFamily="monospace"
              fill="#64748b"
            >
              {rpm / 1000}k
            </text>
          </g>
        );
      })}

      <line
        x1={padL}
        y1={yOfRpm(redlineRpm)}
        x2={W - padR}
        y2={yOfRpm(redlineRpm)}
        stroke="#ef4444"
        strokeWidth="1"
        strokeDasharray="3 3"
      />

      {[0, 60, 120, 180, 240, 300].map((spd) => {
        if (spd > maxChartSpeed) return null;
        const x = xOfSpeed(spd);
        return (
          <g key={spd}>
            <line
              x1={x}
              y1={padT}
              x2={x}
              y2={H - padB}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={x}
              y={H - 6}
              textAnchor="middle"
              fontSize="8"
              fontFamily="monospace"
              fill="#94a3b8"
            >
              {spd}
            </text>
          </g>
        );
      })}

      {gearRatios.map((ratio, idx) => {
        const topKmh = gearTopSpeeds[idx];
        const prevTopKmh = idx === 0 ? 0 : gearTopSpeeds[idx - 1];
        const startRpm =
          idx === 0
            ? idleRpm
            : Math.min(redlineRpm, redlineRpm * (ratio / gearRatios[idx - 1]));

        const x0 = xOfSpeed(prevTopKmh);
        const y0 = yOfRpm(startRpm);
        const x1 = xOfSpeed(topKmh);
        const y1 = yOfRpm(redlineRpm);

        return (
          <g key={idx}>
            {idx > 0 && (
              <line
                x1={x0}
                y1={yOfRpm(redlineRpm)}
                x2={x0}
                y2={y0}
                stroke="#475569"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
            <line
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              stroke={GEAR_COLORS[idx]}
              strokeWidth="2.2"
            />
            <circle cx={x1} cy={y1} r="2.8" fill={GEAR_COLORS[idx]} />
            <text
              x={x1}
              y={y1 - 5}
              textAnchor="middle"
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="bold"
              fill={GEAR_COLORS[idx]}
            >
              {idx + 1}. ({Math.round(topKmh)})
            </text>
          </g>
        );
      })}

      <text
        x={W - padR}
        y={H - 6}
        textAnchor="end"
        fontSize="7.5"
        fontFamily="monospace"
        fill="#64748b"
      >
        km/s
      </text>
    </svg>
  );
}

interface DynoCurveChartProps {
  samples: DynoSamplePoint[];
  revealFraction: number;
  redlineRpm: number;
  peakBg: number;
  peakBgRpm: number;
  peakTorque: number;
  peakTorqueRpm: number;
  isRunning: boolean;
}

function DynoCurveChart({
  samples,
  revealFraction,
  redlineRpm,
  peakBg,
  peakBgRpm,
  peakTorque,
  peakTorqueRpm,
  isRunning,
}: DynoCurveChartProps) {
  const W = 400;
  const H = 175;
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(
    250,
    Math.ceil((Math.max(peakBg, peakTorque) * 1.15) / 50) * 50
  );
  const minRpm = 1000;
  const visibleCount = Math.max(
    1,
    Math.ceil(samples.length * Math.max(0.02, Math.min(1, revealFraction)))
  );
  const visibleSamples = samples.slice(0, visibleCount);

  const xOfRpm = (rpm: number) =>
    padL + ((rpm - minRpm) / Math.max(1, redlineRpm - minRpm)) * plotW;
  const yOfVal = (val: number) => padT + (1 - val / maxVal) * plotH;

  const bgPath = visibleSamples
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xOfRpm(pt.rpm).toFixed(1)} ${yOfVal(pt.bg).toFixed(1)}`
    )
    .join(' ');
  const torquePath = visibleSamples
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xOfRpm(pt.rpm).toFixed(1)} ${yOfVal(pt.torqueNm).toFixed(1)}`
    )
    .join(' ');

  const latestPt = visibleSamples[visibleSamples.length - 1];
  const gridSteps = 4;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[175px] w-full">
      {Array.from({ length: gridSteps + 1 }, (_, i) => {
        const val = Math.round((maxVal / gridSteps) * i);
        const y = yOfVal(val);
        return (
          <g key={i}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={y + 3}
              textAnchor="end"
              fontSize="8"
              fontFamily="monospace"
              fill="#94a3b8"
            >
              {val}
            </text>
          </g>
        );
      })}

      {[2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000].map((rpm) => {
        if (rpm > redlineRpm) return null;
        const x = xOfRpm(rpm);
        return (
          <g key={rpm}>
            <line
              x1={x}
              y1={padT}
              x2={x}
              y2={H - padB}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={x}
              y={H - 6}
              textAnchor="middle"
              fontSize="8"
              fontFamily="monospace"
              fill="#94a3b8"
            >
              {rpm / 1000}k
            </text>
          </g>
        );
      })}

      <path d={torquePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
      <path d={bgPath} fill="none" stroke="#f59e0b" strokeWidth="2.6" />

      {isRunning && latestPt && (
        <g>
          <line
            x1={xOfRpm(latestPt.rpm)}
            y1={padT}
            x2={xOfRpm(latestPt.rpm)}
            y2={H - padB}
            stroke="#e2e8f0"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle cx={xOfRpm(latestPt.rpm)} cy={yOfVal(latestPt.bg)} r="3.8" fill="#fbbf24" />
          <circle
            cx={xOfRpm(latestPt.rpm)}
            cy={yOfVal(latestPt.torqueNm)}
            r="3.8"
            fill="#38bdf8"
          />
        </g>
      )}

      {!isRunning && (
        <g>
          <circle
            cx={xOfRpm(peakBgRpm)}
            cy={yOfVal(peakBg)}
            r="3.8"
            fill="#fbbf24"
            stroke="#0f172a"
            strokeWidth="1.4"
          />
          <text
            x={Math.min(W - 44, xOfRpm(peakBgRpm) - 6)}
            y={Math.max(22, yOfVal(peakBg) - 7)}
            textAnchor="end"
            fontSize="8"
            fontFamily="monospace"
            fontWeight="bold"
            fill="#fde047"
          >
            {peakBg} BG
          </text>

          <circle
            cx={xOfRpm(peakTorqueRpm)}
            cy={yOfVal(peakTorque)}
            r="3.6"
            fill="#38bdf8"
            stroke="#0f172a"
            strokeWidth="1.4"
          />
          <text
            x={xOfRpm(peakTorqueRpm)}
            y={Math.min(H - 26, yOfVal(peakTorque) + 13)}
            textAnchor="middle"
            fontSize="8"
            fontFamily="monospace"
            fontWeight="bold"
            fill="#7dd3fc"
          >
            {peakTorque} Nm
          </text>
        </g>
      )}
    </svg>
  );
}

function drawHotspotHighlight(
  ctx: CanvasRenderingContext2D,
  rect: RectBox,
  colorRgb: string,
  isHighlighted: boolean,
  elapsedSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 3.2);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;

  if (isHighlighted) {
    ctx.fillStyle = `rgba(${colorRgb}, 0.14)`;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = `rgba(${colorRgb}, 0.95)`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  } else {
    // Tasteful subtle breathing corner brackets so interactive stations are discoverable
    const cornerAlpha = 0.38 + pulse * 0.28;
    const cornerLen = 16;
    ctx.strokeStyle = `rgba(${colorRgb}, ${cornerAlpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    const { x, y, w, h } = rect;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x, y + cornerLen);
    ctx.lineTo(x, y);
    ctx.lineTo(x + cornerLen, y);
    // Top-right
    ctx.moveTo(x + w - cornerLen, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + cornerLen);
    // Bottom-right
    ctx.moveTo(x + w, y + h - cornerLen);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - cornerLen, y + h);
    // Bottom-left
    ctx.moveTo(x + cornerLen, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h - cornerLen);
    ctx.stroke();
  }
  ctx.restore();
}

function renderEngineeringLab(
  ctx: CanvasRenderingContext2D,
  carRenderer: PixelArtCarRenderer,
  sim: {
    running: boolean;
    wheelAngleRad: number;
    wheelSpinSpeed: number;
    rollerAngleRad: number;
    flameTimerSec: number;
    revTestTimerSec: number;
    smokeParticles: LabSmokePuff[];
    carCenterX: number;
    entryElapsedSec: number;
    liftProgress: number;
    liftTarget: number;
    activeStation: LabStation;
    hoveredTarget: LabHoverTarget;
    car: Car;
    perf: ReturnType<typeof computeCarPerformance>;
  },
  elapsedSec: number
): void {
  // ZERO COLOR REGRESSION GUARD: reset composite, filter, and alpha before drawing backdrop
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;

  if (labBackdropImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(labBackdropImg, 0, 0, LAB_WIDTH, LAB_HEIGHT);
  } else {
    ctx.fillStyle = '#0f1624';
    ctx.fillRect(0, 0, LAB_WIDTH, LAB_HEIGHT);
  }

  // Reset cleanly and enable high-quality smoothing for interactive hotspots, rollers, shadows & HD car
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Interactive glowing lab station hotspots
  const dynoActive = sim.hoveredTarget === 'dyno' || sim.activeStation === 'dyno';
  const gearboxActive =
    sim.hoveredTarget === 'gearbox' || sim.activeStation === 'gearbox';
  const liftActive = sim.hoveredTarget === 'lift' || sim.liftTarget > 0;
  drawHotspotHighlight(ctx, DYNO_MONITORS_RECT, '34, 211, 238', dynoActive, elapsedSec);
  drawHotspotHighlight(ctx, GEARBOX_CART_RECT, '251, 191, 36', gearboxActive, elapsedSec);
  drawHotspotHighlight(ctx, LIFT_CONTROL_RECT, '52, 211, 153', liftActive, elapsedSec);

  // Smooth 650ms cubic-out drive-in arrival + brake suspension pitch settle
  const entryRawT = Math.max(0, Math.min(1, sim.entryElapsedSec / LAB_ENTRY_DURATION_SEC));
  const entryEased = 1 - Math.pow(1 - entryRawT, 3);
  const entryOffsetX = Math.round(-LAB_ENTRY_DISTANCE_PX * (1 - entryEased));

  let entryBrakePitchRad = 0;
  let entrySettleBouncePx = 0;
  if (entryRawT > 0.56 && entryRawT < 1) {
    const bt = (entryRawT - 0.56) / 0.44;
    const damp = 1 - bt;
    entryBrakePitchRad = Math.sin(bt * Math.PI * 1.4) * 0.01 * damp;
    entrySettleBouncePx = Math.sin(bt * Math.PI * 1.6) * 1.4 * damp;
  }

  // Smooth 900ms hydraulic lift ease-in-out
  const lp = Math.max(0, Math.min(1, sim.liftProgress));
  const liftEased = lp * lp * (3 - 2 * lp);
  const liftHeightPx = Math.round(liftEased * HYDRAULIC_LIFT_MAX_PX);

  // Compute exact 960x324 HD car placement on the white reflective studio floor pad
  const bp = CAR_BLUEPRINTS[sim.car.bodyStyle];
  const scale = LAB_CAR_SCALE;
  const scaledCarW = PixelArtCarRenderer.SPRITE_WIDTH * scale;
  const effectiveCenterX = sim.carCenterX + entryOffsetX;
  const carDestX = Math.round(effectiveCenterX - scaledCarW / 2);
  const baseCarDestY = Math.round(LAB_FLOOR_Y - PixelArtCarRenderer.GROUND_Y * scale);
  const carDestY = baseCarDestY - liftHeightPx;

  // Subtle recessed dyno roller pits beneath the driven axle(s)
  const rearAxleX = Math.round(carDestX + bp.rearWheelX * scale);
  const frontAxleX = Math.round(carDestX + bp.frontWheelX * scale);
  const rollerAxles =
    sim.car.drivetrain === 'FWD'
      ? [frontAxleX]
      : sim.car.drivetrain === 'RWD'
        ? [rearAxleX]
        : [rearAxleX, frontAxleX];

  for (const ax of rollerAxles) {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(ax - 54, LAB_FLOOR_Y - 2, 108, 18);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ax - 54, LAB_FLOOR_Y - 2, 108, 18);

    for (const offset of [-24, 24]) {
      const cx = ax + offset;
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 16, LAB_FLOOR_Y + 1, 32, 12);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 14, LAB_FLOOR_Y + 2, 28, 10);
      const stripeShift = Math.round(Math.sin(sim.rollerAngleRad) * 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 13, LAB_FLOOR_Y + 6 + stripeShift, 26, 2);
    }
    ctx.restore();
  }

  // Heavy-duty 2-post hydraulic lift columns & chrome pistons rising behind the car
  const liftPostRearX = Math.round(rearAxleX + 74);
  const liftPostFrontX = Math.round(frontAxleX - 74);
  const rockerContactY =
    carDestY +
    Math.round(
      (bp.rockerY * 3 +
        PixelArtCarRenderer.getRideShiftY(
          sim.car.visual.rideHeightPx + liftEased * 1.2,
          0
        )) *
        scale
    );

  if (liftEased > 0.005) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = Math.min(1, liftEased * 3);

    // Subtle cool under-chassis LED inspection lighting reflecting off the lab pad
    const underLight = ctx.createRadialGradient(
      effectiveCenterX,
      LAB_FLOOR_Y - 4,
      20,
      effectiveCenterX,
      LAB_FLOOR_Y - 4,
      scaledCarW * 0.42
    );
    underLight.addColorStop(0, `rgba(186, 230, 253, ${(0.28 * liftEased).toFixed(3)})`);
    underLight.addColorStop(0.55, `rgba(56, 189, 248, ${(0.12 * liftEased).toFixed(3)})`);
    underLight.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = underLight;
    ctx.beginPath();
    ctx.ellipse(
      effectiveCenterX,
      LAB_FLOOR_Y - 2,
      scaledCarW * 0.42,
      26,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Twin heavy-duty 2-post hydraulic columns + telescoping chrome pistons
    const postTopY = Math.round(LAB_FLOOR_Y - 224 - liftHeightPx * 0.25);
    const padY = Math.min(LAB_FLOOR_Y - 8, rockerContactY + 2);
    for (const px of [liftPostRearX, liftPostFrontX]) {
      // Bolted steel floor anchor plate
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px - 22, LAB_FLOOR_Y - 6, 44, 10);
      ctx.fillStyle = '#475569';
      ctx.fillRect(px - 20, LAB_FLOOR_Y - 6, 40, 2);

      // Outer structural hydraulic column (behind car body)
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px - 11, postTopY, 22, LAB_FLOOR_Y - postTopY - 4);
      ctx.fillStyle = '#334155';
      ctx.fillRect(px - 8, postTopY + 2, 7, LAB_FLOOR_Y - postTopY - 8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 6, postTopY + 2, 4, LAB_FLOOR_Y - postTopY - 8);

      // Safety-lock hazard collar at top of column
      ctx.fillStyle = '#10b981';
      ctx.fillRect(px - 11, postTopY + 4, 22, 4);

      // Telescoping hydraulic inner chrome cylinder supporting the lifting carriage
      const pistonH = Math.max(8, LAB_FLOOR_Y - padY);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(px - 5, padY, 10, pistonH - 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px - 3, padY, 3, pistonH - 4);

      // Horizontal steel lift arm & rubber jack pad contacting the rocker panel
      ctx.fillStyle = '#334155';
      ctx.fillRect(px - 20, padY - 2, 40, 8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 14, padY - 6, 28, 5);
    }

    // Cross-bay floor LED inspection strip between the two posts
    ctx.fillStyle = `rgba(125, 211, 252, ${(0.45 * liftEased).toFixed(3)})`;
    ctx.fillRect(liftPostRearX + 18, LAB_FLOOR_Y - 2, liftPostFrontX - liftPostRearX - 36, 3);
    ctx.restore();
  }

  // Soft vertical mirror floor reflection on the polished white lab pad
  const idleBounce =
    (sim.running
      ? Math.sin(elapsedSec * 60) * 1.1
      : sim.revTestTimerSec > 0
        ? Math.sin(elapsedSec * 52) * 0.9
        : 0) + entrySettleBouncePx;
  const carRenderState: CarRenderState = {
    visual: {
      ...sim.car.visual,
      headlightsOn: false,
      // Subtle +4px unloaded wheel droop when lifted off the pad
      rideHeightPx: sim.car.visual.rideHeightPx + liftEased * 1.2,
    },
    bodyStyle: sim.car.bodyStyle,
    upgrades: sim.perf.visualUpgrades,
    liveryPixels: sim.car.liveryPixels,
    wheelAngleRad: sim.wheelAngleRad,
    wheelSpinSpeed: sim.wheelSpinSpeed,
    idleBouncePx: idleBounce,
    elapsedSec,
  };

  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  carRenderer.renderReflectionTo(
    ctx,
    carDestX,
    LAB_FLOOR_Y + Math.round(liftHeightPx * 0.45),
    carRenderState,
    scale,
    0.22 * (1 - liftEased * 0.48)
  );

  // Grounded radial contact shadow beneath chassis & tires (softens/widens as lift rises)
  ctx.save();
  const shadowRx = scaledCarW * (0.46 + liftEased * 0.08);
  const shadowRy = 15 + liftEased * 7;
  const shadowPeakAlpha = 0.62 * (1 - liftEased * 0.45);
  const shadowGrad = ctx.createRadialGradient(
    effectiveCenterX,
    LAB_FLOOR_Y + 2,
    30,
    effectiveCenterX,
    LAB_FLOOR_Y + 2,
    shadowRx
  );
  shadowGrad.addColorStop(0, `rgba(6, 10, 18, ${shadowPeakAlpha.toFixed(3)})`);
  shadowGrad.addColorStop(0.7, `rgba(6, 10, 18, ${(shadowPeakAlpha * 0.52).toFixed(3)})`);
  shadowGrad.addColorStop(1, 'rgba(6, 10, 18, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(effectiveCenterX, LAB_FLOOR_Y + 2, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Render active 960x324 HD car with intact clear-coat shader & visual upgrades
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  if (Math.abs(entryBrakePitchRad) > 0.0002) {
    const pivotX = effectiveCenterX + scaledCarW * 0.05;
    const pivotY = LAB_FLOOR_Y - 26 - liftHeightPx;
    ctx.translate(pivotX, pivotY);
    ctx.rotate(entryBrakePitchRad);
    ctx.translate(-pivotX, -pivotY);
  }
  carRenderer.renderTo(ctx, carDestX, carDestY, carRenderState, scale);
  ctx.restore();

  // Foreground steel lift swing-arm pads hugging the rocker pinch-welds when raised
  if (liftEased > 0.05) {
    const padY = Math.min(LAB_FLOOR_Y - 8, rockerContactY + 2);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = Math.min(1, liftEased * 2.2);
    for (const px of [liftPostRearX, liftPostFrontX]) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 12, padY - 4, 24, 5);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px - 10, padY + 1, 20, 3);
    }
    ctx.restore();
  }

  // Progressive dark/black ECU tune exhaust smoke plumes trailing behind exhaust tip
  if (sim.smokeParticles.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    for (const p of sim.smokeParticles) {
      const t = Math.max(0, Math.min(1, p.age / p.maxAge));
      const fade = (1 - t) * (1 - t * 0.35);
      const outerAlpha = Math.min(0.86, fade * (0.38 + p.density * 0.44));
      const coreAlpha = Math.min(0.92, fade * (0.28 + p.density * 0.56));
      const outerGrad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius);
      outerGrad.addColorStop(0, `rgba(12, 14, 18, ${coreAlpha.toFixed(3)})`);
      outerGrad.addColorStop(0.55, `rgba(28, 32, 39, ${outerAlpha.toFixed(3)})`);
      outerGrad.addColorStop(1, 'rgba(35, 40, 48, 0)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Redline dyno exhaust backfire flame burst anchored cleanly at per-model exhaust tip
  if (sim.flameTimerSec > 0) {
    const rideShiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(sim.car.visual.rideHeightPx) * scale
    );
    const tipX = Math.round(
      carDestX +
        (sim.perf.visualUpgrades.hasTitaniumExhaust ? bp.exhaustX - 10 : bp.exhaustX) *
          scale
    );
    const tipY = Math.round(carDestY + bp.exhaustY * scale + rideShiftY + idleBounce);
    const flameLen = Math.round((56 + Math.random() * 44) * scale);

    ctx.save();
    ctx.fillStyle = 'rgba(234, 88, 12, 0.92)';
    ctx.beginPath();
    ctx.ellipse(tipX - flameLen * 0.5, tipY, flameLen * 0.52, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(250, 204, 21, 0.95)';
    ctx.beginPath();
    ctx.ellipse(tipX - flameLen * 0.35, tipY, flameLen * 0.36, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
    ctx.beginPath();
    ctx.ellipse(tipX - flameLen * 0.2, tipY, flameLen * 0.2, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(tipX - 8, tipY, 8, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
