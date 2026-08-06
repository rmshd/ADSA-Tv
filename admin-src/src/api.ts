export type ApiUser = { username: string; role: 'admin' | 'usthad'; mustChangePassword?: boolean };

const COMMON_TOKEN_KEY = 'adsa_auth_token';
const LEGACY_TOKEN_KEYS = ['adsa_admin_auth_token', 'adsa_usthad_auth_token'];

export const getToken = () => {
  const current = localStorage.getItem(COMMON_TOKEN_KEY);
  if (current) return current;
  for (const key of LEGACY_TOKEN_KEYS) {
    const legacy = localStorage.getItem(key);
    if (legacy) {
      localStorage.setItem(COMMON_TOKEN_KEY, legacy);
      LEGACY_TOKEN_KEYS.forEach(oldKey => localStorage.removeItem(oldKey));
      return legacy;
    }
  }
  return '';
};

export const setToken = (token: string) => {
  if (token) localStorage.setItem(COMMON_TOKEN_KEY, token);
  else localStorage.removeItem(COMMON_TOKEN_KEY);
  LEGACY_TOKEN_KEYS.forEach(key => localStorage.removeItem(key));
};

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';
  const payload: any = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    if (response.status === 401) setToken('');
    throw new Error(payload?.message || `Request failed (${response.status})`);
  }
  return payload as T;
}

export const jsonBody = (value: unknown) => JSON.stringify(value);
