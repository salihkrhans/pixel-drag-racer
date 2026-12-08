import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PAINT_PRESETS,
  PAINT_PRESET_MAP,
  RIDE_HEIGHT_MAX_PX,
  RIDE_HEIGHT_MIN_PX,
  WHEEL_PRESETS,
} from '../data/starterData';
import { GameLoop } from '../engine/GameLoop';
import {
  computeCarPerformance,
  getClassBadgeTheme,
} from '../engine/PerformanceCalculator';
import {
  EXTERIOR_DYNO_DOOR_RECT,
  EXTERIOR_HEIGHT,
  EXTERIOR_PARKING_SLOTS,
  EXTERIOR_RACE_ZONE_RECT,
  EXTERIOR_WIDTH,
  EXTERIOR_WORKSHOP_DOOR_RECT,
  GarageSceneRenderer,
  INTERIOR_HEIGHT,
  INTERIOR_WIDTH,
  NIGHT_MEET_NPC_CARS,
  hitTestNightMeetScene,
  type GarageHoverTarget,
  type GarageViewMode,
  type NightMeetNpcSpec,
  type RectBox,
} from '../graphics/GarageSceneRenderer';
import { LiveryEditorModal } from './LiveryEditorModal';
import { PartsShopDrawer } from './PartsShopDrawer';
import {
  DRIVETRAIN_LABELS_TR,
  type Car,
  type CarVisualConfig,
  type CarVisualUpgrades,
  type GarageThemeId,
  type PaintColorId,
  type PartCategory,
  type ShopPart,
  type WheelStyleId,
} from '../types/game';

interface GarageScreenProps {
  car: Car;
  garageCars: Car[];
  totalGarageSlots: number;
  cash: number;
  garageTheme: GarageThemeId;
  onChangeGarageTheme: (theme: GarageThemeId) => void;
  onSelectCar: (carId: string) => void;
  onRenameCar: (newName: string) => void;
  onSaveLivery: (liveryPixels: Record<string, string>) => void;
  onUpdateVisual: (patch: Partial<CarVisualConfig>) => void;
  onBuyPart: (part: ShopPart) => void;
  onEquipPart: (category: PartCategory, partId: string) => void;
  onGoToRace: () => void;
  onGoToTuning: () => void;
}

type InteriorDockPanel = 'parts' | 'suspension' | 'paint' | 'wheels' | null;
type PartsShopGroup = 'engine-turbo' | 'exhaust-nos' | 'tires-weight';

const GARAGE_THEME_OPTIONS: ReadonlyArray<{ id: GarageThemeId; labelTr: string }> = [
  { id: 'workshop', labelTr: 'ATÖLYE' },
  { id: 'night-meet', labelTr: 'GECE BULUŞMASI' },
];

function pointInRect(px: number, py: number, box: RectBox): boolean {
  return px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
}

function getStanceLabelTr(rideHeightPx: number): string {
  if (rideHeightPx <= -3) return 'TAM BASIK';
  if (rideHeightPx < 0) return 'SPOR ALÇAK';
  if (rideHeightPx === 0) return 'STANDART';
  if (rideHeightPx <= 2) return 'YÜKSELTİLMİŞ';
  return 'RALLİ YÜKSEK';
}

function getDrivetrainPillClass(dt: Car['drivetrain']): string {
  if (dt === 'AWD') return 'border-cyan-500/60 bg-cyan-950/60 text-cyan-300';
  if (dt === 'RWD') return 'border-amber-500/60 bg-amber-950/55 text-amber-300';
  return 'border-emerald-500/60 bg-emerald-950/55 text-emerald-300';
}

