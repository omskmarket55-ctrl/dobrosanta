import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { AuthError, requireRole } from '@/lib/auth';
import { executeGameDraw, previewGameDraw } from '@/lib/draw';

const drawSchema = z.object({
  gameId: z.string().uuid(),
});

export async function GET(req: NextRequest) {
  try {
    await requireRole(['SUPERADMIN', 'MODERATOR']);
    const gameId = req.nextUrl.searchParams.get('gameId');
    if (!gameId) {
      return NextResponse.json({ error: 'Укажите gameId' }, { status: 422 });
    }
    const preview = await previewGameDraw(gameId);
    return NextResponse.json({ preview });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/draw', 'Ошибка предварительного расчёта', 'GET');
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireRole(['SUPERADMIN']);
    const body = await req.json();
    const parsed = drawSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Некорректный gameId' }, { status: 422 });
    }

    const result = await executeGameDraw(parsed.data.gameId, admin.id);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/admin/draw', 'Ошибка выполнения жеребьёвки', 'POST');
  }
}
