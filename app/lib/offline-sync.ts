"use client";
import { compressAttachmentFile } from './image-compression';

const DB_NAME = 'unisons_offline_db';
const DB_VERSION = 2;
const STORE_CACHED_CUSTOMERS = 'cached_customers';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORE_APP_STATE = 'app_state';
const STORE_GPS_QUEUE = 'gps_queue';

export interface CachedCustomer {
  id: number | string; // real DB number or temp_cust_<timestamp>
  customer_ref_id: string;
  customer_name: string;
  sector?: string;
  city?: string;
  email?: string;
  phone?: string;
  website?: string;
  factory_address?: string;
  ho_address?: string;
  cust_type?: string;
  personnel?: any[];
  is_offline_temp?: boolean;
  created_at?: string;
  [key: string]: any;
}

export interface SerializedFile {
  name: string;
  type: string;
  size: number;
  lastModified: number;
  blob: Blob;
}

export type SyncJobType =
  | 'CREATE_CUSTOMER'
  | 'CREATE_INQUIRY'
  | 'SOFTWARE_CHECK_IN'
  | 'SOFTWARE_CHECK_OUT';

export interface SyncQueueJob {
  job_id: string;
  type: SyncJobType;
  temp_id?: string;
  payload: any;
  attachments?: SerializedFile[];
  created_at: number; // timestamp for strict FIFO ordering
  status: 'pending' | 'syncing' | 'failed';
  error_message?: string;
}

export interface CachedTrackingAppState {
  key: 'my_tracking_status';
  tracking_active: boolean;
  status:
    | 'not_checked_in'
    | 'active'
    | 'on_break'
    | 'offline_no_signal'
    | 'logged_out_duty'
    | 'checked_out';
  active_date: string; // YYYY-MM-DD in Asia/Karachi
  session_id?: number | null;
  source?: string | null;
  check_in_at?: string | null;
  check_out_at?: string | null;
  last_ping_at?: string | null;
  last_lat?: number | null;
  last_lng?: number | null;
  is_offline_pending?: boolean;
  updated_at: number;
}

export interface QueuedGpsPoint {
  point_id: string;
  latitude: number;
  longitude: number;
  recorded_at: string; // ISO string
  created_at: number;
}

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this environment.'));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CACHED_CUSTOMERS)) {
        db.createObjectStore(STORE_CACHED_CUSTOMERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        const store = db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'job_id' });
        store.createIndex('created_at', 'created_at', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_APP_STATE)) {
        db.createObjectStore(STORE_APP_STATE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_GPS_QUEUE)) {
        const gpsStore = db.createObjectStore(STORE_GPS_QUEUE, { keyPath: 'point_id' });
        gpsStore.createIndex('created_at', 'created_at', { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// APP STATE (Offline Attendance Status Cache)
// ─────────────────────────────────────────────────────────────────────────────

export function getTodayPktDateString(now: Date = new Date()): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(now); // YYYY-MM-DD
  } catch {
    return now.toISOString().split('T')[0];
  }
}

export async function saveCachedTrackingAppState(
  state: Omit<CachedTrackingAppState, 'key' | 'updated_at'>
): Promise<CachedTrackingAppState> {
  const record: CachedTrackingAppState = {
    ...state,
    key: 'my_tracking_status',
    updated_at: Date.now(),
  };
  if (typeof window === 'undefined') return record;
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_APP_STATE, 'readwrite');
      const store = tx.objectStore(STORE_APP_STATE);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent('unisons:tracking-state-updated', { detail: record }));
  } catch {}
  return record;
}

export async function getCachedTrackingAppState(): Promise<CachedTrackingAppState | null> {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openOfflineDB();
    const record = await new Promise<CachedTrackingAppState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_APP_STATE, 'readonly');
      const store = tx.objectStore(STORE_APP_STATE);
      const req = store.get('my_tracking_status');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const todayPkt = getTodayPktDateString();
    if (record && record.active_date !== todayPkt) {
      // Stale previous day state: reset for today
      return {
        key: 'my_tracking_status',
        tracking_active: false,
        status: 'not_checked_in',
        active_date: todayPkt,
        updated_at: Date.now(),
      };
    }
    return record;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GPS QUEUE OPERATIONS (Offline SITE Area GPS Buffering)
