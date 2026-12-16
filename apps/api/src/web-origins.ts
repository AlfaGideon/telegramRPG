/**
 * Внешние origin панели (например, GitHub Pages: https://alfagideon.github.io).
 *
 * Задаются через WEB_ORIGINS — список через запятую. Если переменная пуста,
 * панель работает только со своего origin (как и раньше), а CORS выключен.
 */
export function allowedOrigins(): string[] {
  const raw = process.env.WEB_ORIGINS ?? '';
  return raw
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function normalize(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

export function isAllowedOrigin(origin: string | undefined): origin is string {
  if (!origin) return false;
  const candidate = normalize(origin);
  return allowedOrigins().some((item) => normalize(item) === candidate);
}

/**
 * Атрибуты cookie сессии. Запрос с разрешённого внешнего origin
 * (страница на GitHub Pages → API на туннеле) требует SameSite=None
 * и Secure, иначе браузер не приложит cookie к запросу.
 * Свой origin (127.0.0.1:3000, APK) остаётся на строгом SameSite=Strict.
 */
export function sessionCookiePolicy(origin: string | undefined): {
  sameSite: 'none' | 'strict';
  secure: boolean;
} {
  return isAllowedOrigin(origin)
    ? { sameSite: 'none', secure: true }
    : { sameSite: 'strict', secure: false };
}
