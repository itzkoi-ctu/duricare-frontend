import client from './client';
import type { Alert } from '../types/alert';

/** GET /api/alerts?resolved=false — returns all unresolved alerts across every zone */
export async function getUnresolvedAlerts(signal?: AbortSignal): Promise<Alert[]> {
  const response = await client.get<Alert[]>('/alerts', {
    params: { resolved: false },
    signal,
  });
  return response.data;
}

/** GET /api/alerts — fetch alerts with optional resolved flag filter */
export async function getAlerts(resolved = false, signal?: AbortSignal): Promise<Alert[]> {
  const response = await client.get<Alert[]>('/alerts', {
    params: { resolved },
    signal,
  });
  return response.data;
}

/** PATCH /api/alerts/{id}/resolve */
export async function resolveAlert(id: number): Promise<Alert> {
  const response = await client.patch<Alert>(`/alerts/${id}/resolve`);
  return response.data;
}
