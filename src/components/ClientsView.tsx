import React, {useMemo, useState} from 'react';
import {
  Check,
  Copy,
  Edit3,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {Client, DeliveryRoute, Driver, ShiftFilter} from '../types.ts';
import {
  buildTrackingUrl,
  buildWhatsAppUrl,
  DAY_NAMES_SHORT,
  formatDaysShort,
  formatMXN,
  shiftLabel,
} from '../utils/format.ts';

interface ClientsViewProps {
  clients: Client[];
  routes: DeliveryRoute[];
  drivers: Driver[];
  onAddClient: () => void;
  onEditClient: (client: Client) => void;
  onDeleteClient: (client: Client) => void;
  onAbonar: (clientId: string, amount: number) => Promise<void>;
  onOpenTracking: (trackingCode: string) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  routes,
  drivers,
  onAddClient,
  onEditClient,
  onDeleteClient,
  onAbonar,
  onOpenTracking,
}) => {
  const [query, setQuery] = useState('');
  const [dayFilter, setDayFilter] = useState<number | 'all'>('all');
  const [shiftFilter, setShiftFilter] = useState<ShiftFilter>('all');
  const [onlyFiado, setOnlyFiado] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [abonoClient, setAbonoClient] = useState<Client | null>(null);
  const [abonoAmount, setAbonoAmount] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients
      .filter((c) => {
        if (dayFilter !== 'all' && !c.days.includes(dayFilter)) return false;
        if (shiftFilter !== 'all' && c.shift !== shiftFilter) return false;
        if (onlyFiado && c.creditBalance <= 0) return false;
        if (q) {
          const hay = `${c.name} ${c.address} ${c.colonia} ${c.trackingCode}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }, [clients, query, dayFilter, shiftFilter, onlyFiado]);

  const handleCopyLink = async (client: Client) => {
    const url = buildTrackingUrl(client.trackingCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(client.id);
      setTimeout(() => setCopiedId((prev) => (prev === client.id ? null : prev)), 2000);
    } catch {
      onOpenTracking(client.trackingCode);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-sky-700">
            {clients.length} clientes registrados en Blue Rock
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Directorio de clientes
          </h1>
        </div>
        <button
          type="button"
          onClick={onAddClient}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Agregar cliente
        </button>
      </div>

      {/* Buscador y filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, colonia, calle o código (ej. BR-101)…"
            className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                dayFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Todos los días
            </button>
            {[1, 2, 3, 4, 5, 6].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDayFilter(d)}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  dayFilter === d ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {DAY_NAMES_SHORT[d]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            {(['all', 'manana', 'tarde'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setShiftFilter(s)}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  shiftFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {shiftLabel(s)}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyFiado((v) => !v)}
            className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
              onlyFiado
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Solo con fiado pendiente
          </button>
        </div>
      </div>

      {/* Lista de clientes */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            No encontramos clientes con esos filtros
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Prueba quitando algún filtro o agrega un cliente nuevo a la ruta.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((client) => {
            const route = routes.find((r) => r.id === client.routeId);
            const drv = route?.assignedDriverId
              ? drivers.find((d) => d.id === route.assignedDriverId)
              : undefined;
            return (
              <div
                key={client.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 font-mono">
                        {client.trackingCode} · {shiftLabel(client.shift)} ·{' '}
                        {route ? route.name.split('·')[0].trim() : 'Sin ruta'}
                        {drv ? ` (${drv.name.split(' ')[0]})` : ''}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900 truncate">
                        {client.name}
                      </h3>
                      <p className="text-sm text-slate-600 truncate">
                        {client.address}, {client.colonia}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                        {formatMXN(client.pricePerGarrafon)}
                      </span>
                      <span className="block text-[11px] text-slate-500">c/garrafón</span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{formatDaysShort(client.days)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Pedido base: {client.defaultQty} garr.
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Envases prestados: {client.borrowedGarrafones}
                    </span>
                  </div>

                  {client.creditBalance > 0 && (
                    <p className="mt-2 text-xs font-semibold text-amber-700 font-mono tabular-nums">
                      Saldo fiado: {formatMXN(client.creditBalance)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink(client)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap"
                    >
                      {copiedId === client.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Link copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Link rastreo
                        </>
                      )}
                    </button>

                    {client.phone && (
                      <a
                        href={buildWhatsAppUrl(
                          client.phone,
                          `¡Qué onda ${client.name}! Aquí puedes ver dónde va la camioneta de Blue Rock y pedir tus garrafones directo: ${buildTrackingUrl(client.trackingCode)}`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    )}

                    {client.creditBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAbonoClient(client);
                          setAbonoAmount(client.creditBalance);
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Abonar
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditClient(client)}
                      aria-label="Editar cliente"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteClient(client)}
                      aria-label="Eliminar cliente"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Abono rápido */}
      {abonoClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Registrar abono</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {abonoClient.name} · Saldo actual:{' '}
              <span className="font-mono font-semibold text-amber-700">
                {formatMXN(abonoClient.creditBalance)}
              </span>
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Monto abonado ($ MXN)
              </label>
              <input
                type="number"
                min={1}
                max={abonoClient.creditBalance}
                value={abonoAmount}
                onChange={(e) => setAbonoAmount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAbonoClient(null)}
                className="min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onAbonar(abonoClient.id, abonoAmount);
                  setAbonoClient(null);
                }}
                className="min-h-[40px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Guardar abono
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
