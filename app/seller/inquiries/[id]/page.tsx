"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { getInquiry, updateInquiryStatus, triggerInquiryPDFDownload, deleteInquiry, getInquiryAttachmentUrl } from "@/app/lib/api";
import { getStoredUser } from '@/app/lib/auth';
import { useCurrentUser } from '@/app/lib/use-current-user';
import Toast from "@/app/components/ui/Toast";
import { StatusBadge } from "@/app/components/ui/StatusBadge";
import { LoadingSpinner } from "@/app/components/ui/LoadingSpinner";
import { ConfirmModal } from "@/app/components/ui/ConfirmModal";
import { EditedBadge, TrackEditsButton } from "@/app/components/inquiry/InquiryEditHistoryModal";

interface ToastState { message: string; type: "success" | "error"; }

function InfoRow({ label, value }: { label: string; value?: string | number | null }) {
  if (!value && value !== 0) return null;
  return (
    <div>
      <dt className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{label}</dt>
      <dd className="text-sm font-medium text-gray-800 mt-0.5">{String(value)}</dd>
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-gray-200 bg-gray-50">
        <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wide">{title}</h2>
      </div>
      <div className="px-4 sm:px-6 py-5">{children}</div>
    </div>
  );
}

export default function SellerInquiryDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const user = useCurrentUser();
  const [inquiry, setInquiry] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmModal, setConfirmModal] = useState(false);
  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const storedUser = getStoredUser();
    if (!storedUser) { router.replace("/login"); return; }
    if (storedUser.designation !== "seller") { router.replace("/admin/dashboard"); return; }
    loadInquiry();
  }, [id]);

  async function loadInquiry() {
    setLoading(true);
    try {
      const data = await getInquiry(id);
      setInquiry(data);
    } catch (e: unknown) {
      setToast({ message: e instanceof Error ? e.message : "Failed to load inquiry", type: "error" });
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="flex-1 flex items-center justify-center"><LoadingSpinner /></div>;
  if (!inquiry) return <div className="flex-1 flex items-center justify-center text-gray-500">Inquiry not found.</div>;

  const { customer, seller, additional_info: ai, furnace_details: fd, ccm_details: ccm, rolling_mill_details: rm, products, special_instructions: si, signature } = inquiry;

  const handleStatusChange = async (newStatus: string) => {
    const previousStatus = inquiry.status;
    setInquiry((prev: any) => (prev ? { ...prev, status: newStatus } : prev));
    try {
      await updateInquiryStatus(id, newStatus);
      setToast({ message: `Status updated to "${newStatus}"`, type: "success" });
    } catch (err: any) {
      setInquiry((prev: any) => (prev ? { ...prev, status: previousStatus } : prev));
      setToast({ message: err.message || "Failed to update status", type: "error" });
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
      setToast({ message: "Inquiry deleted successfully", type: "success" });
      setConfirmModal(false);
      setTimeout(() => router.push("/seller/inquiries"), 1000);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {toast && <Toast message={toast.message} type={toast.type} onClose={dismissToast} />}
      <ConfirmModal
        isOpen={confirmModal}
        title="Delete Inquiry"
        message={`Are you sure you want to delete inquiry ${inquiry.inquiry_ref_id}? This action cannot be undone.`}
        isLoading={false}
        onConfirm={handleDelete}
        onCancel={() => setConfirmModal(false)}
      />

      {/* Top Header Card (Single-Row & Minimal) */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white px-5 py-4 rounded-xl border border-gray-200 shadow-sm mb-6">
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
              <span className="text-xl font-bold text-gray-900 whitespace-nowrap">{inquiry.inquiry_ref_id}</span>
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
          <StatusBadge
            status={inquiry.status}
            onStatusChange={handleStatusChange}
            enforceRbac={true}
            user={user}
          />
          <Link
            href={`/seller/inquiry/new?edit=${inquiry.id}`}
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

      <div className="space-y-5">
        {/* Customer Info */}
        <SectionCard title="Customer Information">
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <InfoRow label="Customer ID" value={customer?.customer_ref_id} />
            <InfoRow label="Customer Name" value={customer?.customer_name} />
            <InfoRow label="Sector" value={customer?.sector} />
            <InfoRow label="Phone" value={customer?.phone} />
            <InfoRow label="Email" value={customer?.email} />
            <InfoRow label="Website" value={customer?.website} />
            <InfoRow label="Factory Address" value={customer?.factory_address} />
            <InfoRow label="HO Address" value={customer?.ho_address} />
          </dl>
        </SectionCard>

        {/* Personnel */}
        {customer?.personnel?.length > 0 && (
          <SectionCard title="Personnel / Contacts">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-100 text-sm">
                <thead className="bg-gray-50">
                  <tr>{["Ref ID", "Name", "Department", "Designation", "Email", "Phone"].map(h => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {customer.personnel.map((p: any) => (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-xs text-gray-500">{p.personnel_ref_id}</td>
                      <td className="px-3 py-2 font-semibold text-gray-800">{p.concerned_person}</td>
                      <td className="px-3 py-2 text-gray-600">{p.department || "—"}</td>
                      <td className="px-3 py-2 text-gray-600">{p.designation || "—"}</td>
                      <td className="px-3 py-2 text-gray-600">{p.email || "—"}</td>
                      <td className="px-3 py-2 text-gray-600">{p.phone || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {/* Additional Info */}
        {ai && (
          <SectionCard title="Additional Information">
            <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <InfoRow label="Employee" value={ai.employee} />
              <InfoRow label="Source" value={ai.source} />
              <InfoRow label="Local / Import" value={ai.local_import} />
              <InfoRow label="New / Repeat" value={ai.new_repeat} />
              <InfoRow label="Repeat Case No." value={ai.repeat_case_no} />
              <InfoRow label="Req. Origin" value={ai.req_origin} />
              <InfoRow label="Incoterms" value={ai.incoterms} />
              <InfoRow label="Department" value={ai.department} />
              <InfoRow label="Sub-Department" value={ai.sub_department} />
              <InfoRow label="Currency" value={ai.currency} />
            </dl>
          </SectionCard>
        )}

        {/* Furnace Details */}
        {fd && (
          <SectionCard title="Furnace Details">
            <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-4">
              <InfoRow label="No. of Furnaces" value={fd.no_of_furnaces} />
              <InfoRow label="TPD" value={fd.tpd} />
            </dl>
            {fd.furnaces?.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-100 text-sm">
                  <thead className="bg-gray-50"><tr>{["Ref ID", "Furnace No.", "Capacity (Ton)", "Capacity (MW)"].map(h => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-gray-100">{fd.furnaces.map((f: any) => <tr key={f.id} className="hover:bg-gray-50"><td className="px-3 py-2 text-xs text-gray-500">{f.furnace_ref_id}</td><td className="px-3 py-2">{f.furnace_no || "—"}</td><td className="px-3 py-2">{f.capacity_ton ?? "—"}</td><td className="px-3 py-2">{f.capacity_mw ?? "—"}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {/* CCM Details */}
        {ccm && (
          <SectionCard title="CCM Details">
            <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <InfoRow label="Radius" value={ccm.radius} />
              <InfoRow label="Length of Tube" value={ccm.length_of_tube} />
              <InfoRow label="Manual Open Tanky" value={ccm.manual_open_tanky} />
              <InfoRow label="Strands" value={ccm.strands} />
              <InfoRow label="CMT Size" value={ccm.cmt_size} />
              <InfoRow label="SGM Size" value={ccm.sgm_size} />
              <InfoRow label="Tundish Nozzle Size" value={ccm.tundish_nozzle_size} />
              <InfoRow label="Supplier" value={ccm.supplier} />
            </dl>
          </SectionCard>
        )}

        {/* Rolling Mill */}
        {rm && (
          <SectionCard title="Rolling Mill Details">
            <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-4">
              <InfoRow label="Plant Capacity (TPD)" value={rm.plant_capacity_tpd} />
              <InfoRow label="Plant Capacity (TPH)" value={rm.plant_capacity_tph} />
              <InfoRow label="Supplier" value={rm.supplier} />
              <InfoRow label="Total Stands" value={rm.total_stands} />
            </dl>
            {rm.stands?.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-100 text-sm">
                  <thead className="bg-gray-50"><tr>{["Ref ID", "Mill Type", "Stand Code", "Arrangement"].map(h => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-gray-100">{rm.stands.map((s: any) => <tr key={s.id} className="hover:bg-gray-50"><td className="px-3 py-2 text-xs text-gray-500">{s.stand_ref_id}</td><td className="px-3 py-2">{s.mill_type || "—"}</td><td className="px-3 py-2">{s.stand_code || "—"}</td><td className="px-3 py-2">{s.arrangement_type || "—"}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {/* Products */}
        {products?.length > 0 && (
          <SectionCard title={`Product Details (${products.length})`}>
            <div className="space-y-5">
              {products.map((p: any, i: number) => (
                <div key={p.id} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-orange-600 bg-orange-50 rounded px-2 py-0.5">{p.product_ref_id}</span>
                    <span className="font-semibold text-gray-800">Product {i + 1}: {p.product_name}</span>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <InfoRow label="Department" value={p.department} />
                    <InfoRow label="Quantity" value={p.quantity} />
                    <InfoRow label="No. of Item / Specify Individual" value={p.no_of_item} />
                    <InfoRow label="New/Replacement" value={p.new_replacement} />
                    <InfoRow label="Required Brand (If Suggested)" value={p.required_brand} />
                    <InfoRow label="Required Model No." value={p.required_model_number} />
                    <InfoRow label="Picture / Name Plate" value={p.picture_name_plate} />
                    <InfoRow label="Installed Location" value={p.installed_location} />
                    <InfoRow label="Existing Brand/Model" value={p.existing_brand_or_model} />
                    <InfoRow label="Application/Usage" value={p.application_usage} />
                    <InfoRow label="Drawing" value={p.drawing} />
                    <InfoRow label="Layout" value={p.layout} />
                    <InfoRow label="Remarks" value={p.remarks} />
                    <InfoRow label="Detailed Specs" value={p.detailed_specifications} />
                  </dl>
                </div>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Special Instructions */}
        {si?.special_instructions && (
          <SectionCard title="Special Instructions">
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{si.special_instructions}</p>
          </SectionCard>
        )}

        {/* Signatures */}
        {signature && (
          <SectionCard title="Signatures">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Unisons Sales Representative</p>
                <p className="text-sm font-semibold text-gray-800">{signature.unisons_sales_rep || "—"}</p>
                <div className="mt-3 h-px bg-gray-300 w-full max-w-[12rem]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Customer Signature</p>
                <p className="text-sm font-semibold text-gray-800">{signature.customer_signature || "—"}</p>
                <div className="mt-3 h-px bg-gray-300 w-full max-w-[12rem]" />
              </div>
            </div>
          </SectionCard>
        )}

        {/* Attachments & Drawings */}
        <SectionCard title="Attachments & Drawings">
          {inquiry.attachments?.length > 0 ? (
            <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white overflow-hidden">
              {inquiry.attachments.map((att: any) => {
                const ext = (att.original_name?.split(".").pop() || "FILE").toUpperCase();
                const sizeStr =
                  !att.file_size || att.file_size <= 0
                    ? ""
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
                            ? `${sizeStr ? " • " : ""}Uploaded ${new Date(att.uploaded_at).toLocaleDateString()}`
                            : ""}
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
        </SectionCard>

        {/* Seller Info */}
        <SectionCard title="Submitted By">
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <InfoRow label="Seller ID" value={seller?.id} />
            <InfoRow label="Seller Name" value={seller?.username} />
            <InfoRow label="Seller Email" value={seller?.email} />
          </dl>
        </SectionCard>

        {/* Timestamps */}
        <SectionCard title="Timestamps">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InfoRow label="Created At" value={inquiry.created_at ? new Date(inquiry.created_at).toLocaleString() : undefined} />
            <InfoRow label="Updated At" value={inquiry.updated_at ? new Date(inquiry.updated_at).toLocaleString() : undefined} />
          </dl>
        </SectionCard>
      </div>
    </div>
  );
}
