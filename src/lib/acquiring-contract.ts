export const ACQUIRING_MODES = ['sandbox', 'test', 'live'] as const;
export type AcquiringMode = typeof ACQUIRING_MODES[number];
export const TAXATIONS = { osn: 'Общая система', usn_income: 'УСН — доходы', usn_income_outcome: 'УСН — доходы минус расходы', esn: 'ЕСХН', patent: 'Патент' };
export const RECEIPT_TAXES = { none: 'Без НДС', vat0: 'НДС 0%', vat5: 'НДС 5%', vat7: 'НДС 7%', vat10: 'НДС 10%', vat20: 'НДС 20%', vat22: 'НДС 22%' };
export interface AcquiringPublicSettings {
  mode: AcquiringMode; enabled: boolean; corporateEnabled: boolean; charityEnabled: boolean;
  terminalKey: string; hasPassword: boolean; receiptsEnabled: boolean; donationReceipts: boolean;
  taxation: string; tax: string; source: 'admin' | 'environment'; notificationUrl: string; updatedAt: string | null;
}
