import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/SoundEngine';
import { ControlsHelpModal } from './components/ControlsHelpModal';
import { DealershipScreen } from './components/DealershipScreen';
import { GarageScreen } from './components/GarageScreen';
import { HighwayScreen } from './components/HighwayScreen';
import { RaceScreen } from './components/RaceScreen';
import { RecordsModal } from './components/RecordsModal';
import { TuningAndDynoScreen } from './components/TuningAndDynoScreen';
import { CAREER_BOSSES, cloneCarForGarage } from './data/careerBosses';
import { getEcuTuneSpec } from './data/ecuTunes';
import {
  calculateCarResaleValue,
  createInitialUsedMarketState,
  DEALERSHIP_CARS,
  generateUsedCarPool,
  USED_MARKET_MANUAL_REFRESH_COST,
  USED_MARKET_REFRESH_RACES,
} from './data/dealershipCars';
import {
  computePartRefurbishCost,
  createInitialUsedPartsMarketState,
  generateUsedPartsPool,
  USED_PARTS_MANUAL_REFRESH_COST,
  USED_PARTS_REFRESH_RACES,
} from './data/usedPartsMarket';
import { PARTS_BY_ID } from './data/partsCatalog';
import { createInitialPlayerState } from './data/starterData';
import { QUARTER_MILE_METERS } from './engine/DragPhysicsEngine';
import {
  computeCarPerformance,
  getClassBadgeTheme,
} from './engine/PerformanceCalculator';
import {
  clearSavedPlayerState,
  loadPlayerState,
  savePlayerState,
} from './utils/storage';
import type {
  Car,
  CarVisualConfig,
  DealershipCarListing,
  EcuTuneStage,
  GearboxSpec,
  PaintColorId,
  PartCategory,
  PlayerState,
  RaceSummaryResult,
  ScreenType,
  ShopPart,
  UsedCarListing,
  UsedPartListing,
} from './types/game';

const TOTAL_GARAGE_SLOTS =
  1 +
  CAREER_BOSSES.filter((boss) => boss.hasPinkSlip).length +
  DEALERSHIP_CARS.length;

function formatCash(amount: number): string {
  return `${amount.toLocaleString('tr-TR')} $`;
}

function withRecalculatedRating(car: Car): Car {
  const perf = computeCarPerformance(car);
  return {
    ...car,
    performanceClass: perf.performanceClass,
    performanceRating: perf.performanceRating,
  };
}

