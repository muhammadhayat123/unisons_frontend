"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getInquiries, getDashboardStats, updateInquiryStatus, triggerInquiryPDFDownload, deleteInquiry } from '@/app/lib/api';
import { useCurrentUser } from '@/app/lib/use-current-user';
import { StatusBadge, INQUIRY_STATUSES, MAIN_PIPELINE_STATUSES, getStatusStyle, getStatusOptionLabel, normalizeInquiryStatus } from '@/app/components/ui/StatusBadge';
import { InquiryFilterBar, InquiryFilters } from '@/app/components/ui/InquiryFilterBar';
import { EditedBadge, TrackEditsButton } from '@/app/components/inquiry/InquiryEditHistoryModal';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import Toast from '@/app/components/ui/Toast';
import { 
  PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend
} from 'recharts';

export default function SellerDashboard() {
  const user = useCurrentUser();
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [filteredInquiries, setFilteredInquiries] = useState<any[] | null>(null);
  const [filterLoading, setFilterLoading] = useState(false);
  const [filters, setFilters] = useState<InquiryFilters>({
    status: '',
    product_name: '',
    start_date: '',
    end_date: '',
  });
  const [stats, setStats] = useState<any>({ total: 0, status_counts: {}, distribution: [] });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{message: string, type: 'success'|'error'}|null>(null);
  const [deleteModal, setDeleteModal] = useState<number | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const [inqRes, statRes] = await Promise.all([
        getInquiries({ limit: 100 }).catch(() => ({ inquiries: [] })),
        getDashboardStats().catch(() => ({ total: 0, status_counts: {}, distribution: [] }))
      ]);
      setInquiries(inqRes?.inquiries || []);
      setStats(statRes || { total: 0, status_counts: {}, distribution: [] });
    } finally {
      setLoading(false);
    }
  }

  async function handleApplyFilters() {
    const isCleared = !filters.status && !filters.product_name.trim() && !filters.start_date && !filters.end_date;
    if (isCleared) {
      setFilteredInquiries(null);
      return;
    }
    try {
      setFilterLoading(true);
      const res = await getInquiries({
        status: filters.status,
        product_name: filters.product_name.trim(),
        start_date: filters.start_date,
        end_date: filters.end_date,
        limit: 100,
      });
      setFilteredInquiries(res?.inquiries || []);
    } catch (err: any) {
      setToast({ message: err.message || 'Failed to apply filters', type: 'error' });
    } finally {
      setFilterLoading(false);
    }
  }

  async function handleClearFilters() {
    setFilters({ status: '', product_name: '', start_date: '', end_date: '' });
    setFilteredInquiries(null);
  }

  const handleStatusChange = async (id: number, previousStatus: string, newStatus: string) => {
    setInquiries((prev) =>
      prev.map((inq) => (inq.id === id ? { ...inq, status: newStatus } : inq))
    );
    setFilteredInquiries((prev) =>
      prev ? prev.map((inq) => (inq.id === id ? { ...inq, status: newStatus } : inq)) : null
    );
    try {
      await updateInquiryStatus(id, newStatus);
      setToast({ message: `Status updated to "${newStatus}"`, type: 'success' });
      const updatedStats = await getDashboardStats().catch(() => null);
      if (updatedStats) setStats(updatedStats);
    } catch (err: any) {
      setInquiries((prev) =>
        prev.map((inq) => (inq.id === id ? { ...inq, status: previousStatus } : inq))
      );
      setFilteredInquiries((prev) =>
        prev ? prev.map((inq) => (inq.id === id ? { ...inq, status: previousStatus } : inq)) : null
      );
      setToast({ message: err.message || 'Failed to update status', type: 'error' });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteInquiry(id);
      setToast({ message: 'Inquiry deleted successfully', type: 'success' });
      setDeleteModal(null);
      fetchData();
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  const handleDownloadPDF = async (id: number, inquiryRefId?: string) => {
    try {
      await triggerInquiryPDFDownload(id, inquiryRefId);
    } catch (err: any) {
      setToast({ message: err.message || "Failed to download PDF", type: 'error' });
    }
  };

  if (loading) return <div className="flex justify-center items-center min-h-[60vh]"><LoadingSpinner /></div>;

  // Build dynamic status counts across the 9 pipeline statuses
  const statusCountsMap: Record<string, number> = {};
  INQUIRY_STATUSES.forEach((s) => {
    statusCountsMap[s] = 0;
  });
  if (stats?.status_counts && Object.keys(stats.status_counts).length > 0) {
    Object.entries(stats.status_counts).forEach(([k, v]) => {
      const normKey = normalizeInquiryStatus(k);
      statusCountsMap[normKey] = (statusCountsMap[normKey] || 0) + (Number(v) || 0);
    });
  } else if (Array.isArray(stats?.distribution) && stats.distribution.length > 0) {
    stats.distribution.forEach((item: any) => {
      const normKey = normalizeInquiryStatus(item.status);
      statusCountsMap[normKey] = (statusCountsMap[normKey] || 0) + (Number(item.count) || 0);
    });
  } else {
    inquiries.forEach((inq) => {
      const st = normalizeInquiryStatus(inq.status);
      statusCountsMap[st] = (statusCountsMap[st] || 0) + 1;
    });
  }

  // Pie Chart Data dynamically reflecting new statuses
  const pieData = Object.entries(statusCountsMap)
    .map(([statusName, count]) => ({
      name: statusName,
      status: statusName,
      value: count,
      count,
      color: getStatusStyle(statusName).hex,
    }))
    .filter((d) => d.value > 0);

  // Bar Chart Data (Monthly Submissions)
  const monthlyData: Record<string, number> = {};
  [...inquiries].reverse().forEach(inq => {
    const d = new Date(inq.created_at);
    const month = d.toLocaleString('default', { month: 'short' });
    monthlyData[month] = (monthlyData[month] || 0) + 1;
  });
  const barData = Object.keys(monthlyData).map(k => ({ name: k, inquiries: monthlyData[k] })).slice(-6);

  // Recent Inquiries (Strict LIFO, or all matching filtered inquiries when filters are applied)
  const sourceInquiries = filteredInquiries !== null ? filteredInquiries : inquiries;
  const recentInquiries = [...sourceInquiries]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, filteredInquiries !== null ? 50 : 10);

  return (
    <div className="space-y-6 pb-12 relative">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-800">Welcome, {user?.username}</h1>
      </div>

      {/* Top Row: KPIs (Total + Hierarchy Pipeline Status Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard 
          title="Total Inquiries"
          value={stats?.total ?? inquiries.length}
          subtitle="All time" 
          color="text-orange-600"
          bg="bg-orange-50"
          border="border-orange-200"
          dot="bg-orange-500"
        />
        {MAIN_PIPELINE_STATUSES.map((statusName, idx) => {
          const style = getStatusStyle(statusName);
          const isPO = statusName === '5. Purchase Order';
          return (
            <MetricCard
              key={statusName}
              title={getStatusOptionLabel(statusName)}
              value={statusCountsMap[statusName] ?? 0}
              subtitle={isPO ? undefined : `Stage ${idx + 1} of 7`}
              color={style.text}
              bg={style.bg}
              border={style.border}
              dot={style.dot}
              subHierarchy={
                isPO
                  ? {
                      loss: statusCountsMap['Sub Status Loss'] ?? 0,
                      scrap: statusCountsMap['Sub Status Scrap'] ?? 0,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>

      {/* Middle Row: Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-lg font-semibold text-gray-800 mb-6">Inquiry Status Distribution</h2>
          <div className="h-64 flex items-center justify-center">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                    {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                  </Pie>
                  <RechartsTooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-gray-500 text-sm">No inquiries available</p>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-lg font-semibold text-gray-800 mb-6">Monthly Submissions</h2>
          <div className="h-64 flex items-center justify-center">
            {barData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#6b7280', fontSize: 12}} />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#9ca3af'}} allowDecimals={false} />
                  <RechartsTooltip cursor={{fill: '#f3f4f6'}} />
                  <Bar dataKey="inquiries" fill="#4f46e5" radius={[4, 4, 0, 0]} barSize={32} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-gray-500 text-sm">No submissions available</p>
            )}
          </div>
        </div>
      </div>

      {/* Filter Bar above Recent Inquiries */}
      <InquiryFilterBar
        filters={filters}
        onChange={setFilters}
        onApply={handleApplyFilters}
        onClear={handleClearFilters}
        isLoading={filterLoading}
      />

      {/* Bottom Row: Recent Inquiries */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-gray-200 flex flex-wrap justify-between items-center gap-3 bg-gray-50">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-800">Recent Inquiries</h2>
            {filteredInquiries !== null && (
              <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
                Filtered ({recentInquiries.length})
              </span>
            )}
          </div>
          <Link href="/seller/inquiries" className="text-sm font-medium text-orange-600 hover:text-orange-800 bg-orange-50 px-3 py-1.5 rounded-md">View All Inquiries →</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-white">
              <tr>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Inquiry ID</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Products</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Seller</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-4 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {filterLoading ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center"><LoadingSpinner /></td></tr>
              ) : recentInquiries.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-sm text-gray-500">No inquiries found matching the filters.</td></tr>
              ) : (
                recentInquiries.map((inq: any) => (
                  <tr key={inq.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900">
                      {inq.inquiry_ref_id}
                      <EditedBadge editCount={inq.edit_count} />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-700">{inq.customer?.customer_name || 'N/A'}</td>
                    <td className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate" title={(inq.products || []).map((p: any) => p.product_name).join(', ')}>
                      {inq.products && inq.products.length > 0
                        ? inq.products.map((p: any) => p.product_name).filter(Boolean).join(', ')
                        : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      <StatusBadge
                        status={inq.status}
                        enforceRbac={true}
                        user={user}
                        onStatusChange={(newStatus) => handleStatusChange(inq.id, inq.status, newStatus)}
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{inq.seller?.username || 'Unassigned'}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{new Date(inq.created_at).toLocaleDateString()}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <TrackEditsButton
                          inquiryId={inq.id}
                          inquiryRef={inq.inquiry_ref_id}
                          editCount={inq.edit_count ?? (inq.is_edited ? 1 : 0)}
                        />
                        <Link
                          href={`/seller/inquiries/${inq.id}`}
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
                          href={`/seller/inquiry/new?edit=${inq.id}`}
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
                          onClick={() => handleDownloadPDF(inq.id, inq.inquiry_ref_id)}
                          title="Download PDF"
                          aria-label="Download PDF"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteModal(inq.id)}
                          title="Delete Inquiry"
                          aria-label="Delete Inquiry"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {deleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Delete Inquiry</h3>
            <p className="text-sm text-gray-500 mb-6">Are you sure you want to delete this inquiry? This action cannot be undone.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteModal(null)} className="px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-lg">Cancel</button>
              <button onClick={() => handleDelete(deleteModal)} className="px-4 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ title, value, subtitle, color, bg, border, dot, subHierarchy }: any) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
      <div className={`mt-1 p-2.5 rounded-xl border ${bg} ${color} ${border || 'border-gray-200'}`}>
        <span className={`block h-2.5 w-2.5 rounded-full ${dot || 'bg-current'}`} />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide truncate" title={title}>{title}</h3>
        <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        {subHierarchy && (
          <div className="mt-2 pt-2 border-t border-dashed border-gray-200 space-y-1">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">|--&gt; Loss / Scrap</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold bg-red-100 text-red-800 border border-red-300">
                <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
                Loss: {subHierarchy.loss}
              </span>
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold bg-slate-200 text-slate-800 border border-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
                Scrap: {subHierarchy.scrap}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
