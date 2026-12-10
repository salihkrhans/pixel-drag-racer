import { useEffect, useMemo, useRef, useState } from 'react';
import { getEcuTuneSpec } from '../data/ecuTunes';
import {
  GT_TUNING_TIERS,
  PART_CATEGORY_SHORT_TR,
  PARTS_BY_ID,
  STOCK_EQUIPPED_PART_IDS,
  getPartsByGtTier,
} from '../data/partsCatalog';
import {
  computePartRefurbishCost,
  conditionPctToEfficiency,
  USED_PARTS_MANUAL_REFRESH_COST,
} from '../data/usedPartsMarket';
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
  GarageSceneRenderer,
  INTERIOR_HEIGHT,
  INTERIOR_WIDTH,
} from '../graphics/GarageSceneRenderer';
import { GtPartVisual } from './GtPartVisual';
import {
  DRIVETRAIN_LABELS_TR,
  type Car,
  type CarVisualConfig,
  type ComputedCarPerformance,
  type GtTuningTierId,
  type PaintColorId,
  type PartCategory,
  type ShopPart,
  type UsedPartListing,
  type UsedPartsMarketState,
  type WheelStyleId,
} from '../types/game';

export type GtShopTabId = GtTuningTierId | 'used-parts' | 'gt-auto';
type GtAutoSubTab = 'paint' | 'wheels' | 'stance';

interface GtTuningShopProps {
  car: Car;
  garageCars: Car[];
  totalGarageSlots: number;
  cash: number;
  usedPartsMarket: UsedPartsMarketState;
  transitionDir: 1 | -1;
  onExitInterior: () => void;
  onCycleCar: (dir: -1 | 1) => void;
  onOpenRename: () => void;
  onOpenLiveryEditor: () => void;
  onUpdateVisual: (patch: Partial<CarVisualConfig>) => void;
  onBuyPart: (part: ShopPart) => void;
  onEquipPart: (category: PartCategory, partId: string) => void;
  onBuyUsedPart: (listing: UsedPartListing) => void;
  onRefreshUsedParts: () => void;
  onRefurbishPart: (part: ShopPart) => void;
  onGoToTuning: () => void;
  onGoToHighway: () => void;
  onGoToRace: () => void;
}

const ALL_TABS: Array<{ id: GtShopTabId; labelTr: string; subtitleTr: string }> = [
  ...GT_TUNING_TIERS.map((t) => ({ id: t.id, labelTr: t.labelTr, subtitleTr: t.subtitleTr })),
  {
    id: 'used-parts',
    labelTr: '2. EL PARÇA',
    subtitleTr: 'Sanayi & Çıkma Parça Pazarı — %25–%58 İndirimli Performans Parçaları',
  },
  {
    id: 'gt-auto',
    labelTr: 'GT AUTO (GÖRSEL)',
    subtitleTr: 'Boya, Jant, Kaliper, Süspansiyon & Kaplama',
  },
];

const CALIPER_SWATCHES: Array<{ hex: string; labelTr: string }> = [
  { hex: '#ef4444', labelTr: 'Yarış Kırmızı' },
  { hex: '#eab308', labelTr: 'Brembo Altın' },
  { hex: '#38bdf8', labelTr: 'Elektrik Mavi' },
  { hex: '#22c55e', labelTr: 'Asit Yeşil' },
  { hex: '#f97316', labelTr: 'Turuncu' },
  { hex: '#cbd5e1', labelTr: 'Fırçalı Gümüş' },
];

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

interface StudioPreviewCanvasProps {
  car: Car;
  perf: ComputedCarPerformance;
  wheelSpinEnabled: boolean;
  transitionDir: 1 | -1;
  entryTriggerId: number;
  className?: string;
}

function StudioPreviewCanvas({
  car,
  perf,
  wheelSpinEnabled,
  transitionDir,
  entryTriggerId,
  className = 'h-full w-full',
}: StudioPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef({
    car,
    upgrades: perf.visualUpgrades,
    wheelSpinEnabled,
    transitionDir,
    entryTriggerId,
  });

  liveRef.current = {
    car,
    upgrades: perf.visualUpgrades,
    wheelSpinEnabled,
    transitionDir,
    entryTriggerId,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderer = new GarageSceneRenderer();
    let wheelAngleRad = 0.25;
    let wheelAngularVel = 0;

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const targetVel = liveRef.current.wheelSpinEnabled ? 5.2 : 0;
        wheelAngularVel += (targetVel - wheelAngularVel) * Math.min(1, dt * 6);
        if (Math.abs(wheelAngularVel) < 0.01 && !liveRef.current.wheelSpinEnabled) {
          wheelAngularVel = 0;
        }
        wheelAngleRad = (wheelAngleRad + wheelAngularVel * dt) % (Math.PI * 2);
      },
      onRender: (_alpha, elapsedSec) => {
        const st = liveRef.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(INTERIOR_WIDTH * dpr);
        const targetH = Math.round(INTERIOR_HEIGHT * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const idleBounce =
          wheelAngularVel > 0.4 && Math.floor(elapsedSec * 14) % 2 === 0 ? 0.5 : 0;

        renderer.renderInterior(ctx, {
          carId: st.car.id,
          visual: st.car.visual,
          bodyStyle: st.car.bodyStyle,
          upgrades: st.upgrades,
          liveryPixels: st.car.liveryPixels,
          wheelAngleRad,
          wheelSpinSpeed: wheelAngularVel,
          idleBouncePx: idleBounce,
          transitionDirection: st.transitionDir,
          entryTriggerId: st.entryTriggerId,
          elapsedSec,
        });
      },
    });

    loop.start();
    return () => {
      loop.stop();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={INTERIOR_WIDTH}
      height={INTERIOR_HEIGHT}
      className={className}
    />
  );
}

