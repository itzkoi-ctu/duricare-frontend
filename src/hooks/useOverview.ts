import { useCallback, useEffect, useRef, useState } from 'react';
import { getOverview } from '../api/overview';
import { getFarms } from '../api/farms';
import type { OverviewResponse } from '../types/overview';
import type { Farm } from '../types/farm';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from './useAuth';
import { parsePositiveFarmId } from '../utils/zoneRoutes';

export interface UseOverviewReturn {
  data: OverviewResponse | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastUpdated: Date | null;
  refresh: () => Promise<void>;
  farms: Farm[];
  selectedFarmId: number | null;
  onSelectFarm: (farmId: number) => void;
  noFarmsAvailable: boolean;
}

export default function useOverview(): UseOverviewReturn {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFarmId = parsePositiveFarmId(searchParams.get('farmId'));
  const farmId = user?.role === 'ADMIN' && requestedFarmId !== null ? requestedFarmId : undefined;
  const isZoneDetailRoute = pathname.startsWith('/zones/');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [noFarmsAvailable, setNoFarmsAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const dataRef = useRef<OverviewResponse | null>(null);
  const searchParamsRef = useRef(searchParams);
  const lastFarmKeyRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);

  // Load farms list for ADMIN
  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    let active = true;
    const controller = new AbortController();
    getFarms(controller.signal)
      .then((list) => {
        if (!active) return;
        setFarms(list);
        if (list.length === 0) {
          setNoFarmsAvailable(true);
        } else {
          setNoFarmsAvailable(false);
        }
      })
      .catch(() => {
        // Ignored here; handled in overview or retry
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [user?.role]);

  const onSelectFarm = useCallback((selectedId: number) => {
    const valid = parsePositiveFarmId(selectedId);
    if (valid === null) return;
    const next = new URLSearchParams(searchParamsRef.current);
    if (next.get('farmId') === String(valid)) return;
    next.set('farmId', String(valid));
    setSearchParams(next, { replace: true });
  }, [setSearchParams]);

  const loadData = useCallback(async (isRefetch = false) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqSeq = ++requestSeqRef.current;

    let targetFarmId = farmId;

    // On `/zones/:zoneCode` without explicit `?farmId=`, let ZoneDetailPage resolve the zone's actual
    // farmId first so we do not prematurely pick `farms[0].id` (wrong farm fallback).
    if (user?.role === 'ADMIN' && targetFarmId === undefined) {
      if (isZoneDetailRoute) {
        dataRef.current = null;
        setData(null);
        setError(null);
        setLoading(true);
        setRefreshing(false);
        return;
      }

      try {
        const farmList = await getFarms(controller.signal);
        if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;
        setFarms(farmList);
        if (farmList.length === 0) {
          setNoFarmsAvailable(true);
          dataRef.current = null;
          setData(null);
          setError(null);
          setLoading(false);
          setRefreshing(false);
          return;
        }
        setNoFarmsAvailable(false);
        targetFarmId = farmList[0].id;
        const next = new URLSearchParams(searchParamsRef.current);
        next.set('farmId', String(targetFarmId));
        setSearchParams(next, { replace: true });
      } catch (err: unknown) {
        if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;
        const message = err instanceof Error ? err.message : "Không thể tải danh sách nông trại.";
        setError(message);
        setLoading(false);
        setRefreshing(false);
        return;
      }
    }

    const nextFarmKey = `${user?.role ?? 'ANON'}:${targetFarmId ?? 'SCOPED'}`;
    const isFarmSwitch = lastFarmKeyRef.current !== null && lastFarmKeyRef.current !== nextFarmKey;
    lastFarmKeyRef.current = nextFarmKey;

    if (isFarmSwitch) {
      dataRef.current = null;
      setData(null);
      setError(null);
    }

    if (isRefetch && !isFarmSwitch && dataRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    // Dev-only fixture condition (completely tree-shaken in production builds)
    if (import.meta.env.DEV) {
      const search = new URLSearchParams(window.location.search);
      if (search.get('fixture') === 'true' || search.get('mock') === 'true') {
        const { mockOverviewData } = await import('../fixtures/overviewFixture');
        if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;
        setData(mockOverviewData);
        setLastUpdated(new Date());
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }
    }

    try {
      const response = await getOverview(targetFarmId, controller.signal);
      if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;
      setData(response);
      setLastUpdated(new Date());
      setError(null);
    } catch (err: unknown) {
      if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;

      // If dev mode and backend is not running, fallback to fixture unless explicitly disabled
      if (import.meta.env.DEV && !dataRef.current) {
        const search = new URLSearchParams(window.location.search);
        if (search.get('nofixture') !== 'true') {
          try {
            const { mockOverviewData } = await import('../fixtures/overviewFixture');
            if (controller.signal.aborted || reqSeq !== requestSeqRef.current) return;
            setData(mockOverviewData);
            setLastUpdated(new Date());
            setError(null);
            setLoading(false);
            setRefreshing(false);
            return;
          } catch {
            // fallback to error
          }
        }
      }

      // If refetch fails, keep previous data! Only set error if no data yet
      if (!dataRef.current) {
        const message = err instanceof Error ? err.message : "Không thể tải dữ liệu tổng quan nông trại";
        setError(message);
      }
    } finally {
      if (!controller.signal.aborted && reqSeq === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [farmId, isZoneDetailRoute, setSearchParams, user?.role]);

  useEffect(() => {
    void loadData(false);

    // Auto-refetch every 60 seconds
    const interval = setInterval(() => {
      void loadData(true);
    }, 60000);

    return () => {
      clearInterval(interval);
      abortControllerRef.current?.abort();
    };
  }, [loadData]);

  const refresh = useCallback(async () => {
    await loadData(true);
  }, [loadData]);

  return {
    data,
    loading,
    refreshing,
    error,
    lastUpdated,
    refresh,
    farms,
    selectedFarmId: farmId ?? (isZoneDetailRoute ? null : farms.length > 0 ? farms[0].id : null),
    onSelectFarm,
    noFarmsAvailable,
  };
}
