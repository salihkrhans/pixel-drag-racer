export type ScreenType = 'garage' | 'dealership' | 'race' | 'highway' | 'tuning';

export type EcuTuneStage = 0 | 1 | 2 | 3;

export type PerformanceClass = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'R2' | 'X';

export type DrivetrainType = 'FWD' | 'RWD' | 'AWD';

export type AspirationType = 'NA' | 'Turbo' | 'Supercharged';

export type CarBodyStyle =
  | 'kanjo-coupe'
  | 'civic-hatch'
  | 'civic-fd2'
  | 'silvia-s14'
  | 'silvia-s15'
  | 'supra-rz'
  | 'skyline-r32'
  | 'skyline-gtr'
  | 'e30-coupe'
  | 'm3-e46'
  | 'porsche-930'
  | 'foxbody-v8'
  | 'charger-v8'
  | 'rx7-fd'
  | 'evo-vii'
  | 'nsx-r'
  | 'fiat-uno'
  | 'fiat-fiorino'
  | 'fiat-linea'
  | 'ford-transit'
  | 'opel-corsa';

export type DealershipRegion = 'JDM' | 'EU' | 'US';

export type CarBrand =
  | 'HONDA'
  | 'NISSAN'
  | 'TOYOTA'
  | 'MAZDA'
  | 'MITSUBISHI'
  | 'BMW'
  | 'PORSCHE'
  | 'DODGE'
  | 'FORD'
  | 'FIAT'
  | 'OPEL';

export type UsedCarConditionId = 'clean-import' | 'daily-driver' | 'project-shell';

export type UsedPartConditionId = 'like-new' | 'used-good' | 'track-worn';

export interface UsedPartListing {
  id: string;
  partId: string;
  conditionId: UsedPartConditionId;
  conditionLabelTr: string;
  conditionPct: number;
  efficiencyFactor: number;
  discountPct: number;
  originalPrice: number;
  price: number;
  mileageKm: number;
  sellerTagTr: string;
}

export interface UsedPartsMarketState {
  listings: UsedPartListing[];
  racesUntilRefresh: number;
  generationSeed: number;
}

export const DRIVETRAIN_LABELS_TR: Record<DrivetrainType, string> = {
  FWD: 'Önden Çekiş (FWD)',
  RWD: 'Arkadan İtiş (RWD)',
  AWD: 'Dört Çeker (AWD)',
};

export type PaintColorId =
  | 'championship-white'
  | 'midnight-purple'
  | 'bayside-blue'
  | 'milano-red'
  | 'sunburst-yellow'
  | 'gunmetal-grey';

export type WheelStyleId = 'te37-6spoke' | 'bbs-mesh' | 'deep-5spoke';

export type CorePartCategory =
  | 'engine'
  | 'turbo'
  | 'exhaust'
  | 'tires'
  | 'weight'
  | 'nos';

export type ExtendedPartCategory =
  | 'intake'
  | 'ecu'
  | 'catalytic'
  | 'transmission'
  | 'drivetrain'
  | 'suspension'
  | 'brakes';

export type PartCategory = CorePartCategory | ExtendedPartCategory;

export type GtTuningTierId =
  | 'sports'
  | 'club-sports'
  | 'semi-racing'
  | 'racing'
  | 'extreme'
  | 'ultimate';

export type PartVisualKind =
  | 'ecu'
  | 'air-filter'
  | 'intake'
  | 'intercooler'
  | 'exhaust'
  | 'catalytic'
  | 'turbo'
  | 'engine'
  | 'camshaft'
  | 'pistons'
  | 'transmission'
  | 'flywheel'
  | 'clutch'
  | 'driveshaft'
  | 'suspension'
  | 'brakes'
  | 'tires'
  | 'weight'
  | 'nos';

export type RaceDistanceId = 'quarter' | 'half' | 'mile';

export type TrackConditionId = 'day-dry' | 'night-dry' | 'night-rain';

export type RaceModeId = 'quick' | 'boss' | 'tournament' | 'lan';

export interface DealershipCarListing {
  id: string;
  brand: CarBrand;
  region: DealershipRegion;
  price: number;
  engineLayoutTr: string;
  taglineTr: string;
  factoryPaints: PaintColorId[];
  car: Car;
}

export interface UsedCarListing {
  id: string;
  sourceListingId: string;
  brand: CarBrand;
  region: DealershipRegion;
  conditionId: UsedCarConditionId;
  conditionLabelTr: string;
  mileageKm: number;
  discountPct: number;
  originalPrice: number;
  price: number;
  engineLayoutTr: string;
  taglineTr: string;
  car: Car;
}

