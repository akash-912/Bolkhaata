import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

async function main(): Promise<void> {
  const testDatabaseUrl = process.env.LEDGER_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error("Set LEDGER_TEST_DATABASE_URL to a dedicated test database before running.");
  }

  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  if (!/(^|[-_])test($|[-_])/i.test(databaseName)) {
    throw new Error("The database name in LEDGER_TEST_DATABASE_URL must include 'test'.");
  }

  process.env.DATABASE_URL = testDatabaseUrl;
  const [{ prisma }, { createCredit, createRepayment }, { creditInputSchema, repaymentInputSchema }, errors] =
    await Promise.all([
      import("../src/db"),
      import("../src/services/ledgerService"),
      import("../src/validation"),
      import("../src/errors"),
    ]);

  const { HttpError: HttpErrorClass } = errors;
  let customerId: string | undefined;
  try {
    const customer = await prisma.customer.create({
      data: { name: `Ledger test ${randomUUID()}` },
    });
    customerId = customer.id;
    const creditInput = creditInputSchema.parse({
      customerId: customer.id,
      items: [
        {
          productName: "Test item",
          quantity: "1",
          unitPrice: "10.00",
        },
      ],
    });
    const creditKey = `test-credit-${randomUUID()}`;
    const credit = await createCredit(creditInput, creditKey);
    const replay = await createCredit(creditInput, creditKey);
    assert.equal(replay.id, credit.id, "replaying a CREDIT must not create another ledger entry");
    assert.equal(credit.amount.toFixed(2), "10.00");
    assert.equal(credit.items.length, 1, "the CREDIT and its line item must commit together");

    const repaymentInput = repaymentInputSchema.parse({
      customerId: customer.id,
      amount: "10.01",
    });
    await assert.rejects(
      createRepayment(repaymentInput, `test-overpay-${randomUUID()}`),
      (error: unknown) =>
        error instanceof HttpErrorClass &&
        error.statusCode === 409,
      "repayments larger than the outstanding balance must be rejected",
    );

    const countEntries = () =>
      prisma.ledgerEntry.findMany({
        where: { customerId: customer.id },
        select: { id: true },
      });
    let entries = await countEntries();
    assert.equal(entries.length, 1, "a rejected repayment must not create a ledger entry");

    const rollbackInput = creditInputSchema.parse({
      customerId: customer.id,
      items: [
        {
          productId: randomUUID(),
          productName: "Missing product",
          quantity: "1",
          unitPrice: "2.00",
        },
      ],
    });
    await assert.rejects(
      createCredit(rollbackInput, `test-rollback-${randomUUID()}`),
      () => true,
      "invalid product references must fail",
    );
    entries = await countEntries();
    assert.equal(entries.length, 1, "a failed CREDIT must roll back its ledger entry");
    const itemCount = await prisma.ledgerItem.count({
      where: { ledgerEntryId: { in: entries.map((entry) => entry.id) } },
    });
    assert.equal(itemCount, 1, "a failed CREDIT must not leave partial line items");

    const parallelRepayments = await Promise.allSettled(
      [1, 2].map((attempt) =>
        createRepayment(
          repaymentInputSchema.parse({
            customerId: customer.id,
            amount: "7.00",
          }),
          `test-parallel-${attempt}-${randomUUID()}`,
        ),
      ),
    );
    assert.equal(
      parallelRepayments.filter((result) => result.status === "fulfilled").length,
      1,
      "only one concurrent repayment may consume the remaining balance",
    );

    const finalBalance = await prisma.ledgerEntry.groupBy({
      by: ["type"],
      where: { customerId: customer.id },
      _sum: { amount: true },
    });
    const credits = finalBalance.find((group) => group.type === "CREDIT")?._sum.amount ?? 0;
    const repayments = finalBalance.find((group) => group.type === "REPAYMENT")?._sum.amount ?? 0;
    assert.equal(
      new Prisma.Decimal(credits)
        .minus(new Prisma.Decimal(repayments))
        .toFixed(2),
      "3.00",
      "the committed balance must reflect exactly one successful concurrent repayment",
    );

    console.log("Ledger tests passed: idempotency, overpayment rejection, atomic rollback, and concurrency.");
  } finally {
    if (customerId) {
      await prisma.ledgerEntry.deleteMany({ where: { customerId } });
      await prisma.customer.delete({ where: { id: customerId } });
    }
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Ledger tests failed:", error);
  process.exitCode = 1;
});
