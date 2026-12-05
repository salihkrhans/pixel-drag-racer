import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeCarPerformance } from '../engine/PerformanceCalculator';
import { PixelArtCarRenderer } from '../graphics/PixelArtCarRenderer';
import type { Car } from '../types/game';

interface LiveryEditorModalProps {
  car: Car;
  onSave: (liveryPixels: Record<string, string>) => void;
  onClose: () => void;
}

type EditorTool = 'brush' | 'eraser';
type BrushSize = 1 | 2;

const GRID_W = PixelArtCarRenderer.LIVERY_GRID_WIDTH; // 320
const GRID_H = PixelArtCarRenderer.LIVERY_GRID_HEIGHT; // 108
const ZOOM_SCALE = 3; // 320x108 decal grid mapped 1:1 onto 960x324 HD car sprite
const CANVAS_W = GRID_W * ZOOM_SCALE;
const CANVAS_H = GRID_H * ZOOM_SCALE;

const PALETTE_12: Array<{ hex: string; nameTr: string }> = [
  { hex: '#f8fafc', nameTr: 'Yarış Beyazı' },
  { hex: '#111827', nameTr: 'Karbon Siyahı' },
  { hex: '#ef4444', nameTr: 'Ateş Kırmızısı' },
  { hex: '#f97316', nameTr: 'Turuncu Alev' },
  { hex: '#facc15', nameTr: 'Güneş Sarısı' },
  { hex: '#22c55e', nameTr: 'Neon Yeşil' },
  { hex: '#06b6d4', nameTr: 'Elektrik Cyan' },
  { hex: '#2563eb', nameTr: 'Körfez Mavisi' },
  { hex: '#9333ea', nameTr: 'Gece Moru' },
  { hex: '#ec4899', nameTr: 'Sıcak Pembe' },
  { hex: '#d4a017', nameTr: 'Altın Metalik' },
  { hex: '#94a3b8', nameTr: 'Gümüş Krom' },
];

// --- 3 ONE-CLICK STARTER PIXEL LIVERY TEMPLATES ---

function generateRacingStripesTemplate(): Record<string, string> {
  const px: Record<string, string> = {};
  const set = (x: number, y: number, color: string) => {
    px[`${x},${y}`] = color;
  };

  // Twin crisp horizontal racing stripes along 320x108 flank (clipped cleanly by chassis mask)
  for (let x = 14; x <= 306; x++) {
    set(x, 62, '#f8fafc');
    set(x, 63, '#f8fafc');
    set(x, 64, '#ef4444');
    set(x, 65, '#ef4444');
    set(x, 70, '#f8fafc');
    set(x, 71, '#f8fafc');
  }

  // Classic JDM diagonal front fender hash stripes
  for (let i = 0; i < 20; i++) {
    const x = 216 + i;
    const y = 49 + Math.floor(i * 0.8);
    set(x, y, '#ef4444');
    set(x + 1, y, '#ef4444');
    set(x + 2, y, '#ef4444');
    set(x + 7, y, '#f8fafc');
    set(x + 8, y, '#f8fafc');
    set(x + 9, y, '#f8fafc');
  }

  return px;
}

function generateStreetFlamesTemplate(): Record<string, string> {
  const px: Record<string, string> = {};
  const set = (x: number, y: number, color: string) => {
    px[`${x},${y}`] = color;
  };

  // Classic multi-tongue hot-rod / street tuner flames sweeping back from 320x108 front nose
  const tongues = [
    { startX: 306, endX: 162, centerY: 56, amp: 3.2, freq: 0.1, halfH: 4.8 },
    { startX: 306, endX: 136, centerY: 66, amp: 4.0, freq: 0.09, halfH: 6.0 },
    { startX: 306, endX: 178, centerY: 75, amp: 3.0, freq: 0.12, halfH: 4.5 },
  ];

  for (let x = 132; x <= 308; x++) {
    for (let y = 46; y <= 82; y++) {
      let bestHeat = 0;
      for (const t of tongues) {
        if (x < t.endX || x > t.startX) continue;
        const progress = (x - t.endX) / (t.startX - t.endX);
        const waveY = t.centerY + Math.sin(x * t.freq) * t.amp * (1 - progress * 0.45);
        const radius = t.halfH * (0.25 + progress * 0.95);
        const dist = Math.abs(y - waveY);
        if (dist <= radius) {
          const heat = (1 - dist / Math.max(0.5, radius)) * 0.65 + progress * 0.55;
          if (heat > bestHeat) bestHeat = heat;
        }
      }

      if (bestHeat > 0.78) {
        set(x, y, '#facc15');
      } else if (bestHeat > 0.48) {
        set(x, y, '#f97316');
      } else if (bestHeat > 0.16) {
        set(x, y, '#ef4444');
      }
    }
  }

  return px;
}

