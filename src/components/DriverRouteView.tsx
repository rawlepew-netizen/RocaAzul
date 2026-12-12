import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Navigation,
  Radio,
  RotateCcw,
  Truck as TruckIcon,
  XCircle,
} from 'lucide-react';
import type {
  Client,
  DeliveryRoute,
  DepotInfo,
  Driver,
  PaymentMethod,
  ShiftFilter,
  Truck,
  Visit,
} from '../types.ts';
import {
  buildTrackingUrl,
  buildWhatsAppUrl,
  formatMXN,
  formatTime,
  formatTodayLong,
  getTodayDateStr,
  getTodayIsoWeekday,
  shiftLabel,
  statusLabel,
} from '../utils/format.ts';
import {DeliveryModal} from './DeliveryModal.tsx';
import {RouteMap} from './RouteMap.tsx';

interface DriverRouteViewProps {
  depot: DepotInfo;
  routes: DeliveryRoute[];
  trucks: Truck[];
  drivers: Driver[];
  clients: Client[];
  visits: Record<string, Visit>;
  isDriverView?: boolean;
  onRecordVisit: (
    clientId: string,
    payload: {
      status: 'entregado' | 'no_entregado' | 'pendiente';
      garrafonesDelivered: number;
      garrafonesReturned: number;
      amountCharged: number;
      amountPaid: number;
      paymentMethod: PaymentMethod;
      note: string;
    },
  ) => Promise<void>;
  onReorderStops: (orderedIds: string[]) => Promise<void>;
  onUpdateRouteLocation: (
    routeId: string,
    payload: {isSharingLocation?: boolean; lat?: number; lng?: number},
  ) => Promise<void>;
  onEditClient: (client: Client) => void;
}

