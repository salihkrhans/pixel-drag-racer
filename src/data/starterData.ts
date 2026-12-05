import { STOCK_EQUIPPED_PART_IDS } from './partsCatalog';
import type {
  Car,
  PaintColorId,
  PaintPreset,
  PlayerState,
  WheelPreset,
  WheelStyleId,
} from '../types/game';

export const DEFAULT_GEAR_RATIOS: [number, number, number, number, number, number] = [
  3.23, 2.105, 1.458, 1.107, 0.848, 0.692,
];
export const DEFAULT_FINAL_DRIVE = 4.4;

export const PAINT_PRESETS: PaintPreset[] = [
  {
    id: 'championship-white',
    name: 'Şampanya Beyazı',
    labelTr: 'Şampanya Beyazı',
    swatchHex: '#e6e3d8',
    palette: {
      specular: '#f8f7f2',
      highlight: '#ebe8dd',
      base: '#d4d0c3',
      shadow: '#9a9688',
      deepShadow: '#58554c',
    },
  },
  {
    id: 'midnight-purple',
    name: 'Gece Moru Sedef',
    labelTr: 'Gece Moru Sedef',
    swatchHex: '#3f1e5c',
    palette: {
      specular: '#9d7cc7',
      highlight: '#64388d',
      base: '#3f1e5c',
      shadow: '#26103b',
      deepShadow: '#130720',
    },
  },
  {
    id: 'bayside-blue',
    name: 'Körfez Metalik Mavi',
    labelTr: 'Körfez Metalik Mavi',
    swatchHex: '#184f9e',
    palette: {
      specular: '#7db4f2',
      highlight: '#3574cc',
      base: '#184f9e',
      shadow: '#0e3269',
      deepShadow: '#071a38',
    },
  },
  {
    id: 'milano-red',
    name: 'Rosso Corsa Kırmızısı',
    labelTr: 'Rosso Corsa Kırmızısı',
    swatchHex: '#ad1b22',
    palette: {
      specular: '#e87c76',
      highlight: '#cf2d32',
      base: '#ad1b22',
      shadow: '#730f15',
      deepShadow: '#3d070b',
    },
  },
  {
    id: 'sunburst-yellow',
    name: 'İngiliz Yarış Yeşili',
    labelTr: 'İngiliz Yarış Yeşili',
    swatchHex: '#14452f',
    palette: {
      specular: '#6fa88d',
      highlight: '#27694b',
      base: '#14452f',
      shadow: '#0c2b1d',
      deepShadow: '#06170f',
    },
  },
  {
    id: 'gunmetal-grey',
    name: 'Füme Metalik Gri',
    labelTr: 'Füme Metalik Gri',
    swatchHex: '#464e59',
    palette: {
      specular: '#9ca7b8',
      highlight: '#687382',
      base: '#464e59',
      shadow: '#2c323b',
      deepShadow: '#161a20',
    },
  },
];

export const PAINT_PRESET_MAP: Record<PaintColorId, PaintPreset> = PAINT_PRESETS.reduce(
  (acc, preset) => {
    acc[preset.id] = preset;
    return acc;
  },
  {} as Record<PaintColorId, PaintPreset>
);

export const WHEEL_PRESETS: WheelPreset[] = [
  {
    id: 'te37-6spoke',
    name: '5 Kollu Yarış',
    labelTr: '5 Kollu Yarış',
    subtitleTr: 'Bronz Dövme Jant',
    rimHex: '#c79752',
    spokeHex: '#a97a3a',
    accentHex: '#f0cf92',
  },
  {
    id: 'bbs-mesh',
    name: 'Çok Kollu Mesh',
    labelTr: 'Çok Kollu Mesh',
    subtitleTr: 'Klasik Krom Dudak',
    rimHex: '#e2e8f0',
    spokeHex: '#cbd5e1',
    accentHex: '#d9a431',
  },
  {
    id: 'deep-5spoke',
    name: 'Derin Ofset Klasik',
    labelTr: 'Derin Ofset Klasik',
    subtitleTr: 'Derin Çanak Füme',
    rimHex: '#dbe4ef',
    spokeHex: '#6b7788',
    accentHex: '#ef4444',
  },
];

