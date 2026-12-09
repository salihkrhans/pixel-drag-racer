import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameLoop } from '../engine/GameLoop';
import {
  EXTERIOR_DYNO_DOOR_RECT,
  EXTERIOR_HEIGHT,
  EXTERIOR_PARKING_SLOTS,
  EXTERIOR_RACE_ZONE_RECT,
  EXTERIOR_WIDTH,
  EXTERIOR_WORKSHOP_DOOR_RECT,
  GarageSceneRenderer,
  type GarageHoverTarget,
  type GarageViewMode,
  type RectBox,
} from '../graphics/GarageSceneRenderer';
import { GtTuningShop } from './GtTuningShop';
import { LiveryEditorModal } from './LiveryEditorModal';
import type {
  Car,
  CarVisualConfig,
  PartCategory,
  ShopPart,
  UsedPartListing,
  UsedPartsMarketState,
} from '../types/game';

interface GarageScreenProps {
  car: Car;
  garageCars: Car[];
  totalGarageSlots: number;
  cash: number;
  usedPartsMarket: UsedPartsMarketState;
  onSelectCar: (carId: string) => void;
  onRenameCar: (newName: string) => void;
  onSaveLivery: (liveryPixels: Record<string, string>) => void;
  onUpdateVisual: (patch: Partial<CarVisualConfig>) => void;
  onBuyPart: (part: ShopPart) => void;
  onEquipPart: (category: PartCategory, partId: string) => void;
  onBuyUsedPart: (listing: UsedPartListing) => void;
  onRefreshUsedParts: () => void;
  onRefurbishPart: (part: ShopPart) => void;
  onGoToDealership: () => void;
  onGoToRace: () => void;
  onGoToLanRace: () => void;
  onGoToHighway: () => void;
  onGoToTuning: () => void;
}

function pointInRect(px: number, py: number, box: RectBox): boolean {
  return px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
}

