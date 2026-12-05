import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PARTICIPANT_SECTIONS } from './admin-participants-contract';
export const participantIdentitySelect = {id:true,firstName:true,lastName:true,middleName:true,email:true,phone:true,login:true,role:true,status:true,corporateOnly:true,isTestAccount:true,createdAt:true,emailVerifiedAt:true,phoneVerifiedAt:true} satisfies Prisma.UserSelect;
export const participantGameSelect = {id:true,title:true,type:true,status:true,planCodeSnapshot:true,tariffExpiresAt:true,registrationEndsAt:true,drawScheduledAt:true,organization:{select:{id:true,name:true}}} satisfies Prisma.GameSelect;
export const participantListQuery = z.object({q:z.string().trim().max(100).default(''),status:z.enum(['all','ACTIVE','SUSPENDED','BANNED']).default('all'),role:z.enum(['all','USER','ORGANIZER','MODERATOR','FINANCE','SUPERADMIN']).default('all'),kind:z.enum(['all','corporate','regular']).default('all'),test:z.enum(['all','yes','no']).default('all'),wish:z.enum(['all','yes','no']).default('all'),cursor:z.string().uuid().optional()});
export const participantDetailQuery = z.object({section:z.enum(['profile',...Object.keys(PARTICIPANT_SECTIONS) as Array<keyof typeof PARTICIPANT_SECTIONS>]).default('profile'),cursor:z.string().uuid().optional()});
export function participantWhere(q:z.infer<typeof participantListQuery>):Prisma.UserWhereInput {
  const tokens=/^[+\d()\s-]+$/.test(q.q)&&q.q.replace(/\D/g,'').length>=4?[q.q.replace(/\D/g,'').replace(/^8(?=\d{10}$)/,'7')]:q.q.split(/\s+/).filter(Boolean).slice(0,6);
  return {...(q.status!=='all'?{status:q.status}:{}),...(q.role!=='all'?{role:q.role}:{}),...(q.kind!=='all'?{corporateOnly:q.kind==='corporate'}:{}),...(q.test!=='all'?{isTestAccount:q.test==='yes'}:{}),...(q.wish==='yes'?{wishes:{some:{}}}:q.wish==='no'?{wishes:{none:{}}}:{}),
    ...(tokens.length?{AND:tokens.map(token=>({OR:[...['id','firstName','lastName','middleName','email','phone','login'].map(field=>({[field]:{contains:token,mode:'insensitive'}})),{organizations:{some:{name:{contains:token,mode:'insensitive'}}}},{memberships:{some:{game:{organization:{name:{contains:token,mode:'insensitive'}}}}}}]}))}:{}),
  };
}
export const adminParticipantHeaders={'Cache-Control':'no-store, max-age=0'};
export function participantPage<T extends {id:string}>(rows:T[],total:number) { return {rows:rows.slice(0,25),total,nextCursor:rows.length>25?rows[24].id:null}; }
