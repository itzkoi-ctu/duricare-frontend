/** Matches backend enum: ctu.project.DuriCare.device.enums.SensorType */
export type SensorType =
  | 'TEMPERATURE'
  | 'HUMIDITY'
  | 'SOIL_MOISTURE'
  | 'SOIL_PH'
  | 'SOIL_EC'
  | 'SOIL_N'
  | 'SOIL_P'
  | 'SOIL_K'
  | 'BATTERY_VOLTAGE';

export const ALL_SENSOR_TYPES: readonly SensorType[] = [
  'TEMPERATURE',
  'HUMIDITY',
  'SOIL_MOISTURE',
  'SOIL_PH',
  'SOIL_EC',
  'SOIL_N',
  'SOIL_P',
  'SOIL_K',
  'BATTERY_VOLTAGE',
] as const;

export const SOIL_CHEMISTRY_TYPES: readonly SoilChemistryType[] = [
  'SOIL_PH',
  'SOIL_EC',
  'SOIL_N',
  'SOIL_P',
  'SOIL_K',
] as const;

export type SoilChemistryType =
  | 'SOIL_PH'
  | 'SOIL_EC'
  | 'SOIL_N'
  | 'SOIL_P'
  | 'SOIL_K';

/** Exact canonical storage units (U+00B5 micro sign for EC, NONE for pH). */
export const SOIL_CHEMISTRY_CANONICAL_UNITS: Record<SoilChemistryType, 'NONE' | 'µS/cm' | 'mg/kg'> = {
  SOIL_PH: 'NONE',
  SOIL_EC: '\u00B5S/cm',
  SOIL_N: 'mg/kg',
  SOIL_P: 'mg/kg',
  SOIL_K: 'mg/kg',
};

export type DataBasis =
  | 'UNSPECIFIED'
  | 'UNVERIFIED_TELEMETRY'
  | 'SYNTHETIC_TEST'
  | (string & {});

export function isSoilChemistryType(type: SensorType | string): type is SoilChemistryType {
  return (SOIL_CHEMISTRY_TYPES as readonly string[]).includes(type);
}

export interface SensorMetadata {
  id: number;
  zoneCode: string;
  type: SensorType;
  unit: string;
}

/**
 * Matches backend DTO: ctu.project.duricare.telemetry.dto.SensorReadingResponse
 * Note: backend field is "recordAt" (not "recordedAt").
 * Additive MQTT-SOIL-001 lineage fields keep decimal-string/null representations.
 */
export interface SensorReading {
  id: number;
  sensorId: number;
  value: number;
  recordAt: string; // ISO 8601 Instant from backend
  source?: string | null;
  dataBasis?: DataBasis | null;
  sourceStreamId?: string | null;
  sourceAssignmentId?: string | null;
  observedUnit?: string | null;
  timeBasis?: string | null;
  identityAssurance?: string | null;
}

export interface SensorProvisionRequestBody {
  unit: string;
  reason: string;
}

export interface SensorProvisionResponse {
  id: number;
  zoneCode: string;
  type: SensorType;
  unit: string;
  created: boolean;
}
