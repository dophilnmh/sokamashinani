"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

async function request(path) {
  const response = await fetch(path);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function kes(value) {
  return value === null || value === undefined
    ? "Not available"
    : `KES ${Number(value).toLocaleString()}`;
}

function RevenueTable({ title, children, emptyMessage }) {
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">{title}</h2>
      {children || <p className="text-sm text-muted-foreground">{emptyMessage}</p>}
    </section>
  );
}

export default function OwnerRevenueDashboard() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/owner/revenue")
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!report) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-bold">Revenue overview</h1>
        <p role={error ? "alert" : "status"} className="text-sm text-muted-foreground">
          {error || "Loading revenue report…"}
        </p>
      </section>
    );
  }

  const { summary, statusCounts } = report;
  const purchaseTypeLabels = {
    TOURNAMENT_HOSTING: "Tournament hosting",
    HIGHLIGHT_UNLOCK: "Paid highlights",
    LIVE_STREAM_UNLOCK: "Live stream unlocks",
    ...report.purchaseTypeLabels,
  };
  const cards = [
    ["Gross collected", kes(summary.grossKES)],
    ["Refunds and reversals", kes(summary.refundsAndReversalsKES)],
    [
      "Net after known provider fees",
      summary.providerFeesComplete
        ? kes(summary.netCollectionsKES)
        : "Unavailable until all provider fees are recorded",
    ],
    ["Paying customers", summary.payingCustomers.toLocaleString()],
    ["Gross today", kes(summary.grossTodayKES)],
    ["Gross this week", kes(summary.grossThisWeekKES)],
    ["Gross this month", kes(summary.grossThisMonthKES)],
    ["Successful purchases", summary.paidTransactions.toLocaleString()],
  ];

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Revenue overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verified M-Pesa collections only. Gross activity is grouped by paid date in {report.timezone}.
          </p>
        </div>
        <Link href="/owner/payments" className="rounded border px-3 py-2 text-sm font-medium">
          Open transaction ledger
        </Link>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(([label, value]) => (
          <article key={label} className="space-y-2 rounded-lg border p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </article>
        ))}
      </div>
      {!summary.providerFeesComplete && (
        <p className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          Provider charges have not been recorded for every collected payment. Net collections are withheld rather than treating unknown fees as zero.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <RevenueTable
          title="Revenue by purchase type"
          emptyMessage="No collected revenue yet."
        >
          {report.revenueByPurchaseType.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Purchases</th>
                    <th className="py-2 pr-3">Gross</th>
                    <th className="py-2 pr-3">Refunded</th>
                    <th className="py-2">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {report.revenueByPurchaseType.map((row) => (
                    <tr key={row.purchaseType} className="border-t">
                      <td className="py-2 pr-3">
                        {purchaseTypeLabels[row.purchaseType] || row.purchaseType.replaceAll("_", " ")}
                      </td>
                      <td className="py-2 pr-3">{row.purchaseCount}</td>
                      <td className="py-2 pr-3">{kes(row.grossKES)}</td>
                      <td className="py-2 pr-3">{kes(row.refundsAndReversalsKES)}</td>
                      <td className="py-2">{kes(row.netCollectionsKES)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </RevenueTable>

        <RevenueTable title="Transaction outcomes" emptyMessage="No transactions recorded.">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(statusCounts).map(([status, details]) => (
              <div key={status} className="rounded bg-secondary/50 p-3">
                <p className="text-xs capitalize text-muted-foreground">
                  {status.replaceAll("_", " ")}
                </p>
                <p className="mt-1 font-semibold">{details.count} transactions</p>
                <p className="text-xs">{kes(details.amountKES)} attempted</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Pending, failed, cancelled, and expired attempts are not included in gross collections.
          </p>
        </RevenueTable>
      </div>

      <RevenueTable title="Revenue by tournament" emptyMessage="No tournament revenue recorded.">
        {report.revenueByTournament.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Tournament</th>
                  <th className="py-2 pr-3">Purchases</th>
                  <th className="py-2 pr-3">Gross</th>
                  <th className="py-2">Refunds / reversals</th>
                </tr>
              </thead>
              <tbody>
                {report.revenueByTournament.map((row) => (
                  <tr key={row.tournamentId} className="border-t">
                    <td className="py-2 pr-3">{row.tournamentName}</td>
                    <td className="py-2 pr-3">{row.purchaseCount}</td>
                    <td className="py-2 pr-3">{kes(row.grossKES)}</td>
                    <td className="py-2">{kes(row.refundsAndReversalsKES)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </RevenueTable>

      <div className="grid gap-5 lg:grid-cols-2">
        <RevenueTable title="Most-viewed highlights" emptyMessage="No highlight playback views recorded.">
          {report.mostViewedHighlights.length > 0 && (
            <ul className="space-y-2 text-sm">
              {report.mostViewedHighlights.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 border-b pb-2">
                  <span>{item.title}<span className="block text-xs text-muted-foreground">{item.tournamentName}</span></span>
                  <span className="shrink-0 text-right">{item.uniqueViewers} unique viewers<span className="block text-xs text-muted-foreground">{item.purchaseCount} purchases · {kes(item.grossKES)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </RevenueTable>
        <RevenueTable title="Most-viewed broadcasts" emptyMessage="No broadcast playback views recorded.">
          {report.mostViewedBroadcasts.length > 0 && (
            <ul className="space-y-2 text-sm">
              {report.mostViewedBroadcasts.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 border-b pb-2">
                  <span>{item.title}<span className="block text-xs text-muted-foreground">{item.tournamentName}</span></span>
                  <span className="shrink-0 text-right">{item.uniqueViewers} unique viewers<span className="block text-xs text-muted-foreground">{item.purchaseCount} paid unlocks · {kes(item.grossKES)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </RevenueTable>
      </div>
      <p className="text-xs text-muted-foreground">{report.viewCountNote}</p>
    </section>
  );
}
