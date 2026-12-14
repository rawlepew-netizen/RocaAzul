import crypto from 'crypto';
import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import type {
  AppStateSnapshot,
  AuthStatusResponse,
  Client,
  DeliveryRoute,
  DeliveryStatus,
  DepotInfo,
  Driver,
  PaymentMethod,
  Shift,
  TenantPlanType,
  TenantSummary,
  Truck,
  Visit,
} from './src/types.ts';
import {extractCoordsFromText, extractFirstHttpsUrl} from './src/utils/locationParser.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'bluerock-store.json');

interface StoredSecret {
  salt: string;
  hash: string;
}

interface StoredTenant {
  id: string;
  businessName: string;
  ownerName: string;
  username: string;
  passwordHash?: StoredSecret;
  isActive: boolean;
  planType: TenantPlanType;
  expiresAt: number | null;
  maxRoutes: number;
  tokenVersion: number;
  depot: DepotInfo;
  createdAt: number;
}

interface StoredDriver {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  isActive: boolean;
  tokenVersion: number;
  accessCodeHash?: StoredSecret;
}

interface PersistedStore {
  sessionSecret?: string;
  masterKeyHash?: StoredSecret;
  masterTokenVersion: number;
  tenants: StoredTenant[];
  routes: DeliveryRoute[];
  trucks: Truck[];
  drivers: StoredDriver[];
  clients: Client[];
  visits: Record<string, Visit>;
}

type VerifiedStaffAuth =
  | {role: 'master'; ver: number}
  | {role: 'owner'; tenantId: string; ver: number}
  | {role: 'driver'; tenantId: string; driverId: string; ver: number};

interface AuthedRequest extends Request {
  staffAuth?: VerifiedStaffAuth;
}

interface SseSubscription {
  res: Response;
  auth: VerifiedStaffAuth;
}

interface SseTicketEntry {
  auth: VerifiedStaffAuth;
  exp: number;
}

function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayIsoWeekday(): number {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
}

function hashSecret(secret: string, salt?: string): StoredSecret {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, useSalt, 32).toString('hex');
  return {salt: useSalt, hash: derived};
}

function verifySecretAgainstStored(secret: string, stored: StoredSecret): boolean {
  const attempt = crypto.scryptSync(secret, stored.salt, 32);
  const actual = Buffer.from(stored.hash, 'hex');
  if (attempt.length !== actual.length) return false;
  return crypto.timingSafeEqual(attempt, actual);
}

