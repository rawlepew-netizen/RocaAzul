const SERVER_URL_STORAGE_KEY = 'bluerock_server_url_v1';
const ENV_API_BASE = normalizeServerUrl(import.meta.env.VITE_API_BASE_URL || '');
const IS_CAPACITOR_BUILD = import.meta.env.VITE_CAPACITOR_BUILD === 'true';

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function isCapacitorNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
  };
  if (win.Capacitor?.isNativePlatform?.()) {
    return true;
  }
  return (
    IS_CAPACITOR_BUILD &&
    (window.location.protocol === 'capacitor:' || window.location.hostname === 'localhost')
  );
}

export function getSavedServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return normalizeServerUrl(localStorage.getItem(SERVER_URL_STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

export function saveServerUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return normalized;
}

export function getApiBaseUrl(): string {
  if (!isCapacitorNativeApp() && !ENV_API_BASE) {
    return '';
  }
  return getSavedServerUrl() || ENV_API_BASE;
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
