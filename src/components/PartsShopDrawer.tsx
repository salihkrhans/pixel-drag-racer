import {
  PART_CATEGORY_LABELS_TR,
  STOCK_EQUIPPED_PART_IDS,
  getPartsByCategory,
} from '../data/partsCatalog';
import { computePartStatDiff } from '../engine/PerformanceCalculator';
import type { Car, PartCategory, ShopPart } from '../types/game';

interface PartsShopDrawerProps {
  car: Car;
  cash: number;
  categories: PartCategory[];
  onBuyPart: (part: ShopPart) => void;
  onEquipPart: (category: PartCategory, partId: string) => void;
}

function formatPriceTr(price: number): string {
  if (price === 0) return 'STOK';
  return `${price.toLocaleString('tr-TR')} $`;
}

export function PartsShopDrawer({
  car,
  cash,
  categories,
  onBuyPart,
  onEquipPart,
}: PartsShopDrawerProps) {
  return (
    <div className="space-y-4 overflow-y-auto pr-0.5">
      {categories.map((category) => {
        const parts = getPartsByCategory(category);
        const equippedId = car.equippedPartIds[category];
        const stockId = STOCK_EQUIPPED_PART_IDS[category];

        return (
          <div key={category} className="space-y-2">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
              <h3 className="font-pixel text-xs tracking-wide text-amber-400">
                {PART_CATEGORY_LABELS_TR[category]}
              </h3>
              <span className="text-[10px] text-slate-400">{parts.length} Kademe</span>
            </div>

            <div className="space-y-2">
              {parts.map((part) => {
                const isEquipped = equippedId === part.id;
                const isOwned = part.price === 0 || car.ownedPartIds.includes(part.id);
                const canAfford = cash >= part.price;
                const diff = computePartStatDiff(car, part);

                const pills: Array<{ text: string; positive: boolean }> = [];
                if (!isEquipped) {
                  if (diff.bgDelta !== 0) {
                    pills.push({
                      text: `${diff.bgDelta > 0 ? '+' : ''}${diff.bgDelta} BG`,
                      positive: diff.bgDelta > 0,
                    });
                  }
                  if (diff.psiDelta !== 0) {
                    pills.push({
                      text: `${diff.psiDelta > 0 ? '+' : ''}${diff.psiDelta} PSI`,
                      positive: diff.psiDelta > 0,
                    });
                  }
                  if (diff.weightDeltaKg !== 0) {
                    pills.push({
                      text: `${diff.weightDeltaKg > 0 ? '+' : ''}${diff.weightDeltaKg} kg`,
                      positive: diff.weightDeltaKg < 0,
                    });
                  }
                  if (diff.gripDelta !== 0) {
                    pills.push({
                      text: `${diff.gripDelta > 0 ? '+' : ''}${diff.gripDelta.toFixed(2)} Tutuş`,
                      positive: diff.gripDelta > 0,
                    });
                  }
                  if (diff.nosHpDelta !== 0) {
                    pills.push({
                      text: `${diff.nosHpDelta > 0 ? '+' : ''}${diff.nosHpDelta} BG Nitro`,
                      positive: diff.nosHpDelta > 0,
                    });
                  }
                  if (diff.redlineDelta !== 0) {
                    pills.push({
                      text: `${diff.redlineDelta > 0 ? '+' : ''}${diff.redlineDelta} Devir`,
                      positive: diff.redlineDelta > 0,
                    });
                  }
                }

                return (
                  <div
                    key={part.id}
                    className={`border-2 p-2.5 transition-colors ${
                      isEquipped
                        ? 'border-emerald-400/80 bg-emerald-950/25'
                        : 'border-slate-800 bg-[#111723] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-pixel text-xs text-slate-100">
                            {part.nameTr}
                          </span>
                          {isEquipped && (
                            <span className="border border-emerald-400/70 bg-emerald-500/20 px-1.5 py-0.5 font-pixel text-[9px] text-emerald-300">
                              TAKILI
                            </span>
                          )}
                          {!isEquipped && isOwned && part.price > 0 && (
                            <span className="border border-sky-400/60 bg-sky-500/15 px-1.5 py-0.5 font-pixel text-[9px] text-sky-300">
                              SAHİP OLUNAN
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">
                          {part.descriptionTr}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="font-pixel text-xs text-amber-300">
                          {formatPriceTr(part.price)}
                        </div>
                      </div>
                    </div>

                    {/* Stat Diff Pills + Action Row */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {pills.length > 0 ? (
                          pills.map((pill) => (
                            <span
                              key={pill.text}
                              className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                pill.positive
                                  ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                                  : 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                              }`}
                            >
                              {pill.text}
                            </span>
                          ))
                        ) : isEquipped ? (
                          <span className="text-[10px] text-emerald-300/80">
                            Aktif kurulumda takılı
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">
                            Performans değişimi yok
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isEquipped && part.id !== stockId && (
                          <button
                            type="button"
                            onClick={() => onEquipPart(category, stockId)}
                            className="pixel-btn bg-[#192234] px-2.5 py-1 font-pixel text-[10px] text-slate-300 hover:border-rose-400 hover:text-rose-200"
                          >
                            ÇIKAR
                          </button>
                        )}

                        {!isEquipped && isOwned && (
                          <button
                            type="button"
                            onClick={() => onEquipPart(category, part.id)}
                            className="pixel-btn border-sky-400 bg-sky-600/30 px-3 py-1 font-pixel text-[10px] text-sky-200 hover:bg-sky-500/40"
                          >
                            TAK
                          </button>
                        )}

                        {!isOwned && (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyPart(part)}
                            className={`pixel-btn px-3 py-1 font-pixel text-[10px] ${
                              canAfford
                                ? 'border-amber-400 bg-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500 opacity-75'
                            }`}
                          >
                            {canAfford ? 'SATIN AL' : 'YETERSİZ BAKİYE'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
