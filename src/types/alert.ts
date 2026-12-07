import type { DataBasis } from './sensor';

/** Matches backend enum: ctu.project.DuriCare.device.enums.AlertSource */
export type AlertSource = 'HARD' | 'AGENTIC';

/**
 * Optional additive evidence summary matching backend Alert.acquisitionEvidence
 * when/if exposed by backend AlertResponse DTO.
 */
export interface AlertAcquisitionEvidence {
  schemaVersion?: number | null;
  evidenceScope?: string | null;
  readingId?: number | string | null;
  sensorId?: number | string | null;
  zoneCode?: string | null;
  value?: number | null;
  recordAt?: string | null;
  source?: string | null;
  streamId?: number | string | null;
  assignmentId?: number | string | null;
  timeBasis?: string | null;
  identityAssurance?: string | null;
  dataBasis?: DataBasis | null;
}

/**
 * Matches backend DTO: ctu.project.DuriCare.device.alert.AlertResponse
 * severity and type are free-form strings in the backend entity.
 * Optional dataBasis / acquisitionEvidence support additive backend simulation disclosure (F3).
 */
export interface Alert {
  id: number;
  type: string;
  severity: string;
  source: AlertSource;
  message: string;
  createdAt: string; // ISO 8601 Instant from backend
  resolved: boolean;
  zoneCode: string;
  dataBasis?: DataBasis | null;
  acquisitionEvidence?: AlertAcquisitionEvidence | null;
}
