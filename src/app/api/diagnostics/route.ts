import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { allowDiagnostic, recordTechnicalError } from '@/lib/technical-errors';
import { PAGE_LABELS } from '@/lib/technical-error-contract';

export const dynamic = 'force-dynamic';
const schema = z.object({ operation: z.enum(Object.keys(PAGE_LABELS) as [keyof typeof PAGE_LABELS, ...Array<keyof typeof PAGE_LABELS>]), code: z.enum(['CLIENT_NETWORK', 'CLIENT_RUNTIME', 'CLIENT_RENDER', 'INVALID_RESPONSE']) }).strict();
export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store, max-age=0' };
  if (!req.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({ error: 'Требуется JSON' }, { status: 415, headers });
  const origin = req.headers.get('origin');
  if (origin && origin !== req.nextUrl.origin && origin !== process.env.APP_URL?.replace(/\/$/, '')) return NextResponse.json({ error: 'Недопустимый источник' }, { status: 403, headers });
  const reader = req.body?.getReader();
  if (!reader) return NextResponse.json({ error: 'Пустой запрос' }, { status: 422, headers });
  try {
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 1024) { await reader.cancel(); return NextResponse.json({ error: 'Слишком большой запрос' }, { status: 413, headers }); } chunks.push(value); }
    const parsed = schema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!parsed.success) return NextResponse.json({ error: 'Некорректные параметры' }, { status: 422, headers });
    if (!allowDiagnostic('client-global', 20) || !allowDiagnostic(`client:${parsed.data.operation}:${parsed.data.code}`, 2)) return new NextResponse(null, { status: 204, headers });
    const errorId = await recordTechnicalError({ source: 'client', ...parsed.data, method: 'RENDER', status: 0 });
    return NextResponse.json({ errorId }, { headers });
  } catch { return NextResponse.json({ error: 'Некорректный запрос' }, { status: 422, headers }); }
  finally { reader.releaseLock(); }
}
