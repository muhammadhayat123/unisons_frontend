const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://unisonsbackend-production.up.railway.app';

import {
  saveCachedCustomers,
  getCachedCustomers,
  getCachedCustomerById,
  putCachedCustomer,
  createOfflineCustomerWithQueue,
  createOfflineInquiryWithQueue,
  getSyncQueueJobs,
  deleteSyncQueueJob,
  updateSyncQueueJob,
  removeCachedCustomer,
  replaceTempCustomerIdInSyncQueue,
  deserializeFiles,
  saveCachedTrackingAppState,
} from './offline-sync';
import {
  softwareCheckInRaw,
  softwareCheckOutRaw,
  flushOfflineGpsQueue,
} from './tracking-api';
import { compressAttachmentFiles } from './image-compression';

export type Designation = 'admin' | 'seller';

export interface AuthResponse {
  status: string;
  message: string;
  data: {
    id: number;
    username: string;
    email: string;
    designation: Designation;
    department?: string | null;
    seller_role?: string | null;
    token: string;
  };
}

interface ApiError { detail: string | { msg: string; type: string }[]; }

async function parseError(res: Response): Promise<string> {
  try {
    const body: ApiError = await res.json();
    if (typeof body.detail === 'string') return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((e: any) => e.msg).join(', ');
  } catch {}
  return `Request failed with status ${res.status}`;
}

export function isNetworkOrOfflineError(err: any): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err?.message || '');
  return (
    msg.includes('Cannot connect to backend server') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed')
  );
}

export async function apiCall<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (networkErr: any) {
    throw new Error(
      `Cannot connect to backend server at ${BASE_URL}. Please ensure the backend is running and PostgreSQL is active.`
    );
  }

  if (!res.ok) throw new Error(await parseError(res));
  if (res.status === 204) return undefined as T;
  return res.json();
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return apiCall<T>(path, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// Auth
export const authService = {
  login: (payload: { email: string; password: string }): Promise<AuthResponse> =>
    apiCall<AuthResponse>('/user/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  verifyEmail: (payload: { email: string }): Promise<{ status: string; message: string; email: string; username?: string }> =>
    apiCall('/api/auth/verify-email', { method: 'POST', body: JSON.stringify(payload) }),
  updatePasswordDirect: (payload: { email: string; new_password: string; confirm_password?: string }): Promise<{ status: string; message: string }> =>
    apiCall('/api/auth/update-password-direct', { method: 'POST', body: JSON.stringify(payload) }),
};


// ─────────────────────────────────────────────────────────────────────────────
// Customers (with Offline IndexedDB Caching & Offline Creation Support)
// ─────────────────────────────────────────────────────────────────────────────

export const getCustomers = async (params: Record<string, any> = {}) => {
  const search = (params.search || '').toString().trim().toLowerCase();

  const filterList = (list: any[]) => {
    if (!search) return list;
    return list.filter((c) =>
      [c.customer_name, c.customer_ref_id, c.email, c.phone, c.sector, c.city]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search))
    );
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = await getCachedCustomers();
    const filtered = filterList(cached);
    return { total: filtered.length, customers: filtered, is_offline_cache: true };
  }

  try {
    const q = new URLSearchParams(params as any).toString();
    const res = await request<any>('GET', `/api/customers${q ? '?' + q : ''}`);
    if (res && Array.isArray(res.customers)) {
      // Only overwrite full cache when fetching unfiltered customer list
      if (!search && (!params.skip || Number(params.skip) === 0)) {
        await saveCachedCustomers(res.customers);
      } else {
        for (const c of res.customers) {
          await putCachedCustomer(c);
        }
      }
      // Merge any unsynced temp_cust_* records so they remain visible in dropdowns/tables
      const allCached = await getCachedCustomers();
      const tempOffline = allCached.filter((c) => String(c.id).startsWith('temp_cust_'));
      const merged = [
        ...filterList(tempOffline),
        ...res.customers.filter((c: any) => !tempOffline.some((t) => String(t.id) === String(c.id))),
      ];
      return { ...res, total: (res.total ?? res.customers.length) + tempOffline.length, customers: merged };
    }
    return res;
  } catch (err: any) {
    if (isNetworkOrOfflineError(err)) {
      const cached = await getCachedCustomers();
      const filtered = filterList(cached);
      return { total: filtered.length, customers: filtered, is_offline_cache: true };
    }
    throw err;
  }
};