function createInitialStore(): PersistedStore {
  const today = todayIsoWeekday();
  const otherDay = today === 1 ? 4 : 1;
  const thirdDay = today === 3 ? 6 : 3;
  const allWeek = [1, 2, 3, 4, 5, 6];
  const todayStr = todayDateStr();
  const now = Date.now();
  const tenantId = 'tenant-bluerock';

  const tenants: StoredTenant[] = [
    {
      id: tenantId,
      businessName: 'Blue Rock Guadalajara',
      ownerName: 'Patrón Blue Rock',
      username: 'bluerock',
      isActive: true,
      planType: 'paid',
      expiresAt: null,
      maxRoutes: 2,
      tokenVersion: 1,
      depot: {
        name: 'Planta Purificadora Blue Rock',
        address: 'Av. Mariano Otero 1840, Jardines del Bosque, Guadalajara, Jal.',
        lat: 20.6612,
        lng: -103.3792,
      },
      createdAt: now,
    },
  ];

  const trucks: Truck[] = [
    {
      id: 'trk-1',
      tenantId,
      name: 'Camioneta 01',
      plates: 'JLS-482',
      isActive: true,
    },
    {
      id: 'trk-2',
      tenantId,
      name: 'Camioneta 02',
      plates: 'JMT-915',
      isActive: true,
    },
  ];

  const drivers: StoredDriver[] = [
    {
      id: 'drv-1',
      tenantId,
      name: 'Beto Hernández',
      phone: '3314208891',
      isActive: true,
      tokenVersion: 1,
    },
    {
      id: 'drv-2',
      tenantId,
      name: 'Chuy Morales',
      phone: '3321904412',
      isActive: true,
      tokenVersion: 1,
    },
  ];

  const routes: DeliveryRoute[] = [
    {
      id: 'rte-1',
      tenantId,
      name: 'Ruta 1 · Chapalita y Americana',
      assignedDriverId: 'drv-1',
      assignedTruckId: 'trk-1',
      isSharingLocation: true,
      lat: 20.6698,
      lng: -103.3845,
      updatedAt: now,
    },
    {
      id: 'rte-2',
      tenantId,
      name: 'Ruta 2 · Providencia y Santa Tere',
      assignedDriverId: 'drv-2',
      assignedTruckId: 'trk-2',
      isSharingLocation: false,
      lat: 20.6845,
      lng: -103.3721,
      updatedAt: now,
    },
  ];

  const clients: Client[] = [
    {
      id: 'cli-1',
      tenantId,
      trackingCode: 'BR-101',
      name: 'Doña Lupita · Abarrotes El Refugio',
      phone: '3312849011',
      address: 'Av. Guadalupe 1420',
      colonia: 'Chapalita',
      references: 'Portón azul junto a la papelería, tocar timbre dos veces',
      shift: 'manana',
      days: allWeek,
      routeId: 'rte-1',
      orderIndex: 1,
      lat: 20.6656,
      lng: -103.3976,
      hasLocation: true,
      pricePerGarrafon: 42,
      defaultQty: 4,
      borrowedGarrafones: 4,
      creditBalance: 0,
    },
    {
      id: 'cli-2',
      tenantId,
      trackingCode: 'BR-102',
      name: 'Lonchería La Tapatía',
      phone: '3334901122',
      address: 'Calle Libertad 1785',
      colonia: 'Americana',
      references: 'Cortina verde, recibir por la cocina lateral',
      shift: 'manana',
      days: allWeek,
      routeId: 'rte-1',
      orderIndex: 2,
      lat: 20.6728,
      lng: -103.3688,
      hasLocation: true,
      pricePerGarrafon: 40,
      defaultQty: 5,
      borrowedGarrafones: 6,
      creditBalance: 120,
    },
    {
      id: 'cli-3',
      tenantId,
      trackingCode: 'BR-103',
      name: 'Familia Navarro',
      phone: '3318776543',
      address: 'Av. Chapultepec Sur 412',
      colonia: 'Americana',
      references: 'Edificio de ladrillo, dejar con el portero si no bajamos',
      shift: 'manana',
      days: [today, otherDay, thirdDay],
      routeId: 'rte-1',
      orderIndex: 3,
      lat: 20.6742,
      lng: -103.3682,
      hasLocation: true,
      pricePerGarrafon: 42,
      defaultQty: 2,
      borrowedGarrafones: 2,
      creditBalance: 0,
    },
    {
      id: 'cli-4',
      tenantId,
      trackingCode: 'BR-104',
      name: 'Estética Vicky',
      phone: '3319920045',
      address: 'Calle Manuel Acuña 2130',
      colonia: 'Ladrón de Guevara',
      references: 'Casa blanca con macetas afuera',
      shift: 'manana',
      days: [today, thirdDay],
      routeId: 'rte-1',
      orderIndex: 4,
      lat: 20.6869,
      lng: -103.3766,
      hasLocation: true,
      pricePerGarrafon: 42,
      defaultQty: 2,
      borrowedGarrafones: 2,
      creditBalance: 42,
    },
    {
      id: 'cli-5',
      tenantId,
      trackingCode: 'BR-105',
      name: 'Taquería Los Altos',
      phone: '3315667890',
      address: 'Calle Juan Álvarez 1450',
      colonia: 'Santa Tere',
      references: 'Esquina con Andrés Terán, entrar por el zaguán café',
      shift: 'tarde',
      days: allWeek,
      routeId: 'rte-2',
      orderIndex: 1,
      lat: 20.6844,
      lng: -103.3629,
      hasLocation: true,
      pricePerGarrafon: 38,
      defaultQty: 6,
      borrowedGarrafones: 8,
      creditBalance: 0,
    },
    {
      id: 'cli-6',
      tenantId,
      trackingCode: 'BR-106',
      name: 'Consultorio Dental Minerva',
      phone: '3324558812',
      address: 'Av. Vallarta 2590',
      colonia: 'Arcos Vallarta',
      references: 'Planta baja, recepción a mano derecha',
      shift: 'tarde',
      days: [today, otherDay],
      routeId: 'rte-1',
      orderIndex: 5,
      lat: 20.6747,
      lng: -103.3867,
      hasLocation: true,
      pricePerGarrafon: 42,
      defaultQty: 3,
      borrowedGarrafones: 3,
      creditBalance: 0,
    },
    {
      id: 'cli-7',
      tenantId,
      trackingCode: 'BR-107',
      name: 'Café Providencia',
      phone: '3316443321',
      address: 'Av. Terranova 620',
      colonia: 'Providencia',
      references: 'Local con toldo negro, tocar atrás en bodega',
      shift: 'manana',
      days: allWeek,
      routeId: 'rte-2',
      orderIndex: 2,
      lat: 20.6939,
      lng: -103.3854,
      hasLocation: true,
      pricePerGarrafon: 40,
      defaultQty: 4,
      borrowedGarrafones: 4,
      creditBalance: 80,
    },
  ];

  const visits: Record<string, Visit> = {
    [`cli-1_${todayStr}`]: {
      id: `cli-1_${todayStr}`,
      tenantId,
      clientId: 'cli-1',
      routeId: 'rte-1',
      dateStr: todayStr,
      driverId: 'drv-1',
      truckId: 'trk-1',
      status: 'entregado',
      garrafonesDelivered: 4,
      garrafonesReturned: 4,
      amountCharged: 168,
      amountPaid: 168,
      paymentMethod: 'efectivo',
      note: 'Entregado temprano al tiro',
      requestedByClient: false,
      updatedAt: now - 45 * 60 * 1000,
    },
  };

  return {
    masterTokenVersion: 1,
    tenants,
    routes,
    trucks,
    drivers,
    clients,
    visits,
  };
}

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStore & {
        creatorTokenVersion?: number;
        depot?: DepotInfo;
        clients?: Array<Client & {driverId?: string}>;
      };
      if (parsed && Array.isArray(parsed.tenants) && Array.isArray(parsed.routes)) {
        const normalizedTenants: StoredTenant[] = parsed.tenants.map((t) => ({
          ...t,
          planType: t.planType === 'demo' ? 'demo' : 'paid',
          expiresAt: typeof t.expiresAt === 'number' ? t.expiresAt : null,
        }));
        return {
          ...parsed,
          masterTokenVersion:
            typeof parsed.masterTokenVersion === 'number'
              ? parsed.masterTokenVersion
              : typeof parsed.creatorTokenVersion === 'number'
                ? parsed.creatorTokenVersion
                : 1,
          tenants: normalizedTenants,
        };
      }
      // Migrate previous single-tenant store cleanly if found
      if (parsed && parsed.depot && Array.isArray(parsed.clients) && Array.isArray(parsed.drivers)) {
        const fresh = createInitialStore();
        const tenantId = 'tenant-bluerock';
        fresh.tenants[0].depot = parsed.depot;
        fresh.clients = (parsed.clients as Array<Client & {driverId?: string}>).map((c) => {
          const {driverId: legacyDriverId, ...rest} = c;
          return {
            ...rest,
            tenantId,
            routeId: legacyDriverId === 'drv-2' ? 'rte-2' : c.routeId || 'rte-1',
          };
        });
        saveStore(fresh);
        return fresh;
      }
    }
  } catch (err) {
    console.error('Error loading persisted store, initializing fresh seed:', err);
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function saveStore(data: PersistedStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

let store: PersistedStore = loadStore();
const SESSION_SECRET = (() => {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  if (store.sessionSecret && store.sessionSecret.length >= 32) {
    return store.sessionSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  store.sessionSecret = generated;
  saveStore(store);
  return generated;
})();
const sseClients = new Set<SseSubscription>();
const sseTickets = new Map<string, SseTicketEntry>();

function toPublicDriver(d: StoredDriver): Driver {
  return {
    id: d.id,
    tenantId: d.tenantId,
    name: d.name,
    phone: d.phone,
    isActive: d.isActive,
    hasAccessCode: Boolean(d.accessCodeHash),
  };
}

const loginFailures = new Map<string, {count: number; lockedUntil: number}>();

function getRateLimitRemainingSec(key: string): number {
  const entry = loginFailures.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 1000);
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= Date.now()) {
    loginFailures.delete(key);
  }
  return 0;
}

function recordLoginFailure(key: string): void {
  const prev = loginFailures.get(key) || {count: 0, lockedUntil: 0};
  const nextCount = prev.count + 1;
  loginFailures.set(key, {
    count: nextCount,
    lockedUntil: nextCount >= 8 ? Date.now() + 60_000 : 0,
  });
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function getMasterStatus(): AuthStatusResponse {
  const envKey = (process.env.ADMIN_ACCESS_KEY || '').trim();
  if (envKey) {
    return {masterConfigured: true, masterSource: 'env'};
  }
  if (store.masterKeyHash) {
    return {masterConfigured: true, masterSource: 'claimed'};
  }
  return {masterConfigured: false, masterSource: 'unset'};
}

function verifyMasterAccessKey(accessKey: string): boolean {
  const envKey = (process.env.ADMIN_ACCESS_KEY || '').trim();
  if (envKey) {
    const attemptDigest = crypto.createHash('sha256').update(accessKey).digest();
    const expectedDigest = crypto.createHash('sha256').update(envKey).digest();
    return crypto.timingSafeEqual(attemptDigest, expectedDigest);
  }
  if (!store.masterKeyHash) return false;
  return verifySecretAgainstStored(accessKey, store.masterKeyHash);
}

function isTenantExpired(tenant: StoredTenant): boolean {
  return tenant.expiresAt !== null && tenant.expiresAt <= Date.now();
}

function isTenantAccessible(tenant: StoredTenant): boolean {
  return tenant.isActive && !isTenantExpired(tenant);
}

function getMasterTenantsSummary(): TenantSummary[] {
  return store.tenants.map((t) => ({
    id: t.id,
    businessName: t.businessName,
    ownerName: t.ownerName,
    username: t.username,
    isActive: t.isActive,
    planType: t.planType,
    expiresAt: t.expiresAt,
    maxRoutes: t.maxRoutes,
    hasPassword: Boolean(t.passwordHash),
    routeCount: store.routes.filter((r) => r.tenantId === t.id).length,
    driverCount: store.drivers.filter((d) => d.tenantId === t.id).length,
    clientCount: store.clients.filter((c) => c.tenantId === t.id).length,
    createdAt: t.createdAt,
  }));
}

function getScopedState(auth: VerifiedStaffAuth): AppStateSnapshot {
  if (auth.role === 'master') {
    return {
      tenant: null,
      routes: [],
      trucks: [],
      drivers: [],
      clients: [],
      visits: {},
      masterTenants: getMasterTenantsSummary(),
    };
  }

  const tenant = store.tenants.find((t) => t.id === auth.tenantId);
  if (!tenant) {
    return {tenant: null, routes: [], trucks: [], drivers: [], clients: [], visits: {}};
  }

  const tenantSummary = {
    id: tenant.id,
    businessName: tenant.businessName,
    ownerName: tenant.ownerName,
    username: tenant.username,
    planType: tenant.planType,
    expiresAt: tenant.expiresAt,
    maxRoutes: tenant.maxRoutes,
    depot: tenant.depot,
  };

  if (auth.role === 'owner') {
    const myVisits: Record<string, Visit> = {};
    for (const [k, v] of Object.entries(store.visits)) {
      if (v.tenantId === tenant.id) myVisits[k] = v;
    }
    return {
      tenant: tenantSummary,
      routes: store.routes.filter((r) => r.tenantId === tenant.id),
      trucks: store.trucks.filter((tr) => tr.tenantId === tenant.id),
      drivers: store.drivers.filter((d) => d.tenantId === tenant.id).map(toPublicDriver),
      clients: store.clients.filter((c) => c.tenantId === tenant.id),
      visits: myVisits,
    };
  }

  // Driver role: sees ONLY route(s) currently assigned to them by the owner, regardless of truck/route
  const driver = store.drivers.find((d) => d.id === auth.driverId && d.tenantId === tenant.id);
  const assignedRoutes = store.routes.filter(
    (r) => r.tenantId === tenant.id && r.assignedDriverId === auth.driverId,
  );
  const assignedRouteIds = new Set(assignedRoutes.map((r) => r.id));
  const assignedTruckIds = new Set(
    assignedRoutes.map((r) => r.assignedTruckId).filter((id): id is string => Boolean(id)),
  );
  const myClients = store.clients.filter(
    (c) => c.tenantId === tenant.id && assignedRouteIds.has(c.routeId),
  );
  const myClientIds = new Set(myClients.map((c) => c.id));
  const myVisits: Record<string, Visit> = {};
  for (const [k, v] of Object.entries(store.visits)) {
    if (v.tenantId === tenant.id && myClientIds.has(v.clientId)) {
      myVisits[k] = v;
    }
  }

  return {
    tenant: tenantSummary,
    routes: assignedRoutes,
    trucks: store.trucks.filter((tr) => tr.tenantId === tenant.id && assignedTruckIds.has(tr.id)),
    drivers: driver ? [toPublicDriver(driver)] : [],
    clients: myClients,
    visits: myVisits,
  };
}

function isAuthStillValid(auth: VerifiedStaffAuth): boolean {
  if (auth.role === 'master') {
    return auth.ver === store.masterTokenVersion;
  }
  const tenant = store.tenants.find((t) => t.id === auth.tenantId);
  if (!tenant || !isTenantAccessible(tenant)) return false;
  if (auth.role === 'owner') {
    return auth.ver === tenant.tokenVersion;
  }
  const drv = store.drivers.find((d) => d.id === auth.driverId && d.tenantId === tenant.id);
  return Boolean(drv && drv.isActive && drv.accessCodeHash && drv.tokenVersion === auth.ver);
}

function broadcastState(): void {
  for (const sub of Array.from(sseClients)) {
    if (!isAuthStillValid(sub.auth)) {
      try {
        sub.res.write(`event: auth_revoked\ndata: {"reason":"revoked"}\n\n`);
        sub.res.end();
      } catch {
        // Ignore broken sockets
      }
      sseClients.delete(sub);
      continue;
    }

    try {
      const payload = `data: ${JSON.stringify(getScopedState(sub.auth))}\n\n`;
      sub.res.write(payload);
    } catch {
      sseClients.delete(sub);
    }
  }
}

function generateDriverAccessCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function signToken(payloadObj: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function signMasterToken(): string {
  return signToken({
    role: 'master',
    ver: store.masterTokenVersion,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
}

function signOwnerToken(tenant: StoredTenant): string {
  return signToken({
    role: 'owner',
    tenantId: tenant.id,
    ver: tenant.tokenVersion,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
}

function signDriverToken(driver: StoredDriver): string {
  return signToken({
    role: 'driver',
    tenantId: driver.tenantId,
    driverId: driver.id,
    ver: driver.tokenVersion,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  });
}

function verifyStaffToken(token: string): VerifiedStaffAuth | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      tenantId?: string;
      driverId?: string;
      ver?: number;
      exp?: number;
    };
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;

    if (decoded.role === 'master') {
      const ver = typeof decoded.ver === 'number' ? decoded.ver : 1;
      if (ver !== store.masterTokenVersion) return null;
      return {role: 'master', ver};
    }

    if (decoded.role === 'owner' && typeof decoded.tenantId === 'string') {
      const tenant = store.tenants.find((t) => t.id === decoded.tenantId);
      const ver = typeof decoded.ver === 'number' ? decoded.ver : 1;
      if (!tenant || !isTenantAccessible(tenant) || tenant.tokenVersion !== ver) return null;
      return {role: 'owner', tenantId: tenant.id, ver};
    }

    if (
      decoded.role === 'driver' &&
      typeof decoded.tenantId === 'string' &&
      typeof decoded.driverId === 'string'
    ) {
      const tenant = store.tenants.find((t) => t.id === decoded.tenantId);
      if (!tenant || !isTenantAccessible(tenant)) return null;
      const drv = store.drivers.find((d) => d.id === decoded.driverId && d.tenantId === tenant.id);
      const ver = typeof decoded.ver === 'number' ? decoded.ver : 1;
      if (!drv || !drv.isActive || !drv.accessCodeHash || drv.tokenVersion !== ver) return null;
      return {role: 'driver', tenantId: tenant.id, driverId: drv.id, ver};
    }

    return null;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

function requireStaffAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Inicia sesión para entrar al sistema.'});
    return;
  }
  const verified = verifyStaffToken(token);
  if (!verified) {
    res.status(401).json({
      error: 'Tu sesión venció o fue bloqueada. Vuelve a iniciar sesión.',
    });
    return;
  }
  req.staffAuth = verified;
  next();
}

function requireMasterAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Se requiere tu llave maestra de acceso.'});
    return;
  }
  const verified = verifyStaffToken(token);
  if (!verified || verified.role !== 'master') {
    res.status(403).json({error: 'Solo la llave maestra de acceso puede hacer este cambio.'});
    return;
  }
  req.staffAuth = verified;
  next();
}

function requireOwnerAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Se requiere sesión de Dueño para hacer esto.'});
    return;
  }
  const verified = verifyStaffToken(token);
  if (!verified || verified.role !== 'owner') {
    res.status(403).json({error: 'Esta acción es exclusiva del Dueño del negocio.'});
    return;
  }
  req.staffAuth = verified;
  next();
}

