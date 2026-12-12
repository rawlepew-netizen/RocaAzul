import type {DeliveryStatus, Shift} from '../types.ts';

export const DAY_NAMES_SHORT = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const DAY_NAMES_FULL = [
  '',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIsoWeekday(): number {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
}

export function formatTodayLong(): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

export function formatMXN(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatTime(ts?: number): string {
  if (!ts) return '';
  return new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function shiftLabel(shift: Shift | 'all'): string {
  if (shift === 'manana') return 'Mañana';
  if (shift === 'tarde') return 'Tarde';
  if (shift === 'none') return 'Sin turno';
  return 'Todos';
}

export function statusLabel(status: DeliveryStatus): string {
  switch (status) {
    case 'entregado':
      return 'Entregado';
    case 'no_entregado':
      return 'No se entregó';
    case 'no_necesita':
      return 'Hoy no ocupa';
    default:
      return 'Pendiente';
  }
}

export function formatDaysShort(days: number[]): string {
  if (days.length >= 6) return 'Lun a Sáb';
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => DAY_NAMES_SHORT[d] || '')
    .filter(Boolean)
    .join(' · ');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const full = digits.length === 10 ? `521${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

export function buildTrackingUrl(trackingCode: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('track', trackingCode);
  return url.toString();
}
