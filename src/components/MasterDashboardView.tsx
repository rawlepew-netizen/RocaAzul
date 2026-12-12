import React, {useState} from 'react';
import {
  Building2,
  CalendarClock,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Route as RouteIcon,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react';
import type {TenantPlanType, TenantSummary} from '../types.ts';

interface MasterDashboardViewProps {
  masterSource: 'env' | 'claimed' | 'unset';
  tenants: TenantSummary[];
  onCreateTenant: (payload: {
    businessName: string;
    ownerName: string;
    username: string;
    password: string;
    maxRoutes: number;
    planType: TenantPlanType;
    demoDays: number;
    depotAddress: string;
  }) => Promise<void>;
  onUpdateTenant: (
    tenantId: string,
    payload: {
      businessName?: string;
      ownerName?: string;
      maxRoutes?: number;
      isActive?: boolean;
      planType?: TenantPlanType;
      demoDays?: number;
      extendDays?: number;
      password?: string;
    },
  ) => Promise<void>;
  onChangeMasterKey: (currentKey: string, newKey: string) => Promise<void>;
}

function formatExpirationLabel(tenant: TenantSummary): {
  label: string;
  expired: boolean;
} {
  if (tenant.planType === 'paid' || tenant.expiresAt === null) {
    return {label: 'Licencia fija (sin vencimiento)', expired: false};
  }
  const now = Date.now();
  const diffMs = tenant.expiresAt - now;
  const dateText = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(tenant.expiresAt));

  if (diffMs <= 0) {
    const agoDays = Math.max(1, Math.floor(Math.abs(diffMs) / 86_400_000));
    return {label: `Demo vencida hace ${agoDays} día(s) (${dateText})`, expired: true};
  }
  const leftDays = Math.max(1, Math.ceil(diffMs / 86_400_000));
  return {label: `Demo · quedan ${leftDays} días (vence ${dateText})`, expired: false};
}

