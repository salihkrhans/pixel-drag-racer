import { CAREER_BOSSES } from '../data/careerBosses';
import {
  computeCarPerformance,
  getClassBadgeTheme,
} from '../engine/PerformanceCalculator';
import type { PlayerState } from '../types/game';

interface RecordsModalProps {
  player: PlayerState;
  totalGarageSlots: number;
  onClose: () => void;
}

export function RecordsModal({
  player,
  totalGarageSlots,
  onClose,
}: RecordsModalProps) {
  const { stats, defeatedBossIds, garageCars } = player;
  const winRatePct =
    stats.racesRun > 0 ? Math.round((stats.wins / stats.racesRun) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-[2px]">
      <div className="pixel-panel flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto border-amber-400/80 p-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="text-[10px] tracking-widest text-amber-400">
              KARİYER TELEMETRİ & BAŞARILAR
            </div>
            <h2 className="mt-1 font-pixel text-lg text-white">REKORLAR</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn bg-[#182032] px-3 py-1.5 font-pixel text-xs text-slate-200 hover:border-amber-400 hover:text-amber-300"
          >
            ✕ KAPAT
          </button>
        </div>

        {/* Core Telemetry Stat Cards (including Tournament Trophies) */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="pixel-inset border-amber-500/40 p-3.5">
            <div className="text-[10px] tracking-wider text-slate-400">
              EN İYİ 1/4 MİL SÜRESİ
            </div>
            <div className="mt-1 font-pixel text-xl text-amber-300">
              {stats.bestQuarterMileSec !== null
                ? `${stats.bestQuarterMileSec.toFixed(2)} sn`
                : 'Henüz Yok'}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">402 Metre Pist Rekoru</div>
          </div>

          <div className="pixel-inset border-sky-500/40 p-3.5">
            <div className="text-[10px] tracking-wider text-slate-400">EN YÜKSEK HIZ</div>
            <div className="mt-1 font-pixel text-xl text-sky-300">
              {Math.round(stats.topSpeedKmh)} km/s
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Bitiş Çizgisi Hız Rekoru
            </div>
          </div>

          <div className="pixel-inset border-emerald-500/40 p-3.5">
            <div className="text-[10px] tracking-wider text-slate-400">
              TOPLAM YARIŞ / GALİBİYET
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-pixel text-xl text-emerald-400">
                {stats.racesRun} / {stats.wins}
              </span>
              <span className="border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                %{winRatePct}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">Kazanma Oranı</div>
          </div>

          <div className="pixel-inset border-yellow-400/50 p-3.5">
            <div className="text-[10px] tracking-wider text-slate-400">
              TURNUVA ŞAMPİYONLUĞU
            </div>
            <div className="mt-1 font-pixel text-xl text-yellow-300">
              ★ {stats.tournamentsWon} Kupa
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              3 Turlu Eleme Şampiyonluğu
            </div>
          </div>

          <div className="pixel-inset border-fuchsia-500/40 p-3.5 sm:col-span-2">
            <div className="text-[10px] tracking-wider text-slate-400">
              YENİLEN PATRONLAR & GARAJ
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-pixel text-xl text-rose-300">
                {defeatedBossIds.length} / {CAREER_BOSSES.length}
              </span>
              <span className="text-xs text-slate-500">|</span>
              <span className="font-pixel text-sm text-fuchsia-300">
                Garaj: {garageCars.length} / {totalGarageSlots}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Kariyer Patronları ve Koleksiyon
            </div>
          </div>
        </div>

        {/* Career Boss Checklist */}
        <div className="pixel-inset space-y-2 p-3.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-xs">
            <span className="font-pixel text-rose-300">
              YENİLEN PATRONLAR ({defeatedBossIds.length} / {CAREER_BOSSES.length})
            </span>
            <span className="text-[10px] text-slate-400">Sokak Kariyeri</span>
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {CAREER_BOSSES.map((boss) => {
              const beaten = defeatedBossIds.includes(boss.id);
              return (
                <div
                  key={boss.id}
                  className={`flex items-center justify-between border px-2.5 py-2 text-xs ${
                    beaten
                      ? 'border-emerald-500/50 bg-emerald-950/25'
                      : 'border-slate-800 bg-[#101622]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-pixel text-[11px] text-slate-100">
                      {boss.driverNameTr}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {boss.carNameTr} ({boss.badgeClass} {boss.badgeRating})
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-pixel text-[10px] ${
                      beaten ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {beaten ? '✓ YENİLDİ' : 'BEKLİYOR'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Owned Garage Cars List */}
        <div className="pixel-inset space-y-2 p-3.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-xs">
            <span className="font-pixel text-amber-300">
              GARAJDAKİ ARAÇLAR ({garageCars.length} / {totalGarageSlots})
            </span>
            <span className="text-[10px] text-slate-400">Sahip Olunan Koleksiyon</span>
          </div>

          <div className="space-y-1.5">
            {garageCars.map((car) => {
              const perf = computeCarPerformance(car);
              const theme = getClassBadgeTheme(perf.performanceClass);
              return (
                <div
                  key={car.id}
                  className="flex flex-wrap items-center justify-between gap-2 border border-slate-800 bg-[#101622] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`border px-1.5 py-0.5 font-pixel text-[10px] text-slate-950 ${theme.bgClass} ${theme.borderClass}`}
                    >
                      {perf.performanceClass} {perf.performanceRating}
                    </span>
                    <span className="font-pixel text-xs text-white">{car.name}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {perf.peakHorsepowerBg} BG • {perf.totalWeightKg} kg
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn border-amber-400 bg-amber-500 px-5 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            TAMAM
          </button>
        </div>
      </div>
    </div>
  );
}
