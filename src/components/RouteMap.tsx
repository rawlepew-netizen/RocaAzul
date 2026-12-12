import React, {useCallback, useEffect, useMemo, useRef} from 'react';
import L from 'leaflet';
import {Maximize2} from 'lucide-react';
import type {Client, DeliveryRoute, DepotInfo, Driver, Truck, Visit} from '../types.ts';
import {statusLabel} from '../utils/format.ts';
import {
  createBlueRockTruckIcon,
  createDepotIcon,
  createStopIcon,
  escapeHtml,
} from './mapIcons.ts';

interface RouteMapProps {
  depot: DepotInfo;
  stops: Client[];
  visits: Record<string, Visit>;
  dateStr: string;
  route?: DeliveryRoute;
  assignedDriver?: Driver;
  assignedTruck?: Truck;
  selectedClientId: string | null;
  onSelectClient: (clientId: string) => void;
  onRouteMetrics?: (metrics: {distanceText: string; durationText: string} | null) => void;
  showRouteLine?: boolean;
  heightClass?: string;
}

export const RouteMap: React.FC<RouteMapProps> = ({
  depot,
  stops,
  visits,
  dateStr,
  route,
  assignedDriver,
  assignedTruck,
  selectedClientId,
  onSelectClient,
  onRouteMetrics,
  showRouteLine = true,
  heightClass = 'h-[360px] lg:h-[560px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);
  const lastZoneKeyRef = useRef<string | null>(null);
  const justClickedClientIdRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectClient);
  const onMetricsRef = useRef(onRouteMetrics);

  useEffect(() => {
    onSelectRef.current = onSelectClient;
  }, [onSelectClient]);

  useEffect(() => {
    onMetricsRef.current = onRouteMetrics;
  }, [onRouteMetrics]);

  // Initialize Leaflet map once (100% gratuito con OpenStreetMap)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [depot.lat, depot.lng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, [depot.lat, depot.lng]);

  const stopsWithCoords = useMemo(() => stops.filter((c) => c.hasLocation), [stops]);

  const selectedStop = useMemo(
    () =>
      stopsWithCoords.find((c) => c.id === selectedClientId) ||
      stopsWithCoords.find((c) => {
        const v = visits[`${c.id}_${dateStr}`];
        return !v || v.status === 'pendiente';
      }) ||
      stopsWithCoords[0],
    [stopsWithCoords, selectedClientId, visits, dateStr],
  );

  const fitZoneBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const points: Array<[number, number]> = stopsWithCoords.map((c) => [c.lat, c.lng]);
    if (route) {
      points.push([route.lat, route.lng]);
    } else {
      points.push([depot.lat, depot.lng]);
    }

    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
      return;
    }

    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, {padding: [42, 42], maxZoom: 15});
  }, [stopsWithCoords, route, depot.lat, depot.lng]);

  // Fit bounds when route or today's stop list changes so driver sees whole zone at a glance
  const zoneKey = `${route?.id || 'none'}:${stopsWithCoords.map((s) => s.id).join(',')}`;
  useEffect(() => {
    if (lastZoneKeyRef.current === zoneKey) return;
    lastZoneKeyRef.current = zoneKey;
    fitZoneBounds();
  }, [zoneKey, fitZoneBounds]);

  // Sync depot, Blue Rock box-truck marker, and red/green stop markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const popupToReopen = justClickedClientIdRef.current;
    justClickedClientIdRef.current = null;

    // Depot marker
    L.marker([depot.lat, depot.lng], {
      icon: createDepotIcon(),
      title: depot.name,
    })
      .bindPopup(
        `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;">
          <strong>${escapeHtml(depot.name)}</strong><br/>
          <span style="color:#475569;">${escapeHtml(depot.address)}</span>
        </div>`,
      )
      .addTo(layer);

    // Stop markers (pendientes en rojo, entregados en verde)
    stopsWithCoords.forEach((client, idx) => {
      const visit = visits[`${client.id}_${dateStr}`];
      const status = visit?.status || 'pendiente';
      const isSelected = selectedStop?.id === client.id;
      const qty = visit?.requestedQty ?? client.defaultQty;
      const statusColor =
        status === 'entregado'
          ? '#16A34A'
          : status === 'no_entregado'
            ? '#D97706'
            : status === 'no_necesita'
              ? '#64748B'
              : '#DC2626';

      const wazeUrl = `https://waze.com/ul?ll=${client.lat},${client.lng}&navigate=yes`;
      const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${client.lat},${client.lng}`;

      const marker = L.marker([client.lat, client.lng], {
        icon: createStopIcon(idx + 1, status, isSelected),
        zIndexOffset: isSelected ? 400 : 100,
        title: `${idx + 1}. ${client.name}`,
      });

      marker.on('click', () => {
        if (selectedStop?.id !== client.id) {
          justClickedClientIdRef.current = client.id;
        }
        onSelectRef.current(client.id);
      });

      marker.bindPopup(
        `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;min-width:210px;max-width:250px;">
          <p style="margin:0;font-weight:700;color:#0f172a;font-size:13px;">${idx + 1}. ${escapeHtml(client.name)}</p>
          <p style="margin:3px 0 0;color:#475569;font-size:11px;line-height:1.35;">${escapeHtml(client.address)}, ${escapeHtml(client.colonia)}</p>
          ${
            client.references
              ? `<p style="margin:3px 0 0;color:#64748b;font-size:11px;">${escapeHtml(client.references)}</p>`
              : ''
          }
          <p style="margin:6px 0 0;color:${statusColor};font-weight:700;font-size:11px;">
            ${escapeHtml(statusLabel(status))} · ${qty} ${qty === 1 ? 'garrafón' : 'garrafones'}
          </p>
          <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;">
            <span style="display:block;font-size:10px;font-weight:700;color:#64748b;margin-bottom:5px;">Cómo llegar (coordenadas exactas):</span>
            <div style="display:flex;gap:6px;">
              <a href="${wazeUrl}" target="_blank" rel="noopener noreferrer" style="flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:4px 8px;border-radius:8px;background:#0284c7;color:#ffffff;font-weight:700;font-size:11px;text-decoration:none;white-space:nowrap;">
                Abrir Waze
              </a>
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:4px 8px;border-radius:8px;background:#0f172a;color:#ffffff;font-weight:700;font-size:11px;text-decoration:none;white-space:nowrap;">
                Google Maps
              </a>
            </div>
          </div>
        </div>`,
      );

      marker.addTo(layer);

      if (popupToReopen === client.id) {
        marker.openPopup();
      }
    });

    // Blue Rock Box-Truck GPS marker for the active route
    if (route) {
      const label =
        assignedDriver?.name.split(' ')[0] || assignedTruck?.name || route.name.split('·')[0].trim();
      const truckText = assignedTruck
        ? `${assignedTruck.name} (${assignedTruck.plates})`
        : 'Sin camioneta asignada';
      const driverText = assignedDriver ? assignedDriver.name : 'Sin repartidor asignado';

      L.marker([route.lat, route.lng], {
        icon: createBlueRockTruckIcon(label),
        zIndexOffset: 700,
        title: `Blue Rock: ${route.name}`,
      })
        .bindPopup(
          `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;">
            <strong>${escapeHtml(route.name)}</strong><br/>
            <span style="color:#0284c7;font-weight:600;">${escapeHtml(truckText)}</span><br/>
            <span style="color:#475569;">Chalán: ${escapeHtml(driverText)}</span>
          </div>`,
        )
        .addTo(layer);
    }
  }, [
    depot,
    stopsWithCoords,
    visits,
    dateStr,
    route,
    assignedDriver,
    assignedTruck,
    selectedStop?.id,
  ]);

  // Draw driving route using free OSRM with straight-line fallback
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    if (!routeLayer) return;

    if (!showRouteLine || !selectedStop) {
      routeLayer.clearLayers();
      lastRouteKeyRef.current = null;
      onMetricsRef.current?.(null);
      return;
    }

    const origin = route?.isSharingLocation
      ? {lat: route.lat, lng: route.lng}
      : {lat: depot.lat, lng: depot.lng};

    const routeKey = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}->${selectedStop.lat.toFixed(5)},${selectedStop.lng.toFixed(5)}`;
    if (lastRouteKeyRef.current === routeKey) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const drawStraightFallback = () => {
      if (cancelled) return;
      routeLayer.clearLayers();
      L.polyline(
        [
          [origin.lat, origin.lng],
          [selectedStop.lat, selectedStop.lng],
        ],
        {
          color: '#0284C7',
          weight: 4,
          opacity: 0.75,
          dashArray: '8 8',
        },
      ).addTo(routeLayer);
      onMetricsRef.current?.(null);
    };

    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${selectedStop.lng},${selectedStop.lat}?overview=full&geometries=geojson`;

    fetch(url, {signal: controller.signal})
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('OSRM error'))))
      .then(
        (data: {
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: {coordinates?: Array<[number, number]>};
          }>;
        }) => {
          if (cancelled) return;
          const osrmRoute = data.routes?.[0];
          const coords = osrmRoute?.geometry?.coordinates;
          if (!osrmRoute || !coords || coords.length === 0) {
            drawStraightFallback();
            return;
          }
          lastRouteKeyRef.current = routeKey;
          routeLayer.clearLayers();
          const latLngs: Array<[number, number]> = coords.map(([lng, lat]) => [lat, lng]);
          L.polyline(latLngs, {
            color: '#0284C7',
            weight: 5,
            opacity: 0.9,
          }).addTo(routeLayer);

          const meters = Math.round(osrmRoute.distance ?? 0);
          const seconds = Math.round(osrmRoute.duration ?? 0);
          const distanceText =
            meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
          const mins = Math.max(1, Math.round(seconds / 60));
          onMetricsRef.current?.({distanceText, durationText: `${mins} min`});
        },
      )
      .catch(() => {
        if (!cancelled) {
          lastRouteKeyRef.current = routeKey;
          drawStraightFallback();
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [showRouteLine, selectedStop, route?.isSharingLocation, route?.lat, route?.lng, depot.lat, depot.lng]);

  const pendingPinsCount = stopsWithCoords.filter((c) => {
    const st = visits[`${c.id}_${dateStr}`]?.status;
    return !st || st === 'pendiente';
  }).length;
  const deliveredPinsCount = stopsWithCoords.filter(
    (c) => visits[`${c.id}_${dateStr}`]?.status === 'entregado',
  ).length;

  return (
    <div className="space-y-2">
      <div className="relative">
        <div
          ref={containerRef}
          className={`${heightClass} isolate w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100`}
        />
        <button
          type="button"
          onClick={fitZoneBounds}
          className="absolute right-3 top-3 z-[400] min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-sm hover:bg-white whitespace-nowrap"
        >
          <Maximize2 className="h-3.5 w-3.5 text-sky-700" />
          Ver toda la zona
        </button>
      </div>

      {/* Leyenda simple de un vistazo (sin píldoras) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
            Pendientes ({pendingPinsCount})
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
            Entregados ({deliveredPinsCount})
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Toca cualquier pin para abrir &ldquo;Cómo llegar&rdquo; en Waze o Maps
        </span>
      </div>
    </div>
  );
};
