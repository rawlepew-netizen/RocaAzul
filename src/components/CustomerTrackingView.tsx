import React, {useCallback, useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import {CheckCircle2, Minus, Plus, Search, Truck, XCircle} from 'lucide-react';
import type {TrackingResponse} from '../types.ts';
import {apiUrl} from '../utils/api.ts';
import {formatMXN, formatTime, shiftLabel} from '../utils/format.ts';
import {createBlueRockTruckIcon, createClientPinIcon} from './mapIcons.ts';

interface CustomerLiveMapProps {
  clientLat: number;
  clientLng: number;
  clientAddress: string;
  showDriverPin: boolean;
  driverLat: number | null;
  driverLng: number | null;
  driverName: string;
}

const CustomerLiveMap: React.FC<CustomerLiveMapProps> = ({
  clientLat,
  clientLng,
  clientAddress,
  showDriverPin,
  driverLat,
  driverLng,
  driverName,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [clientLat, clientLng],
      zoom: 14,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    L.marker([clientLat, clientLng], {
      icon: createClientPinIcon(),
      title: clientAddress,
    }).addTo(layer);

    if (showDriverPin && driverLat !== null && driverLng !== null) {
      L.marker([driverLat, driverLng], {
        icon: createBlueRockTruckIcon('Blue Rock en camino'),
        zIndexOffset: 600,
        title: `Camioneta Blue Rock · ${driverName}`,
      }).addTo(layer);

      const bounds = L.latLngBounds([
        [clientLat, clientLng],
        [driverLat, driverLng],
      ]);
      map.fitBounds(bounds, {padding: [48, 48], maxZoom: 15});
    } else {
      map.setView([clientLat, clientLng], 14);
    }
  }, [clientLat, clientLng, clientAddress, showDriverPin, driverLat, driverLng, driverName]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] lg:h-[440px] isolate w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
    />
  );
};

interface CustomerTrackingViewProps {
  initialCode?: string;
  availableCodes: Array<{code: string; name: string}>;
  syncVersion: number;
}

