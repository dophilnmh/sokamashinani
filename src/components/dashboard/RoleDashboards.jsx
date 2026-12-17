"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, CircleUserRound, Plus, Trophy } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function getErrorMessage(result, fallback) {
  const fieldErrors = Object.entries(result?.details?.fields || {}).map(
    ([field, message]) =>
      `${field.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())}: ${message}`
  );
  return [result?.error || fallback, ...fieldErrors].join(" ");
}

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getErrorMessage(result, "Request failed."));
  return result;
}

async function uploadImage(file, targetType, targetId) {
  if (!file || !file.size) return null;
  const form = new FormData();
  form.append("file", file);
  form.append("targetType", targetType);
  form.append("targetId", targetId);
  const response = await fetch("/api/uploads/images", {
    method: "POST",
    body: form,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getErrorMessage(result, "Image upload failed."));
  return result.imageUrl;
}

function useDashboardData() {
  const [organizations, setOrganizations] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [organizationData, tournamentData] = await Promise.all([
        request("/api/organizations"),
        request("/api/tournaments"),
      ]);
      setOrganizations(organizationData.organizations);
      setTournaments(tournamentData.tournaments);
    } catch (requestError) {
      setError(`Could not load organizations and tournaments: ${requestError.message}`);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([request("/api/organizations"), request("/api/tournaments")])
      .then(([organizationData, tournamentData]) => {
        if (!active) return;
        setOrganizations(organizationData.organizations);
        setTournaments(tournamentData.tournaments);
      })
      .catch((requestError) => {
        if (active) setError(`Could not load organizations and tournaments: ${requestError.message}`);
      });
    return () => {
      active = false;
    };
  }, []);

  return { organizations, tournaments, error, setError, refresh };
}

