import { createHash } from "node:crypto";
import { Prisma, type LedgerEntry, type LedgerItem } from "@prisma/client";
import { HttpError } from "../errors";
import { prisma } from "../db";
import { getCustomerBalance } from "./balanceService";
import type { CreditInput, RepaymentInput } from "../validation";

const MAX_LEDGER_AMOUNT = new Prisma.Decimal("9999999999.99");
const MAX_SERIALIZABLE_RETRIES = 3;

export interface LedgerEntryWithItems extends LedgerEntry {
  items: LedgerItem[];
}

function isPrismaCode(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === code
  );
}

async function serializable<T>(
  operation: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_SERIALIZABLE_RETRIES; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!isPrismaCode(error, "P2034")) throw error;
      if (attempt === MAX_SERIALIZABLE_RETRIES - 1) {
        throw new HttpError(409, "Concurrent update conflict. Please retry.");
      }
    }
  }

  throw new HttpError(409, "Concurrent update conflict. Please retry.");
}

function hashRequest(type: "CREDIT" | "REPAYMENT", input: CreditInput | RepaymentInput): string {
  const normalized = "items" in input
    ? {
        type,
        customerId: input.customerId,
        note: input.note ?? null,
        items: input.items.map((item) => ({
          productId: item.productId ?? null,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      }
    : {
        type,
        customerId: input.customerId,
        amount: input.amount,
        note: input.note ?? null,
      };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

async function existingIdempotentEntry(
  idempotencyKey: string,
  requestHash: string,
): Promise<LedgerEntryWithItems | null> {
  const existing = await prisma.ledgerEntry.findUnique({
    where: { idempotencyKey },
    include: { items: true },
  });
  if (!existing) return null;
  if (existing.requestHash !== requestHash) {
    throw new HttpError(409, "Idempotency-Key was already used for a different request");
  }
  return existing;
}

async function createIdempotently(
  idempotencyKey: string,
  requestHash: string,
  operation: (transaction: Prisma.TransactionClient) => Promise<LedgerEntryWithItems>,
): Promise<LedgerEntryWithItems> {
  const existing = await existingIdempotentEntry(idempotencyKey, requestHash);
  if (existing) return existing;

  try {
    return await serializable(async (transaction) => {
      const current = await transaction.ledgerEntry.findUnique({
        where: { idempotencyKey },
        include: { items: true },
      });
      if (current) {
        if (current.requestHash !== requestHash) {
          throw new HttpError(409, "Idempotency-Key was already used for a different request");
        }
        return current;
      }
      return operation(transaction);
    });
  } catch (error) {
    if (!isPrismaCode(error, "P2002")) throw error;
    const duplicate = await existingIdempotentEntry(idempotencyKey, requestHash);
    if (duplicate) return duplicate;
    throw error;
  }
}

function calculateCreditItems(input: CreditInput) {
  let total = new Prisma.Decimal(0);
  const items = input.items.map((item) => {
    const quantity = new Prisma.Decimal(item.quantity);
    const unitPrice = new Prisma.Decimal(item.unitPrice);
    const lineTotal = quantity
      .mul(unitPrice)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (lineTotal.lte(0)) {
      throw new HttpError(400, "Each CREDIT item must have a positive subtotal");
    }
    total = total.plus(lineTotal);
    return {
      productId: item.productId,
      productName: item.productName,
      quantity,
      unitPrice,
      lineTotal,
    };
  });

  if (total.gt(MAX_LEDGER_AMOUNT)) {
    throw new HttpError(400, "CREDIT total exceeds the supported amount");
  }
  return { total, items };
}

export async function createCredit(
  input: CreditInput,
  idempotencyKey: string,
): Promise<LedgerEntryWithItems> {
  const requestHash = hashRequest("CREDIT", input);
  const { total, items } = calculateCreditItems(input);

  return createIdempotently(idempotencyKey, requestHash, async (transaction) => {
    const customer = await transaction.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true },
    });
    if (!customer) throw new HttpError(404, "Customer not found");

    return transaction.ledgerEntry.create({
      data: {
        type: "CREDIT",
        amount: total,
        idempotencyKey,
        requestHash,
        note: input.note ?? null,
        customerId: input.customerId,
        items: { create: items },
      },
      include: { items: true },
    });
  });
}

export async function createRepayment(
  input: RepaymentInput,
  idempotencyKey: string,
): Promise<LedgerEntryWithItems> {
  const requestHash = hashRequest("REPAYMENT", input);
  const amount = new Prisma.Decimal(input.amount);
  if (amount.gt(MAX_LEDGER_AMOUNT)) {
    throw new HttpError(400, "REPAYMENT amount exceeds the supported amount");
  }

  return createIdempotently(idempotencyKey, requestHash, async (transaction) => {
    const customer = await transaction.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true },
    });
    if (!customer) throw new HttpError(404, "Customer not found");

    const balance = await getCustomerBalance(transaction, input.customerId);
    if (amount.gt(balance.balance)) {
      throw new HttpError(409, "REPAYMENT exceeds the customer's outstanding CREDIT balance");
    }

    return transaction.ledgerEntry.create({
      data: {
        type: "REPAYMENT",
        amount,
        idempotencyKey,
        requestHash,
        note: input.note ?? null,
        customerId: input.customerId,
      },
      include: { items: true },
    });
  });
}
