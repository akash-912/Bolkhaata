import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, apiErrorMessage } from "../api";
import { formatRupees, type CustomerDetail, type LedgerEntry } from "../types";

function entryDescription(entry: LedgerEntry): string {
  if (entry.type === "REPAYMENT") return entry.note || "REPAYMENT received";
  if (entry.items.length === 0) return entry.note || "CREDIT recorded";
  return entry.items
    .map((item) => `${item.productName} · ${item.quantity}`)
    .join(", ");
}

export function CustomerAccountPage() {
  const { customerId } = useParams();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!customerId) return;

    api
      .get<CustomerDetail>(`/customers/${customerId}`)
      .then(({ data }) => {
        if (active) setCustomer(data);
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [customerId]);

  if (loading) {
    return <p className="py-16 text-center text-text-secondary">Loading customer account…</p>;
  }
  if (error || !customer) {
    return (
      <section className="rounded-2xl border border-error/20 bg-white p-6 text-center">
        <p className="font-semibold text-error">{error || "Customer not found"}</p>
        <Link className="mt-4 inline-block font-semibold text-primary hover:underline" to="/">Back to dashboard</Link>
      </section>
    );
  }

  const chronologicalEntries = [...customer.ledgerEntries].sort(
    (first, second) =>
      new Date(first.occurredAt).getTime() - new Date(second.occurredAt).getTime(),
  );

  return (
    <main className="mx-auto max-w-4xl">
      <Link className="inline-flex min-h-10 items-center gap-2 font-semibold text-primary hover:underline" to="/">
        <span aria-hidden="true">←</span> All customers
      </Link>

      <section className="mt-4 overflow-hidden rounded-3xl bg-primary text-white shadow-sm">
        <div className="p-6 sm:p-8">
          <p className="text-sm font-semibold text-white/75">CUSTOMER ACCOUNT</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{customer.name}</h1>
          {customer.phone && <p className="mt-2 text-white/75">{customer.phone}</p>}
          <div className="mt-8 border-t border-white/20 pt-5">
            <p className="text-sm font-medium text-white/75">Current outstanding CREDIT</p>
            <p className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
              {formatRupees(customer.balance)}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-white/15 bg-black/5">
          <div className="px-6 py-4 sm:px-8">
            <p className="text-xs font-medium text-white/70">Total CREDIT</p>
            <p className="mt-1 font-bold">{formatRupees(customer.totals.credit)}</p>
          </div>
          <div className="border-l border-white/15 px-6 py-4 sm:px-8">
            <p className="text-xs font-medium text-white/70">Total REPAYMENT</p>
            <p className="mt-1 font-bold">{formatRupees(customer.totals.repayment)}</p>
          </div>
        </div>
      </section>

      <section aria-label="Customer actions" className="mt-5 grid gap-3 sm:grid-cols-2">
        <Link
          className="flex min-h-[72px] items-center justify-center rounded-2xl bg-primary px-4 py-4 text-center text-sm font-bold tracking-wide text-white shadow-sm transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          to={`/voice?customerId=${customer.id}&mode=credit`}
        >
          <span aria-hidden="true" className="mr-2 text-xl">＋</span>
          GOODS TAKEN ON CREDIT
        </Link>
        <Link
          className="flex min-h-[72px] items-center justify-center rounded-2xl border border-primary/20 bg-white px-4 py-4 text-center text-sm font-bold tracking-wide text-primary shadow-sm transition hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          to={`/voice?customerId=${customer.id}&mode=repayment`}
        >
          <span aria-hidden="true" className="mr-2 text-xl">↗</span>
          REPAY PREVIOUS CREDIT
        </Link>
      </section>

      <section className="mt-8 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
        <div className="border-b border-border p-5 sm:p-6">
          <h2 className="text-xl font-bold text-text-primary">Ledger history</h2>
          <p className="mt-1 text-sm text-text-secondary">Entries shown in chronological order</p>
        </div>
        {chronologicalEntries.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-text-secondary">No CREDIT or REPAYMENT entries yet.</p>
        ) : (
          <ol className="divide-y divide-border">
            {chronologicalEntries.map((entry) => (
              <li className="flex gap-4 px-5 py-5 sm:px-6" key={entry.id}>
                <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  entry.type === "CREDIT" ? "bg-primary/10 text-primary" : "bg-success/10 text-success"
                }`}>
                  {entry.type === "CREDIT" ? "+" : "−"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-text-primary">{entry.type}</p>
                      <p className="mt-1 text-sm text-text-secondary">{entryDescription(entry)}</p>
                    </div>
                    <p className={`shrink-0 font-bold ${entry.type === "CREDIT" ? "text-primary" : "text-success"}`}>
                      {entry.type === "CREDIT" ? "+" : "−"}{formatRupees(entry.amount)}
                    </p>
                  </div>
                  <time className="mt-2 block text-xs text-text-secondary" dateTime={entry.occurredAt}>
                    {new Date(entry.occurredAt).toLocaleString("en-IN", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
