"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCustomers, deleteCustomer } from '@/app/lib/api';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import { ConfirmModal } from '@/app/components/ui/ConfirmModal';
import Toast from '@/app/components/ui/Toast';

export default function SellerCustomers() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [skip, setSkip] = useState(0);
  const limit = 20;
  
  const [toast, setToast] = useState<{message: string, type: 'success'|'error'}|null>(null);
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, id: 0, isLoading: false });

  useEffect(() => {
    fetchCustomers();
  }, [search, skip]);

  async function fetchCustomers() {
    try {
      setLoading(true);
      const res = await getCustomers({ search, skip, limit });
      setCustomers(res?.customers || []);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  const handleDelete = async () => {
    setConfirmModal(prev => ({ ...prev, isLoading: true }));
    try {
      await deleteCustomer(confirmModal.id);
      setToast({ message: 'Customer deleted successfully', type: 'success' });
      setConfirmModal({ isOpen: false, id: 0, isLoading: false });
      fetchCustomers();
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
      setConfirmModal(prev => ({ ...prev, isLoading: false }));
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title="Delete Customer"
        message="Are you sure you want to delete this customer? This will also remove all their inquiries and personnel."
        isLoading={confirmModal.isLoading}
        onConfirm={handleDelete}
        onCancel={() => setConfirmModal({ isOpen: false, id: 0, isLoading: false })}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">Customers</h1>
        <Link href="/seller/customers/new" className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 shadow-sm text-center">
          + Create Customer
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
        <input 
          type="text" 
          placeholder="Search by name, ID, phone, email..." 
          value={search} 
          onChange={(e) => { setSearch(e.target.value); setSkip(0); }}
          className="w-full max-w-md rounded-md border border-gray-300 p-2 text-sm focus:ring-orange-500 focus:border-orange-500"
        />
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Customer ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Customer Name</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Sector</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Contact</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading && customers.length === 0 ? (
                <tr><td colSpan={5}><LoadingSpinner /></td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-4 text-center text-sm text-gray-500">No customers found</td></tr>
              ) : (
                customers.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{c.customer_ref_id}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{c.customer_name}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{c.sector || '-'}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      <div>{c.email || '-'}</div>
                      <div>{c.phone || '-'}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/seller/customers/${c.id}`}
                          title="View Customer"
                          aria-label="View Customer"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-200 bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmModal({ isOpen: true, id: c.id, isLoading: false })}
                          title="Delete Customer"
                          aria-label="Delete Customer"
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
            onClick={() => setSkip(skip - limit)}
            className="px-4 py-2 border rounded text-sm disabled:opacity-50"
          >Previous</button>
          <span className="text-sm text-gray-500">Showing page {skip / limit + 1}</span>
          <button 
            disabled={customers.length < limit} 
            onClick={() => setSkip(skip + limit)}
            className="px-4 py-2 border rounded text-sm disabled:opacity-50"
          >Next</button>
        </div>
      </div>
    </div>
  );
}
