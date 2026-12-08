import {describe,it,expect} from 'vitest';
import {corporatePartnerName,corporatePartnerLabel,corporatePartnerInitials} from '@/lib/corporate-exchange';
describe('corporate partner identity boundary',()=>{
  it('only exposes first and last names for a corporate assignment',()=>{
    const person={firstName:'Анна',lastName:'Смирнова',email:'PRIVATE-EMAIL',phone:'PRIVATE-PHONE',passwordHash:'PRIVATE-HASH',id:'PRIVATE-ID'};
    expect(corporatePartnerName('CORPORATE',person)).toEqual({firstName:'Анна',lastName:'Смирнова'});
  });
  it('never includes identities in public or unknown game types',()=>{
    for(const type of['PUBLIC','UNKNOWN',''])expect(corporatePartnerName(type,{firstName:'PRIVATE',lastName:'NAME'})).toBeUndefined();
  });
  it('does not fabricate a partner before assignments exist',()=>{
    expect(corporatePartnerName('CORPORATE',null)).toBeUndefined();expect(corporatePartnerName('CORPORATE')).toBeUndefined();
  });
  it('formats multiword names and initials without exposing other account fields',()=>{
    expect(corporatePartnerLabel({firstName:' Анна Мария ',lastName:' Смирнова '})).toBe('Анна Мария Смирнова');
    expect(corporatePartnerInitials({firstName:' Анна Мария ',lastName:' Смирнова '})).toBe('АС');
    expect(corporatePartnerInitials({firstName:'',lastName:''})).toBe('?');
  });
});