export function normalizeCustomerFields(data: Record<string, any>) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [
    key, typeof value === 'string' ? value.trim() || null : value,
  ]));
}

function customerPayload(data: Record<string, any>) {
  const payload = normalizeCustomerFields(data);
  if (!payload.customer_name || !payload.city || !payload.phone) {
    throw new Error('Customer, city, and phone are required.');
  }
  if (Array.isArray(payload.personnel)) {
    payload.personnel = payload.personnel.map(normalizeCustomerFields)
      .filter((p: Record<string, any>) => p.cp_name || p.department || p.desg || p.email || p.phone);
  }
  return payload;
}

export const createCustomerRaw = (data: any) => request<any>('POST', '/api/customers', customerPayload(data));

export const createCustomer = async (data: any) => {
  const payload = customerPayload(data);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return createOfflineCustomerWithQueue(payload);
  }
  try {
    const created = await request<any>('POST', '/api/customers', payload);
    if (created && created.id) {
      await putCachedCustomer(created);
    }
    return created;
  } catch (err: any) {
    if (isNetworkOrOfflineError(err)) {
      return createOfflineCustomerWithQueue(payload);
    }
    throw err;
  }
};

export const getCustomer = async (id: number | string) => {
  if (String(id).startsWith('temp_cust_') || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const cached = await getCachedCustomerById(id);
    if (cached) return cached;
  }
  try {
    const cust = await request<any>('GET', `/api/customers/${id}`);
    if (cust && cust.id) {
      await putCachedCustomer(cust);
    }
    return cust;
  } catch (err: any) {
    if (isNetworkOrOfflineError(err)) {
      const cached = await getCachedCustomerById(id);
      if (cached) return cached;
    }
    throw err;
  }
};

export const updateCustomer = (id: number, data: any) => request<any>('PUT', `/api/customers/${id}`, customerPayload(data));
export const deleteCustomer = (id: number) => request<void>('DELETE', `/api/customers/${id}`);


// ─────────────────────────────────────────────────────────────────────────────
// Inquiries & PDF Download
// ─────────────────────────────────────────────────────────────────────────────

export const getInquiries = (params: Record<string, any> = {}) => {
  const q = new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([,v]) => v !== undefined && v !== '')) as any).toString();
  return request<any>('GET', `/api/inquiries${q ? '?' + q : ''}`);
};

export const createInquiryRaw = (data: any) => request<any>('POST', '/api/inquiries', data);

export const createInquiry = async (data: any, attachmentFiles: File[] = []) => {
  const hasTempCustomer = String(data?.customer_id || '').startsWith('temp_cust_');

  if ((typeof navigator !== 'undefined' && navigator.onLine === false) || hasTempCustomer) {
    return createOfflineInquiryWithQueue(data, attachmentFiles);
  }

  try {
    return await createInquiryRaw(data);
  } catch (err: any) {
    if (isNetworkOrOfflineError(err)) {
      return createOfflineInquiryWithQueue(data, attachmentFiles);
    }
    throw err;
  }
};

export const getInquiry = (id: number | string) => request<any>('GET', `/api/inquiries/${id}`);
export const updateInquiry = (id: number | string, data: any) => request<any>('PUT', `/api/inquiries/${id}`, data);
export const updateInquiryStatus = (id: number | string, status: string) => request<any>('PATCH', `/api/inquiries/${id}/status`, { status });
export const getInquiryEditHistory = (id: number | string) => request<any>('GET', `/api/inquiries/${id}/edit-history`);
export const deleteInquiry = (id: number | string) => request<void>('DELETE', `/api/inquiries/${id}`);