export function GarageScreen({
  car,
  garageCars,
  totalGarageSlots,
  cash,
  usedPartsMarket,
  onSelectCar,
  onRenameCar,
  onSaveLivery,
  onUpdateVisual,
  onBuyPart,
  onEquipPart,
  onBuyUsedPart,
  onRefreshUsedParts,
  onRefurbishPart,
  onGoToDealership,
  onGoToRace,
  onGoToLanRace,
  onGoToHighway,
  onGoToTuning,
}: GarageScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewMode, setViewMode] = useState<GarageViewMode>('exterior');
  const [liveryEditorOpen, setLiveryEditorOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState(car.name);
  const [hoveredTarget, setHoveredTarget] = useState<GarageHoverTarget>(null);
  const [transitionDir, setTransitionDir] = useState<1 | -1>(1);

  const activeIndex = Math.max(
    0,
    garageCars.findIndex((c) => c.id === car.id)
  );
  const hasMultipleCars = garageCars.length > 1;

  // Refs for decoupled 60 FPS exterior canvas rendering without React re-renders
  const stateRef = useRef<{
    car: Car;
    garageCars: Car[];
    hoveredTarget: GarageHoverTarget;
  }>({
    car,
    garageCars,
    hoveredTarget: null,
  });

  stateRef.current.car = car;
  stateRef.current.garageCars = garageCars;

  const handleCycleCar = useCallback(
    (dir: -1 | 1) => {
      if (garageCars.length <= 1) return;
      setTransitionDir(dir);
      const nextIdx = (activeIndex + dir + garageCars.length) % garageCars.length;
      onSelectCar(garageCars[nextIdx].id);
    },
    [activeIndex, garageCars, onSelectCar]
  );

  // Exterior Parking Lot 60 FPS loop (only mounted when viewMode === 'exterior')
  useEffect(() => {
    if (viewMode !== 'exterior') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sceneRenderer = new GarageSceneRenderer();

    const loop = new GameLoop({
      onUpdate: () => {
        // Exterior lot is static-parked; car updates read directly from stateRef
      },
      onRender: (_alpha, elapsedSec) => {
        const st = stateRef.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(EXTERIOR_WIDTH * dpr);
        const targetH = Math.round(EXTERIOR_HEIGHT * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        sceneRenderer.renderExterior(ctx, {
          garageCars: st.garageCars,
          activeCarId: st.car.id,
          hoveredTarget: st.hoveredTarget,
          elapsedSec,
        });
      },
    });

    loop.start();
    return () => {
      loop.stop();
    };
  }, [viewMode]);

  // Exterior Parking Lot canvas hit-testing (Parked Cars, Glowing Bay Doors, Launch Zone)
  const hitTestExterior = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): GarageHoverTarget => {
      if (viewMode !== 'exterior') return null;
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const lx = ((e.clientX - rect.left) / rect.width) * EXTERIOR_WIDTH;
      const ly = ((e.clientY - rect.top) / rect.height) * EXTERIOR_HEIGHT;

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
    [viewMode]
  );

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTestExterior(e);
    stateRef.current.hoveredTarget = hit;
    setHoveredTarget(hit);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTestExterior(e);
    if (!hit) return;
    if (hit === 'workshop-door') {
      stateRef.current.hoveredTarget = null;
      setHoveredTarget(null);
      setViewMode('interior');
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

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-[#0a0e17] p-0.5 sm:p-1.5">
      {viewMode === 'exterior' ? (
        /* Zero-Scroll Full-Viewport Crisp 16:9 1280x720 Exterior Parking Lot Stage */
        <div className="relative flex aspect-video max-h-full max-w-full w-full max-w-[1400px] items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#0a0e17] shadow-[0_20px_60px_rgba(0,0,0,0.75)] sm:rounded-2xl">
          <canvas
            ref={canvasRef}
            width={EXTERIOR_WIDTH}
            height={EXTERIOR_HEIGHT}
            onMouseMove={handleCanvasMouseMove}
            onMouseLeave={() => {
              stateRef.current.hoveredTarget = null;
              setHoveredTarget(null);
            }}
            onClick={handleCanvasClick}
            className={`block h-full w-full ${
              hoveredTarget !== null ? 'cursor-pointer' : 'cursor-default'
            }`}
          />

          {/* Top Exterior Navigation Bar */}
          <div className="pointer-events-none absolute top-3 right-3 left-3 z-30 flex flex-wrap items-center justify-between gap-2">
            {/* Left: Enter Workshop + Compact Owned Car Switcher */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/60 bg-slate-950/78 px-2 py-1.5 shadow-xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => setViewMode('interior')}
                className="rounded-lg bg-gradient-to-r from-amber-500 to-amber-400 px-3 py-1.5 font-pixel text-[10px] font-bold tracking-wider text-slate-950 shadow-md shadow-amber-500/20 transition-all duration-200 hover:from-amber-400 hover:to-amber-300"
              >
                İÇ ATÖLYEYE GİR
              </button>

              <div className="mx-0.5 h-5 w-px bg-slate-700/70" />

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

            {/* Right: GALERİ / ATÖLYE / MÜHENDİSLİK */}
            <div className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/60 bg-slate-950/75 px-2 py-1.5 shadow-xl backdrop-blur-md">
              <button
                type="button"
                onClick={onGoToDealership}
                className="rounded-lg border border-cyan-500/45 bg-slate-900/85 px-2.5 py-1.5 font-pixel text-[10px] tracking-wider text-cyan-300 transition-all hover:border-cyan-400 hover:bg-cyan-500/15 hover:text-cyan-200"
              >
                GALERİ
              </button>
              <button
                type="button"
                onClick={() => setViewMode('interior')}
                className="rounded-lg border border-amber-500/55 bg-amber-500/15 px-2.5 py-1.5 font-pixel text-[10px] tracking-wider text-amber-300 transition-all hover:border-amber-400 hover:bg-amber-500/25 hover:text-amber-200"
              >
                ATÖLYE
              </button>
              <button
                type="button"
                onClick={onGoToTuning}
                className="rounded-lg border border-emerald-500/45 bg-emerald-500/12 px-2.5 py-1.5 font-pixel text-[10px] tracking-wider text-emerald-300 transition-all hover:border-emerald-400 hover:bg-emerald-500/22 hover:text-emerald-200"
              >
                MÜHENDİSLİK
              </button>
            </div>
          </div>

          {/* Floating Turkish pill labels on Bay Door / Launch Zone hover */}
          {hoveredTarget === 'workshop-door' && (
            <div className="pointer-events-none absolute top-[36.5%] left-[38%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-amber-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-amber-300 shadow-lg shadow-amber-500/25 backdrop-blur-md">
              MODİFİYE ATÖLYESİ
            </div>
          )}

          {hoveredTarget === 'dyno-door' && (
            <div className="pointer-events-none absolute top-[36.5%] left-[65.2%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-cyan-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-cyan-300 shadow-lg shadow-cyan-500/25 backdrop-blur-md">
              MÜHENDİSLİK
            </div>
          )}

          {hoveredTarget === 'race-zone' && (
            <div className="pointer-events-none absolute top-[76%] left-[82%] z-20 -translate-x-1/2 -translate-y-1/2 animate-fadeIn rounded-full border border-amber-400/90 bg-slate-950/88 px-3.5 py-1.5 font-pixel text-[11px] tracking-wider text-amber-300 shadow-lg shadow-amber-500/25 backdrop-blur-md">
              PİSTE ÇIK
            </div>
          )}

          {hoveredParkedCarHintTr && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-full border border-amber-400/60 bg-slate-950/80 px-3.5 py-1.5 font-pixel text-[10px] tracking-wider text-amber-300 shadow-lg backdrop-blur-md">
              {hoveredParkedCarHintTr}
            </div>
          )}

          {/* Bottom-Right Clean Launch Actions: LAN / HOTSPOT, OTOBAN & PİSTE ÇIK → */}
          <div className="absolute right-3 bottom-3 z-20 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onGoToLanRace}
              title="Yerel Ağ / Hotspot 1v1 Çok Oyunculu"
              className="flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-400/85 bg-slate-950/85 px-3.5 py-2 font-pixel text-[10px] font-bold tracking-[0.1em] text-emerald-300 shadow-xl shadow-black/60 backdrop-blur-md transition-all duration-200 hover:bg-emerald-400 hover:text-slate-950 sm:text-[11px]"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
              LAN / HOTSPOT
            </button>
            <button
              type="button"
              onClick={onGoToHighway}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-400/80 bg-slate-950/85 px-3.5 py-2 font-pixel text-[10px] font-bold tracking-[0.1em] text-cyan-300 shadow-xl shadow-black/60 backdrop-blur-md transition-all duration-200 hover:bg-cyan-400 hover:text-slate-950 sm:text-[11px]"
            >
              OTOBAN
            </button>
            <button
              type="button"
              onClick={onGoToRace}
              className="flex items-center gap-2 whitespace-nowrap rounded-xl border border-amber-400/90 bg-slate-950/85 px-4 py-2 font-pixel text-[10px] font-bold tracking-[0.1em] text-amber-300 shadow-xl shadow-black/60 backdrop-blur-md transition-all duration-200 hover:bg-amber-400 hover:text-slate-950 sm:text-[11px]"
            >
              <span className="h-2 w-2 rounded-full bg-current" />
              PİSTE ÇIK →
            </button>
          </div>
        </div>
      ) : (
        /* Authentic Gran Turismo 7 Tuning Shop Interior Stage */
        <div className="relative flex h-full max-h-full w-full max-w-[1400px] flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#101319] shadow-[0_20px_60px_rgba(0,0,0,0.75)] sm:rounded-2xl">
          <GtTuningShop
            car={car}
            garageCars={garageCars}
            totalGarageSlots={totalGarageSlots}
            cash={cash}
            usedPartsMarket={usedPartsMarket}
            transitionDir={transitionDir}
            onExitInterior={() => setViewMode('exterior')}
            onCycleCar={handleCycleCar}
            onOpenRename={openRenameDialog}
            onOpenLiveryEditor={() => setLiveryEditorOpen(true)}
            onUpdateVisual={onUpdateVisual}
            onBuyPart={onBuyPart}
            onEquipPart={onEquipPart}
            onBuyUsedPart={onBuyUsedPart}
            onRefreshUsedParts={onRefreshUsedParts}
            onRefurbishPart={onRefurbishPart}
            onGoToTuning={onGoToTuning}
            onGoToHighway={onGoToHighway}
            onGoToRace={onGoToRace}
          />
        </div>
      )}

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
