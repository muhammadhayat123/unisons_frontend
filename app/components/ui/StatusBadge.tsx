import React from 'react';
import { getStoredUser, resolveSellerRole, ROLE_DEPARTMENTS, SellerRoleKey, StoredUser } from '@/app/lib/auth';

export const INQUIRY_STATUSES = [
  '1. Inquiry Received',
  '2. Inquiry Proceed',
  '3. Quotation Submit',
  '4. Under Negotiation',
  '5. Purchase Order',
  'Sub Status Loss',
  'Sub Status Scrap',
  '6. Letter of Credit',
  '7. Commission Invoice',
] as const;

export const MAIN_PIPELINE_STATUSES = [
  '1. Inquiry Received',
  '2. Inquiry Proceed',
  '3. Quotation Submit',
  '4. Under Negotiation',
  '5. Purchase Order',
  '6. Letter of Credit',
  '7. Commission Invoice',
] as const;

export type InquiryStatusType = (typeof INQUIRY_STATUSES)[number];

export interface StatusStyleConfig {
  bg: string;
  text: string;
  border: string;
  dot: string;
  hex: string;
  isSubStatus?: boolean;
  shortLabel?: string;
}

const BASE_STYLES: Record<string, StatusStyleConfig> = {
  '1. Inquiry Received': {
    bg: 'bg-blue-100',
    text: 'text-blue-800',
    border: 'border-blue-300',
    dot: 'bg-blue-600',
    hex: '#2563eb',
  },
  '2. Inquiry Proceed': {
    bg: 'bg-orange-100',
    text: 'text-orange-800',
    border: 'border-orange-300',
    dot: 'bg-orange-600',
    hex: '#ea580c',
  },
  '3. Quotation Submit': {
    bg: 'bg-yellow-100',
    text: 'text-yellow-800',
    border: 'border-yellow-300',
    dot: 'bg-yellow-500',
    hex: '#eab308',
  },
  '4. Under Negotiation': {
    bg: 'bg-purple-100',
    text: 'text-purple-800',
    border: 'border-purple-300',
    dot: 'bg-purple-600',
    hex: '#9333ea',
  },
  '5. Purchase Order': {
    bg: 'bg-teal-100',
    text: 'text-teal-800',
    border: 'border-teal-300',
    dot: 'bg-teal-600',
    hex: '#0d9488',
  },
  'Sub Status Loss': {
    bg: 'bg-red-100',
    text: 'text-red-800',
    border: 'border-red-300',
    dot: 'bg-red-600',
    hex: '#dc2626',
    isSubStatus: true,
    shortLabel: 'Loss',
  },
  'Sub Status Scrap': {
    bg: 'bg-slate-200',
    text: 'text-slate-800',
    border: 'border-slate-400',
    dot: 'bg-slate-600',
    hex: '#475569',
    isSubStatus: true,
    shortLabel: 'Scrap',
  },
  '6. Letter of Credit': {
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    border: 'border-emerald-300',
    dot: 'bg-emerald-600',
    hex: '#16a34a',
  },
  '7. Commission Invoice': {
    bg: 'bg-pink-100',
    text: 'text-pink-800',
    border: 'border-pink-300',
    dot: 'bg-pink-600',
    hex: '#db2777',
  },
};

export const STATUS_STYLES: Record<string, StatusStyleConfig> = {
  ...BASE_STYLES,
  'Inquiry Received': BASE_STYLES['1. Inquiry Received'],
  '1. IR – Inquiry Received': BASE_STYLES['1. Inquiry Received'],
  'Inquiry Proceed': BASE_STYLES['2. Inquiry Proceed'],
  'Pending Inquiry Proceed': BASE_STYLES['2. Inquiry Proceed'],
  '2. IP – Inquiry Proceed': BASE_STYLES['2. Inquiry Proceed'],
  'Quotation Submit': BASE_STYLES['3. Quotation Submit'],
  'Pending Quotation Submit': BASE_STYLES['3. Quotation Submit'],
  '3. QS – Quotation Submit': BASE_STYLES['3. Quotation Submit'],
  'Under Negotiation': BASE_STYLES['4. Under Negotiation'],
  '4. UN – Under Negotiation': BASE_STYLES['4. Under Negotiation'],
  'Purchase Order': BASE_STYLES['5. Purchase Order'],
  '5. PO – Purchase Order': BASE_STYLES['5. Purchase Order'],
  'Letter of Credit': BASE_STYLES['6. Letter of Credit'],
  '6. LC – Letter of Credit': BASE_STYLES['6. Letter of Credit'],
  'Commission Invoice': BASE_STYLES['7. Commission Invoice'],
  'Commission Inquiry': BASE_STYLES['7. Commission Invoice'],
  '7. CI – Commission Invoice': BASE_STYLES['7. Commission Invoice'],
};

