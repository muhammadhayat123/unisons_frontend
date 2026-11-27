"use client";
import { useEffect, useRef } from 'react';
import { RoutePoint } from '@/app/lib/tracking-api';

export interface MapSellerMarker {
  seller_id: number;
  lat: number;
  lng: number;
  label: string;
  status?: string;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  liveMarker?: { lat: number; lng: number; label: string } | null;
  markers?: MapSellerMarker[];
  selectedSellerId?: number | null;
  routePoints?: RoutePoint[];
  className?: string;
}

function getMarkerColor(status?: string): string {
  switch (status) {
    case 'active':
      return '#16a34a'; // green
    case 'on_break':
      return '#ea580c'; // orange
    case 'offline_no_signal':
      return '#ca8a04'; // yellow/amber
    case 'logged_out_duty':
      return '#dc2626'; // red
    case 'checked_out':
      return '#2563eb'; // blue
    default:
      return '#6b7280'; // gray
  }
}

export default function LeafletMap({
  center,
  zoom = 13,
  liveMarker,
  markers = [],
  selectedSellerId = null,
  routePoints = [],
  className = '',
}: LeafletMapProps) {
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const multiMarkersRef = useRef<any[]>([]);
  const polylineRef = useRef<any>(null);
  const routeEndMarkersRef = useRef<any[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (mapRef.current) return;

    let destroyed = false;

    import('leaflet').then((L) => {
      if (destroyed || !containerRef.current) return;

      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl:
          'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
        iconUrl:
          'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
        shadowUrl:
          'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
      });

      const map = L.map(containerRef.current!, {
        zoomControl: true,
        scrollWheelZoom: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      map.setView(center, zoom);
      map.invalidateSize();
      setTimeout(() => {
        if (!destroyed && mapRef.current) {
          mapRef.current.invalidateSize();
        }
      }, 150);

      mapRef.current = map;
    });

    const handleResize = () => {
      if (mapRef.current) {
        mapRef.current.invalidateSize();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      destroyed = true;
      window.removeEventListener('resize', handleResize);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
        multiMarkersRef.current = [];
        polylineRef.current = null;
        routeEndMarkersRef.current = [];
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Multi-seller markers & live marker updates ──────────────────────────
  useEffect(() => {
    if (!mapRef.current) return;
    import('leaflet').then((L) => {
      const map = mapRef.current;
      if (!map) return;

      // Clear previous multi-markers
      multiMarkersRef.current.forEach((m) => m.remove());
      multiMarkersRef.current = [];

      if (markers && markers.length > 0) {
        markers.forEach((m) => {
          const isSelected = selectedSellerId === m.seller_id;
          const color = getMarkerColor(m.status);
          const size = isSelected ? 18 : 14;
          const icon = L.divIcon({
            className: '',
            html: `<div style="
              width:${size}px;height:${size}px;border-radius:50%;
              background:${color};border:3px solid white;
              box-shadow:0 0 0 ${isSelected ? 4 : 2}px rgba(0,0,0,0.22);
            "></div>`,
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
          });
          const leafletMarker = L.marker([m.lat, m.lng], { icon })
            .bindPopup(m.label)
            .addTo(map);
          if (isSelected) {
            leafletMarker.openPopup();
          }
          multiMarkersRef.current.push(leafletMarker);
        });
      }

      if (liveMarker) {
        const latlng: [number, number] = [liveMarker.lat, liveMarker.lng];
        if (markerRef.current) {
          markerRef.current.setLatLng(latlng);
        } else if (markers.length === 0) {
          const liveIcon = L.divIcon({
            className: '',
            html: `<div style="
              width:14px;height:14px;border-radius:50%;
              background:#ea580c;border:3px solid white;
              box-shadow:0 0 0 3px rgba(234,88,12,0.4);
            "></div>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          });
          markerRef.current = L.marker(latlng, { icon: liveIcon })
            .bindPopup(liveMarker.label)
            .addTo(map);
        }
        map.panTo(latlng, { animate: true, duration: 0.8 });
      } else {
        if (markerRef.current) {
          markerRef.current.remove();
          markerRef.current = null;
        }
      }
    });
  }, [liveMarker, markers, selectedSellerId]);

  // ─── Historical route polyline ────────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current) return;
    import('leaflet').then((L) => {
      const map = mapRef.current;
      if (!map) return;

      if (polylineRef.current) {
        polylineRef.current.remove();
        polylineRef.current = null;
      }
      routeEndMarkersRef.current.forEach((m) => m.remove());
      routeEndMarkersRef.current = [];

      if (routePoints.length >= 2) {
        const latlngs = routePoints.map((p): [number, number] => [
          p.latitude,
          p.longitude,
        ]);

        polylineRef.current = L.polyline(latlngs, {
          color: '#ea580c',
          weight: 3.5,
          opacity: 0.85,
        }).addTo(map);

        const startMarker = L.marker(latlngs[0], {
          icon: L.divIcon({
            className: '',
            html: `<div style="width:12px;height:12px;border-radius:50%;background:#16a34a;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,.3)"></div>`,
            iconSize: [12, 12],
            iconAnchor: [6, 6],
          }),
        })
          .bindPopup('Route Start')
          .addTo(map);

        const endMarker = L.marker(latlngs[latlngs.length - 1], {
          icon: L.divIcon({
            className: '',
            html: `<div style="width:12px;height:12px;border-radius:50%;background:#dc2626;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,.3)"></div>`,
            iconSize: [12, 12],
            iconAnchor: [6, 6],
          }),
        })
          .bindPopup('Latest / End Position')
          .addTo(map);

        routeEndMarkersRef.current.push(startMarker, endMarker);
        map.fitBounds(polylineRef.current.getBounds(), { padding: [30, 30] });
      }
    });
  }, [routePoints]);

  return (
    <>
      <link
        rel="stylesheet"
        href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"
      />
      <div ref={containerRef} className={`w-full ${className}`} />
    </>
  );
}
