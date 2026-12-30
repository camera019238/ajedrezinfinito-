const CANDIDATE_SERVER_URL = String(import.meta.env.VITE_SERVER_URL || '')
  .trim()
  .replace(/\/+$/, '');
const RAW_SERVER_URL = /^https?:\/\//i.test(CANDIDATE_SERVER_URL) ? CANDIDATE_SERVER_URL : '';

export const HAS_EXTERNAL_SERVER = Boolean(RAW_SERVER_URL);

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return RAW_SERVER_URL ? `${RAW_SERVER_URL}${normalized}` : normalized;
}

export function wsUrl(path = '/ws'): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (RAW_SERVER_URL) {
    try {
      const parsed = new URL(RAW_SERVER_URL);
      const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${parsed.host}${normalized}`;
    } catch {
      // Fallback to current origin
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${normalized}`;
}

export function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}
