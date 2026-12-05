import { NextRequest,NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError,requireRole } from '@/lib/auth';
import { participantListQuery,participantWhere,participantIdentitySelect,participantPage,adminParticipantHeaders as headers } from '@/lib/admin-participants';
import { technicalErrorResponse } from '@/lib/technical-errors';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest) {
  try {
    await requireRole(['MODERATOR','SUPERADMIN']);
    const parsed=participantListQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if(!parsed.success)throw new AuthError('Проверьте параметры поиска участников',422);
    const q=parsed.data,where=participantWhere(q);
    const [rows,total]=await prisma.$transaction([
      prisma.user.findMany({where,select:{...participantIdentitySelect,_count:{select:{memberships:true,wishes:true,giverAssignments:true,recipientAssignments:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:26,...(q.cursor?{cursor:{id:q.cursor},skip:1}:{})}),
      prisma.user.count({where}),
    ]);
    return NextResponse.json(participantPage(rows,total),{headers});
  } catch(error) {
    if(error instanceof AuthError)return NextResponse.json({error:error.message},{status:error.status,headers});
    return technicalErrorResponse(error,'/api/admin/participants','Не удалось загрузить участников','GET');
  }
}
