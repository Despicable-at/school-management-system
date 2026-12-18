export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');

export function getToken() {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem('gls_access_token');
}

export function saveSession(token: string, user: unknown) {
  window.sessionStorage.setItem('gls_access_token', token);
  window.sessionStorage.setItem('gls_user', JSON.stringify(user));
}

export function clearSession() {
  window.sessionStorage.removeItem('gls_access_token');
  window.sessionStorage.removeItem('gls_user');
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
  return body as T;
}

export type SchoolClass = {
  id: string; name: string; stream?: string | null; level: string; level_code: string; student_count: number;
};
export type Student = {
  id: string; admission_number: string; first_name: string; middle_name?: string | null; last_name: string;
  date_of_birth?: string | null; gender?: string | null; status: string; level: string; class_name?: string | null;
  roll_number?: string | null; primary_guardian?: string | null; guardian_phone?: string | null;
};
