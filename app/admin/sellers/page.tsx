"use client";
import React, { useEffect, useState } from 'react';
import { getSellers, createSeller, updateSeller, toggleSeller, deleteSeller } from '@/app/lib/api';
import { getZkDeviceUsers, ZkDeviceUser } from '@/app/lib/tracking-api';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import { ConfirmModal } from '@/app/components/ui/ConfirmModal';
import Toast from '@/app/components/ui/Toast';

export default function AdminSellers() {
  const [sellers, setSellers] = useState<any[]>([]);
  const [zkUsers, setZkUsers] = useState<ZkDeviceUser[]>([]);
  const [zkLoading, setZkLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: 0,
    username: '',
    email: '',
    phone: '',
    department: '',
    zk_user_id: '',
    zk_user_name: '',
    password: '',
  });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, id: 0, isLoading: false });

  useEffect(() => {
    fetchSellers();
    fetchZkDeviceUsers();
  }, []);

  async function fetchSellers() {
    try {
      setLoading(true);
      const res = await getSellers();
      setSellers(res || []);
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function fetchZkDeviceUsers() {
    try {
      setZkLoading(true);
      const users = await getZkDeviceUsers();
      setZkUsers(Array.isArray(users) ? users : []);
    } catch {
      // Non-fatal if biometric device is not on the local subnet right now
    } finally {
      setZkLoading(false);
    }
  }

  const handleOpenModal = (seller?: any) => {
    fetchZkDeviceUsers();
    if (seller) {
      setForm({
        id: seller.id,
        username: seller.username,
        email: seller.email,
        phone: seller.phone || '',
        department: seller.department || '',
        zk_user_id: seller.zk_user_id || '',
        zk_user_name: seller.zk_user_name || '',
        password: '',
      });
    } else {
      setForm({
        id: 0,
        username: '',
        email: '',
        phone: '',
        department: '',
        zk_user_id: '',
        zk_user_name: '',
        password: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleSelectZkUser = (selectedId: string) => {
    if (!selectedId) {
      setForm((prev) => ({ ...prev, zk_user_id: '', zk_user_name: '' }));
      return;
    }
    const found = zkUsers.find((u) => String(u.zk_user_id) === String(selectedId));
    setForm((prev) => ({
      ...prev,
      zk_user_id: selectedId,
      zk_user_name: found ? found.name : prev.zk_user_name || `ZK-${selectedId}`,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        username: form.username,
        email: form.email,
        phone: form.phone,
        department: form.department,
        zk_user_id: form.zk_user_id || null,
        zk_user_name: form.zk_user_name || null,
      };
      if (form.id) {
        if (form.password) payload.password = form.password;
        await updateSeller(form.id, payload);
        setToast({ message: 'Seller updated successfully', type: 'success' });
      } else {
        payload.password = form.password;
        await createSeller(payload);
        setToast({ message: 'Seller created successfully', type: 'success' });
      }
      setIsModalOpen(false);
      fetchSellers();
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await toggleSeller(id);
      fetchSellers();
      setToast({ message: 'Seller status updated', type: 'success' });
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    }
  };

  const handleDelete = async () => {
    setConfirmModal((prev) => ({ ...prev, isLoading: true }));
    try {
      await deleteSeller(confirmModal.id);
      setToast({ message: 'Seller deleted successfully', type: 'success' });
      setConfirmModal({ isOpen: false, id: 0, isLoading: false });
      fetchSellers();
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
      setConfirmModal((prev) => ({ ...prev, isLoading: false }));
    }
  };

  if (loading) return <LoadingSpinner />;

  // Include current seller's mapped ZKTeco user in dropdown even if device isn't currently reachable
  const dropdownZkOptions: ZkDeviceUser[] = [...zkUsers];
  if (
    form.zk_user_id &&
    !dropdownZkOptions.some((u) => String(u.zk_user_id) === String(form.zk_user_id))
  ) {
    dropdownZkOptions.unshift({
      zk_user_id: form.zk_user_id,
      name: form.zk_user_name || `User ${form.zk_user_id}`,
    });
  }

  return (
    <div className="space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title="Delete Seller"
        message="Are you sure you want to delete this seller? This action cannot be undone."
        isLoading={confirmModal.isLoading}
        onConfirm={handleDelete}
        onCancel={() => setConfirmModal({ isOpen: false, id: 0, isLoading: false })}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Sellers</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Manage seller accounts and map ZKTeco biometric device profiles
          </p>
        </div>
        <button
          onClick={() => handleOpenModal()}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700"
        >
          Add Seller
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Username</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Email</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Department</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">ZKTeco Biometric Mapping</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {sellers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-4 text-center text-sm text-gray-500">
                    No sellers found
                  </td>
                </tr>
              ) : (
                sellers.map((seller: any) => (
                  <tr key={seller.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {seller.id}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                      {seller.username}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {seller.email}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {seller.department || '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {seller.zk_user_id ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-xs font-semibold text-purple-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
                          ID #{seller.zk_user_id}
                          {seller.zk_user_name ? ` (${seller.zk_user_name})` : ''}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400 italic">Not mapped (Software only)</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          seller.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {seller.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleToggle(seller.id)}
                          className="text-blue-600 hover:text-blue-900 text-xs font-semibold px-2 py-1 rounded hover:bg-blue-50"
                        >
                          Toggle
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenModal(seller)}
                          title="Edit Seller"
                          aria-label="Edit Seller"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmModal({ isOpen: true, id: seller.id, isLoading: false })}
                          title="Delete Seller"
                          aria-label="Delete Seller"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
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
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl">
            <h3 className="text-xl font-bold text-gray-900">
              {form.id ? 'Edit Seller' : 'Add Seller'}
            </h3>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Username</label>
                <input
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Email</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Department</label>
                <input
                  list="seller-departments-list"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="Select or type (Marketing & Sales, Procurement, Import)"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2 focus:ring-orange-500 focus:border-orange-500"
                />
                <datalist id="seller-departments-list">
                  <option value="Marketing & Sales" />
                  <option value="Procurement" />
                  <option value="Import" />
                </datalist>
              </div>

              {/* ZKTeco Biometric Device User Mapping Dropdown */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wide text-purple-900">
                    ZKTeco Biometric User Mapping
                  </label>
                  <button
                    type="button"
                    onClick={fetchZkDeviceUsers}
                    className="text-[11px] font-semibold text-purple-700 hover:text-purple-900 underline"
                  >
                    {zkLoading ? 'Fetching device…' : 'Refresh Device List'}
                  </button>
                </div>
                <select
                  value={form.zk_user_id}
                  onChange={(e) => handleSelectZkUser(e.target.value)}
                  className="block w-full rounded-lg border border-purple-200 bg-white p-2 text-sm text-gray-900 focus:border-purple-500 focus:ring-purple-500"
                >
                  <option value="">-- Unmapped (Onsite Software Check-In Only) --</option>
                  {dropdownZkOptions.map((zk) => {
                    const alreadyMappedToOther = sellers.find(
                      (s) => String(s.zk_user_id) === String(zk.zk_user_id) && s.id !== form.id
                    );
                    return (
                      <option
                        key={zk.zk_user_id}
                        value={zk.zk_user_id}
                        disabled={Boolean(alreadyMappedToOther)}
                      >
                        ID #{zk.zk_user_id} — {zk.name}
                        {alreadyMappedToOther ? ` (Mapped to ${alreadyMappedToOther.username})` : ''}
                      </option>
                    );
                  })}
                </select>
                <p className="text-[11px] text-purple-700">
                  Select the seller&apos;s user profile from the ZKTeco biometric machine (192.168.1.173:4370) so office punches auto-start/stop tracking.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Password {form.id ? '(Leave blank to keep)' : ''}
                </label>
                <input
                  required={!form.id}
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
