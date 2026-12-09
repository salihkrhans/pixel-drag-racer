interface ControlsHelpModalProps {
  onClose: () => void;
}

export function ControlsHelpModal({ onClose }: ControlsHelpModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="pixel-panel max-h-[88dvh] w-full max-w-2xl space-y-3 overflow-y-auto border-amber-500/70 p-4 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-pixel text-sm text-amber-400 sm:text-base">
              KONTROLLER &amp; OYNANIŞ REHBERİ
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Klavye kısayolları, mobil dokunmatik kenar kontrolleri ve sahne ipuçları
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn bg-[#141821] px-3 py-1.5 font-pixel text-xs text-slate-200 hover:border-amber-400 hover:text-amber-300"
          >
            KAPAT
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <section className="pixel-inset space-y-2 p-3">
            <h3 className="font-pixel text-xs text-amber-300">DRAG PİSTİ (KLAVYE)</h3>
            <ul className="space-y-1 text-xs text-slate-300">
              <li className="flex justify-between gap-2">
                <span>Gaz</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  W / ↑
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Fren</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                  S / ↓
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Vites Yükselt</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  E / →
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Vites Düşür</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  Q / ←
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Nitro (NOS)</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  Boşluk (Space)
                </kbd>
              </li>
            </ul>
            <p className="border-t border-slate-800/90 pt-2 text-[11px] leading-relaxed text-slate-400">
              <strong className="text-amber-300">Burnout İpucu:</strong> Başlangıçta{' '}
              <span className="text-slate-200">GAZ + FREN</span> tuşlarına basılı tutarak
              lastikleri ısıt, ardından <span className="text-amber-300">ÇİZGİYE GEÇ</span>{' '}
              butonuna bas.
            </p>
          </section>

          <section className="pixel-inset space-y-2 p-3">
            <h3 className="font-pixel text-xs text-sky-300">GECE OTOBANI / O-4 (KLAVYE)</h3>
            <ul className="space-y-1 text-xs text-slate-300">
              <li className="flex justify-between gap-2">
                <span>Sola / Sağa Kay</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  W / S veya ↑ / ↓
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Gaz / Fren</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  D / A veya → / ←
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Vites + / -</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  E / Q
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Nitro (NOS)</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  Boşluk (Space)
                </kbd>
              </li>
              <li className="flex justify-between gap-2">
                <span>Selektör (400m Roll Yarış)</span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  F
                </kbd>
              </li>
            </ul>
            <p className="border-t border-slate-800/90 pt-2 text-[11px] leading-relaxed text-slate-400">
              100+ km/s hızda araçların yakınından makas atarak kombo bonusu ve ekstra nakit
              kazanabilirsin.
            </p>
          </section>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <section className="pixel-inset space-y-1.5 p-3">
            <h3 className="font-pixel text-xs text-emerald-300">MOBİL / DOKUNMATİK KONTROLLER</h3>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Telefon ve tabletlerde dokunmatik kontroller yarış alanını küçültmeden{' '}
              <strong className="text-white">ekranın sol ve sağ kenarlarında</strong> yer alır:
              Sol kenarda <span className="text-rose-300">Fren</span>,{' '}
              <span className="text-sky-300">Vites - / Şerit</span>; sağ kenarda{' '}
              <span className="text-emerald-300">Gaz</span>,{' '}
              <span className="text-amber-300">Vites +</span> ve{' '}
              <span className="text-cyan-300">NOS</span> butonları bulunur.
            </p>
          </section>

          <section className="pixel-inset space-y-1.5 p-3">
            <h3 className="font-pixel text-xs text-fuchsia-300">GARAJ &amp; MÜHENDİSLİK</h3>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Garaj ve Mühendislik Laboratuvarında sahnedeki{' '}
              <strong className="text-white">araca, atölye kapısına, lifte ve dyno ekranına</strong>{' '}
              tıklayarak veya dokunarak parça takabilir, boya/jant/kaplama değiştirebilir, yazılım
              yükleyebilir ve vites oranlarını test edebilirsin.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
