import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { technicalErrorResponse } from '@/lib/technical-errors';
import { ERROR_LABELS, OPERATION_LABELS, PAGE_LABELS } from '@/lib/technical-error-contract';

export const dynamic = 'force-dynamic';
const querySchema = z.object({ days: z.enum(['1', '7', '30']).default('1'), source: z.enum(['all', 'server', 'client']).default('all'), operation: z.string().max(160).optional(), code: z.string().max(50).optional(), id: z.string().uuid().optional(), cursor: z.string().uuid().optional() });
export async function GET(req: NextRequest) {
  try {
    await requireRole(['SUPERADMIN']);
    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) throw new AuthError('Некорректные фильтры журнала', 422);
    const q = parsed.data;
    if (q.operation && !Object.hasOwn(OPERATION_LABELS, q.operation) && !Object.hasOwn(PAGE_LABELS, q.operation)) throw new AuthError('Неизвестный раздел', 422);
    if (q.code && !Object.hasOwn(ERROR_LABELS, q.code)) throw new AuthError('Неизвестный тип ошибки', 422);
    const where = { createdAt: { gte: new Date(Date.now() - Number(q.days) * 86400_000) }, ...(q.source !== 'all' ? { source: q.source } : {}), ...(q.operation ? { operation: q.operation } : {}), ...(q.code ? { code: q.code } : {}), ...(q.id ? { id: q.id } : {}) };
    const [rows, total] = await Promise.all([
      prisma.technicalError.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 51, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) }),
      prisma.technicalError.count({ where }),
    ]);
    return NextResponse.json({ rows: rows.slice(0, 50), total, nextCursor: rows.length > 50 ? rows[49].id : null, serverTime: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { 'Cache-Control': 'no-store, max-age=0' } });
    return technicalErrorResponse(error, '/api/admin/technical-errors', 'Не удалось загрузить журнал ошибок', 'GET');
  }
}
