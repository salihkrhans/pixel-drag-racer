import type { EcuTuneStage } from '../types/game';

export interface EcuTuneSpec {
  stage: EcuTuneStage;
  labelTr: string;
  subtitleTr: string;
  price: number;
  /** Multiplicative base torque/power gain across the entire rev band */
  powerGainPct: number;
  /** Additional high-RPM top-end power gain */
  highRpmBonusPct: number;
  /** Relative dark/black exhaust smoke intensity (0 = clean, 1 = heavy) */
  smokeIntensity: number;
  smokeLabelTr: string;
}

export const ECU_TUNE_STAGES: EcuTuneSpec[] = [
  {
    stage: 0,
    labelTr: 'STOK',
    subtitleTr: 'Fabrika ECU Haritası',
    price: 0,
    powerGainPct: 0,
    highRpmBonusPct: 0,
    smokeIntensity: 0,
    smokeLabelTr: 'Temiz Egzoz',
  },
  {
    stage: 1,
    labelTr: 'YAZILIM 1',
    subtitleTr: 'Cadde Optimizasyonu • Zengin Yakıt',
    price: 850,
    powerGainPct: 0.08,
    highRpmBonusPct: 0.03,
    smokeIntensity: 0.36,
    smokeLabelTr: 'Hafif Siyah Duman',
  },
  {
    stage: 2,
    labelTr: 'YAZILIM 2',
    subtitleTr: 'Agresif Avans & Basınç Haritası',
    price: 2100,
    powerGainPct: 0.16,
    highRpmBonusPct: 0.06,
    smokeIntensity: 0.68,
    smokeLabelTr: 'Yoğun Siyah Duman',
  },
  {
    stage: 3,
    labelTr: 'YAZILIM 3',
    subtitleTr: 'Yarış Tipi Maksimum Yakıt & Pist Haritası',
    price: 4200,
    powerGainPct: 0.25,
    highRpmBonusPct: 0.1,
    smokeIntensity: 1.0,
    smokeLabelTr: 'Ağır Kara Duman',
  },
];

export function getEcuTuneSpec(stage: EcuTuneStage | undefined): EcuTuneSpec {
  return ECU_TUNE_STAGES.find((s) => s.stage === stage) ?? ECU_TUNE_STAGES[0];
}
