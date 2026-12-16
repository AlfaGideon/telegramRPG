export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Адрес API. По умолчанию (свой сервер, APK, dev-прокси) — тот же
 * origin, что и у панели: `/api`. Для GitHub Pages сборка получает
 * внешний адрес через VITE_API_URL (например, https://rpg.example.com).
 */
const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
const API_BASE = API_ORIGIN ? `${API_ORIGIN}/api` : '/api';
const CROSS_ORIGIN = API_ORIGIN !== '';

/** Полный URL эндпоинта API (для fetch, EventSource и т.п.). */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

let csrfFromHeader: string | null = null;

function getCookie(name: string): string | null {
  const prefix = `${name}=`;
  const found = document.cookie
    .split('; ')
    .find((part) => part.startsWith(prefix));
  return found ? decodeURIComponent(found.slice(prefix.length)) : null;
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (method !== 'GET' && method !== 'HEAD') {
    // При своём origin CSRF лежит в cookie, при внешнем API cookie
    // чужого домена недоступна — сервер отдаёт токен в заголовке.
    const csrf = csrfFromHeader ?? (CROSS_ORIGIN ? null : getCookie('csrf'));
    if (csrf) headers['x-csrf-token'] = csrf;
  }

  const response = await fetch(apiUrl(path), {
    method,
    headers,
    credentials: CROSS_ORIGIN ? 'include' : 'same-origin',
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const csrfHeader = response.headers.get('x-csrf-token');
  if (csrfHeader) csrfFromHeader = csrfHeader;

  if (!response.ok) {
    let message = `Ошибка ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Тело не JSON — оставляем статус.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}
