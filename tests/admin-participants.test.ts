import { describe,it,expect } from 'vitest';
import { participantListQuery,participantWhere,participantPage } from '@/lib/admin-participants';

describe('admin participant directory queries',()=>{
  it('includes all registered accounts by default, including staff and test accounts',()=>{
    expect(participantWhere(participantListQuery.parse({}))).toEqual({});
  });
  it('bounds search and rejects invalid roles, statuses and cursors',()=>{
    for(const input of [{role:'ROOT'},{status:'DELETED'},{cursor:'not-a-user-id'},{q:'X'.repeat(101)}])expect(participantListQuery.safeParse(input).success).toBe(false);
  });
  it('combines name tokens and searches corporate memberships without accepting ORM syntax',()=>{
    const where=participantWhere(participantListQuery.parse({q:'Иван Петров',kind:'corporate',wish:'yes',test:'no'}));
    expect(where).toMatchObject({corporateOnly:true,isTestAccount:false,wishes:{some:{}}});
    expect(where.AND).toHaveLength(2);expect(JSON.stringify(where)).toContain('memberships');
    const literal=JSON.stringify(participantWhere(participantListQuery.parse({q:'{"role":"SUPERADMIN"}'})));expect(literal).toContain('contains');
  });
  it('normalizes formatted Russian phone searches',()=>{
    const where=participantWhere(participantListQuery.parse({q:'8 (900) 123-45-67'}));
    expect(JSON.stringify(where)).toContain('79001234567');expect(where.AND).toHaveLength(1);
  });
  it('returns a bounded page and a continuation only when more records exist',()=>{
    const rows=Array.from({length:26},(_,i)=>({id:String(i)}));
    expect(participantPage(rows,26)).toMatchObject({total:26,nextCursor:'24'});expect(participantPage(rows,26).rows).toHaveLength(25);
    expect(participantPage(rows.slice(0,25),25).nextCursor).toBeNull();
  });
});
