import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  BarChart3,
  Droplets,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  Route as RouteIcon,
  Users,
} from 'lucide-react';
import {ClientFormModal} from './components/ClientFormModal.tsx';
import {ClientsView} from './components/ClientsView.tsx';
import {CustomerTrackingView} from './components/CustomerTrackingView.tsx';
import {DriverRouteView} from './components/DriverRouteView.tsx';
import {MasterDashboardView} from './components/MasterDashboardView.tsx';
import {OfflineIndicator} from './components/OfflineIndicator.tsx';
import {OwnerDashboardView} from './components/OwnerDashboardView.tsx';
import {PWAInstallButton} from './components/PWAInstallButton.tsx';
import {StaffAccessGate} from './components/StaffAccessGate.tsx';
import {useOnlineStatus} from './hooks/useOnlineStatus.ts';
import type {
  AppStateSnapshot,
  AppTab,
  AuthStatusResponse,
  Client,
  DepotInfo,
  Driver,
  PaymentMethod,
  StaffSession,
  TenantPlanType,
  Visit,
} from './types.ts';
import {apiUrl} from './utils/api.ts';
import {getTodayDateStr} from './utils/format.ts';

const CACHE_KEY = 'bluerock_cached_state';
const QUEUE_KEY = 'bluerock_offline_queue';

interface QueuedRequest {
  id: string;
  url: string;
  method: 'POST' | 'PATCH';
  body: unknown;
}

const DEFAULT_DEPOT: DepotInfo = {
  name: 'Planta Purificadora Blue Rock',
  address: 'Av. Mariano Otero 1840, Jardines del Bosque, Guadalajara, Jal.',
  lat: 20.6612,
  lng: -103.3792,
};

const DEFAULT_SNAPSHOT: AppStateSnapshot = {
  tenant: null,
  routes: [],
  trucks: [],
  drivers: [],
  clients: [],
  visits: {},
  masterTenants: [],
};

