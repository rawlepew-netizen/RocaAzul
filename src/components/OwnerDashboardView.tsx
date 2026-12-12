import React, {useState} from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  MessageCircle,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  ShieldAlert,
  Trash2,
  Truck as TruckIcon,
  Unlock,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AppStateSnapshot,
  Client,
  DeliveryRoute,
  Driver,
  Truck,
  Visit,
} from '../types.ts';
import {
  buildWhatsAppUrl,
  formatMXN,
  formatTime,
  formatTodayLong,
  getTodayDateStr,
  statusLabel,
} from '../utils/format.ts';

interface OwnerDashboardViewProps {
  tenant: NonNullable<AppStateSnapshot['tenant']>;
  routes: DeliveryRoute[];
  trucks: Truck[];
  drivers: Driver[];
  clients: Client[];
  visits: Record<string, Visit>;
  onAbonar: (clientId: string, amount: number) => Promise<void>;
  onCreateRoute: (name: string) => Promise<void>;
  onUpdateRoute: (
    routeId: string,
    payload: {name?: string; assignedDriverId?: string | null; assignedTruckId?: string | null},
  ) => Promise<void>;
  onCreateTruck: (payload: {name: string; plates: string}) => Promise<void>;
  onToggleTruckActive: (truckId: string, isActive: boolean) => Promise<void>;
  onCreateDriver: (payload: {
    name: string;
    phone: string;
  }) => Promise<{driver: Driver; accessCode: string}>;
  onToggleDriverActive: (driverId: string, isActive: boolean) => Promise<void>;
  onRotateDriverCode: (driverId: string) => Promise<{driver: Driver; accessCode: string}>;
  onResetDemoData: () => Promise<void>;
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  tenant,
  routes,
  trucks,
  drivers,
  clients,
  visits,
  onAbonar,
  onCreateRoute,
  onUpdateRoute,
  onCreateTruck,
  onToggleTruckActive,
  onCreateDriver,
  onToggleDriverActive,
  onRotateDriverCode,
  onResetDemoData,
}) => {
  const [issuedCode, setIssuedCode] = useState<{
    driverId: string;
    driverName: string;
    phone: string;
    code: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [showNewRoute, setShowNewRoute] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');

  const [showNewTruck, setShowNewTruck] = useState(false);
  const [newTruckName, setNewTruckName] = useState('');
  const [newTruckPlates, setNewTruckPlates] = useState('');

  const [showNewDriver, setShowNewDriver] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('');

  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dateStr = getTodayDateStr();
  const todayVisits = Object.values(visits).filter((v) => v.dateStr === dateStr);
  const deliveredVisits = todayVisits.filter((v) => v.status === 'entregado');

  const totalGarrafonesSold = deliveredVisits.reduce((s, v) => s + v.garrafonesDelivered, 0);
  const totalReturned = deliveredVisits.reduce((s, v) => s + v.garrafonesReturned, 0);
  const totalPaidToday = deliveredVisits.reduce((s, v) => s + v.amountPaid, 0);
  const totalCash = deliveredVisits
    .filter((v) => v.paymentMethod === 'efectivo')
    .reduce((s, v) => s + v.amountPaid, 0);
  const totalTransfer = deliveredVisits
    .filter((v) => v.paymentMethod === 'transferencia')
    .reduce((s, v) => s + v.amountPaid, 0);

  const totalDebtAllClients = clients.reduce((s, c) => s + c.creditBalance, 0);
  const totalBorrowedJugs = clients.reduce((s, c) => s + c.borrowedGarrafones, 0);
  const debtors = clients
    .filter((c) => c.creditBalance > 0)
    .sort((a, b) => b.creditBalance - a.creditBalance);

  const activeDrivers = drivers.filter((d) => d.isActive);
  const activeTrucks = trucks.filter((t) => t.isActive);
  const canAddMoreRoutes = routes.length < tenant.maxRoutes;

  const driverLoginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?biz=${encodeURIComponent(tenant.username)}`
      : '';

  const handleDownloadCsv = () => {
    const header = [
      'Fecha',
      'Hora',
      'Ruta',
      'Cliente',
      'Colonia',
      'Repartidor',
      'Camioneta',
      'Estado',
      'Garrafones',
      'Envases devueltos',
      'Cargo MXN',
      'Pagado MXN',
      'Metodo',
      'Nota',
    ];
    const rows = todayVisits.map((v) => {
      const cli = clients.find((c) => c.id === v.clientId);
      const rte = routes.find((r) => r.id === v.routeId);
      const drv = drivers.find((d) => d.id === v.driverId);
      const trk = trucks.find((t) => t.id === v.truckId);
      return [
        v.dateStr,
        formatTime(v.updatedAt),
        `"${(rte?.name || '').replace(/"/g, '""')}"`,
        `"${(cli?.name || '').replace(/"/g, '""')}"`,
        `"${(cli?.colonia || '').replace(/"/g, '""')}"`,
        `"${(drv?.name || '').replace(/"/g, '""')}"`,
        `"${(trk?.name || '').replace(/"/g, '""')}"`,
        statusLabel(v.status),
        String(v.garrafonesDelivered),
        String(v.garrafonesReturned),
        String(v.amountCharged),
        String(v.amountPaid),
        v.paymentMethod,
        `"${(v.note || '').replace(/"/g, '""')}"`,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `corte-${tenant.username}-${dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateRouteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newRouteName.trim()) {
      setErrorMsg('Pon el nombre de la ruta (ej. Ruta 2 · Norte).');
      return;
    }
    setBusyId('new-route');
    try {
      await onCreateRoute(newRouteName.trim());
      setNewRouteName('');
      setShowNewRoute(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear la ruta.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTruckSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newTruckName.trim()) {
      setErrorMsg('Pon el nombre o número de la camioneta.');
      return;
    }
    setBusyId('new-truck');
    try {
      await onCreateTruck({
        name: newTruckName.trim(),
        plates: newTruckPlates.trim() || 'Sin placas',
      });
      setNewTruckName('');
      setNewTruckPlates('');
      setShowNewTruck(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo agregar la camioneta.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRotateCode = async (drv: Driver) => {
    setErrorMsg(null);
    setBusyId(drv.id);
    try {
      const res = await onRotateDriverCode(drv.id);
      setIssuedCode({
        driverId: drv.id,
        driverName: res.driver.name,
        phone: res.driver.phone,
        code: res.accessCode,
      });
      setCopiedCode(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar el código.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDriver = async (drv: Driver) => {
    setErrorMsg(null);
    setBusyId(drv.id);
    try {
      await onToggleDriverActive(drv.id, !drv.isActive);
      if (issuedCode?.driverId === drv.id && drv.isActive) {
        setIssuedCode(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newDriverName.trim()) {
      setErrorMsg('Pon el nombre del chalán / repartidor.');
      return;
    }
    setBusyId('new-driver');
    try {
      const res = await onCreateDriver({
        name: newDriverName.trim(),
        phone: newDriverPhone.trim(),
      });
      setIssuedCode({
        driverId: res.driver.id,
        driverName: res.driver.name,
        phone: res.driver.phone,
        code: res.accessCode,
      });
      setNewDriverName('');
      setNewDriverPhone('');
      setShowNewDriver(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo agregar al repartidor.');
    } finally {
      setBusyId(null);
    }
  };

  const hasDemoClients = clients.some((c) => /^cli-[1-7]$/.test(c.id));
  const demoDaysLeft =
    tenant.planType === 'demo' && tenant.expiresAt !== null
      ? Math.max(0, Math.ceil((tenant.expiresAt - Date.now()) / 86_400_000))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-sky-700 capitalize">
            {tenant.businessName} · Plan autorizado: {routes.length} de {tenant.maxRoutes}{' '}
            {tenant.maxRoutes === 1 ? 'ruta' : 'rutas'}
            {demoDaysLeft !== null ? ` · Demo (${demoDaysLeft} días restantes)` : ''} ·{' '}
            {formatTodayLong()}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Corte, rutas y equipo
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDemoClients && (
            <button
              type="button"
              onClick={() => setConfirmResetDemo((v) => !v)}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Limpiar clientes de ejemplo
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Descargar corte CSV
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {errorMsg}
        </div>
      )}

      {confirmResetDemo && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>¿Borrar los 7 clientes de ejemplo?</strong> Tus clientes reales que hayas agregado se quedan intactos.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmResetDemo(false)}
              className="min-h-[38px] rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 border border-amber-200"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                await onResetDemoData();
                setConfirmResetDemo(false);
              }}
              className="min-h-[38px] rounded-xl bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Sí, limpiar ejemplo
            </button>
          </div>
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Garrafones vendidos hoy</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
            {totalGarrafonesSold}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {deliveredVisits.length} entregas completadas
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Envases recuperados hoy</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
            {totalReturned}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {totalBorrowedJugs} prestados en calle
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Lana cobrada hoy</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-700">
            {formatMXN(totalPaidToday)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Efectivo {formatMXN(totalCash)} · Transfer {formatMXN(totalTransfer)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total fiado por cobrar</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-amber-700">
            {formatMXN(totalDebtAllClients)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {debtors.length} clientes con saldo
          </p>
        </div>
      </div>

      {/* Asignación de hoy: qué chalán y qué camioneta hace cada ruta */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <RouteIcon className="h-4 w-4 text-sky-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Rutas autorizadas ({routes.length} de {tenant.maxRoutes}) y asignación de hoy
              </h2>
              <p className="text-xs text-slate-500">
                Pon cualquier camioneta y cualquier chalán en la ruta que necesites hoy; al entrar el chalán verá automático su ruta asignada.
              </p>
            </div>
          </div>

          {canAddMoreRoutes ? (
            <button
              type="button"
              onClick={() => setShowNewRoute((v) => !v)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar ruta
            </button>
          ) : (
            <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
              Límite alcanzado ({tenant.maxRoutes}/{tenant.maxRoutes}). Pídele más rutas al administrador.
            </span>
          )}
        </div>

        {showNewRoute && (
          <form
            onSubmit={handleCreateRouteSubmit}
            className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-end gap-3"
          >
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre de la nueva ruta
              </label>
              <input
                type="text"
                value={newRouteName}
                onChange={(e) => setNewRouteName(e.target.value)}
                placeholder="Ej. Ruta 2 · Providencia y Zapopan"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'new-route'}
              className="min-h-[40px] rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
            >
              Crear ruta
            </button>
          </form>
        )}

        <ul className="divide-y divide-slate-100">
          {routes.map((route) => {
            const routeClientsCount = clients.filter((c) => c.routeId === route.id).length;
            const routeDelivered = deliveredVisits.filter((v) => v.routeId === route.id);
            const routeJugs = routeDelivered.reduce((s, v) => s + v.garrafonesDelivered, 0);
            const routeCash = routeDelivered.reduce((s, v) => s + v.amountPaid, 0);

            return (
              <li key={route.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    {route.name}{' '}
                    <span
                      className={`ml-1.5 text-xs font-semibold ${
                        route.isSharingLocation ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      · {route.isSharingLocation ? 'GPS activo' : 'GPS apagado'}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {routeClientsCount} clientes · Hoy: {routeJugs} garrafones · {formatMXN(routeCash)}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:w-[440px] shrink-0">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Chalán asignado
                    </label>
                    <select
                      value={route.assignedDriverId || ''}
                      disabled={busyId === `assign-drv-${route.id}`}
                      onChange={async (e) => {
                        setErrorMsg(null);
                        setBusyId(`assign-drv-${route.id}`);
                        try {
                          await onUpdateRoute(route.id, {
                            assignedDriverId: e.target.value || null,
                          });
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'No se pudo asignar el chalán.',
                          );
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
                    >
                      <option value="">Sin chalán asignado</option>
                      {activeDrivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Camioneta asignada
                    </label>
                    <select
                      value={route.assignedTruckId || ''}
                      disabled={busyId === `assign-trk-${route.id}`}
                      onChange={async (e) => {
                        setErrorMsg(null);
                        setBusyId(`assign-trk-${route.id}`);
                        try {
                          await onUpdateRoute(route.id, {
                            assignedTruckId: e.target.value || null,
                          });
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error
                              ? err.message
                              : 'No se pudo asignar la camioneta.',
                          );
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
                    >
                      <option value="">Sin camioneta asignada</option>
                      {activeTrucks.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name} ({tr.plates})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Camionetas + Repartidores (Chalanes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Flotilla de camionetas */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <TruckIcon className="h-4 w-4 text-sky-600" />
              <h2 className="text-sm font-semibold text-slate-900">Tus camionetas</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowNewTruck((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </button>
          </div>

          {showNewTruck && (
            <form
              onSubmit={handleCreateTruckSubmit}
              className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newTruckName}
                  onChange={(e) => setNewTruckName(e.target.value)}
                  placeholder="Ej. Camioneta 03"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newTruckPlates}
                  onChange={(e) => setNewTruckPlates(e.target.value)}
                  placeholder="Placas (JLX-123)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase"
                />
              </div>
              <button
                type="submit"
                disabled={busyId === 'new-truck'}
                className="min-h-[38px] w-full rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Guardar camioneta
              </button>
            </form>
          )}

          <ul className="divide-y divide-slate-100">
            {trucks.map((truck) => {
              const assignedRoute = routes.find((r) => r.assignedTruckId === truck.id);
              return (
                <li key={truck.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {truck.name}{' '}
                      <span className="font-mono text-xs font-medium text-slate-500">
                        · {truck.plates}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {!truck.isActive
                        ? 'En taller / desactivada'
                        : assignedRoute
                          ? `Hoy en: ${assignedRoute.name}`
                          : 'Disponible en planta'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === truck.id}
                    onClick={async () => {
                      setBusyId(truck.id);
                      try {
                        await onToggleTruckActive(truck.id, !truck.isActive);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold border whitespace-nowrap ${
                      truck.isActive
                        ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {truck.isActive ? 'Poner en taller' : 'Activar'}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Chalanes y códigos */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-600" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Chalanes, códigos y bloqueo por robo o extravío
                </h2>
                <p className="text-xs text-slate-500">
                  Usuario de tu purificadora para chalanes:{' '}
                  <span className="font-mono font-semibold text-slate-800">{tenant.username}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowNewDriver((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar chalán
            </button>
          </div>

          {issuedCode && (
            <div className="m-4 rounded-xl border border-sky-200 bg-sky-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-sky-900">
                  Código nuevo para <strong>{issuedCode.driverName}</strong> (negocio:{' '}
                  <span className="font-mono font-bold">{tenant.username}</span>):
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-slate-900">
                  {issuedCode.code}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `Purificadora: ${tenant.username}\nCódigo: ${issuedCode.code}\nLink: ${driverLoginUrl}`,
                      );
                      setCopiedCode(true);
                    } catch {
                      // Ignore clipboard error
                    }
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-white border border-sky-200 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-sky-100"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedCode ? 'Copiado' : 'Copiar acceso'}
                </button>

                {issuedCode.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      issuedCode.phone,
                      `Qué onda ${issuedCode.driverName}, entra a ${tenant.businessName} aquí: ${driverLoginUrl}\nPurificadora: ${tenant.username}\nTu código nuevo de hoy: ${issuedCode.code}`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Mandar por Whats
                  </a>
                )}
              </div>
            </div>
          )}

          {showNewDriver && (
            <form
              onSubmit={handleCreateDriverSubmit}
              className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre</label>
                <input
                  type="text"
                  value={newDriverName}
                  onChange={(e) => setNewDriverName(e.target.value)}
                  placeholder="Ej. Luis Ramírez"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp</label>
                <input
                  type="tel"
                  value={newDriverPhone}
                  onChange={(e) => setNewDriverPhone(e.target.value)}
                  placeholder="3312345678"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busyId === 'new-driver'}
                className="min-h-[40px] rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Crear y sacar código
              </button>
            </form>
          )}

          <ul className="divide-y divide-slate-100">
            {drivers.map((drv) => {
              const drvDelivered = deliveredVisits.filter((v) => v.driverId === drv.id);
              const drvJugs = drvDelivered.reduce((s, v) => s + v.garrafonesDelivered, 0);
              const drvCash = drvDelivered.reduce((s, v) => s + v.amountPaid, 0);
              const assignedRoute = routes.find((r) => r.assignedDriverId === drv.id);
              const isBusy = busyId === drv.id;

              return (
                <li
                  key={drv.id}
                  className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {drv.name}{' '}
                      <span
                        className={`ml-1.5 text-xs font-semibold ${
                          drv.isActive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        · {drv.isActive ? 'Activo' : 'Bloqueado'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {assignedRoute ? `Hoy trae: ${assignedRoute.name}` : 'Sin ruta asignada hoy'} ·{' '}
                      {drv.hasAccessCode ? 'Con código' : 'Sin código aún'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="text-left md:text-right font-mono tabular-nums mr-1">
                      <p className="text-sm font-bold text-slate-900">{formatMXN(drvCash)}</p>
                      <p className="text-xs text-slate-500">{drvJugs} garr. hoy</p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRotateCode(drv)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      {drv.hasAccessCode ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5 text-sky-600" />
                          Cambiar código
                        </>
                      ) : (
                        <>
                          <KeyRound className="h-3.5 w-3.5 text-sky-600" />
                          Sacar código
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleDriver(drv)}
                      className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap ${
                        drv.isActive
                          ? 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
                          : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                      }`}
                    >
                      {drv.isActive ? (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Bloquear por robo
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Reactivar
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Cuentas por cobrar y Bitácora */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Cuentas por cobrar (fiado)</h2>
            <Wallet className="h-4 w-4 text-amber-600" />
          </div>
          {debtors.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              ¡Al tiro! Ningún cliente debe lana ahorita.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {debtors.map((client) => (
                <li
                  key={client.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{client.name}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {client.colonia} · {client.borrowedGarrafones} envases prestados
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-bold tabular-nums text-amber-700">
                      {formatMXN(client.creditBalance)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onAbonar(client.id, client.creditBalance)}
                      className="min-h-[36px] rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                    >
                      Liquidar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Bitácora del día */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Movimientos de hoy</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {todayVisits.length} registros
            </span>
          </div>

          {todayVisits.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Todavía no hay entregas registradas el día de hoy.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Hora</th>
                    <th className="px-4 py-2.5 font-medium">Cliente</th>
                    <th className="px-4 py-2.5 font-medium">Ruta / Chalán</th>
                    <th className="px-4 py-2.5 font-medium">Estado</th>
                    <th className="px-4 py-2.5 font-medium text-right">Garr / Env</th>
                    <th className="px-4 py-2.5 font-medium text-right">Cobrado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todayVisits
                    .sort((a, b) => b.updatedAt - a.updatedAt)
                    .map((v) => {
                      const cli = clients.find((c) => c.id === v.clientId);
                      const rte = routes.find((r) => r.id === v.routeId);
                      const drv = drivers.find((d) => d.id === v.driverId);
                      return (
                        <tr key={v.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatTime(v.updatedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-slate-900">
                              {cli?.name || v.clientId}
                            </span>
                            <span className="block text-[11px] text-slate-500">{cli?.colonia}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <span className="block font-medium text-slate-800">
                              {rte ? rte.name.split('·')[0].trim() : '—'}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {drv ? drv.name.split(' ')[0] : '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                v.status === 'entregado'
                                  ? 'text-emerald-700'
                                  : v.status === 'no_entregado'
                                    ? 'text-red-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {statusLabel(v.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {v.garrafonesDelivered} / {v.garrafonesReturned}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMXN(v.amountPaid)}
                            <span className="block text-[10px] font-normal text-slate-500">
                              {v.paymentMethod}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