function generateDoorNumber86Template(): Record<string, string> {
  const px: Record<string, string> = {};
  const set = (x: number, y: number, color: string) => {
    px[`${x},${y}`] = color;
  };

  // Crisp white racing roundel centered on 320x108 door panel (cx=160, cy=65)
  const cx = 160;
  const cy = 65;
  for (let dx = -24; dx <= 24; dx++) {
    for (let dy = -13; dy <= 13; dy++) {
      const norm = (dx * dx) / (24 * 24) + (dy * dy) / (13 * 13);
      if (norm <= 1.0) {
        set(cx + dx, cy + dy, norm > 0.82 ? '#111827' : '#f8fafc');
      }
    }
  }

  const digit8 = [
    '01110',
    '10001',
    '10001',
    '01110',
    '10001',
    '10001',
    '10001',
    '01110',
  ];
  const digit6 = [
    '01110',
    '10001',
    '10000',
    '11110',
    '10001',
    '10001',
    '10001',
    '01110',
  ];

  // Draw bold 2x scaled pixel digits inside the high-res 320x108 roundel
  const drawDigit2x = (grid: string[], startX: number, startY: number) => {
    for (let row = 0; row < grid.length; row++) {
      for (let col = 0; col < grid[row].length; col++) {
        if (grid[row][col] === '1') {
          set(startX + col * 2, startY + row * 2, '#111827');
          set(startX + col * 2 + 1, startY + row * 2, '#111827');
          set(startX + col * 2, startY + row * 2 + 1, '#111827');
          set(startX + col * 2 + 1, startY + row * 2 + 1, '#111827');
        }
      }
    }
  };

  drawDigit2x(digit8, 148, 57);
  drawDigit2x(digit6, 162, 57);

  for (let x = 126; x <= 134; x++) {
    set(x, 64, '#ef4444');
    set(x, 65, '#ef4444');
    set(x, 66, '#ef4444');
  }
  for (let x = 186; x <= 194; x++) {
    set(x, 64, '#ef4444');
    set(x, 65, '#ef4444');
    set(x, 66, '#ef4444');
  }

  return px;
}

