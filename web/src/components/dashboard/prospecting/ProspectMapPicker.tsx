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

const LIGHT_BASE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const LIGHT_REF_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const DARK_BASE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const DARK_REF_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';

function isDocumentDark(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.classList.contains('dark') ||
    document.documentElement.getAttribute('data-theme') === 'dark'
  );
}

/**
 * Mini-mapa interativo minimalista empacotado localmente via Vite (100% compatível com CSP `script-src 'self'`).
 * Usa Esri Light Gray Canvas (Claro) e Esri Dark Gray Canvas (Escuro) com camada de rótulos:
 * 100% gratuito sem API key, visual limpo e minimalista sem poluição de POIs.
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
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const refLayerRef = useRef<L.TileLayer | null>(null);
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

    const initialDark = isDocumentDark();
    const baseLayer = L.tileLayer(initialDark ? DARK_BASE_URL : LIGHT_BASE_URL, {
      maxNativeZoom: 16,
      maxZoom: 18,
      attribution: '&copy; Esri, HERE, Garmin'
    }).addTo(map);
    const refLayer = L.tileLayer(initialDark ? DARK_REF_URL : LIGHT_REF_URL, {
      maxNativeZoom: 16,
      maxZoom: 18
    }).addTo(map);
    baseLayerRef.current = baseLayer;
    refLayerRef.current = refLayer;

    const pinIcon = L.divIcon({
      className: 'nx-prospect-map-pin',
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0A0A0B;border:3px solid #D4FF00;box-shadow:0 6px 18px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;">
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
      color: initialDark ? '#D4FF00' : '#65A30D',
      weight: 2,
      fillColor: '#D4FF00',
      fillOpacity: initialDark ? 0.14 : 0.18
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

    // Atualiza tiles automaticamente ao alternar Modo Claro / Escuro
    const observer = new MutationObserver(() => {
      const darkNow = isDocumentDark();
      if (baseLayerRef.current) {
        baseLayerRef.current.setUrl(darkNow ? DARK_BASE_URL : LIGHT_BASE_URL);
      }
      if (refLayerRef.current) {
        refLayerRef.current.setUrl(darkNow ? DARK_REF_URL : LIGHT_REF_URL);
      }
      if (circleRef.current) {
        circleRef.current.setStyle({
          color: darkNow ? '#D4FF00' : '#65A30D',
          fillOpacity: darkNow ? 0.14 : 0.18
        });
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme']
    });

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
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      refLayerRef.current = null;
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
      className={`isolate relative z-0 rounded-xl overflow-hidden border border-[var(--nx-border)] bg-[var(--nx-bg)] ${className}`}
    >
      <div
        ref={containerRef}
        className="w-full h-56 sm:h-64 z-0 [&_.leaflet-bar]:dark:border-[var(--nx-border)] [&_.leaflet-bar_a]:dark:bg-[#141417] [&_.leaflet-bar_a]:dark:text-[#E4E4E7] [&_.leaflet-bar_a]:dark:border-[var(--nx-border)] [&_.leaflet-bar_a:hover]:dark:bg-[#222227] [&_.leaflet-control-attribution]:text-[10px] [&_.leaflet-control-attribution]:dark:bg-[#0A0A0B]/85 [&_.leaflet-control-attribution]:dark:text-zinc-400 [&_.leaflet-control-attribution_a]:dark:text-zinc-300"
      />
      <div className="px-3 py-2 border-t border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nx-muted)] tabular-data">
        <span>Clique no mapa ou arraste o pino para ajustar o centro</span>
        <span className="font-semibold text-[var(--nx-text)]">Raio: {radiusKm} km</span>
      </div>
    </div>
  );
};
