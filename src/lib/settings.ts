import { prisma } from './prisma';
import { decryptPickupSecret } from './crypto';

export interface OperatorRequisites {
  operatorName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  legalAddress: string;
  postalAddress: string;
  contactEmail: string;
  contactPhone: string;
  bankName: string;
  bic: string;
  checkingAccount: string;
  corrAccount: string;
  vatMode: string;
  signerTitle: string;
  signerName: string;
  hasDaDataKey: boolean;
}

export async function getPlatformSettings(): Promise<OperatorRequisites> {
  const row = await prisma.platformSettings.findUnique({ where: { id: 'default' } }).catch(() => null);

  return {
    operatorName: row?.operatorName || process.env.SELLER_NAME || '',
    inn: row?.inn || (process.env.SELLER_INN !== '0000000000' ? process.env.SELLER_INN ?? '' : ''),
    kpp: row?.kpp || (process.env.SELLER_KPP !== '000000000' ? process.env.SELLER_KPP ?? '' : ''),
    ogrn: row?.ogrn || process.env.SELLER_OGRN || '',
    legalAddress: row?.legalAddress || process.env.SELLER_ADDRESS || '',
    postalAddress: row?.postalAddress || row?.legalAddress || process.env.SELLER_ADDRESS || '',
    contactEmail: row?.contactEmail || 'support@dobrosanta.ru',
    contactPhone: row?.contactPhone || '',
    bankName: row?.bankName || process.env.SELLER_BANK_NAME || '',
    bic: row?.bic || process.env.SELLER_BIC || '',
    checkingAccount: row?.checkingAccount || process.env.SELLER_ACCOUNT || '',
    corrAccount: row?.corrAccount || process.env.SELLER_CORR_ACCOUNT || '',
    vatMode: row?.vatMode || process.env.SELLER_VAT_MODE || 'Уточняется оператором',
    signerTitle: row?.signerTitle || 'Руководитель',
    signerName: row?.signerName || '',
    hasDaDataKey: Boolean(row?.dadataKeyCipher || process.env.DADATA_API_KEY),
  };
}

export async function getDaDataApiKey(): Promise<string | null> {
  const row = await prisma.platformSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  if (row?.dadataKeyCipher && row.dadataKeyIv && row.dadataKeyAuthTag) {
    try {
      return decryptPickupSecret({
        ciphertext: row.dadataKeyCipher,
        iv: row.dadataKeyIv,
        authTag: row.dadataKeyAuthTag,
      });
    } catch {
      // Fallback to env below
    }
  }
  return process.env.DADATA_API_KEY || null;
}
