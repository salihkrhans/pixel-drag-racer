import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PAINT_PRESETS,
  PAINT_PRESET_MAP,
  RIDE_HEIGHT_MAX_PX,
  RIDE_HEIGHT_MIN_PX,
  WHEEL_PRESETS,
} from '../data/starterData';
import { GameLoop } from '../engine/GameLoop';
import { computeCarPerformance } from '../engine/PerformanceCalculator';
import {
  EXTERIOR_GARAGE_DOOR_RECT,
  EXTERIOR_HEIGHT,
  EXTERIOR_PARKING_SLOTS,
  EXTERIOR_WIDTH,
  GarageSceneRenderer,
  INTERIOR_HEIGHT,
  INTERIOR_WIDTH,
  type GarageViewMode,
  type RectBox,
} from '../graphics/GarageSceneRenderer';
import { LiveryEditorModal } from './LiveryEditorModal';
import { PartsShopDrawer } from './PartsShopDrawer';
import {
  DRIVETRAIN_LABELS_TR,
  type Car,
  type CarVisualConfig,
  type CarVisualUpgrades,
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
  onSelectCar: (carId: string) => void;
  onRenameCar: (newName: string) => void;
  onSaveLivery: (liveryPixels: Record<string, string>) => void;
  onUpdateVisual: (patch: Partial<CarVisualConfig>) => void;
  onBuyPart: (part: ShopPart) => void;
  onEquipPart: (category: PartCategory, partId: string) => void;
  onGoToRace: () => void;
}

type InteriorDockPanel = 'parts' | 'suspension' | 'paint' | 'wheels' | null;
type PartsShopGroup = 'engine-turbo' | 'exhaust-nos' | 'tires-weight';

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

