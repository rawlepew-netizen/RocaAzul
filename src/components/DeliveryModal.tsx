import React, {useEffect, useState} from 'react';
import {CheckCircle2, Minus, Plus, X, XCircle} from 'lucide-react';
import type {Client, PaymentMethod, Visit} from '../types.ts';
import {formatMXN} from '../utils/format.ts';

interface DeliveryModalProps {
  open: boolean;
  client: Client | null;
  existingVisit?: Visit;
  initialMode: 'deliver' | 'failed';
  onClose: () => void;
  onSave: (payload: {
    status: 'entregado' | 'no_entregado';
    garrafonesDelivered: number;
    garrafonesReturned: number;
    amountCharged: number;
    amountPaid: number;
    paymentMethod: PaymentMethod;
    note: string;
  }) => Promise<void>;
}

const FAIL_REASONS = [
  'No había nadie en casa',
  'Portón cerrado / no contestaron',
  'Pidió pasar hasta la próxima vuelta',
  'Ya tenía agua todavía',
];

export const DeliveryModal: React.FC<DeliveryModalProps> = ({
  open,
  client,
  existingVisit,
  initialMode,
  onClose,
  onSave,
}) => {
  const [mode, setMode] = useState<'deliver' | 'failed'>(initialMode);
  const [delivered, setDelivered] = useState(2);
  const [returned, setReturned] = useState(2);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [amountPaid, setAmountPaid] = useState(84);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!client) return;
    setMode(initialMode);
    const qty = existingVisit?.garrafonesDelivered || existingVisit?.requestedQty || client.defaultQty;
    setDelivered(qty);
    setReturned(existingVisit?.garrafonesReturned ?? qty);
    setPaymentMethod(existingVisit?.paymentMethod ?? 'efectivo');
    const total = qty * client.pricePerGarrafon;
    setAmountPaid(
      existingVisit && existingVisit.status === 'entregado'
        ? existingVisit.amountPaid
        : existingVisit?.paymentMethod === 'fiado'
          ? 0
          : total,
    );
    setNote(existingVisit?.note ?? '');
  }, [client, existingVisit, initialMode, open]);

  if (!open || !client) return null;

  const totalCharge = delivered * client.pricePerGarrafon;

  const handleQtyChange = (nextQty: number) => {
    const safe = Math.max(0, Math.min(50, nextQty));
    setDelivered(safe);
    setReturned(safe);
    if (paymentMethod !== 'fiado') {
      setAmountPaid(safe * client.pricePerGarrafon);
    }
  };

  const handleMethodChange = (method: PaymentMethod) => {
    setPaymentMethod(method);
    if (method === 'fiado') {
      setAmountPaid(0);
    } else {
      setAmountPaid(totalCharge);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (mode === 'deliver') {
        await onSave({
          status: 'entregado',
          garrafonesDelivered: delivered,
          garrafonesReturned: returned,
          amountCharged: totalCharge,
          amountPaid: paymentMethod === 'fiado' ? Math.min(amountPaid, totalCharge) : amountPaid,
          paymentMethod,
          note: note.trim(),
        });
      } else {
        await onSave({
          status: 'no_entregado',
          garrafonesDelivered: 0,
          garrafonesReturned: 0,
          amountCharged: 0,
          amountPaid: 0,
          paymentMethod: 'efectivo',
          note: note.trim() || 'No había nadie en casa',
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-sky-700">Registro de parada</p>
            <h3 className="text-lg font-semibold text-slate-900">{client.name}</h3>
            <p className="text-xs text-slate-500">
              {client.address}, {client.colonia}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode switch */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('deliver')}
            className={`min-h-[42px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'deliver'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            Sí se entregó
          </button>
          <button
            type="button"
            onClick={() => setMode('failed')}
            className={`min-h-[42px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'failed'
                ? 'bg-white text-red-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <XCircle className="h-4 w-4" />
            No se entregó
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'deliver' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3">
                  <span className="block text-xs font-medium text-slate-600">
                    Garrafones entregados
                  </span>
                  <div className="mt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleQtyChange(delivered - 1)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                      {delivered}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQtyChange(delivered + 1)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <span className="block text-xs font-medium text-slate-600">Envases devueltos</span>
                  <div className="mt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setReturned(Math.max(0, returned - 1))}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                      {returned}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReturned(Math.min(50, returned + 1))}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  ¿Cómo pagaron? ({formatMXN(totalCharge)} total a {formatMXN(client.pricePerGarrafon)} c/u)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['efectivo', 'Efectivo'],
                      ['transferencia', 'Transfer'],
                      ['fiado', 'Fiado'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleMethodChange(key)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors ${
                        paymentMethod === key
                          ? 'border-sky-600 bg-sky-50 text-sky-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Lana recibida ahorita ($ MXN)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-base font-semibold tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
                />
                {totalCharge - amountPaid > 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    Quedan {formatMXN(totalCharge - amountPaid)} a cuenta (fiado).
                  </p>
                )}
              </div>
            </>
          ) : (
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                ¿Por qué no se pudo entregar?
              </span>
              <div className="flex flex-wrap gap-2 mb-3">
                {FAIL_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setNote(reason)}
                    className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      note === reason
                        ? 'border-red-600 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nota rápida (opcional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                mode === 'deliver'
                  ? 'Ej. Dejó 1 envase pendiente o pagó con billete de 200'
                  : 'Escribe otro motivo…'
              }
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 ${
                mode === 'deliver'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {saving
                ? 'Guardando…'
                : mode === 'deliver'
                  ? 'Confirmar entrega'
                  : 'Guardar motivo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