// ─────────────────────────────────────────────────────────────────────────────

export async function enqueueOfflineGpsPoint(point: {
  latitude: number;
  longitude: number;
  recorded_at?: string;
}): Promise<QueuedGpsPoint> {
  const now = Date.now();
  const record: QueuedGpsPoint = {
    point_id: `gps_${now}_${Math.random().toString(36).slice(2, 8)}`,
    latitude: point.latitude,
    longitude: point.longitude,
    recorded_at: point.recorded_at || new Date(now).toISOString(),
    created_at: now,
  };
  if (typeof window === 'undefined') return record;
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GPS_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_GPS_QUEUE);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent('unisons:gps-queue-updated'));
  } catch {}
  return record;
}

export async function getQueuedGpsPoints(): Promise<QueuedGpsPoint[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openOfflineDB();
    const items = await new Promise<QueuedGpsPoint[]>((resolve, reject) => {
      const tx = db.transaction(STORE_GPS_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_GPS_QUEUE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.created_at - b.created_at);
  } catch {
    return [];
  }
}

export async function clearQueuedGpsPoints(pointIds: string[]): Promise<void> {
  if (typeof window === 'undefined' || pointIds.length === 0) return;
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GPS_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_GPS_QUEUE);
      for (const id of pointIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent('unisons:gps-queue-updated'));
  } catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
// CACHED CUSTOMERS OPERATIONS
// ─────────────────────────────────────────────────────────────────────────────

export async function saveCachedCustomers(customers: any[]): Promise<void> {
  if (typeof window === 'undefined' || !Array.isArray(customers)) return;
  try {
    const db = await openOfflineDB();
    const existingTemps = await getOfflineTempCustomers();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHED_CUSTOMERS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_CUSTOMERS);

      store.clear();

      for (const tempCust of existingTemps) {
        store.put(tempCust);
      }

      for (const c of customers) {
        if (c && c.id !== undefined && c.id !== null) {
          store.put({
            ...c,
            is_offline_temp: String(c.id).startsWith('temp_cust_'),
          });
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function putCachedCustomer(customer: CachedCustomer): Promise<void> {
  if (typeof window === 'undefined' || !customer) return;
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHED_CUSTOMERS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_CUSTOMERS);
      store.put(customer);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function removeCachedCustomer(id: number | string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHED_CUSTOMERS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_CUSTOMERS);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function getCachedCustomers(): Promise<CachedCustomer[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openOfflineDB();
    const items = await new Promise<CachedCustomer[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHED_CUSTOMERS, 'readonly');
      const store = tx.objectStore(STORE_CACHED_CUSTOMERS);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => {
      const aTemp = String(a.id).startsWith('temp_cust_') ? 1 : 0;
      const bTemp = String(b.id).startsWith('temp_cust_') ? 1 : 0;
      if (aTemp !== bTemp) return bTemp - aTemp;
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bTime - aTime;
    });
  } catch {
    return [];
  }
}

export async function getCachedCustomerById(id: number | string): Promise<CachedCustomer | null> {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openOfflineDB();
    const item = await new Promise<CachedCustomer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHED_CUSTOMERS, 'readonly');
      const store = tx.objectStore(STORE_CACHED_CUSTOMERS);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (item) return item;
    const all = await getCachedCustomers();
    return all.find((c) => String(c.id) === String(id)) || null;
  } catch {
    return null;
  }
}

async function getOfflineTempCustomers(): Promise<CachedCustomer[]> {
  const all = await getCachedCustomers();
  return all.filter((c) => String(c.id).startsWith('temp_cust_'));
}

// ─────────────────────────────────────────────────────────────────────────────
// SYNC QUEUE OPERATIONS
// ─────────────────────────────────────────────────────────────────────────────

