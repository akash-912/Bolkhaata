import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../api";
import { formatRupees, type CustomerSummary, type LedgerEntry, type ShopTotals } from "../types";

interface CustomerListResponse {
  customers: CustomerSummary[];
  total: number;
}

interface ActivityResponse {
  entries: LedgerEntry[];
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function activityDescription(entry: LedgerEntry): string {
  if (entry.type === "REPAYMENT") return "REPAYMENT recorded";
  const productNames = entry.items.map((item) => item.productName);
  if (productNames.length === 0) return "CREDIT recorded";
  const list = productNames.slice(0, 2).join(", ");
  return productNames.length > 2 ? `${list} +${productNames.length - 2} more` : list;
}

export function DashboardPage() {
  const [totals, setTotals] = useState<ShopTotals | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [customerPage, setCustomerPage] = useState(1);
  const [activity, setActivity] = useState<LedgerEntry[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [customerLoading, setCustomerLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ShopTotals>("/ledger/totals"),
      api.get<ActivityResponse>("/ledger/recent", { params: { limit: 8 } }),
    ])
      .then(([totalsResponse, activityResponse]) => {
        if (!active) return;
        setTotals(totalsResponse.data);
        setActivity(activityResponse.data.entries);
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
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setCustomerLoading(true);
      api
        .get<CustomerListResponse>("/customers", {
          params: { q: search || undefined, page: customerPage, pageSize: 25 },
        })
        .then(({ data }) => {
          if (!active) return;
          setCustomers(data.customers);
          setTotalCustomers(data.total);
        })
        .catch((requestError: unknown) => {
          if (active) setError(apiErrorMessage(requestError));
        })
        .finally(() => {
          if (active) setCustomerLoading(false);
        });
    }, search ? 180 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, customerPage]);

