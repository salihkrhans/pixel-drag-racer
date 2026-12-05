import { STOCK_EQUIPPED_PART_IDS } from './partsCatalog';
import { STARTER_CAR } from './starterData';
import type { Car, CareerBoss, EquippedPartIds } from '../types/game';

function buildBossCar(
  base: Omit<Car, 'installedParts' | 'ownedPartIds'>,
  equipped: EquippedPartIds
): Car {
  const owned = Array.from(
    new Set([...Object.values(STOCK_EQUIPPED_PART_IDS), ...Object.values(equipped)])
  );
  return {
    ...base,
    installedParts: STARTER_CAR.installedParts,
    equippedPartIds: { ...equipped },
    ownedPartIds: owned,
  };
}

/**
 * 4 progressive Turkish Street Racing Career Bosses.
 * Boss #3 (Burak "Büyük Turbo" Demir) and Boss #4 (Emre "Gece İmparatoru" Arslan)
 * award their custom-tuned cars via Pink Slip (Pembe Kağıt) upon defeat!
 */
export const CAREER_BOSSES: CareerBoss[] = [
  {
    id: 'boss-kaan-tork',
    order: 1,
    driverNameTr: 'Kaan "Tork" Yılmaz',
    carNameTr: '1992 Civic Hatch',
    badgeClass: 'D',
    badgeRating: 145,
    rewardCash: 1200,
    hasPinkSlip: false,
    defaultCondition: 'day-dry',
    introQuoteTr:
      '«Bu mahallenin en hafif kasası bende. Lastiklerini iyi ısıt, yoksa tozumu yutarsın!»',
    defeatQuoteTr:
      '«Helal olsun! Vites geçişlerin jilet gibiydi, parayı hak ettin.»',
    victoryQuoteTr:
      '«Boşuna Tork demiyorlar bana! Biraz daha parça takıp öyle gel.»',
    car: buildBossCar(
      {
        id: 'boss-car-civic-hatch',
        name: '1992 Civic Hatch',
        year: 1992,
        chassisCode: 'EG6-T',
        bodyStyle: 'civic-hatch',
        drivetrain: 'FWD',
        weightKg: 1015,
        dragCoefficient: 0.32,
        frontalAreaM2: 1.88,
        wheelRadiusM: 0.305,
        performanceClass: 'D',
        performanceRating: 145,
        engine: {
          id: 'eng-boss-eg6',
          name: '1.6L DOHC V-Cam Sokak',
          code: 'B16-K',
          displacementCc: 1595,
          aspiration: 'NA',
          idleRpm: 950,
          redlineRpm: 8400,
          maxRpm: 8800,
          peakHorsepower: 195,
          peakTorqueNm: 180,
          torqueCurve: [
            { rpm: 1000, torqueNm: 112 },
            { rpm: 2000, torqueNm: 128 },
            { rpm: 3000, torqueNm: 142 },
            { rpm: 4000, torqueNm: 152 },
            { rpm: 5000, torqueNm: 162 },
            { rpm: 5800, torqueNm: 173 },
            { rpm: 6500, torqueNm: 178 },
            { rpm: 7200, torqueNm: 180 },
            { rpm: 7800, torqueNm: 175 },
            { rpm: 8200, torqueNm: 166 },
            { rpm: 8600, torqueNm: 148 },
          ],
        },
        gearbox: {
          id: 'gb-boss-eg6',
          name: '6 İleri Kısa Oranlı Şanzıman',
          gearRatios: [3.23, 2.105, 1.458, 1.107, 0.848, 0.692],
          finalDrive: 4.45,
          shiftTimeMs: 145,
          drivetrainEfficiency: 0.88,
        },
        equippedPartIds: {
          engine: 'eng-stock',
          turbo: 'turbo-none',
          exhaust: 'exh-sport-ss',
          tires: 'tire-street',
          weight: 'weight-stock',
          nos: 'nos-none',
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
      {
        engine: 'eng-stock',
        turbo: 'turbo-none',
        exhaust: 'exh-sport-ss',
        tires: 'tire-street',
        weight: 'weight-stock',
        nos: 'nos-none',
      }
    ),
  },
  {
    id: 'boss-selin-apex',
    order: 2,
    driverNameTr: 'Selin "Apex" Kaya',
    carNameTr: '1998 Silvia S14',
    badgeClass: 'C',
    badgeRating: 340,
    rewardCash: 2500,
    hasPinkSlip: false,
    defaultCondition: 'night-dry',
    introQuoteTr:
      '«Turbo basıncım dolduğunda aynanda sadece farlarımı görürsün. Gece benim pistim!»',
    defeatQuoteTr:
      '«İnanılmaz kalkış! Bu hızla Burak’ın dikkatini çekeceksin.»',
    victoryQuoteTr:
      '«Atmosferikle turboya kafa tutulmaz. Garaja dönüp biraz basınç ekle!»',
    car: buildBossCar(
      {
        id: 'boss-car-silvia-s14',
        name: '1998 Silvia S14',
        year: 1998,
        chassisCode: 'S14-K',
        bodyStyle: 'silvia-s14',
        drivetrain: 'RWD',
        weightKg: 1120,
        dragCoefficient: 0.30,
        frontalAreaM2: 1.94,
        wheelRadiusM: 0.31,
        performanceClass: 'C',
        performanceRating: 340,
        engine: {
          id: 'eng-boss-s14',
          name: '2.0L DOHC Turbo I4',
          code: 'SR20-A',
          displacementCc: 1998,
          aspiration: 'Turbo',
          idleRpm: 900,
          redlineRpm: 8000,
          maxRpm: 8400,
          peakHorsepower: 245,
          peakTorqueNm: 235,
          torqueCurve: [
            { rpm: 1000, torqueNm: 118 },
            { rpm: 2000, torqueNm: 142 },
            { rpm: 3000, torqueNm: 168 },
            { rpm: 4000, torqueNm: 185 },
            { rpm: 5000, torqueNm: 195 },
            { rpm: 6000, torqueNm: 200 },
            { rpm: 6800, torqueNm: 198 },
            { rpm: 7400, torqueNm: 189 },
            { rpm: 8000, torqueNm: 174 },
            { rpm: 8400, torqueNm: 155 },
          ],
        },
        gearbox: {
          id: 'gb-boss-s14',
          name: '6 İleri Spor Şanzıman',
          gearRatios: [3.12, 2.04, 1.42, 1.08, 0.84, 0.69],
          finalDrive: 4.15,
          shiftTimeMs: 145,
          drivetrainEfficiency: 0.88,
        },
        equippedPartIds: {
          engine: 'eng-stage1-cam',
          turbo: 'turbo-street-8psi',
          exhaust: 'exh-sport-ss',
          tires: 'tire-semislick',
          weight: 'weight-stock',
          nos: 'nos-none',
        },
        visual: {
          paintColorId: 'midnight-purple',
          wheelStyleId: 'bbs-mesh',
          rideHeightPx: -2,
          caliperColor: '#f59e0b',
          headlightsOn: false,
          carbonWingEnabled: true,
        },
      },
      {
        engine: 'eng-stage1-cam',
        turbo: 'turbo-street-8psi',
        exhaust: 'exh-sport-ss',
        tires: 'tire-semislick',
        weight: 'weight-stock',
        nos: 'nos-none',
      }
    ),
  },
  {
    id: 'boss-burak-turbo',
    order: 3,
    driverNameTr: 'Burak "Büyük Turbo" Demir',
    carNameTr: '1995 Supra RZ',
    badgeClass: 'B',
    badgeRating: 560,
    rewardCash: 4500,
    hasPinkSlip: true,
    defaultCondition: 'night-dry',
    introQuoteTr:
      '«Anahtarlar masada! 1995 Supra RZ’mi istiyorsan 402 metrede beni geçmek zorundasın!»',
    defeatQuoteTr:
      '«Sözüm söz... Supra RZ’nin anahtarları artık senin! Garajında iyi bak ona.»',
    victoryQuoteTr:
      '«Büyük turbo şaka yapmaz! Supra’nın anahtarı hâlâ cebimde.»',
    car: buildBossCar(
      {
        id: 'car-pinkslip-supra-1995',
        name: '1995 Supra RZ',
        year: 1995,
        chassisCode: 'JZA80',
        bodyStyle: 'supra-rz',
        drivetrain: 'RWD',
        weightKg: 1185,
        dragCoefficient: 0.29,
        frontalAreaM2: 1.96,
        wheelRadiusM: 0.315,
        performanceClass: 'B',
        performanceRating: 560,
        engine: {
          id: 'eng-boss-2jz',
          name: '3.0L Sıralı 6 Çift Turbo',
          code: '2JZ-GTE',
          displacementCc: 2997,
          aspiration: 'Turbo',
          idleRpm: 850,
          redlineRpm: 7800,
          maxRpm: 8200,
          peakHorsepower: 320,
          peakTorqueNm: 310,
          torqueCurve: [
            { rpm: 1000, torqueNm: 145 },
            { rpm: 2000, torqueNm: 175 },
            { rpm: 3000, torqueNm: 205 },
            { rpm: 4000, torqueNm: 230 },
            { rpm: 5000, torqueNm: 245 },
            { rpm: 6000, torqueNm: 250 },
            { rpm: 6800, torqueNm: 244 },
            { rpm: 7400, torqueNm: 232 },
            { rpm: 7800, torqueNm: 218 },
            { rpm: 8200, torqueNm: 198 },
          ],
        },
        gearbox: {
          id: 'gb-boss-supra',
          name: '6 İleri Getrag Drag Şanzıman',
          gearRatios: [3.05, 1.98, 1.38, 1.04, 0.82, 0.67],
          finalDrive: 3.9,
          shiftTimeMs: 135,
          drivetrainEfficiency: 0.89,
        },
        equippedPartIds: {
          engine: 'eng-stage1-cam',
          turbo: 'turbo-twin-16psi',
          exhaust: 'exh-titanium-straight',
          tires: 'tire-semislick',
          weight: 'weight-strip-65',
          nos: 'nos-50-dry',
        },
        visual: {
          paintColorId: 'milano-red',
          wheelStyleId: 'deep-5spoke',
          rideHeightPx: -2,
          caliperColor: '#eab308',
          headlightsOn: false,
          carbonWingEnabled: true,
        },
      },
      {
        engine: 'eng-stage1-cam',
        turbo: 'turbo-twin-16psi',
        exhaust: 'exh-titanium-straight',
        tires: 'tire-semislick',
        weight: 'weight-strip-65',
        nos: 'nos-50-dry',
      }
    ),
  },
  {
    id: 'boss-emre-imparator',
    order: 4,
    driverNameTr: 'Emre "Gece İmparatoru" Arslan',
    carNameTr: '1999 Skyline GT-R',
    badgeClass: 'S',
    badgeRating: 840,
    rewardCash: 8000,
    hasPinkSlip: true,
    defaultCondition: 'night-rain',
    introQuoteTr:
      '«Yağmurlu gecede dört çeker Skyline GT-R’a meydan mı okuyorsun? Kazanırsan taht da anahtar da senin!»',
    defeatQuoteTr:
      '«İmkânsızı başardın... Yeni Gece İmparatoru sensin. Skyline GT-R artık garajında!»',
    victoryQuoteTr:
      '«Islak asfaltta kontrolsüz güç hiçbir şeydir. Gece hâlâ benim hükümranlığımda!»',
    car: buildBossCar(
      {
        id: 'car-pinkslip-skyline-1999',
        name: '1999 Skyline GT-R',
        year: 1999,
        chassisCode: 'BNR34',
        bodyStyle: 'skyline-gtr',
        drivetrain: 'AWD',
        weightKg: 1190,
        dragCoefficient: 0.30,
        frontalAreaM2: 1.98,
        wheelRadiusM: 0.315,
        performanceClass: 'S',
        performanceRating: 840,
        engine: {
          id: 'eng-boss-rb26',
          name: '2.6L Sıralı 6 Çift Turbo AWD',
          code: 'RB26DETT',
          displacementCc: 2568,
          aspiration: 'Turbo',
          idleRpm: 900,
          redlineRpm: 8600,
          maxRpm: 9000,
          peakHorsepower: 350,
          peakTorqueNm: 330,
          torqueCurve: [
            { rpm: 1000, torqueNm: 145 },
            { rpm: 2000, torqueNm: 172 },
            { rpm: 3000, torqueNm: 202 },
            { rpm: 4000, torqueNm: 228 },
            { rpm: 5000, torqueNm: 245 },
            { rpm: 6000, torqueNm: 258 },
            { rpm: 7000, torqueNm: 262 },
            { rpm: 7800, torqueNm: 255 },
            { rpm: 8400, torqueNm: 240 },
            { rpm: 8800, torqueNm: 220 },
          ],
        },
        gearbox: {
          id: 'gb-boss-gtr',
          name: '6 İleri Yarış AWD Şanzıman',
          gearRatios: [2.98, 1.94, 1.36, 1.03, 0.81, 0.66],
          finalDrive: 3.75,
          shiftTimeMs: 125,
          drivetrainEfficiency: 0.9,
        },
        equippedPartIds: {
          engine: 'eng-stage2-forged',
          turbo: 'turbo-twin-16psi',
          exhaust: 'exh-titanium-straight',
          tires: 'tire-dragslick',
          weight: 'weight-carbon-130',
          nos: 'nos-100-wet',
        },
        visual: {
          paintColorId: 'bayside-blue',
          wheelStyleId: 'te37-6spoke',
          rideHeightPx: -2,
          caliperColor: '#f59e0b',
          headlightsOn: false,
          carbonWingEnabled: true,
        },
      },
      {
        engine: 'eng-stage2-forged',
        turbo: 'turbo-twin-16psi',
        exhaust: 'exh-titanium-straight',
        tires: 'tire-dragslick',
        weight: 'weight-carbon-130',
        nos: 'nos-100-wet',
      }
    ),
  },
];

export function cloneCarForGarage(car: Car): Car {
  return {
    ...car,
    engine: {
      ...car.engine,
      torqueCurve: car.engine.torqueCurve.map((pt) => ({ ...pt })),
    },
    gearbox: {
      ...car.gearbox,
      gearRatios: [...car.gearbox.gearRatios],
    },
    equippedPartIds: { ...car.equippedPartIds },
    ownedPartIds: [...car.ownedPartIds],
    visual: { ...car.visual },
  };
}
