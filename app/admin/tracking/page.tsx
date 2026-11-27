"use client";
import React, { useEffect, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { getStoredToken } from '@/app/lib/auth';
import {
  getUnifiedAdminTracking,
  getSellerDailyRoute,
  triggerZkSyncNow,
  createTrackingWebSocket,
  UnifiedSellerAttendanceStatus,
  AttendanceStatusType,
  RoutePoint,
} from '@/app/lib/tracking-api';
import { getTodayPktDateString } from '@/app/lib/offline-sync';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';
import Toast from '@/app/components/ui/Toast';
import type { MapSellerMarker } from '@/app/components/tracking/LeafletMap';

const LeafletMap = dynamic(() => import('@/app/components/tracking/LeafletMap'), { ssr: false });

const DEFAULT_CENTER: [number, number] = [24.8607, 67.0011]; // Karachi, Pakistan

function renderStatusBadge(status: AttendanceStatusType) {
  switch (status) {
    case 'active':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 border border-green-200 px-2.5 py-0.5 text-xs font-semibold text-green-800">
          <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
          Active
        </span>
      );
    case 'on_break':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 border border-orange-200 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
          On Break
        </span>
      );
    case 'offline_no_signal':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-yellow-100 border border-yellow-300 px-2.5 py-0.5 text-xs font-semibold text-yellow-800">
          <span className="h-1.5 w-1.5 rounded-full bg-yellow-500" />
          Offline / No Signal
        </span>
      );
    case 'logged_out_duty':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 border border-red-200 px-2.5 py-0.5 text-xs font-semibold text-red-800">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          Logged Out During Duty
        </span>
      );
    case 'checked_out':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
          Checked Out
        </span>
      );
    case 'not_checked_in':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 border border-gray-200 px-2.5 py-0.5 text-xs font-semibold text-gray-600">
          <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
          Not Checked In
        </span>
      );
  }
}