export const downloadInquiryPDF = async (id: number | string): Promise<{ blob: Blob; filename?: string }> => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api/inquiries/${id}/pdf`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch (networkErr: any) {
    throw new Error(`Cannot connect to backend server at ${BASE_URL}.`);
  }
  if (!res.ok) throw new Error(await parseError(res));

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] ? match[1].trim() : undefined;
  const rawBlob = await res.blob();
  const pdfBlob = rawBlob.type === 'application/pdf' ? rawBlob : new Blob([rawBlob], { type: 'application/pdf' });
  return { blob: pdfBlob, filename };
};

/**
 * Triggers a reliable Blob download with a clean filename (e.g. `INQ-0047.pdf`)
 * that works seamlessly on both desktop and mobile browsers / WebViews.
 */
export async function triggerInquiryPDFDownload(id: number | string, inquiryRefId?: string): Promise<void> {
  const { blob, filename: serverFilename } = await downloadInquiryPDF(id);
  const cleanRef = (inquiryRefId || serverFilename?.replace(/\.pdf$/i, '') || `INQ-${String(id).padStart(4, '0')}`).replace(/^inquiry-/i, '');
  const finalFilename = cleanRef.toLowerCase().endsWith('.pdf') ? cleanRef : `${cleanRef}.pdf`;

  if (typeof window === 'undefined') return;

  // Support IE / legacy Edge msSaveOrOpenBlob if present
  const nav = window.navigator as any;
  if (nav && typeof nav.msSaveOrOpenBlob === 'function') {
    nav.msSaveOrOpenBlob(blob, finalFilename);
    return;
  }

  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = blobUrl;
  a.download = finalFilename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();

  // Delay revoking object URL so mobile browsers/WebViews have time to hand off the Blob stream to the OS download manager
  setTimeout(() => {
    try {
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch {}
  }, 10_000);
}

export const uploadInquiryAttachments = async (inquiryId: number | string, files: File[]): Promise<any> => {
  if (!files || files.length === 0) return { status: 'success', attachments: [] };
  const compressedFiles = await compressAttachmentFiles(files);
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const formData = new FormData();
  compressedFiles.forEach((f) => formData.append('files', f));

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api/inquiries/${inquiryId}/attachments`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
  } catch (networkErr: any) {
    throw new Error(`Cannot connect to backend server at ${BASE_URL}.`);
  }
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
};

export const getInquiryAttachmentUrl = (
  inquiryId: number | string,
  attachmentId: number | string,
  inline = false
): string => {
  return `${BASE_URL}/api/inquiries/${inquiryId}/attachments/${attachmentId}${inline ? '?inline=true' : ''}`;
};

export const deleteInquiryAttachment = (inquiryId: number | string, attachmentId: number | string) =>
  request<void>('DELETE', `/api/inquiries/${inquiryId}/attachments/${attachmentId}`);

// ─────────────────────────────────────────────────────────────────────────────
// Dependency-Aware Offline Sync Engine (FIFO)
// ─────────────────────────────────────────────────────────────────────────────

let isSyncInProgress = false;

/**
 * Dependency-Aware Sync (FIFO):
 * 1. Processes `CREATE_CUSTOMER` jobs first.
 * 2. When FastAPI returns the real database `customer_id`, replaces the matching
 *    `temp_cust_*` ID in all pending `CREATE_INQUIRY` payloads in `sync_queue`
 *    and updates `cached_customers`.
 * 3. Submits `CREATE_INQUIRY` jobs and uploads any compressed attachments.
 */
