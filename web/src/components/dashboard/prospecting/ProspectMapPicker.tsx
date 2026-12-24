import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface ProspectMapPickerProps {
  latitude: number;
  longitude: number;
  radiusKm: number;
  onChange: (lat: number, lng: number) => void;
  className?: string;
}

/**
 * Mini-mapa interativo empacotado localmente via Vite (100% compatível com CSP `script-src 'self'`).
 * Usa pin SVG inline (`L.divIcon`) para evitar URLs de ícones quebradas no build de produção.
 */
export const ProspectMapPicker: React.FC<ProspectMapPickerProps> = ({
  latitude,
  longitude,
  radiusKm,
  onChange,
  className = ''
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [latitude, longitude],
      zoom: 12,
      zoomControl: true,
      attributionControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'nx-prospect-map-pin',
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0A0A0B;border:3px solid #D4FF00;box-shadow:0 6px 18px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:9999px;background:#D4FF00;"></div>
      </div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });

    const marker = L.marker([latitude, longitude], {
      draggable: true,
      icon: pinIcon
    }).addTo(map);

    const circle = L.circle([latitude, longitude], {
      radius: Math.max(1000, radiusKm * 1000),
      color: '#65A30D',
      weight: 2,
      fillColor: '#D4FF00',
      fillOpacity: 0.16
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      circle.setLatLng(pos);
      onChangeRef.current(
        Math.round(pos.lat * 100000) / 100000,
        Math.round(pos.lng * 100000) / 100000
      );
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      circle.setLatLng([lat, lng]);
      onChangeRef.current(
        Math.round(lat * 100000) / 100000,
        Math.round(lng * 100000) / 100000
      );
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    // Garante cálculo correto do container dentro de modais animados
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      try {
        map.fitBounds(circle.getBounds(), { padding: [22, 22], maxZoom: 15 });
      } catch {
        // ignora
      }
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;

    const currentPos = marker.getLatLng();
    const moved =
      Math.abs(currentPos.lat - latitude) > 0.0002 ||
      Math.abs(currentPos.lng - longitude) > 0.0002;
    const nextRadius = Math.max(1000, radiusKm * 1000);
    const radiusChanged = Math.abs(circle.getRadius() - nextRadius) > 50;

    if (moved) {
      marker.setLatLng([latitude, longitude]);
      circle.setLatLng([latitude, longitude]);
    }
    if (radiusChanged) {
      circle.setRadius(nextRadius);
    }
    if (moved || radiusChanged) {
      try {
        map.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 15, animate: true });
      } catch {
        map.setView([latitude, longitude]);
      }
    }
  }, [latitude, longitude, radiusKm]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-[var(--nx-border)] bg-[var(--nx-bg)] ${className}`}
    >
      <div
        ref={containerRef}
        className="w-full h-56 sm:h-64 z-0 [&_.leaflet-tile-pane]:dark:invert [&_.leaflet-tile-pane]:dark:hue-rotate-180 [&_.leaflet-tile-pane]:dark:brightness-90 [&_.leaflet-tile-pane]:dark:contrast-95 [&_.leaflet-bar]:dark:border-[var(--nx-border)] [&_.leaflet-bar_a]:dark:bg-[#141417] [&_.leaflet-bar_a]:dark:text-[#E4E4E7] [&_.leaflet-bar_a]:dark:border-[var(--nx-border)] [&_.leaflet-bar_a:hover]:dark:bg-[#222227] [&_.leaflet-control-attribution]:dark:bg-[#0A0A0B]/85 [&_.leaflet-control-attribution]:dark:text-zinc-400 [&_.leaflet-control-attribution_a]:dark:text-zinc-300"
      />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg bg-[var(--nx-surface)]/92 backdrop-blur-sm border border-[var(--nx-border)] text-[10.5px] font-medium text-[var(--nx-muted)] tabular-data">
        Clique ou arraste o pino · Raio: <strong className="text-[var(--nx-text)]">{radiusKm} km</strong>
      </div>
    </div>
  );
};
