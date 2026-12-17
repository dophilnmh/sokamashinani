"use client";

import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function useOwnerData(path, key) {
  const [records, setRecords] = useState([]);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const result = await request(path);
      setRecords(result[key]);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    let active = true;
    request(path)
      .then((result) => {
        if (active) setRecords(result[key]);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [path, key]);

  return { records, setRecords, error, setError, refresh };
}

const blankPackage = {
  name: "",
  description: "",
  priceKES: "",
  maximumTeams: "",
  maximumPlayers: "",
  durationDays: "",
  features: "",
  status: "active",
};

function packagePayload(form) {
  return {
    name: form.get("name"),
    description: form.get("description"),
    priceKES: Number(form.get("priceKES")),
    maximumTeams: Number(form.get("maximumTeams")),
    maximumPlayers: Number(form.get("maximumPlayers")),
    durationDays: Number(form.get("durationDays")),
    features: String(form.get("features") || "")
      .split("\n")
      .map((feature) => feature.trim())
      .filter(Boolean),
    status: form.get("status"),
  };
}

export function OwnerPackagesDashboard() {
  const data = useOwnerData("/api/owner/hosting-packages", "packages");
  const [editingId, setEditingId] = useState("");
  const [formValues, setFormValues] = useState(blankPackage);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function editPackage(hostingPackage) {
    setEditingId(hostingPackage._id);
    setFormValues({
      name: hostingPackage.name,
      description: hostingPackage.description,
      priceKES: hostingPackage.priceKES,
      maximumTeams: hostingPackage.maximumTeams,
      maximumPlayers: hostingPackage.maximumPlayers,
      durationDays: hostingPackage.durationDays,
      features: hostingPackage.features.join("\n"),
      status: hostingPackage.status,
    });
    setMessage("");
  }

  async function savePackage(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(
        editingId
          ? `/api/owner/hosting-packages/${editingId}`
          : "/api/owner/hosting-packages",
        {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(packagePayload(form)),
        }
      );
      setEditingId("");
      setFormValues(blankPackage);
      setMessage(editingId ? "Package updated." : "Package created.");
      await data.refresh();
    } catch (requestError) {
      data.setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function archivePackage(hostingPackage) {
    data.setError("");
    setMessage("");
    try {
      await request(`/api/owner/hosting-packages/${hostingPackage._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "archived" }),
      });
      setMessage(`${hostingPackage.name} archived.`);
      await data.refresh();
    } catch (requestError) {
      data.setError(requestError.message);
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Hosting packages</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Package edits affect new tournament purchases only. Existing tournaments retain their saved terms.
        </p>
      </header>
      {data.error && <p role="alert" className="text-sm text-destructive">{data.error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <form onSubmit={savePackage} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">{editingId ? "Edit package" : "Create package"}</h2>
        <label className="space-y-1 text-sm">
          <span>Name</span>
          <input name="name" required maxLength={100} value={formValues.name} onChange={(event) => setFormValues({ ...formValues, name: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Price (KES)</span>
          <input name="priceKES" type="number" min="1" step="1" required value={formValues.priceKES} onChange={(event) => setFormValues({ ...formValues, priceKES: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm md:col-span-2">
          <span>Description</span>
          <textarea name="description" required maxLength={2000} rows={2} value={formValues.description} onChange={(event) => setFormValues({ ...formValues, description: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Maximum teams</span>
          <input name="maximumTeams" type="number" min="2" step="1" required value={formValues.maximumTeams} onChange={(event) => setFormValues({ ...formValues, maximumTeams: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Maximum players</span>
          <input name="maximumPlayers" type="number" min="2" step="1" required value={formValues.maximumPlayers} onChange={(event) => setFormValues({ ...formValues, maximumPlayers: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Duration (days)</span>
          <input name="durationDays" type="number" min="1" step="1" required value={formValues.durationDays} onChange={(event) => setFormValues({ ...formValues, durationDays: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Status</span>
          <select name="status" value={formValues.status} onChange={(event) => setFormValues({ ...formValues, status: event.target.value })} className="w-full rounded border bg-background px-3 py-2">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="space-y-1 text-sm md:col-span-2">
          <span>Included features (one per line)</span>
          <textarea name="features" rows={4} value={formValues.features} onChange={(event) => setFormValues({ ...formValues, features: event.target.value })} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <div className="flex gap-2 md:col-span-2">
          <button disabled={busy} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Saving…" : editingId ? "Save changes" : "Create package"}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(""); setFormValues(blankPackage); }} className="rounded border px-4 py-2">
              Cancel
            </button>
          )}
        </div>
      </form>
      <section className="space-y-3">
        <h2 className="font-semibold">All packages ({data.records.length})</h2>
        {data.records.map((hostingPackage) => (
          <article key={hostingPackage._id} className="flex flex-wrap items-start justify-between gap-4 rounded-lg border p-4">
            <div>
              <h3 className="font-semibold">{hostingPackage.name} <span className="text-xs font-normal capitalize text-muted-foreground">· {hostingPackage.status} · v{hostingPackage.version}</span></h3>
              <p className="text-sm">KES {hostingPackage.priceKES.toLocaleString()} · {hostingPackage.maximumTeams} teams · {hostingPackage.maximumPlayers} players · {hostingPackage.durationDays} days</p>
              <p className="mt-1 text-sm text-muted-foreground">{hostingPackage.description}</p>
              <p className="mt-1 text-xs text-muted-foreground">{hostingPackage.features.join(" · ")}</p>
            </div>
            {hostingPackage.status !== "archived" && (
              <div className="flex gap-2">
                <button onClick={() => editPackage(hostingPackage)} className="rounded border px-3 py-2 text-sm">Edit</button>
                <button onClick={() => archivePackage(hostingPackage)} className="rounded border px-3 py-2 text-sm">Archive</button>
              </div>
            )}
          </article>
        ))}
        {!data.records.length && <p className="text-sm text-muted-foreground">No packages created yet.</p>}
      </section>
    </section>
  );
}

export function OwnerTournamentApprovals() {
  const data = useOwnerData("/api/owner/tournaments", "tournaments");
  const [busyId, setBusyId] = useState("");

  async function review(tournament, status, notes) {
    setBusyId(tournament._id);
    data.setError("");
    try {
      await request(`/api/owner/tournaments/${tournament._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, notes }),
      });
      await data.refresh();
    } catch (requestError) {
      data.setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Tournament approvals</h1>
        <p className="mt-1 text-sm text-muted-foreground">Paid tournaments and system-owner fee-exempt tournaments can enter approval review.</p>
      </header>
      {data.error && <p role="alert" className="text-sm text-destructive">{data.error}</p>}
      <div className="space-y-3">
        {data.records.map((tournament) => (
          <article key={tournament._id} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h2 className="font-semibold">{tournament.name}</h2>
                <p className="text-sm text-muted-foreground">{tournament.organizationId?.name} · {tournament.hostingPackageSnapshot.name} · {tournament.hostingFeeExempt ? "Hosting fee exempt (system owner)" : `KES ${tournament.hostingPackageSnapshot.priceKES.toLocaleString()}`}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tournament.sport} · {tournament.genderCategories?.join(", ")} · {(tournament.ageCategories || []).join(", ")} · {tournament.location}, {tournament.county}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tournament.teamLimit} teams · {tournament.competitionFormat} · {tournament.registrationOpensAt ? new Date(tournament.registrationOpensAt).toLocaleDateString() : "—"} to {tournament.registrationClosesAt ? new Date(tournament.registrationClosesAt).toLocaleDateString() : "—"}
                </p>
              </div>
              <p className="text-sm capitalize">{tournament.approvalStatus}</p>
            </div>
            {tournament.approvalStatus === "pending_approval" && (
              <ReviewTournamentForm
                busy={busyId === tournament._id}
                onReview={(status, notes) => review(tournament, status, notes)}
              />
            )}
          </article>
        ))}
        {!data.records.length && <p className="text-sm text-muted-foreground">No tournaments awaiting or previously reviewed.</p>}
      </div>
    </section>
  );
}

