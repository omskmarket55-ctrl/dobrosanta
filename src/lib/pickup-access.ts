export type PickupAccessReason = 'available' | 'waiting' | 'held' | 'cancelled' | 'missing' | 'revoked' | 'expired';
export interface PickupAccessInput {
  gameType: string; gameStatus?: string; assignmentStatus: string; pairStatus: string; openTicketsCount: number;
  secret: { revokedAt: Date | null; storageUntil: Date | null } | null; now: Date;
}
const CORPORATE_ACTIVE = ['ASSIGNED','ACCEPTED','ORDERED','SHIPPED','ARRIVED','READY_VERIFIED','RELEASED','RECEIVED','COMPLETED'];
/** The corporate exception removes mutual verification and storage-date gates, not recipient authorization. */
export function pickupAccess(p: PickupAccessInput): { allowed: boolean; reason: PickupAccessReason } {
  const corporate = p.gameType === 'CORPORATE';
  if (corporate && (p.gameStatus === 'CANCELLED' || !CORPORATE_ACTIVE.includes(p.assignmentStatus) || p.pairStatus === 'CANCELLED')) return { allowed:false, reason:'cancelled' };
  if (!corporate && !['RELEASED','RECEIVED','COMPLETED'].includes(p.assignmentStatus)) return { allowed:false, reason:'waiting' };
  if (p.openTicketsCount > 0 || !['RELEASED','COMPLETED',...(corporate?['ACTIVE']:[])].includes(p.pairStatus)) return { allowed:false, reason:'held' };
  if (!p.secret) return { allowed:false, reason:'missing' };
  if (p.secret.revokedAt) return { allowed:false, reason:'revoked' };
  if (!corporate && (!p.secret.storageUntil || p.secret.storageUntil <= p.now)) return { allowed:false, reason:'expired' };
  return { allowed:true, reason:'available' };
}
export function corporateReceiptAvailable(p: { gameStatus?:string; assignmentStatus:string; pairStatus:string; openTicketsCount:number }): boolean {
  return p.gameStatus !== 'CANCELLED' && ['SHIPPED','ARRIVED','READY_VERIFIED','RELEASED'].includes(p.assignmentStatus) && ['ACTIVE','RELEASED'].includes(p.pairStatus) && p.openTicketsCount === 0;
}