export async function enqueueSyncJob(
  job: Omit<SyncQueueJob, 'job_id' | 'created_at' | 'status'> & { job_id?: string; created_at?: number }
): Promise<SyncQueueJob> {
  const now = job.created_at ?? Date.now();
  const fullJob: SyncQueueJob = {
    job_id: job.job_id || `job_${now}_${Math.random().toString(36).slice(2, 8)}`,
    type: job.type,
    temp_id: job.temp_id,
    payload: job.payload,
    attachments: job.attachments,
    created_at: now,
    status: 'pending',
  };

  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    store.put(fullJob);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifySyncQueueUpdated();
  return fullJob;
}

export async function getSyncQueueJobs(): Promise<SyncQueueJob[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openOfflineDB();
    const jobs = await new Promise<SyncQueueJob[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return jobs.sort((a, b) => {
      if (a.created_at !== b.created_at) return a.created_at - b.created_at;
      if (a.type === 'CREATE_CUSTOMER' && b.type !== 'CREATE_CUSTOMER') return -1;
      if (b.type === 'CREATE_CUSTOMER' && a.type !== 'CREATE_CUSTOMER') return 1;
      return 0;
    });
  } catch {
    return [];
  }
}

export async function updateSyncQueueJob(job: SyncQueueJob): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    store.put(job);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifySyncQueueUpdated();
}

export async function deleteSyncQueueJob(jobId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    store.delete(jobId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifySyncQueueUpdated();
}

export async function replaceTempCustomerIdInSyncQueue(
  tempCustomerId: string,
  realCustomerId: number
): Promise<void> {
  const jobs = await getSyncQueueJobs();
  for (const job of jobs) {
    if (
      job.type === 'CREATE_INQUIRY' &&
      job.payload &&
      String(job.payload.customer_id) === String(tempCustomerId)
    ) {
      job.payload = {
        ...job.payload,
        customer_id: realCustomerId,
      };
      await updateSyncQueueJob(job);
    }
  }
}

export async function createOfflineCustomerWithQueue(customerPayload: any): Promise<CachedCustomer> {
  const timestamp = Date.now();
  const tempId = `temp_cust_${timestamp}`;
  const offlineCustomer: CachedCustomer = {
    ...customerPayload,
    id: tempId,
    customer_ref_id: `OFFLINE-${String(timestamp).slice(-4)}`,
    customer_name: customerPayload.customer_name || 'Offline Customer',
    is_offline_temp: true,
    created_at: new Date(timestamp).toISOString(),
  };

  await putCachedCustomer(offlineCustomer);
  await enqueueSyncJob({
    type: 'CREATE_CUSTOMER',
    temp_id: tempId,
    payload: customerPayload,
    created_at: timestamp,
  });

  return offlineCustomer;
}

export async function createOfflineInquiryWithQueue(
  inquiryPayload: any,
  attachmentFiles: File[] = []
): Promise<{ id: string; inquiry_ref_id: string; is_offline: boolean }> {
  const timestamp = Date.now();
  const tempInqId = `temp_inq_${timestamp}`;

  const serializedAttachments: SerializedFile[] = [];
  for (const rawFile of attachmentFiles) {
    const processed = await compressAttachmentFile(rawFile);
    serializedAttachments.push({
      name: processed.name,
      type: processed.type || 'application/octet-stream',
      size: processed.size,
      lastModified: processed.lastModified || timestamp,
      blob: processed,
    });
  }

  await enqueueSyncJob({
    type: 'CREATE_INQUIRY',
    temp_id: tempInqId,
    payload: inquiryPayload,
    attachments: serializedAttachments,
    created_at: timestamp,
  });

  return {
    id: tempInqId,
    inquiry_ref_id: `OFFLINE-INQ-${String(timestamp).slice(-4)}`,
    is_offline: true,
  };
}

export function deserializeFiles(serialized: SerializedFile[] = []): File[] {
  return serialized.map(
    (s) =>
      new File([s.blob], s.name, {
        type: s.type || 'application/octet-stream',
        lastModified: s.lastModified || Date.now(),
      })
  );
}

function notifySyncQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('unisons:sync-queue-updated'));
  }
}