export interface UsedMarketState {
  listings: UsedCarListing[];
  racesUntilRefresh: number;
  generationSeed: number;
}

export interface PaintPreset {
  id: PaintColorId;
  name: string;
  labelTr: string;
  swatchHex: string;
  /** 5-shade automotive pixel-art ramp: specular -> highlight -> base -> mid-shadow -> deep-shadow */
  palette: {
    specular: string;
    highlight: string;
    base: string;
    shadow: string;
    deepShadow: string;
  };
}

export interface WheelPreset {
  id: WheelStyleId;
  name: string;
  labelTr: string;
  subtitleTr: string;
  rimHex: string;
  spokeHex: string;
  accentHex: string;
}

export interface TorqueCurvePoint {
  rpm: number;
  torqueNm: number;
}

export interface EngineSpec {
  id: string;
  name: string;
  code: string;
  displacementCc: number;
  aspiration: AspirationType;
  idleRpm: number;
  redlineRpm: number;
  maxRpm: number;
  peakHorsepower: number;
  peakTorqueNm: number;
  /** Sorted ascending by RPM for linear interpolation in drag physics & dyno */
  torqueCurve: TorqueCurvePoint[];
}

export interface GearboxSpec {
  id: string;
  name: string;
  /** Forward gear ratios from 1st to 6th */
  gearRatios: [number, number, number, number, number, number];
  finalDrive: number;
  shiftTimeMs: number;
  drivetrainEfficiency: number;
}

export interface ShopPart {
  id: string;
  category: PartCategory;
  tierIndex: number;
  nameTr: string;
  descriptionTr: string;
  price: number;
  /** Multiplicative torque gain applied across the RPM band (e.g. 0.14 = +14%) */
  torqueGainPct: number;
  /** Extra high-RPM torque scaling above 5500 RPM */
  highRpmGainPct: number;
  /** Added redline RPM */
  redlineDeltaRpm: number;
  /** Peak turbo boost PSI (0 for NA) */
  maxBoostPsi: number;
  /** Mass delta in kg (negative reduces car weight) */
  weightDeltaKg: number;
  /** Added tire static grip mu */
  tireGripBonus: number;
  /** Widens ideal tire temp range downwards (negative) and upwards (positive) */
  idealTempMinDeltaC: number;
  idealTempMaxDeltaC: number;
  /** Increases backfire flame probability & intensity */
  backfireBonus: number;
  /** NOS extra horsepower while active */
  nosBonusHp: number;
  /** NOS bottle duration in seconds */
  nosDurationSec: number;
  /** Visual upgrade cues rendered on the pixel car */
  visualCues?: {
    intercoolerSize?: 'medium' | 'large';
    titaniumExhaust?: boolean;
    carbonHood?: boolean;
    carbonWing?: boolean;
  };
  /** Gran Turismo 7 tuning shop tier assignment */
  gtTier?: GtTuningTierId;
  /** Hardware illustration archetype used in the GT7 tuning shop */
  visualKind?: PartVisualKind;
  /** Shift duration delta in milliseconds (negative = faster gear shifts) */
  shiftTimeDeltaMs?: number;
  /** Drivetrain mechanical efficiency bonus (e.g. +0.025) */
  drivetrainEffBonus?: number;
}

export type EquippedPartIds = Record<CorePartCategory, string> &
  Partial<Record<ExtendedPartCategory, string>>;

export interface CarVisualUpgrades {
  intercoolerSize: 'none' | 'medium' | 'large';
  /** 0 = stock factory exhaust, 1 = sport stainless, 2 = titanium straight pipe */
  exhaustLevel?: 0 | 1 | 2;
  hasTitaniumExhaust: boolean;
  hasCarbonHood: boolean;
  hasCarbonWing: boolean;
}

export interface CarVisualConfig {
  paintColorId: PaintColorId;
  wheelStyleId: WheelStyleId;
  /** Ride height offset in logical pixels: negative = slammed lower, positive = raised higher */
  rideHeightPx: number;
  caliperColor: string;
  headlightsOn: boolean;
  /** Optional player toggle to show/hide carbon rear GT wing */
  carbonWingEnabled: boolean;
}

export interface ComputedCarPerformance {
  effectiveEngine: EngineSpec;
  totalWeightKg: number;
  maxBoostPsi: number;
  tireGripMu: number;
  idealTireTempMinC: number;
  idealTireTempMaxC: number;
  backfireBonus: number;
  nosBonusHp: number;
  nosDurationSec: number;
  peakHorsepowerBg: number;
  peakHorsepowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  performanceRating: number;
  performanceClass: PerformanceClass;
  visualUpgrades: CarVisualUpgrades;
  effectiveShiftTimeMs?: number;
  effectiveDrivetrainEfficiency?: number;
}

