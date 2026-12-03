import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, isAdminRole, requireUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Authorized access to Invoice (ТС-...) or Act (ТСА-...).
 * Strict IDOR guard (T07): only order owner, org owner, or FINANCE/SUPERADMIN.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const type = req.nextUrl.searchParams.get('type') ?? 'invoice';

    if (type === 'act') {
      const act = await prisma.act.findUnique({
        where: { id },
        include: { order: { include: { organization: true } } },
      });
      if (!act) {
        return NextResponse.json({ error: 'Акт не найден' }, { status: 404 });
      }
      const isOwner =
        act.order.userId === user.id || act.order.organization?.ownerId === user.id;
      if (!isOwner && !isAdminRole(user.role)) {
        return NextResponse.json({ error: 'Нет доступа к документу' }, { status: 403 });
      }
      return NextResponse.json({ kind: 'ACT', document: act });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { order: { include: { organization: true } } },
    });
    if (!invoice) {
      return NextResponse.json({ error: 'Счёт не найден' }, { status: 404 });
    }
    const isOwner =
      invoice.order.userId === user.id || invoice.order.organization?.ownerId === user.id;
    if (!isOwner && !isAdminRole(user.role)) {
      return NextResponse.json({ error: 'Нет доступа к документу' }, { status: 403 });
    }
    return NextResponse.json({ kind: 'INVOICE', document: invoice });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/documents/[id]', 'Ошибка получения документа', 'GET');
  }
}
