"use client";
import React, { useState } from 'react';
import { useSellerTracking } from '../layout';
import { softwareCheckIn, softwareCheckOut } from '@/app/lib/tracking-api';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import { ConfirmModal } from '@/app/components/ui/ConfirmModal';
import Toast from '@/app/components/ui/Toast';

function acquireCurrentCoordinatesSilently(): Promise<{ latitude?: number; longitude?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({});
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 6_000, maximumAge: 15_000 }
    );
  });
}

export default function SellerAttendancePage() {
  const {
    loading,
    trackingActive,
    attendanceStatus,
    checkInAt,
    checkOutAt,
    elapsed,
    lastCoords,
    applyOptimisticStatus,
  } = useSellerTracking();

  const [confirmAction, setConfirmAction] = useState<'check_in' | 'check_out' | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <LoadingSpinner />
      </div>
    );
  }

  const handleConfirmedAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    try {
      const fresh = await acquireCurrentCoordinatesSilently();
      const latitude = fresh.latitude ?? lastCoords?.lat ?? null;
      const longitude = fresh.longitude ?? lastCoords?.lng ?? null;
      const recorded_at = new Date().toISOString();

      if (confirmAction === 'check_in') {
        const res = await softwareCheckIn({ latitude, longitude, recorded_at });
        applyOptimisticStatus(res);
        setToast({
          message: 'Checked In successfully!',
          type: 'success',
        });
      } else {
        const res = await softwareCheckOut({ latitude, longitude, recorded_at });
        applyOptimisticStatus(res);
        setToast({
          message: 'Checked Out successfully!',
          type: 'success',
        });
      }
      setConfirmAction(null);
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to update attendance.', type: 'error' });
      setConfirmAction(null);
    } finally {
      setActionLoading(false);
    }
  };

  const showGreenCheckIn =
    attendanceStatus === 'not_checked_in' || attendanceStatus === 'logged_out_duty';
  const showRedCheckOut =
    attendanceStatus === 'active' ||
    attendanceStatus === 'offline_no_signal' ||
    attendanceStatus === 'on_break';

  const isPresent =
    attendanceStatus === 'active' ||
    attendanceStatus === 'offline_no_signal' ||
    (trackingActive && attendanceStatus !== 'on_break' && attendanceStatus !== 'checked_out');

  return (
    <div className="flex flex-col items-center justify-center min-h-[75vh] px-4 pb-12">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmAction !== null}
        title={confirmAction === 'check_in' ? 'Confirm Check In' : 'Confirm Check Out'}
        message={
          confirmAction === 'check_in'
            ? 'Are you sure you want to Check In?'
            : 'Are you sure you want to Check Out?'
        }
        confirmText={confirmAction === 'check_in' ? 'Confirm' : 'Confirm'}
        cancelText="Cancel"
        variant={confirmAction === 'check_in' ? 'success' : 'danger'}
        isLoading={actionLoading}
        onConfirm={handleConfirmedAction}
        onCancel={() => !actionLoading && setConfirmAction(null)}
      />

      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
            <svg
              className="h-8 w-8 text-orange-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Attendance</h1>
          <p className="mt-1 text-sm text-gray-500">
            Mark your daily duty check-in and check-out
          </p>
        </div>

        {/* Main Attendance Card */}
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
          {/* Top Bar: Label + Compact Duty Duration Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Attendance Status
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600">
              <svg
                className="h-3.5 w-3.5 text-gray-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>Duty Duration:</span>
              <span className="font-mono font-semibold text-gray-800">{elapsed}</span>
            </span>
          </div>

          {/* Clean Status Pill */}
          <div>
            {isPresent ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-green-700">
                <span className="h-2.5 w-2.5 rounded-full bg-green-500 flex-shrink-0" />
                <span className="text-sm font-semibold">Present — Checked In</span>
              </div>
            ) : attendanceStatus === 'on_break' ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-orange-700">
                <span className="h-2.5 w-2.5 rounded-full bg-orange-500 flex-shrink-0" />
                <span className="text-sm font-semibold">On Lunch Break</span>
              </div>
            ) : attendanceStatus === 'checked_out' ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-blue-700">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500 flex-shrink-0" />
                <span className="text-sm font-semibold">Checked Out</span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-100 px-3.5 py-2.5 text-gray-700">
                <span className="h-2.5 w-2.5 rounded-full bg-gray-400 flex-shrink-0" />
                <span className="text-sm font-semibold">Not Checked In</span>
              </div>
            )}
          </div>

          {/* Check-In Time & Check-Out Time Cards */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-2.5">
              <p className="text-gray-400 font-medium">Check-In Time</p>
              <p className="mt-0.5 font-semibold text-gray-800">
                {checkInAt
                  ? new Date(checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-2.5">
              <p className="text-gray-400 font-medium">Check-Out Time</p>
              <p className="mt-0.5 font-semibold text-gray-800">
                {checkOutAt
                  ? new Date(checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '—'}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-1">
            {showGreenCheckIn && (
              <button
                type="button"
                onClick={() => setConfirmAction('check_in')}
                disabled={actionLoading}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-green-600 px-6 py-4 text-lg font-bold text-white shadow-lg transition-all hover:bg-green-700 active:scale-95 disabled:opacity-60"
              >
                <svg
                  className="h-6 w-6"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.4}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                Check In
              </button>
            )}

            {showRedCheckOut && (
              <button
                type="button"
                onClick={() => setConfirmAction('check_out')}
                disabled={actionLoading}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-red-600 px-6 py-4 text-lg font-bold text-white shadow-lg transition-all hover:bg-red-700 active:scale-95 disabled:opacity-60"
              >
                <svg
                  className="h-6 w-6"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                Check Out
              </button>
            )}

            {attendanceStatus === 'checked_out' && (
              <button
                type="button"
                disabled
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50 px-6 py-4 text-base font-bold text-blue-700 cursor-not-allowed opacity-90"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                Checked Out Today
              </button>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400">
          Mark your check-in when starting field duty and check-out when finished.
        </p>
      </div>
    </div>
  );
}