export default function App() {
  const [player, setPlayer] = useState<PlayerState>(() => loadPlayerState());
  const [activeScreen, setActiveScreen] = useState<ScreenType>('garage');
  const [raceLaunchMode, setRaceLaunchMode] = useState<'quick' | 'lan'>('quick');
  const [lanOpenRequestId, setLanOpenRequestId] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const latestPlayerRef = useRef<PlayerState>(player);
  latestPlayerRef.current = player;

  // Debounce PlayerState persistence to avoid synchronous JSON serialization on rapid updates
  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePlayerState(player);
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [player]);

  // Flush pending save immediately when the user leaves or reloads the page
  useEffect(() => {
    const flushSave = () => {
      savePlayerState(latestPlayerRef.current);
    };
    window.addEventListener('pagehide', flushSave);
    window.addEventListener('beforeunload', flushSave);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      window.removeEventListener('beforeunload', flushSave);
    };
  }, []);

  // Keep Web Audio master mute synchronized with PlayerState.soundEnabled
  useEffect(() => {
    soundEngine.setEnabled(player.soundEnabled);
  }, [player.soundEnabled]);

  // Unlock AudioContext cleanly on first user interaction anywhere in the app
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const activeCar: Car = useMemo(() => {
    const found = player.garageCars.find((c) => c.id === player.activeCarId);
    return found ?? player.garageCars[0];
  }, [player]);

  const activePerf = useMemo(() => computeCarPerformance(activeCar), [activeCar]);
  const badgeTheme = getClassBadgeTheme(activePerf.performanceClass);

  const handleToggleSound = useCallback(() => {
    soundEngine.unlock();
    setPlayer((prev) => ({
      ...prev,
      soundEnabled: !prev.soundEnabled,
    }));
  }, []);

  const handleSelectCar = useCallback((carId: string) => {
    setPlayer((prev) => {
      if (!prev.garageCars.some((c) => c.id === carId)) return prev;
      return {
        ...prev,
        activeCarId: carId,
      };
    });
  }, []);

  const handleSelectCarAndGoGarage = useCallback((carId: string) => {
    setPlayer((prev) => {
      if (!prev.garageCars.some((c) => c.id === carId)) return prev;
      return {
        ...prev,
        activeCarId: carId,
      };
    });
    setActiveScreen('garage');
  }, []);

  const handleBuyNewCar = useCallback(
    (
      listing: DealershipCarListing,
      paintColorId: PaintColorId,
      tradeInCarId?: string
    ) => {
      setPlayer((prev) => {
        const alreadyOwned = prev.garageCars.some((c) => c.id === listing.car.id);
        if (alreadyOwned) return prev;

        const tradeInCar = tradeInCarId
          ? prev.garageCars.find((c) => c.id === tradeInCarId)
          : undefined;
        const tradeInCredit = tradeInCar
          ? calculateCarResaleValue(tradeInCar).resaleValue
          : 0;
        const nextCash = prev.cash + tradeInCredit - listing.price;
        if (nextCash < 0) return prev;

        const cloned = cloneCarForGarage(listing.car);
        const purchased = withRecalculatedRating({
          ...cloned,
          baseValue: listing.price,
          visual: {
            ...cloned.visual,
            paintColorId,
          },
        });

        const remainingCars = tradeInCar
          ? prev.garageCars.filter((c) => c.id !== tradeInCar.id)
          : prev.garageCars;

        return {
          ...prev,
          cash: Math.round(nextCash),
          activeCarId: purchased.id,
          garageCars: [...remainingCars, purchased],
        };
      });
    },
    []
  );

  const handleBuyUsedCar = useCallback(
    (listing: UsedCarListing, tradeInCarId?: string) => {
      setPlayer((prev) => {
        const market = prev.usedMarket ?? createInitialUsedMarketState(1);
        const existsInLot = market.listings.some((u) => u.id === listing.id);
        if (!existsInLot) return prev;

        const tradeInCar = tradeInCarId
          ? prev.garageCars.find((c) => c.id === tradeInCarId)
          : undefined;
        const tradeInCredit = tradeInCar
          ? calculateCarResaleValue(tradeInCar).resaleValue
          : 0;
        const nextCash = prev.cash + tradeInCredit - listing.price;
        if (nextCash < 0) return prev;

        const purchased = withRecalculatedRating({
          ...cloneCarForGarage(listing.car),
          baseValue: listing.price,
        });

        const remainingCars = tradeInCar
          ? prev.garageCars.filter((c) => c.id !== tradeInCar.id)
          : prev.garageCars;

        return {
          ...prev,
          cash: Math.round(nextCash),
          activeCarId: purchased.id,
          garageCars: [...remainingCars, purchased],
          usedMarket: {
            ...market,
            listings: market.listings.filter((u) => u.id !== listing.id),
          },
        };
      });
    },
    []
  );

  const handleRefreshUsedMarket = useCallback(() => {
    setPlayer((prev) => {
      if (prev.cash < USED_MARKET_MANUAL_REFRESH_COST) return prev;
      const current = prev.usedMarket ?? createInitialUsedMarketState(1);
      const nextSeed = current.generationSeed + 1;
      return {
        ...prev,
        cash: prev.cash - USED_MARKET_MANUAL_REFRESH_COST,
        usedMarket: {
          listings: generateUsedCarPool(nextSeed),
          racesUntilRefresh: USED_MARKET_REFRESH_RACES,
          generationSeed: nextSeed,
        },
      };
    });
  }, []);

  const handleSellCar = useCallback((carId: string) => {
    setPlayer((prev) => {
      if (prev.garageCars.length <= 1) return prev;
      const target = prev.garageCars.find((c) => c.id === carId);
      if (!target) return prev;

      const appraisal = calculateCarResaleValue(target);
      const remaining = prev.garageCars.filter((c) => c.id !== carId);
      const nextActiveId =
        prev.activeCarId === carId ? remaining[0].id : prev.activeCarId;

      return {
        ...prev,
        cash: prev.cash + appraisal.resaleValue,
        activeCarId: nextActiveId,
        garageCars: remaining,
      };
    });
  }, []);

  const handleAddCash = useCallback((amount: number) => {
    if (amount <= 0) return;
    setPlayer((prev) => ({
      ...prev,
      cash: prev.cash + Math.round(amount),
    }));
  }, []);

  const handleRenameCar = useCallback((newName: string) => {
    setPlayer((prev) => ({
      ...prev,
      garageCars: prev.garageCars.map((c) =>
        c.id === prev.activeCarId ? { ...c, name: newName } : c
      ),
    }));
  }, []);

  const handleSaveLivery = useCallback((liveryPixels: Record<string, string>) => {
    setPlayer((prev) => ({
      ...prev,
      garageCars: prev.garageCars.map((c) =>
        c.id === prev.activeCarId
          ? {
              ...c,
              liveryPixels:
                Object.keys(liveryPixels).length > 0 ? { ...liveryPixels } : undefined,
            }
          : c
      ),
    }));
  }, []);

  const handleUpdateCarVisual = useCallback((patch: Partial<CarVisualConfig>) => {
    setPlayer((prev) => ({
      ...prev,
      garageCars: prev.garageCars.map((c) =>
        c.id === prev.activeCarId
          ? {
              ...c,
              visual: {
                ...c.visual,
                ...patch,
              },
            }
          : c
      ),
    }));
  }, []);

  const handleBuyPart = useCallback((part: ShopPart) => {
    setPlayer((prev) => {
      const targetCar = prev.garageCars.find((c) => c.id === prev.activeCarId);
      if (!targetCar) return prev;
      const alreadyOwned =
        part.price === 0 || targetCar.ownedPartIds.includes(part.id);
      if (alreadyOwned || prev.cash < part.price) return prev;

      const nextConditions = { ...(targetCar.partConditions ?? {}) };
      delete nextConditions[part.id];

      const updatedCar = withRecalculatedRating({
        ...targetCar,
        ownedPartIds: [...targetCar.ownedPartIds, part.id],
        equippedPartIds: {
          ...targetCar.equippedPartIds,
          [part.category]: part.id,
        },
        partConditions:
          Object.keys(nextConditions).length > 0 ? nextConditions : undefined,
      });

      return {
        ...prev,
        cash: prev.cash - part.price,
        garageCars: prev.garageCars.map((c) =>
          c.id === prev.activeCarId ? updatedCar : c
        ),
      };
    });
  }, []);

  const handleBuyUsedPart = useCallback((listing: UsedPartListing) => {
    const part = PARTS_BY_ID[listing.partId];
    if (!part) return;
    setPlayer((prev) => {
      const targetCar = prev.garageCars.find((c) => c.id === prev.activeCarId);
      if (!targetCar) return prev;
      const currentMarket =
        prev.usedPartsMarket ?? createInitialUsedPartsMarketState(1);
      const activeListing = currentMarket.listings.find(
        (item) => item.id === listing.id
      );
      if (!activeListing) return prev;
      const alreadyOwned =
        part.price === 0 || targetCar.ownedPartIds.includes(part.id);
      if (alreadyOwned || prev.cash < activeListing.price) return prev;

      const nextConditions = { ...(targetCar.partConditions ?? {}) };
      if (activeListing.conditionPct < 100) {
        nextConditions[part.id] = activeListing.conditionPct;
      } else {
        delete nextConditions[part.id];
      }

      const updatedCar = withRecalculatedRating({
        ...targetCar,
        ownedPartIds: [...targetCar.ownedPartIds, part.id],
        equippedPartIds: {
          ...targetCar.equippedPartIds,
          [part.category]: part.id,
        },
        partConditions:
          Object.keys(nextConditions).length > 0 ? nextConditions : undefined,
      });

      return {
        ...prev,
        cash: prev.cash - activeListing.price,
        garageCars: prev.garageCars.map((c) =>
          c.id === prev.activeCarId ? updatedCar : c
        ),
        usedPartsMarket: {
          ...currentMarket,
          listings: currentMarket.listings.filter(
            (item) => item.id !== activeListing.id
          ),
        },
      };
    });
  }, []);

  const handleRefreshUsedPartsMarket = useCallback(() => {
    setPlayer((prev) => {
      if (prev.cash < USED_PARTS_MANUAL_REFRESH_COST) return prev;
      const currentMarket =
        prev.usedPartsMarket ?? createInitialUsedPartsMarketState(1);
      const nextSeed = currentMarket.generationSeed + 1;
      return {
        ...prev,
        cash: prev.cash - USED_PARTS_MANUAL_REFRESH_COST,
        usedPartsMarket: {
          listings: generateUsedPartsPool(nextSeed),
          racesUntilRefresh: USED_PARTS_REFRESH_RACES,
          generationSeed: nextSeed,
        },
      };
    });
  }, []);

  const handleRefurbishPart = useCallback((part: ShopPart) => {
    setPlayer((prev) => {
      const targetCar = prev.garageCars.find((c) => c.id === prev.activeCarId);
      if (!targetCar) return prev;
      if (!targetCar.ownedPartIds.includes(part.id)) return prev;
      const conditionPct = targetCar.partConditions?.[part.id] ?? 100;
      if (conditionPct >= 100) return prev;
      const cost = computePartRefurbishCost(part, conditionPct);
      if (cost <= 0 || prev.cash < cost) return prev;

      const nextConditions = { ...(targetCar.partConditions ?? {}) };
      delete nextConditions[part.id];

      const updatedCar = withRecalculatedRating({
        ...targetCar,
        partConditions:
          Object.keys(nextConditions).length > 0 ? nextConditions : undefined,
      });

      return {
        ...prev,
        cash: prev.cash - cost,
        garageCars: prev.garageCars.map((c) =>
          c.id === prev.activeCarId ? updatedCar : c
        ),
      };
    });
  }, []);

  const handleEquipPart = useCallback((category: PartCategory, partId: string) => {
    setPlayer((prev) => ({
      ...prev,
      garageCars: prev.garageCars.map((c) => {
        if (c.id !== prev.activeCarId) return c;
        return withRecalculatedRating({
          ...c,
          equippedPartIds: {
            ...c.equippedPartIds,
            [category]: partId,
          },
        });
      }),
    }));
  }, []);

  const handleUpdateGearbox = useCallback((patch: Partial<GearboxSpec>) => {
    setPlayer((prev) => ({
      ...prev,
      garageCars: prev.garageCars.map((c) =>
        c.id === prev.activeCarId
          ? {
              ...c,
              gearbox: {
                ...c.gearbox,
                ...patch,
              },
            }
          : c
      ),
    }));
  }, []);

  const handleApplyEcuTune = useCallback((stage: EcuTuneStage) => {
    const spec = getEcuTuneSpec(stage);
    setPlayer((prev) => {
      const target = prev.garageCars.find((c) => c.id === prev.activeCarId);
      if (!target) return prev;
      const owned = new Set<EcuTuneStage>([
        0,
        target.ecuTuneStage ?? 0,
        ...(target.ownedEcuTuneStages ?? []),
      ]);
      const alreadyOwned = owned.has(stage) || spec.price === 0;
      if (!alreadyOwned && prev.cash < spec.price) {
        return prev;
      }
      owned.add(stage);
      const nextCash = alreadyOwned ? prev.cash : prev.cash - spec.price;
      return {
        ...prev,
        cash: nextCash,
        garageCars: prev.garageCars.map((c) =>
          c.id === prev.activeCarId
            ? withRecalculatedRating({
                ...c,
                ecuTuneStage: stage,
                ownedEcuTuneStages: Array.from(owned).sort((a, b) => a - b),
              })
            : c
        ),
      };
    });
  }, []);

  const handleGoToRace = useCallback(() => {
    setRaceLaunchMode('quick');
    setActiveScreen('race');
  }, []);

  const handleGoToLanRace = useCallback(() => {
    soundEngine.stopEngine();
    setMenuOpen(false);
    setRaceLaunchMode('lan');
    setLanOpenRequestId((prev) => prev + 1);
    setActiveScreen('race');
  }, []);

  const handleReturnToGarage = useCallback(() => {
    soundEngine.stopEngine();
    setMenuOpen(false);
    setRaceLaunchMode('quick');
    setActiveScreen('garage');
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleRaceComplete = useCallback((result: RaceSummaryResult) => {
    setPlayer((prev) => {
      const bestEt =
        result.distanceM === QUARTER_MILE_METERS
          ? prev.stats.bestQuarterMileSec === null
            ? result.playerEtSec
            : Math.min(prev.stats.bestQuarterMileSec, result.playerEtSec)
          : prev.stats.bestQuarterMileSec;

      const nextDefeatedBossIds =
        result.won &&
        result.bossId &&
        !prev.defeatedBossIds.includes(result.bossId)
          ? [...prev.defeatedBossIds, result.bossId]
          : prev.defeatedBossIds;

      const shouldAddPinkSlip =
        result.won &&
        result.pinkSlipCar &&
        !prev.garageCars.some((c) => c.id === result.pinkSlipCar!.id);

      const nextGarageCars = shouldAddPinkSlip
        ? [...prev.garageCars, withRecalculatedRating(result.pinkSlipCar!)]
        : prev.garageCars;

      // Rotate the Used & Project Car Market automatically every 3 completed races
      const currentMarket = prev.usedMarket ?? createInitialUsedMarketState(1);
      const remainingRaces = currentMarket.racesUntilRefresh - 1;
      const nextUsedMarket =
        remainingRaces <= 0
          ? {
              listings: generateUsedCarPool(currentMarket.generationSeed + 1),
              racesUntilRefresh: USED_MARKET_REFRESH_RACES,
              generationSeed: currentMarket.generationSeed + 1,
            }
          : {
              ...currentMarket,
              racesUntilRefresh: remainingRaces,
            };

      // Rotate the Second-Hand Parts Market automatically every 3 completed races
      const currentPartsMarket =
        prev.usedPartsMarket ?? createInitialUsedPartsMarketState(1);
      const remainingPartsRaces = currentPartsMarket.racesUntilRefresh - 1;
      const nextUsedPartsMarket =
        remainingPartsRaces <= 0
          ? {
              listings: generateUsedPartsPool(
                currentPartsMarket.generationSeed + 1
              ),
              racesUntilRefresh: USED_PARTS_REFRESH_RACES,
              generationSeed: currentPartsMarket.generationSeed + 1,
            }
          : {
              ...currentPartsMarket,
              racesUntilRefresh: remainingPartsRaces,
            };

      return {
        ...prev,
        cash: prev.cash + result.rewardCash,
        garageCars: nextGarageCars,
        defeatedBossIds: nextDefeatedBossIds,
        usedMarket: nextUsedMarket,
        usedPartsMarket: nextUsedPartsMarket,
        stats: {
          racesRun: prev.stats.racesRun + 1,
          wins: prev.stats.wins + (result.won ? 1 : 0),
          bestQuarterMileSec: bestEt,
          topSpeedKmh: Math.max(prev.stats.topSpeedKmh, result.playerTrapSpeedKmh),
          tournamentsWon:
            prev.stats.tournamentsWon + (result.tournamentChampion ? 1 : 0),
        },
      };
    });
  }, []);

  const handleConfirmResetSave = useCallback(() => {
    soundEngine.stopEngine();
    clearSavedPlayerState();
    const fresh = {
      ...createInitialPlayerState(),
      usedMarket: createInitialUsedMarketState(1),
      usedPartsMarket: createInitialUsedPartsMarketState(1),
    };
    setPlayer(fresh);
    setActiveScreen('garage');
    setResetConfirmOpen(false);
  }, []);

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0a0c10] text-slate-100">
      {/* Compact Single-Row Top Telemetry Bar */}
      <header className="safe-pt relative z-50 shrink-0 border-b border-[#2a3242] bg-[#0e1118]/95 shadow-[0_4px_18px_rgba(0,0,0,0.6)] backdrop-blur-md">
        <div className="mx-auto flex h-11 w-full max-w-[1440px] items-center justify-between gap-2 px-2 sm:gap-3 sm:px-3 landscape-sm:h-9">
          {/* Left: Compact Brand + Class Badge + Car Name */}
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={handleReturnToGarage}
              title="Garaja Dön"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-amber-500/70 bg-amber-500/10 font-pixel-display text-[9px] text-amber-400 transition-colors hover:border-amber-400 hover:bg-amber-500/20"
            >
              PD
            </button>
            <div
              className={`flex shrink-0 items-center overflow-hidden rounded-[3px] border bg-[#0a0c10] ${badgeTheme.borderClass}`}
            >
              <span
                className={`px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-950 ${badgeTheme.bgClass}`}
              >
                {activePerf.performanceClass}
              </span>
              <span className={`px-1.5 py-0.5 font-mono text-[11px] font-bold ${badgeTheme.textClass}`}>
                {activePerf.performanceRating}
              </span>
            </div>
            <div className="hidden max-w-[180px] truncate font-pixel text-xs text-slate-100 sm:block">
              {activeCar.name}
            </div>
          </div>

          {/* Right: Cash Pill, Controls Modal Button & Compact Menu */}
          <div className="relative flex shrink-0 items-center gap-1.5">
            <div className="pixel-inset flex items-center gap-1.5 border-emerald-500/30 px-2 py-1">
              <span className="hidden text-[9px] font-semibold tracking-wider text-slate-400 md:inline">
                BAKİYE
              </span>
              <span className="font-mono text-[11px] font-bold text-emerald-400 sm:text-xs">
                {formatCash(player.cash)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setControlsOpen(true);
                setMenuOpen(false);
              }}
              title="Kontroller & Rehber"
              className="pixel-btn border-amber-500/40 bg-[#141821] px-2 py-1 font-pixel text-[10px] text-amber-300 hover:border-amber-400 sm:px-2.5"
            >
              <span className="sm:hidden">?</span>
              <span className="hidden sm:inline">KONTROLLER</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              className={`pixel-btn px-2 py-1 font-pixel text-[10px] sm:px-2.5 ${
                menuOpen
                  ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                  : 'bg-[#141821] text-slate-200 hover:border-slate-500'
              }`}
            >
              MENÜ
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Oyun Menüsü"
                  className="pixel-panel absolute top-full right-0 z-50 mt-1.5 w-52 space-y-1 p-1.5 shadow-2xl"
                >
                  {activeScreen !== 'garage' && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleReturnToGarage}
                        className="pixel-btn flex min-h-[36px] w-full items-center justify-between border-amber-400/80 bg-amber-500/15 px-2.5 py-2 text-left font-pixel text-[11px] text-amber-300 hover:border-amber-300 hover:bg-amber-500/25 hover:text-amber-200"
                      >
                        <span>GARAJ</span>
                        <span className="font-mono text-[10px] text-amber-300/80">↩</span>
                      </button>
                      <div className="my-1 h-px bg-slate-800/90" />
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleGoToLanRace}
                    className="pixel-btn flex min-h-[36px] w-full items-center justify-between border-emerald-400/75 bg-emerald-950/45 px-2.5 py-2 text-left font-pixel text-[11px] text-emerald-300 hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                      <span>LAN / HOTSPOT 1v1</span>
                    </span>
                    <span className="font-mono text-[9px] text-cyan-300">AĞ</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setControlsOpen(true);
                      setMenuOpen(false);
                    }}
                    className="pixel-btn flex min-h-[36px] w-full items-center justify-between bg-[#141821] px-2.5 py-2 text-left font-pixel text-[11px] text-amber-300 hover:border-amber-400"
                  >
                    <span>KONTROLLER</span>
                    <span className="font-mono text-[10px] text-slate-400">?</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRecordsOpen(true);
                      setMenuOpen(false);
                    }}
                    className="pixel-btn flex min-h-[36px] w-full items-center justify-between bg-[#141821] px-2.5 py-2 text-left font-pixel text-[11px] text-slate-200 hover:border-amber-400"
                  >
                    <span>REKORLAR</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleToggleSound}
                    className={`pixel-btn flex min-h-[36px] w-full items-center justify-between px-2.5 py-2 text-left font-pixel text-[11px] ${
                      player.soundEnabled
                        ? 'border-sky-500/60 bg-sky-950/40 text-sky-300'
                        : 'bg-[#141821] text-slate-400'
                    }`}
                  >
                    <span>SES</span>
                    <span>{player.soundEnabled ? 'AÇIK' : 'KAPALI'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setResetConfirmOpen(true);
                      setMenuOpen(false);
                    }}
                    className="pixel-btn flex min-h-[36px] w-full items-center justify-between bg-[#141821] px-2.5 py-2 text-left font-pixel text-[11px] text-rose-300 hover:border-rose-500/70"
                  >
                    <span>KAYIT SIFIRLA</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeScreen === 'garage' && (
          <GarageScreen
            car={activeCar}
            garageCars={player.garageCars}
            totalGarageSlots={TOTAL_GARAGE_SLOTS}
            cash={player.cash}
            usedPartsMarket={
              player.usedPartsMarket ?? createInitialUsedPartsMarketState(1)
            }
            onSelectCar={handleSelectCar}
            onRenameCar={handleRenameCar}
            onSaveLivery={handleSaveLivery}
            onUpdateVisual={handleUpdateCarVisual}
            onBuyPart={handleBuyPart}
            onEquipPart={handleEquipPart}
            onBuyUsedPart={handleBuyUsedPart}
            onRefreshUsedParts={handleRefreshUsedPartsMarket}
            onRefurbishPart={handleRefurbishPart}
            onGoToDealership={() => setActiveScreen('dealership')}
            onGoToRace={handleGoToRace}
            onGoToLanRace={handleGoToLanRace}
            onGoToHighway={() => setActiveScreen('highway')}
            onGoToTuning={() => setActiveScreen('tuning')}
          />
        )}

        {activeScreen === 'dealership' && (
          <DealershipScreen
            cash={player.cash}
            activeCar={activeCar}
            garageCars={player.garageCars}
            usedMarket={player.usedMarket ?? createInitialUsedMarketState(1)}
            onBuyNewCar={handleBuyNewCar}
            onBuyUsedCar={handleBuyUsedCar}
            onRefreshUsedMarket={handleRefreshUsedMarket}
            onSellCar={handleSellCar}
            onSelectCarAndGoGarage={handleSelectCarAndGoGarage}
            onReturnGarage={handleReturnToGarage}
          />
        )}

        {activeScreen === 'race' && (
          <RaceScreen
            playerName={player.profileName}
            car={activeCar}
            garageCars={player.garageCars}
            defeatedBossIds={player.defeatedBossIds}
            initialRaceMode={raceLaunchMode}
            autoOpenLanLobby={raceLaunchMode === 'lan'}
            lanOpenRequestId={lanOpenRequestId}
            onRaceComplete={handleRaceComplete}
            onReturnGarage={handleReturnToGarage}
          />
        )}

        {activeScreen === 'highway' && (
          <HighwayScreen car={activeCar} onAddCash={handleAddCash} />
        )}

        {activeScreen === 'tuning' && (
          <TuningAndDynoScreen
            car={activeCar}
            cash={player.cash}
            onUpdateGearbox={handleUpdateGearbox}
            onApplyEcuTune={handleApplyEcuTune}
            onReturnGarage={handleReturnToGarage}
          />
        )}
      </main>

      {/* Controls & Help Modal */}
      {controlsOpen && (
        <ControlsHelpModal onClose={() => setControlsOpen(false)} />
      )}

      {/* Career Records Modal */}
      {recordsOpen && (
        <RecordsModal
          player={player}
          totalGarageSlots={TOTAL_GARAGE_SLOTS}
          onClose={() => setRecordsOpen(false)}
        />
      )}

      {/* Safe Save-Reset Confirmation Modal */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-[2px]">
          <div className="pixel-panel w-full max-w-md space-y-4 border-rose-500 p-5">
            <h2 className="font-pixel text-base text-rose-400">KAYIT SIFIRLAMA ONAYI</h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Tüm bakiyen, satın aldığın parçalar, galeri ve pembe kağıt araçların,
              şanzıman ayarların ve turnuva/kariyer ilerlemen kalıcı olarak silinecek ve
              oyun başa dönecek. Devam etmek istiyor musun?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="pixel-btn bg-[#182032] px-4 py-2 font-pixel text-xs text-slate-200 hover:border-slate-400"
              >
                VAZGEÇ
              </button>
              <button
                type="button"
                onClick={handleConfirmResetSave}
                className="pixel-btn border-rose-400 bg-rose-600 px-4 py-2 font-pixel text-xs text-white hover:bg-rose-500"
              >
                EVET, SIFIRLA
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
