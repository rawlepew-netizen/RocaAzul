import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Droplets,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  MapPin,
  ShieldCheck,
  Truck,
  User,
} from 'lucide-react';
import type {AuthStatusResponse, StaffSession} from '../types.ts';
import {
  apiUrl,
  getApiBaseUrl,
  isCapacitorNativeApp,
  saveServerUrl,
} from '../utils/api.ts';

interface StaffAccessGateProps {
  authStatus: AuthStatusResponse | null;
  initialBizParam?: string;
  masterDoorOpen: boolean;
  onOpenMasterDoor: () => void;
  onCloseMasterDoor: () => void;
  revokedNotice?: string | null;
  onServerUrlSaved?: () => void;
  onAuthenticated: (session: StaffSession) => void;
  onOpenCustomerView: () => void;
}

export const StaffAccessGate: React.FC<StaffAccessGateProps> = ({
  authStatus,
  initialBizParam = '',
  masterDoorOpen,
  onOpenMasterDoor,
  onCloseMasterDoor,
  revokedNotice,
  onServerUrlSaved,
  onAuthenticated,
  onOpenCustomerView,
}) => {
  const isNativeApk = isCapacitorNativeApp();
  const [configuredServerUrl, setConfiguredServerUrl] = useState(() => getApiBaseUrl());
  const [serverUrlDraft, setServerUrlDraft] = useState(() => getApiBaseUrl());
  const [editingServerUrl, setEditingServerUrl] = useState(
    () => isCapacitorNativeApp() && !getApiBaseUrl(),
  );

  const [mode, setMode] = useState<'owner' | 'driver'>(
    initialBizParam ? 'driver' : 'owner',
  );

  // Owner login fields
  const [ownerUsername, setOwnerUsername] = useState(initialBizParam || '');
  const [ownerPassword, setOwnerPassword] = useState('');

  // Driver login fields
  const [businessUsername, setBusinessUsername] = useState(initialBizParam || 'bluerock');
  const [driverCode, setDriverCode] = useState('');

  // Hidden master key fields
  const [masterKey, setMasterKey] = useState('');
  const [masterConfirmKey, setMasterConfirmKey] = useState('');

  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [showDriverCode, setShowDriverCode] = useState(false);
  const [showMasterKey, setShowMasterKey] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const saved = saveServerUrl(serverUrlDraft);
    if (!saved) {
      setError('Pega el link de tu app web (ej. https://tu-app.onrender.com).');
      return;
    }
    setConfiguredServerUrl(saved);
    setServerUrlDraft(saved);
    setEditingServerUrl(false);
    onServerUrlSaved?.();
  };

  // 5-tap secret trigger on droplet logo
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setError(null);
  }, [masterDoorOpen]);

  const handleSecretLogoTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) {
      window.clearTimeout(tapTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onOpenMasterDoor();
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 3500);
  };

  const masterConfigured = authStatus?.masterConfigured ?? false;

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!ownerUsername.trim() || !ownerPassword.trim()) {
      setError('Escribe tu usuario de dueño y tu contraseña.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/owner/login'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          username: ownerUsername.trim().toLowerCase(),
          password: ownerPassword.trim(),
        }),
      });
      const data = (await res.json()) as {
        tenantId?: string;
        businessName?: string;
        username?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.tenantId) {
        setError(data.error || 'Usuario o contraseña incorrectos.');
        return;
      }
      setOwnerPassword('');
      onAuthenticated({
        role: 'owner',
        tenantId: data.tenantId,
        businessName: data.businessName || ownerUsername.trim(),
        username: data.username || ownerUsername.trim().toLowerCase(),
        token: data.token,
      });
    } catch {
      setError('Sin conexión con el servidor ahorita.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!businessUsername.trim() || !driverCode.trim()) {
      setError('Escribe el usuario de la purificadora y tu código de 6 dígitos.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/driver/login'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          businessUsername: businessUsername.trim().toLowerCase(),
          code: driverCode.trim().toUpperCase(),
        }),
      });
      const data = (await res.json()) as {
        tenantId?: string;
        businessName?: string;
        driverId?: string;
        driverName?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.driverId || !data.tenantId) {
        setError(data.error || 'Purificadora o código incorrecto.');
        return;
      }
      setDriverCode('');
      onAuthenticated({
        role: 'driver',
        tenantId: data.tenantId,
        businessName: data.businessName || businessUsername.trim(),
        driverId: data.driverId,
        driverName: data.driverName || 'Repartidor',
        token: data.token,
      });
    } catch {
      setError('Sin conexión con el servidor ahorita.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMasterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (masterKey.trim().length < 6) {
      setError('La llave de acceso debe tener al menos 6 caracteres.');
      return;
    }
    if (!masterConfigured && masterKey.trim() !== masterConfirmKey.trim()) {
      setError('Las dos llaves no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = masterConfigured ? '/api/master/login' : '/api/master/claim';
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({accessKey: masterKey.trim()}),
      });
      const data = (await res.json()) as {token?: string; error?: string};
      if (!res.ok || !data.token) {
        setError(data.error || 'Llave de acceso incorrecta.');
        return;
      }
      setMasterKey('');
      setMasterConfirmKey('');
      onAuthenticated({
        role: 'master',
        token: data.token,
      });
    } catch {
      setError('Sin conexión con el servidor ahorita.');
    } finally {
      setSubmitting(false);
    }
  };

  if (masterDoorOpen) {
    return (
      <div className="max-w-md mx-auto py-4 sm:py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shrink-0">
                <KeyRound className="h-5 w-5 text-amber-300" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Acceso privado</p>
                <h1 className="text-lg font-bold text-slate-900">Llave maestra</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMasterKey('');
                setMasterConfirmKey('');
                onCloseMasterDoor();
              }}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver
            </button>
          </div>

          <form onSubmit={handleMasterSubmit} className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600">
              {masterConfigured ? (
                <span>
                  Ingresa tu <strong>llave de acceso</strong> para administrar dueños, asignar permisos de 1 o 2 rutas o crear demos de 30 días desde cualquier celular.
                </span>
              ) : (
                <span>
                  <strong>Primera vez:</strong> inventa tu llave secreta de acceso (mínimo 6 caracteres). Con esa única llave podrás abrir tu panel de permisos desde cualquier celular.
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {masterConfigured ? 'Tu llave de acceso' : 'Crea tu llave de acceso (mín. 6)'}
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showMasterKey ? 'text' : 'password'}
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={masterKey}
                  onChange={(e) => setMasterKey(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-11 py-2.5 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowMasterKey((v) => !v)}
                  aria-label={showMasterKey ? 'Ocultar llave' : 'Mostrar llave'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                >
                  {showMasterKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {!masterConfigured && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Repite tu llave de acceso
                </label>
                <input
                  type={showMasterKey ? 'text' : 'password'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={masterConfirmKey}
                  onChange={(e) => setMasterConfirmKey(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {error && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting
                ? 'Verificando…'
                : masterConfigured
                  ? 'Desbloquear panel maestro'
                  : 'Guardar llave y entrar'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-4 sm:py-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSecretLogoTap}
            aria-label="Blue Rock"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shrink-0 select-none active:scale-95 transition-transform"
          >
            <Droplets className="h-6 w-6" />
          </button>
          <div>
            <p className="text-xs font-medium text-sky-700">Acceso protegido · Blue Rock</p>
            <h1 className="text-xl font-bold text-slate-900">¿Cómo vas a entrar hoy?</h1>
          </div>
        </div>

        {revokedNotice && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            {revokedNotice}
          </div>
        )}

        {isNativeApk && editingServerUrl && (
          <form
            onSubmit={handleSaveServerUrl}
            className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-900">
                <Globe className="h-3.5 w-3.5 text-sky-600" />
                <span>Conectar con tu servidor</span>
              </div>
              {configuredServerUrl && (
                <button
                  type="button"
                  onClick={() => setEditingServerUrl(false)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-700"
                >
                  Cerrar
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600">
              Pega el enlace público de tu sistema para sincronizar rutas, cobros y clientes desde este APK.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="https://tu-servidor.com"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[36px] rounded-xl bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-700 shrink-0"
              >
                Conectar
              </button>
            </div>
          </form>
        )}

        {/* Selector limpio de 2 roles visibles: Dueño | Chalán */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('owner');
              setError(null);
            }}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors ${
              mode === 'owner'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" />
            <span>Soy Dueño</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('driver');
              setError(null);
            }}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors ${
              mode === 'driver'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="h-4 w-4 text-sky-600 shrink-0" />
            <span>Soy Chalán</span>
          </button>
        </div>

        {mode === 'owner' ? (
          <form onSubmit={handleOwnerSubmit} className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 text-xs text-slate-600">
              Entra con el <strong>usuario y contraseña</strong> de tu purificadora para administrar tus rutas, camionetas, chalanes y corte de caja.
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Usuario de dueño
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  placeholder="Ej. bluerock"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 font-mono text-sm lowercase text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Contraseña</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showOwnerPassword ? 'text' : 'password'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-11 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowOwnerPassword((v) => !v)}
                  aria-label={showOwnerPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                >
                  {showOwnerPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {submitting ? 'Entrando…' : 'Entrar como Dueño'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleDriverSubmit} className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 text-xs text-slate-600">
              Al entrar verás <strong>la ruta y la camioneta</strong> que el dueño te asignó hoy (sin importar si ayer traías otra).
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Purificadora / Negocio
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={businessUsername}
                  onChange={(e) => setBusinessUsername(e.target.value)}
                  placeholder="bluerock"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 font-mono text-sm lowercase text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tu código de chalán (6 dígitos)
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showDriverCode ? 'text' : 'password'}
                  inputMode="numeric"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={driverCode}
                  onChange={(e) => setDriverCode(e.target.value)}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-11 py-2.5 font-mono text-base tracking-widest text-slate-900 focus:border-sky-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowDriverCode((v) => !v)}
                  aria-label={showDriverCode ? 'Ocultar código' : 'Mostrar código'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                >
                  {showDriverCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? 'Verificando…' : 'Entrar a mi ruta asignada'}
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          {isNativeApk ? (
            <button
              type="button"
              onClick={() => setEditingServerUrl((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              <Globe className="h-3 w-3" />
              {configuredServerUrl ? 'Cambiar servidor' : 'Configurar servidor'}
            </button>
          ) : (
            <span className="text-xs text-slate-500">¿Eres cliente buscando tu entrega?</span>
          )}
          <button
            type="button"
            onClick={onOpenCustomerView}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
          >
            <MapPin className="h-3.5 w-3.5" />
            Ir a Vista Cliente
          </button>
        </div>
      </div>
    </div>
  );
};
