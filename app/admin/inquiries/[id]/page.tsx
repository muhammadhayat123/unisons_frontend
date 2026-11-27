"use client";
import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getInquiry, updateInquiryStatus, deleteInquiry, triggerInquiryPDFDownload, getInquiryAttachmentUrl } from '@/app/lib/api';
import { StatusBadge, INQUIRY_STATUSES, getStatusOptionLabel, normalizeInquiryStatus } from '@/app/components/ui/StatusBadge';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import Toast from '@/app/components/ui/Toast';
import { ConfirmModal } from '@/app/components/ui/ConfirmModal';
import { EditedBadge, TrackEditsButton } from '@/app/components/inquiry/InquiryEditHistoryModal';

export default function AdminInquiryDetail() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const [inquiry, setInquiry] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{message: string, type: 'success'|'error'}|null>(null);
  const [status, setStatus] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [confirmModal, setConfirmModal] = useState(false);

  useEffect(() => {
    fetchInquiry();
  }, [id]);

  async function fetchInquiry() {
    try {
      setLoading(true);
      const res = await getInquiry(id);
      setInquiry(res);
      setStatus(res.status);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  const handleStatusChange = async (newStatusValue: string) => {
    const prevStatus = inquiry?.status;
    setStatus(newStatusValue);
    setInquiry((prev: any) => (prev ? { ...prev, status: newStatusValue } : prev));
    try {
      setUpdatingStatus(true);
      await updateInquiryStatus(id, newStatusValue);
      setToast({ message: `Status updated to "${newStatusValue}"`, type: 'success' });
    } catch (err: any) {
      setStatus(prevStatus);
      setInquiry((prev: any) => (prev ? { ...prev, status: prevStatus } : prev));
      setToast({ message: err.message, type: 'error' });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDownload = async () => {
    try {
      await triggerInquiryPDFDownload(id, inquiry?.inquiry_ref_id);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteInquiry(id);
      router.push('/admin/inquiries');
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
      setConfirmModal(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!inquiry) return <div>Inquiry not found</div>;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <ConfirmModal
        isOpen={confirmModal}
        title="Delete Inquiry"
        message="Are you sure you want to delete this inquiry?"
        isLoading={false}
        onConfirm={handleDelete}
        onCancel={() => setConfirmModal(false)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 bg-white px-5 py-4 rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            title="Back"
            aria-label="Back"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-orange-400 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-gray-900 whitespace-nowrap">{inquiry.inquiry_ref_id}</h1>
              <StatusBadge status={inquiry.status} />
              <EditedBadge editCount={inquiry.edit_count} />
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Created: {new Date(inquiry.created_at).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto justify-end">
          <TrackEditsButton
            inquiryId={inquiry.id}
            inquiryRef={inquiry.inquiry_ref_id}
            editCount={inquiry.edit_count ?? (inquiry.is_edited ? 1 : 0)}
          />
          <select
            value={normalizeInquiryStatus(status)}
            disabled={updatingStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            aria-label="Change Inquiry Status"
            className="h-9 max-w-full sm:max-w-[230px] flex-1 sm:flex-initial rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-800 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 disabled:opacity-60"
          >
            {INQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>{getStatusOptionLabel(s)}</option>
            ))}
          </select>
          <Link
            href={`/admin/inquiry/new?edit=${inquiry.id}`}
            title="Edit Inquiry"
            aria-label="Edit Inquiry"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </Link>
          <button
            type="button"
            onClick={handleDownload}
            title="Download PDF"
            aria-label="Download PDF"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setConfirmModal(true)}
            title="Delete Inquiry"
            aria-label="Delete Inquiry"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      <Section title="Customer Info">
        <Grid>
          <Info label="Name" value={inquiry.customer?.customer_name} />
          <Info label="Email" value={inquiry.customer?.email} />
          <Info label="Phone" value={inquiry.customer?.phone} />
          <Info label="Sector" value={inquiry.customer?.sector} />
        </Grid>
      </Section>

      {inquiry.customer?.personnel?.length > 0 && (
        <Section title="Personnel">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr><th className="px-4 py-2 text-left text-xs text-gray-500">Name</th><th className="px-4 py-2 text-left text-xs text-gray-500">Dept</th><th className="px-4 py-2 text-left text-xs text-gray-500">Email</th></tr>
              </thead>
              <tbody>
                {inquiry.customer.personnel.map((p:any) => (
                  <tr key={p.id} className="border-t"><td className="px-4 py-2 text-sm">{p.concerned_person}</td><td className="px-4 py-2 text-sm">{p.department}</td><td className="px-4 py-2 text-sm">{p.email}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {inquiry.additional_info && (
        <Section title="Additional Info">
          <Grid>
            {Object.entries(inquiry.additional_info).map(([k,v]) => <Info key={k} label={k.replace(/_/g, ' ')} value={v as string} />)}
          </Grid>
        </Section>
      )}

      {inquiry.furnace_details && (
        <Section title="Furnace Details">
          <Grid>
            <Info label="No of Furnaces" value={inquiry.furnace_details.no_of_furnaces} />
            <Info label="TPD" value={inquiry.furnace_details.tpd} />
          </Grid>
          {inquiry.furnace_details.furnaces?.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50"><tr><th className="px-4 py-2 text-left text-xs text-gray-500">No</th><th className="px-4 py-2 text-left text-xs text-gray-500">Cap (Ton)</th><th className="px-4 py-2 text-left text-xs text-gray-500">Cap (MW)</th></tr></thead>
                <tbody>
                  {inquiry.furnace_details.furnaces.map((f:any) => <tr key={f.id} className="border-t"><td className="px-4 py-2 text-sm">{f.furnace_no}</td><td className="px-4 py-2 text-sm">{f.capacity_ton}</td><td className="px-4 py-2 text-sm">{f.capacity_mw}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {inquiry.ccm_details && (
        <Section title="CCM Details">
          <Grid>
            {Object.entries(inquiry.ccm_details).map(([k,v]) => <Info key={k} label={k.replace(/_/g, ' ')} value={v as string} />)}
          </Grid>
        </Section>
      )}
      
      {inquiry.rolling_mill_details && (
        <Section title="Rolling Mill Details">
          <Grid>
            <Info label="Capacity TPD" value={inquiry.rolling_mill_details.plant_capacity_tpd} />
            <Info label="Capacity TPH" value={inquiry.rolling_mill_details.plant_capacity_tph} />
            <Info label="Supplier" value={inquiry.rolling_mill_details.supplier} />
            <Info label="Total Stands" value={inquiry.rolling_mill_details.total_stands} />
          </Grid>
          {inquiry.rolling_mill_details.stands?.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50"><tr><th className="px-4 py-2 text-left text-xs text-gray-500">Type</th><th className="px-4 py-2 text-left text-xs text-gray-500">Code</th><th className="px-4 py-2 text-left text-xs text-gray-500">Arrangement</th></tr></thead>
                <tbody>
                  {inquiry.rolling_mill_details.stands.map((s:any) => <tr key={s.id} className="border-t"><td className="px-4 py-2 text-sm">{s.mill_type}</td><td className="px-4 py-2 text-sm">{s.stand_code}</td><td className="px-4 py-2 text-sm">{s.arrangement_type}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {inquiry.products?.length > 0 && (
        <Section title={`Product Details (${inquiry.products.length})`}>
          <div className="space-y-4">
            {inquiry.products.map((p: any, i: number) => (
              <div key={p.id || i} className="border border-gray-200 p-4 rounded-xl bg-gray-50/70">
                <div className="flex items-center gap-2 mb-3">
                  {p.product_ref_id && (
                    <span className="text-xs font-bold text-orange-700 bg-orange-50 border border-orange-200 rounded px-2 py-0.5">
                      {p.product_ref_id}
                    </span>
                  )}
                  <h4 className="font-bold text-gray-800">
                    Product {i + 1}: {p.product_name}
                  </h4>
                </div>
                <Grid>
                  <Info label="Department" value={p.department} />
                  <Info label="No. of Item / Specify Individual" value={p.no_of_item} />
                  <Info label="Quantity" value={p.quantity} />
                  <Info label="New / Replacement" value={p.new_replacement} />
                  <Info label="Required Model Number" value={p.required_model_number} />
                  <Info label="Picture / Name Plate" value={p.picture_name_plate} />
                  <Info label="Application & Usage" value={p.application_usage} />
                  <Info label="Installed Location" value={p.installed_location} />
                  <Info label="Required Brand (If Suggested)" value={p.required_brand} />
                  <Info label="Drawing" value={p.drawing} />
                  <Info label="Layout" value={p.layout} />
                  <Info label="Existing Brand or Model" value={p.existing_brand_or_model} />
                  <Info label="Detailed Specifications" value={p.detailed_specifications} />
                  <Info label="Remarks" value={p.remarks} />
                </Grid>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Attachments & Drawings">
        {inquiry.attachments?.length > 0 ? (
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white overflow-hidden">
            {inquiry.attachments.map((att: any) => {
              const ext = (att.original_name?.split('.').pop() || 'FILE').toUpperCase();
              const sizeStr =
                !att.file_size || att.file_size <= 0
                  ? ''
                  : att.file_size < 1024 * 1024
                  ? `${(att.file_size / 1024).toFixed(1)} KB`
                  : `${(att.file_size / (1024 * 1024)).toFixed(2)} MB`;
              return (
                <li
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-11 h-9 rounded-lg border border-orange-200 bg-orange-50 text-orange-700 text-[11px] font-bold shrink-0">
                      {ext}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {att.original_name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {sizeStr}
                        {att.uploaded_at
                          ? `${sizeStr ? ' • ' : ''}Uploaded ${new Date(att.uploaded_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={getInquiryAttachmentUrl(inquiry.id, att.id, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:border-orange-400 transition-colors"
                    >
                      Open
                    </a>
                    <a
                      href={getInquiryAttachmentUrl(inquiry.id, att.id, false)}
                      download={att.original_name}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 transition-colors"
                    >
                      Download
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-gray-500 italic">No drawings or attachments uploaded for this inquiry.</p>
        )}
      </Section>
    </div>
  );
}

const Section = ({ title, children }: any) => (
  <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
    <h2 className="text-lg font-bold text-gray-800 border-b pb-2 mb-4">{title}</h2>
    {children}
  </div>
);
const Grid = ({ children }: any) => <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{children}</div>;
const Info = ({ label, value }: any) => (
  <div className="min-w-0 break-words"><span className="block text-xs font-semibold text-gray-500 capitalize">{label}</span><span className="text-sm text-gray-900">{value || '-'}</span></div>
);
