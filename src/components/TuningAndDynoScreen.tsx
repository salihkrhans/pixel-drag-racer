import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { DEFAULT_FINAL_DRIVE, DEFAULT_GEAR_RATIOS } from '../data/starterData';
import { interpolateEngineTorque } from '../engine/DragPhysicsEngine';
import { GameLoop } from '../engine/GameLoop';
import { computeCarPerformance, torqueToBg } from '../engine/PerformanceCalculator';
import { PixelArtCarRenderer } from '../graphics/PixelArtCarRenderer';
import type { Car, GearboxSpec } from '../types/game';

interface TuningAndDynoScreenProps {
  car: Car;
  onUpdateGearbox: (patch: Partial<GearboxSpec>) => void;
}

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

const DYNO_CANVAS_W = 960;
const DYNO_CANVAS_H = 408;
const DYNO_BASE_W = 512;
const DYNO_BASE_H = 218;
const DYNO_SCENE_SCALE = DYNO_CANVAS_W / DYNO_BASE_W; // 1.875x HD scaling
// 960x324 HD car scaled into 512x218 base units -> 636px wide on 960x408 HD canvas
const DYNO_CAR_SCALE = 1.06 / 3;
const DYNO_PULL_DURATION_SEC = 3.0;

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
  onUpdateGearbox,
}: TuningAndDynoScreenProps) {
  const perf = useMemo(() => computeCarPerformance(car), [car]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Dyno pull state
  const [dynoRunning, setDynoRunning] = useState(false);
  const [dynoProgress, setDynoProgress] = useState(1); // 0..1 curve reveal; starts at 1 so chart is ready or animates 0->1 on pull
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

  // Mutable dyno animation refs for decoupled 60 FPS canvas rendering
  const dynoSimRef = useRef({
    running: false,
    pullTimeSec: 0,
    wheelAngleRad: 0,
    rollerAngleRad: 0,
    flameTimerSec: 0,
    car,
    perf,
  });

  useEffect(() => {
    dynoSimRef.current.car = car;
    dynoSimRef.current.perf = perf;
  }, [car, perf]);

  const handleStartDynoPull = () => {
    soundEngine.unlock();
    soundEngine.startEngine();
    dynoSimRef.current.running = true;
    dynoSimRef.current.pullTimeSec = 0;
    dynoSimRef.current.flameTimerSec = 0;
    setDynoRunning(true);
    setDynoHasRun(true);
    setDynoProgress(0);
    setLiveDynoRpm(perf.effectiveEngine.idleRpm);
    setLiveDynoPsi(0);
  };

  // 60 FPS Pixel-Art Dyno Roller Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const carRenderer = new PixelArtCarRenderer();
    let uiSyncAccum = 0;

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const sim = dynoSimRef.current;
        const eng = sim.perf.effectiveEngine;

        if (sim.flameTimerSec > 0) {
          sim.flameTimerSec = Math.max(0, sim.flameTimerSec - dt);
        }

        let currentRpm = eng.idleRpm;
        let currentPsi = 0;

        if (sim.running) {
          sim.pullTimeSec += dt;
          const t = Math.min(1, sim.pullTimeSec / DYNO_PULL_DURATION_SEC);
          // Smooth realistic dyno sweep curve (slight ease-in at low RPM, fierce charge to redline)
          const sweep = Math.pow(t, 0.88);
          currentRpm = eng.idleRpm + sweep * (eng.redlineRpm - eng.idleRpm);
          currentPsi =
            sim.perf.maxBoostPsi > 0
              ? sim.perf.maxBoostPsi * Math.max(0, Math.min(1, (currentRpm - 2400) / 3000))
              : 0;

          const angularVel = 8 + sweep * 68;
          sim.wheelAngleRad = (sim.wheelAngleRad + angularVel * dt) % (Math.PI * 2);
          sim.rollerAngleRad = (sim.rollerAngleRad - angularVel * 1.4 * dt) % (Math.PI * 2);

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
            sim.flameTimerSec = 0.34;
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
        } else {
          // Gentle coast down if flame is still fading
          if (sim.flameTimerSec > 0) {
            sim.wheelAngleRad = (sim.wheelAngleRad + 22 * dt) % (Math.PI * 2);
            sim.rollerAngleRad = (sim.rollerAngleRad - 30 * dt) % (Math.PI * 2);
          }
        }
      },
      onRender: (_alpha, elapsedSec) => {
        const sim = dynoSimRef.current;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        renderDynoBay(ctx, carRenderer, sim, elapsedSec);
      },
    });

    loop.start();
    return () => {
      loop.stop();
      soundEngine.stopEngine();
    };
  }, []);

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

  // Compute top speeds per gear for the live chart
  const gearTopSpeeds = car.gearbox.gearRatios.map((ratio) =>
    computeGearTopSpeedKmh(
      perf.effectiveEngine.redlineRpm,
      ratio,
      car.gearbox.finalDrive,
      car.wheelRadiusM
    )
  );
  const maxChartSpeed = Math.max(260, Math.ceil((Math.max(...gearTopSpeeds) + 20) / 20) * 20);

  return (
    <div className="mx-auto grid h-full w-full max-w-[1440px] grid-cols-1 gap-3 p-3 lg:grid-cols-12">
      {/* LEFT PANEL: ŞANZIMAN AYARLARI (Gearbox Tuning + Live Speed-RPM Chart) */}
      <section className="pixel-panel flex flex-col gap-3 p-3.5 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-pixel text-sm text-amber-400">ŞANZIMAN AYARLARI</h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Vites oranlarını ve son dişliyi pist stratejine göre ayarla.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetGearbox}
            className="pixel-btn bg-[#161e2e] px-2.5 py-1.5 font-pixel text-[10px] text-slate-200 hover:border-amber-400 hover:text-amber-300"
          >
            Varsayılana Sıfırla
          </button>
        </div>

        {/* 6 Gear Ratio Sliders + Final Drive */}
        <div className="space-y-2.5">
          {car.gearbox.gearRatios.map((ratio, idx) => {
            const bounds = GEAR_SLIDER_BOUNDS[idx];
            const topKmh = Math.round(gearTopSpeeds[idx]);
            return (
              <div key={idx} className="pixel-inset space-y-1 px-2.5 py-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 font-pixel text-slate-200">
                    <span
                      className="inline-block h-2.5 w-2.5"
                      style={{ backgroundColor: GEAR_COLORS[idx] }}
                    />
                    {idx + 1}. Vites
                  </span>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-[10px] text-slate-400">
                      Maks: <strong className="text-slate-200">{topKmh} km/s</strong>
                    </span>
                    <span className="min-w-[46px] text-right font-bold text-amber-300">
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
          <div className="pixel-inset space-y-1 border-amber-500/40 px-2.5 py-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-pixel text-amber-300">Son Dişli (Final Drive)</span>
              <span className="font-mono font-bold text-amber-300">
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
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>2.80 (Yüksek Son Hız)</span>
              <span>5.50 (Seri İvmelenme)</span>
            </div>
          </div>
        </div>

        {/* Live Vites - Hız Grafiği (Gear Speed-RPM Chart) */}
        <div className="pixel-inset mt-auto space-y-1.5 p-2.5">
          <div className="flex items-center justify-between text-[11px]">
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
      </section>

      {/* RIGHT PANEL: DİNAMOMETRE (Interactive Dyno Rollers & BG/Nm Curve) */}
      <section className="pixel-panel flex flex-col gap-3 p-3.5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-pixel text-sm text-sky-300">DİNAMOMETRE (DYNO TESTİ)</h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Aracının gerçek tekerlek beygir (BG) ve tork (Nm) eğrisini ölç.
            </p>
          </div>
          <button
            type="button"
            disabled={dynoRunning}
            onClick={handleStartDynoPull}
            className={`pixel-btn px-4 py-2 font-pixel text-xs font-bold ${
              dynoRunning
                ? 'cursor-wait border-sky-400 bg-sky-900/50 text-sky-200'
                : 'border-amber-400 bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {dynoRunning ? 'ÖLÇÜM YAPILIYOR...' : 'DYNO TESTİ BAŞLAT'}
          </button>
        </div>

        {/* Pixel-Art Car on Spinning Dyno Rollers */}
        <div className="pixel-inset relative overflow-hidden bg-[#0a0e16] p-1.5">
          <canvas
            ref={canvasRef}
            width={DYNO_CANVAS_W}
            height={DYNO_CANVAS_H}
            className="pixel-canvas mx-auto aspect-[960/408] w-full max-w-[680px] object-contain"
          />

          {/* Live Dyno Overlay Telemetry */}
          <div className="pointer-events-none absolute top-2.5 right-3 flex items-center gap-2 font-mono text-[11px]">
            <span className="border border-slate-700 bg-slate-950/90 px-2 py-0.5 text-amber-300">
              {Math.round(liveDynoRpm).toLocaleString('tr-TR')} RPM
            </span>
            {perf.maxBoostPsi > 0 && (
              <span className="border border-sky-500/60 bg-slate-950/90 px-2 py-0.5 text-sky-300">
                {liveDynoPsi.toFixed(1)} PSI
              </span>
            )}
          </div>
        </div>

        {/* Peak Readout Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="pixel-inset border-amber-500/40 px-3 py-2">
            <div className="text-[10px] tracking-wider text-slate-400">MAKS. GÜÇ</div>
            <div className="mt-0.5 font-pixel text-sm text-amber-300">
              {perf.peakHorsepowerBg} BG{' '}
              <span className="font-mono text-[11px] text-slate-400">
                @ {perf.peakHorsepowerRpm.toLocaleString('tr-TR')} RPM
              </span>
            </div>
          </div>

          <div className="pixel-inset border-sky-500/40 px-3 py-2">
            <div className="text-[10px] tracking-wider text-slate-400">MAKS. TORK</div>
            <div className="mt-0.5 font-pixel text-sm text-sky-300">
              {perf.peakTorqueNm} Nm{' '}
              <span className="font-mono text-[11px] text-slate-400">
                @ {perf.peakTorqueRpm.toLocaleString('tr-TR')} RPM
              </span>
            </div>
          </div>

          <div className="pixel-inset px-3 py-2">
            <div className="text-[10px] tracking-wider text-slate-400">
              BESLEME & NİTRO
            </div>
            <div className="mt-0.5 font-pixel text-xs text-emerald-300">
              {perf.maxBoostPsi > 0 ? `${perf.maxBoostPsi} PSI Turbo` : 'Atmosferik'}
              {perf.nosBonusHp > 0 ? ` + ${perf.nosBonusHp} BG NOS` : ''}
            </div>
          </div>
        </div>

        {/* Live Animated BG & Nm Dyno Chart */}
        <div className="pixel-inset flex flex-1 flex-col justify-between p-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-pixel text-slate-200">
              BEYGİR (BG) & TORK (Nm) EĞRİSİ
            </span>
            <div className="flex items-center gap-3 font-mono text-[10px]">
              <span className="flex items-center gap-1 text-amber-300">
                <span className="inline-block h-2 w-3 bg-amber-400" />
                Beygir (BG)
              </span>
              <span className="flex items-center gap-1 text-sky-300">
                <span className="inline-block h-2 w-3 bg-sky-400" />
                Tork (Nm)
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
      </section>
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
  const W = 420;
  const H = 165;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOfSpeed = (kmh: number) => padL + (kmh / maxChartSpeed) * plotW;
  const yOfRpm = (rpm: number) => padT + (1 - rpm / (redlineRpm + 500)) * plotH;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[168px] w-full">
      {/* Horizontal RPM grid */}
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

      {/* Redline dashed marker */}
      <line
        x1={padL}
        y1={yOfRpm(redlineRpm)}
        x2={W - padR}
        y2={yOfRpm(redlineRpm)}
        stroke="#ef4444"
        strokeWidth="1"
        strokeDasharray="3 3"
      />

      {/* Vertical speed grid */}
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
              y={H - 7}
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

      {/* Gear lines from start RPM to Redline top speed */}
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
            {/* Shift drop vertical guide */}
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
        y={H - 7}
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
  const W = 560;
  const H = 200;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 24;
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
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOfRpm(pt.rpm).toFixed(1)} ${yOfVal(pt.bg).toFixed(1)}`)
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
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[205px] w-full">
      {/* Horizontal value grid */}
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
              fontSize="8.5"
              fontFamily="monospace"
              fill="#94a3b8"
            >
              {val}
            </text>
          </g>
        );
      })}

      {/* Vertical RPM grid */}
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
              y={H - 7}
              textAnchor="middle"
              fontSize="8.5"
              fontFamily="monospace"
              fill="#94a3b8"
            >
              {rpm / 1000}k
            </text>
          </g>
        );
      })}

      {/* Torque Curve (Sky) */}
      <path d={torquePath} fill="none" stroke="#38bdf8" strokeWidth="2.5" />

      {/* Horsepower Curve (Amber) */}
      <path d={bgPath} fill="none" stroke="#f59e0b" strokeWidth="2.8" />

      {/* Live sweep cursor during pull */}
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
          <circle
            cx={xOfRpm(latestPt.rpm)}
            cy={yOfVal(latestPt.bg)}
            r="4"
            fill="#fbbf24"
          />
          <circle
            cx={xOfRpm(latestPt.rpm)}
            cy={yOfVal(latestPt.torqueNm)}
            r="4"
            fill="#38bdf8"
          />
        </g>
      )}

      {/* Peak markers once curve completes */}
      {!isRunning && (
        <g>
          <circle
            cx={xOfRpm(peakBgRpm)}
            cy={yOfVal(peakBg)}
            r="4"
            fill="#fbbf24"
            stroke="#0f172a"
            strokeWidth="1.5"
          />
          <text
            x={Math.min(W - 60, xOfRpm(peakBgRpm) - 6)}
            y={Math.max(24, yOfVal(peakBg) - 8)}
            textAnchor="end"
            fontSize="8.5"
            fontFamily="monospace"
            fontWeight="bold"
            fill="#fde047"
          >
            {peakBg} BG
          </text>

          <circle
            cx={xOfRpm(peakTorqueRpm)}
            cy={yOfVal(peakTorque)}
            r="3.8"
            fill="#38bdf8"
            stroke="#0f172a"
            strokeWidth="1.5"
          />
          <text
            x={xOfRpm(peakTorqueRpm)}
            y={Math.min(H - 30, yOfVal(peakTorque) + 14)}
            textAnchor="middle"
            fontSize="8.5"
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

function renderDynoBay(
  ctx: CanvasRenderingContext2D,
  carRenderer: PixelArtCarRenderer,
  sim: {
    running: boolean;
    wheelAngleRad: number;
    rollerAngleRad: number;
    flameTimerSec: number;
    car: Car;
    perf: ReturnType<typeof computeCarPerformance>;
  },
  elapsedSec: number
): void {
  const W = DYNO_BASE_W;
  const H = DYNO_BASE_H;
  const floorY = 166;
  const scale = DYNO_CAR_SCALE;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(DYNO_SCENE_SCALE, DYNO_SCENE_SCALE);

  // Back dyno room wall
  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, W, floorY);
  // Crisp industrial acoustic wall panels
  for (let x = 0; x < W; x += 38) {
    ctx.fillStyle = '#171f2f';
    ctx.fillRect(x, 18, 32, floorY - 44);
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(x + 32, 18, 6, floorY - 44);
    // Acoustic rib detail
    ctx.fillStyle = '#1e283b';
    ctx.fillRect(x + 2, 20, 28, 2);
  }
  // Caution hazard stripe along lower dyno wall
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, floorY - 19, W, 9);
  ctx.fillStyle = '#0f141e';
  for (let x = 0; x < W; x += 18) {
    ctx.fillRect(x, floorY - 19, 9, 9);
  }

  // Overhead dyno fan / studio LED fixture
  ctx.fillStyle = '#1c2434';
  ctx.fillRect(140, 9, 232, 10);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(152, 19, 208, 3);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.05)';
  ctx.fillRect(114, 22, 284, floorY - 22);

  // Brushed steel dyno deck floor
  ctx.fillStyle = '#202836';
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, floorY, W, 3);

  // Car placement centered on twin dyno rollers
  const scaledCarW = PixelArtCarRenderer.SPRITE_WIDTH * scale;
  const carDestX = Math.round((W - scaledCarW) / 2);
  const carDestY = Math.round(floorY - PixelArtCarRenderer.GROUND_Y * scale + 3);

  // Recessed roller pits directly beneath front & rear wheels
  const wheelScreenXs = [
    Math.round(carDestX + PixelArtCarRenderer.REAR_WHEEL_X * scale),
    Math.round(carDestX + PixelArtCarRenderer.FRONT_WHEEL_X * scale),
  ];
  for (const wx of wheelScreenXs) {
    // Dark recessed steel pit
    ctx.fillStyle = '#080b12';
    ctx.fillRect(wx - 35, floorY, 70, 26);
    // Twin spinning knurled dyno drums under each wheel
    const drumOffsets = [-18, 18];
    for (const dx of drumOffsets) {
      const cx = wx + dx;
      const cy = floorY + 13;
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(cx - 13, cy - 10, 26, 20);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 11, cy - 8, 22, 16);
      // Rotating roller stripe to clearly show drum spin
      const stripeShift = Math.round(Math.sin(sim.rollerAngleRad) * 6);
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 10, cy + stripeShift - 2, 20, 3);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(cx - 10, cy - 8, 20, 3);
    }
  }

  // Heavy amber tie-down ratchet straps anchoring chassis to dyno deck
  ctx.fillStyle = '#d97706';
  for (let i = 0; i < 38; i++) {
    ctx.fillRect(
      Math.round(carDestX + 84 * scale - i),
      Math.round(floorY - 22 + i * 0.68),
      3,
      3
    );
    ctx.fillRect(
      Math.round(carDestX + 876 * scale + i),
      Math.round(floorY - 22 + i * 0.68),
      3,
      3
    );
  }

  // Render player's car with all live visual upgrades at 960x324 HD detail
  const idleBounce = sim.running ? Math.sin(elapsedSec * 58) * 0.7 : 0;
  carRenderer.renderTo(
    ctx,
    carDestX,
    carDestY,
    {
      visual: sim.car.visual,
      bodyStyle: sim.car.bodyStyle,
      upgrades: sim.perf.visualUpgrades,
      liveryPixels: sim.car.liveryPixels,
      wheelAngleRad: sim.wheelAngleRad,
      idleBouncePx: idleBounce,
      elapsedSec,
    },
    scale
  );

  // Dramatic redline dyno exhaust flame burst
  if (sim.flameTimerSec > 0) {
    const shiftY = Math.round(
      PixelArtCarRenderer.getRideShiftY(sim.car.visual.rideHeightPx) * scale
    );
    const tipX = Math.round(
      carDestX +
        (sim.perf.visualUpgrades.hasTitaniumExhaust
          ? PixelArtCarRenderer.EXHAUST_TIP_X - 12
          : PixelArtCarRenderer.EXHAUST_TIP_X) *
          scale
    );
    const tipY = Math.round(carDestY + PixelArtCarRenderer.EXHAUST_TIP_Y * scale + shiftY);
    const len = Math.round((24 + Math.random() * 18) * scale * 3);

    ctx.fillStyle = '#ea580c';
    ctx.fillRect(tipX - len, tipY - 5, len, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(tipX - Math.round(len * 0.65), tipY - 3, Math.round(len * 0.65), 7);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(tipX - Math.round(len * 0.4), tipY - 2, Math.round(len * 0.4), 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipX - 6, tipY - 1, 6, 3);
  }

  ctx.restore();
}