function readOfflineQueue(): QueuedRequest[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QueuedRequest[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function writeOfflineQueue(items: QueuedRequest[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage write errors
  }
}

export default function App() {
  const {initialTrackParam, initialBizParam, initialMasterDoor} = useMemo(() => {
    if (typeof window === 'undefined') {
      return {initialTrackParam: '', initialBizParam: '', initialMasterDoor: false};
    }
    const params = new URLSearchParams(window.location.search);
    const hasLlave = params.has('llave') || params.has('admin');
    return {
      initialTrackParam: (params.get('track') || '').trim().toUpperCase(),
      initialBizParam: (params.get('biz') || '').trim().toLowerCase(),
      initialMasterDoor: hasLlave,
    };
  }, []);

  const [tab, setTab] = useState<AppTab>(initialTrackParam ? 'cliente' : 'ruta');
  const [trackingCodeFocus, setTrackingCodeFocus] = useState<string>(initialTrackParam);
  const [masterDoorOpen, setMasterDoorOpen] = useState<boolean>(initialMasterDoor);

  // Staff auth token lives strictly in memory (never in localStorage)
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<AppStateSnapshot>(DEFAULT_SNAPSHOT);
  const [loading, setLoading] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [pendingQueue, setPendingQueue] = useState<QueuedRequest[]>(() => readOfflineQueue());
  const [actionError, setActionError] = useState<string | null>(null);

  const [clientModal, setClientModal] = useState<{open: boolean; client: Client | null}>({
    open: false,
    client: null,
  });

  const isOnline = useOnlineStatus();
  const flushingRef = useRef(false);
  const headerTapCountRef = useRef(0);
  const headerTapTimerRef = useRef<number | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/auth/status'));
      if (res.ok) {
        const data = (await res.json()) as AuthStatusResponse;
        setAuthStatus(data);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const handleRevokeOrLogout = useCallback(
    (notice?: string) => {
      setStaffSession(null);
      setSnapshot(DEFAULT_SNAPSHOT);
      setClientModal({open: false, client: null});
      setMasterDoorOpen(false);
      try {
        localStorage.removeItem(CACHE_KEY);
      } catch {
        // Ignore storage errors
      }
      setRevokedNotice(notice || null);
      void fetchAuthStatus();
    },
    [fetchAuthStatus],
  );

  const applySnapshot = useCallback((next: AppStateSnapshot) => {
    setSnapshot(next);
    setSyncVersion((v) => v + 1);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const fetchState = useCallback(async () => {
    if (!staffSession) return;
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/state'), {
        headers: {
          Authorization: `Bearer ${staffSession.token}`,
        },
      });
      if (res.status === 401 || res.status === 403) {
        const payload = (await res.json().catch(() => ({}))) as {error?: string};
        handleRevokeOrLogout(
          payload.error || 'Tu acceso venció o fue suspendido.',
        );
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as AppStateSnapshot;
      applySnapshot(data);
    } catch {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as AppStateSnapshot;
          if (cached && Array.isArray(cached.routes)) {
            setSnapshot(cached);
          }
        }
      } catch {
        // Ignore cache errors
      }
    } finally {
      setLoading(false);
    }
  }, [staffSession, applySnapshot, handleRevokeOrLogout]);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  // Authenticated fetch + scoped SSE real-time sync using short-lived one-time ticket
  useEffect(() => {
    if (!staffSession) return;

    void fetchState();
    let cancelled = false;
    let es: EventSource | null = null;

    const connectSse = async () => {
      try {
        const ticketRes = await fetch(apiUrl('/api/auth/sse-ticket'), {
          method: 'POST',
          headers: {Authorization: `Bearer ${staffSession.token}`},
        });
        if (ticketRes.status === 401 || ticketRes.status === 403) {
          handleRevokeOrLogout('Tu acceso venció o fue bloqueado.');
          return;
        }
        if (!ticketRes.ok || cancelled) return;
        const {ticket} = (await ticketRes.json()) as {ticket: string};
        if (cancelled || !ticket) return;

        es = new EventSource(apiUrl(`/api/events?ticket=${encodeURIComponent(ticket)}`));
        es.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data) as AppStateSnapshot;
            if (parsed && Array.isArray(parsed.routes)) {
              applySnapshot(parsed);
              setLoading(false);
            }
          } catch {
            // Ignore malformed event payloads
          }
        };
        es.addEventListener('auth_revoked', () => {
          handleRevokeOrLogout(
            'Tu acceso venció, fue suspendido o cambió la contraseña.',
          );
        });
      } catch {
        // Ignore offline SSE errors
      }
    };

    void connectSse();

    return () => {
      cancelled = true;
      es?.close();
    };
  }, [staffSession, fetchState, applySnapshot, handleRevokeOrLogout]);

  // Flush queued driver updates automatically once connection returns
  useEffect(() => {
    if (!staffSession || !isOnline || pendingQueue.length === 0 || flushingRef.current) return;

    const flush = async () => {
      flushingRef.current = true;
      const remaining: QueuedRequest[] = [];
      for (const item of pendingQueue) {
        try {
          const res = await fetch(apiUrl(item.url), {
            method: item.method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${staffSession.token}`,
            },
            body: JSON.stringify(item.body),
          });
          if (res.status === 401 || res.status === 403) {
            flushingRef.current = false;
            handleRevokeOrLogout('Tu sesión venció o fue bloqueada al sincronizar.');
            return;
          }
          if (!res.ok && res.status >= 500) {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
      }
      writeOfflineQueue(remaining);
      setPendingQueue(remaining);
      flushingRef.current = false;
      if (remaining.length < pendingQueue.length) {
        await fetchState();
      }
    };

    void flush();
  }, [staffSession, isOnline, pendingQueue, fetchState, handleRevokeOrLogout]);

  const enqueueRequest = useCallback((url: string, method: 'POST' | 'PATCH', body: unknown) => {
    const nextItem: QueuedRequest = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      url,
      method,
      body,
    };
    setPendingQueue((prev) => {
      const updated = [...prev, nextItem];
      writeOfflineQueue(updated);
      return updated;
    });
  }, []);

  const authFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      if (!staffSession) {
        throw new Error('Sesión no iniciada.');
      }
      const headers = new Headers(init?.headers || {});
      headers.set('Authorization', `Bearer ${staffSession.token}`);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(apiUrl(url), {...init, headers});
      if (res.status === 401) {
        const data = (await res.json().catch(() => ({}))) as {error?: string};
        handleRevokeOrLogout(
          data.error || 'Tu acceso fue bloqueado o venció. Inicia sesión otra vez.',
        );
        throw new Error(data.error || 'Sesión inválida.');
      }
      return res;
    },
    [staffSession, handleRevokeOrLogout],
  );

  // Operational actions (Owner / Driver)
  const handleRecordVisit = useCallback(
    async (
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
    ) => {
      if (!staffSession || staffSession.role === 'master') return;
      const dateStr = getTodayDateStr();
      const body = {clientId, dateStr, ...payload};

      setSnapshot((prev) => {
        const visitId = `${clientId}_${dateStr}`;
        const prevVisit = prev.visits[visitId];
        const clientObj = prev.clients.find((c) => c.id === clientId);
        const routeObj = clientObj ? prev.routes.find((r) => r.id === clientObj.routeId) : undefined;

        const nextClients = prev.clients.map((c) => {
          if (c.id !== clientId) return c;
          let creditBalance = c.creditBalance;
          let borrowedGarrafones = c.borrowedGarrafones;
          if (prevVisit?.status === 'entregado') {
            creditBalance = Math.max(
              0,
              creditBalance - Math.max(0, prevVisit.amountCharged - prevVisit.amountPaid),
            );
            borrowedGarrafones = Math.max(
              0,
              borrowedGarrafones - (prevVisit.garrafonesDelivered - prevVisit.garrafonesReturned),
            );
          }
          if (payload.status === 'entregado') {
            creditBalance = Math.max(
              0,
              creditBalance + Math.max(0, payload.amountCharged - payload.amountPaid),
            );
            borrowedGarrafones = Math.max(
              0,
              borrowedGarrafones + (payload.garrafonesDelivered - payload.garrafonesReturned),
            );
          }
          return {...c, creditBalance, borrowedGarrafones};
        });

        const nextVisit: Visit = {
          id: visitId,
          tenantId: staffSession.tenantId,
          clientId,
          routeId: clientObj?.routeId || '',
          dateStr,
          driverId:
            staffSession.role === 'driver'
              ? staffSession.driverId
              : routeObj?.assignedDriverId ?? null,
          truckId: routeObj?.assignedTruckId ?? null,
          status: payload.status,
          garrafonesDelivered: payload.status === 'entregado' ? payload.garrafonesDelivered : 0,
          garrafonesReturned: payload.status === 'entregado' ? payload.garrafonesReturned : 0,
          amountCharged: payload.status === 'entregado' ? payload.amountCharged : 0,
          amountPaid: payload.status === 'entregado' ? payload.amountPaid : 0,
          paymentMethod: payload.paymentMethod,
          note: payload.note,
          requestedByClient: prevVisit?.requestedByClient ?? false,
          requestedQty: prevVisit?.requestedQty,
          updatedAt: Date.now(),
        };

        return {
          ...prev,
          clients: nextClients,
          visits: {...prev.visits, [visitId]: nextVisit},
        };
      });

      if (!navigator.onLine) {
        enqueueRequest('/api/visits', 'POST', body);
        return;
      }

      try {
        const res = await authFetch('/api/visits', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {error?: string};
          setActionError(data.error || 'No se pudo guardar la entrega.');
          return;
        }
        await fetchState();
      } catch {
        if (!navigator.onLine) {
          enqueueRequest('/api/visits', 'POST', body);
        }
      }
    },
    [staffSession, authFetch, enqueueRequest, fetchState],
  );

  const handleReorderStops = useCallback(
    async (orderedIds: string[]) => {
      if (!staffSession) return;
      setSnapshot((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => {
          const idx = orderedIds.indexOf(c.id);
          return idx >= 0 ? {...c, orderIndex: idx + 1} : c;
        }),
      }));

      if (!navigator.onLine) {
        enqueueRequest('/api/clients/reorder', 'POST', {orderedIds});
        return;
      }

      try {
        const res = await authFetch('/api/clients/reorder', {
          method: 'POST',
          body: JSON.stringify({orderedIds}),
        });
        if (res.ok) await fetchState();
      } catch {
        if (!navigator.onLine) {
          enqueueRequest('/api/clients/reorder', 'POST', {orderedIds});
        }
      }
    },
    [staffSession, authFetch, enqueueRequest, fetchState],
  );

  const handleUpdateRouteLocation = useCallback(
    async (routeId: string, payload: {isSharingLocation?: boolean; lat?: number; lng?: number}) => {
      if (!staffSession) return;
      setSnapshot((prev) => ({
        ...prev,
        routes: prev.routes.map((r) =>
          r.id === routeId ? {...r, ...payload, updatedAt: Date.now()} : r,
        ),
      }));

      if (!navigator.onLine) {
        enqueueRequest(`/api/routes/${routeId}/location`, 'PATCH', payload);
        return;
      }

      try {
        const res = await authFetch(`/api/routes/${routeId}/location`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (res.ok) await fetchState();
      } catch {
        if (!navigator.onLine) {
          enqueueRequest(`/api/routes/${routeId}/location`, 'PATCH', payload);
        }
      }
    },
    [staffSession, authFetch, enqueueRequest, fetchState],
  );

  const handleSaveClient = useCallback(
    async (
      payload: Omit<Client, 'id' | 'tenantId' | 'trackingCode' | 'orderIndex'>,
      existingId?: string,
    ) => {
      const url = existingId ? `/api/clients/${existingId}` : '/api/clients';
      const method = existingId ? 'PUT' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo guardar el cliente.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleResolveLocation = useCallback(
    async (
      input: string,
    ): Promise<{lat: number; lng: number; address: string; colonia: string}> => {
      const res = await authFetch('/api/utils/resolve-location', {
        method: 'POST',
        body: JSON.stringify({input}),
      });
      const data = (await res.json()) as {
        lat?: number;
        lng?: number;
        address?: string;
        colonia?: string;
        error?: string;
      };
      if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') {
        throw new Error(data.error || 'No se pudo leer esa ubicación.');
      }
      return {
        lat: data.lat,
        lng: data.lng,
        address: data.address || '',
        colonia: data.colonia || '',
      };
    },
    [authFetch],
  );

  const handleReverseGeocode = useCallback(
    async (lat: number, lng: number): Promise<{address: string; colonia: string}> => {
      const res = await authFetch(
        `/api/utils/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
      );
      if (!res.ok) {
        return {address: '', colonia: ''};
      }
      const data = (await res.json()) as {address?: string; colonia?: string};
      return {
        address: data.address || '',
        colonia: data.colonia || '',
      };
    },
    [authFetch],
  );

  const handleDeleteClient = useCallback(
    async (client: Client) => {
      setActionError(null);
      try {
        const res = await authFetch(`/api/clients/${client.id}`, {method: 'DELETE'});
        const data = (await res.json().catch(() => ({}))) as {error?: string};
        if (!res.ok) {
          setActionError(data.error || 'No se pudo eliminar el cliente.');
          return;
        }
        await fetchState();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'No se pudo eliminar el cliente.');
      }
    },
    [authFetch, fetchState],
  );

  const handleAbonar = useCallback(
    async (clientId: string, amount: number) => {
      setActionError(null);
      try {
        const res = await authFetch(`/api/clients/${clientId}/abono`, {
          method: 'POST',
          body: JSON.stringify({amount}),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {error?: string};
          setActionError(data.error || 'No se pudo registrar el abono.');
          return;
        }
        await fetchState();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'No se pudo registrar el abono.');
      }
    },
    [authFetch, fetchState],
  );

  // Owner route / truck / driver management
  const handleCreateRoute = useCallback(
    async (name: string) => {
      const res = await authFetch('/api/owner/routes', {
        method: 'POST',
        body: JSON.stringify({name}),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo crear la ruta.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleUpdateRoute = useCallback(
    async (
      routeId: string,
      payload: {name?: string; assignedDriverId?: string | null; assignedTruckId?: string | null},
    ) => {
      const res = await authFetch(`/api/owner/routes/${routeId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo actualizar la ruta.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleCreateTruck = useCallback(
    async (payload: {name: string; plates: string}) => {
      const res = await authFetch('/api/owner/trucks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo agregar la camioneta.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleToggleTruckActive = useCallback(
    async (truckId: string, isActive: boolean) => {
      const res = await authFetch(`/api/owner/trucks/${truckId}`, {
        method: 'PATCH',
        body: JSON.stringify({isActive}),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo actualizar la camioneta.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleCreateDriver = useCallback(
    async (payload: {name: string; phone: string}) => {
      const res = await authFetch('/api/owner/drivers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {driver?: Driver; accessCode?: string; error?: string};
      if (!res.ok || !data.driver || !data.accessCode) {
        throw new Error(data.error || 'No se pudo crear el repartidor.');
      }
      await fetchState();
      return {driver: data.driver, accessCode: data.accessCode};
    },
    [authFetch, fetchState],
  );

  const handleToggleDriverActive = useCallback(
    async (driverId: string, isActive: boolean) => {
      const res = await authFetch(`/api/owner/drivers/${driverId}`, {
        method: 'PATCH',
        body: JSON.stringify({isActive}),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {error?: string};
        throw new Error(data.error || 'No se pudo actualizar el acceso.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleRotateDriverCode = useCallback(
    async (driverId: string) => {
      const res = await authFetch(`/api/owner/drivers/${driverId}/rotate-code`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {driver?: Driver; accessCode?: string; error?: string};
      if (!res.ok || !data.driver || !data.accessCode) {
        throw new Error(data.error || 'No se pudo generar el código.');
      }
      await fetchState();
      return {driver: data.driver, accessCode: data.accessCode};
    },
    [authFetch, fetchState],
  );

  const handleResetDemoData = useCallback(async () => {
    const res = await authFetch('/api/owner/reset-demo', {method: 'POST'});
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      setActionError(data.error || 'No se pudieron limpiar los datos de prueba.');
      return;
    }
    await fetchState();
  }, [authFetch, fetchState]);

  // Master Access Key actions
  const handleCreateTenant = useCallback(
    async (payload: {
      businessName: string;
      ownerName: string;
      username: string;
      password: string;
      maxRoutes: number;
      planType: TenantPlanType;
      demoDays: number;
      depotAddress: string;
    }) => {
      const res = await authFetch('/api/master/tenants', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo crear el dueño.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleUpdateTenant = useCallback(
    async (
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
    ) => {
      const res = await authFetch(`/api/master/tenants/${tenantId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo actualizar la purificadora.');
      }
      await fetchState();
    },
    [authFetch, fetchState],
  );

  const handleChangeMasterKey = useCallback(
    async (currentKey: string, newKey: string) => {
      const res = await authFetch('/api/master/change-key', {
        method: 'POST',
        body: JSON.stringify({currentKey, newKey}),
      });
      const data = (await res.json()) as {token?: string; error?: string};
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'No se pudo cambiar la llave.');
      }
      setStaffSession({
        role: 'master',
        token: data.token,
      });
    },
    [authFetch],
  );

  const availableTrackingCodes = useMemo(
    () =>
      staffSession && staffSession.role !== 'master'
        ? snapshot.clients.map((c) => ({code: c.trackingCode, name: c.name}))
        : [],
    [staffSession, snapshot.clients],
  );

  const navItems = useMemo(() => {
    if (!staffSession) {
      return [
        {id: 'ruta' as AppTab, label: 'Acceso', icon: RouteIcon},
        {id: 'cliente' as AppTab, label: 'Vista Cliente', icon: MapPin},
      ];
    }
    if (staffSession.role === 'master') {
      return [
        {id: 'maestro' as AppTab, label: 'Permisos y Demos', icon: KeyRound},
        {id: 'cliente' as AppTab, label: 'Vista Cliente', icon: MapPin},
      ];
    }
    if (staffSession.role === 'driver') {
      return [
        {id: 'ruta' as AppTab, label: 'Mi Ruta', icon: RouteIcon},
        {id: 'cliente' as AppTab, label: 'Vista Cliente', icon: MapPin},
      ];
    }
    return [
      {id: 'ruta' as AppTab, label: 'Ruta de hoy', icon: RouteIcon},
      {id: 'clientes' as AppTab, label: 'Clientes', icon: Users},
      {id: 'corte' as AppTab, label: 'Corte y Caja', icon: BarChart3},
      {id: 'cliente' as AppTab, label: 'Vista Cliente', icon: MapPin},
    ];
  }, [staffSession]);

  const activeTab: AppTab = useMemo(() => {
    if (tab === 'cliente') return 'cliente';
    if (!staffSession) return 'ruta';
    if (staffSession.role === 'master') return 'maestro';
    if (staffSession.role === 'driver') return 'ruta';
    if (tab === 'maestro') return 'ruta';
    return tab;
  }, [tab, staffSession]);

  const activeDepot = snapshot.tenant?.depot || DEFAULT_DEPOT;

  const handleHeaderBrandClick = () => {
    if (!staffSession) {
      headerTapCountRef.current += 1;
      if (headerTapTimerRef.current) {
        window.clearTimeout(headerTapTimerRef.current);
      }
      if (headerTapCountRef.current >= 5) {
        headerTapCountRef.current = 0;
        setTab('ruta');
        setMasterDoorOpen(true);
        return;
      }
      headerTapTimerRef.current = window.setTimeout(() => {
        headerTapCountRef.current = 0;
      }, 2500);
    }
    setTab(staffSession?.role === 'master' ? 'maestro' : 'ruta');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={handleHeaderBrandClick}
            className="flex items-center gap-2.5 text-left shrink-0 select-none"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <Droplets className="h-5 w-5" />
            </span>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 block leading-none">
                {snapshot.tenant?.businessName ||
                  (staffSession?.role === 'master' ? 'Control Maestro' : 'Blue Rock')}
              </span>
              <span className="text-[11px] font-medium text-slate-500 block leading-tight mt-0.5">
                {staffSession?.role === 'master'
                  ? 'Dueños, rutas y demos'
                  : staffSession?.role === 'driver'
                    ? `Chalán · ${staffSession.driverName}`
                    : staffSession?.role === 'owner'
                      ? `Dueño · @${staffSession.username}`
                      : 'Purificadora · Reparto GDL'}
              </span>
            </div>
          </button>

          {/* Zone 2: Single-line navigation tabs (desktop/tablet) */}
          <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-50 text-sky-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary CTA + session actions */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>

            {staffSession && (
              <>
                {staffSession.role !== 'master' && snapshot.routes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setClientModal({open: true, client: null})}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Nuevo cliente</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleRevokeOrLogout()}
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Salir</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
        {actionError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="font-semibold underline shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {activeTab === 'cliente' ? (
          <CustomerTrackingView
            initialCode={trackingCodeFocus}
            availableCodes={availableTrackingCodes}
            syncVersion={syncVersion}
          />
        ) : !staffSession ? (
          <StaffAccessGate
            authStatus={authStatus}
            initialBizParam={initialBizParam}
            masterDoorOpen={masterDoorOpen}
            onOpenMasterDoor={() => setMasterDoorOpen(true)}
            onCloseMasterDoor={() => setMasterDoorOpen(false)}
            revokedNotice={revokedNotice}
            onServerUrlSaved={() => {
              void fetchAuthStatus();
            }}
            onAuthenticated={(session) => {
              setRevokedNotice(null);
              setMasterDoorOpen(false);
              setStaffSession(session);
              setTab(session.role === 'master' ? 'maestro' : 'ruta');
            }}
            onOpenCustomerView={() => setTab('cliente')}
          />
        ) : staffSession.role === 'master' ? (
          <MasterDashboardView
            masterSource={authStatus?.masterSource || 'claimed'}
            tenants={snapshot.masterTenants || []}
            onCreateTenant={handleCreateTenant}
            onUpdateTenant={handleUpdateTenant}
            onChangeMasterKey={handleChangeMasterKey}
          />
        ) : loading && snapshot.routes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Cargando ruta y clientes…
          </div>
        ) : activeTab === 'ruta' ? (
          <DriverRouteView
            depot={activeDepot}
            routes={snapshot.routes}
            trucks={snapshot.trucks}
            drivers={snapshot.drivers}
            clients={snapshot.clients}
            visits={snapshot.visits}
            isDriverView={staffSession.role === 'driver'}
            onRecordVisit={handleRecordVisit}
            onReorderStops={handleReorderStops}
            onUpdateRouteLocation={handleUpdateRouteLocation}
            onEditClient={(client) => setClientModal({open: true, client})}
          />
        ) : activeTab === 'clientes' ? (
          <ClientsView
            clients={snapshot.clients}
            routes={snapshot.routes}
            drivers={snapshot.drivers}
            onAddClient={() => setClientModal({open: true, client: null})}
            onEditClient={(client) => setClientModal({open: true, client})}
            onDeleteClient={handleDeleteClient}
            onAbonar={handleAbonar}
            onOpenTracking={(code) => {
              setTrackingCodeFocus(code);
              setTab('cliente');
            }}
          />
        ) : (
          snapshot.tenant && (
            <OwnerDashboardView
              tenant={snapshot.tenant}
              routes={snapshot.routes}
              trucks={snapshot.trucks}
              drivers={snapshot.drivers}
              clients={snapshot.clients}
              visits={snapshot.visits}
              onAbonar={handleAbonar}
              onCreateRoute={handleCreateRoute}
              onUpdateRoute={handleUpdateRoute}
              onCreateTruck={handleCreateTruck}
              onToggleTruckActive={handleToggleTruckActive}
              onCreateDriver={handleCreateDriver}
              onToggleDriverActive={handleToggleDriverActive}
              onRotateDriverCode={handleRotateDriverCode}
              onResetDemoData={handleResetDemoData}
            />
          )
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Blue Rock · Agua purificada en Guadalajara</span>
          <span>
            Mapas libres con{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-700"
            >
              OpenStreetMap
            </a>{' '}
            · Navegación directa con Waze y Maps
          </span>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegación móvil"
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-2 py-1.5 grid gap-1 ${
          navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-2'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition-colors ${
                active ? 'bg-sky-50 text-sky-800' : 'text-slate-600'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator pendingSyncCount={pendingQueue.length} />

      {staffSession && staffSession.role !== 'master' && (
        <ClientFormModal
          open={clientModal.open}
          client={clientModal.client}
          routes={snapshot.routes}
          defaultCoords={{lat: activeDepot.lat, lng: activeDepot.lng}}
          onClose={() => setClientModal({open: false, client: null})}
          onSave={handleSaveClient}
          onResolveLocation={handleResolveLocation}
          onReverseGeocode={handleReverseGeocode}
        />
      )}
    </div>
  );
}
