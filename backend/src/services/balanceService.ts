import { Prisma, type PrismaClient } from "@prisma/client";

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

export interface BalanceTotals {
  credit: Prisma.Decimal;
  repayment: Prisma.Decimal;
  balance: Prisma.Decimal;
}

function totalsFromGroups(
  groups: Array<{
    type: "CREDIT" | "REPAYMENT";
    _sum: { amount: Prisma.Decimal | null };
  }>,
): BalanceTotals {
  let credit = new Prisma.Decimal(0);
  let repayment = new Prisma.Decimal(0);

  for (const group of groups) {
    const amount = group._sum.amount ?? new Prisma.Decimal(0);
    if (group.type === "CREDIT") credit = credit.plus(amount);
    else repayment = repayment.plus(amount);
  }

  return { credit, repayment, balance: credit.minus(repayment) };
}

export async function getCustomerBalance(
  db: PrismaExecutor,
  customerId: string,
): Promise<BalanceTotals> {
  const groups = await db.ledgerEntry.groupBy({
    by: ["type"],
    where: { customerId },
    _sum: { amount: true },
  });
  return totalsFromGroups(groups);
}

export async function getCustomerBalances(
  db: PrismaExecutor,
  customerIds: string[],
): Promise<Map<string, BalanceTotals>> {
  if (customerIds.length === 0) return new Map();

  const groups = await db.ledgerEntry.groupBy({
    by: ["customerId", "type"],
    where: { customerId: { in: customerIds } },
    _sum: { amount: true },
  });
  const byCustomer = new Map<string, Array<{
    type: "CREDIT" | "REPAYMENT";
    _sum: { amount: Prisma.Decimal | null };
  }>>();

  for (const group of groups) {
    const customerGroups = byCustomer.get(group.customerId) ?? [];
    customerGroups.push({ type: group.type, _sum: group._sum });
    byCustomer.set(group.customerId, customerGroups);
  }

  return new Map(
    customerIds.map((id) => [
      id,
      totalsFromGroups(byCustomer.get(id) ?? []),
    ]),
  );
}

export async function getShopBalance(db: PrismaExecutor): Promise<BalanceTotals> {
  const groups = await db.ledgerEntry.groupBy({
    by: ["type"],
    _sum: { amount: true },
  });
  return totalsFromGroups(groups);
}

export async function getActiveCreditCustomerCount(
  db: PrismaExecutor,
): Promise<number> {
  const groups = await db.ledgerEntry.groupBy({
    by: ["customerId", "type"],
    _sum: { amount: true },
  });
  const balances = new Map<string, Prisma.Decimal>();

  for (const group of groups) {
    const current = balances.get(group.customerId) ?? new Prisma.Decimal(0);
    const amount = group._sum.amount ?? new Prisma.Decimal(0);
    balances.set(
      group.customerId,
      group.type === "CREDIT" ? current.plus(amount) : current.minus(amount),
    );
  }

  return [...balances.values()].filter((balance) => balance.gt(0)).length;
}
