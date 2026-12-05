import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma } from './prisma';
import { classifyTechnicalError, ERROR_LABELS, METHODS, OPERATION_LABELS, PAGE_LABELS, type TechnicalCode, type TechnicalMethod, type TechnicalOperation } from './technical-error-contract';

const windows = new Map<string, { start: number; count: number }>();
let lastPruned = 0;
let persistencePausedUntil = 0;
export function allowDiagnostic(key: string, limit: number, now = Date.now()): boolean {
  const current = windows.get(key);
  if (!current || now - current.start >= 60_000) { windows.set(key, { start: now, count: 1 }); return true; }
  if (current.count >= limit) return false;
  current.count++; return true;
}
export async function recordTechnicalError(input: { source: 'server' | 'client'; operation: TechnicalOperation; method: TechnicalMethod; code: TechnicalCode; providerCode?: string | null; status?: number }): Promise<string> {
  const id = randomUUID();
  const event = { id, createdAt: new Date(), source: input.source === 'client' ? 'client' : 'server', operation: Object.hasOwn(OPERATION_LABELS, input.operation) || Object.hasOwn(PAGE_LABELS, input.operation) ? input.operation : '/page', method: METHODS.includes(input.method) ? input.method : 'UNKNOWN', code: Object.hasOwn(ERROR_LABELS, input.code) ? input.code : 'UNEXPECTED', providerCode: input.providerCode && /^(P\d{4}|TBANK_\d{1,6})$/.test(input.providerCode) ? input.providerCode : null, status: input.source === 'client' ? 0 : 500 };
  // Console fallback is useful if PostgreSQL is down. Never stringify an exception.
  console.error(JSON.stringify({ event: 'technical_error', ...event }));
  if (!allowDiagnostic(`write:${event.source}:${event.operation}:${event.code}`, 10)) return id;
  if (Date.now() < persistencePausedUntil) return id;
  let persisted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prisma.technicalError.create({ data: event }).then(() => { persisted = true; }).catch(() => { persistencePausedUntil = Date.now() + 30000; }),
      new Promise<void>(resolve => { timer = setTimeout(() => { persistencePausedUntil = Date.now() + 30000; resolve(); }, 750); }),
    ]);
    if (persisted && Date.now() - lastPruned > 6 * 3600_000) {
      lastPruned = Date.now();
      void prisma.technicalError.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86400_000) } } }).catch(() => undefined);
    }
  } catch { /* Reporting must not replace or delay the original operation. */ }
  finally { if (timer) clearTimeout(timer); }
  return id;
}
export function reportTechnicalError(error: unknown, operation: TechnicalOperation, method: TechnicalMethod = 'UNKNOWN') {
  return recordTechnicalError({ source: 'server', operation, method, ...classifyTechnicalError(error) });
}
export async function technicalErrorResponse(error: unknown, operation: TechnicalOperation, message: string, method: TechnicalMethod = 'UNKNOWN') {
  const errorId = await reportTechnicalError(error, operation, method);
  return NextResponse.json({ error: message, errorId }, { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Error-ID': errorId } });
}
