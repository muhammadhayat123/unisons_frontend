import { getStoredToken } from './auth';
import {
  saveCachedTrackingAppState,
  getCachedTrackingAppState,
  getTodayPktDateString,
  enqueueSyncJob,
  enqueueOfflineGpsPoint,
  getQueuedGpsPoints,
  clearQueuedGpsPoints,
} from './offline-sync';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
const WS_BASE = process.env.NEXT_PUBLIC_WS_URL || BASE_URL.replace(/^http/, 'ws');

function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? getStoredToken() : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body.detail === 'string') return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((e: any) => e.msg).join(', ');
  } catch {}
  return `Request failed with status ${res.status}`;
}

export function isOfflineNetworkFailure(err: any): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err?.message || '');
  return (
    msg.includes('Cannot reach the API server') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed')
  );
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: authHeaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr: any) {
    throw new Error(
      `Cannot reach the API server (${BASE_URL}). ` +
        `Ensure the FastAPI backend is running on port 8000. ` +
        `(${networkErr?.message ?? 'Failed to fetch'})`
    );
  }
  if (!res.ok) throw new Error(await parseError(res));
  if (res.status === 204) return undefined as T;
  return res.json();
}

// ─────────────────────────────────────────────────────────────────────────────
// ZKTeco Device Users & Sync
// ─────────────────────────────────────────────────────────────────────────────

export interface ZkDeviceUser {
  zk_user_id: string;
  name: string;
}

export const getZkDeviceUsers = () =>
  request<ZkDeviceUser[]>('GET', '/api/zkteco/device-users');

export const triggerZkSyncNow = () =>
  request<{ status: string; mapped_users: number; new_punches: number }>('POST', '/api/zkteco/sync-now');

// ─────────────────────────────────────────────────────────────────────────────
// Unified Seller Attendance & Tracking Endpoints (Flow B)
// ─────────────────────────────────────────────────────────────────────────────

export type AttendanceStatusType =
  | 'not_checked_in'
  | 'active'
  | 'on_break'
  | 'offline_no_signal'
  | 'logged_out_duty'
  | 'checked_out';

export interface MyTrackingStatus {
  tracking_active: boolean;
  status: AttendanceStatusType;
  active_date: string;
  session_id?: number | null;
  source?: string | null;
  check_in_at?: string | null;
  check_out_at?: string | null;
  last_ping_at?: string | null;
  last_lat?: number | null;
  last_lng?: number | null;
  is_offline_pending?: boolean;
}

export const getMyTrackingStatusRaw = () =>
  request<MyTrackingStatus>('GET', '/api/tracking/my-status');

export async function getMyTrackingStatusWithCache(): Promise<MyTrackingStatus> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = await getCachedTrackingAppState();
    if (cached) return cached;
    return {
      tracking_active: false,
      status: 'not_checked_in',
      active_date: getTodayPktDateString(),
    };
  }

  try {
    const live = await getMyTrackingStatusRaw();
    const cached = await getCachedTrackingAppState();
    if (cached?.is_offline_pending) {
      return cached;
    }
    await saveCachedTrackingAppState({
      tracking_active: live.tracking_active,
      status: live.status,
      active_date: live.active_date,
      session_id: live.session_id,
      source: live.source,
      check_in_at: live.check_in_at,
      check_out_at: live.check_out_at,
      last_ping_at: live.last_ping_at,
      last_lat: live.last_lat,
      last_lng: live.last_lng,
      is_offline_pending: false,
    });
    return live;
  } catch (err: any) {
    const cached = await getCachedTrackingAppState();
    if (cached) return cached;
    throw err;
  }
}

export const softwareCheckInRaw = (payload: {
  latitude?: number | null;
  longitude?: number | null;
  recorded_at?: string;
}) => request<MyTrackingStatus>('POST', '/api/attendance/software-check-in', payload);

