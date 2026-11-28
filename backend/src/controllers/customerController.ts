import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../errors";
import { getCustomerBalance, getCustomerBalances } from "../services/balanceService";
import {
  customerCreateSchema,
  customerIdSchema,
  customerListQuerySchema,
  customerUpdateSchema,
} from "../validation";

function decimalString(
  value: { toFixed(decimalPlaces?: number): string },
  decimalPlaces = 2,
): string {
  return value.toFixed(decimalPlaces);
}

export async function listCustomers(request: Request, response: Response): Promise<void> {
  const query = customerListQuerySchema.safeParse(request.query);
  if (!query.success) throw new HttpError(400, "Invalid customer search or pagination");

  const { q, page, pageSize } = query.data;
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { phone: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [customers, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.customer.count({ where }),
  ]);
  const balances = await getCustomerBalances(
    prisma,
    customers.map((customer) => customer.id),
  );

  response.json({
    customers: customers.map((customer) => ({
      ...customer,
      balance: decimalString(
        balances.get(customer.id)?.balance ?? new Prisma.Decimal(0),
      ),
    })),
    page,
    pageSize,
    total,
  });
}

export async function createCustomer(request: Request, response: Response): Promise<void> {
  const parsed = customerCreateSchema.safeParse(request.body);
  if (!parsed.success) throw new HttpError(400, "Invalid customer details");

  const customer = await prisma.customer.create({
    data: {
      name: parsed.data.name,
      phone: parsed.data.phone ?? null,
      notes: parsed.data.notes ?? null,
    },
  });
  response.status(201).json({
    ...customer,
    balance: "0.00",
  });
}

export async function getCustomer(request: Request, response: Response): Promise<void> {
  const id = customerIdSchema.safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, "Invalid customer ID");

  const customer = await prisma.customer.findUnique({
    where: { id: id.data },
    include: {
      ledgerEntries: {
        orderBy: { occurredAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          amount: true,
          note: true,
          occurredAt: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              productId: true,
              productName: true,
              quantity: true,
              unitPrice: true,
              lineTotal: true,
            },
          },
        },
      },
    },
  });
  if (!customer) throw new HttpError(404, "Customer not found");
  const balance = await getCustomerBalance(prisma, customer.id);

  response.json({
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    notes: customer.notes,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
    balance: decimalString(balance.balance),
    totals: {
      credit: decimalString(balance.credit),
      repayment: decimalString(balance.repayment),
    },
    ledgerEntries: customer.ledgerEntries.map((entry) => ({
      ...entry,
      amount: decimalString(entry.amount),
      items: entry.items.map((item) => ({
        ...item,
        quantity: decimalString(item.quantity, 3),
        unitPrice: decimalString(item.unitPrice),
        lineTotal: decimalString(item.lineTotal),
      })),
    })),
  });
}

export async function updateCustomer(request: Request, response: Response): Promise<void> {
  const id = customerIdSchema.safeParse(request.params.id);
  const parsed = customerUpdateSchema.safeParse(request.body);
  if (!id.success) throw new HttpError(400, "Invalid customer ID");
  if (!parsed.success) throw new HttpError(400, "Invalid customer details");

  const customer = await prisma.customer.update({
    where: { id: id.data },
    data: parsed.data,
  });
  response.json(customer);
}

export async function deleteCustomer(request: Request, response: Response): Promise<void> {
  const id = customerIdSchema.safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, "Invalid customer ID");

  await prisma.customer.delete({ where: { id: id.data } });
  response.status(204).end();
}
