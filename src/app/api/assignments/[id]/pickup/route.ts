import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { decodePickupDetails, visiblePickupDetails } from '@/lib/pickup-details';
import { pickupAccess, type PickupAccessReason } from '@/lib/pickup-access';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
const reasons:Record<Exclude<PickupAccessReason,'available'>,string> = {
  waiting:'Данные выдачи закрыты до взаимного подтверждения обеих сторон',
  held:'Доступ к данным выдачи приостановлен до завершения проверки обращения',
  cancelled:'Назначение или игра больше не активны',
  missing:'Даритель ещё не добавил данные получения',
  revoked:'Даритель отозвал данные получения. Уточните актуальные данные.',
  expired:'Срок хранения заказа в ПВЗ истёк. Обратитесь в поддержку для согласования.',
};
export async function GET(_req:NextRequest,context:{params:Promise<{id:string}>}) {
  try {
    const user=await requireUser();
    const {id}=await context.params;
    const assignment=await prisma.assignment.findUnique({where:{id},include:{
      game:{select:{type:true,status:true}},pair:{include:{tickets:{where:{status:{in:['OPEN','IN_REVIEW']}}}}},
      pickupSecret:true,giftOrder:{select:{provider:true,maskedOrderRef:true,storageUntil:true}},
    }});
    if(!assignment)throw new AuthError('Назначение не найдено',404);
    if(assignment.recipientId!==user.id)throw new AuthError('Доступ к данным выдачи запрещён',403);
    if(assignment.game.type==='CORPORATE') {
      const membership=await prisma.gameMembership.findUnique({where:{gameId_userId:{gameId:assignment.gameId,userId:user.id}},select:{status:true}});
      if(!membership||membership.status==='REMOVED')throw new AuthError('Нет доступа к этой корпоративной игре',403);
    }
    const now=new Date();
    const access=pickupAccess({gameType:assignment.game.type,gameStatus:assignment.game.status,assignmentStatus:assignment.status,pairStatus:assignment.pair.status,openTicketsCount:assignment.pair.tickets.length,secret:assignment.pickupSecret,now});
    if(!access.allowed)throw new AuthError(reasons[access.reason as Exclude<PickupAccessReason,'available'>],['missing','revoked'].includes(access.reason)?404:403);
    const secret=assignment.pickupSecret!;
    const details=visiblePickupDetails(decodePickupDetails(secret),now);
    await prisma.auditLog.create({data:{actorId:user.id,action:'PICKUP_SECRET_VIEWED',entity:'Assignment',entityId:assignment.id,metadata:{version:secret.version,corporate:assignment.game.type==='CORPORATE'}}});
    return NextResponse.json({...details,serverTime:now.toISOString(),instructions:secret.instructions,
      storageUntil:secret.storageUntil?.toISOString()??null,storageExpired:Boolean(secret.storageUntil&&secret.storageUntil<=now),
      provider:assignment.giftOrder?.provider??null,maskedOrderRef:assignment.giftOrder?.maskedOrderRef??null,
    },{headers});
  }catch(error){
    if(error instanceof AuthError)return NextResponse.json({error:error.message},{status:error.status,headers});
    return technicalErrorResponse(error,'/api/assignments/[id]/pickup','Ошибка получения данных выдачи','GET');
  }
}