export async function softwareCheckIn(payload: {
  latitude?: number | null;
  longitude?: number | null;
  recorded_at?: string;
}): Promise<MyTrackingStatus & { queued_offline?: boolean }> {
  const recordedAt = payload.recorded_at || new Date().toISOString();
  const fullPayload = { ...payload, recorded_at: recordedAt };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueSyncJob({
      type: 'SOFTWARE_CHECK_IN',
      payload: fullPayload,
    });
    const saved = await saveCachedTrackingAppState({
      tracking_active: true,
      status: 'active',
      active_date: getTodayPktDateString(),
      source: 'software',
      check_in_at: recordedAt,
      check_out_at: null,
      last_ping_at: payload.latitude != null ? recordedAt : null,
      last_lat: payload.latitude ?? null,
      last_lng: payload.longitude ?? null,
      is_offline_pending: true,
    });
    return { ...saved, queued_offline: true };
  }

  try {
    const res = await softwareCheckInRaw(fullPayload);
    await saveCachedTrackingAppState({
      ...res,
      is_offline_pending: false,
    });
    return res;
  } catch (err: any) {
    if (isOfflineNetworkFailure(err)) {
      await enqueueSyncJob({
        type: 'SOFTWARE_CHECK_IN',
        payload: fullPayload,
      });
      const saved = await saveCachedTrackingAppState({
        tracking_active: true,
        status: 'active',
        active_date: getTodayPktDateString(),
        source: 'software',
        check_in_at: recordedAt,
        check_out_at: null,
        last_ping_at: payload.latitude != null ? recordedAt : null,
        last_lat: payload.latitude ?? null,
        last_lng: payload.longitude ?? null,
        is_offline_pending: true,
      });
      return { ...saved, queued_offline: true };
    }
    throw err;
  }
}

export const softwareCheckOutRaw = (payload: {
  latitude?: number | null;
  longitude?: number | null;
  recorded_at?: string;
}) => request<MyTrackingStatus>('POST', '/api/attendance/software-check-out', payload);

export async function softwareCheckOut(payload: {
  latitude?: number | null;
  longitude?: number | null;
  recorded_at?: string;
}): Promise<MyTrackingStatus & { queued_offline?: boolean }> {
  const recordedAt = payload.recorded_at || new Date().toISOString();
  const fullPayload = { ...payload, recorded_at: recordedAt };
  const prevCached = await getCachedTrackingAppState();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueSyncJob({
      type: 'SOFTWARE_CHECK_OUT',
      payload: fullPayload,
    });
    const saved = await saveCachedTrackingAppState({
      tracking_active: false,
      status: 'checked_out',
      active_date: getTodayPktDateString(),
      source: prevCached?.source || 'software',
      check_in_at: prevCached?.check_in_at || null,
      check_out_at: recordedAt,
      last_ping_at: payload.latitude != null ? recordedAt : prevCached?.last_ping_at || null,
      last_lat: payload.latitude ?? prevCached?.last_lat ?? null,
      last_lng: payload.longitude ?? prevCached?.last_lng ?? null,
      is_offline_pending: true,
    });
    return { ...saved, queued_offline: true };
  }

  try {
    const res = await softwareCheckOutRaw(fullPayload);
    await saveCachedTrackingAppState({
      ...res,
      is_offline_pending: false,
    });
    return res;
  } catch (err: any) {
    if (isOfflineNetworkFailure(err)) {
      await enqueueSyncJob({
        type: 'SOFTWARE_CHECK_OUT',
        payload: fullPayload,
      });
      const saved = await saveCachedTrackingAppState({
        tracking_active: false,
        status: 'checked_out',
        active_date: getTodayPktDateString(),
        source: prevCached?.source || 'software',
        check_in_at: prevCached?.check_in_at || null,
        check_out_at: recordedAt,
        last_ping_at: payload.latitude != null ? recordedAt : prevCached?.last_ping_at || null,
        last_lat: payload.latitude ?? prevCached?.last_lat ?? null,
        last_lng: payload.longitude ?? prevCached?.last_lng ?? null,
        is_offline_pending: true,
      });
      return { ...saved, queued_offline: true };
    }
    throw err;
  }
}

