import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  calculateCarResaleValue,
  DEALERSHIP_BRANDS,
  DEALERSHIP_CARS,
  inferCarBrand,
  USED_MARKET_MANUAL_REFRESH_COST,
} from '../data/dealershipCars';
import { STOCK_EQUIPPED_PART_IDS } from '../data/partsCatalog';
import { PAINT_PRESET_MAP } from '../data/starterData';
import { GameLoop } from '../engine/GameLoop';
import {
  computeCarPerformance,
  getClassBadgeTheme,
} from '../engine/PerformanceCalculator';
import {
  DealershipSceneRenderer,
  SHOWROOM_HEIGHT,
  SHOWROOM_WIDTH,
} from '../graphics/DealershipSceneRenderer';
import { PixelArtCarRenderer } from '../graphics/PixelArtCarRenderer';
import {
  type Car,
  type CarBrand,
  type CarVisualUpgrades,
  type DealershipCarListing,
  type DealershipRegion,
  type DrivetrainType,
  type PaintColorId,
  type UsedCarListing,
  type UsedMarketState,
} from '../types/game';

type DealershipTabId = 'new' | 'used' | 'sell';
type BrandFilterId = 'ALL' | CarBrand;

interface DealershipScreenProps {
  cash: number;
  activeCar: Car;
  garageCars: Car[];
  usedMarket: UsedMarketState;
  onBuyNewCar: (
    listing: DealershipCarListing,
    paintColorId: PaintColorId,
    tradeInCarId?: string
  ) => void;
  onBuyUsedCar: (listing: UsedCarListing, tradeInCarId?: string) => void;
  onRefreshUsedMarket: () => void;
  onSellCar: (carId: string) => void;
  onSelectCarAndGoGarage: (carId: string) => void;
  onReturnGarage: () => void;
}

let sharedThumbRenderer: PixelArtCarRenderer | null = null;
function getThumbRenderer(): PixelArtCarRenderer {
  if (!sharedThumbRenderer) {
    sharedThumbRenderer = new PixelArtCarRenderer();
  }
  return sharedThumbRenderer;
}

function getDrivetrainBadgeStyle(dt: DrivetrainType): string {
  if (dt === 'AWD') return 'border-cyan-500/60 bg-cyan-950/60 text-cyan-300';
  if (dt === 'RWD') return 'border-amber-500/60 bg-amber-950/55 text-amber-300';
  return 'border-emerald-500/60 bg-emerald-950/55 text-emerald-300';
}

function computeLaunchGripScore(car: Car, tireGripMu: number): number {
  const dtBonus = car.drivetrain === 'AWD' ? 30 : car.drivetrain === 'RWD' ? 14 : 4;
  return Math.max(15, Math.min(100, Math.round(tireGripMu * 42 + dtBonus)));
}

function countInstalledUpgrades(car: Car): number {
  let count = 0;
  for (const [category, partId] of Object.entries(car.equippedPartIds)) {
    const stockId =
      STOCK_EQUIPPED_PART_IDS[category as keyof typeof STOCK_EQUIPPED_PART_IDS];
    if (partId && partId !== stockId) count++;
  }
  return count;
}

function inferRegionFromBrand(brand: CarBrand): DealershipRegion {
  if (
    brand === 'HONDA' ||
    brand === 'NISSAN' ||
    brand === 'TOYOTA' ||
    brand === 'MAZDA' ||
    brand === 'MITSUBISHI'
  ) {
    return 'JDM';
  }
  if (brand === 'DODGE') return 'US';
  return 'EU';
}

function formatDelta(
  val: number,
  unit: string,
  invertGood = false
): { text: string; colorClass: string } {
  if (val === 0) {
    return { text: `0 ${unit}`, colorClass: 'text-slate-400' };
  }
  const positive = val > 0;
  const isGood = invertGood ? !positive : positive;
  return {
    text: `${positive ? '+' : ''}${val.toLocaleString('tr-TR')} ${unit}`,
    colorClass: isGood ? 'text-emerald-400' : 'text-rose-400',
  };
}

