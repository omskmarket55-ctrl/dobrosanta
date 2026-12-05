import { NextRequest,NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError,requireRole } from '@/lib/auth';
import { participantDetailQuery,participantIdentitySelect,participantGameSelect,participantPage,adminParticipantHeaders as headers } from '@/lib/admin-participants';
import { giftSelect,giftDto } from '@/lib/organizer-exchange-data';
import { loadPickupSummaries } from '@/lib/pickup-metadata';
import { humanExchangeReason } from '@/lib/format';
import { paidTariffExpiry } from '@/lib/corporate-access';
import { technicalErrorResponse } from '@/lib/technical-errors';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest,context:{params:Promise<{id:string}>}) {
  try {
    const staff=await requireRole(['MODERATOR','SUPERADMIN']);
    const {id}=await context.params;
    if(!z.string().uuid().safeParse(id).success)throw new AuthError('Некорректный номер участника',422);
    const parsed=participantDetailQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if(!parsed.success)throw new AuthError('Проверьте раздел карточки участника',422);
    const {section,cursor}=parsed.data;
    const exists=await prisma.user.findUnique({where:{id},select:{id:true}});
    if(!exists)throw new AuthError('Участник не найден',404);
    const paging={take:26,orderBy:[{createdAt:'desc' as const},{id:'desc' as const}],...(cursor?{cursor:{id:cursor},skip:1}:{})};
    let result:unknown;
    if(section==='profile') {
      const [person,lastSession,activeSessions]=await prisma.$transaction([
        prisma.user.findUniqueOrThrow({where:{id},select:{...participantIdentitySelect,updatedAt:true,isAdultConfirmed:true,mfaEnabled:true,_count:{select:{memberships:true,wishes:true,giverAssignments:true,recipientAssignments:true,organizations:true,orders:true,tickets:true,consents:true}}}}),
        prisma.session.findFirst({where:{userId:id},orderBy:{createdAt:'desc'},select:{createdAt:true}}),
        prisma.session.count({where:{userId:id,expiresAt:{gt:new Date()}}}),
      ]);
      const {_count,...participant}=person;
      result={participant,counts:_count,lastSignInAt:lastSession?.createdAt??null,activeSessions};
    } else if(section==='games') {
      const where={OR:[{memberships:{some:{userId:id}}},{organization:{ownerId:id}}]};
      const [rows,total]=await prisma.$transaction([
        prisma.game.findMany({...paging,where,select:{...participantGameSelect,organization:{select:{id:true,name:true,ownerId:true}},memberships:{where:{userId:id},select:{status:true,isOrganizer:true,joinedAt:true}},orders:{where:{type:'CORPORATE_PLAN',status:'PAID',paidAt:{not:null}},orderBy:{paidAt:'desc'},take:1,select:{paidAt:true}},_count:{select:{memberships:true,wishes:true}}}}),
        prisma.game.count({where}),
      ]);
      result={section,...participantPage(rows.map(({memberships,_count,organization,orders,...game})=>({...game,tariffExpiresAt:game.tariffExpiresAt??(orders[0]?.paidAt?paidTariffExpiry(orders[0].paidAt):null),organization:organization?{id:organization.id,name:organization.name}:null,isOwner:organization?.ownerId===id,membership:memberships[0]??null,participantsCount:_count.memberships,wishesCount:_count.wishes})),total)};
    } else if(section==='wishes') {
      const where={userId:id};
      const [rows,total]=await prisma.$transaction([
        prisma.wish.findMany({...paging,where,select:{id:true,title:true,description:true,interests:true,dislikes:true,productLinks:true,status:true,moderationNote:true,createdAt:true,updatedAt:true,game:{select:participantGameSelect},budgetTier:{select:{title:true}},pickupPoint:{select:{provider:true,city:true,region:true,address:true,externalId:true,altProvider:true,altAddress:true,confirmed:true}}}}),
        prisma.wish.count({where}),
      ]);
      result={section,...participantPage(rows,total)};
    } else if(section==='exchanges') {
      const where={assignments:{some:{OR:[{giverId:id},{recipientId:id}]}}};
      const [rows,total]=await prisma.$transaction([
        prisma.pair.findMany({...paging,where,select:{id:true,status:true,holdReason:true,createdAt:true,releasedAt:true,completedAt:true,game:{select:participantGameSelect},budgetTier:{select:{id:true,title:true,slug:true}},_count:{select:{tickets:{where:{status:{in:['OPEN','IN_REVIEW']}}}}},assignments:{orderBy:[{createdAt:'asc'},{id:'asc'}],select:giftSelect}}}),
        prisma.pair.count({where}),
      ]);
      const page=participantPage(rows,total);
      const summaries=await loadPickupSummaries(page.rows.flatMap(p=>p.assignments.flatMap(a=>a.pickupSecret?[a.pickupSecret]:[])));
      result={section,...page,rows:page.rows.map((p,i)=>({id:p.id,number:i+1,status:p.status,holdReason:p.holdReason?humanExchangeReason(p.holdReason):null,createdAt:p.createdAt,releasedAt:p.releasedAt,completedAt:p.completedAt,game:p.game,budget:p.budgetTier,openTicketsCount:p._count.tickets,assignments:p.assignments.map(a=>giftDto(a,summaries))}))};
    } else if(section==='orders') {
      const where={OR:[{userId:id},{organization:{ownerId:id}}]};
      const [rows,total]=await prisma.$transaction([
        prisma.order.findMany({...paging,where,select:{id:true,orderNumber:true,type:true,status:true,amountKopecks:true,createdAt:true,paidAt:true,game:{select:participantGameSelect},organization:{select:{id:true,name:true}},invoices:{select:{id:true,number:true,status:true}},acts:{select:{id:true,number:true,signingStatus:true}},payments:{orderBy:{createdAt:'desc'},select:{id:true,paymentId:true,status:true,acquiringMode:true,createdAt:true}}}}),
        prisma.order.count({where}),
      ]);
      result={section,...participantPage(rows,total)};
    } else if(section==='tickets') {
      const where={OR:[{authorId:id},{pair:{assignments:{some:{OR:[{giverId:id},{recipientId:id}]}}}}]};
      const [rows,total]=await prisma.$transaction([
        prisma.ticket.findMany({...paging,where,select:{id:true,category:true,subject:true,message:true,status:true,resolution:true,createdAt:true,updatedAt:true,author:{select:{id:true,firstName:true,lastName:true}},moderator:{select:{firstName:true,lastName:true}},pair:{select:{id:true,status:true,game:{select:participantGameSelect}}}}}),
        prisma.ticket.count({where}),
      ]);
      result={section,...participantPage(rows,total)};
    } else if(section==='companies') {
      const where={ownerId:id};
      const [rows,total]=await prisma.$transaction([
        prisma.organization.findMany({...paging,where,select:{id:true,name:true,inn:true,docsEmail:true,contactName:true,createdAt:true,_count:{select:{games:true}}}}),
        prisma.organization.count({where}),
      ]);
      result={section,...participantPage(rows,total)};
    } else {
      const where={userId:id};
      const [rows,total]=await prisma.$transaction([
        prisma.consent.findMany({...paging,orderBy:[{acceptedAt:'desc'},{id:'desc'}],where,select:{id:true,type:true,version:true,accepted:true,acceptedAt:true}}),
        prisma.consent.count({where}),
      ]);
      result={section,...participantPage(rows,total)};
    }
    await prisma.auditLog.create({data:{actorId:staff.id,action:'ADMIN_PARTICIPANT_VIEWED',entity:'User',entityId:id,metadata:{section}}});
    return NextResponse.json(result,{headers});
  } catch(error) {
    if(error instanceof AuthError)return NextResponse.json({error:error.message},{status:error.status,headers});
    return technicalErrorResponse(error,'/api/admin/participants/[id]','Не удалось загрузить карточку участника','GET');
  }
}
