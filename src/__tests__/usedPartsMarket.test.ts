import { describe, expect, it } from 'vitest';
import { PARTS_BY_ID } from '../data/partsCatalog';
import { STARTER_CAR } from '../data/starterData';
import {
  computePartRefurbishCost,
  conditionPctToEfficiency,
  createInitialUsedPartsMarketState,
  generateUsedPartsPool,
  USED_PARTS_REFRESH_RACES,
} from '../data/usedPartsMarket';
import { computeCarPerformance } from '../engine/PerformanceCalculator';

describe('usedPartsMarket', () => {
  it('generates 8 deterministic listings with 25%–58% discounts and valid condition bounds', () => {
    const poolA = generateUsedPartsPool(1);
    const poolB = generateUsedPartsPool(1);
    const poolNext = generateUsedPartsPool(2);

    expect(poolA).toHaveLength(8);
    expect(poolA).toEqual(poolB);
    expect(poolNext).not.toEqual(poolA);

    for (const listing of poolA) {
      const part = PARTS_BY_ID[listing.partId];
      expect(part).toBeDefined();
      expect(part.price).toBeGreaterThan(0);
      expect(listing.discountPct).toBeGreaterThanOrEqual(25);
      expect(listing.discountPct).toBeLessThanOrEqual(58);
      expect(listing.price).toBeLessThan(part.price);
      expect(listing.price).toBeGreaterThan(0);
      expect(listing.conditionPct).toBeGreaterThanOrEqual(62);
      expect(listing.conditionPct).toBeLessThanOrEqual(96);
      expect(listing.efficiencyFactor).toBe(conditionPctToEfficiency(listing.conditionPct));
      expect(listing.mileageKm).toBeGreaterThanOrEqual(2500);
    }

    const initial = createInitialUsedPartsMarketState(1);
    expect(initial.listings).toHaveLength(8);
    expect(initial.racesUntilRefresh).toBe(USED_PARTS_REFRESH_RACES);
    expect(initial.generationSeed).toBe(1);
  });

  it('scales positive gains down smoothly for worn parts and preserves 1.0x at 100%', () => {
    expect(conditionPctToEfficiency(undefined)).toBe(1.0);
    expect(conditionPctToEfficiency(100)).toBe(1.0);
    expect(conditionPctToEfficiency(70)).toBe(0.91);
    expect(conditionPctToEfficiency(60)).toBe(0.88);

    const stock = computeCarPerformance(STARTER_CAR);
    const brandNew = computeCarPerformance(
      STARTER_CAR,
      { turbo: 'turbo-drag-24psi', engine: 'eng-stage3-stroker' },
      undefined,
      { 'turbo-drag-24psi': 100, 'eng-stage3-stroker': 100 }
    );
    const worn70 = computeCarPerformance(
      STARTER_CAR,
      { turbo: 'turbo-drag-24psi', engine: 'eng-stage3-stroker' },
      undefined,
      { 'turbo-drag-24psi': 70, 'eng-stage3-stroker': 70 }
    );

    expect(worn70.peakHorsepowerBg).toBeGreaterThan(stock.peakHorsepowerBg);
    expect(worn70.peakHorsepowerBg).toBeLessThan(brandNew.peakHorsepowerBg);
    expect(worn70.maxBoostPsi).toBeLessThan(brandNew.maxBoostPsi);
    expect(worn70.performanceRating).toBeGreaterThan(stock.performanceRating);
    expect(worn70.performanceRating).toBeLessThan(brandNew.performanceRating);
  });

  it('computes non-zero refurbishment cost for worn paid parts and zero at 100%', () => {
    const turbo = PARTS_BY_ID['turbo-drag-24psi'];
    const costAt70 = computePartRefurbishCost(turbo, 70);
    const costAt90 = computePartRefurbishCost(turbo, 90);

    expect(costAt70).toBeGreaterThanOrEqual(120);
    expect(costAt70).toBeGreaterThan(costAt90);
    expect(costAt70).toBeLessThan(turbo.price);
    expect(computePartRefurbishCost(turbo, 100)).toBe(0);
    expect(computePartRefurbishCost(turbo, undefined)).toBe(0);
  });
});
