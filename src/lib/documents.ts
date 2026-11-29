import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

export interface SellerRequisites {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  bankName: string;
  bic: string;
  account: string;
  corrAccount: string;
  vatMode: string;
}

export function getSellerRequisites(): SellerRequisites {
  return {
    name: process.env.SELLER_NAME ?? '[Оператор проекта — утверждается до запуска]',
    inn: process.env.SELLER_INN ?? '0000000000',
    kpp: process.env.SELLER_KPP ?? '000000000',
    address: process.env.SELLER_ADDRESS ?? 'Российская Федерация (уточняется оператором)',
    bankName: process.env.SELLER_BANK_NAME ?? 'АО «ТБанк»',
    bic: process.env.SELLER_BIC ?? '044525974',
    account: process.env.SELLER_ACCOUNT ?? '00000000000000000000',
    corrAccount: process.env.SELLER_CORR_ACCOUNT ?? '30101810145250000974',
    vatMode: process.env.SELLER_VAT_MODE ?? 'Уточняется оператором',
  };
}

export function formatDocumentNumber(prefix: string, digits: number, seq: number): string {
  return `${prefix}${String(seq).padStart(digits, '0')}`;
}

/**
 * Atomically allocates the next unique document number in PostgreSQL.
 * Invoice: ТС-00000001 (8 digits)
 * Act:     ТСА-0000001 (7 digits)
 */
export async function allocateDocumentNumber(
  tx: Prisma.TransactionClient,
  kind: 'INVOICE' | 'ACT',
): Promise<string> {
  const id = kind === 'INVOICE' ? 'INVOICE:DEFAULT' : 'ACT:DEFAULT';
  const prefix = kind === 'INVOICE' ? 'ТС-' : 'ТСА-';
  const digits = kind === 'INVOICE' ? 8 : 7;

  const updated = await tx.documentSequence.upsert({
    where: { id },
    create: {
      id,
      prefix,
      digits,
      currentVal: 1,
    },
    update: {
      currentVal: { increment: 1 },
    },
  });

  return formatDocumentNumber(updated.prefix, updated.digits, updated.currentVal);
}

/**
 * Creates (or returns existing) Invoice for a corporate order.
 */
export async function issueInvoiceForOrder(orderId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: { orderId, status: { not: 'CANCELLED' } },
      orderBy: { version: 'desc' },
    });
    if (existing) return existing;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { organization: true },
    });
    if (!order) throw new Error('Заказ не найден');

    const number = await allocateDocumentNumber(tx, 'INVOICE');
    const dueDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000); // 5 business days approx
    const seller = getSellerRequisites();

    return tx.invoice.create({
      data: {
        number,
        orderId: order.id,
        amountKopecks: order.amountKopecks,
        dueDate,
        sellerSnapshot: seller as unknown as Prisma.InputJsonValue,
        buyerSnapshot: (order.buyerSnapshot ?? {
          name: order.organization?.name ?? 'Покупатель',
          inn: order.organization?.inn ?? '',
          kpp: order.organization?.kpp ?? '',
          address: order.organization?.legalAddress ?? '',
          email: order.organization?.docsEmail ?? '',
        }) as Prisma.InputJsonValue,
        serviceTitle: `Предоставление доступа к корпоративной игре «Тайный Санта» (тариф ${order.planCode ?? 'Корпоративный'})`,
      },
    });
  });
}

/**
 * Issues (or returns existing) Act AFTER confirmed payment & game activation.
 */
export async function issueActForPaidOrder(orderId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.act.findFirst({
      where: { orderId },
      orderBy: { version: 'desc' },
    });
    if (existing) return existing;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { organization: true },
    });
    if (!order) throw new Error('Заказ не найден');
    if (order.status !== 'PAID') {
      throw new Error('Акт формируется только после подтверждённой оплаты');
    }

    const number = await allocateDocumentNumber(tx, 'ACT');
    const seller = getSellerRequisites();

    return tx.act.create({
      data: {
        number,
        orderId: order.id,
        amountKopecks: order.amountKopecks,
        sellerSnapshot: seller as unknown as Prisma.InputJsonValue,
        buyerSnapshot: (order.buyerSnapshot ?? {
          name: order.organization?.name ?? 'Покупатель',
          inn: order.organization?.inn ?? '',
          kpp: order.organization?.kpp ?? '',
          address: order.organization?.legalAddress ?? '',
          email: order.organization?.docsEmail ?? '',
        }) as Prisma.InputJsonValue,
        serviceTitle: `Предоставление доступа к корпоративной игре «Тайный Санта» (тариф ${order.planCode ?? 'Корпоративный'})`,
        signingStatus: 'DRAFT_UNSIGNED',
      },
    });
  });
}