export function GarageScreen({
  car,
  garageCars,
  totalGarageSlots,
  cash,
  garageTheme,
  onChangeGarageTheme,
  onSelectCar,
  onRenameCar,
  onSaveLivery,
  onUpdateVisual,
  onBuyPart,
  onEquipPart,
  onGoToRace,
  onGoToTuning,
}: GarageScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewMode, setViewMode] = useState<GarageViewMode>('exterior');
  const [activeDockPanel, setActiveDockPanel] = useState<InteriorDockPanel>(null);
  const [partsGroup, setPartsGroup] = useState<PartsShopGroup>('engine-turbo');
  const [wheelTestSpin, setWheelTestSpin] = useState(false);
  const [liveryEditorOpen, setLiveryEditorOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState(car.name);
  const [hoveredTarget, setHoveredTarget] = useState<GarageHoverTarget>(null);
  const [hoveredNpcId, setHoveredNpcId] = useState<string | null>(null);
  const [npcTooltipPos, setNpcTooltipPos] = useState<{ x: number; y: number } | null>(
    null
  );
  const [inspectedMeetCar, setInspectedMeetCar] = useState<NightMeetNpcSpec | null>(
    null
  );

  const perf = useMemo(() => computeCarPerformance(car), [car]);
  const badgeTheme = getClassBadgeTheme(perf.performanceClass);
  const activePaint = PAINT_PRESET_MAP[car.visual.paintColorId];
  const activeIndex = Math.max(
    0,
    garageCars.findIndex((c) => c.id === car.id)
  );
  const hasMultipleCars = garageCars.length > 1;

  // Refs for decoupled 60 FPS canvas rendering without React re-renders
  const stateRef = useRef<{
    viewMode: GarageViewMode;
    garageTheme: GarageThemeId;
    car: Car;
    garageCars: Car[];
    upgrades: CarVisualUpgrades;
    spinEnabled: boolean;
    hoveredTarget: GarageHoverTarget;
    hoveredNpcId: string | null;
    selectedNpcId: string | null;
    transitionDir: 1 | -1;
    entryTriggerId: number;
  }>({
    viewMode,
    garageTheme,
    car,
    garageCars,
    upgrades: perf.visualUpgrades,
    spinEnabled: wheelTestSpin,
    hoveredTarget: null,
    hoveredNpcId: null,
    selectedNpcId: null,
    transitionDir: 1,
    entryTriggerId: 0,
  });

  const prevViewModeRef = useRef<GarageViewMode>(viewMode);
  const prevThemeRef = useRef<GarageThemeId>(garageTheme);

  const handleCycleCar = useCallback(
    (dir: -1 | 1) => {
      if (garageCars.length <= 1) return;
      stateRef.current.transitionDir = dir;
      const nextIdx = (activeIndex + dir + garageCars.length) % garageCars.length;
      onSelectCar(garageCars[nextIdx].id);
    },
    [activeIndex, garageCars, onSelectCar]
  );

  useEffect(() => {
    const enteringInterior =
      prevViewModeRef.current === 'exterior' && viewMode === 'interior';
    const switchingInteriorTheme =
      viewMode === 'interior' && prevThemeRef.current !== garageTheme;
    if (enteringInterior || switchingInteriorTheme) {
      stateRef.current.entryTriggerId += 1;
    }
    if (garageTheme === 'night-meet') {
      setActiveDockPanel(null);
    } else {
      setInspectedMeetCar(null);
      setHoveredNpcId(null);
      setNpcTooltipPos(null);
    }
    if (viewMode === 'exterior') {
      setInspectedMeetCar(null);
      setHoveredNpcId(null);
      setNpcTooltipPos(null);
    }
    prevViewModeRef.current = viewMode;
    prevThemeRef.current = garageTheme;

    stateRef.current.viewMode = viewMode;
    stateRef.current.garageTheme = garageTheme;
    stateRef.current.car = car;
    stateRef.current.garageCars = garageCars;
    stateRef.current.upgrades = perf.visualUpgrades;
    stateRef.current.spinEnabled = wheelTestSpin;
  }, [viewMode, garageTheme, car, garageCars, perf.visualUpgrades, wheelTestSpin]);

  useEffect(() => {
    stateRef.current.hoveredNpcId = hoveredNpcId;
    stateRef.current.selectedNpcId = inspectedMeetCar?.id ?? null;
  }, [hoveredNpcId, inspectedMeetCar]);

  const canvasWidth = viewMode === 'exterior' ? EXTERIOR_WIDTH : INTERIOR_WIDTH;
  const canvasHeight = viewMode === 'exterior' ? EXTERIOR_HEIGHT : INTERIOR_HEIGHT;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sceneRenderer = new GarageSceneRenderer();
    let wheelAngleRad = 0;
    let wheelAngularVel = 0;

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const st = stateRef.current;
        const targetVel = st.viewMode === 'interior' && st.spinEnabled ? 5.2 : 0;
        wheelAngularVel += (targetVel - wheelAngularVel) * Math.min(1, dt * 6);
        if (Math.abs(wheelAngularVel) < 0.01 && !st.spinEnabled) {
          wheelAngularVel = 0;
        }
        wheelAngleRad = (wheelAngleRad + wheelAngularVel * dt) % (Math.PI * 2);
      },
      onRender: (_alpha, elapsedSec) => {
        const st = stateRef.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const logicalW = st.viewMode === 'exterior' ? EXTERIOR_WIDTH : INTERIOR_WIDTH;
        const logicalH = st.viewMode === 'exterior' ? EXTERIOR_HEIGHT : INTERIOR_HEIGHT;
        const targetW = Math.round(logicalW * dpr);
        const targetH = Math.round(logicalH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (st.viewMode === 'exterior') {
          sceneRenderer.renderExterior(ctx, {
            garageCars: st.garageCars,
            activeCarId: st.car.id,
            hoveredTarget: st.hoveredTarget,
            elapsedSec,
          });
        } else {
          const idleBounce =
            wheelAngularVel > 0.4 && Math.floor(elapsedSec * 14) % 2 === 0 ? 0.5 : 0;
          sceneRenderer.renderInterior(ctx, {
            carId: st.car.id,
            theme: st.garageTheme,
            visual: st.car.visual,
            bodyStyle: st.car.bodyStyle,
            upgrades: st.upgrades,
            liveryPixels: st.car.liveryPixels,
            wheelAngleRad,
            idleBouncePx: idleBounce,
            transitionDirection: st.transitionDir,
            entryTriggerId: st.entryTriggerId,
            hoveredNpcId: st.hoveredNpcId,
            selectedNpcId: st.selectedNpcId,
            elapsedSec,
          });
        }
      },
    });

    loop.start();
    return () => {
      loop.stop();
    };
  }, []);

  // Exterior Parking Lot canvas hit-testing (Parked Cars, Glowing Bay Doors, Launch Zone)
  const hitTestExterior = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): GarageHoverTarget => {
      if (stateRef.current.viewMode !== 'exterior') return null;
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const lx = ((e.clientX - rect.left) / rect.width) * EXTERIOR_WIDTH;
      const ly = ((e.clientY - rect.top) / rect.height) * EXTERIOR_HEIGHT;

      // Check parked cars first so foreground vehicles always win clicks cleanly
      const parked = stateRef.current.garageCars.slice(0, 6);
      for (let i = parked.length - 1; i >= 0; i--) {
        if (pointInRect(lx, ly, EXTERIOR_PARKING_SLOTS[i].hitbox)) {
          return parked[i].id;
        }
      }

      if (pointInRect(lx, ly, EXTERIOR_WORKSHOP_DOOR_RECT)) return 'workshop-door';
      if (pointInRect(lx, ly, EXTERIOR_DYNO_DOOR_RECT)) return 'dyno-door';
      if (pointInRect(lx, ly, EXTERIOR_RACE_ZONE_RECT)) return 'race-zone';

      return null;
    },
    []
  );

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (stateRef.current.viewMode === 'exterior') {
      const hit = hitTestExterior(e);
      stateRef.current.hoveredTarget = hit;
      setHoveredTarget(hit);
      if (hoveredNpcId !== null) {
        setHoveredNpcId(null);
        setNpcTooltipPos(null);
      }
      return;
    }

    if (stateRef.current.garageTheme === 'night-meet') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const lx = ((e.clientX - rect.left) / rect.width) * INTERIOR_WIDTH;
      const ly = ((e.clientY - rect.top) / rect.height) * INTERIOR_HEIGHT;
      const hit = hitTestNightMeetScene(lx, ly);
      if (hit && hit !== 'hero') {
        setHoveredNpcId(hit);
        setNpcTooltipPos({ x: lx, y: ly });
      } else {
        if (hoveredNpcId !== null) {
          setHoveredNpcId(null);
          setNpcTooltipPos(null);
        }
      }
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (stateRef.current.viewMode === 'interior') {
      if (stateRef.current.garageTheme === 'night-meet') {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const lx = ((e.clientX - rect.left) / rect.width) * INTERIOR_WIDTH;
        const ly = ((e.clientY - rect.top) / rect.height) * INTERIOR_HEIGHT;
        const hit = hitTestNightMeetScene(lx, ly);
        if (hit && hit !== 'hero') {
          const npc = NIGHT_MEET_NPC_CARS.find((c) => c.id === hit) ?? null;
          setInspectedMeetCar(npc);
        } else {
          // Clicking player's hero car or empty floor restores own vehicle specs
          setInspectedMeetCar(null);
        }
      }
      return;
    }

    const hit = hitTestExterior(e);
    if (!hit) return;
    if (hit === 'workshop-door') {
      setViewMode('interior');
      setActiveDockPanel(null);
      stateRef.current.hoveredTarget = null;
      setHoveredTarget(null);
    } else if (hit === 'dyno-door') {
      stateRef.current.hoveredTarget = null;
      setHoveredTarget(null);
      onGoToTuning();
    } else if (hit === 'race-zone') {
      onGoToRace();
    } else {
      onSelectCar(hit);
    }
  };

  const toggleDockPanel = (panel: Exclude<InteriorDockPanel, null>) => {
    setActiveDockPanel((prev) => (prev === panel ? null : panel));
  };

  const openRenameDialog = () => {
    setRenameDraft(car.name);
    setRenameModalOpen(true);
  };

  const handleCommitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed.length >= 2) {
      onRenameCar(trimmed.slice(0, 28));
    }
    setRenameModalOpen(false);
  };

  const rideHeightMm = car.visual.rideHeightPx * 10;
  const formattedMm = rideHeightMm > 0 ? `+${rideHeightMm} mm` : `${rideHeightMm} mm`;

  const hoveredParkedCarHintTr = useMemo(() => {
    if (
      !hoveredTarget ||
      hoveredTarget === 'workshop-door' ||
      hoveredTarget === 'dyno-door' ||
      hoveredTarget === 'race-zone'
    ) {
      return null;
    }
    const hoveredCar = garageCars.find((c) => c.id === hoveredTarget);
    if (!hoveredCar) return null;
    return hoveredCar.id === car.id
      ? `${hoveredCar.name} • Aktif Araç`
      : `${hoveredCar.name} aracını seç`;
  }, [hoveredTarget, garageCars, car.id]);

  const hoveredNpcSpec = useMemo(
    () =>
      hoveredNpcId
        ? NIGHT_MEET_NPC_CARS.find((c) => c.id === hoveredNpcId) ?? null
        : null,
    [hoveredNpcId]
  );

  const isInspectingNpc =
    viewMode === 'interior' && garageTheme === 'night-meet' && inspectedMeetCar !== null;
  const telemetryTarget = isInspectingNpc
    ? {
        name: inspectedMeetCar.name,
        performanceClass: inspectedMeetCar.performanceClass,
        performanceRating: inspectedMeetCar.performanceRating,
        drivetrain: inspectedMeetCar.drivetrain,
        peakHorsepowerBg: inspectedMeetCar.peakHorsepowerBg,
        peakTorqueNm: inspectedMeetCar.peakTorqueNm,
        totalWeightKg: inspectedMeetCar.totalWeightKg,
        maxBoostPsi: inspectedMeetCar.maxBoostPsi,
        nosBonusHp: inspectedMeetCar.nosBonusHp,
        nosDurationSec: inspectedMeetCar.nosDurationSec,
        badgeTheme: getClassBadgeTheme(inspectedMeetCar.performanceClass),
      }
    : {
        name: car.name,
        performanceClass: perf.performanceClass,
        performanceRating: perf.performanceRating,
        drivetrain: car.drivetrain,
        peakHorsepowerBg: perf.peakHorsepowerBg,
        peakTorqueNm: perf.peakTorqueNm,
        totalWeightKg: perf.totalWeightKg,
        maxBoostPsi: perf.maxBoostPsi,
        nosBonusHp: perf.nosBonusHp,
        nosDurationSec: perf.nosDurationSec,
        badgeTheme,
      };

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-[#0a0e17] p-0.5 sm:p-1.5">
      {/* Zero-Scroll Full-Viewport Crisp 16:9 1280x720 Stage */}
      <div className="relative flex aspect-video max-h-full max-w-full w-full max-w-[1400px] items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#0a0e17] shadow-[0_20px_60px_rgba(0,0,0,0.75)] sm:rounded-2xl">
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={() => {
            stateRef.current.hoveredTarget = null;
            setHoveredTarget(null);
            setHoveredNpcId(null);
            setNpcTooltipPos(null);
          }}
          onClick={handleCanvasClick}
          className={`block h-full w-full ${
            hoveredTarget !== null || hoveredNpcId !== null
              ? 'cursor-pointer'
              : 'cursor-default'
          }`}
        />

        {/* ============================================================= */}
        {/* 1. TOP FROSTED-GLASS NAVIGATION, THEME SWITCHER & TOOLS BAR   */}
        {/* ============================================================= */}
        <div
          className={`pointer-events-none absolute top-3 left-3 z-30 flex flex-wrap items-center gap-2 ${
            viewMode === 'interior'
              ? 'right-[252px] justify-start'
              : 'right-3 justify-between'
          }`}
        >
          {/* Left: View Toggle + Compact Owned Car Switcher */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/60 bg-slate-950/78 px-2 py-1.5 shadow-xl backdrop-blur-md">
            {viewMode === 'exterior' ? (
              <button
                type="button"
                onClick={() => {
                  setViewMode('interior');
                  setActiveDockPanel(null);
                }}
                className="rounded-lg bg-gradient-to-r from-amber-500 to-amber-400 px-3 py-1.5 font-pixel text-[10px] font-bold tracking-wider text-slate-950 shadow-md shadow-amber-500/20 transition-all duration-200 hover:from-amber-400 hover:to-amber-300"
              >
                İÇ ATÖLYEYE GİR
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setViewMode('exterior');
                  setActiveDockPanel(null);
                }}
                className="rounded-lg border border-slate-600/80 bg-slate-900/90 px-3 py-1.5 font-pixel text-[10px] tracking-wider text-slate-100 transition-all duration-200 hover:border-amber-400/80 hover:text-amber-300"
              >
                ‹ DIŞ OTOPARK
              </button>
            )}

            <div className="mx-0.5 h-5 w-px bg-slate-700/70" />

            {/* Compact Car Switcher (< / >) */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!hasMultipleCars}
                onClick={() => handleCycleCar(-1)}
                aria-label="Önceki Araç"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-bold transition-all ${
                  hasMultipleCars
                    ? 'border-slate-600/80 bg-slate-900/90 text-amber-300 hover:border-amber-400'
                    : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600'
                }`}
              >
                ‹
              </button>
              <div className="flex items-center gap-1.5 px-1.5">
                <span className="max-w-[155px] truncate font-pixel text-[11px] text-white">
                  {car.name}
                </span>
                <span className="rounded border border-amber-500/50 bg-amber-950/55 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
                  {garageCars.length}/{totalGarageSlots}
                </span>
              </div>
              <button
                type="button"
                disabled={!hasMultipleCars}
                onClick={() => handleCycleCar(1)}
                aria-label="Sonraki Araç"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-bold transition-all ${
                  hasMultipleCars
                    ? 'border-slate-600/80 bg-slate-900/90 text-amber-300 hover:border-amber-400'
                    : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600'
                }`}
              >
                ›
              </button>
            </div>
          </div>

          {/* Interior Theme Pill Switcher inside the same non-overlapping top-left flex bar */}
          {viewMode === 'interior' && (
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-600/70 bg-slate-950/85 p-1 whitespace-nowrap shadow-xl backdrop-blur-md">
              {GARAGE_THEME_OPTIONS.map((opt) => {
                const isSelected = garageTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeGarageTheme(opt.id)}
                    className={`rounded-full px-3 py-1 font-pixel text-[10px] tracking-wider transition-all duration-300 ease-out ${
                      isSelected
                        ? 'bg-gradient-to-r from-amber-500 to-amber-400 font-bold text-slate-950 shadow-md shadow-amber-500/25'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    {opt.labelTr}
                  </button>
                );
              })}
            </div>
          )}

          {/* Right: Quick Action Controls (Exterior Only — kept out of Interior for clean stage) */}
          {viewMode === 'exterior' && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/60 bg-slate-950/75 px-2 py-1.5 shadow-xl backdrop-blur-md">
              <button
                type="button"
                onClick={openRenameDialog}
                className="rounded-lg border border-slate-700/80 bg-slate-900/85 px-2.5 py-1.5 font-pixel text-[10px] text-slate-200 transition-all hover:border-slate-500 hover:text-white"
              >
                İSİM DEĞİŞTİR
              </button>
              <button
                type="button"
                onClick={() => setLiveryEditorOpen(true)}
                className="rounded-lg border border-cyan-500/40 bg-slate-900/85 px-2.5 py-1.5 font-pixel text-[10px] text-cyan-300 transition-all hover:border-cyan-400 hover:text-cyan-200"
              >
                ÖZEL KAPLAMA
              </button>
              <button
                type="button"
                onClick={onGoToTuning}
                className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 font-pixel text-[10px] text-amber-300 transition-all hover:border-amber-400 hover:bg-amber-500/25 hover:text-amber-200"
              >
                DİNAMOMETRE / ŞANZIMAN
              </button>
            </div>
          )}
        </div>

        {/* ============================================================= */}
        {/* 2. EXTERIOR OVERLAYS — ZONE HOVER PILLS & LAUNCH CTA          */}
        {/* ============================================================= */}
        {viewMode === 'exterior' && (
          <>
            {/* Floating Turkish pill label on Left Warm-Amber Bay Door hover */}
            {hoveredTarget === 'workshop-door' && (
              <div className="pointer-events-none absolute top-[36.5%] left-[38%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-amber-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-amber-300 shadow-lg shadow-amber-500/25 backdrop-blur-md">
                MODİFİYE ATÖLYESİ
              </div>
            )}

            {/* Floating Turkish pill label on Right Cyan Bay Door hover */}
            {hoveredTarget === 'dyno-door' && (
              <div className="pointer-events-none absolute top-[36.5%] left-[65.2%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-cyan-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-cyan-300 shadow-lg shadow-cyan-500/25 backdrop-blur-md">
                DYNO & ŞANZIMAN
              </div>
            )}

            {/* Floating Turkish pill label on Right Striped Launch Lane hover */}
            {hoveredTarget === 'race-zone' && (
              <div className="pointer-events-none absolute top-[76%] left-[82%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-amber-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-amber-300 shadow-lg shadow-amber-500/25 backdrop-blur-md">
                PİSTE ÇIK
              </div>
            )}

            {/* Compact bottom-left indicator when hovering a parked car */}
            {hoveredParkedCarHintTr && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-full border border-amber-400/60 bg-slate-950/80 px-3.5 py-1.5 font-pixel text-[10px] tracking-wider text-amber-300 shadow-lg backdrop-blur-md">
                {hoveredParkedCarHintTr}
              </div>
            )}

            {/* Bottom-right launch zone pill matching the yellow-black launch lane */}
            <button
              type="button"
              onClick={onGoToRace}
              className="absolute right-3 bottom-3 z-20 flex items-center gap-2 rounded-xl border border-amber-400/90 bg-slate-950/85 px-4 py-2 font-pixel text-[11px] font-bold tracking-[0.1em] text-amber-300 shadow-xl shadow-black/60 backdrop-blur-md transition-all duration-200 hover:bg-amber-400 hover:text-slate-950"
            >
              <span className="h-2 w-2 rounded-full bg-current" />
              PİSTE ÇIK →
            </button>
          </>
        )}

        {/* ============================================================= */}
        {/* 3. INTERIOR OVERLAYS — TELEMETRY CARD, DRAWER & BOTTOM BAR    */}
        {/* ============================================================= */}
        {viewMode === 'interior' && (
          <>
            {/* Floating Turkish Tooltip when hovering an NPC Show Car in GECE BULUŞMASI */}
            {garageTheme === 'night-meet' && hoveredNpcSpec && npcTooltipPos && (
              <div
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full rounded-lg border border-amber-400/85 bg-slate-950/90 px-2.5 py-1 font-sans text-[11px] font-semibold tracking-wide whitespace-nowrap text-amber-200 shadow-xl backdrop-blur-md"
                style={{
                  left: `${Math.max(14, Math.min(86, (npcTooltipPos.x / INTERIOR_WIDTH) * 100))}%`,
                  top: `${Math.max(12, (npcTooltipPos.y / INTERIOR_HEIGHT) * 100 - 2.5)}%`,
                }}
              >
                {hoveredNpcSpec.name} • {hoveredNpcSpec.performanceClass}{' '}
                {hoveredNpcSpec.performanceRating} — İNCELE
              </div>
            )}

            {/* Right Floating Ultra-Compact High-DPI Telemetry Card */}
            <aside
              className={`pointer-events-auto absolute top-3 right-3 z-20 flex max-h-[82%] w-48 max-w-[228px] flex-col gap-1.5 overflow-y-auto rounded-xl border bg-slate-950/82 p-2 font-sans antialiased shadow-2xl backdrop-blur-md sm:w-56 sm:p-2.5 ${
                isInspectingNpc ? 'border-cyan-400/70' : 'border-slate-700/60'
              }`}
            >
              {isInspectingNpc && (
                <div className="flex items-center justify-between gap-1 rounded-md border border-cyan-500/40 bg-cyan-950/55 px-2 py-0.5 text-[9px] font-bold tracking-wider text-cyan-200 uppercase">
                  <span>BULUŞMA ARACI</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                </div>
              )}

              <div className="border-b border-slate-800/90 pb-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <h2 className="truncate text-xs font-semibold tracking-tight text-white">
                    {telemetryTarget.name}
                  </h2>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums text-slate-950 ${telemetryTarget.badgeTheme.bgClass} ${telemetryTarget.badgeTheme.borderClass}`}
                  >
                    {telemetryTarget.performanceClass}{' '}
                    {telemetryTarget.performanceRating}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className={`rounded border px-1 py-0.5 text-[9px] font-bold leading-none tracking-wide ${getDrivetrainPillClass(
                      telemetryTarget.drivetrain
                    )}`}
                  >
                    {telemetryTarget.drivetrain}
                  </span>
                  <span className="truncate text-[10px] text-slate-400">
                    {DRIVETRAIN_LABELS_TR[telemetryTarget.drivetrain]}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <TelemetryStatTile
                  label="GÜÇ"
                  value={`${telemetryTarget.peakHorsepowerBg} BG`}
                  valueClass="text-amber-300"
                />
                <TelemetryStatTile
                  label="TORK"
                  value={`${telemetryTarget.peakTorqueNm} Nm`}
                  valueClass="text-cyan-300"
                />
                <TelemetryStatTile
                  label="AĞIRLIK"
                  value={`${telemetryTarget.totalWeightKg.toLocaleString('tr-TR')} kg`}
                  valueClass="text-slate-100"
                />
                <TelemetryStatTile
                  label="TURBO"
                  value={
                    telemetryTarget.maxBoostPsi > 0
                      ? `${telemetryTarget.maxBoostPsi} PSI`
                      : 'Atmosferik'
                  }
                  valueClass={
                    telemetryTarget.maxBoostPsi > 0
                      ? 'text-sky-300'
                      : 'text-slate-400'
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-800/90 bg-slate-900/75 px-2 py-1 text-[10px] tabular-nums">
                <span className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  NİTRO (NOS)
                </span>
                <span
                  className={
                    telemetryTarget.nosBonusHp > 0
                      ? 'font-semibold text-cyan-300'
                      : 'text-slate-500'
                  }
                >
                  {telemetryTarget.nosBonusHp > 0
                    ? `+${telemetryTarget.nosBonusHp} BG (${telemetryTarget.nosDurationSec} sn)`
                    : 'Takılı Değil'}
                </span>
              </div>

              {isInspectingNpc && (
                <button
                  type="button"
                  onClick={() => setInspectedMeetCar(null)}
                  className="mt-0.5 w-full rounded-lg border border-amber-400/70 bg-amber-500/15 py-1 text-[10px] font-bold tracking-wide text-amber-200 transition hover:bg-amber-400 hover:text-slate-950"
                >
                  KENDİ ARACIMA DÖN
                </button>
              )}
            </aside>

            {/* Left Floating Frosted-Glass Customization Drawer (ATÖLYE only) */}
            {garageTheme === 'workshop' && activeDockPanel !== null && (
              <div className="absolute top-16 left-3 z-20 flex max-h-[52%] w-[336px] max-w-[calc(100%-280px)] flex-col overflow-hidden rounded-2xl border border-amber-400/50 bg-slate-950/88 p-3 shadow-2xl backdrop-blur-md">
                {/* Drawer Header */}
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="font-pixel text-[11px] tracking-wider text-amber-300">
                    {activeDockPanel === 'parts'
                      ? 'PERFORMANS PARÇA MAĞAZASI'
                      : activeDockPanel === 'suspension'
                        ? 'SÜSPANSİYON YÜKSEKLİĞİ'
                        : activeDockPanel === 'paint'
                          ? 'BOYA & AERODİNAMİK'
                          : 'JANT TASARIMI'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDockPanel(null)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 font-pixel text-[10px] text-slate-300 hover:border-rose-400 hover:text-rose-200"
                  >
                    ✕
                  </button>
                </div>

                {/* Drawer Body: PARÇA TAK */}
                {activeDockPanel === 'parts' && (
                  <div className="flex min-h-0 flex-1 flex-col gap-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'engine-turbo', label: 'MOTOR & TURBO' },
                          { id: 'exhaust-nos', label: 'EGZOZ & NOS' },
                          { id: 'tires-weight', label: 'LASTİK & AĞIRLIK' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setPartsGroup(g.id)}
                          className={`rounded-lg border px-1.5 py-1 font-pixel text-[9px] transition-all ${
                            partsGroup === g.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                              : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-white'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                      <PartsShopDrawer
                        car={car}
                        cash={cash}
                        categories={
                          partsGroup === 'engine-turbo'
                            ? ['engine', 'turbo']
                            : partsGroup === 'exhaust-nos'
                              ? ['exhaust', 'nos']
                              : ['tires', 'weight']
                        }
                        onBuyPart={onBuyPart}
                        onEquipPart={onEquipPart}
                      />
                    </div>
                  </div>
                )}

                {/* Drawer Body: SÜSPANSİYON */}
                {activeDockPanel === 'suspension' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">Gövde Yüksekliği</span>
                      <span className="font-mono font-bold tabular-nums text-amber-300">
                        {formattedMm}
                      </span>
                    </div>
                    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5">
                      <input
                        type="range"
                        min={RIDE_HEIGHT_MIN_PX}
                        max={RIDE_HEIGHT_MAX_PX}
                        step={1}
                        value={car.visual.rideHeightPx}
                        onChange={(e) =>
                          onUpdateVisual({ rideHeightPx: Number(e.target.value) })
                        }
                        className="pixel-slider"
                      />
                      <div className="flex items-center justify-between text-[10px] tabular-nums text-slate-400">
                        <span>BASIK (-40mm)</span>
                        <span className="font-pixel text-cyan-300">
                          {getStanceLabelTr(car.visual.rideHeightPx)}
                        </span>
                        <span>YÜKSEK (+40mm)</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Drawer Body: BOYA */}
                {activeDockPanel === 'paint' && (
                  <div className="space-y-2.5 overflow-y-auto">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Aktif Renk</span>
                      <span className="font-pixel text-amber-300">
                        {activePaint.labelTr}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {PAINT_PRESETS.map((preset) => {
                        const isSelected = car.visual.paintColorId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              onUpdateVisual({ paintColorId: preset.id as PaintColorId })
                            }
                            className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left text-[11px] transition-all ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800/95 text-white shadow-sm shadow-amber-500/20'
                                : 'border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded-full border border-white/25"
                              style={{ backgroundColor: preset.swatchHex }}
                            />
                            <span className="truncate">{preset.labelTr}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateVisual({
                            carbonWingEnabled: !car.visual.carbonWingEnabled,
                          })
                        }
                        className={`rounded-xl border px-2 py-1.5 font-pixel text-[10px] transition-all ${
                          perf.visualUpgrades.hasCarbonWing
                            ? 'border-amber-400 bg-amber-950/50 text-amber-200'
                            : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        KARBON KANAT: {perf.visualUpgrades.hasCarbonWing ? 'VAR' : 'YOK'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveryEditorOpen(true)}
                        className="rounded-xl border border-amber-400/70 bg-amber-500/20 px-2 py-1.5 font-pixel text-[10px] text-amber-300 transition-all hover:bg-amber-500/30"
                      >
                        ÖZEL KAPLAMA →
                      </button>
                    </div>
                  </div>
                )}

                {/* Drawer Body: JANT */}
                {activeDockPanel === 'wheels' && (
                  <div className="space-y-2 overflow-y-auto">
                    <div className="space-y-1.5">
                      {WHEEL_PRESETS.map((wheel) => {
                        const isSelected = car.visual.wheelStyleId === wheel.id;
                        return (
                          <button
                            key={wheel.id}
                            type="button"
                            onClick={() =>
                              onUpdateVisual({ wheelStyleId: wheel.id as WheelStyleId })
                            }
                            className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition-all ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800/95 text-white'
                                : 'border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: wheel.rimHex,
                                  backgroundColor: '#111622',
                                }}
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: wheel.accentHex }}
                                />
                              </span>
                              <div>
                                <div className="font-pixel text-xs leading-tight">
                                  {wheel.labelTr}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {wheel.subtitleTr}
                                </div>
                              </div>
                            </div>
                            {isSelected && (
                              <span className="font-pixel text-[10px] text-amber-400">
                                AKTİF
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setWheelTestSpin((prev) => !prev)}
                      className={`w-full rounded-xl border py-1.5 font-pixel text-[10px] transition-all ${
                        wheelTestSpin
                          ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      JANT DÖNÜŞ TESTİ: {wheelTestSpin ? 'DÖNÜYOR' : 'DURDU'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Frosted-Glass Unified Customization & Parts Bar (ATÖLYE only) */}
            {garageTheme === 'workshop' && (
              <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-slate-700/60 bg-slate-950/80 p-1.5 shadow-2xl backdrop-blur-md">
                <BottomDockTab
                  active={activeDockPanel === 'parts'}
                  icon="⚙"
                  label="PARÇA TAK"
                  onClick={() => toggleDockPanel('parts')}
                />
                <BottomDockTab
                  active={activeDockPanel === 'suspension'}
                  icon="↕"
                  label="SÜSPANSİYON"
                  onClick={() => toggleDockPanel('suspension')}
                />
                <BottomDockTab
                  active={activeDockPanel === 'paint'}
                  icon="▣"
                  label="BOYA"
                  onClick={() => toggleDockPanel('paint')}
                />
                <BottomDockTab
                  active={activeDockPanel === 'wheels'}
                  icon="◎"
                  label="JANT"
                  onClick={() => toggleDockPanel('wheels')}
                />
                <BottomDockTab
                  active={liveryEditorOpen}
                  icon="✦"
                  label="KAPLAMA"
                  onClick={() => setLiveryEditorOpen(true)}
                />
              </div>
            )}

            {/* Bottom-Right Quick Race Launch Button */}
            <button
              type="button"
              onClick={onGoToRace}
              className="absolute right-3 bottom-3 z-20 flex items-center gap-2 rounded-xl border border-amber-400/80 bg-slate-950/80 px-4 py-2.5 font-pixel text-[10px] font-bold tracking-wider text-amber-300 shadow-xl backdrop-blur-md transition-all duration-200 hover:bg-amber-400 hover:text-slate-950"
            >
              PİSTE ÇIK →
            </button>
          </>
        )}
      </div>

      {/* Car Rename Compact Modal */}
      {renameModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCommitRename();
            }}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-amber-400/70 bg-slate-950/95 p-4 shadow-2xl backdrop-blur-md"
          >
            <h3 className="font-pixel text-sm text-amber-300">ARAÇ İSMİ DEĞİŞTİR</h3>
            <input
              type="text"
              autoFocus
              maxLength={28}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder="Örn: Gece Şimşeği"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-pixel text-sm text-white outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModalOpen(false)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-pixel text-xs text-slate-300 hover:border-slate-500"
              >
                VAZGEÇ
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-1.5 font-pixel text-xs font-bold text-slate-950 hover:from-amber-400 hover:to-amber-300"
              >
                KAYDET
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Pixel Livery Editor Modal */}
      {liveryEditorOpen && (
        <LiveryEditorModal
          car={car}
          onSave={(pixels) => {
            onSaveLivery(pixels);
            setLiveryEditorOpen(false);
          }}
          onClose={() => setLiveryEditorOpen(false)}
        />
      )}
    </div>
  );
}

interface TelemetryStatTileProps {
  label: string;
  value: string;
  valueClass: string;
}

function TelemetryStatTile({ label, value, valueClass }: TelemetryStatTileProps) {
  return (
    <div className="rounded-lg border border-slate-800/90 bg-slate-900/75 px-2 py-1">
      <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
        {label}
      </div>
      <div className={`mt-0.5 text-[11px] font-semibold leading-tight tabular-nums ${valueClass}`}>
        {value}
      </div>
    </div>
  );
}

interface BottomDockTabProps {
  active: boolean;
  icon: string;
  label: string;
  onClick: () => void;
}

function BottomDockTab({ active, icon, label, onClick }: BottomDockTabProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-pixel text-[10px] tracking-wider transition-all duration-200 ${
        active
          ? 'bg-gradient-to-r from-amber-500 to-amber-400 font-bold text-slate-950 shadow-md shadow-amber-500/25'
          : 'border border-slate-800/90 bg-slate-900/75 text-slate-200 hover:border-amber-400/50 hover:text-amber-200'
      }`}
    >
      <span className="text-xs leading-none">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
