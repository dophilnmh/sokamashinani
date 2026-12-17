"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

export default function PaidServices() {
  const { status: sessionStatus } = useSession();
  const [services, setServices] = useState([]);
  const [serviceCode, setServiceCode] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/paid-services")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load paid services.");
        if (!active) return;
        setServices(result.services);
        setServiceCode(result.services[0]?.code || "");
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!payment || payment.status !== "pending") return undefined;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/payments/${payment.id}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not refresh payment status.");
        if (active) {
          setPayment(result.payment);
          setError("");
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [payment]);

  async function submitPayment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/paid-services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceCode,
          phoneNumber,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const result = await response.json();
      if (result.payment) setPayment(result.payment);
      if (!response.ok) throw new Error(result.error || "Could not start payment.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const selectedService = services.find(({ code }) => code === serviceCode);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold">Platform services</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Select an available service and pay securely with M-Pesa. Payment status is confirmed by the server.
        </p>
      </header>
      {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading services…</p>
      ) : services.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">No additional paid services are currently available.</p>
      ) : (
        <form onSubmit={submitPayment} className="space-y-4 rounded-lg border p-5">
          <label className="block space-y-1 text-sm">
            <span>Service</span>
            <select
              required
              value={serviceCode}
              onChange={(event) => setServiceCode(event.target.value)}
              className="w-full rounded border bg-background px-3 py-2"
            >
              {services.map((service) => (
                <option key={service.code} value={service.code}>
                  {service.name} — KES {service.priceKES.toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>M-Pesa phone number</span>
            <input
              required
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              placeholder="07XX XXX XXX"
              className="w-full rounded border bg-background px-3 py-2"
            />
          </label>
          {sessionStatus !== "authenticated" && (
            <p className="text-sm text-muted-foreground">
              <Link href="/login" className="font-medium text-primary underline">Sign in</Link> with a verified account to purchase.
            </p>
          )}
          <button
            disabled={
              busy ||
              loading ||
              sessionStatus !== "authenticated" ||
              !selectedService ||
              payment?.status === "pending"
            }
            className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy
              ? "Starting payment…"
              : payment?.status === "pending"
                ? "Payment pending…"
                : `Pay KES ${selectedService?.priceKES.toLocaleString() || "—"}`}
          </button>
        </form>
      )}
      {payment && (
        <section
          role={payment.status === "successful" ? "status" : "region"}
          aria-label="Payment status"
          className="space-y-1 rounded-lg border p-4 text-sm"
        >
          <h2 className="font-semibold">Payment {payment.status.replaceAll("_", " ")}</h2>
          <p>Reference: <span className="font-mono">{payment.paymentReference}</span></p>
          <p>Amount: KES {payment.amountKES.toLocaleString()}</p>
          {payment.providerResponseDescription && <p className="text-muted-foreground">{payment.providerResponseDescription}</p>}
        </section>
      )}
      <p className="text-xs text-muted-foreground">
        Payments are recorded against your account. Service delivery is handled by the platform owner.
      </p>
    </main>
  );
}
