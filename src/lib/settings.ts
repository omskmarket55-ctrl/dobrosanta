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

export const DEFAULT_OPERATOR_REQUISITES = {
  operatorName: 'ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ ГАНЖА АРТЁМ ИВАНОВИЧ',
  inn: '552502972993',
  kpp: '',
  ogrn: '325554300003845',
  legalAddress: 'Российская Федерация, Омская область',
  postalAddress: '',
  contactEmail: 'support@dobrosanta.ru',
  contactPhone: '',
  bankName: 'АО «ТБанк»',
  bic: '044525974',
  checkingAccount: '40802810000008859670',
  corrAccount: '30101810145250000974',
  vatMode: 'Без НДС (УСН)',
  signerTitle: 'Индивидуальный предприниматель',
  signerName: 'Ганжа Артём Иванович',
};

export async function getPlatformSettings(): Promise<OperatorRequisites> {
  const row = await prisma.platformSettings.findUnique({ where: { id: 'default' } }).catch(() => null);

  return {
    operatorName: row?.operatorName || process.env.SELLER_NAME || DEFAULT_OPERATOR_REQUISITES.operatorName,
    inn: row?.inn || DEFAULT_OPERATOR_REQUISITES.inn,
    kpp: row?.kpp ?? DEFAULT_OPERATOR_REQUISITES.kpp,
    ogrn: row?.ogrn || DEFAULT_OPERATOR_REQUISITES.ogrn,
    legalAddress: row?.legalAddress || DEFAULT_OPERATOR_REQUISITES.legalAddress,
    postalAddress: row?.postalAddress || row?.legalAddress || DEFAULT_OPERATOR_REQUISITES.legalAddress,
    contactEmail: row?.contactEmail || DEFAULT_OPERATOR_REQUISITES.contactEmail,
    contactPhone: row?.contactPhone || DEFAULT_OPERATOR_REQUISITES.contactPhone,
    bankName: row?.bankName || DEFAULT_OPERATOR_REQUISITES.bankName,
    bic: row?.bic || DEFAULT_OPERATOR_REQUISITES.bic,
    checkingAccount: row?.checkingAccount || DEFAULT_OPERATOR_REQUISITES.checkingAccount,
    corrAccount: row?.corrAccount || DEFAULT_OPERATOR_REQUISITES.corrAccount,
    vatMode: row?.vatMode || DEFAULT_OPERATOR_REQUISITES.vatMode,
    signerTitle: row?.signerTitle || DEFAULT_OPERATOR_REQUISITES.signerTitle,
    signerName: row?.signerName || DEFAULT_OPERATOR_REQUISITES.signerName,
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
