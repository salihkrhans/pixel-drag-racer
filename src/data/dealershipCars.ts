import { PARTS_CATALOG, STOCK_EQUIPPED_PART_IDS } from './partsCatalog';
import { STARTER_CAR } from './starterData';
import type {
  Car,
  CarBodyStyle,
  CarBrand,
  DealershipCarListing,
  DealershipRegion,
  PaintColorId,
  UsedCarConditionId,
  UsedCarListing,
  UsedMarketState,
} from '../types/game';

export const USED_MARKET_REFRESH_RACES = 3;
export const USED_MARKET_MANUAL_REFRESH_COST = 250;

export const DEALERSHIP_BRANDS: readonly CarBrand[] = [
  'HONDA',
  'NISSAN',
  'TOYOTA',
  'MAZDA',
  'MITSUBISHI',
  'BMW',
  'PORSCHE',
  'DODGE',
  'FORD',
  'FIAT',
  'OPEL',
] as const;

export function inferCarBrand(bodyStyle: CarBodyStyle): CarBrand {
  switch (bodyStyle) {
    case 'kanjo-coupe':
    case 'civic-hatch':
    case 'civic-fd2':
    case 'nsx-r':
      return 'HONDA';
    case 'silvia-s14':
    case 'silvia-s15':
    case 'skyline-r32':
    case 'skyline-gtr':
      return 'NISSAN';
    case 'supra-rz':
      return 'TOYOTA';
    case 'rx7-fd':
      return 'MAZDA';
    case 'evo-vii':
      return 'MITSUBISHI';
    case 'e30-coupe':
    case 'm3-e46':
      return 'BMW';
    case 'porsche-930':
      return 'PORSCHE';
    case 'charger-v8':
      return 'DODGE';
    case 'foxbody-v8':
    case 'ford-transit':
      return 'FORD';
    case 'fiat-uno':
    case 'fiat-fiorino':
    case 'fiat-linea':
      return 'FIAT';
    case 'opel-corsa':
      return 'OPEL';
  }
}

export const DEALERSHIP_REGION_LABELS_TR: Record<DealershipRegion | 'ALL', string> = {
  ALL: 'TÜMÜ',
  JDM: 'ASYA (JDM)',
  EU: 'AVRUPA (EU)',
  US: 'AMERİKA (US)',
};

const PARTS_PRICE_MAP: Record<string, number> = PARTS_CATALOG.reduce(
  (acc, part) => {
    acc[part.id] = part.price;
    return acc;
  },
  {} as Record<string, number>
);

function createStockDealershipCar(
  spec: Omit<Car, 'installedParts' | 'equippedPartIds' | 'ownedPartIds'>,
  baseValue: number
): Car {
  return {
    ...spec,
    baseValue,
    installedParts: STARTER_CAR.installedParts,
    equippedPartIds: { ...STOCK_EQUIPPED_PART_IDS },
    ownedPartIds: Object.values(STOCK_EQUIPPED_PART_IDS),
  };
}

/**
 * 17-Car Regional Dealership Catalog:
 * - ASYA (JDM): 7 iconic Japanese performance machines
 * - AVRUPA (EU): 8 European street icons, sleepers & precision coupes
 * - AMERİKA (US): 2 raw American V8 drag icons
 */
