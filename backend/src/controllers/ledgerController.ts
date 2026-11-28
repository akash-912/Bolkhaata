import type { Request, Response } from "express";
import { HttpError } from "../errors";
import {
  getActiveCreditCustomerCount,
  getShopBalance,
} from "../services/balanceService";
import { createCredit, createRepayment } from "../services/ledgerService";
import { prisma } from "../db";
import { z } from "zod";
import {
  creditInputSchema,
  idempotencyKeySchema,
  repaymentInputSchema,
} from "../validation";

function decimalString(value: { toFixed(decimalPlaces?: number): string }, places = 2): string {
  return value.toFixed(places);
}

function idempotencyKey(request: Request): string {
  const parsed = idempotencyKeySchema.safeParse(request.get("Idempotency-Key"));
  if (!parsed.success) {
    throw new HttpError(400, "A valid Idempotency-Key header is required");
  }
  return parsed.data;
}

function serializeEntry(entry: Awaited<ReturnType<typeof createCredit>>) {
  return {
    id: entry.id,
    type: entry.type,
    amount: decimalString(entry.amount),
    note: entry.note,
    customerId: entry.customerId,
    occurredAt: entry.occurredAt,
    createdAt: entry.createdAt,
    items: entry.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      quantity: decimalString(item.quantity, 3),
      unitPrice: decimalString(item.unitPrice),
      lineTotal: decimalString(item.lineTotal),
    })),
  };
}

export async function postCredit(request: Request, response: Response): Promise<void> {
  const parsed = creditInputSchema.safeParse(request.body);
  if (!parsed.success) throw new HttpError(400, "Invalid CREDIT transaction details");

  const entry = await createCredit(parsed.data, idempotencyKey(request));
  response.status(201).json(serializeEntry(entry));
}

export async function postRepayment(request: Request, response: Response): Promise<void> {
  const parsed = repaymentInputSchema.safeParse(request.body);
  if (!parsed.success) throw new HttpError(400, "Invalid REPAYMENT details");

  const entry = await createRepayment(parsed.data, idempotencyKey(request));
  response.status(201).json(serializeEntry(entry));
}

export async function getShopTotals(_request: Request, response: Response): Promise<void> {
  const [balance, customerCount, activeCreditCustomersCount] = await Promise.all([
    getShopBalance(prisma),
    prisma.customer.count(),
    getActiveCreditCustomerCount(prisma),
  ]);
  response.json({
    credit: decimalString(balance.credit),
    repayment: decimalString(balance.repayment),
    balance: decimalString(balance.balance),
    customerCount,
    activeCreditCustomersCount,
  });
}

export async function getRecentLedgerActivity(
  request: Request,
  response: Response,
): Promise<void> {
  const limitResult = z.coerce.number().int().min(1).max(50).default(10).safeParse(
    request.query.limit,
  );
  if (!limitResult.success) throw new HttpError(400, "Invalid activity limit");

  const entries = await prisma.ledgerEntry.findMany({
    take: limitResult.data,
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    include: {
      customer: { select: { id: true, name: true } },
      items: {
        select: {
          id: true,
          productName: true,
          quantity: true,
          unitPrice: true,
          lineTotal: true,
        },
      },
    },
  });

  response.json({
    entries: entries.map((entry) => ({
      id: entry.id,
      type: entry.type,
      amount: decimalString(entry.amount),
      note: entry.note,
      occurredAt: entry.occurredAt,
      customer: entry.customer,
      items: entry.items.map((item) => ({
        ...item,
        quantity: decimalString(item.quantity, 3),
        unitPrice: decimalString(item.unitPrice),
        lineTotal: decimalString(item.lineTotal),
      })),
    })),
  });
}
