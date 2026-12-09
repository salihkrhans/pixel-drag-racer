/**
 * Per-car headlight & taillight calibration validator and contact-sheet renderer.
 * Checks all 21 blueprints (19 PNG sprites) in src/graphics/carBlueprints.ts
 * against public/sprites/cars/*.png so every light center stays inside the opaque hull.
 *
 * Usage:
 *   node scripts/calibrateCarLights.mjs
 *   node scripts/calibrateCarLights.mjs --render-sheet path/to/audit.png
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const BLUEPRINTS_PATH = path.join(ROOT, 'src', 'graphics', 'carBlueprints.ts');
const SPRITES_DIR = path.join(ROOT, 'public', 'sprites', 'cars');

function parseBlueprints(source) {
  const entries = [];
  const blockRe =
    /'([\w-]+)':\s*\{\s*[\s\S]*?spriteId:\s*'([\w-]+)'[\s\S]*?headlightX:\s*(\d+)[\s\S]*?headlightY:\s*(\d+)[\s\S]*?headlightH:\s*(\d+)[\s\S]*?headlightTone:\s*'(halogen|xenon)'[\s\S]*?taillightX:\s*(\d+)[\s\S]*?taillightY:\s*(\d+)[\s\S]*?taillightW:\s*(\d+)[\s\S]*?taillightH:\s*(\d+)/g;

  let m;
  while ((m = blockRe.exec(source)) !== null) {
    entries.push({
      id: m[1],
      spriteId: m[2],
      headlightX: Number(m[3]),
      headlightY: Number(m[4]),
      headlightH: Number(m[5]),
      headlightTone: m[6],
      taillightX: Number(m[7]),
      taillightY: Number(m[8]),
      taillightW: Number(m[9]),
      taillightH: Number(m[10]),
    });
  }
  return entries;
}

async function analyzeSprite(entry) {
  const pngPath = path.join(SPRITES_DIR, `${entry.spriteId}.png`);
  const { data, info } = await sharp(pngPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const hlAlpha = data[(entry.headlightY * w + entry.headlightX) * 4 + 3];
  const tlAlpha = data[(entry.taillightY * w + entry.taillightX) * 4 + 3];

  const issues = [];
  if (entry.headlightX < minX + 4 || entry.headlightX > maxX - 3) {
    issues.push(`headlightX=${entry.headlightX} outside silhouette [${minX}..${maxX}]`);
  }
  if (hlAlpha < 100) {
    issues.push(`headlight (${entry.headlightX},${entry.headlightY}) alpha=${hlAlpha} < 100`);
  }
  if (entry.taillightX < minX + 2 || entry.taillightX > maxX - 10) {
    issues.push(`taillightX=${entry.taillightX} outside rear hull [${minX}..${maxX}]`);
  }
  if (tlAlpha < 100) {
    issues.push(`taillight (${entry.taillightX},${entry.taillightY}) alpha=${tlAlpha} < 100`);
  }

  return { entry, pngPath, minX, maxX, minY, maxY, hlAlpha, tlAlpha, issues };
}

function buildOverlaySvg(tileW, tileH, bp, sc, ox, oy) {
  const hlX = ox + bp.headlightX * sc;
  const hlY = oy + bp.headlightY * sc;
  const hlH = bp.headlightH * sc;
  const tlX = ox + bp.taillightX * sc;
  const tlY = oy + bp.taillightY * sc;
  const tlW = bp.taillightW * sc;
  const tlH = bp.taillightH * sc;
  const gY = oy + 300 * sc;

  const isXenon = bp.headlightTone === 'xenon';
  const beamCore = isXenon ? '#e6f5ff' : '#fff0c8';
  const beamEdge = isXenon ? '#a8d8ff' : '#ffd080';

  const defs = `
    <radialGradient id="hg_${bp.spriteId}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="40%" stop-color="${beamCore}" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="${beamEdge}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="tg_${bp.spriteId}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ff6b6b" stop-opacity="0.95"/>
      <stop offset="38%" stop-color="#ff2424" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#dc2626" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rw_${bp.spriteId}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${beamCore}" stop-opacity="0.34"/>
      <stop offset="65%" stop-color="${beamEdge}" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="${beamEdge}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bm_${bp.spriteId}" x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stop-color="${beamCore}" stop-opacity="0.52"/>
      <stop offset="45%" stop-color="${beamEdge}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${beamEdge}" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="tr_${bp.spriteId}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ef4444" stop-opacity="0.36"/>
      <stop offset="100%" stop-color="#ef4444" stop-opacity="0"/>
    </radialGradient>
  `;

  const beamLen = 138;
  const shapes = `
    <ellipse cx="${hlX + beamLen * 0.52}" cy="${gY}" rx="${beamLen * 0.56}" ry="14" fill="url(#rw_${bp.spriteId})"/>
    <ellipse cx="${hlX + beamLen * 0.42}" cy="${hlY + 9}" rx="${beamLen * 0.46}" ry="${16 + hlH * 0.5}" fill="url(#bm_${bp.spriteId})"/>
    <ellipse cx="${hlX}" cy="${hlY}" rx="${hlH * 0.85}" ry="${hlH * 0.72}" fill="url(#hg_${bp.spriteId})"/>
    <ellipse cx="${tlX - 18}" cy="${gY}" rx="34" ry="8" fill="url(#tr_${bp.spriteId})"/>
    <ellipse cx="${tlX - 8}" cy="${tlY}" rx="${tlW * 1.1 + 12}" ry="${tlH * 0.85 + 8}" fill="url(#tg_${bp.spriteId})"/>
    <rect x="${tlX - tlW * 0.5}" y="${tlY - tlH * 0.5}" width="${tlW}" height="${tlH}" rx="${Math.max(2, tlW * 0.25)}" fill="#ff3b3b" fill-opacity="0.88"/>
    <rect x="${tlX - tlW * 0.3}" y="${tlY - tlH * 0.3}" width="${Math.max(2, tlW * 0.6)}" height="${Math.max(2, tlH * 0.6)}" rx="1.5" fill="#ffb4b4" fill-opacity="0.9"/>
    <text x="${ox + 8}" y="${oy + 16}" fill="#e2e8f0" font-size="11" font-family="monospace" font-weight="bold">${bp.spriteId} (${bp.headlightTone})</text>
    <rect x="${ox}" y="${oy}" width="${tileW}" height="${tileH}" fill="none" stroke="#334155" stroke-width="1"/>
  `;

  return { defs, shapes };
}

async function main() {
  const source = fs.readFileSync(BLUEPRINTS_PATH, 'utf8');
  const blueprints = parseBlueprints(source);
  if (blueprints.length < 19) {
    throw new Error(`Expected >= 19 parsed blueprints, got ${blueprints.length}`);
  }

  let failed = 0;
  const uniqueBySprite = new Map();
  for (const bp of blueprints) {
    const res = await analyzeSprite(bp);
    if (!uniqueBySprite.has(bp.spriteId)) {
      uniqueBySprite.set(bp.spriteId, res);
    }
    if (res.issues.length > 0) {
      failed++;
      console.error(`FAIL ${bp.id} (${bp.spriteId}):`, res.issues.join('; '));
    } else {
      console.log(
        `OK   ${bp.id.padEnd(14)} HL(${bp.headlightX},${bp.headlightY} h=${bp.headlightH} a=${res.hlAlpha}) TL(${bp.taillightX},${bp.taillightY} ${bp.taillightW}x${bp.taillightH} a=${res.tlAlpha}) [${bp.headlightTone}]`
      );
    }
  }

  const sheetFlagIdx = process.argv.indexOf('--render-sheet');
  if (sheetFlagIdx !== -1 && process.argv[sheetFlagIdx + 1]) {
    const outPath = process.argv[sheetFlagIdx + 1];
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const list = Array.from(uniqueBySprite.values());
    const cols = 4;
    const rows = Math.ceil(list.length / cols);
    const sc = 0.36;
    const tileW = Math.round(960 * sc + 160);
    const tileH = Math.round(324 * sc + 38);
    const composites = [];
    const defs = [];
    const shapes = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = col * tileW;
      const oy = row * tileH;
      const spriteOy = oy + 14;
      const roadY = spriteOy + Math.round(300 * sc);

      shapes.push(`<rect x="${ox}" y="${oy}" width="${tileW}" height="${tileH}" fill="#0a0f1c"/>`);
      shapes.push(`<rect x="${ox}" y="${roadY}" width="${tileW}" height="${tileH - (roadY - oy)}" fill="#161c2a"/>`);
      shapes.push(`<line x1="${ox}" y1="${roadY}" x2="${ox + tileW}" y2="${roadY}" stroke="#475569" stroke-width="1"/>`);

      const resized = await sharp(item.pngPath)
        .resize(Math.round(960 * sc), Math.round(324 * sc))
        .png()
        .toBuffer();
      composites.push({ input: resized, left: ox + 24, top: spriteOy });

      const ov = buildOverlaySvg(tileW, tileH, item.entry, sc, ox + 24, spriteOy);
      defs.push(ov.defs);
      shapes.push(ov.shapes);
    }

    const bgSvg = `<svg width="${cols * tileW}" height="${rows * tileH}" xmlns="http://www.w3.org/2000/svg">${shapes.filter((s) => s.includes('line') || s.includes('#0a0f1c') || s.includes('#161c2a')).join('')}</svg>`;
    const fgSvg = `<svg width="${cols * tileW}" height="${rows * tileH}" xmlns="http://www.w3.org/2000/svg"><defs>${defs.join('')}</defs>${shapes.filter((s) => !s.includes('#0a0f1c') && !s.includes('#161c2a')).join('')}</svg>`;

    await sharp({
      create: { width: cols * tileW, height: rows * tileH, channels: 4, background: { r: 10, g: 15, b: 28, alpha: 1 } },
    })
      .composite([{ input: Buffer.from(bgSvg), left: 0, top: 0 }, ...composites, { input: Buffer.from(fgSvg), left: 0, top: 0 }])
      .png()
      .toFile(outPath);
    console.log(`Rendered visual audit sheet (${list.length} cars) -> ${outPath}`);
  }

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