export function DealershipScreen({
  cash,
  activeCar,
  garageCars,
  usedMarket,
  onBuyNewCar,
  onBuyUsedCar,
  onRefreshUsedMarket,
  onSellCar,
  onSelectCarAndGoGarage,
  onReturnGarage,
}: DealershipScreenProps) {
  const [activeTab, setActiveTab] = useState<DealershipTabId>('new');
  const [brandFilter, setBrandFilter] = useState<BrandFilterId>('ALL');
  const [selectedNewId, setSelectedNewId] = useState<string>(DEALERSHIP_CARS[0].id);
  const [selectedUsedId, setSelectedUsedId] = useState<string>(
    usedMarket.listings[0]?.id ?? ''
  );
  const [selectedSellCarId, setSelectedSellCarId] = useState<string>(activeCar.id);
  const [paintSelection, setPaintSelection] = useState<{
    carId: string;
    paintId: PaintColorId;
  }>({
    carId: DEALERSHIP_CARS[0].id,
    paintId: DEALERSHIP_CARS[0].car.visual.paintColorId,
  });
  const [tradeInCarId, setTradeInCarId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [spriteVersion, setSpriteVersion] = useState(0);
  const [transitionDirection, setTransitionDirection] = useState<1 | -1>(1);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Re-render card thumbnails automatically as HD transparent PNG sprites finish preloading
  useEffect(() => {
    return PixelArtCarRenderer.onSpriteLoaded(() => {
      setSpriteVersion((v) => v + 1);
    });
  }, []);

  // Filtered New-Car listings by Manufacturer Brand
  const filteredNewListings = useMemo(() => {
    if (brandFilter === 'ALL') return DEALERSHIP_CARS;
    return DEALERSHIP_CARS.filter((item) => item.brand === brandFilter);
  }, [brandFilter]);

  const selectedNewListing = useMemo(() => {
    return (
      filteredNewListings.find((d) => d.id === selectedNewId) ??
      filteredNewListings[0] ??
      DEALERSHIP_CARS[0]
    );
  }, [filteredNewListings, selectedNewId]);

  const selectedUsedListing = useMemo(() => {
    return (
      usedMarket.listings.find((u) => u.id === selectedUsedId) ??
      usedMarket.listings[0] ??
      null
    );
  }, [usedMarket.listings, selectedUsedId]);

  const selectedSellCar = useMemo(() => {
    return (
      garageCars.find((c) => c.id === selectedSellCarId) ??
      garageCars[0] ??
      activeCar
    );
  }, [garageCars, selectedSellCarId, activeCar]);

  // Derive active factory paint immediately on car switch (zero 1-frame stale color flash)
  const selectedPaintId: PaintColorId =
    paintSelection.carId === selectedNewListing.id
      ? paintSelection.paintId
      : selectedNewListing.car.visual.paintColorId;

  // Clear invalid tradeInCarId if car was sold or removed
  useEffect(() => {
    if (tradeInCarId && !garageCars.some((c) => c.id === tradeInCarId)) {
      setTradeInCarId(null);
    }
  }, [garageCars, tradeInCarId]);

  // Auto-dismiss status notification toast after 3.5s
  useEffect(() => {
    if (!feedbackBanner) return;
    const t = window.setTimeout(() => setFeedbackBanner(null), 3500);
    return () => window.clearTimeout(t);
  }, [feedbackBanner]);

  // Active carousel items & selection id for unified navigation across all 3 tabs
  const activeCarouselIds = useMemo(() => {
    if (activeTab === 'new') return filteredNewListings.map((l) => l.id);
    if (activeTab === 'used') return usedMarket.listings.map((u) => u.id);
    return garageCars.map((g) => g.id);
  }, [activeTab, filteredNewListings, usedMarket.listings, garageCars]);

  const activeSelectedId =
    activeTab === 'new'
      ? selectedNewListing.id
      : activeTab === 'used'
        ? selectedUsedListing?.id ?? ''
        : selectedSellCar.id;

  const selectById = useCallback(
    (id: string) => {
      if (activeTab === 'new') setSelectedNewId(id);
      else if (activeTab === 'used') setSelectedUsedId(id);
      else setSelectedSellCarId(id);
    },
    [activeTab]
  );

  const handleSelectCarouselItem = useCallback(
    (nextId: string) => {
      if (nextId === activeSelectedId) return;
      const prevIdx = activeCarouselIds.indexOf(activeSelectedId);
      const nextIdx = activeCarouselIds.indexOf(nextId);
      if (prevIdx >= 0 && nextIdx >= 0 && nextIdx !== prevIdx) {
        setTransitionDirection(nextIdx < prevIdx ? -1 : 1);
      } else {
        setTransitionDirection(1);
      }
      selectById(nextId);
    },
    [activeCarouselIds, activeSelectedId, selectById]
  );

  const stepCarousel = useCallback(
    (dir: -1 | 1) => {
      if (activeCarouselIds.length <= 1) return;
      const idx = activeCarouselIds.indexOf(activeSelectedId);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + dir + activeCarouselIds.length) % activeCarouselIds.length;
      const nextId = activeCarouselIds[nextIdx];
      setTransitionDirection(dir);
      selectById(nextId);
    },
    [activeCarouselIds, activeSelectedId, selectById]
  );

  // Smoothly auto-center the active carousel card within the horizontal strip
  useEffect(() => {
    const container = carouselRef.current;
    const card = cardRefs.current[activeSelectedId];
    if (!container || !card) return;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const targetScrollLeft = Math.max(
      0,
      Math.min(
        maxScroll,
        card.offsetLeft - container.clientWidth / 2 + card.offsetWidth / 2
      )
    );
    container.scrollTo({
      left: targetScrollLeft,
      behavior: 'smooth',
    });
  }, [activeSelectedId, activeTab, brandFilter]);

  // Left / Right arrow keyboard navigation across the horizontal carousel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'SELECT' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCarousel(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepCarousel(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepCarousel]);

  const activeCarPerf = useMemo(() => computeCarPerformance(activeCar), [activeCar]);

  // Unified showcase vehicle state for full-screen turntable (Tabs 1, 2 & 3)
  const showcaseCar: Car | null =
    activeTab === 'new'
      ? selectedNewListing.car
      : activeTab === 'used'
        ? selectedUsedListing?.car ?? null
        : selectedSellCar;

  const showcasePerf = useMemo(
    () => (showcaseCar ? computeCarPerformance(showcaseCar) : null),
    [showcaseCar]
  );

  const showcaseBrand: CarBrand =
    activeTab === 'new'
      ? selectedNewListing.brand
      : activeTab === 'used' && selectedUsedListing
        ? selectedUsedListing.brand
        : showcaseCar
          ? showcaseCar.brand ?? inferCarBrand(showcaseCar.bodyStyle)
          : 'HONDA';

  const showcaseRegion: DealershipRegion =
    activeTab === 'new'
      ? selectedNewListing.region
      : activeTab === 'used' && selectedUsedListing
        ? selectedUsedListing.region
        : inferRegionFromBrand(showcaseBrand);

  const showcaseEngineSpec =
    activeTab === 'new'
      ? selectedNewListing.engineLayoutTr
      : activeTab === 'used' && selectedUsedListing
        ? selectedUsedListing.engineLayoutTr
        : showcaseCar?.engine.name ?? '';

  const showcaseConditionBadge =
    activeTab === 'new'
      ? 'SIFIR • 0 km'
      : activeTab === 'used' && selectedUsedListing
        ? selectedUsedListing.conditionId === 'project-shell'
          ? 'PROJE KASASI'
          : `${selectedUsedListing.mileageKm.toLocaleString('tr-TR')} km`
        : showcaseCar
          ? `${countInstalledUpgrades(showcaseCar)}/6 PARÇA`
          : '';

  // Trade-in appraisal (Tabs 1 & 2) + Resale appraisal (Tab 3)
  const tradeInCar = useMemo(
    () =>
      tradeInCarId ? garageCars.find((c) => c.id === tradeInCarId) ?? null : null,
    [garageCars, tradeInCarId]
  );
  const tradeInAppraisal = useMemo(
    () => (tradeInCar ? calculateCarResaleValue(tradeInCar) : null),
    [tradeInCar]
  );
  const tradeInCredit = tradeInAppraisal?.resaleValue ?? 0;

  const sellCarAppraisal = useMemo(
    () => calculateCarResaleValue(selectedSellCar),
    [selectedSellCar]
  );

  const isNewOwned = garageCars.some((c) => c.id === selectedNewListing.car.id);
  const rawPrice =
    activeTab === 'new'
      ? selectedNewListing.price
      : activeTab === 'used'
        ? selectedUsedListing?.price ?? 0
        : sellCarAppraisal.resaleValue;
  const netPayable = Math.max(0, rawPrice - tradeInCredit);
  const canAffordNet = cash >= netPayable;
  const isOnlyGarageCar = garageCars.length <= 1;
  const isSelectedSellCarTradeIn = tradeInCarId === selectedSellCar.id;

  const handleConfirmPurchase = () => {
    if (activeTab === 'new') {
      if (isNewOwned || !canAffordNet) return;
      onBuyNewCar(selectedNewListing, selectedPaintId, tradeInCar?.id);
      setFeedbackBanner(
        tradeInCar
          ? `${tradeInCar.name} takas edildi, ${selectedNewListing.car.name} garajına eklendi!`
          : `${selectedNewListing.car.name} garajına eklendi!`
      );
      setTradeInCarId(null);
    } else if (activeTab === 'used' && selectedUsedListing) {
      if (!canAffordNet) return;
      onBuyUsedCar(selectedUsedListing, tradeInCar?.id);
      setFeedbackBanner(
        tradeInCar
          ? `${tradeInCar.name} takas edildi, ${selectedUsedListing.car.name} garajına eklendi!`
          : `${selectedUsedListing.car.name} ikinci el pazarından alındı!`
      );
      setTradeInCarId(null);
    }
  };

  const handleSellSelectedCar = () => {
    if (isOnlyGarageCar) return;
    const target = selectedSellCar;
    const value = sellCarAppraisal.resaleValue;
    onSellCar(target.id);
    setFeedbackBanner(
      `${target.name} ${value.toLocaleString('tr-TR')} $ karşılığında satıldı.`
    );
  };

  const badgeTheme = showcasePerf
    ? getClassBadgeTheme(showcasePerf.performanceClass)
    : null;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1460px] flex-1 flex-col overflow-hidden p-1 landscape-sm:p-0.5 sm:p-2">
      {/* ================================================================= */}
      {/* GRAN TURISMO BRAND CENTRAL FULL-STAGE SHOWROOM CONTAINER          */}
      {/* ================================================================= */}
      <div className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0a0e17] shadow-[0_20px_60px_rgba(0,0,0,0.75)] sm:rounded-2xl">
        {/* --------------------------------------------------------------- */}
        {/* 1. TOP FROSTED-GLASS HEADER & MANUFACTURER EMBLEM STRIP         */}
        {/* --------------------------------------------------------------- */}
        <header className="relative z-20 flex shrink-0 flex-col gap-1.5 border-b border-slate-700/60 bg-slate-950/75 px-3 py-2 backdrop-blur-md landscape-sm:gap-1 landscape-sm:px-2 landscape-sm:py-1">
          {/* Centered Pill Tabs Row + Contextual Stock Controls */}
          <div className="relative flex flex-wrap items-center justify-center gap-2 landscape-sm:flex-nowrap landscape-sm:justify-between landscape-sm:gap-1.5">
            <button
              type="button"
              onClick={onReturnGarage}
              className="whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900/85 px-3.5 py-2 font-pixel text-[10px] tracking-wider text-slate-200 transition-all hover:border-amber-400/70 hover:text-amber-300 lg:absolute lg:left-0 landscape-sm:static landscape-sm:shrink-0 landscape-sm:px-2.5 landscape-sm:py-1 landscape-sm:text-[9px]"
            >
              &lt; GARAJ
            </button>
            <div className="flex flex-wrap items-center justify-center gap-2 landscape-sm:flex-nowrap landscape-sm:gap-1">
              {(
                [
                  { id: 'new', label: 'SIFIR ARAÇLAR' },
                  { id: 'used', label: 'İKİNCİ EL & PROJE PAZARI' },
                  { id: 'sell', label: `ARAÇ SAT & TAKAS (${garageCars.length})` },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`whitespace-nowrap rounded-full px-5 py-2 font-pixel text-[11px] tracking-wider transition-all duration-300 ease-out landscape-sm:px-2.5 landscape-sm:py-1 landscape-sm:text-[9px] ${
                      isActive
                        ? 'bg-gradient-to-r from-amber-500 to-amber-400 font-bold text-slate-950 shadow-lg shadow-amber-500/25'
                        : 'border border-slate-700/70 bg-slate-900/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab 2 Stock Countdown & Manual Refresh (right-aligned on desktop) */}
            {activeTab === 'used' && (
              <div className="flex flex-wrap items-center gap-2 lg:absolute lg:right-0 landscape-sm:static landscape-sm:shrink-0 landscape-sm:flex-nowrap landscape-sm:gap-1">
                <span className="whitespace-nowrap rounded-full border border-cyan-500/50 bg-cyan-950/60 px-3 py-1 font-mono text-[11px] text-cyan-300 landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px]">
                  <span className="landscape-sm:hidden">Yeni Stok: {usedMarket.racesUntilRefresh} Yarış Sonra</span>
                  <span className="hidden landscape-sm:inline">Stok: {usedMarket.racesUntilRefresh} Yarış</span>
                </span>
                <button
                  type="button"
                  disabled={cash < USED_MARKET_MANUAL_REFRESH_COST}
                  onClick={() => {
                    onRefreshUsedMarket();
                    setFeedbackBanner('İkinci el ve proje pazarı stoğu yenilendi!');
                  }}
                  className={`whitespace-nowrap rounded-full border px-3 py-1 font-pixel text-[10px] transition-all landscape-sm:px-2 landscape-sm:py-0.5 landscape-sm:text-[9px] ${
                    cash >= USED_MARKET_MANUAL_REFRESH_COST
                      ? 'border-amber-400/80 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      : 'cursor-not-allowed border-slate-800 bg-slate-900/70 text-slate-500'
                  }`}
                >
                  Stoğu Yenile ({USED_MARKET_MANUAL_REFRESH_COST} $)
                </button>
              </div>
            )}

            {/* Tab 3 Appraisal Note (right-aligned on desktop) */}
            {activeTab === 'sell' && (
              <span className="whitespace-nowrap rounded-full border border-slate-700/70 bg-slate-900/80 px-3 py-1 font-mono text-[10px] text-slate-300 lg:absolute lg:right-0 landscape-sm:hidden">
                Ekspertiz: %65 Baz + %50 Parçalar
              </span>
            )}
          </div>

          {/* Manufacturer Emblem Strip (visible on SIFIR ARAÇLAR) */}
          {activeTab === 'new' && (
            <div className="no-scrollbar flex items-center justify-start gap-1.5 overflow-x-auto px-0.5 py-1 xl:justify-center landscape-sm:gap-1 landscape-sm:py-0.5">
              <button
                type="button"
                onClick={() => setBrandFilter('ALL')}
                className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-1.5 transition-all duration-300 ease-out landscape-sm:flex-row landscape-sm:gap-1 landscape-sm:rounded-lg landscape-sm:px-2 landscape-sm:py-0.5 ${
                  brandFilter === 'ALL'
                    ? 'scale-[1.03] border-amber-400 bg-amber-500/15 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.24)] landscape-sm:scale-100'
                    : 'border-slate-800/90 bg-slate-900/65 text-slate-400 hover:border-slate-600 hover:text-slate-100'
                }`}
              >
                <BrandEmblemSvg brand="ALL" className="h-4 w-4 landscape-sm:h-3 landscape-sm:w-3" />
                <span className="font-pixel text-[9px] tracking-wider landscape-sm:text-[8.5px]">TÜMÜ</span>
              </button>

              {DEALERSHIP_BRANDS.map((brand) => {
                const isSelected = brandFilter === brand;
                return (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => setBrandFilter(brand)}
                    className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-1.5 transition-all duration-300 ease-out landscape-sm:flex-row landscape-sm:gap-1 landscape-sm:rounded-lg landscape-sm:px-2 landscape-sm:py-0.5 ${
                      isSelected
                        ? 'scale-[1.03] border-amber-400 bg-amber-500/15 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.24)] landscape-sm:scale-100'
                        : 'border-slate-800/90 bg-slate-900/65 text-slate-400 hover:border-slate-600 hover:text-slate-100'
                    }`}
                  >
                    <BrandEmblemSvg brand={brand} className="h-4 w-5 landscape-sm:h-3 landscape-sm:w-3.5" />
                    <span className="font-pixel text-[9px] tracking-wider landscape-sm:text-[8.5px]">{brand}</span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Floating Status Toast / Active Trade-In Pill */}
        {(feedbackBanner || (tradeInCar && activeTab !== 'sell')) && (
          <div className="pointer-events-none absolute top-[128px] left-5 z-30 flex flex-wrap items-center gap-2 landscape-sm:top-[64px] landscape-sm:left-2">
            {tradeInCar && activeTab !== 'sell' && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-cyan-400/70 bg-slate-950/90 px-3.5 py-1 text-xs text-cyan-200 shadow-lg backdrop-blur-md landscape-sm:px-2.5 landscape-sm:py-0.5 landscape-sm:text-[10px]">
                <span className="font-pixel text-[10px] landscape-sm:text-[9px]">
                  AKTİF TAKAS: {tradeInCar.name} (-{tradeInCredit.toLocaleString('tr-TR')} $)
                </span>
                <button
                  type="button"
                  onClick={() => setTradeInCarId(null)}
                  className="text-cyan-300 hover:text-white"
                >
                  ✕
                </button>
              </div>
            )}
            {feedbackBanner && (
              <div className="rounded-full border border-emerald-400/80 bg-emerald-950/90 px-4 py-1 font-pixel text-[11px] text-emerald-200 shadow-lg backdrop-blur-md landscape-sm:px-2.5 landscape-sm:py-0.5 landscape-sm:text-[9.5px]">
                {feedbackBanner}
              </div>
            )}
          </div>
        )}

        {/* --------------------------------------------------------------- */}
        {/* 2. FULL-SCREEN SHOWROOM STAGE + RIGHT FLOATING SPEC PANEL       */}
        {/* --------------------------------------------------------------- */}
        <div className="relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden landscape-sm:flex-row landscape-sm:overflow-hidden">
          {/* Unobstructed Full-Bleed 1280x720 HD Gran Turismo Showroom Canvas */}
          <div className="relative h-52 w-full shrink-0 overflow-hidden bg-[#060911] sm:h-64 lg:h-full lg:flex-1 landscape-sm:h-full landscape-sm:flex-1">
            {showcaseCar ? (
              <ShowroomViewportCanvas
                car={showcaseCar}
                paintOverrideId={activeTab === 'new' ? selectedPaintId : undefined}
                upgrades={
                  activeTab === 'sell' && showcasePerf
                    ? showcasePerf.visualUpgrades
                    : undefined
                }
                isUsedLot={activeTab === 'used'}
                transitionDirection={transitionDirection}
              />
            ) : (
              <div className="flex h-[420px] w-full flex-col items-center justify-center gap-3 p-6 text-center lg:h-full">
                <div className="font-pixel text-sm text-slate-200">
                  BU STOKTAKİ TÜM ARAÇLAR SATILDI
                </div>
                <p className="max-w-md text-xs text-slate-400">
                  Yeni ikinci el ve proje araçları için yarış yapabilir veya stoğu anında
                  yenileyebilirsin.
                </p>
                <button
                  type="button"
                  disabled={cash < USED_MARKET_MANUAL_REFRESH_COST}
                  onClick={onRefreshUsedMarket}
                  className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-2.5 font-pixel text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/25 disabled:opacity-40"
                >
                  Stoğu Yenile ({USED_MARKET_MANUAL_REFRESH_COST} $)
                </button>
              </div>
            )}
          </div>

          {/* Right Floating Frosted-Glass Spec, Paint & Purchase Panel */}
          {showcaseCar && showcasePerf && (
            <aside className="z-20 flex w-full flex-col gap-2.5 border-t border-slate-700/70 bg-slate-950/85 p-3 backdrop-blur-md lg:absolute lg:top-2.5 lg:right-3 lg:max-h-[calc(100%-1.25rem)] lg:w-[324px] lg:gap-1.5 lg:overflow-y-auto lg:rounded-2xl lg:border lg:bg-slate-950/80 lg:p-3 lg:shadow-2xl landscape-sm:static landscape-sm:h-full landscape-sm:w-[272px] landscape-sm:shrink-0 landscape-sm:justify-between landscape-sm:gap-0.5 landscape-sm:overflow-y-auto landscape-sm:rounded-none landscape-sm:border-t-0 landscape-sm:border-l landscape-sm:p-1">
              {/* Vehicle Header: Brand, Title, Engine Spec & Bold Amber Price */}
              <div
                key={showcaseCar.id}
                className="animate-fadeIn space-y-1.5 border-b border-slate-800/90 pb-2 lg:space-y-1 lg:pb-1.5 landscape-sm:space-y-0.5 landscape-sm:pb-0.5"
              >
                <div className="flex items-start justify-between gap-2 landscape-sm:gap-1">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-amber-400/90 landscape-sm:hidden">
                      <BrandEmblemSvg brand={showcaseBrand} className="h-3.5 w-3.5" />
                      <span>{showcaseBrand}</span>
                    </div>
                    <h2 className="truncate font-pixel text-base text-white landscape-sm:text-[11px] landscape-sm:leading-tight">
                      {showcaseCar.name}
                    </h2>
                    <div className="truncate font-mono text-[11px] text-cyan-300 landscape-sm:text-[9px] landscape-sm:leading-tight">
                      {showcaseEngineSpec}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {activeTab === 'new' && isNewOwned ? (
                      <span className="inline-block rounded-lg border border-emerald-500/60 bg-emerald-950/60 px-2 py-1 font-pixel text-[10px] text-emerald-300 landscape-sm:px-1.5 landscape-sm:py-0.5 landscape-sm:text-[8.5px]">
                        GARAJDA
                      </span>
                    ) : (
                      <div>
                        {activeTab === 'used' && selectedUsedListing && (
                          <div className="font-mono text-[10px] text-slate-500 line-through landscape-sm:text-[8px]">
                            {selectedUsedListing.originalPrice.toLocaleString('tr-TR')} $
                          </div>
                        )}
                        <div className="font-mono text-base font-extrabold text-amber-400 landscape-sm:text-[11px]">
                          {rawPrice.toLocaleString('tr-TR')} $
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4 Compact Top Status Badges: Class, Drivetrain, Condition, Region */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 landscape-sm:gap-1 landscape-sm:pt-0">
                  {badgeTheme && (
                    <span
                      className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[8px] ${badgeTheme.bgClass} ${badgeTheme.borderClass}`}
                    >
                      {showcasePerf.performanceClass} {showcasePerf.performanceRating}
                    </span>
                  )}
                  <span
                    className={`rounded-md border px-1.5 py-0.5 font-pixel text-[9px] landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[8px] ${getDrivetrainBadgeStyle(
                      showcaseCar.drivetrain
                    )}`}
                  >
                    {showcaseCar.drivetrain}
                  </span>
                  <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] text-slate-200 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[8px]">
                    {showcaseConditionBadge}
                  </span>
                  <span className="rounded-md border border-cyan-500/50 bg-cyan-950/60 px-1.5 py-0.5 font-pixel text-[9px] text-cyan-300 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[8px]">
                    {showcaseRegion}
                  </span>
                </div>
              </div>

              {/* 4 Horizontal Telemetry Progress Bars */}
              <div className="space-y-2 lg:space-y-1.5 landscape-sm:grid landscape-sm:grid-cols-2 landscape-sm:gap-x-2 landscape-sm:gap-y-0.5 landscape-sm:space-y-0">
                <TelemetryProgressRow
                  icon="power"
                  label="Güç"
                  valueText={`${showcasePerf.peakHorsepowerBg} BG`}
                  percent={Math.min(100, (showcasePerf.peakHorsepowerBg / 620) * 100)}
                  gradientClass="from-amber-600 via-amber-500 to-amber-300"
                />
                <TelemetryProgressRow
                  icon="torque"
                  label="Tork"
                  valueText={`${showcasePerf.peakTorqueNm} Nm`}
                  percent={Math.min(100, (showcasePerf.peakTorqueNm / 600) * 100)}
                  gradientClass="from-cyan-600 via-cyan-400 to-sky-300"
                />
                <TelemetryProgressRow
                  icon="weight"
                  label="Ağırlık"
                  valueText={`${showcasePerf.totalWeightKg.toLocaleString('tr-TR')} kg`}
                  percent={Math.max(
                    16,
                    Math.min(100, ((1950 - showcasePerf.totalWeightKg) / 1150) * 100)
                  )}
                  gradientClass="from-emerald-600 via-emerald-400 to-teal-300"
                />
                <TelemetryProgressRow
                  icon="grip"
                  label="Kalkış Tutuşu"
                  shortLabel="Tutuş"
                  valueText={`${computeLaunchGripScore(
                    showcaseCar,
                    showcasePerf.tireGripMu
                  )} / 100`}
                  percent={computeLaunchGripScore(showcaseCar, showcasePerf.tireGripMu)}
                  gradientClass="from-amber-500 via-cyan-400 to-cyan-300"
                />
              </div>

              {/* Compact AKTİF ARACINLA KIYASLA Delta Row (Tabs 1 & 2) OR Resale Appraisal (Tab 3) */}
              {activeTab !== 'sell' ? (
                <div className="rounded-xl border border-slate-800/90 bg-slate-900/70 px-2.5 py-2 landscape-sm:hidden">
                  <div className="mb-1.5 flex items-center justify-between text-[9px]">
                    <span className="font-pixel tracking-wider text-amber-400">
                      AKTİF ARACINLA KIYASLA
                    </span>
                    <span className="max-w-[130px] truncate font-mono text-slate-400">
                      {activeCar.name}
                    </span>
                  </div>
                  {(() => {
                    const hpDelta = formatDelta(
                      showcasePerf.peakHorsepowerBg - activeCarPerf.peakHorsepowerBg,
                      'BG'
                    );
                    const wtDelta = formatDelta(
                      showcasePerf.totalWeightKg - activeCarPerf.totalWeightKg,
                      'kg',
                      true
                    );
                    return (
                      <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                        <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-1.5 py-1 text-center">
                          <div className="text-[8px] text-slate-500">GÜÇ</div>
                          <div className={`font-bold ${hpDelta.colorClass}`}>
                            {hpDelta.text}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-1.5 py-1 text-center">
                          <div className="text-[8px] text-slate-500">AĞIRLIK</div>
                          <div className={`font-bold ${wtDelta.colorClass}`}>
                            {wtDelta.text}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-1.5 py-1 text-center">
                          <div className="text-[8px] text-slate-500">ÇEKİŞ</div>
                          <div className="font-bold text-cyan-300">
                            {activeCar.drivetrain}→{showcaseCar.drivetrain}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="space-y-1 rounded-xl border border-slate-800/90 bg-slate-900/70 px-3 py-2 font-mono text-[11px] landscape-sm:space-y-0.5 landscape-sm:px-2 landscape-sm:py-1 landscape-sm:text-[9.5px]">
                  <div className="flex justify-between text-slate-400">
                    <span>Baz Değer (%65):</span>
                    <span className="text-slate-200">
                      {Math.round(sellCarAppraisal.baseValue * 0.65).toLocaleString('tr-TR')} $
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Takılı Parçalar (%50):</span>
                    <span className="text-slate-200">
                      {Math.round(sellCarAppraisal.partsValue * 0.5).toLocaleString('tr-TR')} $
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-800 pt-1 font-bold text-amber-400 landscape-sm:pt-0.5">
                    <span>EKSPERTİZ DEĞERİ:</span>
                    <span>{sellCarAppraisal.resaleValue.toLocaleString('tr-TR')} $</span>
                  </div>
                </div>
              )}

              {/* 5 Circular Factory Paint Swatches (Tab 1) */}
              {activeTab === 'new' && (
                <div className="space-y-1.5 landscape-sm:flex landscape-sm:items-center landscape-sm:justify-between landscape-sm:gap-1.5 landscape-sm:space-y-0">
                  <div className="flex items-center justify-between text-[10px] landscape-sm:min-w-0">
                    <span className="font-pixel tracking-wider text-slate-400 landscape-sm:hidden">
                      FABRİKA BOYASI
                    </span>
                    <span className="truncate font-medium text-slate-200 landscape-sm:text-[9px]">
                      {PAINT_PRESET_MAP[selectedPaintId].labelTr}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 landscape-sm:shrink-0 landscape-sm:gap-1 landscape-sm:rounded-lg landscape-sm:px-1.5 landscape-sm:py-0.5">
                    {selectedNewListing.factoryPaints.map((paintId) => {
                      const preset = PAINT_PRESET_MAP[paintId];
                      const isSelected = selectedPaintId === paintId;
                      return (
                        <button
                          key={paintId}
                          type="button"
                          title={preset.labelTr}
                          onClick={() =>
                            setPaintSelection({
                              carId: selectedNewListing.id,
                              paintId,
                            })
                          }
                          className={`h-7 w-7 rounded-full border border-white/20 transition-all duration-200 ease-out landscape-sm:h-3.5 landscape-sm:w-3.5 ${
                            isSelected
                              ? 'scale-110 ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-950 landscape-sm:scale-105 landscape-sm:ring-offset-1'
                              : 'hover:scale-105 hover:border-white/60'
                          }`}
                          style={{ backgroundColor: preset.swatchHex }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Trade-In Selector & Wide Amber-Gold Action Button */}
              {activeTab !== 'sell' ? (
                <div className="space-y-2 pt-0.5 landscape-sm:space-y-0.5 landscape-sm:pt-0">
                  {!(activeTab === 'new' && isNewOwned) && (
                    <div className="flex items-center gap-2 landscape-sm:gap-1.5">
                      <label
                        htmlFor="gt-brand-tradein"
                        className="shrink-0 font-pixel text-[10px] text-slate-400 landscape-sm:text-[8.5px]"
                      >
                        TAKASLA:
                      </label>
                      <select
                        id="gt-brand-tradein"
                        value={tradeInCarId ?? ''}
                        onChange={(e) =>
                          setTradeInCarId(e.target.value ? e.target.value : null)
                        }
                        className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 outline-none focus:border-amber-400 landscape-sm:px-1.5 landscape-sm:py-0 landscape-sm:text-[9.5px]"
                      >
                        <option value="">Takas Yok</option>
                        {garageCars.map((gc) => {
                          const val = calculateCarResaleValue(gc).resaleValue;
                          return (
                            <option key={gc.id} value={gc.id}>
                              {gc.name} (-{val.toLocaleString('tr-TR')} $)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {activeTab === 'new' && isNewOwned ? (
                    <button
                      type="button"
                      onClick={() => onSelectCarAndGoGarage(selectedNewListing.car.id)}
                      className="w-full rounded-xl border border-cyan-400/80 bg-cyan-500/20 py-2.5 font-pixel text-xs font-bold tracking-wider text-cyan-200 transition-all hover:bg-cyan-500/30 landscape-sm:rounded-lg landscape-sm:py-1 landscape-sm:text-[9.5px]"
                    >
                      ARACI SEÇ VE GARAJA GİT →
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAffordNet}
                      onClick={handleConfirmPurchase}
                      className={`w-full rounded-xl py-2.5 font-pixel text-xs font-extrabold tracking-wider transition-all landscape-sm:rounded-lg landscape-sm:py-1 landscape-sm:text-[9.5px] ${
                        canAffordNet
                          ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 shadow-lg shadow-amber-500/25 hover:from-amber-400 hover:to-amber-300'
                          : 'cursor-not-allowed border border-slate-800 bg-slate-900/80 text-slate-500'
                      }`}
                    >
                      {tradeInCar
                        ? canAffordNet
                          ? `TAKASLA SATIN AL (${netPayable.toLocaleString('tr-TR')} $)`
                          : `YETERSİZ BAKİYE (${netPayable.toLocaleString('tr-TR')} $)`
                        : canAffordNet
                          ? `SATIN AL (${rawPrice.toLocaleString('tr-TR')} $)`
                          : `YETERSİZ BAKİYE (${rawPrice.toLocaleString('tr-TR')} $)`}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-0.5 landscape-sm:gap-1.5 landscape-sm:pt-0">
                  <button
                    type="button"
                    onClick={() => {
                      setTradeInCarId(isSelectedSellCarTradeIn ? null : selectedSellCar.id);
                      if (!isSelectedSellCarTradeIn) {
                        setActiveTab('new');
                      }
                    }}
                    className={`rounded-xl border py-2.5 font-pixel text-[11px] font-bold tracking-wider transition-all landscape-sm:rounded-lg landscape-sm:py-1.5 landscape-sm:text-[10px] ${
                      isSelectedSellCarTradeIn
                        ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                        : 'border-cyan-500/60 bg-slate-900/90 text-cyan-300 hover:border-cyan-400 hover:bg-cyan-950/60'
                    }`}
                  >
                    {isSelectedSellCarTradeIn ? 'TAKAS SEÇİLDİ' : 'TAKASLA →'}
                  </button>
                  <button
                    type="button"
                    disabled={isOnlyGarageCar}
                    onClick={handleSellSelectedCar}
                    title={
                      isOnlyGarageCar
                        ? 'Garajındaki son aracı satamazsın.'
                        : `${selectedSellCar.name} aracını ${sellCarAppraisal.resaleValue.toLocaleString('tr-TR')} $ karşılığında sat`
                    }
                    className={`rounded-xl py-2.5 font-pixel text-[11px] font-extrabold tracking-wider transition-all landscape-sm:rounded-lg landscape-sm:py-1.5 landscape-sm:text-[10px] ${
                      isOnlyGarageCar
                        ? 'cursor-not-allowed border border-slate-800 bg-slate-900/70 text-slate-500'
                        : 'bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 shadow-lg shadow-amber-500/25 hover:from-amber-400 hover:to-amber-300'
                    }`}
                  >
                    {isOnlyGarageCar ? 'SON ARAÇ' : 'ARACI SAT'}
                  </button>
                </div>
              )}
            </aside>
          )}
        </div>

        {/* --------------------------------------------------------------- */}
        {/* 3. BOTTOM FROSTED-GLASS HORIZONTAL CAR CAROUSEL (ALL 3 TABS)    */}
        {/* --------------------------------------------------------------- */}
        <footer className="relative z-20 shrink-0 border-t border-slate-700/60 bg-slate-950/85 px-12 py-1.5 backdrop-blur-md sm:px-14 sm:py-2 landscape-sm:px-9 landscape-sm:py-0.5">
          {/* Circular Left Navigation Button */}
          <button
            type="button"
            aria-label="Önceki Araç"
            disabled={activeCarouselIds.length <= 1}
            onClick={() => stepCarousel(-1)}
            className="absolute top-1/2 left-2.5 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-600/80 bg-slate-900/90 text-xl font-bold text-slate-200 shadow-lg transition-all hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 landscape-sm:left-1.5 landscape-sm:h-7 landscape-sm:w-7 landscape-sm:text-base"
          >
            ‹
          </button>

          {/* Horizontal Single-Row Compact Side-Profile Car Strip */}
          <div
            ref={carouselRef}
            className="scrollbar-none no-scrollbar relative flex items-stretch gap-3 overflow-x-auto scroll-smooth scroll-px-3 px-2 py-1.5 landscape-sm:gap-1.5 landscape-sm:px-2 landscape-sm:py-0.5"
          >
            {activeTab === 'new' &&
              filteredNewListings.map((listing) => {
                const isSelected = listing.id === selectedNewListing.id;
                const owned = garageCars.some((c) => c.id === listing.car.id);
                const perf = computeCarPerformance(listing.car);
                const theme = getClassBadgeTheme(perf.performanceClass);
                return (
                  <button
                    key={listing.id}
                    ref={(el) => {
                      cardRefs.current[listing.id] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectCarouselItem(listing.id)}
                    className={`flex w-44 shrink-0 flex-col justify-between gap-1.5 rounded-xl p-2.5 text-left transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 landscape-sm:w-36 landscape-sm:gap-0.5 landscape-sm:rounded-lg landscape-sm:p-1 ${
                      isSelected
                        ? 'scale-[1.03] border border-amber-400 bg-slate-900/95 ring-1 ring-amber-400/40 shadow-lg shadow-amber-500/20 landscape-sm:scale-100'
                        : 'border border-slate-800 bg-slate-950/75 hover:border-slate-600 hover:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400 landscape-sm:gap-1 landscape-sm:text-[8.5px]">
                        <BrandEmblemSvg brand={listing.brand} className="h-3.5 w-4 shrink-0 landscape-sm:h-2.5 landscape-sm:w-3" />
                        <span className="truncate">{listing.brand}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px] ${theme.bgClass} ${theme.borderClass}`}
                      >
                        {perf.performanceClass} {perf.performanceRating}
                      </span>
                    </div>

                    <div className="overflow-hidden rounded-lg bg-gradient-to-b from-slate-950/60 to-slate-900/40 py-0.5 landscape-sm:flex landscape-sm:h-[26px] landscape-sm:items-center landscape-sm:justify-center landscape-sm:py-0">
                      <CarThumbnailCanvas
                        car={listing.car}
                        paintOverrideId={isSelected ? selectedPaintId : undefined}
                        spriteVersion={spriteVersion}
                      />
                    </div>

                    <div>
                      <div className="truncate text-xs font-semibold text-slate-100 landscape-sm:text-[9.5px] landscape-sm:leading-tight">
                        {listing.car.name}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono landscape-sm:mt-0">
                        <span className="text-[11px] text-slate-400 landscape-sm:text-[8.5px]">
                          {perf.peakHorsepowerBg} BG
                        </span>
                        <span
                          className={`text-xs font-bold landscape-sm:text-[9px] ${
                            owned ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {owned
                            ? 'GARAJDA'
                            : `${listing.price.toLocaleString('tr-TR')} $`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

            {activeTab === 'used' &&
              usedMarket.listings.map((item) => {
                const isSelected = selectedUsedListing?.id === item.id;
                const isProject = item.conditionId === 'project-shell';
                const perf = computeCarPerformance(item.car);
                const theme = getClassBadgeTheme(perf.performanceClass);
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      cardRefs.current[item.id] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectCarouselItem(item.id)}
                    className={`flex w-44 shrink-0 flex-col justify-between gap-1.5 rounded-xl p-2.5 text-left transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 landscape-sm:w-36 landscape-sm:gap-0.5 landscape-sm:rounded-lg landscape-sm:p-1 ${
                      isSelected
                        ? 'scale-[1.03] border border-amber-400 bg-slate-900/95 ring-1 ring-amber-400/40 shadow-lg shadow-amber-500/20 landscape-sm:scale-100'
                        : 'border border-slate-800 bg-slate-950/75 hover:border-slate-600 hover:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400 landscape-sm:gap-1 landscape-sm:text-[8.5px]">
                        <BrandEmblemSvg brand={item.brand} className="h-3.5 w-4 shrink-0 landscape-sm:h-2.5 landscape-sm:w-3" />
                        <span className="truncate">{item.brand}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px] ${theme.bgClass} ${theme.borderClass}`}
                      >
                        {perf.performanceClass} {perf.performanceRating}
                      </span>
                    </div>

                    <div className="overflow-hidden rounded-lg bg-gradient-to-b from-slate-950/60 to-slate-900/40 py-0.5 landscape-sm:flex landscape-sm:h-[26px] landscape-sm:items-center landscape-sm:justify-center landscape-sm:py-0">
                      <CarThumbnailCanvas
                        car={item.car}
                        spriteVersion={spriteVersion}
                      />
                    </div>

                    <div>
                      <div className="truncate text-xs font-semibold text-slate-100 landscape-sm:text-[9.5px] landscape-sm:leading-tight">
                        {item.car.name}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono landscape-sm:mt-0">
                        <span className="text-[11px] text-slate-400 landscape-sm:text-[8.5px]">
                          {isProject
                            ? 'PROJE'
                            : `${Math.round(item.mileageKm / 1000)}k km`}
                        </span>
                        <span className="text-xs font-bold text-amber-400 landscape-sm:text-[9px]">
                          {item.price.toLocaleString('tr-TR')} $
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

            {activeTab === 'sell' &&
              garageCars.map((gc) => {
                const isSelected = gc.id === selectedSellCar.id;
                const brand = gc.brand ?? inferCarBrand(gc.bodyStyle);
                const perf = computeCarPerformance(gc);
                const appraisal = calculateCarResaleValue(gc);
                const theme = getClassBadgeTheme(perf.performanceClass);
                return (
                  <button
                    key={gc.id}
                    ref={(el) => {
                      cardRefs.current[gc.id] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectCarouselItem(gc.id)}
                    className={`flex w-44 shrink-0 flex-col justify-between gap-1.5 rounded-xl p-2.5 text-left transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 landscape-sm:w-36 landscape-sm:gap-0.5 landscape-sm:rounded-lg landscape-sm:p-1 ${
                      isSelected
                        ? 'scale-[1.03] border border-amber-400 bg-slate-900/95 ring-1 ring-amber-400/40 shadow-lg shadow-amber-500/20 landscape-sm:scale-100'
                        : 'border border-slate-800 bg-slate-950/75 hover:border-slate-600 hover:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400 landscape-sm:gap-1 landscape-sm:text-[8.5px]">
                        <BrandEmblemSvg brand={brand} className="h-3.5 w-4 shrink-0 landscape-sm:h-2.5 landscape-sm:w-3" />
                        <span className="truncate">{brand}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-slate-950 landscape-sm:px-1 landscape-sm:py-0 landscape-sm:text-[7.5px] ${theme.bgClass} ${theme.borderClass}`}
                      >
                        {perf.performanceClass} {perf.performanceRating}
                      </span>
                    </div>

                    <div className="overflow-hidden rounded-lg bg-gradient-to-b from-slate-950/60 to-slate-900/40 py-0.5 landscape-sm:flex landscape-sm:h-[26px] landscape-sm:items-center landscape-sm:justify-center landscape-sm:py-0">
                      <CarThumbnailCanvas
                        car={gc}
                        upgrades={perf.visualUpgrades}
                        spriteVersion={spriteVersion}
                      />
                    </div>

                    <div>
                      <div className="truncate text-xs font-semibold text-slate-100 landscape-sm:text-[9.5px] landscape-sm:leading-tight">
                        {gc.name}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono landscape-sm:mt-0">
                        <span className="text-[11px] text-slate-400 landscape-sm:text-[8.5px]">
                          {gc.id === activeCar.id ? 'AKTİF' : `${perf.peakHorsepowerBg} BG`}
                        </span>
                        <span className="text-xs font-bold text-amber-400 landscape-sm:text-[9px]">
                          {appraisal.resaleValue.toLocaleString('tr-TR')} $
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
          </div>

          {/* Circular Right Navigation Button */}
          <button
            type="button"
            aria-label="Sonraki Araç"
            disabled={activeCarouselIds.length <= 1}
            onClick={() => stepCarousel(1)}
            className="absolute top-1/2 right-2.5 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-600/80 bg-slate-900/90 text-xl font-bold text-slate-200 shadow-lg transition-all hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 landscape-sm:right-1.5 landscape-sm:h-7 landscape-sm:w-7 landscape-sm:text-base"
          >
            ›
          </button>
        </footer>
      </div>
    </div>
  );
}

// =========================================================================
// INLINE SVG TELEMETRY PROGRESS ROW
// =========================================================================

interface TelemetryProgressRowProps {
  icon: 'power' | 'torque' | 'weight' | 'grip';
  label: string;
  shortLabel?: string;
  valueText: string;
  percent: number;
  gradientClass: string;
}

function TelemetryProgressRow({
  icon,
  label,
  shortLabel,
  valueText,
  percent,
  gradientClass,
}: TelemetryProgressRowProps) {
  return (
    <div className="space-y-1 landscape-sm:space-y-0.5">
      <div className="flex items-center justify-between gap-1 text-[11px] landscape-sm:text-[9px]">
        <span className="flex items-center gap-1.5 whitespace-nowrap text-slate-300 landscape-sm:gap-1">
          <TelemetryIcon kind={icon} />
          {shortLabel ? (
            <>
              <span className="landscape-sm:hidden">{label}</span>
              <span className="hidden landscape-sm:inline">{shortLabel}</span>
            </>
          ) : (
            label
          )}
        </span>
        <span className="whitespace-nowrap font-mono font-bold text-slate-100">{valueText}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-slate-800 landscape-sm:h-1">
        <div
          className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ease-out ${gradientClass}`}
          style={{ width: `${Math.max(5, Math.min(100, Math.round(percent)))}%` }}
        />
      </div>
    </div>
  );
}

function TelemetryIcon({ kind }: { kind: 'power' | 'torque' | 'weight' | 'grip' }) {
  if (kind === 'power') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-amber-400 landscape-sm:h-2.5 landscape-sm:w-2.5" fill="currentColor">
        <path d="M9.5 1.5L3.5 9h4l-1 5.5 6-7.5h-4l1-5.5z" />
      </svg>
    );
  }
  if (kind === 'torque') {
    return (
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 text-cyan-400 landscape-sm:h-2.5 landscape-sm:w-2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <path d="M12.5 5.5a5 5 0 1 0 1 3.5" strokeLinecap="round" />
        <path d="M10.5 3.5h2.5v2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'weight') {
    return (
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 text-emerald-400 landscape-sm:h-2.5 landscape-sm:w-2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M3 13l1.5-7h7L13 13H3z" strokeLinejoin="round" />
        <path d="M6 6a2 2 0 1 1 4 0" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 text-amber-300 landscape-sm:h-2.5 landscape-sm:w-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2" />
      <path d="M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3" />
    </svg>
  );
}

// =========================================================================
// CRISP INLINE SVG AUTOMOTIVE MANUFACTURER EMBLEMS
// =========================================================================

function BrandEmblemSvg({
  brand,
  className = 'h-4 w-4',
}: {
  brand: BrandFilterId;
  className?: string;
}) {
  switch (brand) {
    case 'ALL':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="currentColor">
          <rect x="2" y="2" width="6.5" height="6.5" rx="1.2" />
          <rect x="11.5" y="2" width="6.5" height="6.5" rx="1.2" />
          <rect x="2" y="11.5" width="6.5" height="6.5" rx="1.2" />
          <rect x="11.5" y="11.5" width="6.5" height="6.5" rx="1.2" />
        </svg>
      );
    case 'HONDA':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <rect x="2" y="2" width="20" height="16" rx="4" />
          <path d="M7.5 5.5v9M16.5 5.5v9M7.5 10.5h9" strokeLinecap="round" />
        </svg>
      );
    case 'NISSAN':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          {/* Classic Nissan split circle + wide horizontal nameplate bar */}
          <path d="M5.5 7.2a7 7 0 0 1 13 0" strokeLinecap="round" />
          <path d="M18.5 12.8a7 7 0 0 1-13 0" strokeLinecap="round" />
          <rect
            x="2"
            y="7.4"
            width="20"
            height="5.2"
            rx="1.2"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.4"
          />
          <path d="M5.5 10h13" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'TOYOTA':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <ellipse cx="12" cy="10" rx="9.5" ry="7" />
          <ellipse cx="12" cy="10" rx="2.6" ry="6.4" />
          <ellipse cx="12" cy="7.5" rx="6.2" ry="2.2" />
        </svg>
      );
    case 'MAZDA':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <ellipse cx="12" cy="10" rx="9.5" ry="7" />
          <path d="M4.5 7.5L12 13.5l7.5-6" strokeLinejoin="round" />
        </svg>
      );
    case 'MITSUBISHI':
      return (
        <svg viewBox="0 0 24 20" className={className} fill="currentColor">
          <polygon points="12,1.5 15,7.5 12,11 9,7.5" />
          <polygon points="12,11 18.5,11 21,16.5 14.5,16.5" />
          <polygon points="12,11 5.5,11 3,16.5 9.5,16.5" />
        </svg>
      );
    case 'BMW':
      return (
        <svg
          viewBox="0 0 20 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="10" cy="10" r="8" />
          <path d="M10 2v16M2 10h16" />
          <path d="M10 4a6 6 0 0 1 6 6h-6V4z" fill="currentColor" stroke="none" />
          <path d="M10 16a6 6 0 0 1-6-6h6v6z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'PORSCHE':
      return (
        <svg
          viewBox="0 0 20 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M4 2.5h12v7.5c0 4.2-6 7.5-6 7.5s-6-3.3-6-7.5V2.5z" />
          <path d="M4 9.5h12M10 2.5v14.5" strokeWidth="1.2" />
        </svg>
      );
    case 'DODGE':
      return (
        <svg viewBox="0 0 24 20" className={className} fill="currentColor">
          <polygon points="6,17 11,3 14.5,3 9.5,17" />
          <polygon points="12.5,17 17.5,3 21,3 16,17" />
        </svg>
      );
    case 'FORD':
      return (
        <svg
          viewBox="0 0 26 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <ellipse cx="13" cy="10" rx="11" ry="6.5" />
          <path d="M9.5 13V7h6M9.5 10h4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'FIAT':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <rect x="3" y="2.5" width="18" height="15" rx="3" />
          <path d="M7.5 14l2-8M11.5 14l2-8M15.5 14l2-8" strokeLinecap="round" />
        </svg>
      );
    case 'OPEL':
      return (
        <svg
          viewBox="0 0 24 20"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          {/* Classic Opel Blitz ring + sharp Z-lightning bolt */}
          <circle cx="12" cy="10" r="6.8" />
          <path
            d="M1.8 11.4L10.8 7.6L9.4 10.6L22.2 8.6L13.2 12.4L14.6 9.4Z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
  }
}

// =========================================================================
// HD CAROUSEL THUMBNAIL & FULL-BLEED 1280x720 SHOWROOM VIEWPORT CANVASES
// =========================================================================

interface CarThumbnailCanvasProps {
  car: Car;
  paintOverrideId?: PaintColorId;
  upgrades?: CarVisualUpgrades;
  spriteVersion: number;
}

function CarThumbnailCanvas({
  car,
  paintOverrideId,
  upgrades,
  spriteVersion,
}: CarThumbnailCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 360;
    const H = 122;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#182030';
    ctx.fillRect(0, 107, W, 1.5);

    const renderer = getThumbRenderer();
    const scale = 0.355;
    const destX = Math.round((W - PixelArtCarRenderer.SPRITE_WIDTH * scale) / 2);
    const destY = Math.round(108 - PixelArtCarRenderer.GROUND_Y * scale);

    renderer.renderTo(
      ctx,
      destX,
      destY,
      {
        visual: {
          ...car.visual,
          paintColorId: paintOverrideId ?? car.visual.paintColorId,
          headlightsOn: false,
        },
        bodyStyle: car.bodyStyle,
        upgrades,
        liveryPixels: car.liveryPixels,
        wheelAngleRad: 0.25,
        elapsedSec: 0,
      },
      scale
    );
  }, [car, paintOverrideId, upgrades, spriteVersion]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={122}
      className="pixel-canvas mx-auto block aspect-[360/122] w-full landscape-sm:h-full landscape-sm:w-auto"
    />
  );
}

interface ShowroomViewportCanvasProps {
  car: Car;
  paintOverrideId?: PaintColorId;
  upgrades?: CarVisualUpgrades;
  isUsedLot: boolean;
  transitionDirection: 1 | -1;
}

function ShowroomViewportCanvas({
  car,
  paintOverrideId,
  upgrades,
  isUsedLot,
  transitionDirection,
}: ShowroomViewportCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    car,
    paintOverrideId,
    upgrades,
    isUsedLot,
    transitionDirection,
  });

  useEffect(() => {
    stateRef.current = {
      car,
      paintOverrideId,
      upgrades,
      isUsedLot,
      transitionDirection,
    };
  }, [car, paintOverrideId, upgrades, isUsedLot, transitionDirection]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const renderer = new DealershipSceneRenderer();
    const loop = new GameLoop({
      onUpdate: () => {
        // Spotlight, turntable rim pulse, and car slide/crossfade animated via elapsedSec
      },
      onRender: (_alpha, elapsedSec) => {
        const st = stateRef.current;
        renderer.render(ctx, {
          car: st.car,
          paintOverrideId: st.paintOverrideId,
          upgrades: st.upgrades,
          isUsedLot: st.isUsedLot,
          transitionDirection: st.transitionDirection,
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
      width={SHOWROOM_WIDTH}
      height={SHOWROOM_HEIGHT}
      className="pixel-canvas block h-full w-full object-cover landscape-sm:object-[35%_72%]"
    />
  );
}
