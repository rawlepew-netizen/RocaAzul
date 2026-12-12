export type Shift = 'manana' | 'tarde' | 'none';
export type ShiftFilter = 'all' | Shift;
export type DeliveryStatus = 'pendiente' | 'entregado' | 'no_entregado' | 'no_necesita';
export type PaymentMethod = 'efectivo' | 'transferencia' | 'fiado';
export type AppTab = 'ruta' | 'clientes' | 'corte' | 'cliente' | 'maestro';
export type StaffRole = 'master' | 'owner' | 'driver';
export type TenantPlanType = 'demo' | 'paid';

export interface DepotInfo {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface TenantSummary {
  id: string;
  businessName: string;
  ownerName: string;
  username: string;
  isActive: boolean;
  planType: TenantPlanType;
  expiresAt: number | null;
  maxRoutes: number;
  hasPassword: boolean;
  routeCount: number;
  driverCount: number;
  clientCount: number;
  createdAt: number;
}

export interface DeliveryRoute {
  id: string;
  tenantId: string;
  name: string;
  assignedDriverId: string | null;
  assignedTruckId: string | null;
  isSharingLocation: boolean;
  lat: number;
  lng: number;
  updatedAt: number;
}

export interface Truck {
  id: string;
  tenantId: string;
  name: string;
  plates: string;
  isActive: boolean;
}

export interface Driver {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  isActive: boolean;
  hasAccessCode: boolean;
}

export interface Client {
  id: string;
  tenantId: string;
  trackingCode: string;
  name: string;
  phone: string;
  address: string;
  colonia: string;
  references: string;
  shift: Shift;
  days: number[];
  routeId: string;
  orderIndex: number;
  lat: number;
  lng: number;
  hasLocation: boolean;
  pricePerGarrafon: number;
  defaultQty: number;
  borrowedGarrafones: number;
  creditBalance: number;
}

export interface Visit {
  id: string;
  tenantId: string;
  clientId: string;
  routeId: string;
  dateStr: string;
  driverId: string | null;
  truckId: string | null;
  status: DeliveryStatus;
  garrafonesDelivered: number;
  garrafonesReturned: number;
  amountCharged: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  note: string;
  requestedByClient: boolean;
  requestedQty?: number;
  updatedAt: number;
}

export interface AppStateSnapshot {
  tenant: {
    id: string;
    businessName: string;
    ownerName: string;
    username: string;
    planType: TenantPlanType;
    expiresAt: number | null;
    maxRoutes: number;
    depot: DepotInfo;
  } | null;
  routes: DeliveryRoute[];
  trucks: Truck[];
  drivers: Driver[];
  clients: Client[];
  visits: Record<string, Visit>;
  masterTenants?: TenantSummary[];
}

export interface TrackingResponse {
  tenant: {
    id: string;
    businessName: string;
    username: string;
  };
  client: {
    id: string;
    trackingCode: string;
    name: string;
    colonia: string;
    address: string;
    shift: Shift;
    days: number[];
    lat: number;
    lng: number;
    hasLocation: boolean;
    pricePerGarrafon: number;
    defaultQty: number;
    borrowedGarrafones: number;
    creditBalance: number;
  };
  visit: Visit | null;
  driver: {
    name: string;
    vehicle: string;
    isSharingLocation: boolean;
    lat: number | null;
    lng: number | null;
    updatedAt: number;
  };
  scheduledToday: boolean;
  stopsAhead: number;
  showDriverPin: boolean;
}

export interface AuthStatusResponse {
  masterConfigured: boolean;
  masterSource: 'env' | 'claimed' | 'unset';
}

export type StaffSession =
  | {
      role: 'master';
      token: string;
    }
  | {
      role: 'owner';
      tenantId: string;
      businessName: string;
      username: string;
      token: string;
    }
  | {
      role: 'driver';
      tenantId: string;
      businessName: string;
      driverId: string;
      driverName: string;
      token: string;
    };
