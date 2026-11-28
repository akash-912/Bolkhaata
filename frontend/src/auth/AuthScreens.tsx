import { useState, type FormEvent } from "react";
import { getAuthError, useAuth } from "./AuthContext";

function PinForm({ mode }: { mode: "setup" | "verify" }) {
  const { setup, login } = useAuth();
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isSetup = mode === "setup";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!/^\d{4,8}$/.test(pin)) {
      setError("Enter a PIN with 4 to 8 digits.");
      return;
    }
    if (isSetup && pin !== confirmPin) {
      setError("The PINs do not match.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) await setup(pin);
      else await login(pin);
    } catch (requestError: unknown) {
      setError(getAuthError(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <section className="w-full max-w-sm rounded-2xl border border-border bg-white p-7">
        <p className="text-sm font-semibold tracking-wide text-secondary">BOLKHAATA</p>
        <h1 className="mt-3 text-2xl font-bold text-text-primary">
          {isSetup ? "Set your shop PIN" : "Unlock BolKhaata"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          {isSetup
            ? "Create a 4 to 8 digit PIN to protect your shop records."
            : "Enter your PIN to access your shop records."}
        </p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-text-primary" htmlFor="pin">
            {isSetup ? "New PIN" : "PIN"}
            <input
              autoComplete="one-time-code"
              className="mt-2 min-h-12 w-full rounded-lg border border-border bg-background px-4 text-lg tracking-[0.3em] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              id="pin"
              inputMode="numeric"
              maxLength={8}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              pattern="[0-9]{4,8}"
              required
              type="password"
              value={pin}
            />
          </label>
          {isSetup && (
            <label className="block text-sm font-medium text-text-primary" htmlFor="confirm-pin">
              Confirm PIN
              <input
                autoComplete="new-password"
                className="mt-2 min-h-12 w-full rounded-lg border border-border bg-background px-4 text-lg tracking-[0.3em] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                id="confirm-pin"
                inputMode="numeric"
                maxLength={8}
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, ""))}
                pattern="[0-9]{4,8}"
                required
                type="password"
                value={confirmPin}
              />
            </label>
          )}
          {error && (
            <p aria-live="polite" className="text-sm font-medium text-error">
              {error}
            </p>
          )}
          <button
            className="min-h-12 w-full rounded-lg bg-primary px-4 py-3 font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? "Please wait..." : isSetup ? "Create PIN" : "Unlock"}
          </button>
        </form>
      </section>
    </main>
  );
}

export function InitialPinSetup() {
  return <PinForm mode="setup" />;
}

export function PinVerification() {
  return <PinForm mode="verify" />;
}
