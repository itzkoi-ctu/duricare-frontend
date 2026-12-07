import client from './client';
import type { OverviewResponse } from '../types/overview';

export async function getOverview(farmId?: number, signal?: AbortSignal): Promise<OverviewResponse> {
  const response = await client.get<OverviewResponse>('/overview', {
    params: farmId === undefined ? undefined : { farmId },
    signal,
  });
  return response.data;
}
