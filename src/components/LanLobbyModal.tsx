import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { computeCarPerformance } from '../engine/PerformanceCalculator';
import {
  RACE_DISTANCE_OPTIONS,
  TRACK_CONDITION_OPTIONS,
} from '../engine/DragPhysicsEngine';
import type { LanRoomClient, LanSessionSnapshot } from '../network/LanRoomClient';
import {
  isHttpsBlockedLanWs,
  parseLanServerAddress,
} from '../network/lanProtocol';
import type { Car, RaceDistanceId, TrackConditionId } from '../types/game';

interface LanLobbyModalProps {
  client: LanRoomClient;
  session: LanSessionSnapshot;
  playerName: string;
  car: Car;
  distanceId: RaceDistanceId;
  conditionId: TrackConditionId;
  onClose: () => void;
}

interface LanInfoResponse {
  port: number;
  urls: string[];
  primaryUrl: string;
  qrDataUrl: string | null;
}

export function LanLobbyModal({
  client,
  session,
  playerName,
  car,
  distanceId,
  conditionId,
  onClose,
}: LanLobbyModalProps) {
  const [hostInput, setHostInput] = useState(session.hostInput);
  const [joinCode, setJoinCode] = useState('');
  const [lanInfo, setLanInfo] = useState<LanInfoResponse | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  const parsedAddress = useMemo(() => parseLanServerAddress(hostInput), [hostInput]);
  const httpsMixedContentBlocked =
    parsedAddress.ok && isHttpsBlockedLanWs(parsedAddress.wsUrl);

  const playerPerf = useMemo(() => computeCarPerformance(car), [car]);
  const opponentPerf = useMemo(
    () => (session.opponent ? computeCarPerformance(session.opponent.car) : null),
    [session.opponent]
  );

  // Fetch detected LAN/Hotspot IPs from host server when available, and render QR
  useEffect(() => {
    if (!parsedAddress.ok || httpsMixedContentBlocked) {
      setLanInfo(null);
      return;
    }

    let active = true;
    const httpOrigin = parsedAddress.httpOrigin;

    fetch(`${httpOrigin}/api/lan-info`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LanInfoResponse | null) => {
        if (!active || !data) return;
        setLanInfo(data);
        if (data.qrDataUrl) {
          setQrUrl(data.qrDataUrl);
        }
      })
      .catch(() => {
        if (!active) return;
        setLanInfo(null);
      });

    return () => {
      active = false;
    };
  }, [parsedAddress, httpsMixedContentBlocked, session.status]);

  // Fallback client-side QR code when /api/lan-info is unreachable or custom IP entered
  useEffect(() => {
    if (lanInfo?.qrDataUrl) return;
    if (!parsedAddress.ok) {
      setQrUrl(null);
      return;
    }
    let active = true;
    const shareHttpUrl = parsedAddress.httpOrigin;
    QRCode.toDataURL(shareHttpUrl, {
      margin: 1,
      width: 180,
      color: { dark: '#0f172a', light: '#f8fafc' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [parsedAddress, lanInfo]);

  const handleConnect = async () => {
    await client.connect(hostInput);
  };

  const handleCreateRoom = async () => {
    if (!client.isConnectedTo(hostInput)) {
      const ok = await client.connect(hostInput);
      if (!ok) return;
    }
    client.createRoom(playerName, car, { distanceId, conditionId });
  };

  const handleJoinRoom = async () => {
    if (!joinCode.trim()) return;
    if (!client.isConnectedTo(hostInput)) {
      const ok = await client.connect(hostInput);
      if (!ok) return;
    }
    client.joinRoom(joinCode, playerName, car);
  };

  const distLabel =
    RACE_DISTANCE_OPTIONS.find((d) => d.id === session.config.distanceId)?.labelTr ??
    '1/4 MİL';
  const condLabel =
    TRACK_CONDITION_OPTIONS.find((c) => c.id === session.config.conditionId)?.labelTr ??
    'Gündüz (Kuru)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="pixel-panel max-h-[90dvh] w-full max-w-2xl space-y-3 overflow-y-auto border-cyan-500/70 p-4 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-pixel text-sm text-cyan-300 sm:text-base">
              LAN / HOTSPOT ÇOK OYUNCULU LOBİ
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Aynı Wi-Fi veya Telefon Hotspot&apos;u üzerinden 1v1 Drag Yarışı
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn bg-[#141821] px-3 py-1.5 font-pixel text-xs text-slate-200 hover:border-cyan-400"
          >
            KAPAT
          </button>
        </div>

        {/* Server Address & Status */}
        <div className="pixel-inset space-y-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-pixel text-[11px] text-slate-300">
              SUNUCU ADRESİ (IP:PORT)
            </span>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                session.status === 'connected'
                  ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                  : session.status === 'connecting'
                    ? 'border-amber-500/70 bg-amber-950/60 text-amber-300'
                    : session.status === 'error'
                      ? 'border-rose-500/70 bg-rose-950/60 text-rose-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              {session.status === 'connected'
                ? `BAĞLI${session.rttMs !== null ? ` • ${session.rttMs} ms` : ''}`
                : session.status === 'connecting'
                  ? 'BAĞLANIYOR...'
                  : session.status === 'error'
                    ? 'HATA'
                    : 'BAĞLI DEĞİL'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={hostInput}
              onChange={(e) => setHostInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleConnect();
                }
              }}
              placeholder="192.168.43.1:3001"
              className="min-w-[180px] flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
            />
            {session.status === 'connected' ? (
              <button
                type="button"
                onClick={() => client.disconnect()}
                className="pixel-btn border-rose-500/60 bg-rose-950/40 px-3 py-1.5 font-pixel text-[11px] text-rose-200"
              >
                BAĞLANTIYI KES
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                className="pixel-btn border-cyan-400 bg-cyan-500/20 px-3 py-1.5 font-pixel text-[11px] text-cyan-200 hover:bg-cyan-500/30"
              >
                BAĞLAN
              </button>
            )}
          </div>

          {lanInfo && lanInfo.urls.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-slate-400">
              <span>Algılanan LAN IP:</span>
              {lanInfo.urls.map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setHostInput(url.replace(/^https?:\/\//, ''))}
                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-cyan-300 hover:border-cyan-400"
                >
                  {url.replace(/^https?:\/\//, '')}
                </button>
              ))}
            </div>
          )}

          {httpsMixedContentBlocked && parsedAddress.ok && (
            <div className="space-y-1.5 rounded border border-amber-500/70 bg-amber-950/45 px-2.5 py-2 text-[11px] text-amber-200">
              <div>
                HTTPS sayfasından yerel HTTP/WS sunucusuna (<span className="font-mono">{parsedAddress.normalizedHost}</span>) tarayıcı güvenlik nedeniyle izin vermez.
              </div>
              <a
                href={parsedAddress.httpOrigin}
                className="inline-block rounded border border-amber-400 bg-amber-400/20 px-2.5 py-1 font-pixel text-[10px] font-bold text-amber-200 hover:bg-amber-400/30"
              >
                OYUNU {parsedAddress.httpOrigin} ADRESİNDE AÇ →
              </a>
            </div>
          )}

          {session.errorMessageTr && (
            <div className="rounded border border-rose-500/70 bg-rose-950/50 px-2.5 py-1.5 text-xs text-rose-200">
              {session.errorMessageTr}
            </div>
          )}
        </div>

        {/* Room Controls OR Active Room View */}
        {!session.roomCode ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Create Room */}
            <div className="pixel-inset flex flex-col justify-between gap-2.5 p-3">
              <div>
                <h3 className="font-pixel text-xs text-amber-300">YENİ ODA KUR (HOST)</h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  4 haneli oda kodu oluşturur; mesafe ve pist koşulunu sen belirlersin.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreateRoom}
                className="pixel-btn border-amber-400 bg-amber-500 px-3 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                ODA OLUŞTUR
              </button>
            </div>

            {/* Join Room */}
            <div className="pixel-inset flex flex-col justify-between gap-2.5 p-3">
              <div>
                <h3 className="font-pixel text-xs text-emerald-300">ODAYA KATIL</h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  Arkadaşının ekranındaki 4 haneli oda kodunu gir.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && joinCode.trim().length >= 3) {
                      void handleJoinRoom();
                    }
                  }}
                  placeholder="KOD (ör. A7K2)"
                  className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm font-bold tracking-widest text-white uppercase outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 3}
                  onClick={handleJoinRoom}
                  className="pixel-btn border-emerald-400 bg-emerald-500 px-3 py-1.5 font-pixel text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  KATIL
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Room Banner + QR */}
            <div className="pixel-inset flex flex-wrap items-center justify-between gap-3 border-cyan-500/50 p-3">
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">
                  ODA KODU ({session.slot === 'host' ? 'EV SAHİBİ' : 'MİSAFİR'})
                </div>
                <div className="font-mono text-2xl font-extrabold tracking-[0.22em] text-amber-400">
                  {session.roomCode}
                </div>
                <div className="text-[11px] text-slate-300">
                  {distLabel} • {condLabel}
                </div>
              </div>

              {qrUrl && session.slot === 'host' && (
                <div className="flex items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-900/90 p-2">
                  <img
                    src={qrUrl}
                    alt="LAN Bağlantı QR Kodu"
                    className="h-20 w-20 rounded bg-white p-1"
                  />
                  <div className="max-w-[160px] text-[10px] leading-relaxed text-slate-300">
                    Telefon tarayıcısından girmek için QR&apos;ı okut veya APK&apos;dan{' '}
                    <span className="font-mono text-cyan-300">{hostInput}</span> adresine
                    bağlan.
                  </div>
                </div>
              )}
            </div>

            {/* Players Grid */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="pixel-inset border-amber-500/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-[10px] text-amber-300">
                    SEN ({session.slot === 'host' ? 'HOST' : 'MİSAFİR'})
                  </span>
                  <span className="font-mono text-[10px] text-emerald-300">
                    {playerPerf.performanceClass} {playerPerf.performanceRating}
                  </span>
                </div>
                <div className="mt-1 font-pixel text-xs text-white">{playerName}</div>
                <div className="text-[11px] text-slate-400">
                  {car.name} • {playerPerf.peakHorsepowerBg} BG
                </div>
              </div>

              <div
                className={`pixel-inset p-3 ${
                  session.opponent ? 'border-sky-500/50' : 'border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-[10px] text-sky-300">RAKİP</span>
                  {opponentPerf && (
                    <span className="font-mono text-[10px] text-sky-200">
                      {opponentPerf.performanceClass} {opponentPerf.performanceRating}
                    </span>
                  )}
                </div>
                {session.opponent ? (
                  <>
                    <div className="mt-1 font-pixel text-xs text-white">
                      {session.opponent.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {session.opponent.car.name} • {opponentPerf?.peakHorsepowerBg} BG
                    </div>
                  </>
                ) : (
                  <div className="mt-2 font-pixel text-[11px] text-slate-500">
                    Rakip bekleniyor...
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => client.leaveRoom()}
                className="pixel-btn border-rose-500/60 bg-rose-950/35 px-3 py-2 font-pixel text-xs text-rose-200"
              >
                ODADAN AYRIL
              </button>
              <button
                type="button"
                onClick={onClose}
                className="pixel-btn border-emerald-400 bg-emerald-500 px-4 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                {session.opponent ? 'PİSTE GEÇ ✓' : 'PİSTTE BEKLE'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
