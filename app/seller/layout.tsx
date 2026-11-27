"use client";
import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { getStoredUser } from '../lib/auth';
import { getCustomers, processOfflineSyncQueue } from '../lib/api';
import {
  getMyTrackingStatusWithCache,
  pushOrQueueGpsCoordinate,
  flushOfflineGpsQueue,
  MyTrackingStatus,
  AttendanceStatusType,
} from '../lib/tracking-api';
import { getTodayPktDateString } from '../lib/offline-sync';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useRouter } from 'next/navigation';

const STATUS_POLL_INTERVAL_MS = 30_000; // Poll GET /api/tracking/my-status every 30 seconds
const GPS_CAPTURE_INTERVAL_MS = 30_000; // Capture GPS coordinate silently every 30 seconds when tracking_active === true

export interface TrackingContextState {
  loading: boolean;
  trackingActive: boolean;
  attendanceStatus: AttendanceStatusType;
  checkInAt: string | null;
  checkOutAt: string | null;
  elapsed: string;
  lastCoords: { lat: number; lng: number; acc?: number } | null;
  refreshStatus: () => Promise<void>;
  applyOptimisticStatus: (next: MyTrackingStatus) => void;
}

const SellerTrackingContext = createContext<TrackingContextState | null>(null);

export function useSellerTracking(): TrackingContextState {
  const ctx = useContext(SellerTrackingContext);
  if (!ctx) {
    throw new Error('useSellerTracking must be used within SellerLayout');
  }
  return ctx;
}

function formatDurationBetween(startIso?: string | null, endIso?: string | null): string {
  if (!startIso) return '00:00:00';
  const startMs = new Date(startIso).getTime();
  if (isNaN(startMs)) return '00:00:00';
  const endMs = endIso ? new Date(endIso).getTime() : Date.now();
  const diff = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const h = Math.floor(diff / 3600).toString().padStart(2, '0');
  const m = Math.floor((diff % 3600) / 60).toString().padStart(2, '0');
  const s = (diff % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  const [loading, setLoading] = useState(true);
  const [trackingActive, setTrackingActive] = useState(false);
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatusType>('not_checked_in');
  const [checkInAt, setCheckInAt] = useState<string | null>(null);
  const [checkOutAt, setCheckOutAt] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState('00:00:00');
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number; acc?: number } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const gpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statusPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const trackingActiveRef = useRef<boolean>(false);
  const lastCoordsRef = useRef<{ lat: number; lng: number; acc?: number } | null>(null);
  const lastPingSentAtRef = useRef<number>(0);

  useEffect(() => { trackingActiveRef.current = trackingActive; }, [trackingActive]);
  useEffect(() => { lastCoordsRef.current = lastCoords; }, [lastCoords]);

  useEffect(() => {
    const user = getStoredUser();
    if (!user) {
      router.replace('/login');
    } else if (user.designation !== 'seller') {
      router.replace('/admin/dashboard');
    } else {
      setAuthorized(true);
    }
  }, [router]);

  const stopWatchingGps = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (gpsIntervalRef.current) {
      clearInterval(gpsIntervalRef.current);
      gpsIntervalRef.current = null;
    }
  }, []);

  const captureAndSendGps = useCallback(async (lat: number, lng: number) => {
    if (!trackingActiveRef.current) return;
    try {
      await pushOrQueueGpsCoordinate(lat, lng);
      lastPingSentAtRef.current = Date.now();
    } catch {
      // Silent background execution — no seller-facing GPS error notifications
    }
  }, []);

  const beginWatchingGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (watchIdRef.current !== null) return;

    const opts: PositionOptions = { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 };

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const coords = { lat: latitude, lng: longitude, acc: accuracy };
        setLastCoords(coords);
        lastCoordsRef.current = coords;

        if (Date.now() - lastPingSentAtRef.current >= 25_000) {
          captureAndSendGps(latitude, longitude);
        }
      },
      () => {},
      opts
    );

    if (gpsIntervalRef.current) clearInterval(gpsIntervalRef.current);
    gpsIntervalRef.current = setInterval(() => {
      if (!trackingActiveRef.current) return;
      const c = lastCoordsRef.current;
      if (c) {
        captureAndSendGps(c.lat, c.lng);
      } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              acc: pos.coords.accuracy,
            };
            setLastCoords(coords);
            lastCoordsRef.current = coords;
            captureAndSendGps(coords.lat, coords.lng);
          },
          () => {},
          opts
        );
      }
    }, GPS_CAPTURE_INTERVAL_MS);
  }, [captureAndSendGps]);

  const applyStatusState = useCallback(
    (st: MyTrackingStatus) => {
      const isToday = st.active_date === getTodayPktDateString();
      const shouldTrack = Boolean(st.tracking_active && isToday);

      trackingActiveRef.current = shouldTrack;
      setTrackingActive(shouldTrack);
      setAttendanceStatus(isToday ? st.status : 'not_checked_in');
      setCheckInAt(st.check_in_at ?? null);
      setCheckOutAt(st.check_out_at ?? null);

      if (st.last_lat != null && st.last_lng != null) {
        setLastCoords((prev) => prev ?? { lat: st.last_lat!, lng: st.last_lng! });
      }

      if (shouldTrack) {
        beginWatchingGps();
      } else {
        stopWatchingGps();
      }
    },
    [beginWatchingGps, stopWatchingGps]
  );

  const refreshStatus = useCallback(async () => {
    try {
      const st = await getMyTrackingStatusWithCache();
      applyStatusState(st);
    } catch {
      // Silent fallback to IndexedDB cache
    } finally {
      setLoading(false);
    }
  }, [applyStatusState]);

  useEffect(() => {
    if (!authorized) return;

    refreshStatus();
    statusPollRef.current = setInterval(refreshStatus, STATUS_POLL_INTERVAL_MS);

    return () => {
      stopWatchingGps();
      if (statusPollRef.current) clearInterval(statusPollRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [authorized, refreshStatus, stopWatchingGps]);

  useEffect(() => {
    if (!authorized) return;

    const syncAll = async () => {
      try {
        await processOfflineSyncQueue();
        await flushOfflineGpsQueue();
        await refreshStatus();
        await getCustomers({ limit: 500 });
      } catch {}
    };

    syncAll();

    const handleOnline = () => {
      syncAll();
    };
    window.addEventListener('online', handleOnline);
    const syncInterval = setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        processOfflineSyncQueue().catch(() => {});
        flushOfflineGpsQueue().catch(() => {});
      }
    }, 20_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(syncInterval);
    };
  }, [authorized, refreshStatus]);

  useEffect(() => {
    if (checkInAt && (trackingActive || attendanceStatus === 'on_break' || attendanceStatus === 'checked_out')) {
      setElapsed(formatDurationBetween(checkInAt, checkOutAt));
      if (!checkOutAt && trackingActive) {
        timerRef.current = setInterval(() => {
          setElapsed(formatDurationBetween(checkInAt, null));
        }, 1000);
      }
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setElapsed('00:00:00');
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [checkInAt, checkOutAt, trackingActive, attendanceStatus]);

  if (!authorized) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <svg className="h-8 w-8 animate-spin text-orange-500" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      </div>
    );
  }

  return (
    <SellerTrackingContext.Provider
      value={{
        loading,
        trackingActive,
        attendanceStatus,
        checkInAt,
        checkOutAt,
        elapsed,
        lastCoords,
        refreshStatus,
        applyOptimisticStatus: applyStatusState,
      }}
    >
      <DashboardLayout role="seller">{children}</DashboardLayout>
    </SellerTrackingContext.Provider>
  );
}