  async function addCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingCustomer(true);
    setError("");
    try {
      const { data } = await api.post<CustomerSummary>("/customers", {
        name: newName,
        phone: newPhone.trim() || null,
      });
      setCustomers((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setTotalCustomers((count) => count + 1);
      setTotals((current) =>
        current ? { ...current, customerCount: current.customerCount + 1 } : current,
      );
      setSearch("");
      setCustomerPage(1);
      setNewName("");
      setNewPhone("");
      setShowNewCustomer(false);
    } catch (requestError: unknown) {
      setError(apiErrorMessage(requestError));
    } finally {
      setSavingCustomer(false);
    }
  }

  return (
    <main>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-secondary">{greeting()}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
            Your shop at a glance
          </h1>
          <p className="mt-2 text-sm text-text-secondary">
            CREDIT and REPAYMENT records, all in one place.
          </p>
        </div>
        <button
          className="min-h-12 rounded-xl bg-primary px-5 py-3 font-semibold text-white shadow-sm hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          onClick={() => setShowNewCustomer(true)}
          type="button"
        >
          <span aria-hidden="true" className="mr-2 text-lg">+</span>
          Add customer
        </button>
      </div>

      {error && (
        <div aria-live="polite" className="mb-5 rounded-xl border border-error/20 bg-error/5 px-4 py-3 text-sm text-error">
          {error}
        </div>
      )}

      <section aria-label="Shop totals" className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl bg-primary p-5 text-white shadow-sm sm:p-6">
          <p className="text-sm font-medium text-white/75">Total outstanding CREDIT</p>
          <p className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            {loading ? "—" : formatRupees(totals?.balance ?? "0")}
          </p>
          <p className="mt-3 text-sm text-white/75">Across all customer accounts</p>
        </article>
        <article className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
          <p className="text-sm font-medium text-text-secondary">Customers with active CREDIT</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
            {loading ? "—" : totals?.activeCreditCustomersCount ?? 0}
          </p>
          <p className="mt-3 text-sm text-text-secondary">
            {loading ? "Loading accounts" : `${totals?.customerCount ?? totalCustomers} customer${(totals?.customerCount ?? totalCustomers) === 1 ? "" : "s"} in your list`}
          </p>
        </article>
      </section>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
            <div>
              <h2 className="text-lg font-bold text-text-primary">Customers</h2>
              <p className="mt-1 text-sm text-text-secondary">Search by name or phone number</p>
            </div>
            <Link className="text-sm font-semibold text-primary hover:underline" to="/voice">
              Voice entry →
            </Link>
          </div>
          <div className="p-4 sm:p-5">
            <label className="relative block">
              <span className="sr-only">Search customers</span>
              <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">⌕</span>
              <input
                className="min-h-12 w-full rounded-xl border border-border bg-background pl-11 pr-4 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                onChange={(event) => {
                  setSearch(event.target.value);
                  setCustomerPage(1);
                }}
                placeholder="Search customers"
                type="search"
                value={search}
              />
            </label>
            <div className="mt-3 divide-y divide-border">
              {customerLoading ? (
                <p className="py-8 text-center text-sm text-text-secondary">Loading customers…</p>
              ) : customers.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="font-semibold text-text-primary">
                    {search ? "No matching customers" : "No customers yet"}
                  </p>
                  <p className="mt-1 text-sm text-text-secondary">
                    {search ? "Try another name or phone number." : "Add a customer to get started."}
                  </p>
                </div>
              ) : (
                customers.map((customer) => (
                  <Link
                    className="flex min-h-[76px] items-center justify-between gap-4 rounded-lg px-2 py-3 transition hover:bg-background"
                    key={customer.id}
                    to={`/customers/${customer.id}`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary/15 font-bold text-primary">
                        {customer.name.trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-text-primary">{customer.name}</span>
                        <span className="mt-1 block text-sm text-text-secondary">{customer.phone || "No phone number"}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xs text-text-secondary">Balance</span>
                      <span className={`mt-1 block font-bold ${Number(customer.balance) > 0 ? "text-primary" : "text-text-primary"}`}>
                        {formatRupees(customer.balance)}
                      </span>
                    </span>
                  </Link>
                ))
              )}
            </div>
            {!customerLoading && totalCustomers > 25 && (
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                <span className="text-xs text-text-secondary">
                  Page {customerPage} of {Math.ceil(totalCustomers / 25)}
                </span>
                <div className="flex gap-2">
                  <button
                    className="min-h-10 rounded-lg border border-border px-3 text-sm font-semibold text-primary disabled:opacity-40"
                    disabled={customerPage <= 1}
                    onClick={() => setCustomerPage((page) => page - 1)}
                    type="button"
                  >
                    Previous
                  </button>
                  <button
                    className="min-h-10 rounded-lg border border-border px-3 text-sm font-semibold text-primary disabled:opacity-40"
                    disabled={customerPage >= Math.ceil(totalCustomers / 25)}
                    onClick={() => setCustomerPage((page) => page + 1)}
                    type="button"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
          <div className="border-b border-border p-5">
            <h2 className="text-lg font-bold text-text-primary">Recent activity</h2>
            <p className="mt-1 text-sm text-text-secondary">Latest CREDIT and REPAYMENT entries</p>
          </div>
          <div className="divide-y divide-border px-5">
            {loading ? (
              <p className="py-8 text-center text-sm text-text-secondary">Loading activity…</p>
            ) : activity.length === 0 ? (
              <p className="py-8 text-center text-sm text-text-secondary">Your recent activity will show here.</p>
            ) : (
              activity.map((entry) => (
                <Link
                  className="flex items-start justify-between gap-3 py-4 hover:bg-background"
                  key={entry.id}
                  to={entry.customer ? `/customers/${entry.customer.id}` : "/"}
                >
                  <span className="flex min-w-0 gap-3">
                    <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      entry.type === "CREDIT" ? "bg-primary/10 text-primary" : "bg-success/10 text-success"
                    }`}>
                      {entry.type === "CREDIT" ? "+" : "−"}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-text-primary">{entry.customer?.name ?? "Customer"}</span>
                      <span className="mt-1 block truncate text-sm text-text-secondary">{activityDescription(entry)}</span>
                      <span className="mt-1 block text-xs text-text-secondary">
                        {new Date(entry.occurredAt).toLocaleString("en-IN", {
                          day: "numeric",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block text-sm font-bold ${entry.type === "CREDIT" ? "text-primary" : "text-success"}`}>
                      {entry.type === "CREDIT" ? "+" : "−"}{formatRupees(entry.amount)}
                    </span>
                    <span className="mt-1 block text-[11px] font-semibold tracking-wide text-text-secondary">{entry.type}</span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      {showNewCustomer && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-text-primary/40 p-0 sm:items-center sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowNewCustomer(false);
          }}
        >
          <section aria-labelledby="new-customer-title" aria-modal="true" className="w-full max-w-md rounded-t-2xl bg-background p-6 shadow-xl sm:rounded-2xl" role="dialog">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-text-primary" id="new-customer-title">Add a customer</h2>
                <p className="mt-1 text-sm text-text-secondary">Keep their CREDIT records organized.</p>
              </div>
              <button aria-label="Close" className="flex size-10 items-center justify-center rounded-full text-text-secondary hover:bg-white" onClick={() => setShowNewCustomer(false)} type="button">×</button>
            </div>
            <form className="mt-5 space-y-4" onSubmit={(event) => void addCustomer(event)}>
              <label className="block text-sm font-semibold text-text-primary">
                Customer name
                <input autoFocus className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" onChange={(event) => setNewName(event.target.value)} required value={newName} />
              </label>
              <label className="block text-sm font-semibold text-text-primary">
                Phone number <span className="font-normal text-text-secondary">(optional)</span>
                <input className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" inputMode="tel" onChange={(event) => setNewPhone(event.target.value)} value={newPhone} />
              </label>
              {error && <p className="text-sm text-error">{error}</p>}
              <button className="min-h-12 w-full rounded-xl bg-primary px-4 font-semibold text-white disabled:opacity-60" disabled={savingCustomer} type="submit">
                {savingCustomer ? "Adding…" : "Add customer"}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