export function OrganizerDashboard({ title = "Organizer dashboard", isSystemOwner = false }) {
  const data = useDashboardData();
  const setDashboardError = data.setError;
  const refreshDashboard = data.refresh;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [packages, setPackages] = useState([]);
  const [packagesLoaded, setPackagesLoaded] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState("");
  const [watchPaymentId, setWatchPaymentId] = useState("");
  const [bannerPreview, setBannerPreview] = useState("");
  const bannerPreviewUrl = useRef("");
  const [tournamentSearch, setTournamentSearch] = useState("");
  const [tournamentFilter, setTournamentFilter] = useState("all");
  const [tournamentPage, setTournamentPage] = useState(0);
  const [organizationSearch, setOrganizationSearch] = useState("");
  const [organizationFilter, setOrganizationFilter] = useState("all");
  const [organizationPage, setOrganizationPage] = useState(0);
  const [createOrganizationOpen, setCreateOrganizationOpen] = useState(false);
  const [createTournamentOpen, setCreateTournamentOpen] = useState(false);

  useEffect(() => () => {
    if (bannerPreviewUrl.current) URL.revokeObjectURL(bannerPreviewUrl.current);
  }, []);

  function setTournamentBanner(file) {
    if (bannerPreviewUrl.current) URL.revokeObjectURL(bannerPreviewUrl.current);
    bannerPreviewUrl.current = file?.size ? URL.createObjectURL(file) : "";
    setBannerPreview(bannerPreviewUrl.current);
  }

  useEffect(() => {
    let active = true;
    request("/api/hosting-packages")
      .then(({ packages: availablePackages }) => {
        if (active) {
          setPackages(availablePackages);
          setPackagesLoaded(true);
        }
      })
      .catch((requestError) => {
        if (active) {
          setPackagesLoaded(true);
          setDashboardError(`Could not load hosting packages: ${requestError.message}`);
        }
      });
    return () => {
      active = false;
    };
  }, [setDashboardError]);

  useEffect(() => {
    if (!watchPaymentId) return undefined;
    let active = true;
    async function checkPayment() {
      try {
        const result = await request(`/api/payments/${watchPaymentId}`);
        if (!active) return;
        if (result.payment.status !== "pending") {
          setWatchPaymentId("");
          setMessage(
            result.payment.status === "successful"
              ? "Payment confirmed. Your tournament is awaiting system owner approval."
              : `Payment ${result.payment.status}. You can safely retry from the tournament list.`
          );
          await refreshDashboard();
        }
      } catch (requestError) {
        if (active) setDashboardError(`Could not check payment status: ${requestError.message}`);
      }
    }
    checkPayment();
    const timer = setInterval(checkPayment, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [watchPaymentId, refreshDashboard, setDashboardError]);

  async function createOrganization(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request("/api/organizations", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("organizationName"),
          description: form.get("organizationDescription"),
        }),
      });
      formElement.reset();
      setMessage("Organization created.");
      await data.refresh();
      setCreateOrganizationOpen(false);
    } catch (requestError) {
      data.setError(`Organization could not be created: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function createTournament(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    data.setError("");
    setMessage("");
    let tournamentCreated = false;
    let failedStage = "tournament details";
    try {
      const { tournament } = await request("/api/tournaments", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("tournamentName"),
          description: form.get("description"),
          sport: form.get("sport"),
          genderCategories: form.getAll("genderCategories"),
          ageCategories: String(form.get("ageCategories") || "")
            .split(",")
            .map((category) => category.trim())
            .filter(Boolean),
          minimumAge: form.get("minimumAge") ? Number(form.get("minimumAge")) : undefined,
          maximumAge: form.get("maximumAge") ? Number(form.get("maximumAge")) : undefined,
          location: form.get("location"),
          county: form.get("county"),
          venues: String(form.get("venues") || "")
            .split("\n")
            .map((venue) => venue.trim())
            .filter(Boolean),
          registrationOpensAt: form.get("registrationOpensAt"),
          registrationClosesAt: form.get("registrationClosesAt"),
          startDate: form.get("startDate"),
          endDate: form.get("endDate"),
          teamLimit: Number(form.get("teamLimit")),
          maxPlayersPerTeam: Number(form.get("maxPlayersPerTeam")),
          competitionFormat: form.get("competitionFormat"),
          matchRules: {
            groupCount: Number(form.get("groupCount")),
            pointsForWin: Number(form.get("pointsForWin")),
            pointsForDraw: Number(form.get("pointsForDraw")),
            pointsForLoss: Number(form.get("pointsForLoss")),
          },
          rules: form.get("rules"),
          allowDuplicateTeams: form.get("allowDuplicateTeams") === "on",
          requirePlayerIdentification: form.get("requirePlayerIdentification") === "on",
          organizationId: form.get("organizationId"),
          hostingPackageId: form.get("hostingPackageId"),
        }),
      });
      tournamentCreated = true;
      formElement.reset();
      setSelectedPackageId("");
      setTournamentBanner(null);
      failedStage = "tournament logo upload";
      await uploadImage(form.get("tournamentLogo"), "tournament-logo", tournament._id);
      failedStage = "tournament banner upload";
      await uploadImage(form.get("tournamentBanner"), "tournament-banner", tournament._id);
      if (tournament.hostingFeeExempt) {
        setWatchPaymentId("");
        setMessage("Tournament created with no hosting fee and submitted for owner approval.");
      } else {
        failedStage = "M-Pesa payment request";
        const paymentResult = await request(
          `/api/tournaments/${tournament._id}/payments`,
          {
            method: "POST",
            body: JSON.stringify({
              phoneNumber: form.get("phoneNumber"),
              idempotencyKey: globalThis.crypto.randomUUID(),
            }),
          }
        );
        setWatchPaymentId(paymentResult.payment.id);
        setMessage("Tournament created. Complete the M-Pesa prompt on your phone.");
      }
      await data.refresh();
      setCreateTournamentOpen(false);
    } catch (requestError) {
      data.setError(
        tournamentCreated
          ? `Tournament saved, but ${failedStage} failed: ${requestError.message}. Do not submit the form again.`
          : `Tournament could not be created: ${requestError.message}`
      );
      await data.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function startPayment(tournament, phoneNumber) {
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      const result = await request(
        `/api/tournaments/${tournament._id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            phoneNumber,
            idempotencyKey: globalThis.crypto.randomUUID(),
          }),
        }
      );
      setWatchPaymentId(result.payment.id);
      setMessage("M-Pesa prompt requested. Complete it on your phone.");
      await data.refresh();
    } catch (requestError) {
      data.setError(`M-Pesa payment request failed: ${requestError.message}`);
      await data.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updateOrganization(organization, updates) {
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(`/api/organizations/${organization._id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setMessage("Organization details updated.");
      await data.refresh();
      return true;
    } catch (requestError) {
      data.setError(`Organization could not be updated: ${requestError.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changeOrganizationStatus(organization, status) {
    if (
      status === "suspended" &&
      !window.confirm(`Suspend ${organization.name}? Its records will be retained, but organization access will be blocked until reactivated.`)
    ) {
      return;
    }
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      if (status === "suspended") {
        await request(`/api/organizations/${organization._id}`, { method: "DELETE" });
      } else {
        await request(`/api/organizations/${organization._id}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
      }
      setMessage(`Organization ${status === "active" ? "reactivated" : "suspended"}.`);
      await data.refresh();
    } catch (requestError) {
      data.setError(`Organization could not be ${status === "active" ? "reactivated" : "suspended"}: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function updateTournament(tournament, updates) {
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(`/api/tournaments/${tournament._id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setMessage(updates.resubmitChanges ? "Tournament corrections resubmitted for owner review." : "Tournament details updated.");
      await data.refresh();
      return true;
    } catch (requestError) {
      data.setError(`Tournament could not be updated: ${requestError.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function deleteTournament(tournament) {
    if (!window.confirm(`Permanently delete "${tournament.name}"? This is only allowed when it has no payment, team, or player history.`)) {
      return;
    }
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(`/api/tournaments/${tournament._id}`, { method: "DELETE" });
      setMessage("Tournament deleted.");
      await data.refresh();
    } catch (requestError) {
      data.setError(`Tournament could not be deleted: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function archiveTournament(tournament) {
    if (!window.confirm(`Archive "${tournament.name}"? Its history will be retained.`)) return;
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(`/api/owner/tournaments/${tournament._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "archived" }),
      });
      setMessage("Tournament archived. Its history and payment records were retained.");
      await data.refresh();
    } catch (requestError) {
      data.setError(`Tournament could not be archived: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function changeTournamentStatus(tournament, status) {
    setBusy(true);
    data.setError("");
    setMessage("");
    try {
      await request(`/api/tournaments/${tournament._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessage(`Tournament marked ${status}.`);
      await data.refresh();
    } catch (requestError) {
      data.setError(`Tournament status could not be changed: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  }

  const matchingTournaments = data.tournaments.filter((tournament) => {
    const query = tournamentSearch.trim().toLocaleLowerCase();
    const matchesSearch =
      !query ||
      [tournament.name, tournament.location, tournament.county]
        .some((value) => String(value || "").toLocaleLowerCase().includes(query));
    const matchesFilter =
      tournamentFilter === "all" ||
      (tournamentFilter === "needs_action" &&
        (["pending_approval", "changes_requested"].includes(tournament.approvalStatus) ||
          ["unpaid", "pending", "failed", "cancelled", "expired"].includes(tournament.paymentStatus))) ||
      (tournamentFilter === "active" && ["active", "published"].includes(tournament.status)) ||
      (tournamentFilter === "completed" && tournament.status === "completed") ||
      (tournamentFilter === "archived" && tournament.status === "archived");
    return matchesSearch && matchesFilter;
  });
  const matchingOrganizations = data.organizations.filter((organization) => {
    const query = organizationSearch.trim().toLocaleLowerCase();
    const matchesSearch =
      !query ||
      [organization.name, organization.description]
        .some((value) => String(value || "").toLocaleLowerCase().includes(query));
    return matchesSearch &&
      (organizationFilter === "all" || organization.status === organizationFilter);
  });
  const pageSize = 8;
  const tournamentPageCount = Math.max(1, Math.ceil(matchingTournaments.length / pageSize));
  const organizationPageCount = Math.max(1, Math.ceil(matchingOrganizations.length / pageSize));
  const visibleTournaments = matchingTournaments.slice(
    Math.min(tournamentPage, tournamentPageCount - 1) * pageSize,
    (Math.min(tournamentPage, tournamentPageCount - 1) + 1) * pageSize
  );
  const visibleOrganizations = matchingOrganizations.slice(
    Math.min(organizationPage, organizationPageCount - 1) * pageSize,
    (Math.min(organizationPage, organizationPageCount - 1) + 1) * pageSize
  );
  const hasActiveOrganization = data.organizations.some(({ status }) => status === "active");

  function handleCreateOrganizationOpenChange(open) {
    setCreateOrganizationOpen(open);
    if (open) {
      data.setError("");
      setMessage("");
    }
  }

  function handleCreateTournamentOpenChange(open) {
    setCreateTournamentOpen(open);
    if (open) {
      data.setError("");
      setMessage("");
    }
  }

  return (
    <Dialog open={createOrganizationOpen} onOpenChange={handleCreateOrganizationOpenChange}>
    <section className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="size-7 text-amber-500" aria-hidden="true" />
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage organizations, hosting packages and tournament operations from one place.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm text-muted-foreground">
          <CircleUserRound className="size-4" aria-hidden="true" />
          {isSystemOwner ? "System owner" : "Tournament organizer"}
        </span>
      </header>
      {data.error && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {data.error}
        </p>
      )}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <div className="grid items-start gap-6">
        <aside className="flex flex-col gap-5">
        <section className="order-2 space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-end">
            <label className="flex-1 space-y-1 text-sm">
              <span>Search tournaments</span>
              <input
                type="search"
                value={tournamentSearch}
                onChange={(event) => {
                  setTournamentSearch(event.target.value);
                  setTournamentPage(0);
                }}
                placeholder="Name, county or location"
                className="w-full rounded border bg-background px-3 py-2"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Status</span>
              <select
                value={tournamentFilter}
                onChange={(event) => {
                  setTournamentFilter(event.target.value);
                  setTournamentPage(0);
                }}
                className="w-full rounded border bg-background px-3 py-2 sm:w-48"
              >
                <option value="all">All tournaments</option>
                <option value="needs_action">Needs action</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => handleCreateTournamentOpenChange(true)}
              className="inline-flex items-center gap-2 rounded border px-3 py-2 text-sm font-medium"
            >
              <Plus className="size-4" aria-hidden="true" />
              New tournament
            </button>
          </div>
          <OrganizationTournamentLists
            organizations={[]}
            tournaments={visibleTournaments}
            tournamentCount={matchingTournaments.length}
            showOrganizations={false}
            emptyTournamentsMessage={data.tournaments.length ? "No tournaments match these filters." : "No tournaments have been created yet."}
            onPay={startPayment}
            onUpdateTournament={updateTournament}
            onDeleteTournament={deleteTournament}
            onArchiveTournament={isSystemOwner ? archiveTournament : undefined}
            onStatusChange={changeTournamentStatus}
            isSystemOwner={isSystemOwner}
            busy={busy}
            watchPaymentId={watchPaymentId}
          />
          <ListPagination
            page={Math.min(tournamentPage, tournamentPageCount - 1)}
            pageCount={tournamentPageCount}
            pageSize={pageSize}
            total={matchingTournaments.length}
            onPageChange={setTournamentPage}
          />
        </section>
        <section className="order-1 space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-end">
            <label className="flex-1 space-y-1 text-sm">
              <span>Search organizations</span>
              <input
                type="search"
                value={organizationSearch}
                onChange={(event) => {
                  setOrganizationSearch(event.target.value);
                  setOrganizationPage(0);
                }}
                placeholder="Organization name or description"
                className="w-full rounded border bg-background px-3 py-2"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Status</span>
              <select
                value={organizationFilter}
                onChange={(event) => {
                  setOrganizationFilter(event.target.value);
                  setOrganizationPage(0);
                }}
                className="w-full rounded border bg-background px-3 py-2 sm:w-48"
              >
                <option value="all">All organizations</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <DialogTrigger asChild>
              <button type="button" className="rounded border px-3 py-2 text-sm font-medium">
                New organization
              </button>
            </DialogTrigger>
          </div>
          <OrganizationTournamentLists
            organizations={visibleOrganizations}
            tournaments={[]}
            organizationCount={matchingOrganizations.length}
            showTournaments={false}
            emptyOrganizationsMessage={data.organizations.length ? "No organizations match these filters." : "No organizations have been created yet."}
            onUpdateOrganization={updateOrganization}
            onOrganizationStatusChange={isSystemOwner ? changeOrganizationStatus : undefined}
            busy={busy}
          />
          <ListPagination
            page={Math.min(organizationPage, organizationPageCount - 1)}
            pageCount={organizationPageCount}
            pageSize={pageSize}
            total={matchingOrganizations.length}
            onPageChange={setOrganizationPage}
          />
        </section>
        <section className="order-3 rounded-lg border p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <Trophy className="size-4 text-amber-500" aria-hidden="true" />
            Hosting packages
          </h2>
          <div className="space-y-2">
            {packages.map((hostingPackage) => (
              <article key={hostingPackage._id} className="rounded-md border bg-card p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{hostingPackage.name}</p>
                  <p className="font-semibold text-primary">
                    KES {hostingPackage.priceKES.toLocaleString()}
                    {isSystemOwner ? <span className="ml-1 text-xs font-normal text-muted-foreground">waived for owner</span> : null}
                  </p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Up to {hostingPackage.maximumTeams} teams · {hostingPackage.maximumPlayers} players · {hostingPackage.durationDays} days
                </p>
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer text-primary">Package features</summary>
                  <ul className="mt-1 list-inside list-disc text-muted-foreground">
                    {hostingPackage.features.map((feature) => <li key={feature}>{feature}</li>)}
                  </ul>
                </details>
              </article>
            ))}
            {!packages.length && packagesLoaded && (
              <p className="text-sm text-muted-foreground">No active hosting packages are configured.</p>
            )}
          </div>
        </section>
        </aside>
        <Dialog open={createTournamentOpen} onOpenChange={handleCreateTournamentOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New tournament</DialogTitle>
            <DialogDescription>
              Register a tournament and select its organization and hosting package.
            </DialogDescription>
          </DialogHeader>
          {!packagesLoaded && <p className="text-sm text-muted-foreground">Loading hosting packages…</p>}
          {packagesLoaded && !packages.length && (
            <p role="alert" className="rounded border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              No active hosting packages are available. {isSystemOwner ? "Add one in owner hosting packages before creating a tournament." : "Contact the system owner to enable a hosting package."}
            </p>
          )}
          <form onSubmit={createTournament} className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {hasActiveOrganization
              ? "Select an active organization and hosting package to get started."
              : "Create an active organization first, then select a hosting package."}
          </p>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Tournament name</span>
              <input name="tournamentName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Organization</span>
              <select name="organizationId" required className="w-full rounded border bg-background px-3 py-2">
                <option value="">Select an organization</option>
                {data.organizations.filter(({ status }) => status === "active").map((organization) => (
                  <option key={organization._id} value={organization._id}>{organization.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span>Hosting package</span>
            <select name="hostingPackageId" required value={selectedPackageId} onChange={(event) => setSelectedPackageId(event.target.value)} className="w-full rounded border bg-background px-3 py-2">
              <option value="">Select a package</option>
              {packages.map((hostingPackage) => (
                <option key={hostingPackage._id} value={hostingPackage._id}>
                  {hostingPackage.name} · KES {hostingPackage.priceKES.toLocaleString()} · up to {hostingPackage.maximumTeams} teams
                </option>
              ))}
            </select>
          </label>
          {selectedPackageId && (() => {
            const hostingPackage = packages.find(({ _id }) => _id === selectedPackageId);
            return hostingPackage ? (
              <p className="rounded bg-primary/5 p-2 text-xs text-muted-foreground sm:col-span-2">
                KES {hostingPackage.priceKES.toLocaleString()}
                {isSystemOwner ? " · waived for system owner" : ""}
                {" · "}maximum {hostingPackage.maximumTeams} teams and {hostingPackage.maximumPlayers} total players.
              </p>
            ) : null;
          })()}
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span>Description</span>
            <textarea name="description" maxLength={5000} rows={3} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Sport</span>
              <input name="sport" defaultValue="Football" required maxLength={60} className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Age categories (comma separated)</span>
              <input name="ageCategories" defaultValue="Open" required placeholder="U14, U16, Open" className="w-full rounded border bg-background px-3 py-2" />
            </label>
          </div>
          <fieldset className="space-y-2 text-sm sm:col-span-2">
            <legend>Gender categories</legend>
            <div className="flex flex-wrap gap-4">
              {["men", "women", "mixed", "open"].map((category, index) => (
                <label key={category} className="flex items-center gap-2">
                  <input type="checkbox" name="genderCategories" value={category} defaultChecked={category === "open"} required={index === 0} />
                  <span className="capitalize">{category}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Minimum age (optional)</span>
              <input name="minimumAge" type="number" min="5" max="100" className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Maximum age (optional)</span>
              <input name="maximumAge" type="number" min="5" max="100" className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Location</span>
              <input name="location" required maxLength={200} className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>County</span>
              <input name="county" required maxLength={80} className="w-full rounded border bg-background px-3 py-2" />
            </label>
          </div>
          <fieldset className="space-y-3 rounded border p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-semibold">Groups and points</legend>
            <p className="text-xs text-muted-foreground">
              For group-stage formats, approved teams are distributed as evenly as possible. When the total does not divide evenly, group sizes differ by one (for example, 10 teams in 3 groups becomes 4, 3, and 3). Each group needs at least two approved teams.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1 text-sm">
                <span>Number of groups</span>
                <input name="groupCount" type="number" min="2" max="16" defaultValue="4" required className="w-full rounded border bg-background px-3 py-2" />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Points for a win</span>
                <input name="pointsForWin" type="number" min="0" max="10" defaultValue="3" required className="w-full rounded border bg-background px-3 py-2" />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Points for a draw</span>
                <input name="pointsForDraw" type="number" min="0" max="10" defaultValue="1" required className="w-full rounded border bg-background px-3 py-2" />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Points for a loss</span>
                <input name="pointsForLoss" type="number" min="0" max="10" defaultValue="0" required className="w-full rounded border bg-background px-3 py-2" />
              </label>
            </div>
          </fieldset>
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span>Venues (one per line)</span>
            <textarea name="venues" required rows={2} placeholder="Main stadium" className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Registration opens</span>
              <input name="registrationOpensAt" type="date" required className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Registration closes</span>
              <input name="registrationClosesAt" type="date" required className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Tournament starts</span>
              <input name="startDate" type="date" required className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Tournament ends</span>
              <input name="endDate" type="date" required className="w-full rounded border bg-background px-3 py-2" />
            </label>
          </div>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
            <label className="block space-y-1 text-sm">
              <span>Team limit</span>
              <input name="teamLimit" type="number" min="2" max={packages.find(({ _id }) => _id === selectedPackageId)?.maximumTeams} required className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Maximum players per team</span>
              <input name="maxPlayersPerTeam" type="number" min="1" max={packages.find(({ _id }) => _id === selectedPackageId)?.maximumPlayers} required className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Competition format</span>
              <select name="competitionFormat" className="w-full rounded border bg-background px-3 py-2">
                <option value="round_robin">Round robin</option>
                <option value="knockout">Knockout</option>
                <option value="league">League</option>
                <option value="group_knockout">Groups and knockout</option>
                <option value="custom">Custom</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span>Rules</span>
            <textarea name="rules" maxLength={10000} rows={3} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Tournament logo</span>
              <input name="tournamentLogo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Tournament banner</span>
              <input
                name="tournamentBanner"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setTournamentBanner(event.target.files?.[0] || null)}
                className="w-full text-sm"
              />
              <span className="block text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB.</span>
            </label>
          </div>
          <div className="overflow-hidden rounded-md border sm:col-span-2">
            {bannerPreview ? (
              <div
                role="img"
                aria-label="Selected tournament banner preview"
                className="aspect-[16/4] max-h-40 bg-cover bg-center"
                style={{ backgroundImage: `url("${bannerPreview}")` }}
              />
            ) : (
              <div className="flex aspect-[16/4] max-h-40 items-center justify-center bg-muted px-4 text-center text-sm text-muted-foreground">
                Select a banner image to preview it here.
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input name="allowDuplicateTeams" type="checkbox" />
            <span>Allow duplicate team names in this tournament</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input name="requirePlayerIdentification" type="checkbox" />
            <span>Require player identification details</span>
          </label>
          {isSystemOwner ? (
            <p className="rounded border border-primary/30 bg-primary/5 p-3 text-sm text-muted-foreground sm:col-span-2">
              Tournaments created by the system owner are exempt from the hosting fee. They will be submitted for owner approval without an M-Pesa charge.
            </p>
          ) : (
            <label className="block space-y-1 text-sm">
              <span>M-Pesa phone number</span>
              <input name="phoneNumber" type="tel" required placeholder="07XX XXX XXX" className="w-full rounded border bg-background px-3 py-2" />
            </label>
          )}
          <button disabled={busy || !hasActiveOrganization || !packages.length || !selectedPackageId} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50 sm:col-span-2">
            {busy ? "Starting…" : isSystemOwner ? "Create tournament" : "Create and pay"}
          </button>
          </form>
        </DialogContent>
        </Dialog>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create organization</DialogTitle>
            <DialogDescription>
              Organizations group tournaments and provide a clear owner for competition records.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createOrganization} className="space-y-3">
            <label className="block space-y-1 text-sm">
              <span>Name</span>
              <input name="organizationName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Description</span>
              <textarea name="organizationDescription" maxLength={2000} rows={4} className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <button disabled={busy} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
              Create organization
            </button>
          </form>
        </DialogContent>
      </div>
    </section>
    </Dialog>
  );
}

export function OrganizationDashboard({ title }) {
  const data = useDashboardData();
  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You can only see organizations and tournaments you own or have been assigned to.
        </p>
      </header>
      {data.error && <p role="alert" className="text-sm text-destructive">{data.error}</p>}
      <OrganizationTournamentLists {...data} />
    </section>
  );
}

function TournamentPaymentForm({ tournament, busy, onPay }) {
  const [phoneNumber, setPhoneNumber] = useState("");
  return (
    <form
      className="mt-3 flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onPay(tournament, phoneNumber);
      }}
    >
      <label className="sr-only" htmlFor={`payment-phone-${tournament._id}`}>
        M-Pesa phone number
      </label>
      <input
        id={`payment-phone-${tournament._id}`}
        type="tel"
        required
        value={phoneNumber}
        onChange={(event) => setPhoneNumber(event.target.value)}
        placeholder="M-Pesa phone number"
        className="min-w-0 flex-1 rounded border bg-background px-3 py-2 text-sm"
      />
      <button
        disabled={busy}
        className="rounded border px-3 py-2 text-sm disabled:opacity-50"
      >
        Retry payment
      </button>
    </form>
  );
}

function dateInputValue(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
}

function canEditTournament(tournament, isSystemOwner) {
  const isUnpaidDraft =
    ["unpaid", "failed", "cancelled", "expired"].includes(tournament.paymentStatus) &&
    tournament.approvalStatus === "awaiting_payment";
  const isRequestedCorrection = tournament.approvalStatus === "changes_requested";
  const isOwnerFeeExemptSubmission =
    isSystemOwner &&
    tournament.hostingFeeExempt &&
    tournament.approvalStatus === "pending_approval";
  return isUnpaidDraft || isRequestedCorrection || isOwnerFeeExemptSubmission;
}

function ListPagination({ page, pageCount, pageSize, total, onPageChange }) {
  if (!total) return null;
  const firstItem = page * pageSize + 1;
  const lastItem = Math.min(firstItem + pageSize - 1, total);
  return (
    <nav aria-label="List pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-muted-foreground">Showing {firstItem}–{lastItem} of {total}</p>
      {pageCount > 1 && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onPageChange(page - 1)}
            className="rounded border px-3 py-1.5 disabled:opacity-50"
          >
            Previous
          </button>
          <span className="self-center text-muted-foreground">Page {page + 1} of {pageCount}</span>
          <button
            type="button"
            disabled={page + 1 >= pageCount}
            onClick={() => onPageChange(page + 1)}
            className="rounded border px-3 py-1.5 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}

function OrganizationEditForm({ organization, busy, onSave }) {
  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const saved = await onSave(organization, {
      name: form.get("name"),
      description: form.get("description"),
    });
    if (saved) formElement.closest("details").open = false;
  }

  return (
    <details className="mt-3 border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">Edit organization</summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block space-y-1 text-sm">
          <span>Name</span>
          <input name="name" required maxLength={120} defaultValue={organization.name} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Description</span>
          <textarea name="description" maxLength={2000} rows={2} defaultValue={organization.description || ""} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <button disabled={busy} className="rounded border px-3 py-2 text-sm disabled:opacity-50">
          Save organization
        </button>
      </form>
    </details>
  );
}

function TournamentEditForm({ tournament, busy, onSave }) {
  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const updates = {
      name: form.get("name"),
      description: form.get("description"),
      location: form.get("location"),
      county: form.get("county"),
      startDate: form.get("startDate"),
      endDate: form.get("endDate"),
    };
    if (tournament.approvalStatus === "changes_requested") {
      updates.resubmitChanges = true;
    }
    const saved = await onSave(tournament, updates);
    if (saved) formElement.closest("details").open = false;
  }

  return (
    <details className="mt-3 border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">
        {tournament.approvalStatus === "changes_requested" ? "Edit requested corrections" : "Edit tournament"}
      </summary>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Name</span>
          <input name="name" required maxLength={120} defaultValue={tournament.name} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Location</span>
          <input name="location" required maxLength={200} defaultValue={tournament.location || ""} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>County</span>
          <input name="county" required maxLength={80} defaultValue={tournament.county || ""} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Sport</span>
          <input value={tournament.sport || "Football"} disabled className="w-full rounded border bg-muted px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Start date</span>
          <input name="startDate" type="date" required defaultValue={dateInputValue(tournament.startDate)} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>End date</span>
          <input name="endDate" type="date" required defaultValue={dateInputValue(tournament.endDate)} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          <span>Description</span>
          <textarea name="description" maxLength={5000} rows={3} defaultValue={tournament.description || ""} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <button disabled={busy} className="w-fit rounded border px-3 py-2 text-sm disabled:opacity-50">
          {tournament.approvalStatus === "changes_requested" ? "Save and resubmit" : "Save tournament"}
        </button>
      </form>
    </details>
  );
}

function OrganizationTournamentLists({
  organizations,
  tournaments,
  organizationCount,
  tournamentCount,
  showOrganizations = true,
  showTournaments = true,
  emptyOrganizationsMessage = "No organizations assigned.",
  emptyTournamentsMessage = "No tournaments assigned.",
  onPay,
  onUpdateOrganization,
  onOrganizationStatusChange,
  onUpdateTournament,
  onDeleteTournament,
  onArchiveTournament,
  onStatusChange,
  isSystemOwner,
  busy,
  watchPaymentId,
}) {
  return (
    <div className={`grid gap-6 ${showOrganizations && showTournaments ? "lg:grid-cols-2" : ""}`}>
      {showOrganizations && (
      <section className="rounded-lg border p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Building2 className="size-4 text-primary" aria-hidden="true" />
          Organizations ({organizationCount ?? organizations.length})
        </h2>
        <ul className="mt-3 space-y-2">
          {organizations.map((organization) => (
            <li key={organization._id} className="rounded bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{organization.name}</p>
                  <p className="text-xs capitalize text-muted-foreground">{organization.status}</p>
                </div>
                {onOrganizationStatusChange && (
                  <button
                    disabled={busy}
                    onClick={() => onOrganizationStatusChange(organization, organization.status === "active" ? "suspended" : "active")}
                    className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                  >
                    {organization.status === "active" ? "Suspend" : "Reactivate"}
                  </button>
                )}
              </div>
              {organization.description && <p className="mt-2 text-sm text-muted-foreground">{organization.description}</p>}
              {onUpdateOrganization && (
                <OrganizationEditForm organization={organization} busy={busy} onSave={onUpdateOrganization} />
              )}
            </li>
          ))}
          {!organizations.length && <li className="text-sm text-muted-foreground">{emptyOrganizationsMessage}</li>}
        </ul>
      </section>
      )}
      {showTournaments && (
      <section className="rounded-lg border p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Trophy className="size-4 text-amber-500" aria-hidden="true" />
          Tournaments ({tournamentCount ?? tournaments.length})
        </h2>
        <ul className="mt-3 space-y-2">
          {tournaments.map((tournament) => (
            <li key={tournament._id} className="rounded bg-card p-3">
              <p className="font-medium">{tournament.name}</p>
              <p className="text-xs capitalize text-muted-foreground">
                {tournament.hostingPackageSnapshot?.name || "Package"} · {tournament.hostingFeeExempt ? "Hosting fee: exempt" : `KES ${tournament.hostingPackageSnapshot?.priceKES?.toLocaleString()} · Payment: ${tournament.paymentStatus}`} · Approval: {tournament.approvalStatus}
              </p>
              <p className="mt-1 text-xs capitalize text-muted-foreground">
                {tournament.status} · {tournament.location || "Location not set"} · {tournament.county || ""}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {tournament.startDate ? new Date(tournament.startDate).toLocaleDateString() : "Start date not set"}
                {" – "}
                {tournament.endDate ? new Date(tournament.endDate).toLocaleDateString() : "End date not set"}
              </p>
              {tournament.approvalNotes && <p className="mt-1 text-sm">{tournament.approvalNotes}</p>}
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <Link href={`/competition/tournaments/${tournament._id}/teams`} className="text-primary underline">
                  Teams &amp; players
                </Link>
                <Link href={`/competition/tournaments/${tournament._id}/fixtures`} className="text-primary underline">
                  Fixtures &amp; live scores
                </Link>
                {onStatusChange && tournament.status === "approved" && (
                  <button onClick={() => onStatusChange(tournament, "active")} className="text-primary underline">Activate tournament</button>
                )}
                {onStatusChange && ["active", "published"].includes(tournament.status) && (
                  <button onClick={() => onStatusChange(tournament, "completed")} className="text-primary underline">Mark completed</button>
                )}
                {onArchiveTournament &&
                  ["approved", "suspended"].includes(tournament.approvalStatus) &&
                  tournament.status !== "archived" && (
                    <button disabled={busy} onClick={() => onArchiveTournament(tournament)} className="text-destructive underline disabled:opacity-50">
                      Archive
                    </button>
                  )}
                {onDeleteTournament &&
                  ["unpaid", "failed", "cancelled", "expired"].includes(tournament.paymentStatus) &&
                  tournament.approvalStatus === "awaiting_payment" && (
                    <button disabled={busy} onClick={() => onDeleteTournament(tournament)} className="text-destructive underline disabled:opacity-50">
                      Delete
                    </button>
                  )}
              </div>
              {onUpdateTournament && canEditTournament(tournament, isSystemOwner) ? (
                <TournamentEditForm tournament={tournament} busy={busy} onSave={onUpdateTournament} />
              ) : (
                onUpdateTournament &&
                (tournament.paymentStatus === "pending" || tournament.paymentStatus === "successful") && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {tournament.paymentStatus === "pending"
                      ? "Tournament details are locked while its M-Pesa payment is pending."
                      : "Tournament details are locked after payment and approval. Request corrections before editing."}
                  </p>
                )
              )}
              {onPay && !tournament.hostingFeeExempt && ["unpaid", "failed", "cancelled", "expired"].includes(tournament.paymentStatus) && (
                <TournamentPaymentForm
                  tournament={tournament}
                  busy={busy}
                  onPay={onPay}
                />
              )}
              {watchPaymentId && tournament.currentPaymentId === watchPaymentId && (
                <p role="status" className="mt-2 text-xs text-muted-foreground">Waiting for M-Pesa confirmation…</p>
              )}
            </li>
          ))}
          {!tournaments.length && <li className="text-sm text-muted-foreground">{emptyTournamentsMessage}</li>}
        </ul>
      </section>
      )}
    </div>
  );
}

export function MediaApplicationDashboard({ canApply }) {
  const [applications, setApplications] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const result = await request("/api/media-applications");
      setApplications(result.applications);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    let active = true;
    request("/api/media-applications")
      .then((result) => {
        if (active) setApplications(result.applications);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request("/api/media-applications", {
        method: "POST",
        body: JSON.stringify({
          broadcasterName: form.get("broadcasterName"),
          organizationName: form.get("organizationName"),
          contactPerson: form.get("contactPerson"),
          phone: form.get("phone"),
          email: form.get("email"),
          profileImageUrl: form.get("profileImageUrl"),
          description: form.get("description"),
          location: form.get("location"),
          portfolioLinks: String(form.get("portfolioLinks") || "")
            .split(/\r?\n/)
            .map((link) => link.trim())
            .filter(Boolean),
        }),
      });
      formElement.reset();
      setMessage("Broadcaster application submitted.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{canApply ? "Broadcaster access" : "Sports media dashboard"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Apply for access and track the review status of your application.</p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Applications</h2>
        <ul className="mt-3 space-y-3">
          {applications.map((application) => (
            <li key={application._id} className="rounded bg-card p-3">
              <p className="font-medium">{application.broadcasterName || application.organizationName}</p>
              {application.organizationName && <p className="text-sm">{application.organizationName}</p>}
              <p className="text-sm capitalize text-muted-foreground">Status: {application.status}</p>
              {application.reviewNotes && <p className="mt-1 text-sm">{application.reviewNotes}</p>}
            </li>
          ))}
          {!applications.length && <li className="text-sm text-muted-foreground">No broadcaster applications yet.</li>}
        </ul>
      </section>
      {canApply && !applications.some((application) => ["approved", "suspended"].includes(application.status)) && (
        <form onSubmit={submit} className="max-w-2xl space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">Apply for broadcaster access</h2>
          <label className="block space-y-1 text-sm"><span>Broadcaster name</span><input name="broadcasterName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Organization</span><input name="organizationName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Contact person</span><input name="contactPerson" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Phone</span><input name="phone" type="tel" required maxLength={30} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Email</span><input name="email" type="email" required maxLength={254} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Logo/profile image URL (HTTPS, optional)</span><input name="profileImageUrl" type="url" maxLength={1000} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Location</span><input name="location" required maxLength={200} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Description and experience</span><textarea name="description" required maxLength={3000} rows={5} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="block space-y-1 text-sm"><span>Portfolio links (one HTTPS URL per line)</span><textarea name="portfolioLinks" maxLength={5000} rows={3} className="w-full rounded border bg-background px-3 py-2" /></label>
          <button disabled={busy || applications.some((application) => application.status === "pending")} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Submitting…" : "Submit application"}
          </button>
        </form>
      )}
    </section>
  );
}

export function OwnerMediaApplications() {
  const [applications, setApplications] = useState([]);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const result = await request("/api/media-applications");
      setApplications(result.applications);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    let active = true;
    request("/api/media-applications")
      .then((result) => {
        if (active) setApplications(result.applications);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function review(applicationId, status) {
    setError("");
    try {
      const result = await request(`/api/media-applications/${applicationId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      if (result.shutdownWarnings?.length) {
        setError(`Broadcaster suspended, but stream shutdown needs attention: ${result.shutdownWarnings.join("; ")}`);
      }
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Broadcaster applications</h1>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="space-y-3">
        {applications.map((application) => (
          <article key={application._id} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h2 className="font-semibold">{application.broadcasterName || application.organizationName}</h2>
                <p className="text-sm text-muted-foreground">
                  {application.userId?.name} · {application.userId?.email}
                </p>
                <p className="text-sm">{application.organizationName} · {application.contactPerson} · {application.phone} · {application.email}</p>
              </div>
              <p className="capitalize">{application.status}</p>
            </div>
            <p className="whitespace-pre-wrap text-sm">{application.description || application.experience}</p>
            <p className="text-sm">Location: {application.location || "Not specified"}</p>
            {application.profileImageUrl && <a href={application.profileImageUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline">View profile image</a>}
            <ul className="flex flex-wrap gap-3">{(application.portfolioLinks || (application.portfolioUrl ? [application.portfolioUrl] : [])).map((link) => <li key={link}><a href={link} target="_blank" rel="noreferrer" className="text-sm text-primary underline">Portfolio</a></li>)}</ul>
            {application.status === "pending" && (
              <div className="flex gap-2">
                <button onClick={() => review(application._id, "approved")} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Approve access</button>
                <button onClick={() => review(application._id, "rejected")} className="rounded border px-3 py-2 text-sm">Reject</button>
              </div>
            )}
            {application.status === "approved" && (
              <button onClick={() => review(application._id, "suspended")} className="rounded border px-3 py-2 text-sm">Suspend broadcaster</button>
            )}
            {application.status === "suspended" && (
              <button onClick={() => review(application._id, "approved")} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Restore access</button>
            )}
          </article>
        ))}
        {!applications.length && <p className="text-sm text-muted-foreground">No applications found.</p>}
      </div>
    </section>
  );
}