const NORMALIZATION_LOOKUP: Record<string, string> = {
  'inquiry received': '1. Inquiry Received',
  '1. inquiry received': '1. Inquiry Received',
  '1. ir – inquiry received': '1. Inquiry Received',
  '1. ir - inquiry received': '1. Inquiry Received',
  'ir – inquiry received': '1. Inquiry Received',
  'ir - inquiry received': '1. Inquiry Received',
  'new': '1. Inquiry Received',

  'pending inquiry proceed': '2. Inquiry Proceed',
  'pending inquiry proceed (request)': '2. Inquiry Proceed',
  'inquiry proceed': '2. Inquiry Proceed',
  '2. inquiry proceed': '2. Inquiry Proceed',
  '2. inquiry proceed (accept)': '2. Inquiry Proceed',
  '2. ip – inquiry proceed': '2. Inquiry Proceed',
  '2. ip - inquiry proceed': '2. Inquiry Proceed',
  'ip – inquiry proceed': '2. Inquiry Proceed',
  'ip - inquiry proceed': '2. Inquiry Proceed',
  'in progress': '2. Inquiry Proceed',
  'in_progress': '2. Inquiry Proceed',

  'pending quotation submit': '3. Quotation Submit',
  'pending quotation submit (request)': '3. Quotation Submit',
  'quotation submit': '3. Quotation Submit',
  '3. quotation submit': '3. Quotation Submit',
  '3. quotation submit (accept)': '3. Quotation Submit',
  '3. qs – quotation submit': '3. Quotation Submit',
  '3. qs - quotation submit': '3. Quotation Submit',
  'qs – quotation submit': '3. Quotation Submit',
  'qs - quotation submit': '3. Quotation Submit',
  'contacted': '3. Quotation Submit',

  'under negotiation': '4. Under Negotiation',
  '4. under negotiation': '4. Under Negotiation',
  '4. un – under negotiation': '4. Under Negotiation',
  '4. un - under negotiation': '4. Under Negotiation',
  'un – under negotiation': '4. Under Negotiation',
  'un - under negotiation': '4. Under Negotiation',

  'purchase order': '5. Purchase Order',
  '5. purchase order': '5. Purchase Order',
  '5. po – purchase order': '5. Purchase Order',
  '5. po - purchase order': '5. Purchase Order',
  'po – purchase order': '5. Purchase Order',
  'po - purchase order': '5. Purchase Order',
  'completed': '5. Purchase Order',

  'sub status loss': 'Sub Status Loss',
  'loss (sub status)': 'Sub Status Loss',
  '|--> loss (sub status)': 'Sub Status Loss',
  'loss': 'Sub Status Loss',
  'scrap': 'Sub Status Scrap',
  'cancelled': 'Sub Status Loss',

  'sub status scrap': 'Sub Status Scrap',
  'scrap (sub status)': 'Sub Status Scrap',
  '|--> scrap (sub status)': 'Sub Status Scrap',

  'letter of credit': '6. Letter of Credit',
  '6. letter of credit': '6. Letter of Credit',
  '6. lc – letter of credit': '6. Letter of Credit',
  '6. lc - letter of credit': '6. Letter of Credit',
  'lc – letter of credit': '6. Letter of Credit',
  'lc - letter of credit': '6. Letter of Credit',

  'commission invoice': '7. Commission Invoice',
  'commission inquiry': '7. Commission Invoice',
  '7. commission invoice': '7. Commission Invoice',
  '7. commission inquiry': '7. Commission Invoice',
  '7. ci – commission invoice': '7. Commission Invoice',
  '7. ci - commission invoice': '7. Commission Invoice',
  'ci – commission invoice': '7. Commission Invoice',
  'ci - commission invoice': '7. Commission Invoice',
};

export function normalizeInquiryStatus(status?: string): string {
  if (!status) return '1. Inquiry Received';
  const cleaned = status.trim();
  return NORMALIZATION_LOOKUP[cleaned.toLowerCase()] || cleaned;
}

export function getStatusOptionLabel(status: string): string {
  const norm = normalizeInquiryStatus(status);
  switch (norm) {
    case '1. Inquiry Received':
      return '1. IR – Inquiry Received';
    case '2. Inquiry Proceed':
      return '2. IP – Inquiry Proceed';
    case '3. Quotation Submit':
      return '3. QS – Quotation Submit';
    case '4. Under Negotiation':
      return '4. UN – Under Negotiation';
    case '5. Purchase Order':
      return '5. PO – Purchase Order';
    case 'Sub Status Loss':
      return '\u00A0\u00A0\u00A0|--> Loss (Sub Status)';
    case 'Sub Status Scrap':
      return '\u00A0\u00A0\u00A0|--> Scrap (Sub Status)';
    case '6. Letter of Credit':
      return '6. LC – Letter of Credit';
    case '7. Commission Invoice':
      return '7. CI – Commission Invoice';
    default:
      return status;
  }
}

export function getStatusStyle(status: string): StatusStyleConfig {
  const norm = normalizeInquiryStatus(status);
  return (
    STATUS_STYLES[norm] || {
      bg: 'bg-blue-100',
      text: 'text-blue-800',
      border: 'border-blue-300',
      dot: 'bg-blue-600',
      hex: '#2563eb',
    }
  );
}