export const DEALERSHIP_CARS: DealershipCarListing[] = [
  // =========================================================================
  // ASYA (JDM) — 7 VEHICLES
  // =========================================================================
  {
    id: 'dealer-s15-1998',
    brand: 'NISSAN',
    region: 'JDM',
    price: 7400,
    engineLayoutTr: '2.0L Turbo Sıralı 4',
    taglineTr:
      'Keskin şasi dengesi ve yüksek torklu SR20DET turbo motoruyla sokak ve drag pistlerinin favori RWD coupe’si.',
    factoryPaints: [
      'bayside-blue',
      'championship-white',
      'milano-red',
      'midnight-purple',
      'gunmetal-grey',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-s15-1998',
        name: '1998 Silvia S15 Spec-R',
        year: 1998,
        chassisCode: 'S15-R',
        bodyStyle: 'silvia-s15',
        drivetrain: 'RWD',
        weightKg: 1180,
        dragCoefficient: 0.29,
        frontalAreaM2: 1.92,
        wheelRadiusM: 0.308,
        performanceClass: 'C',
        performanceRating: 265,
        engine: {
          id: 'eng-sr20det-s15',
          name: '2.0L Turbo Sıralı 4',
          code: 'SR20DET',
          displacementCc: 1998,
          aspiration: 'Turbo',
          idleRpm: 880,
          redlineRpm: 7800,
          maxRpm: 8200,
          peakHorsepower: 310,
          peakTorqueNm: 335,
          torqueCurve: [
            { rpm: 1000, torqueNm: 165 },
            { rpm: 2000, torqueNm: 210 },
            { rpm: 3000, torqueNm: 275 },
            { rpm: 4000, torqueNm: 320 },
            { rpm: 5000, torqueNm: 335 },
            { rpm: 6000, torqueNm: 325 },
            { rpm: 7000, torqueNm: 305 },
            { rpm: 7600, torqueNm: 285 },
            { rpm: 8100, torqueNm: 245 },
          ],
        },
        gearbox: {
          id: 'gb-s15-6spd',
          name: '6 İleri Spec-R RWD Şanzıman',
          gearRatios: [3.18, 2.04, 1.41, 1.07, 0.84, 0.68],
          finalDrive: 3.9,
          shiftTimeMs: 130,
          drivetrainEfficiency: 0.88,
        },
        visual: {
          paintColorId: 'bayside-blue',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -2,
          caliperColor: '#ef4444',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      7400
    ),
  },
  {
    id: 'dealer-rx7-1997',
    brand: 'MAZDA',
    region: 'JDM',
    price: 11000,
    engineLayoutTr: '1.3L Çift Rotor Çift Turbo',
    taglineTr:
      'Çift rotorlu Wankel çığlığı! 9.000 devir limiti ve jilet gibi aerodinami ile otoyol avcısı.',
    factoryPaints: [
      'sunburst-yellow',
      'milano-red',
      'championship-white',
      'midnight-purple',
      'gunmetal-grey',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-rx7-1997',
        name: '1997 Dorito RX-7 FD',
        year: 1997,
        chassisCode: 'FD3S',
        bodyStyle: 'rx7-fd',
        drivetrain: 'RWD',
        weightKg: 1160,
        dragCoefficient: 0.28,
        frontalAreaM2: 1.88,
        wheelRadiusM: 0.31,
        performanceClass: 'C',
        performanceRating: 330,
        engine: {
          id: 'eng-13b-rew',
          name: '1.3L Çift Rotor Çift Turbo',
          code: '13B-REW',
          displacementCc: 1308,
          aspiration: 'Turbo',
          idleRpm: 950,
          redlineRpm: 9000,
          maxRpm: 9400,
          peakHorsepower: 395,
          peakTorqueNm: 345,
          torqueCurve: [
            { rpm: 1000, torqueNm: 185 },
            { rpm: 2000, torqueNm: 220 },
            { rpm: 3000, torqueNm: 265 },
            { rpm: 4000, torqueNm: 305 },
            { rpm: 5000, torqueNm: 330 },
            { rpm: 6000, torqueNm: 345 },
            { rpm: 7000, torqueNm: 340 },
            { rpm: 8000, torqueNm: 330 },
            { rpm: 8800, torqueNm: 314 },
            { rpm: 9200, torqueNm: 280 },
          ],
        },
        gearbox: {
          id: 'gb-fd3s-6spd',
          name: '6 İleri Rotary Spor Şanzıman',
          gearRatios: [3.14, 2.02, 1.4, 1.06, 0.83, 0.67],
          finalDrive: 4.1,
          shiftTimeMs: 125,
          drivetrainEfficiency: 0.88,
        },
        visual: {
          paintColorId: 'sunburst-yellow',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -2,
          caliperColor: '#dc2626',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      11000
    ),
  },
  {
    id: 'dealer-fd2-2008',
    brand: 'HONDA',
    region: 'JDM',
    price: 13500,
    engineLayoutTr: '2.0L i-VTEC K20A Sıralı 4',
    taglineTr:
      '8.600 devire çığlık atarak çıkan atmosferik K20A efsanesi! Pist odaklı şasi, kilitli diferansiyel ve safkan Type-R tepkisi.',
    factoryPaints: [
      'championship-white',
      'milano-red',
      'bayside-blue',
      'gunmetal-grey',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-fd2-2008',
        name: '2008 Honda Civic FD2 Type-R',
        year: 2008,
        chassisCode: 'FD2-R',
        bodyStyle: 'civic-fd2',
        drivetrain: 'FWD',
        weightKg: 1270,
        dragCoefficient: 0.3,
        frontalAreaM2: 2.02,
        wheelRadiusM: 0.31,
        performanceClass: 'C',
        performanceRating: 218,
        engine: {
          id: 'eng-k20a-fd2',
          name: '2.0L i-VTEC K20A Sıralı 4',
          code: 'K20A-R',
          displacementCc: 1998,
          aspiration: 'NA',
          idleRpm: 900,
          redlineRpm: 8600,
          maxRpm: 9000,
          peakHorsepower: 225,
          peakTorqueNm: 215,
          torqueCurve: [
            { rpm: 1000, torqueNm: 138 },
            { rpm: 2000, torqueNm: 158 },
            { rpm: 3000, torqueNm: 174 },
            { rpm: 4000, torqueNm: 188 },
            { rpm: 5000, torqueNm: 200 },
            { rpm: 6100, torqueNm: 215 },
            { rpm: 7000, torqueNm: 208 },
            { rpm: 8000, torqueNm: 198 },
            { rpm: 8600, torqueNm: 184 },
            { rpm: 9000, torqueNm: 162 },
          ],
        },
        gearbox: {
          id: 'gb-fd2-6spd',
          name: '6 İleri Yakın Oranlı K20A LSD',
          gearRatios: [3.266, 2.13, 1.517, 1.147, 0.921, 0.738],
          finalDrive: 4.76,
          shiftTimeMs: 118,
          drivetrainEfficiency: 0.9,
        },
        visual: {
          paintColorId: 'championship-white',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -1,
          caliperColor: '#dc2626',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      13500
    ),
  },
  {
    id: 'dealer-evo7-2001',
    brand: 'MITSUBISHI',
    region: 'JDM',
    price: 15500,
    engineLayoutTr: '2.0L DOHC Turbo Sıralı 4',
    taglineTr:
      'Sıfır patinajlı dört çeker (AWD) ralli füzesi! Islak zeminde bile rakibine kalkışta fark atar.',
    factoryPaints: [
      'bayside-blue',
      'championship-white',
      'milano-red',
      'gunmetal-grey',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-evo7-2001',
        name: '2001 Lancer Evo VII',
        year: 2001,
        chassisCode: 'CT9A',
        bodyStyle: 'evo-vii',
        drivetrain: 'AWD',
        weightKg: 1210,
        dragCoefficient: 0.31,
        frontalAreaM2: 1.98,
        wheelRadiusM: 0.31,
        performanceClass: 'B',
        performanceRating: 440,
        engine: {
          id: 'eng-4g63-evo',
          name: '2.0L DOHC Turbo AWD',
          code: '4G63T',
          displacementCc: 1997,
          aspiration: 'Turbo',
          idleRpm: 900,
          redlineRpm: 8200,
          maxRpm: 8600,
          peakHorsepower: 495,
          peakTorqueNm: 480,
          torqueCurve: [
            { rpm: 1000, torqueNm: 220 },
            { rpm: 2000, torqueNm: 285 },
            { rpm: 3000, torqueNm: 380 },
            { rpm: 4000, torqueNm: 455 },
            { rpm: 5000, torqueNm: 480 },
            { rpm: 6000, torqueNm: 472 },
            { rpm: 7000, torqueNm: 452 },
            { rpm: 7800, torqueNm: 432 },
            { rpm: 8200, torqueNm: 405 },
            { rpm: 8600, torqueNm: 360 },
          ],
        },
        gearbox: {
          id: 'gb-evo-6spd',
          name: '6 İleri Ralli AWD Şanzıman',
          gearRatios: [3.08, 1.98, 1.38, 1.04, 0.81, 0.66],
          finalDrive: 3.9,
          shiftTimeMs: 120,
          drivetrainEfficiency: 0.89,
        },
        visual: {
          paintColorId: 'bayside-blue',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -1,
          caliperColor: '#ef4444',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      15500
    ),
  },
  {
    id: 'dealer-r32-1994',
    brand: 'NISSAN',
    region: 'JDM',
    price: 17800,
    engineLayoutTr: '2.6L Çift Turbo Sıralı 6',
    taglineTr:
      'Godzilla efsanesinin doğduğu BNR32 şasisi. ATTESA dört çeker tutuşu ve 8.500 devirlik RB26DETT gücü.',
    factoryPaints: [
      'gunmetal-grey',
      'midnight-purple',
      'bayside-blue',
      'championship-white',
      'milano-red',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-r32-1994',
        name: '1994 Skyline R32 GT-R',
        year: 1994,
        chassisCode: 'BNR32',
        bodyStyle: 'skyline-r32',
        drivetrain: 'AWD',
        weightKg: 1260,
        dragCoefficient: 0.31,
        frontalAreaM2: 1.96,
        wheelRadiusM: 0.312,
        performanceClass: 'B',
        performanceRating: 485,
        engine: {
          id: 'eng-rb26-r32',
          name: '2.6L Çift Turbo Sıralı 6',
          code: 'RB26DETT',
          displacementCc: 2568,
          aspiration: 'Turbo',
          idleRpm: 900,
          redlineRpm: 8500,
          maxRpm: 8900,
          peakHorsepower: 520,
          peakTorqueNm: 490,
          torqueCurve: [
            { rpm: 1000, torqueNm: 225 },
            { rpm: 2000, torqueNm: 280 },
            { rpm: 3000, torqueNm: 360 },
            { rpm: 4000, torqueNm: 435 },
            { rpm: 5000, torqueNm: 480 },
            { rpm: 6000, torqueNm: 490 },
            { rpm: 7000, torqueNm: 478 },
            { rpm: 8000, torqueNm: 455 },
            { rpm: 8500, torqueNm: 430 },
            { rpm: 8900, torqueNm: 385 },
          ],
        },
        gearbox: {
          id: 'gb-r32-6spd',
          name: '6 İleri ATTESA AWD Şanzıman',
          gearRatios: [3.04, 1.95, 1.36, 1.03, 0.81, 0.65],
          finalDrive: 3.9,
          shiftTimeMs: 120,
          drivetrainEfficiency: 0.89,
        },
        visual: {
          paintColorId: 'gunmetal-grey',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -2,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      17800
    ),
  },
  {
    id: 'dealer-supra-1995',
    brand: 'TOYOTA',
    region: 'JDM',
    price: 19500,
    engineLayoutTr: '3.0L Çift Turbo Sıralı 6',
    taglineTr:
      'Dökme demir 2JZ-GTE bloğu ile 1.000+ BG modifiye potansiyeli sunan efsanevi otoyol ve 1 mil kralı.',
    factoryPaints: [
      'milano-red',
      'championship-white',
      'gunmetal-grey',
      'bayside-blue',
      'midnight-purple',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-supra-1995',
        name: '1995 Supra MK4 RZ',
        year: 1995,
        chassisCode: 'JZA80',
        bodyStyle: 'supra-rz',
        drivetrain: 'RWD',
        weightKg: 1320,
        dragCoefficient: 0.29,
        frontalAreaM2: 1.95,
        wheelRadiusM: 0.315,
        performanceClass: 'B',
        performanceRating: 505,
        engine: {
          id: 'eng-2jz-dealer',
          name: '3.0L Çift Turbo Sıralı 6',
          code: '2JZ-GTE',
          displacementCc: 2997,
          aspiration: 'Turbo',
          idleRpm: 850,
          redlineRpm: 8000,
          maxRpm: 8400,
          peakHorsepower: 540,
          peakTorqueNm: 540,
          torqueCurve: [
            { rpm: 1000, torqueNm: 250 },
            { rpm: 2000, torqueNm: 325 },
            { rpm: 3000, torqueNm: 415 },
            { rpm: 4000, torqueNm: 495 },
            { rpm: 5000, torqueNm: 535 },
            { rpm: 6000, torqueNm: 540 },
            { rpm: 7000, torqueNm: 515 },
            { rpm: 7800, torqueNm: 480 },
            { rpm: 8300, torqueNm: 430 },
          ],
        },
        gearbox: {
          id: 'gb-supra-getrag',
          name: '6 İleri Getrag V160 Şanzıman',
          gearRatios: [3.02, 1.94, 1.36, 1.03, 0.81, 0.65],
          finalDrive: 3.75,
          shiftTimeMs: 120,
          drivetrainEfficiency: 0.89,
        },
        visual: {
          paintColorId: 'milano-red',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: -2,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      19500
    ),
  },
  {
    id: 'dealer-nsxr-2002',
    brand: 'HONDA',
    region: 'JDM',
    price: 24000,
    engineLayoutTr: '3.2L Atmosferik Orta Motor V6',
    taglineTr:
      'Orta motorlu Japon süper otomobili! Tam alüminyum hafif gövde ve 8.800 devirlik V6 çığlığı.',
    factoryPaints: [
      'championship-white',
      'milano-red',
      'gunmetal-grey',
      'sunburst-yellow',
      'bayside-blue',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-nsxr-2002',
        name: '2002 Midship NSX-R',
        year: 2002,
        chassisCode: 'NA2-R',
        bodyStyle: 'nsx-r',
        drivetrain: 'RWD',
        weightKg: 1140,
        dragCoefficient: 0.27,
        frontalAreaM2: 1.84,
        wheelRadiusM: 0.315,
        performanceClass: 'A',
        performanceRating: 560,
        engine: {
          id: 'eng-c32b-nsx',
          name: '3.2L DOHC V6 Orta Motor',
          code: 'C32B-R',
          displacementCc: 3179,
          aspiration: 'NA',
          idleRpm: 900,
          redlineRpm: 8800,
          maxRpm: 9200,
          peakHorsepower: 565,
          peakTorqueNm: 500,
          torqueCurve: [
            { rpm: 1000, torqueNm: 270 },
            { rpm: 2000, torqueNm: 335 },
            { rpm: 3000, torqueNm: 395 },
            { rpm: 4000, torqueNm: 445 },
            { rpm: 5000, torqueNm: 480 },
            { rpm: 6000, torqueNm: 500 },
            { rpm: 7000, torqueNm: 495 },
            { rpm: 8000, torqueNm: 480 },
            { rpm: 8600, torqueNm: 460 },
            { rpm: 9000, torqueNm: 415 },
          ],
        },
        gearbox: {
          id: 'gb-nsxr-6spd',
          name: '6 İleri Süper Otomobil Şanzıman',
          gearRatios: [2.98, 1.92, 1.35, 1.02, 0.8, 0.65],
          finalDrive: 3.85,
          shiftTimeMs: 115,
          drivetrainEfficiency: 0.9,
        },
        visual: {
          paintColorId: 'championship-white',
          wheelStyleId: 'bbs-mesh',
          rideHeightPx: -2,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      24000
    ),
  },

  // =========================================================================
  // AVRUPA (EU) — 8 VEHICLES
  // =========================================================================
  {
    id: 'dealer-uno-1994',
    brand: 'FIAT',
    region: 'EU',
    price: 2800,
    engineLayoutTr: '1.4L Karbüratörlü Sıralı 4',
    taglineTr:
      'Yalnızca 830 kg tüy gibi gövde! Uygun fiyatlı efsane sokak başlangıç aracı — turbo ve hafifletme ile gerçek bir cep roketine dönüşür.',
    factoryPaints: [
      'championship-white',
      'milano-red',
      'bayside-blue',
      'gunmetal-grey',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-uno-1994',
        name: '1994 Fiat Uno 70S',
        year: 1994,
        chassisCode: 'UNO-70S',
        bodyStyle: 'fiat-uno',
        drivetrain: 'FWD',
        weightKg: 830,
        dragCoefficient: 0.34,
        frontalAreaM2: 1.82,
        wheelRadiusM: 0.285,
        performanceClass: 'F',
        performanceRating: 82,
        engine: {
          id: 'eng-uno-70s',
          name: '1.4L Karbüratörlü Sıralı 4',
          code: '146A8',
          displacementCc: 1372,
          aspiration: 'NA',
          idleRpm: 850,
          redlineRpm: 6300,
          maxRpm: 6700,
          peakHorsepower: 72,
          peakTorqueNm: 106,
          torqueCurve: [
            { rpm: 1000, torqueNm: 76 },
            { rpm: 2000, torqueNm: 92 },
            { rpm: 3000, torqueNm: 104 },
            { rpm: 3500, torqueNm: 106 },
            { rpm: 4500, torqueNm: 100 },
            { rpm: 5200, torqueNm: 94 },
            { rpm: 5800, torqueNm: 87 },
            { rpm: 6300, torqueNm: 78 },
            { rpm: 6700, torqueNm: 66 },
          ],
        },
        gearbox: {
          id: 'gb-uno-6spd',
          name: '6 İleri Hafif Sokak Şanzımanı',
          gearRatios: [3.54, 2.15, 1.48, 1.12, 0.88, 0.72],
          finalDrive: 4.07,
          shiftTimeMs: 155,
          drivetrainEfficiency: 0.88,
        },
        visual: {
          paintColorId: 'championship-white',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: 0,
          caliperColor: '#ef4444',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      2800
    ),
  },
  {
    id: 'dealer-e30-1991',
    brand: 'BMW',
    region: 'EU',
    price: 3600,
    engineLayoutTr: '2.5L Atmosferik Sıralı 6',
    taglineTr:
      'Klasik Alman arkadan itiş dengesi. Güçlü kalkış ağırlık transferi ile başlangıç için ideal RWD şasi.',
    factoryPaints: [
      'gunmetal-grey',
      'milano-red',
      'championship-white',
      'sunburst-yellow',
      'bayside-blue',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-e30-1991',
        name: '1991 Bimmer E30 Coupe',
        year: 1991,
        chassisCode: 'E30-325',
        bodyStyle: 'e30-coupe',
        drivetrain: 'RWD',
        weightKg: 1125,
        dragCoefficient: 0.34,
        frontalAreaM2: 1.94,
        wheelRadiusM: 0.305,
        performanceClass: 'D',
        performanceRating: 145,
        engine: {
          id: 'eng-m20-e30',
          name: '2.5L Sıralı 6 Atmosferik',
          code: 'M20B25',
          displacementCc: 2494,
          aspiration: 'NA',
          idleRpm: 850,
          redlineRpm: 7200,
          maxRpm: 7600,
          peakHorsepower: 205,
          peakTorqueNm: 232,
          torqueCurve: [
            { rpm: 1000, torqueNm: 150 },
            { rpm: 2000, torqueNm: 175 },
            { rpm: 3000, torqueNm: 198 },
            { rpm: 4000, torqueNm: 218 },
            { rpm: 5000, torqueNm: 232 },
            { rpm: 5800, torqueNm: 228 },
            { rpm: 6500, torqueNm: 218 },
            { rpm: 7000, torqueNm: 206 },
            { rpm: 7400, torqueNm: 185 },
          ],
        },
        gearbox: {
          id: 'gb-e30-6spd',
          name: '6 İleri Spor RWD Şanzıman',
          gearRatios: [3.25, 2.12, 1.46, 1.11, 0.86, 0.7],
          finalDrive: 4.1,
          shiftTimeMs: 140,
          drivetrainEfficiency: 0.87,
        },
        visual: {
          paintColorId: 'gunmetal-grey',
          wheelStyleId: 'bbs-mesh',
          rideHeightPx: -1,
          caliperColor: '#dc2626',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      3600
    ),
  },
  {
    id: 'dealer-fiorino-2016',
    brand: 'FIAT',
    region: 'EU',
    price: 4200,
    engineLayoutTr: '1.3L Turbo Dizel MultiJet',
    taglineTr:
      'Türkiye sokaklarının vazgeçilmez ticari sleeper’ı! Alt devir MultiJet torku ve yazılımla şaşırtıcı kalkış performansı.',
    factoryPaints: [
      'championship-white',
      'gunmetal-grey',
      'milano-red',
      'bayside-blue',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-fiorino-2016',
        name: '2016 Fiat Fiorino 1.3 MultiJet',
        year: 2016,
        chassisCode: '225-MJ',
        bodyStyle: 'fiat-fiorino',
        drivetrain: 'FWD',
        weightKg: 1180,
        dragCoefficient: 0.36,
        frontalAreaM2: 2.34,
        wheelRadiusM: 0.3,
        performanceClass: 'E',
        performanceRating: 105,
        engine: {
          id: 'eng-fiorino-mjet',
          name: '1.3L Turbo Dizel MultiJet',
          code: '199B1-MJ',
          displacementCc: 1248,
          aspiration: 'Turbo',
          idleRpm: 800,
          redlineRpm: 4800,
          maxRpm: 5100,
          peakHorsepower: 95,
          peakTorqueNm: 205,
          torqueCurve: [
            { rpm: 1000, torqueNm: 135 },
            { rpm: 1750, torqueNm: 200 },
            { rpm: 2200, torqueNm: 205 },
            { rpm: 2800, torqueNm: 196 },
            { rpm: 3400, torqueNm: 184 },
            { rpm: 4000, torqueNm: 167 },
            { rpm: 4500, torqueNm: 142 },
            { rpm: 4800, torqueNm: 122 },
            { rpm: 5100, torqueNm: 98 },
          ],
        },
        gearbox: {
          id: 'gb-fiorino-6spd',
          name: '6 İleri MultiJet Tork Şanzıman',
          gearRatios: [3.58, 2.05, 1.36, 0.98, 0.77, 0.64],
          finalDrive: 3.73,
          shiftTimeMs: 150,
          drivetrainEfficiency: 0.88,
        },
        visual: {
          paintColorId: 'championship-white',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: 0,
          caliperColor: '#dc2626',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      4200
    ),
  },
  {
    id: 'dealer-linea-2014',
    brand: 'FIAT',
    region: 'EU',
    price: 5400,
    engineLayoutTr: '1.4L Turbo Benzinli T-Jet',
    taglineTr:
      'Sakin aile sedanı görüntüsünün altında yüksek basınca dayanıklı 1.4 T-Jet turbo blok! Gerçek bir Türk otoyol sleeper projesi.',
    factoryPaints: [
      'gunmetal-grey',
      'championship-white',
      'bayside-blue',
      'milano-red',
      'midnight-purple',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-linea-2014',
        name: '2014 Fiat Linea 1.4 T-Jet',
        year: 2014,
        chassisCode: '323-TJET',
        bodyStyle: 'fiat-linea',
        drivetrain: 'FWD',
        weightKg: 1220,
        dragCoefficient: 0.31,
        frontalAreaM2: 2.08,
        wheelRadiusM: 0.305,
        performanceClass: 'E',
        performanceRating: 124,
        engine: {
          id: 'eng-linea-tjet',
          name: '1.4L Turbo Benzinli T-Jet',
          code: '198A4-TJ',
          displacementCc: 1368,
          aspiration: 'Turbo',
          idleRpm: 820,
          redlineRpm: 6500,
          maxRpm: 6900,
          peakHorsepower: 120,
          peakTorqueNm: 206,
          torqueCurve: [
            { rpm: 1000, torqueNm: 125 },
            { rpm: 1800, torqueNm: 185 },
            { rpm: 2500, torqueNm: 206 },
            { rpm: 3500, torqueNm: 202 },
            { rpm: 4500, torqueNm: 182 },
            { rpm: 5200, torqueNm: 162 },
            { rpm: 5800, torqueNm: 144 },
            { rpm: 6500, torqueNm: 124 },
            { rpm: 6900, torqueNm: 105 },
          ],
        },
        gearbox: {
          id: 'gb-linea-6spd',
          name: '6 İleri T-Jet Spor Sedan Şanzıman',
          gearRatios: [3.42, 2.08, 1.42, 1.05, 0.83, 0.68],
          finalDrive: 3.87,
          shiftTimeMs: 142,
          drivetrainEfficiency: 0.88,
        },
        visual: {
          paintColorId: 'gunmetal-grey',
          wheelStyleId: 'bbs-mesh',
          rideHeightPx: 0,
          caliperColor: '#ef4444',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      5400
    ),
  },
  {
    id: 'dealer-transit-2018',
    brand: 'FORD',
    region: 'EU',
    price: 7500,
    engineLayoutTr: '2.2L Çift Turbo Dizel Sıralı 4',
    taglineTr:
      'Arkadan itişli devasa sleeper panelvan! 385 Nm ezici dizel torku ve büyük turbo projeleriyle süper sporlara kabus yaşat.',
    factoryPaints: [
      'championship-white',
      'gunmetal-grey',
      'bayside-blue',
      'milano-red',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-transit-2018',
        name: '2018 Ford Transit 350L TDCi',
        year: 2018,
        chassisCode: 'V363-RWD',
        bodyStyle: 'ford-transit',
        drivetrain: 'RWD',
        weightKg: 1950,
        dragCoefficient: 0.42,
        frontalAreaM2: 3.45,
        wheelRadiusM: 0.34,
        performanceClass: 'D',
        performanceRating: 138,
        engine: {
          id: 'eng-transit-tdci',
          name: '2.2L Çift Turbo Dizel TDCi',
          code: 'CVR5-TDCI',
          displacementCc: 2198,
          aspiration: 'Turbo',
          idleRpm: 780,
          redlineRpm: 4500,
          maxRpm: 4800,
          peakHorsepower: 155,
          peakTorqueNm: 385,
          torqueCurve: [
            { rpm: 1000, torqueNm: 265 },
            { rpm: 1600, torqueNm: 365 },
            { rpm: 2000, torqueNm: 385 },
            { rpm: 2600, torqueNm: 365 },
            { rpm: 3200, torqueNm: 332 },
            { rpm: 3600, torqueNm: 302 },
            { rpm: 4100, torqueNm: 256 },
            { rpm: 4500, torqueNm: 218 },
            { rpm: 4800, torqueNm: 185 },
          ],
        },
        gearbox: {
          id: 'gb-transit-6spd',
          name: '6 İleri Ağır Hizmet RWD Şanzıman',
          gearRatios: [3.72, 2.04, 1.32, 0.96, 0.76, 0.62],
          finalDrive: 3.55,
          shiftTimeMs: 155,
          drivetrainEfficiency: 0.87,
        },
        visual: {
          paintColorId: 'championship-white',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: 0,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      7500
    ),
  },
  {
    id: 'dealer-corsa-2012',
    brand: 'OPEL',
    region: 'EU',
    price: 9800,
    engineLayoutTr: '1.6L Turbo ECOTEC Sıralı 4',
    taglineTr:
      'Nürburgring ayarlı agresif 3 kapı hot-hatch! 192 BG ECOTEC turbo motor ve kısa vites oranlarıyla keskin sokak fırlaması.',
    factoryPaints: [
      'bayside-blue',
      'championship-white',
      'milano-red',
      'sunburst-yellow',
      'gunmetal-grey',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-corsa-2012',
        name: '2012 Opel Corsa D OPC',
        year: 2012,
        chassisCode: 'CORSA-OPC',
        bodyStyle: 'opel-corsa',
        drivetrain: 'FWD',
        weightKg: 1203,
        dragCoefficient: 0.32,
        frontalAreaM2: 2.04,
        wheelRadiusM: 0.308,
        performanceClass: 'C',
        performanceRating: 196,
        engine: {
          id: 'eng-corsa-opc',
          name: '1.6L Turbo ECOTEC Sıralı 4',
          code: 'A16LER',
          displacementCc: 1598,
          aspiration: 'Turbo',
          idleRpm: 850,
          redlineRpm: 6800,
          maxRpm: 7200,
          peakHorsepower: 192,
          peakTorqueNm: 266,
          torqueCurve: [
            { rpm: 1000, torqueNm: 155 },
            { rpm: 2000, torqueNm: 235 },
            { rpm: 3000, torqueNm: 260 },
            { rpm: 4000, torqueNm: 266 },
            { rpm: 5000, torqueNm: 254 },
            { rpm: 5850, torqueNm: 231 },
            { rpm: 6400, torqueNm: 208 },
            { rpm: 6800, torqueNm: 188 },
            { rpm: 7200, torqueNm: 162 },
          ],
        },
        gearbox: {
          id: 'gb-corsa-opc-6spd',
          name: '6 İleri M32 OPC Spor Şanzıman',
          gearRatios: [3.35, 2.04, 1.41, 1.07, 0.85, 0.7],
          finalDrive: 4.18,
          shiftTimeMs: 130,
          drivetrainEfficiency: 0.89,
        },
        visual: {
          paintColorId: 'bayside-blue',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -1,
          caliperColor: '#38bdf8',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      9800
    ),
  },
  {
    id: 'dealer-e46-2001',
    brand: 'BMW',
    region: 'EU',
    price: 13200,
    engineLayoutTr: '3.2L Atmosferik Sıralı 6',
    taglineTr:
      '8.200 devir çeviren safkan S54 atmosferik sıralı 6. Alman pist mühendisliği ve jilet gibi gaz tepkisi.',
    factoryPaints: [
      'bayside-blue',
      'gunmetal-grey',
      'championship-white',
      'milano-red',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-e46-2001',
        name: '2001 Bimmer M3 E46',
        year: 2001,
        chassisCode: 'E46-M3',
        bodyStyle: 'm3-e46',
        drivetrain: 'RWD',
        weightKg: 1310,
        dragCoefficient: 0.3,
        frontalAreaM2: 1.96,
        wheelRadiusM: 0.312,
        performanceClass: 'B',
        performanceRating: 410,
        engine: {
          id: 'eng-s54-e46',
          name: '3.2L Atmosferik Sıralı 6',
          code: 'S54B32',
          displacementCc: 3246,
          aspiration: 'NA',
          idleRpm: 850,
          redlineRpm: 8200,
          maxRpm: 8600,
          peakHorsepower: 445,
          peakTorqueNm: 420,
          torqueCurve: [
            { rpm: 1000, torqueNm: 245 },
            { rpm: 2000, torqueNm: 295 },
            { rpm: 3000, torqueNm: 345 },
            { rpm: 4000, torqueNm: 385 },
            { rpm: 5000, torqueNm: 415 },
            { rpm: 6000, torqueNm: 420 },
            { rpm: 7000, torqueNm: 410 },
            { rpm: 7800, torqueNm: 392 },
            { rpm: 8200, torqueNm: 372 },
            { rpm: 8600, torqueNm: 335 },
          ],
        },
        gearbox: {
          id: 'gb-e46-6spd',
          name: '6 İleri Getrag M-Sport Şanzıman',
          gearRatios: [3.1, 1.98, 1.38, 1.05, 0.82, 0.67],
          finalDrive: 3.85,
          shiftTimeMs: 120,
          drivetrainEfficiency: 0.89,
        },
        visual: {
          paintColorId: 'bayside-blue',
          wheelStyleId: 'bbs-mesh',
          rideHeightPx: -1,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      13200
    ),
  },
  {
    id: 'dealer-930-1988',
    brand: 'PORSCHE',
    region: 'EU',
    price: 21500,
    engineLayoutTr: '3.3L Turbo Boxer 6',
    taglineTr:
      'Arka motorun kalkışta arka tekerleklere bastığı saf mekanik tutuş ve ikonik balina kuyruğu spoyler!',
    factoryPaints: [
      'gunmetal-grey',
      'milano-red',
      'championship-white',
      'sunburst-yellow',
      'midnight-purple',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-930-1988',
        name: '1988 Stuttgart 930 Turbo',
        year: 1988,
        chassisCode: '930-T',
        bodyStyle: 'porsche-930',
        drivetrain: 'RWD',
        weightKg: 1190,
        dragCoefficient: 0.31,
        frontalAreaM2: 1.86,
        wheelRadiusM: 0.31,
        performanceClass: 'A',
        performanceRating: 535,
        engine: {
          id: 'eng-m930-boxer',
          name: '3.3L Hava Soğutmalı Turbo Boxer 6',
          code: 'M930/66',
          displacementCc: 3299,
          aspiration: 'Turbo',
          idleRpm: 880,
          redlineRpm: 7600,
          maxRpm: 8000,
          peakHorsepower: 550,
          peakTorqueNm: 575,
          torqueCurve: [
            { rpm: 1000, torqueNm: 260 },
            { rpm: 2000, torqueNm: 330 },
            { rpm: 3000, torqueNm: 445 },
            { rpm: 4000, torqueNm: 545 },
            { rpm: 5000, torqueNm: 575 },
            { rpm: 6000, torqueNm: 555 },
            { rpm: 7000, torqueNm: 515 },
            { rpm: 7600, torqueNm: 475 },
            { rpm: 8000, torqueNm: 420 },
          ],
        },
        gearbox: {
          id: 'gb-930-g50',
          name: '6 İleri G50 Spor Şanzıman',
          gearRatios: [2.98, 1.92, 1.35, 1.02, 0.8, 0.64],
          finalDrive: 3.65,
          shiftTimeMs: 120,
          drivetrainEfficiency: 0.9,
        },
        visual: {
          paintColorId: 'gunmetal-grey',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: -2,
          caliperColor: '#dc2626',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      21500
    ),
  },

  // =========================================================================
  // AMERİKA (US) — 2 VEHICLES
  // =========================================================================
  {
    id: 'dealer-foxbody-1990',
    brand: 'FORD',
    region: 'US',
    price: 5800,
    engineLayoutTr: '5.0L Atmosferik V8',
    taglineTr:
      'Hafif gövdeli Amerikan sokak drag klasiği! 5.0L V8 alt devir torkuyla 1/4 milde ucuz maliyetli roket.',
    factoryPaints: [
      'milano-red',
      'championship-white',
      'gunmetal-grey',
      'bayside-blue',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-foxbody-1990',
        name: '1990 Mustang 5.0 Foxbody',
        year: 1990,
        chassisCode: 'FOX-50',
        bodyStyle: 'foxbody-v8',
        drivetrain: 'RWD',
        weightKg: 1280,
        dragCoefficient: 0.35,
        frontalAreaM2: 2.02,
        wheelRadiusM: 0.315,
        performanceClass: 'C',
        performanceRating: 245,
        engine: {
          id: 'eng-302-foxbody',
          name: '5.0L Atmosferik V8',
          code: 'V8-302HO',
          displacementCc: 4942,
          aspiration: 'NA',
          idleRpm: 780,
          redlineRpm: 6500,
          maxRpm: 6900,
          peakHorsepower: 335,
          peakTorqueNm: 430,
          torqueCurve: [
            { rpm: 1000, torqueNm: 300 },
            { rpm: 2000, torqueNm: 355 },
            { rpm: 3000, torqueNm: 405 },
            { rpm: 4000, torqueNm: 430 },
            { rpm: 4800, torqueNm: 422 },
            { rpm: 5500, torqueNm: 398 },
            { rpm: 6200, torqueNm: 365 },
            { rpm: 6800, torqueNm: 320 },
          ],
        },
        gearbox: {
          id: 'gb-foxbody-6spd',
          name: '6 İleri T-56 V8 Drag Şanzıman',
          gearRatios: [3.05, 1.98, 1.4, 1.06, 0.82, 0.66],
          finalDrive: 3.73,
          shiftTimeMs: 138,
          drivetrainEfficiency: 0.87,
        },
        visual: {
          paintColorId: 'milano-red',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: -1,
          caliperColor: '#ef4444',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      5800
    ),
  },
  {
    id: 'dealer-charger-1970',
    brand: 'DODGE',
    region: 'US',
    price: 9200,
    engineLayoutTr: '7.0L Büyük Blok V8',
    taglineTr:
      'Saf Amerikan kas gücü! Devasa 7.0L V8 torku ile arka tekerlekleri asfalta gömen drag efsanesi.',
    factoryPaints: [
      'milano-red',
      'gunmetal-grey',
      'midnight-purple',
      'championship-white',
      'sunburst-yellow',
    ],
    car: createStockDealershipCar(
      {
        id: 'car-dealer-charger-1970',
        name: '1970 Charger R/T V8',
        year: 1970,
        chassisCode: 'RT-426',
        bodyStyle: 'charger-v8',
        drivetrain: 'RWD',
        weightKg: 1460,
        dragCoefficient: 0.37,
        frontalAreaM2: 2.12,
        wheelRadiusM: 0.325,
        performanceClass: 'C',
        performanceRating: 300,
        engine: {
          id: 'eng-hemi-426',
          name: '7.0L Büyük Blok V8',
          code: 'V8-426',
          displacementCc: 6974,
          aspiration: 'NA',
          idleRpm: 750,
          redlineRpm: 6600,
          maxRpm: 7000,
          peakHorsepower: 455,
          peakTorqueNm: 560,
          torqueCurve: [
            { rpm: 1000, torqueNm: 380 },
            { rpm: 2000, torqueNm: 450 },
            { rpm: 3000, torqueNm: 515 },
            { rpm: 4000, torqueNm: 555 },
            { rpm: 4800, torqueNm: 560 },
            { rpm: 5500, torqueNm: 540 },
            { rpm: 6200, torqueNm: 505 },
            { rpm: 6600, torqueNm: 465 },
            { rpm: 7000, torqueNm: 410 },
          ],
        },
        gearbox: {
          id: 'gb-charger-6spd',
          name: '6 İleri Ağır Hizmet Drag Şanzıman',
          gearRatios: [2.95, 1.94, 1.38, 1.05, 0.82, 0.65],
          finalDrive: 3.55,
          shiftTimeMs: 145,
          drivetrainEfficiency: 0.86,
        },
        visual: {
          paintColorId: 'milano-red',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: -1,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: false,
        },
      },
      9200
    ),
  },
];

// =========================================================================
// USED & PROJECT CAR MARKET GENERATOR (4 ROTATING LISTINGS)
// =========================================================================

function seededNext(seed: number): { value: number; nextSeed: number } {
  const nextSeed = (seed * 1664525 + 1013904223) >>> 0;
  return { value: nextSeed / 4294967296, nextSeed };
}

interface UsedConditionProfile {
  conditionId: UsedCarConditionId;
  conditionLabelTr: string;
  discountPct: number;
  minKm: number;
  maxKm: number;
  torqueWearFactor: number;
  noteTr: string;
}

const USED_SLOT_PROFILES: UsedConditionProfile[] = [
  {
    conditionId: 'clean-import',
    conditionLabelTr: 'TEMİZ İTHAL (%15 İNDİRİM)',
    discountPct: 15,
    minKm: 16500,
    maxKm: 34500,
    torqueWearFactor: 1.0,
    noteTr: 'Düşük kilometreli, bakımlı garaj aracı. Fabrika kondisyonunda şasi ve motor.',
  },
  {
    conditionId: 'daily-driver',
    conditionLabelTr: 'GÜNLÜK KULLANIM (%30 İNDİRİM)',
    discountPct: 30,
    minKm: 112000,
    maxKm: 158000,
    torqueWearFactor: 0.97,
    noteTr: 'Yüksek kilometreli ama yürür durumda. Parça takviyesiyle ciddi güç potansiyeli.',
  },
  {
    conditionId: 'project-shell',
    conditionLabelTr: 'PROJE KASASI (%45 İNDİRİM)',
    discountPct: 45,
    minKm: 184000,
    maxKm: 248000,
    torqueWearFactor: 0.93,
    noteTr: 'Yıpranmış stok motorlu nadir proje fırsatı! Garajda baştan toplamak için rakipsiz fiyat.',
  },
  {
    conditionId: 'daily-driver',
    conditionLabelTr: 'GÜNLÜK KULLANIM (%30 İNDİRİM)',
    discountPct: 30,
    minKm: 98000,
    maxKm: 146000,
    torqueWearFactor: 0.97,
    noteTr: 'Sokak geçmişli temiz şasi. Uygun fiyata yeni bir kurulum başlatmak için ideal.',
  },
];

export function generateUsedCarPool(seed: number): UsedCarListing[] {
  let state = (Math.abs(Math.floor(seed)) || 1) * 2654435761;
  const indices = DEALERSHIP_CARS.map((_, idx) => idx);

  // Deterministic Fisher-Yates shuffle
  for (let i = indices.length - 1; i > 0; i--) {
    const r = seededNext(state);
    state = r.nextSeed;
    const j = Math.floor(r.value * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  const chosen = indices.slice(0, 4);
  return chosen.map((carIdx, slotIdx) => {
    const src = DEALERSHIP_CARS[carIdx];
    const cond = USED_SLOT_PROFILES[slotIdx % USED_SLOT_PROFILES.length];

    const rKm = seededNext(state);
    state = rKm.nextSeed;
    const mileageKm =
      Math.round((cond.minKm + rKm.value * (cond.maxKm - cond.minKm)) / 500) * 500;

    const rPaint = seededNext(state);
    state = rPaint.nextSeed;
    const paintId: PaintColorId =
      src.factoryPaints[Math.floor(rPaint.value * src.factoryPaints.length)] ??
      src.car.visual.paintColorId;

    const discountedPrice = Math.max(
      950,
      Math.round((src.price * (1 - cond.discountPct / 100)) / 50) * 50
    );

    const usedCar: Car = {
      ...src.car,
      id: `car-used-${src.id}-${seed}-${slotIdx}`,
      baseValue: discountedPrice,
      engine: {
        ...src.car.engine,
        torqueCurve: src.car.engine.torqueCurve.map((pt) => ({
          rpm: pt.rpm,
          torqueNm: Math.round(pt.torqueNm * cond.torqueWearFactor),
        })),
      },
      gearbox: {
        ...src.car.gearbox,
        gearRatios: [...src.car.gearbox.gearRatios],
      },
      equippedPartIds: { ...STOCK_EQUIPPED_PART_IDS },
      ownedPartIds: Object.values(STOCK_EQUIPPED_PART_IDS),
      visual: {
        ...src.car.visual,
        paintColorId: paintId,
        rideHeightPx: cond.conditionId === 'project-shell' ? 1 : src.car.visual.rideHeightPx,
      },
    };

    return {
      id: `used-lot-${seed}-${slotIdx}-${src.id}`,
      sourceListingId: src.id,
      brand: src.brand,
      region: src.region,
      conditionId: cond.conditionId,
      conditionLabelTr: cond.conditionLabelTr,
      mileageKm,
      discountPct: cond.discountPct,
      originalPrice: src.price,
      price: discountedPrice,
      engineLayoutTr: src.engineLayoutTr,
      taglineTr: cond.noteTr,
      car: usedCar,
    };
  });
}

export function createInitialUsedMarketState(seed = 1): UsedMarketState {
  return {
    listings: generateUsedCarPool(seed),
    racesUntilRefresh: USED_MARKET_REFRESH_RACES,
    generationSeed: seed,
  };
}

// =========================================================================
// RESALE & TRADE-IN APPRAISAL ENGINE (65% Base Value + 50% Equipped Parts)
// =========================================================================

export interface CarResaleAppraisal {
  baseValue: number;
  partsValue: number;
  resaleValue: number;
}

export function estimateBaseCarValue(car: Car): number {
  if (typeof car.baseValue === 'number' && Number.isFinite(car.baseValue) && car.baseValue > 0) {
    return Math.round(car.baseValue);
  }
  const exactDealer = DEALERSHIP_CARS.find((d) => d.car.id === car.id);
  if (exactDealer) return exactDealer.price;

  const sameBody = DEALERSHIP_CARS.find((d) => d.car.bodyStyle === car.bodyStyle);
  if (sameBody) return sameBody.price;

  if (car.id === 'car-pinkslip-supra-1995') return 19500;
  if (car.id === 'car-pinkslip-skyline-1999') return 22500;
  if (car.id === STARTER_CAR.id) return 2600;
  return 3200;
}

export function calculateCarResaleValue(car: Car): CarResaleAppraisal {
  const baseValue = estimateBaseCarValue(car);
  let partsValue = 0;
  for (const partId of Object.values(car.equippedPartIds)) {
    partsValue += PARTS_PRICE_MAP[partId] ?? 0;
  }
  const resaleValue = Math.max(500, Math.round(baseValue * 0.65 + partsValue * 0.5));
  return {
    baseValue,
    partsValue,
    resaleValue,
  };
}
