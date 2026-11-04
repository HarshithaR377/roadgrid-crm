/**
 * Central place the app talks to the real backend from.
 *
 * Every function in `src/services/*` now calls the Express/PostgreSQL API at
 * API_BASE_URL instead of the old in-memory mock (`src/data/db.ts`, no longer
 * used). Function signatures and return types are unchanged, so pages and
 * components did not need to change.
 */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

const TOKEN_KEY = 'roadgrid.auth.token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Thin fetch wrapper: adds the JWT, base URL, JSON headers, and turns non-2xx responses into ApiError. */
export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });

  if (res.status === 401) {
    // Session expired or not logged in — clear the stale token and force a fresh login.
    setAuthToken(null);
    window.dispatchEvent(new Event('roadgrid:unauthorized'));
  }

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // response had no JSON body
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function get<T>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'GET' });
}

export function post<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined });
}

export function put<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined });
}

export function del<T = void>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'DELETE' });
}

async function errorMessageFrom(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body?.error) return body.error;
  } catch {
    // response had no JSON body
  }
  return res.statusText || `Request failed (${res.status})`;
}

function handleUnauthorized(status: number) {
  if (status === 401) {
    setAuthToken(null);
    window.dispatchEvent(new Event('roadgrid:unauthorized'));
  }
}

/**
 * Uploads multipart form data with progress reporting (fetch can't report upload progress, so this uses XHR).
 * `onProgress` receives 0–100. Rejects with ApiError on non-2xx responses or network failure.
 */
export function uploadForm<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    const token = getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    // No Content-Type header: the browser sets multipart/form-data with the boundary itself.

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
    }

    xhr.onload = () => {
      handleUnauthorized(xhr.status);
      let body: unknown = undefined;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        // non-JSON body
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as T);
      const message = (body as { error?: string } | undefined)?.error ?? (xhr.statusText || `Upload failed (${xhr.status})`);
      reject(new ApiError(message, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError('Upload failed — check your connection and try again.', 0));
    xhr.send(form);
  });
}

/** Downloads a protected file with the auth token and hands it to the browser as a file save. */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  handleUnauthorized(res.status);
  if (!res.ok) throw new ApiError(await errorMessageFrom(res), res.status);

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before releasing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Kept only so `simulateNetwork` call sites that survive don't break; the real API no longer needs an artificial delay. */
export function simulateNetwork<T>(value: T): Promise<T> {
  return Promise.resolve(value);
}
