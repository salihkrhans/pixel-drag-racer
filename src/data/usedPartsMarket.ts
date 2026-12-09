import { PARTS_CATALOG } from './partsCatalog';
import type {
  ShopPart,
  UsedPartConditionId,
  UsedPartListing,
  UsedPartsMarketState,
} from '../types/game';

export const USED_PARTS_REFRESH_RACES = 3;
export const USED_PARTS_MANUAL_REFRESH_COST = 250;

interface UsedPartProfile {
  conditionId: UsedPartConditionId;
  conditionLabelTr: string;
  minPct: number;
  maxPct: number;
  discountMin: number;
  discountMax: number;
  minKm: number;
  maxKm: number;
}

const USED_PART_PROFILES: UsedPartProfile[] = [
  {
    conditionId: 'like-new',
    conditionLabelTr: 'AZ KULLANILMIŞ',
    minPct: 90,
    maxPct: 96,
    discountMin: 25,
    discountMax: 34,
    minKm: 2500,
    maxKm: 9500,
  },
  {
    conditionId: 'used-good',
    conditionLabelTr: 'TEMİZ ÇIKMA',
    minPct: 76,
    maxPct: 88,
    discountMin: 36,
    discountMax: 46,
    minKm: 14000,
    maxKm: 36000,
  },
  {
    conditionId: 'track-worn',
    conditionLabelTr: 'PİST ÇIKMASI',
    minPct: 62,
    maxPct: 74,
    discountMin: 48,
    discountMax: 58,
    minKm: 42000,
    maxKm: 78000,
  },
];

const SELLER_TAGS_TR = [
  'Maslak Sanayi • Sökme Parça',
  'Bostancı Performans • Çıkma',
  'İkitelli Oto Çıkma',
  'Ankara Şaşmaz • Test Çıkması',
  'İzmir 3. Sanayi • Temiz',
  'Kadıköy Garaj • Yükseltme Artığı',
];

function seededNext(seed: number): { nextSeed: number; value: number } {
  const next = (seed * 1664525 + 1013904223) >>> 0;
  return {
    nextSeed: next,
    value: next / 4294967296,
  };
}

/**
 * Converts a part's physical health percentage (60..100%) to a mechanical efficiency
 * multiplier in [0.88, 1.0]. Brand-new 100% parts always yield exactly 1.0.
 */
export function conditionPctToEfficiency(conditionPct: number | undefined): number {
  if (conditionPct === undefined || !Number.isFinite(conditionPct) || conditionPct >= 100) {
    return 1.0;
  }
  const clamped = Math.max(60, Math.min(100, conditionPct));
  return Number((0.7 + 0.003 * clamped).toFixed(4));
}

/**
 * Computes the sanayi refurbishment cost to restore a worn part back to 100% condition.
 */
export function computePartRefurbishCost(
  part: ShopPart,
  conditionPct: number | undefined
): number {
  if (
    part.price <= 0 ||
    conditionPct === undefined ||
    !Number.isFinite(conditionPct) ||
    conditionPct >= 100
  ) {
    return 0;
  }
  const wearFraction = (100 - Math.max(60, conditionPct)) / 100;
  const raw = Math.round((part.price * wearFraction * 0.65) / 25) * 25;
  return Math.max(120, raw);
}

/**
 * Generates 8 deterministic, varied second-hand performance parts spanning Spor..Ultimate tiers
 * with authentic condition grades, efficiency factors, and 25%–58% discounts.
 */
export function generateUsedPartsPool(seed: number): UsedPartListing[] {
  const paidParts = PARTS_CATALOG.filter((p) => p.price > 0);
  if (paidParts.length === 0) return [];

  let state = (seed * 2654435761 + 4242) >>> 0;
  const remaining = [...paidParts];
  const listings: UsedPartListing[] = [];
  const targetCount = Math.min(8, remaining.length);

  for (let slot = 0; slot < targetCount; slot++) {
    const rPick = seededNext(state);
    state = rPick.nextSeed;
    const idx = Math.floor(rPick.value * remaining.length);
    const part = remaining.splice(idx, 1)[0];

    const rProf = seededNext(state);
    state = rProf.nextSeed;
    const profile =
      USED_PART_PROFILES[
        (slot + Math.floor(rProf.value * USED_PART_PROFILES.length)) %
          USED_PART_PROFILES.length
      ];

    const rCond = seededNext(state);
    state = rCond.nextSeed;
    const conditionPct = Math.round(
      profile.minPct + rCond.value * (profile.maxPct - profile.minPct)
    );
    const efficiencyFactor = conditionPctToEfficiency(conditionPct);

    const rDisc = seededNext(state);
    state = rDisc.nextSeed;
    const discountPct = Math.round(
      profile.discountMin + rDisc.value * (profile.discountMax - profile.discountMin)
    );

    const rKm = seededNext(state);
    state = rKm.nextSeed;
    const mileageKm =
      Math.round((profile.minKm + rKm.value * (profile.maxKm - profile.minKm)) / 500) *
      500;

    const rSeller = seededNext(state);
    state = rSeller.nextSeed;
    const sellerTagTr =
      SELLER_TAGS_TR[Math.floor(rSeller.value * SELLER_TAGS_TR.length)];

    const discountedPrice = Math.max(
      150,
      Math.round((part.price * (1 - discountPct / 100)) / 25) * 25
    );

    listings.push({
      id: `used-part-${seed}-${slot}-${part.id}`,
      partId: part.id,
      conditionId: profile.conditionId,
      conditionLabelTr: profile.conditionLabelTr,
      conditionPct,
      efficiencyFactor,
      discountPct,
      originalPrice: part.price,
      price: discountedPrice,
      mileageKm,
      sellerTagTr,
    });
  }

  return listings;
}

export function createInitialUsedPartsMarketState(seed = 1): UsedPartsMarketState {
  return {
    listings: generateUsedPartsPool(seed),
    racesUntilRefresh: USED_PARTS_REFRESH_RACES,
    generationSeed: seed,
  };
}