export const CustomerTrackingView: React.FC<CustomerTrackingViewProps> = ({
  initialCode,
  availableCodes,
  syncVersion,
}) => {
  const defaultCode = initialCode || availableCodes[0]?.code || 'BR-102';
  const [codeInput, setCodeInput] = useState(defaultCode);
  const [activeCode, setActiveCode] = useState(defaultCode);
  const [data, setData] = useState<TrackingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderQty, setOrderQty] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTracking = useCallback(async (code: string) => {
    if (!code) return;
    setError(null);
    try {
      const res = await fetch(apiUrl(`/api/tracking/${encodeURIComponent(code)}`));
      const payload = (await res.json()) as TrackingResponse & {error?: string};
      if (!res.ok) {
        setError(payload.error || 'No pudimos encontrar tu código.');
        setData(null);
        return;
      }
      setData(payload);
      setOrderQty(payload.visit?.requestedQty ?? payload.client.defaultQty);
    } catch {
      setError('No hay conexión ahorita para consultar tu entrega.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTracking(activeCode);
  }, [activeCode, syncVersion, loadTracking]);

  const handleAction = async (action: 'pedir' | 'no_necesita') => {
    if (!data) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(
        apiUrl(`/api/tracking/${encodeURIComponent(data.client.trackingCode)}/action`),
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({action, qty: orderQty}),
        },
      );
      const payload = (await res.json()) as TrackingResponse & {error?: string};
      if (!res.ok) {
        setError(payload.error || 'No se pudo enviar tu aviso.');
        return;
      }
      setData(payload);
      setFeedback(
        action === 'pedir'
          ? `¡Listo! Ya le avisamos al repartidor que ocupas ${orderQty} garrafones hoy.`
          : '¡Enterado! Avisamos que hoy no ocupas garrafones, nos vemos la siguiente vuelta.',
      );
    } catch {
      setError('No se pudo enviar el aviso, intenta otra vez.');
    } finally {
      setSubmitting(false);
    }
  };

  const visitStatus = data?.visit?.status || 'pendiente';

  const statusHeadline = (() => {
    if (!data) return '';
    if (visitStatus === 'entregado') return '¡Ya quedó entregado hoy!';
    if (visitStatus === 'no_necesita') return 'Hoy avisaste que no ocupas garrafones';
    if (visitStatus === 'no_entregado') return 'Pasamos y no pudimos entregar';
    if (!data.scheduledToday) return 'Hoy no te toca ruta programada';
    if (data.stopsAhead === 0) return '¡Ahorita vamos para tu domicilio! Siguiente parada';
    if (data.stopsAhead <= 3) return `¡Ya mero! Faltan ${data.stopsAhead} paradas para llegar`;
    return `En ruta de hoy · Faltan ${data.stopsAhead} paradas`;
  })();

  return (
    <div className="space-y-6">
      {/* Banner limpio con imagen Blue Rock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[290px] bg-slate-900">
          <img
            src="/assets/aistudio/images_773a4653.jpeg"
            alt="Reparto Blue Rock en Guadalajara"
            className="h-full w-full object-cover"
          />
        </div>

        <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs font-medium text-sky-700">
              {data?.tenant?.businessName || 'Blue Rock'} · Portal de seguimiento Guadalajara
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              ¡Pide tus garrafones Blue Rock en un toque!
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Checa en tiempo real cuántas paradas faltan para que pase la camioneta o pide hoy mismo sin instalar nada.
            </p>
          </div>

          {/* Buscador / selector rápido de código de enlace */}
          <div className="space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveCode(codeInput.trim().toUpperCase());
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Tu código de cliente (ej. BR-102)"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3 py-2.5 font-mono text-sm text-slate-900 uppercase focus:border-sky-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
              >
                Ver mi ruta
              </button>
            </form>

            {availableCodes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span>Probar enlace de:</span>
                {availableCodes.slice(0, 5).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setCodeInput(item.code);
                      setActiveCode(item.code);
                    }}
                    className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      activeCode.toUpperCase() === item.code.toUpperCase()
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {item.code}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Buscando tu ruta en tiempo real…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm font-medium text-red-700">
          {error}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mapa de seguimiento privado del cliente */}
          <div className="lg:col-span-7 space-y-3">
            <CustomerLiveMap
              clientLat={data.client.lat}
              clientLng={data.client.lng}
              clientAddress={data.client.address}
              showDriverPin={data.showDriverPin}
              driverLat={data.driver.lat}
              driverLng={data.driver.lng}
              driverName={data.driver.name}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
              <span>
                Repartidor asignado: <strong className="text-slate-800">{data.driver.name}</strong> ·{' '}
                {data.driver.vehicle}
              </span>
              {data.showDriverPin ? (
                <span className="text-emerald-700 font-medium">
                  Camioneta visible en vivo (actualizado {formatTime(data.driver.updatedAt)})
                </span>
              ) : (
                <span>
                  La camioneta aparece en el mapa cuando falten 4 paradas o menos para llegar a tu domicilio.
                </span>
              )}
            </div>
          </div>

          {/* Tarjeta de estado + Pedir en 2 toques */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-sky-700">
                  {data.client.trackingCode} · Turno {shiftLabel(data.client.shift)}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{statusHeadline}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {data.client.name} · {data.client.address}, {data.client.colonia}
                </p>
              </div>

              {feedback && (
                <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  {feedback}
                </p>
              )}

              {/* Control de pedido rápido */}
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    ¿Cuántos garrafones ocupas hoy?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOrderQty((q) => Math.max(1, q - 1))}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center font-mono text-lg font-bold tabular-nums text-slate-900">
                      {orderQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOrderQty((q) => Math.min(20, q + 1))}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAction('pedir')}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Pedir ahorita
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAction('no_necesita')}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4 text-slate-500" />
                    Hoy no ocupo
                  </button>
                </div>
              </div>

              {/* Resumen transparente */}
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-center">
                <div>
                  <span className="block text-[11px] text-slate-500">Precio c/garrafón</span>
                  <span className="font-mono text-base font-bold tabular-nums text-slate-900">
                    {formatMXN(data.client.pricePerGarrafon)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Envases prestados</span>
                  <span className="font-mono text-base font-bold tabular-nums text-slate-900">
                    {data.client.borrowedGarrafones}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Saldo pendiente</span>
                  <span
                    className={`font-mono text-base font-bold tabular-nums ${
                      data.client.creditBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMXN(data.client.creditBalance)}
                  </span>
                </div>
              </div>

              {data.visit?.status === 'entregado' && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2.5">
                  <Truck className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    Última entrega hoy a las {formatTime(data.visit.updatedAt)}:{' '}
                    {data.visit.garrafonesDelivered} garrafones (
                    {formatMXN(data.visit.amountPaid)} {data.visit.paymentMethod}).
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
