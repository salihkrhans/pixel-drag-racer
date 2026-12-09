import { createInitialUsedMarketState } from '../data/dealershipCars';
import { STOCK_EQUIPPED_PART_IDS } from '../data/partsCatalog';
import { createInitialPlayerState, STARTER_CAR } from '../data/starterData';
import { PixelArtCarRenderer } from '../graphics/PixelArtCarRenderer';
import type { Car, EcuTuneStage, PlayerState, UsedMarketState } from '../types/game';

export const SAVE_STORAGE_KEY = 'pixel_drag_racer_save_v1';

function sanitizeLiveryPixels(
  raw: unknown
): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const cleaned: Record<string, string> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof val !== 'string' || !/^#[0-9a-fA-F]{3,8}$/.test(val)) continue;
    const parts = key.split(',');
    if (parts.length !== 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      x < PixelArtCarRenderer.LIVERY_GRID_WIDTH &&
      y >= 0 &&
      y < PixelArtCarRenderer.LIVERY_GRID_HEIGHT
    ) {
      cleaned[`${x},${y}`] = val;
      count++;
    }
  }
  return count > 0 ? cleaned : undefined;
}

function sanitizeCar(raw: Partial<Car> & { installedParts?: unknown }): Car {
  const fallback = STARTER_CAR;
  const { installedParts: _legacyInstalledParts, ...restRaw } = raw;
  void _legacyInstalledParts;
  const rawRatios = restRaw.gearbox?.gearRatios;
  const validRatios: [number, number, number, number, number, number] =
    Array.isArray(rawRatios) && rawRatios.length === 6
      ? [
          Number(rawRatios[0]) || fallback.gearbox.gearRatios[0],
          Number(rawRatios[1]) || fallback.gearbox.gearRatios[1],
          Number(rawRatios[2]) || fallback.gearbox.gearRatios[2],
          Number(rawRatios[3]) || fallback.gearbox.gearRatios[3],
          Number(rawRatios[4]) || fallback.gearbox.gearRatios[4],
          Number(rawRatios[5]) || fallback.gearbox.gearRatios[5],
        ]
      : [...fallback.gearbox.gearRatios];

  const rawBodyStyle = restRaw.bodyStyle as string | undefined;
  const normalizedBodyStyle =
    rawBodyStyle === 'tegra-typer'
      ? 'civic-fd2'
      : (restRaw.bodyStyle ?? fallback.bodyStyle);

  const rawEcuStage = restRaw.ecuTuneStage;
  const ecuTuneStage: EcuTuneStage =
    rawEcuStage === 1 || rawEcuStage === 2 || rawEcuStage === 3 ? rawEcuStage : 0;
  const rawOwnedEcu = Array.isArray(restRaw.ownedEcuTuneStages)
    ? restRaw.ownedEcuTuneStages.filter(
        (s): s is EcuTuneStage => s === 0 || s === 1 || s === 2 || s === 3
      )
    : [];
  const ownedEcuTuneStages: EcuTuneStage[] = Array.from(
    new Set<EcuTuneStage>([0, ecuTuneStage, ...rawOwnedEcu])
  ).sort((a, b) => a - b);

  return {
    ...fallback,
    ...restRaw,
    bodyStyle: normalizedBodyStyle,
    engine: {
      ...fallback.engine,
      ...(restRaw.engine ?? {}),
      torqueCurve:
        Array.isArray(restRaw.engine?.torqueCurve) && restRaw.engine.torqueCurve.length > 0
          ? restRaw.engine.torqueCurve
          : fallback.engine.torqueCurve,
    },
    gearbox: {
      ...fallback.gearbox,
      ...(restRaw.gearbox ?? {}),
      gearRatios: validRatios,
    },
    equippedPartIds: {
      ...STOCK_EQUIPPED_PART_IDS,
      ...(restRaw.equippedPartIds ?? {}),
    },
    ownedPartIds: Array.isArray(restRaw.ownedPartIds)
      ? Array.from(
          new Set([...Object.values(STOCK_EQUIPPED_PART_IDS), ...restRaw.ownedPartIds])
        )
      : [...Object.values(STOCK_EQUIPPED_PART_IDS)],
    ecuTuneStage,
    ownedEcuTuneStages,
    visual: {
      ...fallback.visual,
      ...(restRaw.visual ?? {}),
    },
    liveryPixels: sanitizeLiveryPixels(restRaw.liveryPixels),
  };
}