export function LiveryEditorModal({
  car,
  onSave,
  onClose,
}: LiveryEditorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const carRendererRef = useRef<PixelArtCarRenderer | null>(null);
  const perf = useMemo(() => computeCarPerformance(car), [car]);

  const [draftPixels, setDraftPixels] = useState<Record<string, string>>(() => ({
    ...(car.liveryPixels ?? {}),
  }));
  const [tool, setTool] = useState<EditorTool>('brush');
  const [brushSize, setBrushSize] = useState<BrushSize>(1);
  const [selectedColor, setSelectedColor] = useState<string>(PALETTE_12[0].hex);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [spriteVersion, setSpriteVersion] = useState(0);

  useEffect(() => {
    return PixelArtCarRenderer.onSpriteLoaded(() => {
      setSpriteVersion((v) => v + 1);
    });
  }, []);

  const dragStateRef = useRef<{
    active: boolean;
    mode: EditorTool;
    lastX: number;
    lastY: number;
  }>({
    active: false,
    mode: 'brush',
    lastX: -1,
    lastY: -1,
  });

  // Render live zoomed-in car preview + subtle pixel grid + cursor highlight
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!carRendererRef.current) {
      carRendererRef.current = new PixelArtCarRenderer();
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle dark studio checkered workshop backdrop
    const tile = ZOOM_SCALE * 4;
    for (let y = 0; y < CANVAS_H; y += tile) {
      for (let x = 0; x < CANVAS_W; x += tile) {
        const dark = ((x / tile + y / tile) | 0) % 2 === 0;
        ctx.fillStyle = dark ? '#0d121d' : '#111827';
        ctx.fillRect(x, y, tile, tile);
      }
    }

    // Draw native 960x324 HD car with live draft livery
    carRendererRef.current.renderTo(
      ctx,
      0,
      0,
      {
        visual: car.visual,
        bodyStyle: car.bodyStyle,
        upgrades: perf.visualUpgrades,
        liveryPixels: draftPixels,
        wheelAngleRad: 0,
        elapsedSec: 0,
      },
      1
    );

    // Subtle 1-livery-cell grid overlay
    if (showGrid) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
      for (let x = 0; x < CANVAS_W; x += ZOOM_SCALE) {
        ctx.fillRect(x, 0, 1, CANVAS_H);
      }
      for (let y = 0; y < CANVAS_H; y += ZOOM_SCALE) {
        ctx.fillRect(0, y, CANVAS_W, 1);
      }
    }

    // Brush hover outline
    if (hoverCell) {
      const rideShiftGridY = Math.round(
        PixelArtCarRenderer.getRideShiftY(car.visual.rideHeightPx) / ZOOM_SCALE
      );
      const drawY = (hoverCell.y + rideShiftGridY) * ZOOM_SCALE;
      const drawX = hoverCell.x * ZOOM_SCALE;
      const box = brushSize * ZOOM_SCALE;
      ctx.strokeStyle = tool === 'eraser' ? '#fb7185' : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(drawX + 1, drawY + 1, box - 2, box - 2);
    }
  }, [car, perf.visualUpgrades, draftPixels, showGrid, hoverCell, brushSize, tool, spriteVersion]);

  const getLogicalCellFromPointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const normX = (e.clientX - rect.left) / rect.width;
      const normY = (e.clientY - rect.top) / rect.height;
      const spriteX = Math.floor(normX * GRID_W);
      const spriteY = Math.floor(normY * GRID_H);

      // Convert screen Y back into ride-height-neutral 320x108 chassis coordinates
      const rideShiftGridY = Math.round(
        PixelArtCarRenderer.getRideShiftY(car.visual.rideHeightPx) / ZOOM_SCALE
      );
      const chassisY = spriteY - rideShiftGridY;

      if (spriteX < 0 || spriteX >= GRID_W || chassisY < 0 || chassisY >= GRID_H) {
        return null;
      }

      return { x: spriteX, y: chassisY };
    },
    [car.visual.rideHeightPx]
  );

  const paintLine = useCallback(
    (x0: number, y0: number, x1: number, y1: number, mode: EditorTool) => {
      setDraftPixels((prev) => {
        const next = { ...prev };
        let cx = x0;
        let cy = y0;
        const dx = Math.abs(x1 - x0);
        const dy = Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1;
        const sy = y0 < y1 ? 1 : -1;
        let err = dx - dy;

        const stamp = (px: number, py: number) => {
          for (let ox = 0; ox < brushSize; ox++) {
            for (let oy = 0; oy < brushSize; oy++) {
              const tx = px + ox;
              const ty = py + oy;
              if (tx < 0 || tx >= GRID_W || ty < 0 || ty >= GRID_H) {
                continue;
              }
              const key = `${tx},${ty}`;
              if (mode === 'eraser') {
                delete next[key];
              } else {
                next[key] = selectedColor;
              }
            }
          }
        };

        while (true) {
          stamp(cx, cy);
          if (cx === x1 && cy === y1) break;
          const e2 = 2 * err;
          if (e2 > -dy) {
            err -= dy;
            cx += sx;
          }
          if (e2 < dx) {
            err += dx;
            cy += sy;
          }
        }
        return next;
      });
    },
    [brushSize, selectedColor]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const cell = getLogicalCellFromPointer(e);
    if (!cell) return;

    const activeMode: EditorTool = e.button === 2 ? 'eraser' : tool;
    dragStateRef.current = {
      active: true,
      mode: activeMode,
      lastX: cell.x,
      lastY: cell.y,
    };
    setHoverCell(cell);
    paintLine(cell.x, cell.y, cell.x, cell.y, activeMode);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = getLogicalCellFromPointer(e);
    setHoverCell(cell);
    if (!dragStateRef.current.active || !cell) return;

    paintLine(
      dragStateRef.current.lastX,
      dragStateRef.current.lastY,
      cell.x,
      cell.y,
      dragStateRef.current.mode
    );
    dragStateRef.current.lastX = cell.x;
    dragStateRef.current.lastY = cell.y;
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
  };

  const pixelCount = Object.keys(draftPixels).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-[2px]">
      <div className="pixel-panel flex max-h-[94vh] w-full max-w-5xl flex-col gap-3 overflow-y-auto border-amber-400/80 p-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-pixel text-base text-amber-400">
              ÖZEL PİKSEL KAPLAMA EDİTÖRÜ — {car.name}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Sol tık ile sürükleyerek boya, sağ tık veya Silgi ile temizle. Boya yalnızca
              gövde panellerine uygulanır (camlar, yan aynalar, farlar ve tekerlekler korunur).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300">
              {pixelCount} Piksel
            </span>
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn bg-[#182032] px-3 py-1.5 font-pixel text-xs text-slate-300 hover:border-rose-400 hover:text-rose-200"
            >
              ✕ KAPAT
            </button>
          </div>
        </div>

        {/* Zoomed Pixel Canvas */}
        <div className="pixel-inset relative overflow-hidden p-2">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              setHoverCell(null);
              dragStateRef.current.active = false;
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="pixel-canvas mx-auto aspect-[320/108] w-full max-w-[920px] cursor-crosshair touch-none select-none"
          />
        </div>

        {/* Controls Grid: Tools + Palette + 3 Starter Templates */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Tools & Brush Sizes */}
          <div className="pixel-inset space-y-2.5 p-3 lg:col-span-4">
            <div className="font-pixel text-[11px] text-slate-200">ARAÇLAR & FIRÇA</div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTool('brush')}
                className={`pixel-btn px-2.5 py-2 font-pixel text-[11px] ${
                  tool === 'brush'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'bg-[#121824] text-slate-300'
                }`}
              >
                FIRÇA
              </button>
              <button
                type="button"
                onClick={() => setTool('eraser')}
                className={`pixel-btn px-2.5 py-2 font-pixel text-[11px] ${
                  tool === 'eraser'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'bg-[#121824] text-slate-300'
                }`}
              >
                SİLGİ
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setBrushSize(1)}
                className={`pixel-btn px-2 py-1.5 font-pixel text-[10px] ${
                  brushSize === 1
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'bg-[#121824] text-slate-400'
                }`}
              >
                1x1 Piksel
              </button>
              <button
                type="button"
                onClick={() => setBrushSize(2)}
                className={`pixel-btn px-2 py-1.5 font-pixel text-[10px] ${
                  brushSize === 2
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'bg-[#121824] text-slate-400'
                }`}
              >
                2x2 Piksel
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setShowGrid((prev) => !prev)}
                className="pixel-btn bg-[#121824] px-2 py-1.5 font-pixel text-[10px] text-slate-300 hover:border-slate-500"
              >
                IZGARA: {showGrid ? 'AÇIK' : 'KAPALI'}
              </button>
              <button
                type="button"
                onClick={() => setDraftPixels({})}
                className="pixel-btn bg-[#1d141a] px-2 py-1.5 font-pixel text-[10px] text-rose-300 hover:border-rose-400"
              >
                TEMİZLE
              </button>
            </div>
          </div>

          {/* 12-Color Automotive/Neon Palette */}
          <div className="pixel-inset space-y-2 p-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="font-pixel text-[11px] text-slate-200">RENK PALETİ</span>
              <span className="text-[10px] text-amber-300">
                {PALETTE_12.find((c) => c.hex === selectedColor)?.nameTr}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {PALETTE_12.map((swatch) => {
                const isActive = selectedColor === swatch.hex && tool === 'brush';
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    title={swatch.nameTr}
                    onClick={() => {
                      setSelectedColor(swatch.hex);
                      setTool('brush');
                    }}
                    className={`h-9 w-full border-2 transition-transform ${
                      isActive
                        ? 'scale-105 border-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.65)]'
                        : 'border-slate-900 hover:border-slate-400'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* 3 One-Click Starter Templates */}
          <div className="pixel-inset space-y-2 p-3 lg:col-span-4">
            <div className="font-pixel text-[11px] text-slate-200">HAZIR ŞABLONLAR</div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => setDraftPixels(generateRacingStripesTemplate())}
                className="pixel-btn bg-[#131b2a] px-3 py-1.5 text-left font-pixel text-[11px] text-slate-100 hover:border-amber-400 hover:text-amber-200"
              >
                1. Yarış Şeritleri
              </button>
              <button
                type="button"
                onClick={() => setDraftPixels(generateStreetFlamesTemplate())}
                className="pixel-btn bg-[#131b2a] px-3 py-1.5 text-left font-pixel text-[11px] text-slate-100 hover:border-orange-400 hover:text-orange-200"
              >
                2. Sokak Alevleri
              </button>
              <button
                type="button"
                onClick={() => setDraftPixels(generateDoorNumber86Template())}
                className="pixel-btn bg-[#131b2a] px-3 py-1.5 text-left font-pixel text-[11px] text-slate-100 hover:border-sky-400 hover:text-sky-200"
              >
                3. Kapı Numarası (#86)
              </button>
            </div>
          </div>
        </div>

        {/* Footer Save / Clear / Cancel */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-2.5">
          <button
            type="button"
            onClick={() => {
              setDraftPixels({});
              onSave({});
            }}
            className="pixel-btn border-rose-500/70 bg-rose-950/50 px-4 py-2 font-pixel text-xs text-rose-200 hover:border-rose-400 hover:bg-rose-900/60"
          >
            KAPLAMAYI TEMİZLE
          </button>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn bg-[#182032] px-4 py-2 font-pixel text-xs text-slate-200 hover:border-slate-400"
            >
              VAZGEÇ
            </button>
            <button
              type="button"
              onClick={() => onSave(draftPixels)}
              className="pixel-btn border-emerald-300 bg-emerald-500 px-5 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              KAPLAMAYI KAYDET
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