function ReviewTournamentForm({ busy, onReview }) {
  const [notes, setNotes] = useState("");
  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm">
        <span>Review notes (optional)</span>
        <textarea maxLength={1000} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} className="w-full rounded border bg-background px-3 py-2" />
      </label>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => onReview("approved", notes)} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Approve</button>
        <button disabled={busy || !notes.trim()} onClick={() => onReview("changes_requested", notes)} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Request changes</button>
        <button disabled={busy || !notes.trim()} onClick={() => onReview("rejected", notes)} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Reject</button>
      </div>
    </div>
  );
}

export function OwnerPaymentsDashboard() {
  const [records, setRecords] = useState([]);
  const [purchaseTypes, setPurchaseTypes] = useState([
    "TOURNAMENT_HOSTING",
    "HIGHLIGHT_UNLOCK",
    "LIVE_STREAM_UNLOCK",
  ]);
  const [searchInput, setSearchInput] = useState("");
  const [draftStatus, setDraftStatus] = useState("all");
  const [draftType, setDraftType] = useState("all");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    status: "all",
    purchaseType: "all",
    from: "",
    to: "",
  });
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      page: String(page),
      pageSize: "50",
      ...Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value && value !== "all")
      ),
    });
    setLoading(true);
    setError("");
    request(`/api/owner/payments?${query}`)
      .then((result) => {
        if (!active) return;
        setRecords(result.payments);
        setPurchaseTypes(result.purchaseTypes);
        setTotalCount(result.totalCount);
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
  }, [filters, page, revision]);

  async function reconcile(payment) {
    setBusyId(payment._id);
    setError("");
    setMessage("");
    try {
      await request(`/api/owner/payments/${payment._id}`, { method: "POST" });
      setMessage("Provider status checked. Successful status still requires matching callback details.");
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function recordFinancialEvent(event, payment) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusyId(payment._id);
    setError("");
    setMessage("");
    try {
      await request(`/api/owner/payments/${payment._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: form.get("action"),
          reference: form.get("reference"),
          reason: form.get("reason"),
          amountKES: Number(form.get("amountKES")),
          reconciliationMethod: form.get("reconciliationMethod"),
        }),
      });
      setMessage("Financial adjustment recorded in the transaction audit history.");
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    setFilters({
      search: searchInput.trim(),
      status: draftStatus,
      purchaseType: draftType,
      from: draftFrom,
      to: draftTo,
    });
  }

  async function exportLedger(format) {
    setExporting(true);
    setError("");
    setMessage("");
    try {
      const query = new URLSearchParams({
        export: "1",
        ...Object.fromEntries(
          Object.entries(filters).filter(([, value]) => value && value !== "all")
        ),
      });
      const result = await request(`/api/owner/payments?${query}`);
      const rows = result.payments.map((payment) => ({
        "Internal transaction ID": payment._id,
        "Payment reference": payment.paymentReference,
        "M-Pesa receipt": payment.mpesaReceiptNumber || "",
        "Callback receipt": payment.callbackReceiptNumber || "",
        Customer: payment.customerId?.name || "Guest",
        Email: payment.customerId?.email || "",
        Phone: payment.phoneNumber,
        "Purchase type": payment.purchaseType,
        "Related item": payment.relatedItem?.title || "",
        Tournament: payment.relatedItem?.tournamentName || "",
        Match: payment.relatedItem?.matchLabel || "",
        "Gross amount (KES)": payment.amountKES,
        "Refunds/reversals (KES)":
          payment.refundAmountKES ||
          (payment.status === "reversed" ? payment.amountKES : 0),
        "Provider fees (KES)": payment.providerFeeKES ?? "",
        "Net after known fees (KES)": payment.netAmountKES ?? "",
        Status: payment.status,
        Created: payment.createdAt ? new Date(payment.createdAt).toISOString() : "",
        "Paid at": payment.paidAt ? new Date(payment.paidAt).toISOString() : "",
        "Callback received": payment.callbackReceivedAt
          ? new Date(payment.callbackReceivedAt).toISOString()
          : "",
      }));
      const grossTotal = result.payments.reduce(
        (sum, payment) => sum + (payment.paidAt ? payment.amountKES : 0),
        0
      );
      const refundTotal = result.payments.reduce(
        (sum, payment) =>
          sum +
          (payment.refundAmountKES ||
            (payment.status === "reversed" ? payment.amountKES : 0)),
        0
      );
      const feesComplete = result.payments.every(
        (payment) => payment.paidAt === undefined || payment.providerFeeKES !== null && payment.providerFeeKES !== undefined
      );
      const feeTotal = result.payments.reduce(
        (sum, payment) => sum + (payment.providerFeeKES || 0),
        0
      );
      rows.push({
        "Internal transaction ID": "TOTALS",
        "Gross amount (KES)": grossTotal,
        "Refunds/reversals (KES)": refundTotal,
        "Provider fees (KES)": feesComplete ? feeTotal : "Incomplete",
        "Net after known fees (KES)": feesComplete
          ? grossTotal - refundTotal - feeTotal
          : "Incomplete",
      });
      if (result.exportTruncated) {
        setMessage("The export is limited to the first 5,000 matching transactions.");
      }
      if (format === "excel") {
        const workbook = XLSX.utils.book_new();
        const sheet = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(workbook, sheet, "Transactions");
        XLSX.writeFile(workbook, "sokamashinani-financial-ledger.xlsx");
      } else {
        const document = new jsPDF({ orientation: "landscape" });
        const columns = Object.keys(rows[0] || {});
        autoTable(document, {
          head: [columns],
          body: rows.map((row) => columns.map((column) => row[column] ?? "")),
          styles: { fontSize: 6 },
          horizontalPageBreak: true,
        });
        document.save("sokamashinani-financial-ledger.pdf");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setExporting(false);
    }
  }

  const paidStatuses = new Set([
    "successful",
    "partially_refunded",
    "refunded",
    "reversed",
  ]);
  const pageCount = Math.max(1, Math.ceil(totalCount / 50));

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Transaction ledger</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search M-Pesa attempts, reconcile pending payments, record verified refunds or fees, and export the filtered ledger.
        </p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <form onSubmit={applyFilters} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-6">
        <label className="space-y-1 text-sm lg:col-span-2">
          <span>Search reference, receipt, customer, phone or content</span>
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Status</span>
          <select value={draftStatus} onChange={(event) => setDraftStatus(event.target.value)} className="w-full rounded border bg-background px-3 py-2">
            {["all", "successful", "pending", "failed", "cancelled", "expired", "partially_refunded", "refunded", "reversed"].map((status) => (
              <option key={status} value={status}>{status === "all" ? "All statuses" : status.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Purchase type</span>
          <select value={draftType} onChange={(event) => setDraftType(event.target.value)} className="w-full rounded border bg-background px-3 py-2">
            <option value="all">All types</option>
            {purchaseTypes.map((type) => (
              <option key={type} value={type}>
                {{
                  TOURNAMENT_HOSTING: "Tournament hosting",
                  HIGHLIGHT_UNLOCK: "Highlights",
                  LIVE_STREAM_UNLOCK: "Live streams",
                }[type] || type.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>From</span>
          <input type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>To</span>
          <input type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-6">
          <button className="rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Apply filters</button>
          <button type="button" disabled={exporting} onClick={() => exportLedger("excel")} className="rounded border px-3 py-2 text-sm disabled:opacity-50">
            {exporting ? "Exporting…" : "Export Excel"}
          </button>
          <button type="button" disabled={exporting} onClick={() => exportLedger("pdf")} className="rounded border px-3 py-2 text-sm disabled:opacity-50">
            {exporting ? "Exporting…" : "Export PDF"}
          </button>
          <span className="text-xs text-muted-foreground">Exports include up to 5,000 matching rows.</span>
        </div>
      </form>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[1250px] text-left text-sm">
          <thead className="bg-card text-muted-foreground">
            <tr>
              <th className="p-3">Transaction / receipt</th>
              <th className="p-3">Customer / phone</th>
              <th className="p-3">Purchase</th>
              <th className="p-3">Gross / net</th>
              <th className="p-3">Status / timestamps</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {records.map((payment) => (
              <tr key={payment._id} className="border-t align-top">
                <td className="space-y-1 p-3">
                  <p className="font-mono text-xs">{payment._id}</p>
                  <p>{payment.paymentReference}</p>
                  <p className="text-xs text-muted-foreground">M-Pesa: {payment.mpesaReceiptNumber || payment.callbackReceiptNumber || "—"}</p>
                </td>
                <td className="space-y-1 p-3">
                  <p>{payment.customerId?.name || "Guest"}</p>
                  <p className="text-xs text-muted-foreground">{payment.customerId?.email || ""}</p>
                  <p className="text-xs">{payment.phoneNumber}</p>
                </td>
                <td className="space-y-1 p-3">
                  <p>{payment.purchaseType.replaceAll("_", " ")}</p>
                  <p className="font-medium">{payment.relatedItem?.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {payment.relatedItem?.tournamentName}
                    {payment.relatedItem?.matchLabel ? ` · ${payment.relatedItem.matchLabel}` : ""}
                  </p>
                </td>
                <td className="space-y-1 p-3">
                  <p>Gross: KES {payment.amountKES.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">
                    Refunds: KES {(payment.refundAmountKES || (payment.status === "reversed" ? payment.amountKES : 0)).toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Fee: {payment.providerFeeKES === null || payment.providerFeeKES === undefined ? "unknown" : `KES ${payment.providerFeeKES.toLocaleString()}`}
                  </p>
                  <p className="text-xs font-medium">
                    Net: {payment.netAmountKES === null ? "unknown" : `KES ${payment.netAmountKES.toLocaleString()}`}
                  </p>
                </td>
                <td className="space-y-1 p-3">
                  <p className="font-semibold capitalize">{payment.status.replaceAll("_", " ")}</p>
                  <p className="text-xs text-muted-foreground">Created: {new Date(payment.createdAt).toLocaleString()}</p>
                  {payment.paidAt && <p className="text-xs text-muted-foreground">Paid: {new Date(payment.paidAt).toLocaleString()}</p>}
                  {payment.callbackReceivedAt && <p className="text-xs text-muted-foreground">Callback: {new Date(payment.callbackReceivedAt).toLocaleString()}</p>}
                  {payment.callbackResultDescription && (
                    <p className={`text-xs ${payment.callbackResultDescription.includes("did not match") ? "text-destructive" : "text-muted-foreground"}`}>
                      {payment.callbackResultDescription}
                    </p>
                  )}
                  <details className="text-xs">
                    <summary className="cursor-pointer">Audit history</summary>
                    <ul className="mt-1 space-y-1">
                      {(payment.statusHistory || []).map((entry, index) => (
                        <li key={`${entry.status}-${entry.at}-${index}`}>
                          {entry.status} · {entry.source} · {new Date(entry.at).toLocaleString()} {entry.note || ""}
                        </li>
                      ))}
                      {(payment.financialEvents || []).map((entry) => (
                        <li key={entry.reference}>
                          {entry.type} · KES {entry.amountKES} · {entry.reference} · {entry.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                </td>
                <td className="space-y-2 p-3">
                  {payment.status === "pending" && (
                    <button disabled={busyId === payment._id} onClick={() => reconcile(payment)} className="rounded border px-3 py-2 text-xs disabled:opacity-50">
                      {busyId === payment._id ? "Checking…" : "Reconcile with M-Pesa"}
                    </button>
                  )}
                  {paidStatuses.has(payment.status) && (
                    <form onSubmit={(event) => recordFinancialEvent(event, payment)} className="min-w-[220px] space-y-2 border-t pt-2">
                      <label className="block space-y-1 text-xs">
                        <span>Record adjustment</span>
                        <select name="action" defaultValue="refund" className="w-full rounded border bg-background px-2 py-1">
                          {["successful", "partially_refunded"].includes(payment.status) && <option value="refund">Refund</option>}
                          {payment.status === "successful" && <option value="reversal">Full reversal</option>}
                          {(payment.providerFeeKES === null || payment.providerFeeKES === undefined) && <option value="provider_fee">Provider fee</option>}
                        </select>
                      </label>
                      <input name="amountKES" type="number" min="0" max="100000" defaultValue={payment.amountKES} required placeholder="Amount (KES)" className="w-full rounded border bg-background px-2 py-1 text-xs" />
                      <input name="reference" required maxLength={120} placeholder="Provider / reconciliation reference" className="w-full rounded border bg-background px-2 py-1 text-xs" />
                      <textarea name="reason" required maxLength={1000} rows={2} placeholder="Reason and evidence" className="w-full rounded border bg-background px-2 py-1 text-xs" />
                      <select name="reconciliationMethod" defaultValue="owner_reconciled" className="w-full rounded border bg-background px-2 py-1 text-xs">
                        <option value="owner_reconciled">Owner-reconciled evidence</option>
                        <option value="provider_confirmed">Provider-confirmed evidence</option>
                      </select>
                      <button disabled={busyId === payment._id} className="rounded border px-3 py-2 text-xs disabled:opacity-50">
                        Record audited adjustment
                      </button>
                    </form>
                  )}
                  {payment.status === "pending" && payment.providerResponseDescription && (
                    <p className="text-xs text-muted-foreground">{payment.providerResponseDescription}</p>
                  )}
                </td>
              </tr>
            ))}
            {!loading && !records.length && (
              <tr><td className="p-4 text-muted-foreground" colSpan={6}>No matching transactions.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">
          {loading ? "Loading transactions…" : `${records.length ? (page - 1) * 50 + 1 : 0}–${Math.min(page * 50, totalCount)} of ${totalCount}`}
        </p>
        <div className="flex gap-2">
          <button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded border px-3 py-2 disabled:opacity-50">Previous</button>
          <span className="self-center">Page {page} of {pageCount}</span>
          <button disabled={loading || page >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded border px-3 py-2 disabled:opacity-50">Next</button>
        </div>
      </div>
    </section>
  );
}
