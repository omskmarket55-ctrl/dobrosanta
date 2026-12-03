'use client';

import { type PageOperation, type TechnicalCode } from './technical-error-contract';
const recent = new Map<string, number>();
const reported = new WeakSet<object>();
export function alreadyReported(value: unknown) { return Boolean(value && typeof value === 'object' && reported.has(value)); }
export async function reportClientError(operation: PageOperation, code: Extract<TechnicalCode, 'CLIENT_NETWORK' | 'CLIENT_RUNTIME' | 'CLIENT_RENDER' | 'INVALID_RESPONSE'>, error?: unknown): Promise<string | null> {
  if (error && typeof error === 'object') reported.add(error);
  const key = `${operation}:${code}`, now = Date.now();
  if (now - (recent.get(key) ?? 0) < 60_000) return null;
  recent.set(key, now);
  try {
    const response = await globalThis.fetch('/api/diagnostics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation, code }), keepalive: true });
    if (!response.ok || response.status === 204) return null;
    const json = await response.json(); return typeof json.errorId === 'string' && /^[a-f0-9-]{36}$/.test(json.errorId) ? json.errorId : null;
  } catch { return null; }
}
export function monitoredFetch(operation: PageOperation): typeof fetch {
  return async (input, init) => {
    try { return await globalThis.fetch(input, init); }
    catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      const safeError = new Error('Не удалось подключиться к сервису. Проверьте соединение и повторите попытку.');
      void reportClientError(operation, 'CLIENT_NETWORK', safeError);
      throw safeError;
    }
  };
}
export function friendlyRequestError(data: { error?: string; errorId?: string }, fallback: string) {
  const message = data.error || fallback;
  return typeof data.errorId === 'string' && /^[a-f0-9-]{36}$/.test(data.errorId) ? `${message} Номер ошибки: ${data.errorId}` : message;
}

export async function responseJson(response: Response, operation: PageOperation): ReturnType<Response['json']> {
  try { return await response.json(); }
  catch {
    const safeError = new Error('Сервис вернул неожиданный ответ. Обновите страницу или повторите попытку позже.');
    void reportClientError(operation, 'INVALID_RESPONSE', safeError);
    throw safeError;
  }
}
