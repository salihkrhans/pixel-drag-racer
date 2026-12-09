import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_W = 360;
const OUT_H = 220;

const PART_NAMES = [
  'ecu',
  'air-filter',
  'intake',
  'intercooler',
  'exhaust',
  'catalytic',
  'turbo',
  'engine',
  'camshaft',
  'pistons',
  'transmission',
  'flywheel',
  'clutch',
  'driveshaft',
  'suspension',
  'brakes',
  'tires',
  'weight',
  'nos',
];

function createStudioBackdropBuffer() {
  const buf = Buffer.alloc(OUT_W * OUT_H * 4);
  const cx = OUT_W * 0.5;
  const cy = OUT_H * 0.44;
  const rx = OUT_W * 0.56;
  const ry = OUT_H * 0.62;

  for (let y = 0; y < OUT_H; y++) {
    for (let x = 0; x < OUT_W; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const t = Math.max(0, Math.min(1, 1 - dist));
      // Subtle GT7 overhead softbox studio dark-slate gradient
      const glow = Math.pow(t, 1.5);
      // Slight ground floor horizon gradient at bottom 28%
      const floorFactor = y > OUT_H * 0.72 ? ((y - OUT_H * 0.72) / (OUT_H * 0.28)) * 0.25 : 0;

      const r = Math.round(16 + glow * 22 - floorFactor * 8);
      const g = Math.round(20 + glow * 26 - floorFactor * 9);
      const b = Math.round(28 + glow * 34 - floorFactor * 11);

      const idx = (y * OUT_W + x) * 4;
      buf[idx] = Math.max(8, Math.min(255, r));
      buf[idx + 1] = Math.max(10, Math.min(255, g));
      buf[idx + 2] = Math.max(14, Math.min(255, b));
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function createFloorShadowSvg() {
  return Buffer.from(
    `<svg width="${OUT_W}" height="${OUT_H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="s" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#05070b" stop-opacity="0.72"/>
          <stop offset="68%" stop-color="#05070b" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#05070b" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="${OUT_W / 2}" cy="${Math.round(OUT_H * 0.84)}" rx="${Math.round(
        OUT_W * 0.36
      )}" ry="${Math.round(OUT_H * 0.09)}" fill="url(#s)"/>
    </svg>`
  );
}

/**
 * Removes uniform light-grey / white studio background via 4-edge flood fill
 * with smooth alpha edge feathering (used for isolated white/grey hardware photos).
 */
async function cutOutLightBackground(inputPath) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isBg = (pxIdx) => {
    const i = pxIdx * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC >= 188 && maxC - minC <= 22;
  };

  for (let x = 0; x < w; x++) {
    if (isBg(x)) {
      visited[x] = 1;
      queue[tail++] = x;
    }
    const bottom = (h - 1) * w + x;
    if (!visited[bottom] && isBg(bottom)) {
      visited[bottom] = 1;
      queue[tail++] = bottom;
    }
  }
  for (let y = 0; y < h; y++) {
    const left = y * w;
    if (!visited[left] && isBg(left)) {
      visited[left] = 1;
      queue[tail++] = left;
    }
    const right = y * w + (w - 1);
    if (!visited[right] && isBg(right)) {
      visited[right] = 1;
      queue[tail++] = right;
    }
  }

  while (head < tail) {
    const p = queue[head++];
    data[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0 && !visited[p - 1] && isBg(p - 1)) {
      visited[p - 1] = 1;
      queue[tail++] = p - 1;
    }
    if (x + 1 < w && !visited[p + 1] && isBg(p + 1)) {
      visited[p + 1] = 1;
      queue[tail++] = p + 1;
    }
    if (y > 0 && !visited[p - w] && isBg(p - w)) {
      visited[p - w] = 1;
      queue[tail++] = p - w;
    }
    if (y + 1 < h && !visited[p + w] && isBg(p + w)) {
      visited[p + w] = 1;
      queue[tail++] = p + w;
    }
  }

  // Smooth circular trim for round pull-type clutch cover so light anti-aliased edge melts cleanly
  const minDim = Math.min(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const outerR = minDim * 0.485;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const d = Math.hypot(x - cx, y - cy);
      if (d > outerR) {
        data[idx * 4 + 3] = 0;
      }
      if (data[idx * 4 + 3] > 0) {
        // Darken overly bright edge fringe pixels gently toward brushed metal
        const r = data[idx * 4];
        const g = data[idx * 4 + 1];
        const b = data[idx * 4 + 2];
        if (Math.min(r, g, b) > 196 && Math.max(r, g, b) - Math.min(r, g, b) < 16) {
          data[idx * 4 + 3] = Math.min(data[idx * 4 + 3], 60);
        }
      }
    }
  }

  return sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 10 })
    .resize(Math.round(OUT_W * 0.74), Math.round(OUT_H * 0.82), {
      fit: 'inside',
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();
}

/**
 * Applies smooth elliptical fade so studio/photo crops merge cleanly into the GT7 dark charcoal card.
 */
async function featherIntoStudio(
  buffer,
  { rxRatio = 0.48, ryRatio = 0.46, padX = 18, padY = 12, fit = 'cover' } = {}
) {
  const targetW = OUT_W - padX * 2;
  const targetH = OUT_H - padY * 2;
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .resize(targetW, targetH, {
      fit,
      position: 'centre',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rx = w * rxRatio;
  const ry = h * ryRatio;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      let alpha = 255;
      if (d > 0.58) {
        const t = Math.min(1, (d - 0.58) / 0.4);
        alpha = Math.round(255 * Math.pow(1 - t, 1.65));
      }
      const idx = (y * w + x) * 4;
      data[idx + 3] = Math.min(data[idx + 3], alpha);
    }
  }

  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/**
 * Circular mask isolating round hardware such as racing slick tires.
 */
async function cutCircleSubject(inputPath, radiusScale = 0.43) {
  const size = Math.round(OUT_H * 0.84);
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .resize(size, size, { fit: 'cover', position: 'centre' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.min(w, h) * radiusScale;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      let alpha = 255;
      if (dist > maxR) {
        alpha = 0;
      } else if (dist > maxR - 4) {
        alpha = Math.round(255 * (1 - (dist - (maxR - 4)) / 4));
      }
      data[(y * w + x) * 4 + 3] = alpha;
    }
  }

  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function processPart(partName, rawDir, outDir) {
  const candidates = [`${partName}.jpg`, `${partName}.png`, `${partName}.webp`];
  let inputFile = null;
  for (const c of candidates) {
    const p = path.join(rawDir, c);
    try {
      await fs.access(p);
      inputFile = p;
      break;
    } catch {
      // continue
    }
  }

  if (partName === 'weight') {
    const alt = path.join(rawDir, 'weight_alt.jpg');
    try {
      await fs.access(alt);
      inputFile = alt;
    } catch {
      // keep weight.png
    }
  }

  if (!inputFile) {
    throw new Error(`Missing raw source asset for part "${partName}" in ${rawDir}`);
  }

  const backdrop = createStudioBackdropBuffer();
  const shadowSvg = createFloorShadowSvg();
  let foregroundPng;

  if (partName === 'clutch') {
    foregroundPng = await cutOutLightBackground(inputFile);
  } else if (partName === 'tires') {
    foregroundPng = await cutCircleSubject(inputFile, 0.44);
  } else if (partName === 'brakes') {
    const meta = await sharp(inputFile).metadata();
    const cropped = await sharp(inputFile)
      .extract({
        left: Math.round((meta.width || 960) * 0.14),
        top: Math.round((meta.height || 720) * 0.18),
        width: Math.round((meta.width || 960) * 0.52),
        height: Math.round((meta.height || 720) * 0.62),
      })
      .modulate({ saturation: 1.05, brightness: 0.96 })
      .toBuffer();
    foregroundPng = await featherIntoStudio(cropped, {
      rxRatio: 0.46,
      ryRatio: 0.45,
      padX: 36,
      padY: 10,
      fit: 'inside',
    });
  } else if (partName === 'nos') {
    const meta = await sharp(inputFile).metadata();
    const cropped = await sharp(inputFile)
      .extract({
        left: 0,
        top: Math.round((meta.height || 640) * 0.04),
        width: Math.round((meta.width || 960) * 0.78),
        height: Math.round((meta.height || 640) * 0.9),
      })
      .toBuffer();
    foregroundPng = await featherIntoStudio(cropped, {
      rxRatio: 0.47,
      ryRatio: 0.46,
      padX: 18,
      padY: 10,
      fit: 'inside',
    });
  } else if (partName === 'transmission') {
    const cropped = await sharp(inputFile)
      .modulate({ saturation: 0.9, brightness: 0.95 })
      .toBuffer();
    foregroundPng = await featherIntoStudio(cropped, {
      rxRatio: 0.47,
      ryRatio: 0.46,
      padX: 18,
      padY: 14,
      fit: 'inside',
    });
  } else if (partName === 'weight' && inputFile.endsWith('weight_alt.jpg')) {
    const meta = await sharp(inputFile).metadata();
    const cropped = await sharp(inputFile)
      .extract({
        left: Math.round((meta.width || 960) * 0.06),
        top: Math.round((meta.height || 720) * 0.04),
        width: Math.round((meta.width || 960) * 0.44),
        height: Math.round((meta.height || 720) * 0.92),
      })
      .modulate({ saturation: 0.88, brightness: 0.96 })
      .toBuffer();
    foregroundPng = await featherIntoStudio(cropped, {
      rxRatio: 0.45,
      ryRatio: 0.47,
      padX: 54,
      padY: 8,
      fit: 'inside',
    });
  } else {
    // AI-generated studio shots already on dark charcoal studio backdrop
    const cropped = await sharp(inputFile).trim({ threshold: 14 }).toBuffer();
    foregroundPng = await featherIntoStudio(cropped, {
      rxRatio: 0.48,
      ryRatio: 0.46,
      padX: 10,
      padY: 6,
    });
  }

  const outPath = path.join(outDir, `${partName}.webp`);
  await sharp(backdrop, { raw: { width: OUT_W, height: OUT_H, channels: 4 } })
    .composite([
      { input: shadowSvg, top: 0, left: 0 },
      { input: foregroundPng, gravity: 'center' },
    ])
    .sharpen({ sigma: 0.7 })
    .webp({ quality: 90, effort: 5 })
    .toFile(outPath);

  return outPath;
}

async function buildContactSheet(outDir, sheetPath) {
  const cols = 5;
  const rows = 4;
  const pad = 10;
  const cellW = OUT_W;
  const cellH = OUT_H;
  const totalW = cols * cellW + (cols + 1) * pad;
  const totalH = rows * cellH + (rows + 1) * pad;

  const composites = [];
  for (let idx = 0; idx < PART_NAMES.length; idx++) {
    const name = PART_NAMES[idx];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const left = pad + col * (cellW + pad);
    const top = pad + row * (cellH + pad);
    const webpPath = path.join(outDir, `${name}.webp`);
    const tile = await sharp(webpPath).png().toBuffer();
    composites.push({ input: tile, left, top });

    const labelSvg = Buffer.from(
      `<svg width="160" height="24" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="160" height="22" rx="4" fill="#000000" fill-opacity="0.72"/>
        <text x="8" y="15" font-family="monospace" font-size="13" font-weight="bold" fill="#fde047">${name}</text>
      </svg>`
    );
    composites.push({ input: labelSvg, left: left + 6, top: top + 6 });
  }

  await sharp({
    create: {
      width: totalW,
      height: totalH,
      channels: 4,
      background: { r: 10, g: 13, b: 19, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(sheetPath);
}

async function main() {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf('--input');
  const sheetIdx = args.indexOf('--sheet');

  const rawDir =
    inputIdx >= 0 && args[inputIdx + 1]
      ? path.resolve(args[inputIdx + 1])
      : path.resolve('assets/raw-gt-parts');
  const outDir = path.resolve('public/sprites/gt-parts');
  await fs.mkdir(outDir, { recursive: true });

  for (const part of PART_NAMES) {
    const p = await processPart(part, rawDir, outDir);
    console.log(`Processed: ${part} -> ${path.relative(process.cwd(), p)}`);
  }

  if (sheetIdx >= 0 && args[sheetIdx + 1]) {
    const sheetPath = path.resolve(args[sheetIdx + 1]);
    await fs.mkdir(path.dirname(sheetPath), { recursive: true });
    await buildContactSheet(outDir, sheetPath);
    console.log(`Contact sheet saved: ${sheetPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