export interface Car {
  id: string;
  name: string;
  brand?: CarBrand;
  year: number;
  chassisCode: string;
  bodyStyle: CarBodyStyle;
  drivetrain: DrivetrainType;
  weightKg: number;
  dragCoefficient: number;
  frontalAreaM2: number;
  wheelRadiusM: number;
  performanceClass: PerformanceClass;
  performanceRating: number;
  engine: EngineSpec;
  gearbox: GearboxSpec;
  equippedPartIds: EquippedPartIds;
  ownedPartIds: string[];
  /** Active staged ECU software tune level (0 = stock, 1..3 = progressive software maps) */
  ecuTuneStage?: EcuTuneStage;
  /** Unlocked ECU software tune stages owned on this car */
  ownedEcuTuneStages?: EcuTuneStage[];
  /** Per-part condition percentage (60..100). Omitted parts default to 100% factory new. */
  partConditions?: Record<string, number>;
  visual: CarVisualConfig;
  /** Optional base market value in $ for accurate resale & trade-in appraisals */
  baseValue?: number;
  /** Optional custom pixel livery decals keyed by "x,y" in local car sprite coordinates */
  liveryPixels?: Record<string, string>;
}

export interface CareerBoss {
  id: string;
  order: number;
  driverNameTr: string;
  carNameTr: string;
  badgeClass: PerformanceClass;
  badgeRating: number;
  rewardCash: number;
  hasPinkSlip: boolean;
  defaultCondition: TrackConditionId;
  introQuoteTr: string;
  defeatQuoteTr: string;
  victoryQuoteTr: string;
  car: Car;
}

export interface PlayerStats {
  racesRun: number;
  wins: number;
  bestQuarterMileSec: number | null;
  topSpeedKmh: number;
  tournamentsWon: number;
}

export interface PlayerState {
  profileName: string;
  cash: number;
  activeCarId: string;
  garageCars: Car[];
  defeatedBossIds: string[];
  soundEnabled: boolean;
  stats: PlayerStats;
  usedMarket?: UsedMarketState;
  usedPartsMarket?: UsedPartsMarketState;
}

// --- Phase 2, 3 & 4: Drag Racing Types ---

export type RacePhase = 'burnout' | 'staging' | 'racing' | 'false_start' | 'finished';

export type ChristmasTreeState =
  | 'off'
  | 'staged'
  | 'amber1'
  | 'amber2'
  | 'amber3'
  | 'green'
  | 'foul';

export interface RaceControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  nos?: boolean;
}

export interface VehicleTelemetryState {
  distanceM: number;
  speedMs: number;
  rpm: number;
  /** 0 = Neutral (N), 1..6 = Forward gears */
  gear: number;
  tireTempC: number;
  /** Normalized wheelspin intensity in [0, 1] */
  wheelSlip: number;
  wheelAngleRad: number;
  /** Remaining shift delay in seconds (>0 means clutch disengaged mid-shift) */
  shiftTimerSec: number;
  /** True while bouncing on redline fuel cut */
  revLimiterActive: boolean;
  /** Countdown timer in seconds for rendering exhaust backfire flame */
  backfireTimerSec: number;
  /** Live turbo boost pressure in PSI */
  boostPsi: number;
  /** Remaining NOS bottle seconds */
  nosRemainingSec: number;
  /** Maximum NOS bottle capacity in seconds */
  nosMaxSec: number;
  /** True while NOS is actively injecting */
  nosActive: boolean;
  /** True once vehicle starts moving after green light */
  hasLaunched: boolean;
  reactionTimeSec: number | null;
  finished: boolean;
  finishTimeSec: number | null;
  trapSpeedKmh: number | null;
}

export interface RaceSummaryResult {
  won: boolean;
  rewardCash: number;
  distanceM: number;
  distanceLabelTr: string;
  conditionLabelTr: string;
  playerEtSec: number;
  playerReactionSec: number;
  playerTrapSpeedKmh: number;
  rivalName: string;
  rivalClassLabel: string;
  rivalEtSec: number;
  rivalReactionSec: number;
  rivalTrapSpeedKmh: number;
  bossId?: string;
  bossQuoteTr?: string;
  pinkSlipCar?: Car;
  pinkSlipNewlyUnlocked?: boolean;
  tournamentRound?: number;
  tournamentChampion?: boolean;
}