export const DriverRouteView: React.FC<DriverRouteViewProps> = ({
  depot,
  routes,
  trucks,
  drivers,
  clients,
  visits,
  isDriverView = false,
  onRecordVisit,
  onReorderStops,
  onUpdateRouteLocation,
  onEditClient,
}) => {
  const [selectedRouteId, setSelectedRouteId] = useState(routes[0]?.id || '');
  const [shiftFilter, setShiftFilter] = useState<ShiftFilter>('all');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<{
    distanceText: string;
    durationText: string;
  } | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    client: Client | null;
    mode: 'deliver' | 'failed';
  }>({open: false, client: null, mode: 'deliver'});
  const [simulatingStep, setSimulatingStep] = useState(false);

  const todayDay = getTodayIsoWeekday();
  const dateStr = getTodayDateStr();

  const activeRoute = useMemo(() => {
    return routes.find((r) => r.id === selectedRouteId) || routes[0];
  }, [routes, selectedRouteId]);

  const assignedDriver = useMemo(() => {
    if (!activeRoute?.assignedDriverId) return undefined;
    return drivers.find((d) => d.id === activeRoute.assignedDriverId);
  }, [activeRoute?.assignedDriverId, drivers]);

  const assignedTruck = useMemo(() => {
    if (!activeRoute?.assignedTruckId) return undefined;
    return trucks.find((t) => t.id === activeRoute.assignedTruckId);
  }, [activeRoute?.assignedTruckId, trucks]);

  const todayStops = useMemo(() => {
    if (!activeRoute) return [];
    return clients
      .filter((c) => {
        if (c.routeId !== activeRoute.id) return false;
        const visit = visits[`${c.id}_${dateStr}`];
        const scheduledOrRequested = c.days.includes(todayDay) || Boolean(visit?.requestedByClient);
        if (!scheduledOrRequested) return false;
        if (shiftFilter !== 'all' && c.shift !== shiftFilter) return false;
        return true;
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }, [clients, activeRoute, todayDay, shiftFilter, visits, dateStr]);

  const activeStop = useMemo(() => {
    if (selectedClientId) {
      const explicit = todayStops.find((c) => c.id === selectedClientId);
      if (explicit) return explicit;
    }
    return (
      todayStops.find((c) => {
        const v = visits[`${c.id}_${dateStr}`];
        return !v || v.status === 'pendiente';
      }) ||
      todayStops[0] ||
      null
    );
  }, [todayStops, selectedClientId, visits, dateStr]);

  const completedCount = todayStops.filter(
    (c) => visits[`${c.id}_${dateStr}`]?.status === 'entregado',
  ).length;
  const skippedCount = todayStops.filter((c) => {
    const st = visits[`${c.id}_${dateStr}`]?.status;
    return st === 'no_entregado' || st === 'no_necesita';
  }).length;
  const pendingCount = todayStops.length - completedCount - skippedCount;

  // Watch real GPS if active route has live location enabled
  useEffect(() => {
    if (!activeRoute?.isSharingLocation || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        void onUpdateRouteLocation(activeRoute.id, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        // Ignore silent GPS permission issues in desktop preview
      },
      {enableHighAccuracy: true, maximumAge: 10000},
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeRoute?.id, activeRoute?.isSharingLocation, onUpdateRouteLocation]);

  const handleMoveStop = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= todayStops.length) return;
    const next = [...todayStops];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await onReorderStops(next.map((c) => c.id));
  };

  const handleSimulateTruckMove = async () => {
    if (!activeRoute || !activeStop) return;
    setSimulatingStep(true);
    try {
      const nextLat = activeRoute.lat + (activeStop.lat - activeRoute.lat) * 0.45;
      const nextLng = activeRoute.lng + (activeStop.lng - activeRoute.lng) * 0.45;
      await onUpdateRouteLocation(activeRoute.id, {
        isSharingLocation: true,
        lat: nextLat,
        lng: nextLng,
      });
    } finally {
      setSimulatingStep(false);
    }
  };

  if (!activeRoute) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center max-w-lg mx-auto my-6">
        <TruckIcon className="h-9 w-9 text-sky-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900">
          {isDriverView
            ? 'Tu patrón todavía no te asigna una ruta hoy'
            : 'Todavía no tienes rutas creadas'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          {isDriverView
            ? 'Pídele al dueño que te asigne en una ruta y camioneta desde su panel. En cuanto la guarde, aquí te aparecerá automático.'
            : 'Ve a Corte y Caja para crear tu ruta y asignarle camioneta y chalán.'}
        </p>
      </div>
    );
  }

  const activeVisit = activeStop ? visits[`${activeStop.id}_${dateStr}`] : undefined;

  return (
    <div className="space-y-6">
      {/* Encabezado operativo de ruta */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-sky-700 capitalize">
            {formatTodayLong()} · {completedCount} de {todayStops.length} entregas listas
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {activeRoute.name}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Camioneta:{' '}
            <strong className="text-slate-700">
              {assignedTruck
                ? `${assignedTruck.name} (${assignedTruck.plates})`
                : 'Sin camioneta asignada'}
            </strong>{' '}
            · Chalán:{' '}
            <strong className="text-slate-700">
              {assignedDriver ? assignedDriver.name : 'Sin repartidor asignado'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de ruta (visible cuando hay 2 o más rutas visibles para el usuario) */}
          {routes.length > 1 && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {routes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(r.id);
                    setSelectedClientId(null);
                  }}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeRoute.id === r.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r.name.split('·')[0].trim()}
                </button>
              ))}
            </div>
          )}

          {/* Filtro por turno */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            {(['all', 'manana', 'tarde'] as const).map((shift) => (
              <button
                key={shift}
                type="button"
                onClick={() => setShiftFilter(shift)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  shiftFilter === shift
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {shiftLabel(shift)}
              </button>
            ))}
          </div>

          {/* Compartir ubicación en vivo */}
          <button
            type="button"
            onClick={() =>
              void onUpdateRouteLocation(activeRoute.id, {
                isSharingLocation: !activeRoute.isSharingLocation,
              })
            }
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeRoute.isSharingLocation
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Radio className="h-4 w-4" />
            {activeRoute.isSharingLocation ? 'Ubicación en vivo: ON' : 'Compartir ubicación'}
          </button>
        </div>
      </div>

      {/* Layout 2 columnas: Mapa + Siguiente parada / Lista */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Mapa */}
        <div className="lg:col-span-7 space-y-4">
          <RouteMap
            depot={depot}
            stops={todayStops}
            visits={visits}
            dateStr={dateStr}
            route={activeRoute}
            assignedDriver={assignedDriver}
            assignedTruck={assignedTruck}
            selectedClientId={activeStop?.id || null}
            onSelectClient={(id) => setSelectedClientId(id)}
            onRouteMetrics={setRouteMetrics}
          />

          {/* Barra rápida de ubicación / avance */}
          {activeStop && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-600">
                <TruckIcon className="h-4 w-4 text-sky-600 shrink-0" />
                <span>
                  {assignedTruck ? `${assignedTruck.name} (${assignedTruck.plates})` : activeRoute.name}
                  {routeMetrics && (
                    <span className="font-mono font-semibold text-slate-900">
                      {' '}
                      · {routeMetrics.distanceText} ({routeMetrics.durationText}) a la parada activa
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                disabled={simulatingStep}
                onClick={handleSimulateTruckMove}
                className="min-h-[38px] rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
              >
                {simulatingStep ? 'Moviendo…' : 'Simular avance hacia parada'}
              </button>
            </div>
          )}
        </div>

        {/* Columna Tarjeta Activa + Paradas */}
        <div className="lg:col-span-5 space-y-4">
          {/* Parada seleccionada / siguiente */}
          {activeStop ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Parada #{todayStops.findIndex((c) => c.id === activeStop.id) + 1} ·{' '}
                    {shiftLabel(activeStop.shift)} ·{' '}
                    <span
                      className={`font-semibold ${
                        activeVisit?.status === 'entregado'
                          ? 'text-emerald-700'
                          : activeVisit?.status === 'no_entregado'
                            ? 'text-amber-700'
                            : activeVisit?.status === 'no_necesita'
                              ? 'text-slate-600'
                              : 'text-red-600'
                      }`}
                    >
                      {statusLabel(activeVisit?.status || 'pendiente')}
                    </span>
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">{activeStop.name}</h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {activeStop.address}, {activeStop.colonia}
                  </p>
                  {activeStop.references && (
                    <p className="mt-1.5 text-xs text-slate-500">{activeStop.references}</p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <span className="block font-mono text-2xl font-bold tabular-nums text-sky-700">
                    {activeVisit?.requestedQty ?? activeStop.defaultQty}
                  </span>
                  <span className="text-[11px] text-slate-500">garrafones</span>
                </div>
              </div>

              {activeVisit?.requestedByClient && (
                <p className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-900">
                  El cliente pidió {activeVisit.requestedQty ?? activeStop.defaultQty} garrafones desde su enlace hoy.
                </p>
              )}

              {(activeStop.creditBalance > 0 || activeStop.borrowedGarrafones > 0) && (
                <p className="mt-2 text-xs font-medium text-amber-700 font-mono tabular-nums">
                  {activeStop.creditBalance > 0
                    ? `Saldo fiado previo: ${formatMXN(activeStop.creditBalance)}`
                    : ''}
                  {activeStop.creditBalance > 0 && activeStop.borrowedGarrafones > 0 ? ' · ' : ''}
                  {activeStop.borrowedGarrafones > 0
                    ? `Envases prestados: ${activeStop.borrowedGarrafones}`
                    : ''}
                </p>
              )}

              {/* Botones de acción directa */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalState({open: true, client: activeStop, mode: 'deliver'})}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Entregar
                </button>
                <button
                  type="button"
                  onClick={() => setModalState({open: true, client: activeStop, mode: 'failed'})}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <XCircle className="h-4 w-4 text-red-600" />
                  No se entregó
                </button>
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-500 mb-2">
                  Cómo llegar con coordenadas exactas
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <a
                    href={`https://waze.com/ul?ll=${activeStop.lat},${activeStop.lng}&navigate=yes`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Cómo llegar · Waze
                  </a>

                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${activeStop.lat},${activeStop.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Google Maps
                  </a>

                  {activeStop.phone ? (
                    <a
                      href={buildWhatsAppUrl(
                        activeStop.phone,
                        `¡Qué onda! Somos de Blue Rock. Ahorita en unos 10 minutos pasamos por tu domicilio con tus garrafones. Puedes ver dónde vamos aquí: ${buildTrackingUrl(activeStop.trackingCode)}`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Avisar (10 min)
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onEditClient(activeStop)}
                      className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 whitespace-nowrap"
                    >
                      Agregar WhatsApp
                    </button>
                  )}
                </div>
              </div>

              {activeVisit && activeVisit.status !== 'pendiente' && (
                <button
                  type="button"
                  onClick={() =>
                    void onRecordVisit(activeStop.id, {
                      status: 'pendiente',
                      garrafonesDelivered: 0,
                      garrafonesReturned: 0,
                      amountCharged: 0,
                      amountPaid: 0,
                      paymentMethod: 'efectivo',
                      note: '',
                    })
                  }
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Volver a pendiente
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No hay paradas en este turno hoy
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cambia el filtro de turno o agrega un cliente nuevo a esta ruta.
              </p>
            </div>
          )}

          {/* Lista ordenada de paradas */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Orden de paradas</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {pendingCount} pendientes
              </span>
            </div>

            {todayStops.length === 0 ? (
              <p className="p-5 text-center text-xs text-slate-500">Sin clientes programados.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {todayStops.map((stop, idx) => {
                  const visit = visits[`${stop.id}_${dateStr}`];
                  const st = visit?.status || 'pendiente';
                  const isActive = activeStop?.id === stop.id;
                  return (
                    <li
                      key={stop.id}
                      className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                        isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedClientId(stop.id)}
                        className="flex flex-1 items-center gap-3 text-left min-w-0"
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-white ${
                            st === 'entregado'
                              ? 'bg-emerald-600'
                              : st === 'no_entregado'
                                ? 'bg-amber-500'
                                : st === 'no_necesita'
                                  ? 'bg-slate-400'
                                  : isActive
                                    ? 'bg-red-600 ring-2 ring-amber-400 ring-offset-1'
                                    : 'bg-red-600'
                          }`}
                        >
                          {st === 'entregado' ? '✓' : st === 'no_entregado' ? '!' : idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              st === 'entregado'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900'
                            }`}
                          >
                            {stop.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {stop.colonia} · {shiftLabel(stop.shift)}
                            {visit?.status === 'entregado'
                              ? ` · ${visit.garrafonesDelivered} garr. · ${formatTime(visit.updatedAt)}`
                              : visit?.status === 'no_necesita'
                                ? ' · Hoy no ocupa'
                                : ` · ${visit?.requestedQty ?? stop.defaultQty} garr.`}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleMoveStop(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Subir parada"
                          className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMoveStop(idx, 1)}
                          disabled={idx === todayStops.length - 1}
                          aria-label="Bajar parada"
                          className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-25"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {!stop.hasLocation && (
                          <MapPin className="h-3.5 w-3.5 text-amber-600 ml-1" />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      <DeliveryModal
        open={modalState.open}
        client={modalState.client}
        existingVisit={
          modalState.client ? visits[`${modalState.client.id}_${dateStr}`] : undefined
        }
        initialMode={modalState.mode}
        onClose={() => setModalState((s) => ({...s, open: false}))}
        onSave={async (payload) => {
          if (!modalState.client) return;
          await onRecordVisit(modalState.client.id, payload);
        }}
      />
    </div>
  );
};