export function GarageScreen({
  car,
  garageCars,
  totalGarageSlots,
  cash,
  onSelectCar,
  onRenameCar,
  onSaveLivery,
  onUpdateVisual,
  onBuyPart,
  onEquipPart,
  onGoToRace,
}: GarageScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewMode, setViewMode] = useState<GarageViewMode>('exterior');
  const [activeDockPanel, setActiveDockPanel] = useState<InteriorDockPanel>(null);
  const [partsGroup, setPartsGroup] = useState<PartsShopGroup>('engine-turbo');
  const [wheelTestSpin, setWheelTestSpin] = useState(false);
  const [liveryEditorOpen, setLiveryEditorOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState(car.name);
  const [isPointerInteractive, setIsPointerInteractive] = useState(false);

  const perf = useMemo(() => computeCarPerformance(car), [car]);
  const activePaint = PAINT_PRESET_MAP[car.visual.paintColorId];
  const activeIndex = Math.max(
    0,
    garageCars.findIndex((c) => c.id === car.id)
  );
  const hasMultipleCars = garageCars.length > 1;

  // Refs for decoupled 60 FPS rendering without React re-renders
  const stateRef = useRef<{
    viewMode: GarageViewMode;
    car: Car;
    garageCars: Car[];
    upgrades: CarVisualUpgrades;
    spinEnabled: boolean;
    hoveredTarget: 'garage-door' | string | null;
    transitionDir: 1 | -1;
  }>({
    viewMode,
    car,
    garageCars,
    upgrades: perf.visualUpgrades,
    spinEnabled: wheelTestSpin,
    hoveredTarget: null,
    transitionDir: 1,
  });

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
    stateRef.current.viewMode = viewMode;
    stateRef.current.car = car;
    stateRef.current.garageCars = garageCars;
    stateRef.current.upgrades = perf.visualUpgrades;
    stateRef.current.spinEnabled = wheelTestSpin;
  }, [viewMode, car, garageCars, perf.visualUpgrades, wheelTestSpin]);

  // Keep canvas logical resolution synced to active mode (1280x720 HD)
  const canvasWidth = viewMode === 'exterior' ? EXTERIOR_WIDTH : INTERIOR_WIDTH;
  const canvasHeight = viewMode === 'exterior' ? EXTERIOR_HEIGHT : INTERIOR_HEIGHT;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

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
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        if (st.viewMode === 'exterior') {
          if (canvas.width !== EXTERIOR_WIDTH || canvas.height !== EXTERIOR_HEIGHT) {
            canvas.width = EXTERIOR_WIDTH;
            canvas.height = EXTERIOR_HEIGHT;
          }
          sceneRenderer.renderExterior(ctx, {
            garageCars: st.garageCars,
            activeCarId: st.car.id,
            hoveredTarget: st.hoveredTarget,
            elapsedSec,
          });
        } else {
          if (canvas.width !== INTERIOR_WIDTH || canvas.height !== INTERIOR_HEIGHT) {
            canvas.width = INTERIOR_WIDTH;
            canvas.height = INTERIOR_HEIGHT;
          }
          const idleBounce =
            wheelAngularVel > 0.4 && Math.floor(elapsedSec * 14) % 2 === 0 ? 0.5 : 0;
          sceneRenderer.renderInterior(ctx, {
            carId: st.car.id,
            visual: st.car.visual,
            bodyStyle: st.car.bodyStyle,
            upgrades: st.upgrades,
            liveryPixels: st.car.liveryPixels,
            wheelAngleRad,
            idleBouncePx: idleBounce,
            transitionDirection: st.transitionDir,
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

  // Exterior Parking Lot canvas hit-testing (Garage Door & 6 Parked Cars)
  const hitTestExterior = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): 'garage-door' | string | null => {
      if (stateRef.current.viewMode !== 'exterior') return null;
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const lx = ((e.clientX - rect.left) / rect.width) * EXTERIOR_WIDTH;
      const ly = ((e.clientY - rect.top) / rect.height) * EXTERIOR_HEIGHT;

      if (pointInRect(lx, ly, EXTERIOR_GARAGE_DOOR_RECT)) return 'garage-door';

      const parked = stateRef.current.garageCars.slice(0, 6);
      for (let i = 0; i < parked.length; i++) {
        if (pointInRect(lx, ly, EXTERIOR_PARKING_SLOTS[i].hitbox)) {
          return parked[i].id;
        }
      }
      return null;
    },
    []
  );

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTestExterior(e);
    stateRef.current.hoveredTarget = hit;
    setIsPointerInteractive(hit !== null);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTestExterior(e);
    if (!hit) return;
    if (hit === 'garage-door') {
      setViewMode('interior');
      setActiveDockPanel(null);
      stateRef.current.hoveredTarget = null;
      setIsPointerInteractive(false);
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

  return (
    <div className="relative flex h-[calc(100vh-66px)] w-full items-center justify-center overflow-hidden bg-[#0a0e16] p-2">
      {/* Zero-Scroll Full-Viewport Crisp 16:9 Stage */}
      <div className="pixel-panel relative flex aspect-video max-h-full w-full max-w-[1380px] items-center justify-center overflow-hidden bg-[#0e131d]">
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={() => {
            stateRef.current.hoveredTarget = null;
            setIsPointerInteractive(false);
          }}
          onClick={handleCanvasClick}
          className={`pixel-canvas block h-full w-full ${
            isPointerInteractive ? 'cursor-pointer' : 'cursor-default'
          }`}
        />

        {/* ============================================================= */}
        {/* OVERLAY — TOP-LEFT ACTIVE CAR & SPEC PILL (BOTH VIEWS)        */}
        {/* ============================================================= */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
          <div className="pointer-events-auto flex items-center gap-2 border-2 border-slate-700/90 bg-[#0d121d]/90 px-2.5 py-1.5 shadow-lg backdrop-blur-[2px]">
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-pixel text-sm text-white">{car.name}</span>
                <span className="border border-amber-400/60 bg-amber-950/60 px-1.5 py-0.5 font-pixel text-[10px] tabular-nums text-amber-300">
                  Garaj: {garageCars.length}/{totalGarageSlots}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-slate-300">
                <span className="text-sky-300">
                  {DRIVETRAIN_LABELS_TR[car.drivetrain]}
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-amber-300">{perf.peakHorsepowerBg} BG</span>
                <span className="text-slate-600">•</span>
                <span className="text-sky-200">{perf.peakTorqueNm} Nm</span>
                <span className="text-slate-600">•</span>
                <span>{perf.totalWeightKg.toLocaleString('tr-TR')} kg</span>
                {perf.maxBoostPsi > 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="text-cyan-300">{perf.maxBoostPsi} PSI</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================= */}
        {/* OVERLAY — VIEW A: EXTERIOR TUNING YARD RIGHT-SIDE CONTROLS    */}
        {/* ============================================================= */}
        {viewMode === 'exterior' && (
          <>
            {/* Top-right compact dark carbon-glass action buttons */}
            <div className="absolute top-3 right-3 z-10 flex w-[146px] flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setViewMode('interior');
                  setActiveDockPanel(null);
                }}
                className="pixel-btn border-amber-500/80 bg-amber-600/90 px-3 py-1.5 font-pixel text-[11px] tracking-wider text-slate-950 shadow-[0_4px_14px_rgba(217,119,6,0.28)] hover:bg-amber-500"
              >
                İÇ ATÖLYEYE GİR
              </button>

              <button
                type="button"
                onClick={openRenameDialog}
                className="pixel-btn border-[#2a3242] bg-[#11141b]/90 px-3 py-1.5 font-pixel text-[11px] text-slate-200 backdrop-blur-md hover:border-slate-500 hover:text-white"
              >
                ARAÇ İSİMLENDİR
              </button>

              <button
                type="button"
                onClick={() => setLiveryEditorOpen(true)}
                className="pixel-btn border-[#2a3242] bg-[#11141b]/90 px-3 py-1.5 font-pixel text-[11px] text-sky-300 backdrop-blur-md hover:border-sky-500/70 hover:text-sky-200"
              >
                ÖZEL KAPLAMA
              </button>
            </div>

            {/* Bottom-right sleek minimalist motorsport PİSTE ÇIK button */}
            <button
              type="button"
              onClick={onGoToRace}
              className="pixel-btn absolute right-3 bottom-3 z-10 flex items-center gap-2 border-amber-500/90 bg-[#11141b]/92 px-4 py-2 font-pixel text-[11px] font-semibold tracking-[0.12em] text-amber-400 shadow-[0_6px_20px_rgba(0,0,0,0.6)] backdrop-blur-md hover:border-amber-400 hover:bg-amber-500 hover:text-slate-950"
            >
              <span className="h-1.5 w-1.5 bg-current" />
              PİSTE ÇIK
            </button>

            {/* Subtle left/right car switcher arrows if multiple cars owned */}
            {hasMultipleCars && (
              <>
                <button
                  type="button"
                  onClick={() => handleCycleCar(-1)}
                  aria-label="Önceki Araç"
                  className="pixel-btn absolute top-1/2 left-2.5 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center border-slate-500 bg-[#0f1522]/90 font-pixel text-lg text-amber-300 hover:border-amber-400"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => handleCycleCar(1)}
                  aria-label="Sonraki Araç"
                  className="pixel-btn absolute top-1/2 right-2.5 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center border-slate-500 bg-[#0f1522]/90 font-pixel text-lg text-amber-300 hover:border-amber-400"
                >
                  ›
                </button>
              </>
            )}
          </>
        )}

        {/* ============================================================= */}
        {/* OVERLAY — VIEW B: INTERIOR TUNING BAY (< GERİ, < >, DOCK)     */}
        {/* ============================================================= */}
        {viewMode === 'interior' && (
          <>
            {/* Top-Right Sleek < GERİ Button returning to Exterior Tuning Yard */}
            <button
              type="button"
              onClick={() => {
                setViewMode('exterior');
                setActiveDockPanel(null);
              }}
              className="pixel-btn absolute top-3 right-3 z-20 border-[#2a3242] bg-[#11141b]/90 px-3.5 py-2 font-pixel text-[11px] tracking-wider text-slate-200 backdrop-blur-md hover:border-amber-500/80 hover:text-amber-300"
            >
              ‹ DIŞ ALANA DÖN
            </button>

            {/* Left & Right Edge Car Switcher Arrows (< >) */}
            <button
              type="button"
              disabled={!hasMultipleCars}
              onClick={() => handleCycleCar(-1)}
              aria-label="Önceki Araç"
              className={`pixel-btn absolute top-1/2 left-3 z-10 flex h-11 w-10 -translate-y-1/2 items-center justify-center font-pixel text-xl ${
                hasMultipleCars
                  ? 'border-slate-400 bg-[#101624]/90 text-amber-300 hover:border-amber-400'
                  : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600'
              }`}
            >
              ‹
            </button>
            <button
              type="button"
              disabled={!hasMultipleCars}
              onClick={() => handleCycleCar(1)}
              aria-label="Sonraki Araç"
              className={`pixel-btn absolute top-1/2 right-3 z-10 flex h-11 w-10 -translate-y-1/2 items-center justify-center font-pixel text-xl ${
                hasMultipleCars
                  ? 'border-slate-400 bg-[#101624]/90 text-amber-300 hover:border-amber-400'
                  : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600'
              }`}
            >
              ›
            </button>

            {/* Bottom-Right Row of Square Retro-Beveled Pixel Icon Buttons */}
            <div className="absolute right-3 bottom-3 z-20 flex items-center gap-2">
              <DockIconButton
                active={activeDockPanel === 'parts'}
                label="+ PARÇA"
                icon="⚙"
                accent="emerald"
                onClick={() => toggleDockPanel('parts')}
              />
              <DockIconButton
                active={activeDockPanel === 'suspension'}
                label="SÜSPANSİYON"
                icon="↕"
                accent="sky"
                onClick={() => toggleDockPanel('suspension')}
              />
              <DockIconButton
                active={activeDockPanel === 'paint'}
                label="BOYA"
                icon="▣"
                accent="amber"
                onClick={() => toggleDockPanel('paint')}
              />
              <DockIconButton
                active={activeDockPanel === 'wheels'}
                label="JANT"
                icon="◎"
                accent="rose"
                onClick={() => toggleDockPanel('wheels')}
              />
            </div>

            {/* Compact Floating Overlay Drawer (Positioned cleanly above car so car + reflection stay 100% visible!) */}
            {activeDockPanel !== null && (
              <div className="pixel-panel absolute top-14 right-3 z-20 flex max-h-[54%] w-[340px] max-w-[calc(100%-24px)] flex-col overflow-hidden border-amber-400/80 bg-[#101623]/95 p-3 shadow-2xl backdrop-blur-[3px]">
                {/* Drawer Header */}
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="font-pixel text-xs text-amber-300">
                    {activeDockPanel === 'parts'
                      ? 'PERFORMANS PARÇA MAĞAZASI'
                      : activeDockPanel === 'suspension'
                        ? 'SÜSPANSİYON YÜKSEKLİĞİ'
                        : activeDockPanel === 'paint'
                          ? 'BOYA & ÖZEL KAPLAMA'
                          : 'JANT TASARIMI'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDockPanel(null)}
                    className="pixel-btn bg-[#182032] px-2 py-0.5 font-pixel text-[10px] text-slate-300 hover:border-rose-400 hover:text-rose-200"
                  >
                    ✕
                  </button>
                </div>

                {/* Drawer Body: + PARÇA */}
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
                          className={`pixel-btn px-1.5 py-1 font-pixel text-[9px] ${
                            partsGroup === g.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                              : 'bg-[#121824] text-slate-400 hover:text-white'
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
                    <div className="pixel-inset space-y-2 px-2.5 py-2.5">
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
                        <span className="font-pixel text-sky-300">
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
                            className={`pixel-btn flex items-center gap-2 px-2 py-1.5 text-left text-[11px] ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800 text-white'
                                : 'bg-[#121824] text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 border border-black"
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
                        className={`pixel-btn px-2 py-1.5 font-pixel text-[10px] ${
                          perf.visualUpgrades.hasCarbonWing
                            ? 'border-amber-400 bg-amber-950/50 text-amber-200'
                            : 'bg-[#121824] text-slate-400'
                        }`}
                      >
                        KARBON KANAT: {perf.visualUpgrades.hasCarbonWing ? 'VAR' : 'YOK'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveryEditorOpen(true)}
                        className="pixel-btn border-amber-400/80 bg-amber-500/20 px-2 py-1.5 font-pixel text-[10px] text-amber-300 hover:bg-amber-500/30"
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
                            className={`pixel-btn flex w-full items-center justify-between px-2.5 py-2 text-left ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800 text-white'
                                : 'bg-[#121824] text-slate-300 hover:border-slate-500'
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
                      className={`pixel-btn w-full py-1.5 font-pixel text-[10px] ${
                        wheelTestSpin
                          ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                          : 'bg-[#121824] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      JANT DÖNÜŞ TESTİ: {wheelTestSpin ? 'DÖNÜYOR' : 'DURDU'}
                    </button>
                  </div>
                )}
              </div>
            )}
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
            className="pixel-panel w-full max-w-sm space-y-3 border-amber-400/80 p-4"
          >
            <h3 className="font-pixel text-sm text-amber-300">ARAÇ İSİMLENDİR</h3>
            <input
              type="text"
              autoFocus
              maxLength={28}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder="Örn: Gece Şimşeği"
              className="pixel-inset w-full px-3 py-2 font-pixel text-sm text-white outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModalOpen(false)}
                className="pixel-btn bg-[#182032] px-3 py-1.5 font-pixel text-xs text-slate-300"
              >
                VAZGEÇ
              </button>
              <button
                type="submit"
                className="pixel-btn border-amber-400 bg-amber-500 px-4 py-1.5 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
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

interface DockIconButtonProps {
  active: boolean;
  icon: string;
  label: string;
  accent: 'emerald' | 'sky' | 'amber' | 'rose';
  onClick: () => void;
}

function DockIconButton({
  active,
  icon,
  label,
  accent,
  onClick,
}: DockIconButtonProps) {
  const activeClasses =
    accent === 'emerald'
      ? 'border-emerald-500/90 bg-emerald-500/20 text-emerald-300'
      : accent === 'sky'
        ? 'border-sky-500/90 bg-sky-500/20 text-sky-300'
        : accent === 'amber'
          ? 'border-amber-500/90 bg-amber-500/20 text-amber-300'
          : 'border-rose-500/90 bg-rose-500/20 text-rose-300';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`pixel-btn flex h-14 w-[88px] flex-col items-center justify-center gap-0.5 backdrop-blur-md ${
        active
          ? activeClasses
          : 'border-[#2a3242] bg-[#0f131b]/90 text-slate-300 hover:border-slate-500 hover:text-white'
      }`}
    >
      <span className="text-base leading-none">{icon}</span>
      <span className="font-pixel text-[10px] tracking-wider">{label}</span>
    </button>
  );
}