export const batchSyncGpsRaw = (points: { latitude: number; longitude: number; recorded_at: string }[]) =>
  request<{ status: string; saved: number; recorded_at?: string }>('POST', '/api/tracking/batch-sync', { points });

export async function pushOrQueueGpsCoordinate(lat: number, lng: number): Promise<{
  synced: boolean;
  recorded_at: string;
}> {
  const recordedAt = new Date().toISOString();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueOfflineGpsPoint({ latitude: lat, longitude: lng, recorded_at: recordedAt });
    return { synced: false, recorded_at: recordedAt };
  }

  try {
    const queued = await getQueuedGpsPoints();
    const batch = [
      ...queued.map((q) => ({
        latitude: q.latitude,
        longitude: q.longitude,
        recorded_at: q.recorded_at,
      })),
      { latitude: lat, longitude: lng, recorded_at: recordedAt },
    ];
    await batchSyncGpsRaw(batch);
    if (queued.length > 0) {
      await clearQueuedGpsPoints(queued.map((q) => q.point_id));
    }
    return { synced: true, recorded_at: recordedAt };
  } catch (err: any) {
    if (isOfflineNetworkFailure(err)) {
      await enqueueOfflineGpsPoint({ latitude: lat, longitude: lng, recorded_at: recordedAt });
      return { synced: false, recorded_at: recordedAt };
    }
    throw err;
  }
}

export async function flushOfflineGpsQueue(): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  const queued = await getQueuedGpsPoints();
  if (queued.length === 0) return 0;

  try {
    await batchSyncGpsRaw(
      queued.map((q) => ({
        latitude: q.latitude,
        longitude: q.longitude,
        recorded_at: q.recorded_at,
      }))
    );
    await clearQueuedGpsPoints(queued.map((q) => q.point_id));
    return queued.length;
  } catch {
    return 0;
  }
}

export const notifyDutyLogout = async () => {
  try {
    const prev = await getCachedTrackingAppState();
    if (prev) {
      await saveCachedTrackingAppState({
        ...prev,
        tracking_active: false,
        status: prev.tracking_active ? 'logged_out_duty' : prev.status,
      });
    }
    return await request<{ status: string; tracking_active: boolean }>('POST', '/api/tracking/duty-logout');
  } catch {
    return { status: 'logged_out_duty', tracking_active: false };
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Unified Admin Tracking & Attendance Endpoints (Flow C)
// ─────────────────────────────────────────────────────────────────────────────

export interface PunchLogItem {
  id: number;
  punched_at: string;
  punch_type: 'in' | 'out';
  punch_label: string;
  source: 'zkteco' | 'software';
  latitude?: number | null;
  longitude?: number | null;
}

export interface UnifiedSellerAttendanceStatus {
  seller_id: number;
  username: string;
  email: string;
  phone?: string | null;
  department?: string | null;
  zk_user_id?: string | null;
  zk_user_name?: string | null;
  date: string;
  session_id?: number | null;
  status: AttendanceStatusType;
  tracking_active: boolean;
  source?: 'zkteco' | 'software' | 'hybrid' | null;
  first_check_in_at?: string | null;
  final_check_out_at?: string | null;
  last_ping_at?: string | null;
  last_lat?: number | null;
  last_lng?: number | null;
  punches: PunchLogItem[];
  ping_count: number;
}

export interface RoutePoint {
  latitude: number;
  longitude: number;
  accuracy?: number;
  recorded_at: string;
}

export const getUnifiedAdminTracking = (date?: string) => {
  const q = date ? `?date=${encodeURIComponent(date)}` : '';
  return request<UnifiedSellerAttendanceStatus[]>('GET', `/api/admin/tracking/sellers${q}`);
};

export const getSellerDailyRoute = (sellerId: number, date?: string) => {
  const q = date ? `?date=${encodeURIComponent(date)}` : '';
  return request<{ session_id: number; points: RoutePoint[] }>('GET', `/api/admin/tracking/route/${sellerId}${q}`);
};

export function createTrackingWebSocket(token: string): WebSocket {
  return new WebSocket(`${WS_BASE}/ws/admin/tracking?token=${token}`);
}