export const WHEEL_PRESET_MAP: Record<WheelStyleId, WheelPreset> = WHEEL_PRESETS.reduce(
  (acc, preset) => {
    acc[preset.id] = preset;
    return acc;
  },
  {} as Record<WheelStyleId, WheelPreset>
);

export const RIDE_HEIGHT_MIN_PX = -4;
export const RIDE_HEIGHT_MAX_PX = 4;

export const STARTER_CAR: Car = {
  id: 'car-kanjo-1994',
  name: '1994 Kanjo Coupe',
  year: 1994,
  chassisCode: 'EJ1-R',
  bodyStyle: 'kanjo-coupe',
  drivetrain: 'FWD',
  weightKg: 1065,
  dragCoefficient: 0.31,
  frontalAreaM2: 1.92,
  wheelRadiusM: 0.305,
  performanceClass: 'D',
  performanceRating: 120,
  engine: {
    id: 'eng-b16b-kanjo',
    name: '1.6L DOHC V-Cam I4',
    code: 'K16A-R',
    displacementCc: 1595,
    aspiration: 'NA',
    idleRpm: 950,
    redlineRpm: 8400,
    maxRpm: 8800,
    peakHorsepower: 185,
    peakTorqueNm: 176,
    torqueCurve: [
      { rpm: 1000, torqueNm: 108 },
      { rpm: 2000, torqueNm: 124 },
      { rpm: 3000, torqueNm: 138 },
      { rpm: 4000, torqueNm: 147 },
      { rpm: 5000, torqueNm: 154 },
      { rpm: 5800, torqueNm: 168 },
      { rpm: 6500, torqueNm: 174 },
      { rpm: 7200, torqueNm: 176 },
      { rpm: 7800, torqueNm: 171 },
      { rpm: 8200, torqueNm: 162 },
      { rpm: 8600, torqueNm: 145 },
      { rpm: 8800, torqueNm: 128 },
    ],
  },
  gearbox: {
    id: 'gb-6spd-close',
    name: '6 İleri Yakın Oranlı Şanzıman',
    gearRatios: [...DEFAULT_GEAR_RATIOS],
    finalDrive: DEFAULT_FINAL_DRIVE,
    shiftTimeMs: 135,
    drivetrainEfficiency: 0.88,
  },
  installedParts: {
    intake: {
      id: 'intake-stock',
      name: 'Standart Hava Kutusu',
      tier: 'Stock',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
    exhaust: {
      id: 'exhaust-kanjo',
      name: 'Stok Egzoz',
      tier: 'Stock',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
    ecu: {
      id: 'ecu-stock',
      name: 'Fabrika OBD1 Beyni',
      tier: 'Stock',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
    suspension: {
      id: 'susp-coilover-street',
      name: 'Ayarlanabilir Sokak Coilover',
      tier: 'Street',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
    tires: {
      id: 'tires-street-radial',
      name: 'Sokak Lastiği',
      tier: 'Stock',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
    brakes: {
      id: 'brakes-sport-caliper',
      name: 'Kanallı Disk + Kırmızı Kaliper',
      tier: 'Street',
      weightDeltaKg: 0,
      powerBonusHp: 0,
    },
  },
  equippedPartIds: { ...STOCK_EQUIPPED_PART_IDS },
  ownedPartIds: Object.values(STOCK_EQUIPPED_PART_IDS),
  visual: {
    paintColorId: 'championship-white',
    wheelStyleId: 'te37-6spoke',
    rideHeightPx: 0,
    caliperColor: '#dc2626',
    headlightsOn: false,
    carbonWingEnabled: false,
  },
  liveryPixels: {},
};

/**
 * Fair, physics-driven D-Class AI Rival with its own realistic torque curve,
 * mass, drag coefficient, and close-ratio 6-speed gearbox (no rubber-banding).
 */
export function createDClassRivalCar(playerPaintId: PaintColorId): Car {
  const rivalPaint: PaintColorId =
    playerPaintId === 'bayside-blue' ? 'milano-red' : 'bayside-blue';

  return {
    id: 'rival-d-wangan-1993',
    name: '1993 Wangan Coupe',
    year: 1993,
    chassisCode: 'S13-D',
    bodyStyle: 'silvia-s14',
    drivetrain: 'RWD',
    weightKg: 1095,
    dragCoefficient: 0.32,
    frontalAreaM2: 1.94,
    wheelRadiusM: 0.305,
    performanceClass: 'D',
    performanceRating: 118,
    engine: {
      id: 'eng-sr18-rival',
      name: '1.8L DOHC Sıralı 4',
      code: 'W18-DE',
      displacementCc: 1798,
      aspiration: 'NA',
      idleRpm: 900,
      redlineRpm: 8000,
      maxRpm: 8400,
      peakHorsepower: 178,
      peakTorqueNm: 173,
      torqueCurve: [
        { rpm: 1000, torqueNm: 110 },
        { rpm: 2000, torqueNm: 126 },
        { rpm: 3000, torqueNm: 140 },
        { rpm: 4000, torqueNm: 152 },
        { rpm: 5000, torqueNm: 162 },
        { rpm: 5800, torqueNm: 169 },
        { rpm: 6500, torqueNm: 173 },
        { rpm: 7100, torqueNm: 169 },
        { rpm: 7600, torqueNm: 161 },
        { rpm: 8000, torqueNm: 150 },
        { rpm: 8400, torqueNm: 132 },
      ],
    },
    gearbox: {
      id: 'gb-rival-6spd',
      name: '6 İleri Spor Şanzıman',
      gearRatios: [3.18, 2.08, 1.44, 1.09, 0.85, 0.70],
      finalDrive: 4.3,
      shiftTimeMs: 165,
      drivetrainEfficiency: 0.87,
    },
    installedParts: {
      intake: {
        id: 'rival-intake',
        name: 'Açık Hava Filtresi',
        tier: 'Street',
        weightDeltaKg: -1,
        powerBonusHp: 3,
      },
      exhaust: {
        id: 'rival-exhaust',
        name: 'Paslanmaz Spor Egzoz',
        tier: 'Street',
        weightDeltaKg: -3,
        powerBonusHp: 4,
      },
      ecu: {
        id: 'rival-ecu',
        name: 'Standart ECU',
        tier: 'Stock',
        weightDeltaKg: 0,
        powerBonusHp: 0,
      },
      suspension: {
        id: 'rival-susp',
        name: 'Alçaltma Yayları',
        tier: 'Street',
        weightDeltaKg: -2,
        powerBonusHp: 0,
      },
      tires: {
        id: 'rival-tires',
        name: '205/50R15 Spor Radyal',
        tier: 'Stock',
        weightDeltaKg: 0,
        powerBonusHp: 0,
      },
      brakes: {
        id: 'rival-brakes',
        name: 'Spor Fren Kiti',
        tier: 'Street',
        weightDeltaKg: -1,
        powerBonusHp: 0,
      },
    },
    equippedPartIds: { ...STOCK_EQUIPPED_PART_IDS },
    ownedPartIds: Object.values(STOCK_EQUIPPED_PART_IDS),
    visual: {
      paintColorId: rivalPaint,
      wheelStyleId: 'bbs-mesh',
      rideHeightPx: -1,
      caliperColor: '#eab308',
      headlightsOn: true,
      carbonWingEnabled: false,
    },
  };
}

export function createInitialPlayerState(): PlayerState {
  return {
    profileName: 'KANJO SÜRÜCÜSÜ',
    cash: 5000,
    activeCarId: STARTER_CAR.id,
    garageCars: [
      {
        ...STARTER_CAR,
        gearbox: {
          ...STARTER_CAR.gearbox,
          gearRatios: [...STARTER_CAR.gearbox.gearRatios],
        },
        equippedPartIds: { ...STARTER_CAR.equippedPartIds },
        ownedPartIds: [...STARTER_CAR.ownedPartIds],
        visual: { ...STARTER_CAR.visual },
        liveryPixels: {},
      },
    ],
    defeatedBossIds: [],
    soundEnabled: true,
    garageTheme: 'workshop',
    stats: {
      racesRun: 0,
      wins: 0,
      bestQuarterMileSec: null,
      topSpeedKmh: 0,
      tournamentsWon: 0,
    },
  };
}
