import type { GtTuningTierId, PartVisualKind } from '../types/game';

interface GtPartVisualProps {
  kind?: PartVisualKind;
  tier?: GtTuningTierId;
  className?: string;
}

const TIER_GLOW_HEX: Record<GtTuningTierId, string> = {
  sports: 'rgba(148, 163, 184, 0.16)',
  'club-sports': 'rgba(56, 189, 248, 0.22)',
  'semi-racing': 'rgba(245, 158, 11, 0.22)',
  racing: 'rgba(239, 68, 68, 0.24)',
  extreme: 'rgba(168, 85, 247, 0.25)',
  ultimate: 'rgba(234, 179, 8, 0.28)',
};

const TIER_ACCENT_HEX: Record<GtTuningTierId, string> = {
  sports: '#94a3b8',
  'club-sports': '#38bdf8',
  'semi-racing': '#f59e0b',
  racing: '#ef4444',
  extreme: '#a855f7',
  ultimate: '#eab308',
};

/**
 * Photorealistic studio-lit WebP mechanical hardware showcase thumbnail (`public/sprites/gt-parts/*.webp`)
 * accented with a subtle GT7 tier rim-light strip so cards load offline with zero network dependency.
 */
export function GtPartVisual({
  kind = 'engine',
  tier = 'sports',
  className = 'h-20 w-full',
}: GtPartVisualProps) {
  const glowColor = TIER_GLOW_HEX[tier];
  const barColor = TIER_ACCENT_HEX[tier];

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-md bg-[#10141c] ${className}`}
      style={{
        boxShadow: `inset 0 -10px 18px -10px ${glowColor}`,
      }}
    >
      <img
        src={`./sprites/gt-parts/${kind}.webp`}
        alt=""
        loading="eager"
        decoding="async"
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-4 bottom-0 left-4 h-[2px] rounded-full opacity-75"
        style={{ backgroundColor: barColor }}
      />
    </div>
  );
}
