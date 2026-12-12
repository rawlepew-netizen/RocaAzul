import React, {useEffect, useState} from 'react';
import {Crosshair, MapPin, Sparkles, X} from 'lucide-react';
import type {Client, DeliveryRoute, Shift} from '../types.ts';
import {DAY_NAMES_SHORT, getTodayIsoWeekday} from '../utils/format.ts';
import {extractCoordsFromText} from '../utils/locationParser.ts';
import {LocationPickerMap} from './LocationPickerMap.tsx';

interface ClientFormModalProps {
  open: boolean;
  client: Client | null;
  routes: DeliveryRoute[];
  defaultCoords: {lat: number; lng: number};
  onClose: () => void;
  onSave: (
    payload: Omit<Client, 'id' | 'tenantId' | 'trackingCode' | 'orderIndex'>,
    existingId?: string,
  ) => Promise<void>;
  onResolveLocation?: (
    input: string,
  ) => Promise<{lat: number; lng: number; address: string; colonia: string}>;
  onReverseGeocode?: (lat: number, lng: number) => Promise<{address: string; colonia: string}>;
}

export const ClientFormModal: React.FC<ClientFormModalProps> = ({
  open,
  client,
  routes,
  defaultCoords,
  onClose,
  onSave,
  onResolveLocation,
  onReverseGeocode,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [colonia, setColonia] = useState('');
  const [references, setReferences] = useState('');
  const [shift, setShift] = useState<Shift>('manana');
  const [days, setDays] = useState<number[]>([getTodayIsoWeekday()]);
  const [routeId, setRouteId] = useState(routes[0]?.id || '');
  const [pricePerGarrafon, setPricePerGarrafon] = useState(42);
  const [defaultQty, setDefaultQty] = useState(2);
  const [borrowedGarrafones, setBorrowedGarrafones] = useState(0);
  const [creditBalance, setCreditBalance] = useState(0);
  const [lat, setLat] = useState(defaultCoords.lat);
  const [lng, setLng] = useState(defaultCoords.lng);
  const [locationInput, setLocationInput] = useState('');
  const [resolvingLoc, setResolvingLoc] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setGpsStatus('');
    setLocationInput('');
    if (client) {
      setName(client.name);
      setPhone(client.phone);
      setAddress(client.address);
      setColonia(client.colonia);
      setReferences(client.references);
      setShift(client.shift);
      setDays(client.days);
      setRouteId(client.routeId);
      setPricePerGarrafon(client.pricePerGarrafon);
      setDefaultQty(client.defaultQty);
      setBorrowedGarrafones(client.borrowedGarrafones);
      setCreditBalance(client.creditBalance);
      setLat(client.lat);
      setLng(client.lng);
    } else {
      setName('');
      setPhone('');
      setAddress('');
      setColonia('');
      setReferences('');
      setShift('manana');
      setDays([getTodayIsoWeekday()]);
      setRouteId(routes[0]?.id || '');
      setPricePerGarrafon(42);
      setDefaultQty(2);
      setBorrowedGarrafones(0);
      setCreditBalance(0);
      setLat(defaultCoords.lat);
      setLng(defaultCoords.lng);
    }
  }, [open, client, routes, defaultCoords.lat, defaultCoords.lng]);

  if (!open) return null;

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const applyDetectedAddress = async (
    nextLat: number,
    nextLng: number,
    forceOverwrite: boolean,
  ) => {
    if (!onReverseGeocode) return;
    try {
      const geo = await onReverseGeocode(nextLat, nextLng);
      if (geo.address && (forceOverwrite || !address.trim())) {
        setAddress(geo.address);
      }
      if (geo.colonia && (forceOverwrite || !colonia.trim())) {
        setColonia(geo.colonia);
      }
      if (geo.address || geo.colonia) {
        setGpsStatus(
          `Dirección detectada: ${[geo.address, geo.colonia].filter(Boolean).join(', ')}`,
        );
      }
    } catch {
      // Keep manual fields untouched if reverse geocode fails
    }
  };

  const handleResolveText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) {
      setError('Pega primero la ubicación que te mandó el cliente por WhatsApp.');
      return;
    }
    setError(null);
    setResolvingLoc(true);
    setGpsStatus('Leyendo ubicación y calle…');

    try {
      const localCoords = extractCoordsFromText(clean);
      if (onResolveLocation) {
        const result = await onResolveLocation(clean);
        setLat(result.lat);
        setLng(result.lng);
        if (result.address) setAddress(result.address);
        if (result.colonia) setColonia(result.colonia);
        setGpsStatus(
          result.address || result.colonia
            ? `Listo desde WhatsApp: ${[result.address, result.colonia].filter(Boolean).join(', ')}`
            : 'Pin actualizado desde WhatsApp (completa el número si hace falta)',
        );
        return;
      }

      if (localCoords) {
        setLat(localCoords.lat);
        setLng(localCoords.lng);
        await applyDetectedAddress(localCoords.lat, localCoords.lng, true);
      } else {
        setError('No encontramos coordenadas en ese enlace.');
      }
    } catch (err) {
      setGpsStatus('');
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer esa ubicación de WhatsApp.',
      );
    } finally {
      setResolvingLoc(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Este navegador no tiene GPS disponible.');
      return;
    }
    setError(null);
    setGpsStatus('Buscando ubicación y calle…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setLat(nextLat);
        setLng(nextLng);
        setGpsStatus(`GPS listo (±${Math.round(pos.coords.accuracy)} m), detectando calle…`);
        void applyDetectedAddress(nextLat, nextLng, !client || !address.trim());
      },
      () => {
        setGpsStatus('No se pudo leer el GPS; marca el punto directo en el mapa.');
      },
      {enableHighAccuracy: true, timeout: 8000},
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !address.trim()) {
      setError('Pon el nombre y la calle del cliente.');
      return;
    }
    if (!routeId) {
      setError('No hay una ruta asignada para guardar este cliente.');
      return;
    }
    if (days.length === 0) {
      setError('Elige al menos un día de visita.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          colonia: colonia.trim() || 'Guadalajara',
          references: references.trim(),
          shift,
          days,
          routeId,
          lat,
          lng,
          hasLocation: true,
          pricePerGarrafon,
          defaultQty,
          borrowedGarrafones,
          creditBalance,
        },
        client?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4">
      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              {client ? 'Editar cliente' : 'Nuevo cliente Blue Rock'}
            </h3>
            <p className="text-xs text-slate-500">
              Guarda sus datos, días de reparto y punto exacto en el mapa.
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Llenado automático desde WhatsApp o GPS sin pagar Google Maps */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                <Sparkles className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                <span>Llenar calle y colonia en automático</span>
              </div>
              <button
                type="button"
                onClick={handleUseCurrentGps}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-white border border-sky-200 px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap"
              >
                <Crosshair className="h-3.5 w-3.5 text-sky-600" />
                Usar mi GPS
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && pasted.trim()) {
                      setLocationInput(pasted);
                      void handleResolveText(pasted);
                    }
                  }}
                  placeholder="Pega la ubicación que mandó por WhatsApp…"
                  className="w-full rounded-lg border border-sky-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={resolvingLoc || !locationInput.trim()}
                onClick={() => void handleResolveText(locationInput)}
                className="min-h-[36px] rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
              >
                {resolvingLoc ? 'Leyendo…' : 'Autollenar'}
              </button>
            </div>
            <p className="text-[11px] text-sky-900/80">
              Copia el mensaje de ubicación de WhatsApp y pégalo aquí, o usa tu GPS en la puerta del cliente.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nombre o negocio</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Tiendita Don José"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp (10 dígitos)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="3312345678"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Calle y número</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Av. Chapultepec 412"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Colonia</label>
              <input
                type="text"
                value={colonia}
                onChange={(e) => setColonia(e.target.value)}
                placeholder="Americana, Chapalita, Santa Tere…"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Referencias de la casa / local
            </label>
            <input
              type="text"
              value={references}
              onChange={(e) => setReferences(e.target.value)}
              placeholder="Ej. Portón café, entre calles Vidrio y Mexicaltzingo"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Turno</label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as Shift)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="manana">Mañana</option>
                <option value="tarde">Tarde</option>
                <option value="none">Sin turno</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ruta</label>
              <select
                value={routeId}
                disabled={routes.length <= 1}
                onChange={(e) => setRouteId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-100 focus:border-sky-600 focus:outline-none"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Precio ($)</label>
              <input
                type="number"
                min={10}
                max={500}
                value={pricePerGarrafon}
                onChange={(e) => setPricePerGarrafon(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Garrafones</label>
              <input
                type="number"
                min={1}
                max={50}
                value={defaultQty}
                onChange={(e) => setDefaultQty(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Días de visita</span>
            <div className="grid grid-cols-7 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                const active = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {DAY_NAMES_SHORT[d]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-medium text-slate-700">
                Pin en el mapa (toca el mapa para ajustar o detectar calle)
              </span>
            </div>
            <LocationPickerMap
              lat={lat}
              lng={lng}
              onChange={(nextLat, nextLng) => {
                setLat(nextLat);
                setLng(nextLng);
                setGpsStatus('Punto marcado en el mapa, detectando calle…');
                void applyDetectedAddress(nextLat, nextLng, !client);
              }}
            />
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
              <span className="shrink-0">
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </span>
              {gpsStatus && <span className="font-sans text-sky-700 truncate">{gpsStatus}</span>}
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !routeId}
              className="min-h-[44px] rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {saving ? 'Guardando…' : client ? 'Guardar cambios' : 'Agregar a la ruta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