function sanitizeUsedMarket(raw: unknown): UsedMarketState {
  if (!raw || typeof raw !== 'object') {
    return createInitialUsedMarketState(1);
  }
  const candidate = raw as Partial<UsedMarketState>;
  const seed =
    typeof candidate.generationSeed === 'number' && Number.isFinite(candidate.generationSeed)
      ? Math.max(1, Math.floor(candidate.generationSeed))
      : 1;
  const racesUntilRefresh =
    typeof candidate.racesUntilRefresh === 'number' &&
    Number.isFinite(candidate.racesUntilRefresh)
      ? Math.max(1, Math.min(3, Math.floor(candidate.racesUntilRefresh)))
      : 3;
  if (!Array.isArray(candidate.listings) || candidate.listings.length === 0) {
    return createInitialUsedMarketState(seed);
  }
  const sanitizedListings = candidate.listings
    .filter((item) => item && typeof item === 'object' && item.car)
    .map((item) => ({
      ...item,
      car: sanitizeCar(item.car),
    }));
  if (sanitizedListings.length === 0) {
    return createInitialUsedMarketState(seed);
  }
  return {
    listings: sanitizedListings,
    racesUntilRefresh,
    generationSeed: seed,
  };
}

/**
 * Loads PlayerState safely from localStorage under versioned key `pixel_drag_racer_save_v1`.
 * Falls back cleanly to createInitialPlayerState() if no save exists or data is invalid.
 */
export function loadPlayerState(): PlayerState {
  const initial = createInitialPlayerState();
  try {
    const rawJson = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!rawJson) {
      return {
        ...initial,
        usedMarket: createInitialUsedMarketState(1),
      };
    }

    const parsed = JSON.parse(rawJson) as Partial<PlayerState> & {
      garage?: Partial<Car>[];
      garageTheme?: unknown;
      nightMeet?: unknown;
      nightMeetHistory?: unknown;
    };
    // Strip retired legacy Night Meet fields silently on load
    void parsed.garageTheme;
    void parsed.nightMeet;
    void parsed.nightMeetHistory;

    const rawCars = Array.isArray(parsed.garageCars)
      ? parsed.garageCars
      : Array.isArray(parsed.garage)
        ? parsed.garage
        : null;

    if (!rawCars || rawCars.length === 0) {
      return {
        ...initial,
        usedMarket: createInitialUsedMarketState(1),
      };
    }

    const garageCars = rawCars.map((c) => sanitizeCar(c));
    const activeExists = garageCars.some((c) => c.id === parsed.activeCarId);

    return {
      profileName:
        typeof parsed.profileName === 'string'
          ? parsed.profileName
          : initial.profileName,
      cash:
        typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) && parsed.cash >= 0
          ? Math.round(parsed.cash)
          : initial.cash,
      activeCarId: activeExists && parsed.activeCarId ? parsed.activeCarId : garageCars[0].id,
      garageCars,
      defeatedBossIds: Array.isArray(parsed.defeatedBossIds)
        ? parsed.defeatedBossIds.filter((id): id is string => typeof id === 'string')
        : [],
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      stats: {
        racesRun: Number(parsed.stats?.racesRun) || 0,
        wins: Number(parsed.stats?.wins) || 0,
        bestQuarterMileSec:
          typeof parsed.stats?.bestQuarterMileSec === 'number'
            ? parsed.stats.bestQuarterMileSec
            : null,
        topSpeedKmh: Number(parsed.stats?.topSpeedKmh) || 0,
        tournamentsWon: Number(parsed.stats?.tournamentsWon) || 0,
      },
      usedMarket: sanitizeUsedMarket(parsed.usedMarket),
    };
  } catch {
    return {
      ...initial,
      usedMarket: createInitialUsedMarketState(1),
    };
  }
}

export function savePlayerState(state: PlayerState): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing write failures gracefully
  }
}

export function clearSavedPlayerState(): void {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors gracefully
  }
}