export const MasterDashboardView: React.FC<MasterDashboardViewProps> = ({
  masterSource,
  tenants,
  onCreateTenant,
  onUpdateTenant,
  onChangeMasterKey,
}) => {
  const [showNewForm, setShowNewForm] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [maxRoutes, setMaxRoutes] = useState(1);
  const [planChoice, setPlanChoice] = useState<'demo30' | 'demo15' | 'demo7' | 'paid'>('demo30');
  const [depotAddress, setDepotAddress] = useState('Guadalajara, Jalisco');

  const [createdInvite, setCreatedInvite] = useState<{
    businessName: string;
    username: string;
    password: string;
    planLabel: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedSecretLink, setCopiedSecretLink] = useState(false);

  const [passwordEditorId, setPasswordEditorId] = useState<string | null>(null);
  const [nextTenantPassword, setNextTenantPassword] = useState('');

  const [showKeyForm, setShowKeyForm] = useState(false);
  const [currentMasterKey, setCurrentMasterKey] = useState('');
  const [nextMasterKey, setNextMasterKey] = useState('');
  const [confirmNextMasterKey, setConfirmNextMasterKey] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const secretDoorUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?llave=1` : '';

  const now = Date.now();
  const activeDemosCount = tenants.filter(
    (t) => t.isActive && t.planType === 'demo' && (t.expiresAt === null || t.expiresAt > now),
  ).length;
  const activePaidCount = tenants.filter(
    (t) => t.isActive && (t.planType === 'paid' || t.expiresAt === null),
  ).length;
  const inactiveOrExpiredCount = tenants.filter(
    (t) => !t.isActive || (t.expiresAt !== null && t.expiresAt <= now),
  ).length;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!businessName.trim() || cleanUser.length < 3 || password.trim().length < 4) {
      setErrorMsg(
        'Pon nombre de la purificadora, usuario (mínimo 3 letras/números) y contraseña (mínimo 4 caracteres).',
      );
      return;
    }

    const planType: TenantPlanType = planChoice === 'paid' ? 'paid' : 'demo';
    const demoDays = planChoice === 'demo7' ? 7 : planChoice === 'demo15' ? 15 : 30;
    const planLabel =
      planType === 'paid' ? 'Licencia activa (sin vencimiento)' : `Demo gratis por ${demoDays} días`;

    setBusyKey('create-tenant');
    try {
      await onCreateTenant({
        businessName: businessName.trim(),
        ownerName: ownerName.trim() || 'Dueño',
        username: cleanUser,
        password: password.trim(),
        maxRoutes,
        planType,
        demoDays,
        depotAddress: depotAddress.trim() || 'Guadalajara, Jalisco',
      });
      setCreatedInvite({
        businessName: businessName.trim(),
        username: cleanUser,
        password: password.trim(),
        planLabel,
      });
      setCopiedInvite(false);
      setSuccessMsg(`Listo: ${businessName.trim()} quedó habilitado (${planLabel}).`);
      setBusinessName('');
      setOwnerName('');
      setUsername('');
      setPassword('');
      setMaxRoutes(1);
      setPlanChoice('demo30');
      setDepotAddress('Guadalajara, Jalisco');
      setShowNewForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear la purificadora.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTenantPassword = async (tenant: TenantSummary) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (nextTenantPassword.trim().length < 4) {
      setErrorMsg('La contraseña del dueño debe tener al menos 4 caracteres.');
      return;
    }
    setBusyKey(`pass-${tenant.id}`);
    try {
      await onUpdateTenant(tenant.id, {password: nextTenantPassword.trim()});
      setSuccessMsg(
        `Contraseña actualizada para ${tenant.businessName} (usuario: ${tenant.username}).`,
      );
      setPasswordEditorId(null);
      setNextTenantPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la contraseña.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleChangeKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (nextMasterKey.trim().length < 6) {
      setErrorMsg('Tu nueva llave de acceso debe tener al menos 6 caracteres.');
      return;
    }
    if (nextMasterKey.trim() !== confirmNextMasterKey.trim()) {
      setErrorMsg('Las dos nuevas llaves no coinciden.');
      return;
    }
    setBusyKey('master-key');
    try {
      await onChangeMasterKey(currentMasterKey.trim(), nextMasterKey.trim());
      setCurrentMasterKey('');
      setNextMasterKey('');
      setConfirmNextMasterKey('');
      setShowKeyForm(false);
      setSuccessMsg('Tu llave de acceso quedó actualizada.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar la llave.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-sky-700">
            Llave maestra · Permisos de rutas y demos de 30 días
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Dueños, rutas y demos activos
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {masterSource === 'claimed' && (
            <button
              type="button"
              onClick={() => setShowKeyForm((v) => !v)}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Lock className="h-4 w-4 text-sky-600" />
              Cambiar llave maestra
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nuevo dueño o demo 30 días
          </button>
        </div>
      </div>

      {/* Acceso rápido desde cualquier celular */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-amber-300 shrink-0 mt-0.5">
            <Smartphone className="h-4 w-4" />
          </div>
          <div className="text-xs text-slate-600">
            <p className="font-semibold text-slate-900">
              Entra desde cualquier celular sin instalar otra app
            </p>
            <p className="mt-0.5">
              Guarda en favoritos <span className="font-mono text-slate-800">{secretDoorUrl}</span> o toca{' '}
              <strong>5 veces seguidas la gota de Blue Rock</strong> en la pantalla de inicio y pon tu llave maestra.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(secretDoorUrl);
              setCopiedSecretLink(true);
              setTimeout(() => setCopiedSecretLink(false), 2000);
            } catch {
              // Ignore clipboard error
            }
          }}
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          {copiedSecretLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Enlace copiado
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copiar enlace privado
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {successMsg}
        </div>
      )}

      {createdInvite && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-sky-950 space-y-1">
            <p className="font-bold text-sm">
              Acceso listo para {createdInvite.businessName} ({createdInvite.planLabel})
            </p>
            <p className="font-mono">
              Usuario dueño: <strong>{createdInvite.username}</strong> · Contraseña:{' '}
              <strong>{createdInvite.password}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
              const msg = `¡Qué onda! Ya tienes acceso a Blue Rock Reparto para ${createdInvite.businessName} (${createdInvite.planLabel}).\nEntra aquí en "Soy Dueño": ${appUrl}/?biz=${encodeURIComponent(createdInvite.username)}\nUsuario: ${createdInvite.username}\nContraseña: ${createdInvite.password}`;
              try {
                await navigator.clipboard.writeText(msg);
                setCopiedInvite(true);
              } catch {
                // Ignore clipboard failure
              }
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white border border-sky-200 px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-sky-100 whitespace-nowrap shrink-0"
          >
            {copiedInvite ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Mensaje copiado
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copiar datos de acceso
              </>
            )}
          </button>
        </div>
      )}

      {/* Cambiar llave maestra */}
      {showKeyForm && (
        <form
          onSubmit={handleChangeKeySubmit}
          className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Actualizar llave maestra
            </span>
            <button
              type="button"
              onClick={() => setShowKeyText((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              {showKeyText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showKeyText ? 'Ocultar letras' : 'Ver lo que escribo'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Llave actual</label>
              <input
                type={showKeyText ? 'text' : 'password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={currentMasterKey}
                onChange={(e) => setCurrentMasterKey(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nueva llave (mín. 6)
              </label>
              <input
                type={showKeyText ? 'text' : 'password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={nextMasterKey}
                onChange={(e) => setNextMasterKey(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirmar nueva llave
              </label>
              <input
                type={showKeyText ? 'text' : 'password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={confirmNextMasterKey}
                onChange={(e) => setConfirmNextMasterKey(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busyKey === 'master-key'}
              className="min-h-[42px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Guardar nueva llave
            </button>
          </div>
        </form>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Purificadoras totales</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
            {tenants.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Demos activos</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-sky-700">
            {activeDemosCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Licencias fijas</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-700">
            {activePaidCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Vencidos / suspendidos</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-amber-700">
            {inactiveOrExpiredCount}
          </p>
        </div>
      </div>

      {/* Alta de dueño o demo de 30 días */}
      {showNewForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl border border-sky-200 bg-white p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Crear dueño o cuenta demo de 30 días
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de acceso / duración
              </label>
              <select
                value={planChoice}
                onChange={(e) =>
                  setPlanChoice(e.target.value as 'demo30' | 'demo15' | 'demo7' | 'paid')
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="demo30">Demo gratis 30 días</option>
                <option value="demo15">Demo gratis 15 días</option>
                <option value="demo7">Demo gratis 7 días</option>
                <option value="paid">Licencia fija (sin vencimiento)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rutas autorizadas
              </label>
              <select
                value={maxRoutes}
                onChange={(e) => setMaxRoutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {[1, 2, 3, 4, 5, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'ruta' : 'rutas'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre de la purificadora
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Ej. Purificadora El Manantial"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre del dueño
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Ej. Don Roberto"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Usuario para entrar (sin espacios)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ej. manantial"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm lowercase"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contraseña del dueño (mín. 4)
              </label>
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ej. agua2026"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dirección de la planta
            </label>
            <input
              type="text"
              value={depotAddress}
              onChange={(e) => setDepotAddress(e.target.value)}
              placeholder="Guadalajara, Jalisco"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busyKey === 'create-tenant'}
              className="min-h-[40px] rounded-xl bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {busyKey === 'create-tenant' ? 'Creando…' : 'Crear acceso'}
            </button>
          </div>
        </form>
      )}

      {/* Lista de dueños y demos */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Purificadoras con permiso en la app
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Cuando un demo vence o lo suspendes, el acceso se corta en automático
          </span>
        </div>

        <ul className="divide-y divide-slate-100">
          {tenants.map((tenant) => {
            const isEditingPass = passwordEditorId === tenant.id;
            const expInfo = formatExpirationLabel(tenant);

            return (
              <li key={tenant.id} className="p-5 space-y-3">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="text-base font-bold text-slate-900">
                        {tenant.businessName}
                      </h3>
                      <span className="text-xs text-slate-400">·</span>
                      <span
                        className={`text-xs font-semibold ${
                          !tenant.isActive || expInfo.expired
                            ? 'text-red-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {!tenant.isActive
                          ? 'Suspendido'
                          : expInfo.expired
                            ? 'Demo vencida'
                            : 'Activo'}
                      </span>
                      {!tenant.hasPassword && (
                        <>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-semibold text-amber-700">
                            Sin contraseña aún
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-xs text-slate-600">
                      Dueño: <strong>{tenant.ownerName}</strong> · Usuario:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {tenant.username}
                      </span>{' '}
                      ·{' '}
                      <span
                        className={`font-medium ${
                          expInfo.expired ? 'text-red-700' : 'text-sky-700'
                        }`}
                      >
                        {expInfo.label}
                      </span>
                    </p>

                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Rutas usadas: {tenant.routeCount} de {tenant.maxRoutes} permitidas ·{' '}
                      {tenant.driverCount} chalanes · {tenant.clientCount} clientes
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
                      <RouteIcon className="h-3.5 w-3.5 text-sky-600" />
                      <select
                        value={tenant.maxRoutes}
                        disabled={busyKey === `routes-${tenant.id}`}
                        onChange={async (e) => {
                          const nextMax = Number(e.target.value);
                          setBusyKey(`routes-${tenant.id}`);
                          setErrorMsg(null);
                          setSuccessMsg(null);
                          try {
                            await onUpdateTenant(tenant.id, {maxRoutes: nextMax});
                            setSuccessMsg(
                              `${tenant.businessName} ahora tiene permiso para ${nextMax} ruta(s).`,
                            );
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error
                                ? err.message
                                : 'No se pudo cambiar el límite de rutas.',
                            );
                          } finally {
                            setBusyKey(null);
                          }
                        }}
                        className="bg-transparent font-semibold text-slate-900 focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 8, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'ruta' : 'rutas'}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      disabled={busyKey === `ext-${tenant.id}`}
                      onClick={async () => {
                        setBusyKey(`ext-${tenant.id}`);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        try {
                          await onUpdateTenant(tenant.id, {extendDays: 30});
                          setSuccessMsg(`Se sumaron 30 días de demo a ${tenant.businessName}.`);
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'No se pudieron sumar 30 días.',
                          );
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      +30 días
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `plan-${tenant.id}`}
                      onClick={async () => {
                        setBusyKey(`plan-${tenant.id}`);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        const toPaid = tenant.planType === 'demo';
                        try {
                          await onUpdateTenant(tenant.id, {
                            planType: toPaid ? 'paid' : 'demo',
                            demoDays: toPaid ? undefined : 30,
                          });
                          setSuccessMsg(
                            toPaid
                              ? `${tenant.businessName} quedó con licencia fija sin vencimiento.`
                              : `${tenant.businessName} pasó a Demo de 30 días.`,
                          );
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'No se pudo cambiar el plan.',
                          );
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {tenant.planType === 'demo' ? 'Hacer fijo' : 'Poner Demo 30d'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPasswordEditorId(isEditingPass ? null : tenant.id);
                        setNextTenantPassword('');
                      }}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                        !tenant.hasPassword
                          ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5 text-sky-600" />
                      {tenant.hasPassword ? 'Contraseña' : 'Asignar contraseña'}
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `toggle-${tenant.id}`}
                      onClick={async () => {
                        setBusyKey(`toggle-${tenant.id}`);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        try {
                          await onUpdateTenant(tenant.id, {isActive: !tenant.isActive});
                          setSuccessMsg(
                            tenant.isActive
                              ? `${tenant.businessName} fue suspendido.`
                              : `${tenant.businessName} quedó activo otra vez.`,
                          );
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'No se pudo cambiar el estado.',
                          );
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border whitespace-nowrap ${
                        tenant.isActive
                          ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {tenant.isActive ? (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Suspender
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Reactivar
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isEditingPass && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <input
                      type="text"
                      value={nextTenantPassword}
                      onChange={(e) => setNextTenantPassword(e.target.value)}
                      placeholder={`Nueva contraseña para @${tenant.username} (mín. 4 caracteres)`}
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordEditorId(null);
                          setNextTenantPassword('');
                        }}
                        className="min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `pass-${tenant.id}`}
                        onClick={() => void handleSaveTenantPassword(tenant)}
                        className="min-h-[38px] rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Guardar contraseña
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