function cleanString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanUsername(val: unknown): string {
  return cleanString(val, 32)
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

function cleanNumber(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanShift(val: unknown): Shift {
  if (val === 'manana' || val === 'tarde' || val === 'none') return val;
  return 'manana';
}

function cleanStatus(val: unknown): DeliveryStatus {
  if (
    val === 'pendiente' ||
    val === 'entregado' ||
    val === 'no_entregado' ||
    val === 'no_necesita'
  ) {
    return val;
  }
  return 'pendiente';
}

function cleanPaymentMethod(val: unknown): PaymentMethod {
  if (val === 'efectivo' || val === 'transferencia' || val === 'fiado') return val;
  return 'efectivo';
}

function computeClientStopSummary(client: Client, dateStr: string) {
  const today = todayIsoWeekday();
  const tenant = store.tenants.find((t) => t.id === client.tenantId);
  const route = store.routes.find((r) => r.id === client.routeId && r.tenantId === client.tenantId);
  const driver = route?.assignedDriverId
    ? store.drivers.find((d) => d.id === route.assignedDriverId)
    : undefined;
  const truck = route?.assignedTruckId
    ? store.trucks.find((tr) => tr.id === route.assignedTruckId)
    : undefined;

  const routeStops = route
    ? store.clients
        .filter((c) => c.routeId === route.id && c.days.includes(today))
        .sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const myIndex = routeStops.findIndex((c) => c.id === client.id);
  const remainingAhead = routeStops
    .slice(0, myIndex >= 0 ? myIndex : routeStops.length)
    .filter((c) => {
      const v = store.visits[`${c.id}_${dateStr}`];
      return !v || v.status === 'pendiente';
    }).length;

  const myVisit = store.visits[`${client.id}_${dateStr}`] || null;
  const showDriverPin = Boolean(
    route &&
      route.isSharingLocation &&
      myIndex >= 0 &&
      (!myVisit || myVisit.status === 'pendiente') &&
      remainingAhead <= 4,
  );

  return {
    tenant: {
      id: tenant?.id || client.tenantId,
      businessName: tenant?.businessName || 'Blue Rock',
      username: tenant?.username || '',
    },
    client: {
      id: client.id,
      trackingCode: client.trackingCode,
      name: client.name,
      colonia: client.colonia,
      address: client.address,
      shift: client.shift,
      days: client.days,
      lat: client.lat,
      lng: client.lng,
      hasLocation: client.hasLocation,
      pricePerGarrafon: client.pricePerGarrafon,
      defaultQty: client.defaultQty,
      borrowedGarrafones: client.borrowedGarrafones,
      creditBalance: client.creditBalance,
    },
    visit: myVisit,
    driver: {
      name: driver ? driver.name : 'Repartidor asignado',
      vehicle: truck ? `${truck.name} · ${truck.plates}` : route?.name || 'Camioneta en ruta',
      isSharingLocation: Boolean(route?.isSharingLocation),
      lat: showDriverPin && route ? route.lat : null,
      lng: showDriverPin && route ? route.lng : null,
      updatedAt: route?.updatedAt || Date.now(),
    },
    scheduledToday: client.days.includes(today),
    stopsAhead: remainingAhead,
    showDriverPin,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const configuredAppOrigin = (() => {
    try {
      return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
    } catch {
      return '';
    }
  })();

  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const isAllowedMobileOrigin =
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      (configuredAppOrigin && origin === configuredAppOrigin);

    if (isAllowedMobileOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // Public minimal metadata: only whether Master Access Key is configured (no tenant/client leaks)
  app.get('/api/auth/status', (_req, res) => {
    res.json(getMasterStatus());
  });

  // Master Access Key claim / login / key rotation (no username required)
  app.post('/api/master/claim', (req, res) => {
    const status = getMasterStatus();
    if (status.masterConfigured) {
      res.status(409).json({error: 'La llave de acceso ya fue configurada. Escríbela para entrar.'});
      return;
    }
    const accessKey = cleanString(req.body?.accessKey, 64);
    if (accessKey.length < 6) {
      res.status(400).json({error: 'Tu llave de acceso debe tener al menos 6 caracteres.'});
      return;
    }
    store.masterKeyHash = hashSecret(accessKey);
    store.masterTokenVersion += 1;
    saveStore(store);
    res.json({role: 'master', token: signMasterToken()});
  });

  app.post('/api/master/login', (req, res) => {
    const rateKey = `master:${req.ip || 'unknown'}`;
    const waitSec = getRateLimitRemainingSec(rateKey);
    if (waitSec > 0) {
      res.status(429).json({error: `Demasiados intentos. Espera ${waitSec} segundos.`});
      return;
    }
    const status = getMasterStatus();
    if (!status.masterConfigured) {
      res.status(400).json({error: 'Primero inventa tu llave maestra de acceso.'});
      return;
    }
    const accessKey = cleanString(req.body?.accessKey, 64);
    if (!accessKey || !verifyMasterAccessKey(accessKey)) {
      recordLoginFailure(rateKey);
      res.status(401).json({error: 'Llave de acceso incorrecta.'});
      return;
    }
    clearLoginFailures(rateKey);
    res.json({role: 'master', token: signMasterToken()});
  });

  app.post('/api/master/change-key', requireMasterAuth, (req: AuthedRequest, res) => {
    const envKey = (process.env.ADMIN_ACCESS_KEY || '').trim();
    if (envKey) {
      res.status(409).json({
        error: 'Tu llave maestra viene de la variable secreta ADMIN_ACCESS_KEY del servidor.',
      });
      return;
    }
    const currentKey = cleanString(req.body?.currentKey, 64);
    const newKey = cleanString(req.body?.newKey, 64);
    if (!verifyMasterAccessKey(currentKey)) {
      res.status(401).json({error: 'Tu llave actual no coincide.'});
      return;
    }
    if (newKey.length < 6) {
      res.status(400).json({error: 'La nueva llave debe tener al menos 6 caracteres.'});
      return;
    }
    store.masterKeyHash = hashSecret(newKey);
    store.masterTokenVersion += 1;
    saveStore(store);
    broadcastState();
    res.json({role: 'master', token: signMasterToken()});
  });

  // Master Tenant (Dueño / Demo 30 días) provisioning & permissions
  app.post('/api/master/tenants', requireMasterAuth, (req: AuthedRequest, res) => {
    const businessName = cleanString(req.body?.businessName, 80);
    const ownerName = cleanString(req.body?.ownerName, 80) || 'Dueño';
    const username = cleanUsername(req.body?.username);
    const password = cleanString(req.body?.password, 64);
    const maxRoutes = Math.round(cleanNumber(req.body?.maxRoutes, 1, 1, 20));
    const planType: TenantPlanType = req.body?.planType === 'paid' ? 'paid' : 'demo';
    const demoDays = Math.round(cleanNumber(req.body?.demoDays, 30, 1, 365));
    const depotAddress =
      cleanString(req.body?.depotAddress, 140) || 'Guadalajara, Jalisco';

    if (!businessName || username.length < 3 || password.length < 4) {
      res.status(400).json({
        error: 'Pon el nombre del negocio, un usuario (mín. 3 letras) y contraseña (mín. 4 caracteres).',
      });
      return;
    }
    if (store.tenants.some((t) => t.username.toLowerCase() === username)) {
      res.status(409).json({error: 'Ese usuario de dueño ya existe, elige otro.'});
      return;
    }

    const tenantId = `ten-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    const expiresAt = planType === 'demo' ? now + demoDays * 86_400_000 : null;

    const newTenant: StoredTenant = {
      id: tenantId,
      businessName,
      ownerName,
      username,
      passwordHash: hashSecret(password),
      isActive: true,
      planType,
      expiresAt,
      maxRoutes,
      tokenVersion: 1,
      depot: {
        name: `Planta ${businessName}`,
        address: depotAddress,
        lat: 20.6736,
        lng: -103.344,
      },
      createdAt: now,
    };

    // Starter route & truck so the new owner/demo can start testing right away
    const starterRoute: DeliveryRoute = {
      id: `rte-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      name: 'Ruta 1 · Principal',
      assignedDriverId: null,
      assignedTruckId: null,
      isSharingLocation: false,
      lat: newTenant.depot.lat,
      lng: newTenant.depot.lng,
      updatedAt: now,
    };

    const starterTruck: Truck = {
      id: `trk-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      name: 'Camioneta 01',
      plates: 'Por asignar',
      isActive: true,
    };
    starterRoute.assignedTruckId = starterTruck.id;

    store.tenants.push(newTenant);
    store.routes.push(starterRoute);
    store.trucks.push(starterTruck);
    saveStore(store);
    broadcastState();
    res.status(201).json({
      tenant: getMasterTenantsSummary().find((t) => t.id === tenantId),
    });
  });

  app.patch('/api/master/tenants/:id', requireMasterAuth, (req: AuthedRequest, res) => {
    const tenant = store.tenants.find((t) => t.id === req.params.id);
    if (!tenant) {
      res.status(404).json({error: 'Negocio no encontrado.'});
      return;
    }
    if (req.body?.businessName !== undefined) {
      const b = cleanString(req.body.businessName, 80);
      if (b) tenant.businessName = b;
    }
    if (req.body?.ownerName !== undefined) {
      const o = cleanString(req.body.ownerName, 80);
      if (o) tenant.ownerName = o;
    }
    if (req.body?.maxRoutes !== undefined) {
      tenant.maxRoutes = Math.round(cleanNumber(req.body.maxRoutes, tenant.maxRoutes, 1, 20));
    }
    if (req.body?.planType === 'paid') {
      tenant.planType = 'paid';
      tenant.expiresAt = null;
      tenant.isActive = true;
    } else if (req.body?.planType === 'demo') {
      const demoDays = Math.round(cleanNumber(req.body?.demoDays, 30, 1, 365));
      tenant.planType = 'demo';
      tenant.expiresAt = Date.now() + demoDays * 86_400_000;
      tenant.isActive = true;
    } else if (req.body?.extendDays !== undefined) {
      const daysToAdd = Math.round(cleanNumber(req.body.extendDays, 30, 1, 365));
      const base = Math.max(Date.now(), tenant.expiresAt ?? Date.now());
      tenant.planType = 'demo';
      tenant.expiresAt = base + daysToAdd * 86_400_000;
      tenant.isActive = true;
    }
    if (req.body?.isActive !== undefined) {
      const nextActive = Boolean(req.body.isActive);
      if (tenant.isActive !== nextActive) {
        tenant.isActive = nextActive;
        if (!nextActive) {
          tenant.tokenVersion += 1;
        }
      }
    }
    if (req.body?.password !== undefined && String(req.body.password).trim() !== '') {
      const nextPass = cleanString(req.body.password, 64);
      if (nextPass.length < 4) {
        res.status(400).json({error: 'La contraseña debe tener al menos 4 caracteres.'});
        return;
      }
      tenant.passwordHash = hashSecret(nextPass);
      tenant.tokenVersion += 1;
    }
    saveStore(store);
    broadcastState();
    res.json({tenant: getMasterTenantsSummary().find((t) => t.id === tenant.id)});
  });

  // Owner & Driver login
  app.post('/api/owner/login', (req, res) => {
    const username = cleanUsername(req.body?.username);
    const rateKey = `owner:${req.ip || 'unknown'}:${username || 'blank'}`;
    const waitSec = getRateLimitRemainingSec(rateKey);
    if (waitSec > 0) {
      res.status(429).json({error: `Demasiados intentos. Espera ${waitSec} segundos.`});
      return;
    }
    const password = cleanString(req.body?.password, 64);
    const tenant = store.tenants.find((t) => t.username.toLowerCase() === username);
    if (!tenant) {
      recordLoginFailure(rateKey);
      res.status(401).json({error: 'Usuario o contraseña incorrectos.'});
      return;
    }
    if (!tenant.isActive) {
      res.status(403).json({
        error: 'Este negocio está suspendido temporalmente. Contacta al administrador de la app.',
      });
      return;
    }
    if (isTenantExpired(tenant)) {
      res.status(403).json({
        error: 'Tu demo de 30 días ya venció. Contacta al administrador para activar tu licencia.',
      });
      return;
    }
    if (!tenant.passwordHash) {
      res.status(403).json({
        error: 'Este negocio todavía no tiene contraseña asignada.',
      });
      return;
    }
    if (!password || !verifySecretAgainstStored(password, tenant.passwordHash)) {
      recordLoginFailure(rateKey);
      res.status(401).json({error: 'Usuario o contraseña incorrectos.'});
      return;
    }
    clearLoginFailures(rateKey);
    res.json({
      role: 'owner',
      tenantId: tenant.id,
      businessName: tenant.businessName,
      username: tenant.username,
      token: signOwnerToken(tenant),
    });
  });

  app.post('/api/driver/login', (req, res) => {
    const businessUsername = cleanUsername(req.body?.businessUsername);
    const rateKey = `driver:${req.ip || 'unknown'}:${businessUsername || 'blank'}`;
    const waitSec = getRateLimitRemainingSec(rateKey);
    if (waitSec > 0) {
      res.status(429).json({error: `Demasiados intentos. Espera ${waitSec} segundos.`});
      return;
    }
    const code = cleanString(req.body?.code, 20).toUpperCase();
    const tenant = store.tenants.find((t) => t.username.toLowerCase() === businessUsername);
    if (!tenant) {
      recordLoginFailure(rateKey);
      res.status(401).json({error: 'Negocio o código incorrecto.'});
      return;
    }
    if (!tenant.isActive) {
      res.status(403).json({
        error: 'El negocio está suspendido temporalmente.',
      });
      return;
    }
    if (isTenantExpired(tenant)) {
      res.status(403).json({
        error: 'La demo de este negocio ya venció. Avísale a tu patrón.',
      });
      return;
    }
    if (!code) {
      res.status(400).json({error: 'Escribe tu código de repartidor.'});
      return;
    }
    const tenantDrivers = store.drivers.filter(
      (d) => d.tenantId === tenant.id && d.isActive && d.accessCodeHash,
    );
    const matched = tenantDrivers.find((d) => verifySecretAgainstStored(code, d.accessCodeHash!));
    if (!matched) {
      recordLoginFailure(rateKey);
      res.status(401).json({
        error: 'Código incorrecto o bloqueado por tu patrón. Chécale bien.',
      });
      return;
    }
    clearLoginFailures(rateKey);
    res.json({
      role: 'driver',
      tenantId: tenant.id,
      businessName: tenant.businessName,
      driverId: matched.id,
      driverName: matched.name,
      token: signDriverToken(matched),
    });
  });

  app.post('/api/auth/sse-ticket', requireStaffAuth, (req: AuthedRequest, res) => {
    const now = Date.now();
    for (const [k, entry] of sseTickets.entries()) {
      if (entry.exp <= now) sseTickets.delete(k);
    }
    const ticket = crypto.randomBytes(24).toString('hex');
    sseTickets.set(ticket, {
      auth: req.staffAuth!,
      exp: now + 30_000,
    });
    res.json({ticket});
  });

  app.get('/api/state', requireStaffAuth, (req: AuthedRequest, res) => {
    res.json(getScopedState(req.staffAuth!));
  });

  app.get('/api/events', (req, res) => {
    const ticket = cleanString(req.query?.ticket, 80);
    const entry = sseTickets.get(ticket);
    if (!entry || entry.exp <= Date.now() || !isAuthStillValid(entry.auth)) {
      sseTickets.delete(ticket);
      res.status(401).json({error: 'Sesión SSE inválida o vencida.'});
      return;
    }
    sseTickets.delete(ticket);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sub: SseSubscription = {res, auth: entry.auth};
    res.write(`data: ${JSON.stringify(getScopedState(sub.auth))}\n\n`);
    sseClients.add(sub);
    req.on('close', () => {
      sseClients.delete(sub);
    });
  });

  // Owner-only: Routes (enforcing maxRoutes from Creator), Trucks, Drivers, Demo reset
  app.post('/api/owner/routes', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({error: 'Negocio no encontrado.'});
      return;
    }
    const existingRoutes = store.routes.filter((r) => r.tenantId === tenant.id);
    if (existingRoutes.length >= tenant.maxRoutes) {
      res.status(403).json({
        error: `Tu permiso actual es de ${tenant.maxRoutes} ruta(s). Pídele al administrador ampliar tu plan para agregar más.`,
      });
      return;
    }
    const name = cleanString(req.body?.name, 80) || `Ruta ${existingRoutes.length + 1}`;
    const newRoute: DeliveryRoute = {
      id: `rte-${crypto.randomUUID().slice(0, 6)}`,
      tenantId: tenant.id,
      name,
      assignedDriverId: null,
      assignedTruckId: null,
      isSharingLocation: false,
      lat: tenant.depot.lat,
      lng: tenant.depot.lng,
      updatedAt: Date.now(),
    };
    store.routes.push(newRoute);
    saveStore(store);
    broadcastState();
    res.status(201).json(newRoute);
  });

  app.patch('/api/owner/routes/:id', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const route = store.routes.find((r) => r.id === req.params.id && r.tenantId === tenantId);
    if (!route) {
      res.status(404).json({error: 'Ruta no encontrada.'});
      return;
    }
    if (req.body?.name !== undefined) {
      const nextName = cleanString(req.body.name, 80);
      if (nextName) route.name = nextName;
    }
    if (req.body?.assignedDriverId !== undefined) {
      if (req.body.assignedDriverId === null || req.body.assignedDriverId === '') {
        route.assignedDriverId = null;
      } else {
        const validDrv = store.drivers.find(
          (d) => d.id === req.body.assignedDriverId && d.tenantId === tenantId,
        );
        if (!validDrv) {
          res.status(400).json({error: 'Repartidor inválido para este negocio.'});
          return;
        }
        route.assignedDriverId = validDrv.id;
      }
    }
    if (req.body?.assignedTruckId !== undefined) {
      if (req.body.assignedTruckId === null || req.body.assignedTruckId === '') {
        route.assignedTruckId = null;
      } else {
        const validTruck = store.trucks.find(
          (tr) => tr.id === req.body.assignedTruckId && tr.tenantId === tenantId,
        );
        if (!validTruck) {
          res.status(400).json({error: 'Camioneta inválida para este negocio.'});
          return;
        }
        route.assignedTruckId = validTruck.id;
      }
    }
    route.updatedAt = Date.now();
    saveStore(store);
    broadcastState();
    res.json(route);
  });

  app.post('/api/owner/trucks', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const name = cleanString(req.body?.name, 60);
    const plates = cleanString(req.body?.plates, 24) || 'Sin placas';
    if (!name) {
      res.status(400).json({error: 'Pon el nombre o número de la camioneta.'});
      return;
    }
    const truck: Truck = {
      id: `trk-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      name,
      plates,
      isActive: true,
    };
    store.trucks.push(truck);
    saveStore(store);
    broadcastState();
    res.status(201).json(truck);
  });

  app.patch('/api/owner/trucks/:id', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const truck = store.trucks.find((tr) => tr.id === req.params.id && tr.tenantId === tenantId);
    if (!truck) {
      res.status(404).json({error: 'Camioneta no encontrada.'});
      return;
    }
    if (req.body?.name !== undefined) {
      const n = cleanString(req.body.name, 60);
      if (n) truck.name = n;
    }
    if (req.body?.plates !== undefined) {
      truck.plates = cleanString(req.body.plates, 24) || truck.plates;
    }
    if (req.body?.isActive !== undefined) {
      truck.isActive = Boolean(req.body.isActive);
      if (!truck.isActive) {
        store.routes.forEach((r) => {
          if (r.tenantId === tenantId && r.assignedTruckId === truck.id) {
            r.assignedTruckId = null;
          }
        });
      }
    }
    saveStore(store);
    broadcastState();
    res.json(truck);
  });

  app.post('/api/owner/drivers', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const name = cleanString(req.body?.name, 60);
    const phone = cleanString(req.body?.phone, 20).replace(/[^0-9+]/g, '');
    if (!name) {
      res.status(400).json({error: 'Pon el nombre del chalán / repartidor.'});
      return;
    }
    let accessCode = generateDriverAccessCode();
    const tenantDrivers = store.drivers.filter((d) => d.tenantId === tenantId && d.accessCodeHash);
    while (tenantDrivers.some((d) => verifySecretAgainstStored(accessCode, d.accessCodeHash!))) {
      accessCode = generateDriverAccessCode();
    }

    const newDriver: StoredDriver = {
      id: `drv-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      name,
      phone,
      isActive: true,
      tokenVersion: 1,
      accessCodeHash: hashSecret(accessCode),
    };
    store.drivers.push(newDriver);
    saveStore(store);
    broadcastState();
    res.status(201).json({driver: toPublicDriver(newDriver), accessCode});
  });

  app.patch('/api/owner/drivers/:id', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const driver = store.drivers.find((d) => d.id === req.params.id && d.tenantId === tenantId);
    if (!driver) {
      res.status(404).json({error: 'Repartidor no encontrado.'});
      return;
    }
    if (req.body?.name !== undefined) {
      const n = cleanString(req.body.name, 60);
      if (n) driver.name = n;
    }
    if (req.body?.phone !== undefined) {
      driver.phone = cleanString(req.body.phone, 20).replace(/[^0-9+]/g, '');
    }
    if (req.body?.isActive !== undefined) {
      const nextActive = Boolean(req.body.isActive);
      if (driver.isActive !== nextActive) {
        driver.isActive = nextActive;
        if (!nextActive) {
          driver.tokenVersion += 1;
          store.routes.forEach((r) => {
            if (r.tenantId === tenantId && r.assignedDriverId === driver.id) {
              r.isSharingLocation = false;
            }
          });
        }
      }
    }
    saveStore(store);
    broadcastState();
    res.json(toPublicDriver(driver));
  });

  app.post('/api/owner/drivers/:id/rotate-code', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const driver = store.drivers.find((d) => d.id === req.params.id && d.tenantId === tenantId);
    if (!driver) {
      res.status(404).json({error: 'Repartidor no encontrado.'});
      return;
    }
    let accessCode = generateDriverAccessCode();
    const others = store.drivers.filter(
      (d) => d.tenantId === tenantId && d.id !== driver.id && d.accessCodeHash,
    );
    while (others.some((d) => verifySecretAgainstStored(accessCode, d.accessCodeHash!))) {
      accessCode = generateDriverAccessCode();
    }
    driver.accessCodeHash = hashSecret(accessCode);
    driver.tokenVersion += 1;
    driver.isActive = true;
    saveStore(store);
    broadcastState();
    res.json({driver: toPublicDriver(driver), accessCode});
  });

  app.post('/api/owner/reset-demo', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const demoIds = new Set(['cli-1', 'cli-2', 'cli-3', 'cli-4', 'cli-5', 'cli-6', 'cli-7']);
    store.clients = store.clients.filter((c) => !(c.tenantId === tenantId && demoIds.has(c.id)));
    for (const key of Object.keys(store.visits)) {
      const v = store.visits[key];
      if (v.tenantId === tenantId && demoIds.has(v.clientId)) {
        delete store.visits[key];
      }
    }
    saveStore(store);
    broadcastState();
    res.json({ok: true});
  });

  // Operational endpoints (Owner or assigned Driver within same tenant)
  app.post('/api/clients', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'La llave maestra administra negocios; entra como Dueño o Repartidor.'});
      return;
    }
    const tenant = store.tenants.find((t) => t.id === auth.tenantId);
    if (!tenant) {
      res.status(404).json({error: 'Negocio no encontrado.'});
      return;
    }
    const name = cleanString(req.body?.name, 80);
    const address = cleanString(req.body?.address, 140);
    const colonia = cleanString(req.body?.colonia, 60) || 'Guadalajara';
    const phone = cleanString(req.body?.phone, 20).replace(/[^0-9+]/g, '');
    const references = cleanString(req.body?.references, 160);
    if (!name || !address) {
      res.status(400).json({error: 'Pon el nombre y la dirección del cliente.'});
      return;
    }
    const rawDays = Array.isArray(req.body?.days) ? req.body.days : [todayIsoWeekday()];
    const days = Array.from(
      new Set(
        rawDays
          .map((d: unknown) => Number(d))
          .filter((d: number) => Number.isInteger(d) && d >= 1 && d <= 7),
      ),
    ) as number[];
    if (days.length === 0) {
      res.status(400).json({error: 'Elige al menos un día de reparto.'});
      return;
    }

    const tenantRoutes = store.routes.filter((r) => r.tenantId === tenant.id);
    let routeId = '';
    if (auth.role === 'driver') {
      const requestedRoute = tenantRoutes.find(
        (r) => r.id === req.body?.routeId && r.assignedDriverId === auth.driverId,
      );
      const firstAssigned = tenantRoutes.find((r) => r.assignedDriverId === auth.driverId);
      if (!requestedRoute && !firstAssigned) {
        res.status(403).json({error: 'Tu patrón todavía no te asigna una ruta hoy.'});
        return;
      }
      routeId = (requestedRoute || firstAssigned)!.id;
    } else {
      const requested = tenantRoutes.find((r) => r.id === req.body?.routeId);
      routeId = (requested || tenantRoutes[0])?.id || '';
      if (!routeId) {
        res.status(400).json({error: 'Primero crea al menos una ruta.'});
        return;
      }
    }

    const lat = cleanNumber(req.body?.lat, tenant.depot.lat, -90, 90);
    const lng = cleanNumber(req.body?.lng, tenant.depot.lng, -180, 180);
    const hasLocation = Boolean(req.body?.hasLocation ?? true);
    const maxOrder = store.clients
      .filter((c) => c.tenantId === tenant.id && c.routeId === routeId)
      .reduce((m, c) => Math.max(m, c.orderIndex), 0);

    const existingCodes = new Set(store.clients.map((c) => c.trackingCode.toUpperCase()));
    let nextCodeNum = 101 + store.clients.filter((c) => c.tenantId === tenant.id).length;
    while (existingCodes.has(`BR-${nextCodeNum}`)) {
      nextCodeNum += 1;
    }

    const newClient: Client = {
      id: `cli-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: tenant.id,
      trackingCode: `BR-${nextCodeNum}`,
      name,
      phone,
      address,
      colonia,
      references,
      shift: cleanShift(req.body?.shift),
      days,
      routeId,
      orderIndex: maxOrder + 1,
      lat,
      lng,
      hasLocation,
      pricePerGarrafon: cleanNumber(req.body?.pricePerGarrafon, 42, 10, 500),
      defaultQty: cleanNumber(req.body?.defaultQty, 2, 1, 50),
      borrowedGarrafones: cleanNumber(req.body?.borrowedGarrafones, 0, 0, 200),
      creditBalance: cleanNumber(req.body?.creditBalance, 0, 0, 50000),
    };

    store.clients.push(newClient);
    saveStore(store);
    broadcastState();
    res.status(201).json(newClient);
  });

  app.put('/api/clients/:id', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'Acción solo para Dueño o Repartidor.'});
      return;
    }
    const idx = store.clients.findIndex(
      (c) => c.id === req.params.id && c.tenantId === auth.tenantId,
    );
    if (idx === -1) {
      res.status(404).json({error: 'Cliente no encontrado.'});
      return;
    }
    const current = store.clients[idx];
    if (auth.role === 'driver') {
      const route = store.routes.find(
        (r) => r.id === current.routeId && r.assignedDriverId === auth.driverId,
      );
      if (!route) {
        res.status(403).json({error: 'Este cliente está en una ruta que no te asignaron hoy.'});
        return;
      }
    }

    const name = cleanString(req.body?.name, 80) || current.name;
    const address = cleanString(req.body?.address, 140) || current.address;
    const colonia = cleanString(req.body?.colonia, 60) || current.colonia;
    const phone =
      req.body?.phone !== undefined
        ? cleanString(req.body.phone, 20).replace(/[^0-9+]/g, '')
        : current.phone;
    const references =
      req.body?.references !== undefined
        ? cleanString(req.body.references, 160)
        : current.references;

    let days = current.days;
    if (Array.isArray(req.body?.days)) {
      const parsed = Array.from(
        new Set(
          req.body.days
            .map((d: unknown) => Number(d))
            .filter((d: number) => Number.isInteger(d) && d >= 1 && d <= 7),
        ),
      ) as number[];
      if (parsed.length > 0) days = parsed;
    }

    const validNextRoute =
      auth.role === 'owner' &&
      store.routes.some((r) => r.id === req.body?.routeId && r.tenantId === auth.tenantId)
        ? String(req.body.routeId)
        : current.routeId;

    const updated: Client = {
      ...current,
      name,
      address,
      colonia,
      phone,
      references,
      shift: req.body?.shift !== undefined ? cleanShift(req.body.shift) : current.shift,
      days,
      routeId: validNextRoute,
      lat: req.body?.lat !== undefined ? cleanNumber(req.body.lat, current.lat, -90, 90) : current.lat,
      lng: req.body?.lng !== undefined ? cleanNumber(req.body.lng, current.lng, -180, 180) : current.lng,
      hasLocation: req.body?.hasLocation !== undefined ? Boolean(req.body.hasLocation) : current.hasLocation,
      pricePerGarrafon:
        auth.role === 'owner' && req.body?.pricePerGarrafon !== undefined
          ? cleanNumber(req.body.pricePerGarrafon, current.pricePerGarrafon, 10, 500)
          : current.pricePerGarrafon,
      defaultQty:
        req.body?.defaultQty !== undefined
          ? cleanNumber(req.body.defaultQty, current.defaultQty, 1, 50)
          : current.defaultQty,
      borrowedGarrafones:
        auth.role === 'owner' && req.body?.borrowedGarrafones !== undefined
          ? cleanNumber(req.body.borrowedGarrafones, current.borrowedGarrafones, 0, 200)
          : current.borrowedGarrafones,
      creditBalance:
        auth.role === 'owner' && req.body?.creditBalance !== undefined
          ? cleanNumber(req.body.creditBalance, current.creditBalance, 0, 50000)
          : current.creditBalance,
    };

    store.clients[idx] = updated;
    saveStore(store);
    broadcastState();
    res.json(updated);
  });

  app.delete('/api/clients/:id', requireOwnerAuth, (req: AuthedRequest, res) => {
    const tenantId = req.staffAuth!.role === 'owner' ? req.staffAuth!.tenantId : '';
    const idx = store.clients.findIndex((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({error: 'Cliente no encontrado.'});
      return;
    }
    store.clients.splice(idx, 1);
    for (const key of Object.keys(store.visits)) {
      if (store.visits[key].clientId === req.params.id && store.visits[key].tenantId === tenantId) {
        delete store.visits[key];
      }
    }
    saveStore(store);
    broadcastState();
    res.json({ok: true});
  });

  app.post('/api/clients/reorder', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'Acción no permitida.'});
      return;
    }
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.filter((id: unknown) => typeof id === 'string')
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({error: 'Lista de orden vacía.'});
      return;
    }
    const driverRouteIds =
      auth.role === 'driver'
        ? new Set(
            store.routes
              .filter((r) => r.tenantId === auth.tenantId && r.assignedDriverId === auth.driverId)
              .map((r) => r.id),
          )
        : null;

    orderedIds.forEach((id: string, index: number) => {
      const client = store.clients.find((c) => c.id === id && c.tenantId === auth.tenantId);
      if (client && (!driverRouteIds || driverRouteIds.has(client.routeId))) {
        client.orderIndex = index + 1;
      }
    });
    saveStore(store);
    broadcastState();
    res.json({ok: true});
  });

  app.post('/api/visits', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'Acción no permitida.'});
      return;
    }
    const clientId = cleanString(req.body?.clientId, 60);
    const clientIdx = store.clients.findIndex(
      (c) => c.id === clientId && c.tenantId === auth.tenantId,
    );
    if (clientIdx === -1) {
      res.status(404).json({error: 'Cliente no encontrado.'});
      return;
    }
    const client = store.clients[clientIdx];
    const route = store.routes.find((r) => r.id === client.routeId && r.tenantId === auth.tenantId);
    if (auth.role === 'driver' && (!route || route.assignedDriverId !== auth.driverId)) {
      res.status(403).json({error: 'Esta parada pertenece a una ruta que no te asignaron hoy.'});
      return;
    }

    const dateStr = cleanString(req.body?.dateStr, 20) || todayDateStr();
    const visitId = `${clientId}_${dateStr}`;
    const prevVisit = store.visits[visitId];

    if (prevVisit && prevVisit.status === 'entregado') {
      const prevDebtDelta = Math.max(0, prevVisit.amountCharged - prevVisit.amountPaid);
      const prevJugDelta = prevVisit.garrafonesDelivered - prevVisit.garrafonesReturned;
      client.creditBalance = Math.max(0, client.creditBalance - prevDebtDelta);
      client.borrowedGarrafones = Math.max(0, client.borrowedGarrafones - prevJugDelta);
    }

    const status = cleanStatus(req.body?.status);
    const garrafonesDelivered =
      status === 'entregado'
        ? cleanNumber(req.body?.garrafonesDelivered, client.defaultQty, 0, 100)
        : 0;
    const garrafonesReturned =
      status === 'entregado'
        ? cleanNumber(req.body?.garrafonesReturned, garrafonesDelivered, 0, 100)
        : 0;
    const amountCharged =
      status === 'entregado'
        ? cleanNumber(req.body?.amountCharged, garrafonesDelivered * client.pricePerGarrafon, 0, 50000)
        : 0;
    const paymentMethod = cleanPaymentMethod(req.body?.paymentMethod);
    const amountPaid =
      status === 'entregado'
        ? paymentMethod === 'fiado'
          ? cleanNumber(req.body?.amountPaid, 0, 0, amountCharged)
          : cleanNumber(req.body?.amountPaid, amountCharged, 0, 50000)
        : 0;

    if (status === 'entregado') {
      const newDebtDelta = Math.max(0, amountCharged - amountPaid);
      const newJugDelta = garrafonesDelivered - garrafonesReturned;
      client.creditBalance = Math.max(0, client.creditBalance + newDebtDelta);
      client.borrowedGarrafones = Math.max(0, client.borrowedGarrafones + newJugDelta);
    }

    const driverId =
      auth.role === 'driver' ? auth.driverId : route?.assignedDriverId ?? null;
    const truckId = route?.assignedTruckId ?? null;

    const visit: Visit = {
      id: visitId,
      tenantId: auth.tenantId,
      clientId,
      routeId: client.routeId,
      dateStr,
      driverId,
      truckId,
      status,
      garrafonesDelivered,
      garrafonesReturned,
      amountCharged,
      amountPaid,
      paymentMethod,
      note: cleanString(req.body?.note, 180),
      requestedByClient: prevVisit?.requestedByClient ?? false,
      requestedQty: prevVisit?.requestedQty,
      updatedAt: Date.now(),
    };

    store.visits[visitId] = visit;
    saveStore(store);
    broadcastState();
    res.json({visit, client});
  });

  app.post('/api/clients/:id/abono', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'Acción no permitida.'});
      return;
    }
    const client = store.clients.find(
      (c) => c.id === req.params.id && c.tenantId === auth.tenantId,
    );
    if (!client) {
      res.status(404).json({error: 'Cliente no encontrado.'});
      return;
    }
    if (auth.role === 'driver') {
      const route = store.routes.find(
        (r) => r.id === client.routeId && r.assignedDriverId === auth.driverId,
      );
      if (!route) {
        res.status(403).json({error: 'Este cliente no está en tu ruta asignada.'});
        return;
      }
    }
    const abono = cleanNumber(req.body?.amount, 0, 1, 50000);
    client.creditBalance = Math.max(0, client.creditBalance - abono);
    saveStore(store);
    broadcastState();
    res.json(client);
  });

  app.patch('/api/routes/:id/location', requireStaffAuth, (req: AuthedRequest, res) => {
    const auth = req.staffAuth!;
    if (auth.role === 'master') {
      res.status(403).json({error: 'Acción no permitida.'});
      return;
    }
    const route = store.routes.find(
      (r) => r.id === req.params.id && r.tenantId === auth.tenantId,
    );
    if (!route) {
      res.status(404).json({error: 'Ruta no encontrada.'});
      return;
    }
    if (auth.role === 'driver' && route.assignedDriverId !== auth.driverId) {
      res.status(403).json({error: 'Solo puedes mover el GPS de la ruta que tienes asignada.'});
      return;
    }
    if (req.body?.isSharingLocation !== undefined) {
      route.isSharingLocation = Boolean(req.body.isSharingLocation);
    }
    if (req.body?.lat !== undefined && req.body?.lng !== undefined) {
      route.lat = cleanNumber(req.body.lat, route.lat, -90, 90);
      route.lng = cleanNumber(req.body.lng, route.lng, -180, 180);
    }
    route.updatedAt = Date.now();
    saveStore(store);
    broadcastState();
    res.json(route);
  });

  const ALLOWED_MAP_HOSTS = new Set([
    'maps.app.goo.gl',
    'goo.gl',
    'maps.google.com',
    'www.google.com',
    'google.com',
    'waze.com',
    'www.waze.com',
    'ul.waze.com',
  ]);

  function isAllowedMapUrl(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      if (!ALLOWED_MAP_HOSTS.has(host)) return false;
      if (host === 'goo.gl' && !u.pathname.startsWith('/maps')) return false;
      if ((host === 'www.google.com' || host === 'google.com') && !u.pathname.startsWith('/maps')) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  async function reverseGeocodeFree(
    lat: number,
    lng: number,
  ): Promise<{address: string; colonia: string}> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&accept-language=es`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'BlueRockReparto/1.0',
        },
      });
      if (!res.ok) return {address: '', colonia: ''};
      const data = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const addr = data.address || {};
      const street =
        addr.road || addr.pedestrian || addr.residential || addr.footway || addr.path || '';
      const houseNum = addr.house_number ? ` ${addr.house_number}` : '';
      let addressLine = `${street}${houseNum}`.trim();
      if (!addressLine && data.display_name) {
        addressLine = data.display_name.split(',').slice(0, 2).join(',').trim();
      }
      const colonia =
        addr.neighbourhood ||
        addr.suburb ||
        addr.quarter ||
        addr.city_district ||
        addr.village ||
        addr.town ||
        addr.city ||
        '';
      return {
        address: addressLine.slice(0, 140),
        colonia: colonia.slice(0, 60),
      };
    } catch {
      return {address: '', colonia: ''};
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveShortMapUrl(startUrl: string): Promise<{lat: number; lng: number} | null> {
    let current = startUrl;
    for (let hop = 0; hop < 4; hop += 1) {
      if (!isAllowedMapUrl(current)) return null;
      const direct = extractCoordsFromText(current);
      if (direct) return direct;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(current, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; BlueRockReparto/1.0)',
          },
        });
        const loc = res.headers.get('location');
        if (loc) {
          const nextUrl = new URL(loc, current).toString();
          const fromLoc = extractCoordsFromText(nextUrl);
          if (fromLoc) return fromLoc;
          current = nextUrl;
          continue;
        }
        if (res.ok) {
          const text = (await res.text()).slice(0, 120_000);
          const fromHtml = extractCoordsFromText(text);
          if (fromHtml) return fromHtml;
        }
        break;
      } catch {
        break;
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  app.get('/api/utils/reverse-geocode', requireStaffAuth, async (req, res) => {
    const lat = Number(req.query?.lat);
    const lng = Number(req.query?.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({error: 'Coordenadas inválidas.'});
      return;
    }
    const geo = await reverseGeocodeFree(lat, lng);
    res.json(geo);
  });

  app.post('/api/utils/resolve-location', requireStaffAuth, async (req, res) => {
    const rawText = cleanString(req.body?.input, 600);
    if (!rawText) {
      res.status(400).json({error: 'Pega el enlace de ubicación de WhatsApp o coordenadas.'});
      return;
    }

    let coords = extractCoordsFromText(rawText);
    if (!coords) {
      const url = extractFirstHttpsUrl(rawText);
      if (!url || !isAllowedMapUrl(url)) {
        res.status(400).json({
          error:
            'No encontramos coordenadas en ese texto. Pega una ubicación de WhatsApp, link de Google Maps/Waze o lat, lng.',
        });
        return;
      }
      coords = await resolveShortMapUrl(url);
    }

    if (!coords) {
      res.status(422).json({
        error:
          'Ese enlace corto no mostró coordenadas directas. En WhatsApp toca "Reenviar/Compartir ubicación" o copia las coordenadas desde Maps.',
      });
      return;
    }

    const geo = await reverseGeocodeFree(coords.lat, coords.lng);
    res.json({
      lat: coords.lat,
      lng: coords.lng,
      address: geo.address,
      colonia: geo.colonia,
    });
  });

  // Public customer-facing tracking & 2-tap order endpoints (isolated by trackingCode)
  app.get('/api/tracking/:code', (req, res) => {
    const code = cleanString(req.params.code, 20).toUpperCase();
    const client = store.clients.find((c) => c.trackingCode.toUpperCase() === code);
    if (!client) {
      res.status(404).json({error: 'No encontramos ese código de cliente. Chécale bien con tu negocio.'});
      return;
    }
    const tenant = store.tenants.find((t) => t.id === client.tenantId);
    if (tenant && !isTenantAccessible(tenant)) {
      res.status(403).json({error: 'El servicio de rastreo de este negocio está pausado o venció.'});
      return;
    }
    res.json(computeClientStopSummary(client, todayDateStr()));
  });

  app.post('/api/tracking/:code/action', (req, res) => {
    const code = cleanString(req.params.code, 20).toUpperCase();
    const client = store.clients.find((c) => c.trackingCode.toUpperCase() === code);
    if (!client) {
      res.status(404).json({error: 'No encontramos ese código de cliente.'});
      return;
    }
    const tenant = store.tenants.find((t) => t.id === client.tenantId);
    if (tenant && !isTenantAccessible(tenant)) {
      res.status(403).json({error: 'Este negocio está pausado o su demo terminó.'});
      return;
    }

    const action = cleanString(req.body?.action, 20);
    const dateStr = todayDateStr();
    const visitId = `${client.id}_${dateStr}`;
    const today = todayIsoWeekday();
    const route = store.routes.find((r) => r.id === client.routeId && r.tenantId === client.tenantId);

    if (action === 'pedir') {
      const qty = cleanNumber(req.body?.qty, client.defaultQty, 1, 20);
      if (!client.days.includes(today)) {
        client.days = [...client.days, today];
      }
      const prev = store.visits[visitId];
      store.visits[visitId] = {
        id: visitId,
        tenantId: client.tenantId,
        clientId: client.id,
        routeId: client.routeId,
        dateStr,
        driverId: route?.assignedDriverId ?? null,
        truckId: route?.assignedTruckId ?? null,
        status: 'pendiente',
        garrafonesDelivered: 0,
        garrafonesReturned: 0,
        amountCharged: 0,
        amountPaid: 0,
        paymentMethod: 'efectivo',
        note: cleanString(req.body?.note, 140) || `Pidió ${qty} garrafones desde su enlace`,
        requestedByClient: true,
        requestedQty: qty,
        updatedAt: Date.now(),
      };
      if (prev?.status === 'entregado') {
        const prevDebtDelta = Math.max(0, prev.amountCharged - prev.amountPaid);
        const prevJugDelta = prev.garrafonesDelivered - prev.garrafonesReturned;
        client.creditBalance = Math.max(0, client.creditBalance - prevDebtDelta);
        client.borrowedGarrafones = Math.max(0, client.borrowedGarrafones - prevJugDelta);
      }
    } else if (action === 'no_necesita') {
      store.visits[visitId] = {
        id: visitId,
        tenantId: client.tenantId,
        clientId: client.id,
        routeId: client.routeId,
        dateStr,
        driverId: route?.assignedDriverId ?? null,
        truckId: route?.assignedTruckId ?? null,
        status: 'no_necesita',
        garrafonesDelivered: 0,
        garrafonesReturned: 0,
        amountCharged: 0,
        amountPaid: 0,
        paymentMethod: 'efectivo',
        note: cleanString(req.body?.note, 140) || 'Avisó que hoy no ocupa garrafones',
        requestedByClient: false,
        updatedAt: Date.now(),
      };
    } else {
      res.status(400).json({error: 'Acción inválida.'});
      return;
    }

    saveStore(store);
    broadcastState();
    res.json(computeClientStopSummary(client, dateStr));
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Blue Rock server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
