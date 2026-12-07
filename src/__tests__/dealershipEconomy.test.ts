import { describe, expect, it } from 'vitest';
import {
  calculateCarResaleValue,
  DEALERSHIP_CARS,
  generateUsedCarPool,
} from '../data/dealershipCars';
import { PARTS_BY_ID } from '../data/partsCatalog';
import { STARTER_CAR } from '../data/starterData';

describe('dealership economy & used car pool', () => {
  it('generates deterministic, unique used car listings per seed', () => {
    const poolA1 = generateUsedCarPool(7);
    const poolA2 = generateUsedCarPool(7);
    const poolB = generateUsedCarPool(8);

    expect(poolA1).toHaveLength(4);
    expect(poolA1.map((u) => u.id)).toEqual(poolA2.map((u) => u.id));
    expect(poolA1.map((u) => u.price)).toEqual(poolA2.map((u) => u.price));

    const uniqueCarIds = new Set(poolA1.map((u) => u.car.id));
    expect(uniqueCarIds.size).toBe(poolA1.length);
    expect(poolA1.map((u) => u.id)).not.toEqual(poolB.map((u) => u.id));

    for (const listing of poolA1) {
      expect(listing.price).toBeLessThan(listing.originalPrice);
      expect(listing.price).toBeGreaterThanOrEqual(950);
    }
  });

  it('calculates resale value as 65% base value plus 50% equipped parts', () => {
    const dealerEntry = DEALERSHIP_CARS[0];
    const baseAppraisal = calculateCarResaleValue(dealerEntry.car);
    expect(baseAppraisal.baseValue).toBe(dealerEntry.price);
    expect(baseAppraisal.partsValue).toBe(0);
    expect(baseAppraisal.resaleValue).toBe(Math.round(dealerEntry.price * 0.65));

    const turbo = PARTS_BY_ID['turbo-street-8psi'];
    const moddedStarter = {
      ...STARTER_CAR,
      equippedPartIds: {
        ...STARTER_CAR.equippedPartIds,
        turbo: turbo.id,
      },
    };
    const moddedAppraisal = calculateCarResaleValue(moddedStarter);
    expect(moddedAppraisal.baseValue).toBe(2600);
    expect(moddedAppraisal.partsValue).toBe(turbo.price);
    expect(moddedAppraisal.resaleValue).toBe(
      Math.round(2600 * 0.65 + turbo.price * 0.5)
    );
  });
});