export function GtTuningShop({
  car,
  garageCars,
  totalGarageSlots,
  cash,
  usedPartsMarket,
  transitionDir,
  onExitInterior,
  onCycleCar,
  onOpenRename,
  onOpenLiveryEditor,
  onUpdateVisual,
  onBuyPart,
  onEquipPart,
  onBuyUsedPart,
  onRefreshUsedParts,
  onRefurbishPart,
  onGoToTuning,
  onGoToHighway,
  onGoToRace,
}: GtTuningShopProps) {
  const [activeTab, setActiveTab] = useState<GtShopTabId>('sports');
  const [gtAutoSubTab, setGtAutoSubTab] = useState<GtAutoSubTab>('paint');
  const [wheelTestSpin, setWheelTestSpin] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string>(
    () => getPartsByGtTier('sports')[0]?.id ?? 'ecu-sport'
  );
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [selectedUsedListingId, setSelectedUsedListingId] = useState<string>(
    () => usedPartsMarket.listings[0]?.id ?? ''
  );
  const [hoveredUsedListingId, setHoveredUsedListingId] = useState<string | null>(null);
  const [entryTriggerId] = useState(1);

  const hasMultipleCars = garageCars.length > 1;
  const activePaint = PAINT_PRESET_MAP[car.visual.paintColorId];
  const currentPerf = useMemo(() => computeCarPerformance(car), [car]);
  const ecuSpec = useMemo(() => getEcuTuneSpec(car.ecuTuneStage), [car.ecuTuneStage]);

  const tierParts = useMemo(
    () =>
      activeTab === 'gt-auto' || activeTab === 'used-parts'
        ? []
        : getPartsByGtTier(activeTab),
    [activeTab]
  );

  // Keep selected part or used listing synced cleanly when switching tabs or rotating listings
  useEffect(() => {
    if (activeTab === 'gt-auto') {
      setHoveredPartId(null);
      setHoveredUsedListingId(null);
      return;
    }
    if (activeTab === 'used-parts') {
      setHoveredPartId(null);
      if (
        usedPartsMarket.listings.length > 0 &&
        !usedPartsMarket.listings.some((l) => l.id === selectedUsedListingId)
      ) {
        setSelectedUsedListingId(usedPartsMarket.listings[0].id);
      }
      return;
    }
    setHoveredUsedListingId(null);
    const list = getPartsByGtTier(activeTab);
    if (list.length > 0 && !list.some((p) => p.id === selectedPartId)) {
      setSelectedPartId(list[0].id);
    }
    setHoveredPartId(null);
  }, [activeTab, selectedPartId, selectedUsedListingId, usedPartsMarket.listings]);

  const previewUsedListing: UsedPartListing | null = useMemo(() => {
    if (activeTab !== 'used-parts') return null;
    const targetId = hoveredUsedListingId ?? selectedUsedListingId;
    return (
      usedPartsMarket.listings.find((l) => l.id === targetId) ??
      usedPartsMarket.listings[0] ??
      null
    );
  }, [activeTab, hoveredUsedListingId, selectedUsedListingId, usedPartsMarket.listings]);

  const previewPart: ShopPart | null = useMemo(() => {
    if (activeTab === 'gt-auto') return null;
    if (activeTab === 'used-parts') {
      return previewUsedListing ? PARTS_BY_ID[previewUsedListing.partId] ?? null : null;
    }
    const id = hoveredPartId ?? selectedPartId;
    return PARTS_BY_ID[id] ?? tierParts[0] ?? null;
  }, [activeTab, hoveredPartId, previewUsedListing, selectedPartId, tierParts]);

  const previewPerf = useMemo(() => {
    if (!previewPart) return currentPerf;
    if (activeTab === 'used-parts' && previewUsedListing) {
      return computeCarPerformance(
        car,
        { [previewPart.category]: previewPart.id },
        undefined,
        {
          ...(car.partConditions ?? {}),
          [previewPart.id]: previewUsedListing.conditionPct,
        }
      );
    }
    const isOwnedCopy =
      previewPart.price === 0 || car.ownedPartIds.includes(previewPart.id);
    const overrideConditions =
      !isOwnedCopy && car.partConditions?.[previewPart.id] !== undefined
        ? { ...(car.partConditions ?? {}), [previewPart.id]: 100 }
        : undefined;
    return computeCarPerformance(
      car,
      { [previewPart.category]: previewPart.id },
      undefined,
      overrideConditions
    );
  }, [activeTab, car, previewPart, previewUsedListing, currentPerf]);

  const currentClassTheme = getClassBadgeTheme(currentPerf.performanceClass);
  const previewClassTheme = getClassBadgeTheme(previewPerf.performanceClass);
  const isPreviewDiff = Boolean(
    previewPart &&
      (car.equippedPartIds[previewPart.category] ??
        STOCK_EQUIPPED_PART_IDS[previewPart.category]) !== previewPart.id
  );

  const handleStepTab = (dir: -1 | 1) => {
    const idx = ALL_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = (idx + dir + ALL_TABS.length) % ALL_TABS.length;
    setActiveTab(ALL_TABS[nextIdx].id);
  };

  const handlePrimaryPartAction = (part: ShopPart) => {
    const equippedId =
      car.equippedPartIds[part.category] ?? STOCK_EQUIPPED_PART_IDS[part.category];
    const isEquipped = equippedId === part.id;
    const isOwned = part.price === 0 || car.ownedPartIds.includes(part.id);
    const stockId = STOCK_EQUIPPED_PART_IDS[part.category];

    if (isEquipped) {
      if (stockId && stockId !== part.id) {
        onEquipPart(part.category, stockId);
      }
      return;
    }
    if (isOwned) {
      onEquipPart(part.category, part.id);
      return;
    }
    if (cash >= part.price) {
      onBuyPart(part);
    }
  };

  const activeTabMeta = ALL_TABS.find((t) => t.id === activeTab) ?? ALL_TABS[0];

  const rideHeightMm = car.visual.rideHeightPx * 10;
  const formattedMm = rideHeightMm > 0 ? `+${rideHeightMm} mm` : `${rideHeightMm} mm`;

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#101319] font-sans antialiased">
      {/* =================================================================== */}
      {/* 1. GT7 CRIMSON ENGINEERING TOP HEADER BAR                           */}
      {/* =================================================================== */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-red-950 bg-gradient-to-r from-[#b80d0d] via-[#9f0909] to-[#7a0606] px-3 py-1.5 shadow-lg landscape-sm:flex-nowrap landscape-sm:gap-1.5 landscape-sm:px-2 landscape-sm:py-1">
        <div className="flex min-w-0 items-center gap-2 landscape-sm:gap-1.5">
          <button
            type="button"
            onClick={onExitInterior}
            className="whitespace-nowrap rounded-md border border-white/30 bg-black/35 px-2.5 py-1 font-pixel text-[10px] tracking-wider text-white transition hover:border-white hover:bg-black/55 landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px]"
          >
            ‹ DIŞ OTOPARK
          </button>

          <div className="hidden items-center gap-2 sm:flex">
            <span className="rounded bg-white/95 px-1.5 py-0.5 font-mono text-[10px] font-black tracking-tight text-[#8f0a0a] landscape-sm:text-[9px]">
              GT
            </span>
            <div className="leading-none">
              <div className="whitespace-nowrap font-pixel text-xs font-bold tracking-wider text-white landscape-sm:text-[10px]">
                PERFORMANS ATÖLYESİ
              </div>
              <div className="mt-0.5 text-[9px] font-semibold tracking-widest text-red-100/80 uppercase landscape-sm:hidden">
                PARÇA &amp; YAZILIM MÜHENDİSLİĞİ
              </div>
            </div>
          </div>

          <div className="mx-0.5 hidden h-5 w-px bg-white/20 sm:block landscape-sm:h-4" />

          {/* Compact Vehicle Switcher + Rename */}
          <div className="flex items-center gap-1 rounded-md border border-white/20 bg-black/30 px-1.5 py-0.5 landscape-sm:px-1">
            <button
              type="button"
              disabled={!hasMultipleCars}
              onClick={() => onCycleCar(-1)}
              aria-label="Önceki Araç"
              className={`flex h-6 w-6 items-center justify-center rounded text-sm font-bold landscape-sm:h-5 landscape-sm:w-5 landscape-sm:text-xs ${
                hasMultipleCars
                  ? 'text-amber-300 hover:bg-white/15'
                  : 'cursor-not-allowed text-white/30'
              }`}
            >
              ‹
            </button>
            <span className="max-w-[140px] truncate font-pixel text-[10px] text-white sm:max-w-[190px] landscape-sm:max-w-[92px] landscape-sm:text-[9px]">
              {car.name}
            </span>
            <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300 landscape-sm:px-1 landscape-sm:text-[8.5px]">
              {garageCars.length}/{totalGarageSlots}
            </span>
            <button
              type="button"
              disabled={!hasMultipleCars}
              onClick={() => onCycleCar(1)}
              aria-label="Sonraki Araç"
              className={`flex h-6 w-6 items-center justify-center rounded text-sm font-bold landscape-sm:h-5 landscape-sm:w-5 landscape-sm:text-xs ${
                hasMultipleCars
                  ? 'text-amber-300 hover:bg-white/15'
                  : 'cursor-not-allowed text-white/30'
              }`}
            >
              ›
            </button>
            <button
              type="button"
              onClick={onOpenRename}
              title="Araç İsmini Değiştir"
              aria-label="Araç İsmini Değiştir"
              className="ml-0.5 rounded px-1 py-0.5 text-[10px] text-white/80 hover:bg-white/15 hover:text-amber-200 landscape-sm:text-[9px]"
            >
              ✎
            </button>
          </div>
        </div>

        {/* Right Quick Navigation Actions */}
        <div className="flex shrink-0 items-center gap-1.5 landscape-sm:gap-1">
          <button
            type="button"
            onClick={onGoToTuning}
            className="whitespace-nowrap rounded-md border border-emerald-300/60 bg-black/35 px-2.5 py-1 font-pixel text-[10px] tracking-wider text-emerald-200 transition hover:bg-emerald-400 hover:text-slate-950 landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px]"
          >
            MÜHENDİSLİK
          </button>
          <button
            type="button"
            onClick={onGoToHighway}
            className="whitespace-nowrap rounded-md border border-cyan-300/60 bg-black/35 px-2.5 py-1 font-pixel text-[10px] tracking-wider text-cyan-200 transition hover:bg-cyan-400 hover:text-slate-950 landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px]"
          >
            OTOBAN
          </button>
          <button
            type="button"
            onClick={onGoToRace}
            className="whitespace-nowrap rounded-md border border-amber-300/80 bg-amber-400 px-3 py-1 font-pixel text-[10px] font-bold tracking-wider text-slate-950 shadow transition hover:bg-amber-300 landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px]"
          >
            PİSTE ÇIK →
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. BRUSHED-TITANIUM HORIZONTAL GT7 TIER TAB BAR                     */}
      {/* =================================================================== */}
      <div className="flex shrink-0 items-stretch border-b border-slate-600/80 bg-gradient-to-b from-[#3a414d] to-[#2f3540] px-2 pt-1.5 shadow-inner landscape-sm:px-1.5 landscape-sm:pt-1">
        <button
          type="button"
          onClick={() => handleStepTab(-1)}
          aria-label="Önceki Kademe"
          className="mr-1.5 mb-1.5 flex w-7 shrink-0 items-center justify-center rounded border border-slate-500/70 bg-slate-800/85 text-xs font-bold text-slate-200 hover:bg-slate-700 landscape-sm:mr-1 landscape-sm:mb-1 landscape-sm:w-6"
        >
          ‹
        </button>

        <div className="no-scrollbar flex min-w-0 flex-1 items-end gap-1 overflow-x-auto">
          {ALL_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isGtAuto = tab.id === 'gt-auto';
            const isUsedParts = tab.id === 'used-parts';
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (isActive && el) {
                    el.scrollIntoView({ block: 'nearest', inline: 'center' });
                  }
                }}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative shrink-0 whitespace-nowrap rounded-t-md px-3 py-1.5 font-pixel text-[10px] tracking-wider transition-all sm:px-3.5 sm:py-2 sm:text-[10.5px] landscape-sm:px-2.5 landscape-sm:py-1 landscape-sm:text-[9px] ${
                  isActive
                    ? 'z-10 border-t-2 border-t-[#ef4444] bg-[#5b6370] font-bold text-white shadow-[0_-2px_8px_rgba(0,0,0,0.28)]'
                    : isGtAuto
                      ? 'mb-0.5 border border-slate-500/60 bg-slate-800/85 text-amber-300 hover:bg-slate-700/90'
                      : isUsedParts
                        ? 'mb-0.5 border border-amber-500/50 bg-gradient-to-b from-amber-950/90 to-slate-900 text-amber-300 hover:from-amber-900/90 hover:to-slate-800'
                        : 'mb-0.5 border border-slate-600/60 bg-gradient-to-b from-[#4a5260] to-[#3f4653] text-slate-200 hover:from-[#545d6d] hover:to-[#474f5d] hover:text-white'
                }`}
              >
                {tab.labelTr}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleStepTab(1)}
          aria-label="Sonraki Kademe"
          className="mb-1.5 ml-1.5 flex w-7 shrink-0 items-center justify-center rounded border border-slate-500/70 bg-slate-800/85 text-xs font-bold text-slate-200 hover:bg-slate-700 landscape-sm:mb-1 landscape-sm:ml-1 landscape-sm:w-6"
        >
          ›
        </button>
      </div>

      {/* =================================================================== */}
      {/* 3. MAIN TWO-COLUMN GT7 STUDIO BODY                                  */}
      {/* =================================================================== */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row landscape-sm:flex-row">
        {/* LEFT / CENTER (~72%): BRUSHED-TITANIUM STUDIO TRAY OR GT AUTO */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-gradient-to-b from-[#5b6370] via-[#505865] to-[#464e5a] text-slate-100">
          {/* Sub-bar showing current tier subtitle & installed count */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-700/65 bg-[#545c69]/95 px-3 py-1.5 text-[11px] landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[10px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 whitespace-nowrap rounded bg-[#990b0b]/90 px-1.5 py-0.5 font-pixel text-[10px] font-bold tracking-wider text-white shadow-sm landscape-sm:px-1.5 landscape-sm:py-0 landscape-sm:text-[9px]">
                {activeTabMeta.labelTr}
              </span>
              <span className="hidden text-slate-300 lg:inline">•</span>
              <span className="hidden truncate font-medium text-[#f8fafc] lg:inline">
                {activeTabMeta.subtitleTr}
              </span>
            </div>

            {activeTab === 'used-parts' ? (
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden whitespace-nowrap font-mono text-[10px] font-semibold text-amber-300 sm:inline">
                  Yeni ilanlara {usedPartsMarket.racesUntilRefresh} yarış
                </span>
                <button
                  type="button"
                  disabled={cash < USED_PARTS_MANUAL_REFRESH_COST}
                  onClick={onRefreshUsedParts}
                  className={`whitespace-nowrap rounded border px-2.5 py-1 font-pixel text-[9px] font-bold tracking-wider transition ${
                    cash >= USED_PARTS_MANUAL_REFRESH_COST
                      ? 'border-amber-600/80 bg-amber-400 text-slate-950 shadow-sm hover:bg-amber-300'
                      : 'cursor-not-allowed border-slate-600/70 bg-slate-700/70 text-slate-400'
                  }`}
                >
                  LİSTEYİ YENİLE ({USED_PARTS_MANUAL_REFRESH_COST.toLocaleString('tr-TR')} $)
                </button>
              </div>
            ) : activeTab !== 'gt-auto' ? (
              <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-semibold text-[#e2e8f0]">
                {tierParts.length} Parça Mevcut
              </span>
            ) : (
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                {(
                  [
                    { id: 'paint', labelTr: 'BOYA & AERO' },
                    { id: 'wheels', labelTr: 'JANT TASARIMI' },
                    { id: 'stance', labelTr: 'SÜSPANSİYON & KALİPER' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setGtAutoSubTab(sub.id)}
                    className={`whitespace-nowrap rounded px-2 py-1 font-pixel text-[9px] tracking-wider transition ${
                      gtAutoSubTab === sub.id
                        ? 'bg-[#990b0b] font-bold text-white shadow'
                        : 'border border-slate-500/70 bg-slate-800/75 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {sub.labelTr}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onOpenLiveryEditor}
                  className="ml-0.5 whitespace-nowrap rounded border border-amber-600/70 bg-amber-400/90 px-2 py-1 font-pixel text-[9px] font-bold text-slate-950 hover:bg-amber-300"
                >
                  ✦ ÖZEL KAPLAMA
                </button>
              </div>
            )}
          </div>

          {/* USED PARTS MARKET OR PERFORMANCE TIERS GRID */}
          {activeTab === 'used-parts' ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-3.5 landscape-sm:p-1.5">
              {usedPartsMarket.listings.length === 0 ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-3 rounded-xl border border-slate-600/80 bg-slate-900/90 p-6 text-center text-slate-200 landscape-sm:min-h-[140px] landscape-sm:p-3">
                  <div className="font-pixel text-xs text-amber-300">
                    SANAYİ TEZGAHI ŞU AN BOŞ
                  </div>
                  <p className="max-w-md text-xs text-slate-400">
                    Bu partideki tüm çıkma parçaları aldın. Yeni yarışlar tamamlayarak veya
                    listeyi yenileyerek yeni ikinci el fırsatlar açabilirsin.
                  </p>
                  <button
                    type="button"
                    disabled={cash < USED_PARTS_MANUAL_REFRESH_COST}
                    onClick={onRefreshUsedParts}
                    className={`rounded-lg border px-4 py-2 font-pixel text-[10px] font-bold tracking-wider transition ${
                      cash >= USED_PARTS_MANUAL_REFRESH_COST
                        ? 'border-amber-400 bg-amber-400 text-slate-950 hover:bg-amber-300'
                        : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
                    }`}
                  >
                    LİSTEYİ YENİLE ({USED_PARTS_MANUAL_REFRESH_COST.toLocaleString('tr-TR')} $)
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 landscape-sm:grid-cols-3 landscape-sm:gap-1.5">
                  {usedPartsMarket.listings.map((listing) => {
                    const part = PARTS_BY_ID[listing.partId];
                    if (!part) return null;
                    const equippedId =
                      car.equippedPartIds[part.category] ??
                      STOCK_EQUIPPED_PART_IDS[part.category];
                    const isEquipped = equippedId === part.id;
                    const isOwned = car.ownedPartIds.includes(part.id);
                    const isSelected = previewUsedListing?.id === listing.id;
                    const canAfford = cash >= listing.price;
                    const condColor =
                      listing.conditionPct >= 86
                        ? 'bg-emerald-400'
                        : listing.conditionPct >= 75
                          ? 'bg-amber-400'
                          : 'bg-orange-500';

                    return (
                      <button
                        key={listing.id}
                        type="button"
                        onClick={() => setSelectedUsedListingId(listing.id)}
                        onDoubleClick={() => {
                          if (!isOwned && canAfford) {
                            onBuyUsedPart(listing);
                          }
                        }}
                        onMouseEnter={() => setHoveredUsedListingId(listing.id)}
                        onMouseLeave={() => setHoveredUsedListingId(null)}
                        className={`group relative flex flex-col justify-between overflow-hidden rounded-lg border text-left transition-all duration-150 ${
                          isSelected
                            ? 'border-2 border-amber-400 bg-gradient-to-b from-[#231f1b] to-[#11151e] shadow-[0_6px_18px_rgba(245,158,11,0.28)] ring-1 ring-amber-400/50'
                            : 'border-slate-700/80 bg-gradient-to-b from-[#181d27] to-[#0f131a] hover:border-amber-400/60'
                        }`}
                      >
                        {/* Top Row: Category + Discount + Condition/Ownership */}
                        <div className="flex items-center justify-between gap-1 px-2.5 pt-2 landscape-sm:px-1.5 landscape-sm:pt-1">
                          <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider text-slate-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                            {PART_CATEGORY_SHORT_TR[part.category]}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="rounded border border-emerald-400/70 bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-emerald-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              -%{listing.discountPct}
                            </span>
                            {isEquipped ? (
                              <span className="rounded border border-sky-400/70 bg-sky-500/20 px-1.5 py-0.5 font-pixel text-[8px] font-bold text-sky-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                                TAKILI
                              </span>
                            ) : isOwned ? (
                              <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 font-pixel text-[8px] text-sky-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                                SAHİP
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Center Studio Hardware Image */}
                        <div className="my-1 flex items-center justify-center px-2 landscape-sm:my-0 landscape-sm:px-1">
                          <GtPartVisual
                            kind={part.visualKind}
                            tier={part.gtTier}
                            className="h-14 w-28 transition-transform duration-200 group-hover:scale-105 sm:h-16 landscape-sm:h-7 landscape-sm:w-16"
                          />
                        </div>

                        {/* Condition Bar + Seller Tag */}
                        <div className="px-2.5 pb-1.5 landscape-sm:px-1.5 landscape-sm:pb-0.5">
                          <div className="flex items-center justify-between text-[9px] landscape-sm:text-[7.5px]">
                            <span className="truncate font-semibold text-amber-200">
                              {listing.conditionLabelTr}
                            </span>
                            <span className="shrink-0 font-mono font-bold text-slate-200">
                              %{listing.conditionPct}
                            </span>
                          </div>
                          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800 landscape-sm:mt-0 landscape-sm:h-1">
                            <div
                              className={`h-full rounded-full ${condColor}`}
                              style={{ width: `${listing.conditionPct}%` }}
                            />
                          </div>
                          <div className="mt-1 truncate text-[9px] text-slate-400 landscape-sm:hidden">
                            {listing.sellerTagTr} • {listing.mileageKm.toLocaleString('tr-TR')} km
                          </div>
                        </div>

                        {/* Bottom Strip: Part Name + Strikethrough Original & Discounted Price */}
                        <div className="border-t border-white/10 bg-black/40 px-2.5 py-2 landscape-sm:px-1.5 landscape-sm:py-0.5">
                          <div className="line-clamp-2 min-h-[28px] text-[11px] font-semibold leading-tight text-slate-100 landscape-sm:line-clamp-1 landscape-sm:min-h-0 landscape-sm:text-[9px]">
                            {part.nameTr}
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-1 landscape-sm:mt-0">
                            <div className="flex items-baseline gap-1.5">
                              <span
                                className={`font-mono text-[11px] font-bold tabular-nums landscape-sm:text-[9.5px] ${
                                  isOwned
                                    ? 'text-sky-300'
                                    : canAfford
                                      ? 'text-amber-300'
                                      : 'text-rose-400'
                                }`}
                              >
                                {listing.price.toLocaleString('tr-TR')} $
                              </span>
                              <span className="font-mono text-[9px] text-slate-500 line-through tabular-nums landscape-sm:text-[8px]">
                                {part.price.toLocaleString('tr-TR')} $
                              </span>
                            </div>
                            {part.maxBoostPsi > 0 && (
                              <span className="rounded bg-sky-950/90 px-1 py-0.5 font-mono text-[8.5px] font-bold text-sky-300 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                                {part.maxBoostPsi} PSI
                              </span>
                            )}
                            {part.nosBonusHp > 0 && (
                              <span className="rounded bg-cyan-950/90 px-1 py-0.5 font-mono text-[8.5px] font-bold text-cyan-300 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                                +{part.nosBonusHp} NOS
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab !== 'gt-auto' ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-3.5 landscape-sm:p-1.5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 landscape-sm:grid-cols-3 landscape-sm:gap-1.5">
                {tierParts.map((part) => {
                  const equippedId =
                    car.equippedPartIds[part.category] ??
                    STOCK_EQUIPPED_PART_IDS[part.category];
                  const isEquipped = equippedId === part.id;
                  const isOwned =
                    part.price === 0 || car.ownedPartIds.includes(part.id);
                  const partCondition = isOwned ? car.partConditions?.[part.id] ?? 100 : 100;
                  const isSelected = selectedPartId === part.id;
                  const canAfford = cash >= part.price;

                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => setSelectedPartId(part.id)}
                      onDoubleClick={() => handlePrimaryPartAction(part)}
                      onMouseEnter={() => setHoveredPartId(part.id)}
                      onMouseLeave={() => setHoveredPartId(null)}
                      className={`group relative flex flex-col justify-between overflow-hidden rounded-lg border text-left transition-all duration-150 ${
                        isSelected
                          ? 'border-2 border-[#dc2626] bg-gradient-to-b from-[#1e2430] to-[#11151e] shadow-[0_6px_18px_rgba(185,28,28,0.3)] ring-1 ring-red-400/50'
                          : isEquipped
                            ? 'border-emerald-500/80 bg-gradient-to-b from-[#1b222e] to-[#10141c] shadow-md'
                            : 'border-slate-700/80 bg-gradient-to-b from-[#181d27] to-[#0f131a] hover:border-slate-400'
                      }`}
                    >
                      {/* Top Row: Category Pill + Status Pill */}
                      <div className="flex items-center justify-between gap-1 px-2.5 pt-2 landscape-sm:px-1.5 landscape-sm:pt-1">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider text-slate-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                          {PART_CATEGORY_SHORT_TR[part.category]}
                        </span>
                        <div className="flex items-center gap-1">
                          {isOwned && partCondition < 100 && (
                            <span className="rounded border border-amber-400/70 bg-amber-500/20 px-1 py-0.5 font-mono text-[8px] font-bold text-amber-300 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              %{partCondition}
                            </span>
                          )}
                          {isEquipped ? (
                            <span className="rounded border border-emerald-400/70 bg-emerald-500/20 px-1.5 py-0.5 font-pixel text-[8px] font-bold text-emerald-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              TAKILI
                            </span>
                          ) : isOwned ? (
                            <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 font-pixel text-[8px] text-sky-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              SAHİP
                            </span>
                          ) : !canAfford ? (
                            <span className="rounded bg-rose-950/80 px-1.5 py-0.5 font-mono text-[8px] text-rose-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              KİLİTLİ
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Center Studio Hardware Illustration */}
                      <div className="my-1 flex items-center justify-center px-2 landscape-sm:my-0 landscape-sm:px-1">
                        <GtPartVisual
                          kind={part.visualKind}
                          tier={part.gtTier}
                          className="h-14 w-28 transition-transform duration-200 group-hover:scale-105 sm:h-16 landscape-sm:h-8 landscape-sm:w-18"
                        />
                      </div>

                      {/* Bottom Strip: Part Name + Price */}
                      <div className="border-t border-white/10 bg-black/35 px-2.5 py-2 landscape-sm:px-1.5 landscape-sm:py-0.5">
                        <div className="line-clamp-2 min-h-[28px] text-[11px] font-semibold leading-tight text-slate-100 landscape-sm:line-clamp-1 landscape-sm:min-h-0 landscape-sm:text-[9px]">
                          {part.nameTr}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 landscape-sm:mt-0">
                          <span
                            className={`font-mono text-[11px] font-bold tabular-nums landscape-sm:text-[9.5px] ${
                              isEquipped
                                ? 'text-emerald-300'
                                : canAfford || isOwned
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {part.price === 0
                              ? 'ÜCRETSİZ'
                              : `${part.price.toLocaleString('tr-TR')} $`}
                          </span>
                          {part.maxBoostPsi > 0 && (
                            <span className="rounded bg-sky-950/90 px-1 py-0.5 font-mono text-[8.5px] font-bold text-sky-300 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              {part.maxBoostPsi} PSI
                            </span>
                          )}
                          {part.nosBonusHp > 0 && (
                            <span className="rounded bg-cyan-950/90 px-1 py-0.5 font-mono text-[8.5px] font-bold text-cyan-300 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                              +{part.nosBonusHp} NOS
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* GT AUTO (GÖRSEL): Live Studio Car Stage + Paint / Wheels / Stance / Caliper */
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3 landscape-sm:gap-1.5 landscape-sm:p-2">
              {/* Live Interactive Workshop Canvas Preserving Full Metallic Shader & Wheel Parity */}
              <div className="relative flex h-[54%] min-h-[210px] w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-700/80 bg-gradient-to-b from-[#171c26] to-[#0b0e16] shadow-xl landscape-sm:h-[48%] landscape-sm:min-h-[115px]">
                <div className="relative aspect-video h-full max-w-full overflow-hidden">
                  <StudioPreviewCanvas
                    car={car}
                    perf={currentPerf}
                    wheelSpinEnabled={wheelTestSpin}
                    transitionDir={transitionDir}
                    entryTriggerId={entryTriggerId}
                    className="block h-full w-full"
                  />
                </div>
                <div className="pointer-events-none absolute top-2.5 left-2.5 rounded-md border border-white/15 bg-slate-950/75 px-2.5 py-1 font-pixel text-[9px] text-amber-300 backdrop-blur">
                  CANLI ATÖLYE ÖNİZLEME • {activePaint.labelTr}
                </div>
              </div>

              {/* GT Auto Visual Controls Container */}
              <div className="min-h-0 flex-1 rounded-xl border border-slate-600/80 bg-slate-900/95 p-3 text-slate-100 shadow-lg">
                {gtAutoSubTab === 'paint' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-pixel text-[11px] text-amber-300">
                          BOYA RENKLERİ &amp; AERODİNAMİK
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Metalik çok katmanlı gövde boyası ve arka karbon kanat kontrolü.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateVisual({
                            carbonWingEnabled: !car.visual.carbonWingEnabled,
                          })
                        }
                        className={`rounded-lg border px-3 py-1.5 font-pixel text-[10px] transition ${
                          currentPerf.visualUpgrades.hasCarbonWing
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        KARBON KANAT:{' '}
                        {currentPerf.visualUpgrades.hasCarbonWing ? 'VAR' : 'YOK'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {PAINT_PRESETS.map((preset) => {
                        const isSelected = car.visual.paintColorId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              onUpdateVisual({ paintColorId: preset.id as PaintColorId })
                            }
                            className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800 text-white shadow'
                                : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <span
                              className="h-5 w-5 shrink-0 rounded-full border border-white/30 shadow-inner"
                              style={{ backgroundColor: preset.swatchHex }}
                            />
                            <span className="truncate font-medium">{preset.labelTr}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {gtAutoSubTab === 'wheels' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-pixel text-[11px] text-amber-300">
                        JANT KOLEKSİYONU
                      </div>
                      <button
                        type="button"
                        onClick={() => setWheelTestSpin((prev) => !prev)}
                        className={`rounded-lg border px-3 py-1 font-pixel text-[10px] transition ${
                          wheelTestSpin
                            ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        JANT DÖNÜŞ TESTİ: {wheelTestSpin ? 'DÖNÜYOR' : 'DURDU'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {WHEEL_PRESETS.map((wheel) => {
                        const isSelected = car.visual.wheelStyleId === wheel.id;
                        return (
                          <button
                            key={wheel.id}
                            type="button"
                            onClick={() =>
                              onUpdateVisual({ wheelStyleId: wheel.id as WheelStyleId })
                            }
                            className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition ${
                              isSelected
                                ? 'border-amber-400 bg-slate-800 text-white shadow'
                                : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: wheel.rimHex,
                                  backgroundColor: '#111622',
                                }}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: wheel.accentHex }}
                                />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-pixel text-[11px]">
                                  {wheel.labelTr}
                                </div>
                                <div className="truncate text-[10px] text-slate-400">
                                  {wheel.subtitleTr}
                                </div>
                              </div>
                            </div>
                            {isSelected && (
                              <span className="shrink-0 font-pixel text-[9px] text-amber-300">
                                AKTİF
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {gtAutoSubTab === 'stance' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/65 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-pixel text-[10px] text-amber-300">
                          SÜSPANSİYON YÜKSEKLİĞİ
                        </span>
                        <span className="font-mono font-bold tabular-nums text-cyan-300">
                          {formattedMm}
                        </span>
                      </div>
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
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>BASIK (-40 mm)</span>
                        <span className="font-pixel text-emerald-300">
                          {getStanceLabelTr(car.visual.rideHeightPx)}
                        </span>
                        <span>YÜKSEK (+40 mm)</span>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/65 p-3">
                      <div className="font-pixel text-[10px] text-amber-300">
                        FREN KALİPERİ RENGİ
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {CALIPER_SWATCHES.map((swatch) => {
                          const isSelected =
                            car.visual.caliperColor.toLowerCase() ===
                            swatch.hex.toLowerCase();
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              onClick={() => onUpdateVisual({ caliperColor: swatch.hex })}
                              className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] transition ${
                                isSelected
                                  ? 'border-amber-400 bg-slate-800 text-white'
                                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              <span
                                className="h-3 w-3 shrink-0 rounded-full border border-white/30"
                                style={{ backgroundColor: swatch.hex }}
                              />
                              <span className="truncate">{swatch.labelTr}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* =================================================================== */}
        {/* RIGHT (~28%): TECHNICAL SPECIFICATIONS & LIVE CAR PREVIEW SIDEBAR   */}
        {/* =================================================================== */}
        <aside className="flex w-full shrink-0 flex-col justify-between gap-2 overflow-y-auto border-t border-slate-700/80 bg-[#12161f] p-2.5 text-slate-100 md:w-[300px] md:border-t-0 md:border-l lg:w-[330px] lg:p-3 landscape-sm:w-[254px] landscape-sm:gap-0.5 landscape-sm:border-t-0 landscape-sm:border-l landscape-sm:p-1">
          <div className="space-y-2.5 landscape-sm:space-y-0.5">
            {/* Compact Live Car Preview Window when inspecting Parts Grid */}
            {activeTab !== 'gt-auto' && (
              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-700/80 bg-[#090c12] shadow-inner landscape-sm:aspect-auto landscape-sm:h-[42px]">
                <StudioPreviewCanvas
                  car={car}
                  perf={currentPerf}
                  wheelSpinEnabled={false}
                  transitionDir={transitionDir}
                  entryTriggerId={entryTriggerId}
                  className="block h-full w-full object-contain"
                />
                <div className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-slate-300 landscape-sm:bottom-0.5 landscape-sm:left-1 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px]">
                  {DRIVETRAIN_LABELS_TR[car.drivetrain]}
                </div>
              </div>
            )}

            {/* Header: PP / Class Rating (Current -> Preview) + ECU Stage Pill */}
            <div className="rounded-lg border border-slate-800 bg-[#171c27] p-2.5 landscape-sm:px-1.5 landscape-sm:py-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase landscape-sm:text-[7.5px]">
                  PERFORMANS PUANI (PP)
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[9px] ${currentClassTheme.bgClass} ${currentClassTheme.borderClass}`}
                  >
                    {currentPerf.performanceClass} {currentPerf.performanceRating}
                  </span>
                  {isPreviewDiff &&
                    previewPerf.performanceRating !== currentPerf.performanceRating && (
                      <>
                        <span className="text-xs text-slate-400 landscape-sm:text-[9px]">→</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[9px] ${previewClassTheme.bgClass} ${previewClassTheme.borderClass}`}
                        >
                          {previewPerf.performanceClass} {previewPerf.performanceRating}
                        </span>
                      </>
                    )}
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-800/90 pt-1.5 text-[10px] landscape-sm:mt-0.5 landscape-sm:pt-0.5 landscape-sm:text-[8px]">
                <span className={`rounded border px-1.5 py-0.5 font-bold landscape-sm:px-1 landscape-sm:py-0 ${getDrivetrainPillClass(car.drivetrain)}`}>
                  {car.drivetrain}
                </span>
                <span className="font-mono text-slate-300">
                  ECU: <strong className="text-rose-300">{ecuSpec.labelTr}</strong>
                </span>
              </div>
            </div>

            {/* Live Technical Spec Comparison Rows */}
            <div className="rounded-lg border border-slate-800 bg-[#171c27] p-2.5 landscape-sm:px-1.5 landscape-sm:py-0.5">
              <div className="mb-1.5 border-b border-slate-800 pb-1 font-pixel text-[10px] tracking-wider text-slate-300 landscape-sm:hidden">
                TEKNİK VERİLER {isPreviewDiff ? '(ÖNİZLEME)' : ''}
              </div>
              <div className="space-y-1 text-[11px] tabular-nums landscape-sm:space-y-0 landscape-sm:text-[8px] landscape-sm:leading-[11px]">
                <SpecDeltaRow
                  label="MAKS. GÜÇ"
                  current={`${currentPerf.peakHorsepowerBg} BG`}
                  next={`${previewPerf.peakHorsepowerBg} BG`}
                  changed={
                    isPreviewDiff &&
                    previewPerf.peakHorsepowerBg !== currentPerf.peakHorsepowerBg
                  }
                  improved={previewPerf.peakHorsepowerBg > currentPerf.peakHorsepowerBg}
                />
                <SpecDeltaRow
                  label="MAKS. TORK"
                  current={`${currentPerf.peakTorqueNm} Nm`}
                  next={`${previewPerf.peakTorqueNm} Nm`}
                  changed={
                    isPreviewDiff && previewPerf.peakTorqueNm !== currentPerf.peakTorqueNm
                  }
                  improved={previewPerf.peakTorqueNm > currentPerf.peakTorqueNm}
                />
                <SpecDeltaRow
                  label="AĞIRLIK"
                  current={`${currentPerf.totalWeightKg} kg`}
                  next={`${previewPerf.totalWeightKg} kg`}
                  changed={
                    isPreviewDiff &&
                    previewPerf.totalWeightKg !== currentPerf.totalWeightKg
                  }
                  improved={previewPerf.totalWeightKg < currentPerf.totalWeightKg}
                />
                <SpecDeltaRow
                  label="TURBO BASINCI"
                  current={
                    currentPerf.maxBoostPsi > 0
                      ? `${currentPerf.maxBoostPsi} PSI`
                      : 'Atmosferik'
                  }
                  next={
                    previewPerf.maxBoostPsi > 0
                      ? `${previewPerf.maxBoostPsi} PSI`
                      : 'Atmosferik'
                  }
                  changed={
                    isPreviewDiff &&
                    previewPerf.maxBoostPsi !== currentPerf.maxBoostPsi
                  }
                  improved={previewPerf.maxBoostPsi > currentPerf.maxBoostPsi}
                />
                <SpecDeltaRow
                  label="LASTİK TUTUŞU"
                  current={`${currentPerf.tireGripMu.toFixed(2)} μ`}
                  next={`${previewPerf.tireGripMu.toFixed(2)} μ`}
                  changed={
                    isPreviewDiff &&
                    previewPerf.tireGripMu.toFixed(2) !==
                      currentPerf.tireGripMu.toFixed(2)
                  }
                  improved={previewPerf.tireGripMu > currentPerf.tireGripMu}
                />
                <SpecDeltaRow
                  label="DEVİR LİMİTİ"
                  current={`${currentPerf.effectiveEngine.redlineRpm} RPM`}
                  next={`${previewPerf.effectiveEngine.redlineRpm} RPM`}
                  changed={
                    isPreviewDiff &&
                    previewPerf.effectiveEngine.redlineRpm !==
                      currentPerf.effectiveEngine.redlineRpm
                  }
                  improved={
                    previewPerf.effectiveEngine.redlineRpm >
                    currentPerf.effectiveEngine.redlineRpm
                  }
                />
                <SpecDeltaRow
                  label="VİTES GEÇİŞİ"
                  current={`${currentPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs} ms`}
                  next={`${previewPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs} ms`}
                  changed={
                    isPreviewDiff &&
                    (previewPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs) !==
                      (currentPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs)
                  }
                  improved={
                    (previewPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs) <
                    (currentPerf.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs)
                  }
                />
                <SpecDeltaRow
                  label="NİTRO (NOS)"
                  current={
                    currentPerf.nosBonusHp > 0
                      ? `+${currentPerf.nosBonusHp} BG`
                      : 'Yok'
                  }
                  next={
                    previewPerf.nosBonusHp > 0
                      ? `+${previewPerf.nosBonusHp} BG`
                      : 'Yok'
                  }
                  changed={
                    isPreviewDiff && previewPerf.nosBonusHp !== currentPerf.nosBonusHp
                  }
                  improved={previewPerf.nosBonusHp > currentPerf.nosBonusHp}
                />
              </div>
            </div>
          </div>

          {/* Bottom Focused Part Description & Buy/Equip/Refurbish Action CTA */}
          {activeTab === 'used-parts' && previewPart && previewUsedListing ? (
            <div className="space-y-2 rounded-lg border border-amber-500/45 bg-[#171c27] p-2.5 landscape-sm:space-y-1 landscape-sm:p-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-pixel text-[11px] text-white landscape-sm:text-[9.5px]">
                    {previewPart.nameTr}
                  </div>
                  <div className="mt-0.5 text-[10px] leading-snug text-slate-400 landscape-sm:hidden">
                    {previewPart.descriptionTr}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-xs font-bold text-amber-300 landscape-sm:text-[10px]">
                    {previewUsedListing.price.toLocaleString('tr-TR')} $
                  </div>
                  <div className="font-mono text-[9px] text-slate-500 line-through landscape-sm:text-[8px]">
                    {previewPart.price.toLocaleString('tr-TR')} $
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 rounded border border-amber-500/30 bg-amber-950/30 px-2 py-1 text-[10px] landscape-sm:px-1.5 landscape-sm:py-0.5 landscape-sm:text-[8.5px]">
                <span className="font-semibold text-amber-200">
                  Kondisyon: %{previewUsedListing.conditionPct} ({previewUsedListing.conditionLabelTr})
                </span>
                <span className="font-mono text-emerald-300">
                  %{Math.round(conditionPctToEfficiency(previewUsedListing.conditionPct) * 100)} Verim
                </span>
              </div>

              {(() => {
                const isOwned = car.ownedPartIds.includes(previewPart.id);
                const canAffordUsed = cash >= previewUsedListing.price;
                const ownedCond = isOwned ? car.partConditions?.[previewPart.id] ?? 100 : 100;
                const refurbCost =
                  isOwned && ownedCond < 100
                    ? computePartRefurbishCost(previewPart, ownedCond)
                    : 0;

                if (isOwned) {
                  return (
                    <div className="space-y-1.5 landscape-sm:space-y-1">
                      <button
                        type="button"
                        disabled
                        className="w-full cursor-not-allowed rounded-lg border border-sky-500/40 bg-sky-950/40 py-2 font-pixel text-[10px] font-bold tracking-wider text-sky-300 landscape-sm:py-1 landscape-sm:text-[9px]"
                      >
                        BU PARÇAYA ZATEN SAHİPSİN
                      </button>
                      {ownedCond < 100 && refurbCost > 0 && (
                        <button
                          type="button"
                          disabled={cash < refurbCost}
                          onClick={() => onRefurbishPart(previewPart)}
                          className={`w-full rounded-lg border py-1.5 font-pixel text-[10px] font-bold tracking-wider transition landscape-sm:py-1 landscape-sm:text-[9px] ${
                            cash >= refurbCost
                              ? 'border-amber-400 bg-amber-400 text-slate-950 hover:bg-amber-300'
                              : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                          }`}
                        >
                          REVİZYON YAP (%100 • {refurbCost.toLocaleString('tr-TR')} $)
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    type="button"
                    disabled={!canAffordUsed}
                    onClick={() => onBuyUsedPart(previewUsedListing)}
                    className={`w-full rounded-lg border py-2 font-pixel text-[11px] font-bold tracking-wider transition landscape-sm:py-1.5 landscape-sm:text-[9.5px] ${
                      canAffordUsed
                        ? 'border-amber-400 bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 shadow-lg shadow-amber-900/30 hover:from-amber-400 hover:to-amber-300'
                        : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                    }`}
                  >
                    {canAffordUsed
                      ? `2. EL SATIN AL & TAK (${previewUsedListing.price.toLocaleString('tr-TR')} $)`
                      : `YETERSİZ BAKİYE (${previewUsedListing.price.toLocaleString('tr-TR')} $)`}
                  </button>
                );
              })()}
            </div>
          ) : activeTab === 'used-parts' ? (
            <div className="rounded-lg border border-slate-800 bg-[#171c27] p-2.5 text-[11px] text-slate-300 landscape-sm:p-1.5 landscape-sm:text-[9.5px]">
              <div className="font-pixel text-[10px] text-amber-300">2. EL PARÇA PAZARI</div>
              <p className="mt-1 text-[10px] leading-snug text-slate-400">
                Şu an aktif çıkma parça ilanı kalmadı. Soldaki Listeyi Yenile butonunu kullanabilir
                veya yarış tamamlayarak yeni ilanlar açabilirsin.
              </p>
            </div>
          ) : previewPart ? (
            <div className="space-y-2 rounded-lg border border-slate-700/80 bg-[#171c27] p-2.5 landscape-sm:space-y-0.5 landscape-sm:p-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-pixel text-[11px] text-white landscape-sm:text-[9px]">
                    {previewPart.nameTr}
                  </div>
                  <div className="mt-0.5 text-[10px] leading-snug text-slate-400 landscape-sm:hidden">
                    {previewPart.descriptionTr}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-amber-300 landscape-sm:text-[9.5px]">
                  {previewPart.price === 0
                    ? 'ÜCRETSİZ'
                    : `${previewPart.price.toLocaleString('tr-TR')} $`}
                </span>
              </div>

              {(() => {
                const equippedId =
                  car.equippedPartIds[previewPart.category] ??
                  STOCK_EQUIPPED_PART_IDS[previewPart.category];
                const isEquipped = equippedId === previewPart.id;
                const isOwned =
                  previewPart.price === 0 || car.ownedPartIds.includes(previewPart.id);
                const partCondition = isOwned ? car.partConditions?.[previewPart.id] ?? 100 : 100;
                const isWorn = isOwned && partCondition < 100;
                const refurbCost = isWorn
                  ? computePartRefurbishCost(previewPart, partCondition)
                  : 0;
                const canAfford = cash >= previewPart.price;
                const stockId = STOCK_EQUIPPED_PART_IDS[previewPart.category];

                return (
                  <div className="space-y-1.5 landscape-sm:space-y-0.5">
                    {isWorn && (
                      <div className="flex items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-950/35 px-2 py-1 text-[10px] landscape-sm:px-1.5 landscape-sm:py-0.5 landscape-sm:text-[8.5px]">
                        <span className="font-semibold text-amber-200">
                          2. El Kondisyon: %{partCondition}
                        </span>
                        <span className="font-mono text-amber-300">
                          %{Math.round(conditionPctToEfficiency(partCondition) * 100)} Verim
                        </span>
                      </div>
                    )}

                    {isEquipped ? (
                      <button
                        type="button"
                        disabled={previewPart.id === stockId}
                        onClick={() => handlePrimaryPartAction(previewPart)}
                        className={`w-full rounded-lg border py-2 font-pixel text-[11px] font-bold tracking-wider transition landscape-sm:py-1 landscape-sm:text-[9px] ${
                          previewPart.id === stockId
                            ? 'cursor-default border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                            : 'border-slate-600 bg-slate-800 text-slate-200 hover:border-rose-400 hover:text-rose-200'
                        }`}
                      >
                        {previewPart.id === stockId
                          ? 'TAKILI (STOK)'
                          : 'PARÇAYI ÇIKAR (STOK)'}
                      </button>
                    ) : isOwned ? (
                      <button
                        type="button"
                        onClick={() => handlePrimaryPartAction(previewPart)}
                        className="w-full rounded-lg border border-sky-400 bg-sky-500/25 py-2 font-pixel text-[11px] font-bold tracking-wider text-sky-200 transition hover:bg-sky-400 hover:text-slate-950 landscape-sm:py-1 landscape-sm:text-[9px]"
                      >
                        ARACA TAK
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handlePrimaryPartAction(previewPart)}
                        className={`w-full rounded-lg border py-2 font-pixel text-[11px] font-bold tracking-wider transition landscape-sm:py-1 landscape-sm:text-[9px] ${
                          canAfford
                            ? 'border-red-400 bg-gradient-to-r from-[#dc2626] to-[#b91c1c] text-white shadow-lg shadow-red-900/40 hover:from-[#ef4444] hover:to-[#dc2626]'
                            : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                        }`}
                      >
                        {canAfford
                          ? `SATIN AL & TAK (${previewPart.price.toLocaleString('tr-TR')} $)`
                          : `YETERSİZ BAKİYE (${previewPart.price.toLocaleString('tr-TR')} $)`}
                      </button>
                    )}

                    {isWorn && refurbCost > 0 && (
                      <button
                        type="button"
                        disabled={cash < refurbCost}
                        onClick={() => onRefurbishPart(previewPart)}
                        className={`w-full rounded-lg border py-1.5 font-pixel text-[10px] font-bold tracking-wider transition landscape-sm:py-0.5 landscape-sm:text-[8.5px] ${
                          cash >= refurbCost
                            ? 'border-amber-400 bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                        }`}
                      >
                        REVİZYON YAP (%100 • {refurbCost.toLocaleString('tr-TR')} $)
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-[#171c27] p-2.5 text-[11px] text-slate-300 landscape-sm:p-1.5 landscape-sm:text-[9.5px]">
              <div className="font-pixel text-[10px] text-amber-300">GT AUTO MODU</div>
              <p className="mt-1 text-[10px] leading-snug text-slate-400">
                Soldaki sekmelerden boya, jant modelleri, fren kaliperi rengi, süspansiyon
                yüksekliği veya özel piksel kaplama uygulayabilirsin.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

interface SpecDeltaRowProps {
  label: string;
  current: string;
  next: string;
  changed: boolean;
  improved: boolean;
}

function SpecDeltaRow({
  label,
  current,
  next,
  changed,
  improved,
}: SpecDeltaRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-800/60 pb-0.5 last:border-b-0 last:pb-0 landscape-sm:gap-1 landscape-sm:border-b-0 landscape-sm:pb-0 landscape-sm:leading-[10px]">
      <span className="text-[10px] font-medium text-slate-400 landscape-sm:text-[7.5px]">{label}</span>
      <div className="flex items-center gap-1.5 font-mono text-[11px] landscape-sm:gap-1 landscape-sm:text-[8px]">
        <span className={changed ? 'text-slate-400' : 'font-semibold text-slate-100'}>
          {current}
        </span>
        {changed && (
          <>
            <span className="text-slate-500">→</span>
            <span
              className={`font-bold ${improved ? 'text-emerald-400' : 'text-rose-400'}`}
            >
              {next}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