function renderSourceBadge(source?: string | null) {
  if (!source) return <span className="text-xs text-gray-400">—</span>;
  if (source === 'hybrid') {
    return (
      <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
        Hybrid
      </span>
    );
  }
  if (source === 'zkteco') {
    return (
      <span className="inline-flex items-center rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
        Biometric
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
      Software
    </span>
  );
}

function formatTimePkt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminTrackingPage() {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayPktDateString());
  const [sellers, setSellers] = useState<UnifiedSellerAttendanceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingZk, setSyncingZk] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Selected seller & route polyline playback
  const [selectedSellerId, setSelectedSellerId] = useState<number | null>(null);
  const [expandedSellerIds, setExpandedSellerIds] = useState<Record<number, boolean>>({});
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);

  // WebSocket live connection
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSellers = useCallback(async (dateFilter?: string) => {
    try {
      const data = await getUnifiedAdminTracking(dateFilter);
      setSellers(data || []);
    } catch (err: any) {
      setToast({ message: err.message || 'Failed to load seller attendance data.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSellerRoute = useCallback(async (sellerId: number, dateFilter: string) => {
    setRouteLoading(true);
    try {
      const res = await getSellerDailyRoute(sellerId, dateFilter);
      setRoutePoints(res?.points || []);
    } catch (err: any) {
      setToast({ message: err.message || 'Failed to load seller route polyline.', type: 'error' });
    } finally {
      setRouteLoading(false);
    }
  }, []);

  const connectWs = useCallback(() => {
    const token = getStoredToken();
    if (!token) return;
    setWsStatus('connecting');
    const ws = createTrackingWebSocket(token);
    wsRef.current = ws;

    ws.onopen = () => setWsStatus('connected');
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'location_ping' || msg.type === 'attendance_update') {
          setSellers((prev) =>
            prev.map((s) => {
              if (s.seller_id !== msg.seller_id) return s;
              return {
                ...s,
                status: msg.status || 'active',
                tracking_active: msg.tracking_active ?? s.tracking_active,
                last_lat: msg.latitude ?? s.last_lat,
                last_lng: msg.longitude ?? s.last_lng,
                last_ping_at: msg.last_ping_at || msg.recorded_at || s.last_ping_at,
              };
            })
          );
        }
      } catch {}
    };
    ws.onerror = () => setWsStatus('disconnected');
    ws.onclose = () => {
      setWsStatus('disconnected');
      reconnectRef.current = setTimeout(connectWs, 5000);
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchSellers(selectedDate);
    if (selectedSellerId) {
      loadSellerRoute(selectedSellerId, selectedDate);
    }
  }, [selectedDate, fetchSellers, selectedSellerId, loadSellerRoute]);

  useEffect(() => {
    connectWs();
    const refresh = setInterval(() => fetchSellers(selectedDate), 20_000);
    return () => {
      clearInterval(refresh);
      if (wsRef.current) wsRef.current.close();
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
    };
  }, [connectWs, fetchSellers, selectedDate]);

  const handleSelectSeller = (seller: UnifiedSellerAttendanceStatus) => {
    setSelectedSellerId(seller.seller_id);
    loadSellerRoute(seller.seller_id, selectedDate);
  };

  const toggleExpandPunches = (sellerId: number) => {
    setExpandedSellerIds((prev) => ({ ...prev, [sellerId]: !prev[sellerId] }));
  };

  const handleManualZkSync = async () => {
    setSyncingZk(true);
    try {
      const res = await triggerZkSyncNow();
      await fetchSellers(selectedDate);
      setToast({
        message: `ZKTeco polled (${res.mapped_users} mapped users, ${res.new_punches} new punches synced).`,
        type: 'success',
      });
    } catch (err: any) {
      setToast({ message: err.message || 'ZKTeco sync failed.', type: 'error' });
    } finally {
      setSyncingZk(false);
    }
  };

  const selectedSeller = sellers.find((s) => s.seller_id === selectedSellerId) || null;

  // Map markers for ALL sellers with coordinates on the selected date
  const allMarkers: MapSellerMarker[] = sellers
    .filter((s) => s.last_lat != null && s.last_lng != null)
    .map((s) => ({
      seller_id: s.seller_id,
      lat: s.last_lat!,
      lng: s.last_lng!,
      label: `${s.username} (${s.status.replace(/_/g, ' ')})`,
      status: s.status,
    }));

  const selectedLiveMarker =
    selectedSeller && selectedSeller.last_lat != null && selectedSeller.last_lng != null
      ? {
          lat: selectedSeller.last_lat,
          lng: selectedSeller.last_lng,
          label: selectedSeller.username,
        }
      : null;

  const mapCenter: [number, number] = selectedLiveMarker
    ? [selectedLiveMarker.lat, selectedLiveMarker.lng]
    : routePoints.length > 0
    ? [routePoints[0].latitude, routePoints[0].longitude]
    : allMarkers.length > 0
    ? [allMarkers[0].lat, allMarkers[0].lng]
    : DEFAULT_CENTER;

  if (loading && sellers.length === 0) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-10">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Clean Header Title + Right-Side Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">GPS Tracking</h1>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Filter */}
          <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-1.5 shadow-sm">
            <label htmlFor="tracking-date-filter" className="text-xs font-semibold text-gray-500">
              Date (PKT):
            </label>
            <input
              id="tracking-date-filter"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || getTodayPktDateString())}
              className="text-xs font-semibold text-gray-800 focus:outline-none"
            />
          </div>

          {/* Poll ZKTeco Now Button */}
          <button
            type="button"
            onClick={handleManualZkSync}
            disabled={syncingZk}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 disabled:opacity-60 transition-colors"
          >
            <svg
              className={`h-3.5 w-3.5 ${syncingZk ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            {syncingZk ? 'Polling ZKTeco…' : 'Poll ZKTeco Now'}
          </button>

          {/* WebSocket connection badge */}
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
              wsStatus === 'connected'
                ? 'bg-green-100 text-green-700'
                : wsStatus === 'connecting'
                ? 'bg-yellow-100 text-yellow-700'
                : 'bg-red-100 text-red-700'
            }`}
          >
            <div
              className={`h-2 w-2 rounded-full ${
                wsStatus === 'connected'
                  ? 'bg-green-500 animate-pulse'
                  : wsStatus === 'connecting'
                  ? 'bg-yellow-400 animate-pulse'
                  : 'bg-red-500'
              }`}
            />
            {wsStatus === 'connected' ? 'Live WS' : wsStatus === 'connecting' ? 'Connecting…' : 'Disconnected'}
          </div>
        </div>
      </div>

      {/* Compact Live Map & Route Polyline Playback */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-700">
              {selectedSeller
                ? `${selectedSeller.username} — Route (${selectedDate})`
                : `Live Map (${allMarkers.length} active markers)`}
            </h2>
          </div>
          {selectedSeller && (
            <div className="flex items-center gap-2.5">
              <span className="text-xs text-gray-500">
                {routeLoading ? 'Loading route…' : `${routePoints.length} GPS points`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedSellerId(null);
                  setRoutePoints([]);
                }}
                className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100"
              >
                Show All Sellers
              </button>
            </div>
          )}
        </div>
        <LeafletMap
          key={`${selectedDate}-${selectedSellerId ?? 'all'}`}
          center={mapCenter}
          markers={allMarkers}
          selectedSellerId={selectedSellerId}
          liveMarker={selectedLiveMarker}
          routePoints={routePoints}
          className="h-[260px]"
        />
      </div>

      {/* Sellers Table with Expandable Daily Punch Logs */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-gray-100 px-4 py-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-800">
            Sellers ({sellers.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">Seller</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">Status</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">Source</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">First Check-In</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">Final Check-Out</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-500">
                  Last Known GPS &amp; Ping
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase text-gray-500">
                  Route &amp; Punches
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {sellers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-gray-500">
                    No sellers found.
                  </td>
                </tr>
              ) : (
                sellers.map((seller) => {
                  const isSelected = selectedSellerId === seller.seller_id;
                  const isExpanded = Boolean(expandedSellerIds[seller.seller_id]);

                  return (
                    <React.Fragment key={seller.seller_id}>
                      <tr
                        onClick={() => handleSelectSeller(seller)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-orange-50/70' : 'hover:bg-gray-50'
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700 text-xs font-bold uppercase">
                              {seller.username[0]}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="font-semibold text-gray-900">{seller.username}</p>
                                {seller.zk_user_id && (
                                  <span className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                                    ZK #{seller.zk_user_id}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-gray-400">
                                {seller.department || seller.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {renderStatusBadge(seller.status)}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {renderSourceBadge(seller.source)}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap font-medium text-gray-800">
                          {formatTimePkt(seller.first_check_in_at)}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap font-medium text-gray-800">
                          {formatTimePkt(seller.final_check_out_at)}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap text-xs">
                          {seller.last_lat != null && seller.last_lng != null ? (
                            <div>
                              <p className="font-mono font-medium text-gray-800">
                                {seller.last_lat.toFixed(5)}, {seller.last_lng.toFixed(5)}
                              </p>
                              <p
                                className={`mt-0.5 ${
                                  seller.status === 'offline_no_signal'
                                    ? 'font-semibold text-yellow-700'
                                    : 'text-gray-400'
                                }`}
                              >
                                Last ping: {formatTimePkt(seller.last_ping_at)} ({seller.ping_count} pts)
                              </p>
                            </div>
                          ) : seller.last_ping_at ? (
                            <span className="text-gray-500">
                              Last ping {formatTimePkt(seller.last_ping_at)}
                            </span>
                          ) : (
                            <span className="text-gray-400 italic">No GPS signal recorded</span>
                          )}
                        </td>

                        <td
                          className="px-4 py-3 whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSelectSeller(seller)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'border-orange-400 bg-orange-600 text-white'
                                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                              }`}
                            >
                              View Route ({seller.ping_count})
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleExpandPunches(seller.seller_id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              <span>Punches ({seller.punches.length})</span>
                              <svg
                                className={`h-3.5 w-3.5 transform transition-transform ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Daily Punch Logs Row */}
                      {isExpanded && (
                        <tr className="bg-gray-50/80">
                          <td colSpan={7} className="px-6 py-3.5">
                            <div className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-xs">
                              <div className="flex items-center justify-between mb-2.5">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600">
                                  Daily Punch Log — {seller.username} ({selectedDate})
                                </h3>
                                <span className="text-xs text-gray-400">
                                  Chronological Punches (Asia/Karachi)
                                </span>
                              </div>

                              {seller.punches.length === 0 ? (
                                <p className="text-xs text-gray-400 italic">
                                  No biometric or software punches recorded for this seller on {selectedDate}.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                  {seller.punches.map((p, idx) => (
                                    <div
                                      key={p.id || idx}
                                      className="rounded-lg border border-gray-200 bg-gray-50/70 p-2.5 flex flex-col justify-between"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                            p.punch_type === 'in'
                                              ? 'bg-green-100 text-green-800'
                                              : 'bg-blue-100 text-blue-800'
                                          }`}
                                        >
                                          #{idx + 1} • {p.punch_label}
                                        </span>
                                        {renderSourceBadge(p.source)}
                                      </div>
                                      <p className="mt-1.5 text-sm font-bold text-gray-900">
                                        {formatTimePkt(p.punched_at)}
                                      </p>
                                      {p.latitude != null && p.longitude != null && (
                                        <p className="mt-0.5 font-mono text-[11px] text-gray-500">
                                          GPS: {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