export async function processOfflineSyncQueue(): Promise<{
  syncedCustomers: number;
  syncedInquiries: number;
  remaining: number;
}> {
  if (typeof window === 'undefined') return { syncedCustomers: 0, syncedInquiries: 0, remaining: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const jobs = await getSyncQueueJobs();
    return { syncedCustomers: 0, syncedInquiries: 0, remaining: jobs.length };
  }
  if (isSyncInProgress) {
    const jobs = await getSyncQueueJobs();
    return { syncedCustomers: 0, syncedInquiries: 0, remaining: jobs.length };
  }

  isSyncInProgress = true;
  let syncedCustomers = 0;
  let syncedInquiries = 0;

  try {
    // Pass 1: Process all CREATE_CUSTOMER jobs in FIFO order first
    let jobs = await getSyncQueueJobs();
    const customerJobs = jobs.filter((j) => j.type === 'CREATE_CUSTOMER');

    for (const job of customerJobs) {
      try {
        job.status = 'syncing';
        await updateSyncQueueJob(job);

        const createdCustomer = await createCustomerRaw(job.payload);
        const realCustomerId = createdCustomer?.id;

        if (realCustomerId && job.temp_id) {
          // Replace temp_cust_* in all pending CREATE_INQUIRY jobs in sync_queue
          await replaceTempCustomerIdInSyncQueue(job.temp_id, realCustomerId);
          // Remove temp customer from cached_customers and insert real customer
          await removeCachedCustomer(job.temp_id);
          await putCachedCustomer(createdCustomer);
        }

        await deleteSyncQueueJob(job.job_id);
        syncedCustomers++;
      } catch (err: any) {
        job.status = 'failed';
        job.error_message = err?.message || 'Failed to sync customer';
        await updateSyncQueueJob(job);
        if (isNetworkOrOfflineError(err)) {
          break; // Stop syncing if connection dropped again
        }
      }
    }

    // Pass 2: Reload queue (with updated real customer_ids) and process CREATE_INQUIRY jobs in FIFO order
    jobs = await getSyncQueueJobs();
    const inquiryJobs = jobs.filter((j) => j.type === 'CREATE_INQUIRY');

    for (const job of inquiryJobs) {
      // If inquiry still references an unsynced temp_cust_*, skip until that customer succeeds
      if (String(job.payload?.customer_id || '').startsWith('temp_cust_')) {
        continue;
      }

      try {
        job.status = 'syncing';
        await updateSyncQueueJob(job);

        const createdInq = await createInquiryRaw(job.payload);
        const realInquiryId = createdInq?.id;

        if (realInquiryId && job.attachments && job.attachments.length > 0) {
          const filesToUpload = deserializeFiles(job.attachments);
          await uploadInquiryAttachments(realInquiryId, filesToUpload);
        }

        await deleteSyncQueueJob(job.job_id);
        syncedInquiries++;
      } catch (err: any) {
        job.status = 'failed';
        job.error_message = err?.message || 'Failed to sync inquiry';
        await updateSyncQueueJob(job);
        if (isNetworkOrOfflineError(err)) {
          break;
        }
      }
    }
    // Pass 3: Process queued offline SOFTWARE_CHECK_IN and SOFTWARE_CHECK_OUT attendance punches in FIFO order
    jobs = await getSyncQueueJobs();
    const attendanceJobs = jobs.filter(
      (j) => j.type === 'SOFTWARE_CHECK_IN' || j.type === 'SOFTWARE_CHECK_OUT'
    );

    for (const job of attendanceJobs) {
      try {
        job.status = 'syncing';
        await updateSyncQueueJob(job);

        const res =
          job.type === 'SOFTWARE_CHECK_IN'
            ? await softwareCheckInRaw(job.payload)
            : await softwareCheckOutRaw(job.payload);

        await saveCachedTrackingAppState({
          ...res,
          is_offline_pending: false,
        });
        await deleteSyncQueueJob(job.job_id);
      } catch (err: any) {
        if (isNetworkOrOfflineError(err)) {
          job.status = 'failed';
          job.error_message = err?.message || 'Offline';
          await updateSyncQueueJob(job);
          break;
        } else {
          // Non-network rejection (e.g. already checked out today): remove from queue so it doesn't block
          await deleteSyncQueueJob(job.job_id);
        }
      }
    }

    // Pass 4: Flush any offline-queued GPS coordinates from IndexedDB gps_queue
    await flushOfflineGpsQueue();
  } finally {
    isSyncInProgress = false;
  }

  const remainingJobs = await getSyncQueueJobs();
  if (typeof window !== 'undefined' && (syncedCustomers > 0 || syncedInquiries > 0)) {
    window.dispatchEvent(
      new CustomEvent('unisons:sync-completed', {
        detail: { syncedCustomers, syncedInquiries, remaining: remainingJobs.length },
      })
    );
  }
  return { syncedCustomers, syncedInquiries, remaining: remainingJobs.length };
}

// Admins
export const getAdmins = () => request<any>('GET', '/api/admins');
export const createAdmin = (data: any) => request<any>('POST', '/api/admins', data);
export const updateAdmin = (id: number, data: any) => request<any>('PUT', `/api/admins/${id}`, data);
export const toggleAdmin = (id: number) => request<any>('PATCH', `/api/admins/${id}/toggle-active`);
export const deleteAdmin = (id: number) => request<void>('DELETE', `/api/admins/${id}`);

// Sellers
export const getSellers = () => request<any>('GET', '/api/sellers');
export const createSeller = (data: any) => request<any>('POST', '/api/sellers', data);
export const updateSeller = (id: number, data: any) => request<any>('PUT', `/api/sellers/${id}`, data);
export const toggleSeller = (id: number) => request<any>('PATCH', `/api/sellers/${id}/toggle-active`);
export const deleteSeller = (id: number) => request<void>('DELETE', `/api/sellers/${id}`);

export const getDashboardStats = () => request<any>('GET', '/api/inquiries/dashboard/stats');
