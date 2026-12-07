import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_CAR } from '../data/starterData';
import {
  clearSavedPlayerState,
  loadPlayerState,
  SAVE_STORAGE_KEY,
  savePlayerState,
} from '../utils/storage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('storage persistence & sanitization', () => {
  beforeEach(() => {
    const localStorageMock = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: localStorageMock });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back cleanly on missing or corrupted JSON', () => {
    const fresh = loadPlayerState();
    expect(fresh.garageCars.length).toBeGreaterThan(0);
    expect(fresh.usedMarket?.listings.length).toBeGreaterThan(0);

    window.localStorage.setItem(SAVE_STORAGE_KEY, '{not-valid-json');
    const recovered = loadPlayerState();
    expect(recovered.activeCarId).toBe(STARTER_CAR.id);
  });

  it('migrates legacy garage key, tegra-typer bodyStyle, strips legacy installedParts and invalid livery pixels', () => {
    const legacySave = {
      profileName: 'TEST',
      cash: 12345.6,
      activeCarId: 'legacy-car',
      garage: [
        {
          id: 'legacy-car',
          bodyStyle: 'tegra-typer',
          installedParts: { intake: { id: 'old' } },
          liveryPixels: {
            '10,20': '#ff0000',
            '999,20': '#ff0000',
            '5,5': 'not-hex',
          },
        },
      ],
    };
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(legacySave));

    const loaded = loadPlayerState();
    expect(loaded.cash).toBe(12346);
    expect(loaded.garageCars).toHaveLength(1);
    const car = loaded.garageCars[0];
    expect(car.bodyStyle).toBe('civic-fd2');
    expect('installedParts' in car).toBe(false);
    expect(car.liveryPixels).toEqual({ '10,20': '#ff0000' });
  });

  it('round-trips and clears PlayerState via savePlayerState / clearSavedPlayerState', () => {
    const state = loadPlayerState();
    state.cash = 42000;
    savePlayerState(state);

    const reloaded = loadPlayerState();
    expect(reloaded.cash).toBe(42000);

    clearSavedPlayerState();
    expect(window.localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });
});
