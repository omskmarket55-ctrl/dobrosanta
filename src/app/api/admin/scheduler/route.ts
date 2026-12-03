import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextResponse } from 'next/server';
import { AuthError, requireRole } from '@/lib/auth';
import { runSchedulerTick } from '@/lib/scheduler';

export async function POST() {
  try {
    await requireRole(['SUPERADMIN']);
    const report = await runSchedulerTick();
    return NextResponse.json({ ok: true, report });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/admin/scheduler', 'Ошибка выполнения планировщика', 'POST');
  }
}