export const SELLER_TRANSITION_MAP: Record<SellerRoleKey, Record<string, string[]>> = {
  marketing_sales: {
    '1. Inquiry Received': ['2. Inquiry Proceed'],
    '2. Inquiry Proceed': ['3. Quotation Submit'],
    '4. Under Negotiation': ['5. Purchase Order', 'Sub Status Loss', 'Sub Status Scrap'],
    '5. Purchase Order': ['6. Letter of Credit', 'Sub Status Loss', 'Sub Status Scrap'],
    '6. Letter of Credit': ['7. Commission Invoice'],
  },
  procurement: {
    '3. Quotation Submit': ['4. Under Negotiation'],
  },
  import: {
    '7. Commission Invoice': [],
  },
};

export function getNextActionOwnerLabel(currentStatus?: string): string {
  const norm = normalizeInquiryStatus(currentStatus);
  if (norm === 'Sub Status Loss' || norm === 'Sub Status Scrap') return ROLE_DEPARTMENTS.admin;
  for (const role of Object.keys(SELLER_TRANSITION_MAP) as SellerRoleKey[]) {
    if (Object.hasOwn(SELLER_TRANSITION_MAP[role], norm)) return ROLE_DEPARTMENTS[role] + ' Department';
  }
  return '';
}

export function getAllowedNextStatusesForSeller(
  currentStatus?: string,
  user?: StoredUser | null
): string[] {
  const resolvedUser = user !== undefined ? user : getStoredUser();
  if (!resolvedUser) return [];
  const roleKey = resolveSellerRole(resolvedUser);
  if (!roleKey) return [];
  const normCurrent = normalizeInquiryStatus(currentStatus);
  if (roleKey === 'admin') return INQUIRY_STATUSES.filter(status => status !== normCurrent);
  return SELLER_TRANSITION_MAP[roleKey]?.[normCurrent] || [];
}

interface StatusBadgeProps {
  status: string;
  onStatusChange?: (newStatus: string) => void;
  disabled?: boolean;
  enforceRbac?: boolean;
  user?: StoredUser | null;
}

export function StatusBadge({
  status,
  onStatusChange,
  disabled = false,
  enforceRbac,
  user,
}: StatusBadgeProps) {
  const displayStatus = normalizeInquiryStatus(status);
  const style = getStatusStyle(displayStatus);
  const activeUser = user !== undefined ? user : getStoredUser();
  const isRestrictedSeller = activeUser?.designation !== 'admin' && enforceRbac !== false;

  const allowedNext = isRestrictedSeller
    ? getAllowedNextStatusesForSeller(displayStatus, activeUser)
    : INQUIRY_STATUSES.filter((s) => s !== displayStatus);

  const isSelectDisabled = disabled || (isRestrictedSeller && allowedNext.length === 0);

  // Maintain strict 1-to-7 sequence from INQUIRY_STATUSES
  const allowedSet = new Set([displayStatus, ...allowedNext]);
  const optionsToRender = isRestrictedSeller
    ? INQUIRY_STATUSES.filter((s) => allowedSet.has(s))
    : [...INQUIRY_STATUSES];

  if (!optionsToRender.includes(displayStatus as InquiryStatusType)) {
    optionsToRender.unshift(displayStatus as InquiryStatusType);
  }

  const ownerHint = getNextActionOwnerLabel(displayStatus);

  if (onStatusChange) {
    return (
      <div
        className="relative inline-flex items-center"
        title={
          isSelectDisabled && isRestrictedSeller
            ? `Assigned to: ${ownerHint}`
            : ownerHint
        }
      >
        <span
          className={`pointer-events-none absolute left-2.5 h-1.5 w-1.5 rounded-full ${style.dot}`}
        />
        <select
          value={displayStatus}
          disabled={isSelectDisabled}
          onChange={(e) => {
            if (e.target.value !== displayStatus) {
              onStatusChange(e.target.value);
            }
          }}
          aria-label="Update Inquiry Status"
          className={`appearance-none rounded-full border pl-5 pr-7 py-1 text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/30 ${
            isSelectDisabled
              ? 'opacity-75 cursor-not-allowed'
              : 'cursor-pointer'
          } ${style.bg} ${style.text} ${style.border}`}
        >
          {optionsToRender.map((s) => (
            <option key={s} value={s} className="bg-white text-gray-800 font-medium">
              {getStatusOptionLabel(s)}
            </option>
          ))}
        </select>
        {isSelectDisabled && isRestrictedSeller ? (
          <svg
            className={`pointer-events-none absolute right-2 h-3 w-3 ${style.text} opacity-60`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        ) : (
          <svg
            className={`pointer-events-none absolute right-2 h-3.5 w-3.5 ${style.text}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </div>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${style.bg} ${style.text} ${style.border}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.isSubStatus ? `↳ ${style.shortLabel} (PO)` : getStatusOptionLabel(displayStatus)}
    </span>
  );
}
