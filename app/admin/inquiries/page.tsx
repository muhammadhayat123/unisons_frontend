"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getInquiries, updateInquiryStatus, deleteInquiry, triggerInquiryPDFDownload } from '@/app/lib/api';
import { StatusBadge } from '@/app/components/ui/StatusBadge';
import { InquiryFilterBar, InquiryFilters } from '@/app/components/ui/InquiryFilterBar';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import { ConfirmModal } from '@/app/components/ui/ConfirmModal';
import Toast from '@/app/components/ui/Toast';
import { EditedBadge, TrackEditsButton } from '@/app/components/inquiry/InquiryEditHistoryModal';

const INITIAL_FILTERS: InquiryFilters = {
  search: '',
  status: '',
  product_name: '',
  start_date: '',
  end_date: '',
  sort: 'newest',
};

export default function AdminInquiries() {
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<InquiryFilters>(INITIAL_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<InquiryFilters>(INITIAL_FILTERS);
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, id: 0, isLoading: false });

  useEffect(() => {
    fetchInquiries();
  }, [appliedFilters, skip]);

  async function fetchInquiries() {
    try {
      setLoading(true);
      const res = await getInquiries({
        search: appliedFilters.search?.trim() || '',
        status: appliedFilters.status,
        product_name: appliedFilters.product_name.trim(),
        start_date: appliedFilters.start_date,
        end_date: appliedFilters.end_date,
        sort: appliedFilters.sort || 'newest',
        skip,
        limit,
      });
      setInquiries(res?.inquiries || []);
      setTotal(res?.total ?? (res?.inquiries?.length || 0));
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  const handleApplyFilters = () => {
    setSkip(0);
    setAppliedFilters({ ...filters });
  };

  const handleClearFilters = () => {
    setFilters(INITIAL_FILTERS);
    setSkip(0);
    setAppliedFilters(INITIAL_FILTERS);
  };

  const handleStatusChange = async (id: number, previousStatus: string, newStatus: string) => {
    setInquiries((prev) =>
      prev.map((inq) => (inq.id === id ? { ...inq, status: newStatus } : inq))
    );
    try {
      await updateInquiryStatus(id, newStatus);
      setToast({ message: `Status updated to "${newStatus}"`, type: 'success' });
    } catch (err: any) {
      setInquiries((prev) =>
        prev.map((inq) => (inq.id === id ? { ...inq, status: previousStatus } : inq))
      );
      setToast({ message: err.message || 'Failed to update status', type: 'error' });
    }
  };

  const handleDelete = async () => {
    setConfirmModal((prev) => ({ ...prev, isLoading: true }));
    try {
      await deleteInquiry(confirmModal.id);
      setToast({ message: 'Inquiry deleted successfully', type: 'success' });
      setConfirmModal({ isOpen: false, id: 0, isLoading: false });
      fetchInquiries();
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
      setConfirmModal((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const handleDownload = async (id: number, inquiryRefId?: string) => {
    try {
      await triggerInquiryPDFDownload(id, inquiryRefId);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title="Delete Inquiry"
        message="Are you sure you want to delete this inquiry?"
        isLoading={confirmModal.isLoading}
        onConfirm={handleDelete}
        onCancel={() => setConfirmModal({ isOpen: false, id: 0, isLoading: false })}
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-800">Inquiries</h1>
          <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
            Total: {total}
          </span>
        </div>
        <Link
          href="/admin/inquiry/new"
          className="inline-flex items-center justify-center rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 transition-colors"
        >
          New Inquiry
        </Link>
      </div>

      {/* Filter Bar */}
      <InquiryFilterBar
        filters={filters}
        onChange={setFilters}
        onApply={handleApplyFilters}
        onClear={handleClearFilters}
        showSearchAndSort={true}
        isLoading={loading}
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Inquiry ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Customer</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Products</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Seller</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading && inquiries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8">
                    <LoadingSpinner />
                  </td>
                </tr>
              ) : inquiries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-gray-500">
                    No inquiries found matching your filters
                  </td>
                </tr>
              ) : (
                inquiries.map((inq: any) => (
                  <tr key={inq.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {inq.inquiry_ref_id}
                      <EditedBadge editCount={inq.edit_count} />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {inq.customer?.customer_name}
                    </td>
                    <td
                      className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate"
                      title={(inq.products || []).map((p: any) => p.product_name).join(', ')}
                    >
                      {inq.products && inq.products.length > 0
                        ? inq.products.map((p: any) => p.product_name).filter(Boolean).join(', ')
                        : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <StatusBadge
                        status={inq.status}
                        onStatusChange={(newStatus) => handleStatusChange(inq.id, inq.status, newStatus)}
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {inq.seller?.username}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {new Date(inq.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <TrackEditsButton
                          inquiryId={inq.id}
                          inquiryRef={inq.inquiry_ref_id}
                          editCount={inq.edit_count ?? (inq.is_edited ? 1 : 0)}
                        />
                        <Link
                          href={`/admin/inquiries/${inq.id}`}
                          title="View Inquiry"
                          aria-label="View Inquiry"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-200 bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </Link>
                        <Link
                          href={`/admin/inquiry/new?edit=${inq.id}`}
                          title="Edit Inquiry"
                          aria-label="Edit Inquiry"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDownload(inq.id, inq.inquiry_ref_id)}
                          title="Download PDF"
                          aria-label="Download PDF"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmModal({ isOpen: true, id: inq.id, isLoading: false })}
                          title="Delete Inquiry"
                          aria-label="Delete Inquiry"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 border-t border-gray-200 flex justify-between items-center">
          <button
            disabled={skip === 0}
            onClick={() => setSkip(Math.max(0, skip - limit))}
            className="px-4 py-2 border rounded text-sm disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-gray-500">
            Showing page {Math.floor(skip / limit) + 1} of {Math.max(1, Math.ceil(total / limit))}
          </span>
          <button
            disabled={skip + limit >= total && inquiries.length < limit}
            onClick={() => setSkip(skip + limit)}
            className="px-4 py-2 border rounded text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
