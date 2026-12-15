// Fetch wrapper for the Rolar API. Same origin, so the browser sends the session cookie itself.
import { currentLocale, msg } from "./i18n";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Better Auth's error code on login routes (INVALID_OTP, ACCOUNT_SUSPENDED…). */
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.json === undefined ? "GET" : "POST"),
    headers: { "Accept-Language": currentLocale(), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }) },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? data?.message ?? msg().common.error(res.status), data?.code);
  return data as T;
}

/** What to show for a failed request: the API's own message, or "check your connection" when it never answered. */
export function errorText(e: unknown) {
  return e instanceof ApiError ? e.message : msg().app.offline;
}
