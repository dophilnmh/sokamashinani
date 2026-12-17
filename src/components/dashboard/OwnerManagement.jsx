"use client";

import { useEffect, useState } from "react";

const roleLabels = {
  system_owner: "System Owner",
  tournament_organizer: "Tournament Organizer",
  team_manager: "Team Manager",
  match_official: "Match Official",
  sports_media: "Sports Media/Broadcaster",
  public_visitor: "Public Visitor",
};

async function requestJson(path, options) {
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

function useRemoteList(path, key) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    requestJson(path)
      .then((result) => setItems(result[key]))
      .catch((requestError) => setError(requestError.message));
  }, [path, key]);

  return { items, setItems, error, setError };
}

export function OwnerUsers() {
  const { items: users, setItems: setUsers, error, setError } =
    useRemoteList("/api/owner/users", "users");
  const [busyId, setBusyId] = useState("");
  const [organizations, setOrganizations] = useState([]);
  const [role, setRole] = useState("tournament_organizer");
  const [organizationId, setOrganizationId] = useState("");
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    requestJson("/api/organizations")
      .then((result) => setOrganizations(result.organizations))
      .catch((requestError) => setError(requestError.message));
  }, [setError]);

  async function updateUser(userId, updates) {
    setBusyId(userId);
    setError("");
    try {
      const { user } = await requestJson(`/api/owner/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setUsers((current) => current.map((item) => (item._id === userId ? { ...item, ...user } : item)));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function resendInvitation(userId) {
    setBusyId(userId);
    setError("");
    setMessage("");
    try {
      const result = await requestJson(`/api/owner/users/${userId}/invitation`, {
        method: "POST",
      });
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function createUser(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setCreating(true);
    setError("");
    setMessage("");
    try {
      const result = await requestJson("/api/owner/users", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          role,
          ...(organizationId ? { organizationId } : {}),
        }),
      });
      setUsers((current) => [result.user, ...current.filter((item) => item._id !== result.user._id)]);
      setMessage(result.message);
      formElement.reset();
      setRole("tournament_organizer");
      setOrganizationId("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreating(false);
    }
  }

  const rolesWithOrganization = ["tournament_organizer", "team_manager", "match_official"];
  const organizationRequired = ["team_manager", "match_official"].includes(role);
  const roleDescription = {
    tournament_organizer: "Can create and manage tournaments. Select an organization to grant manager access, or leave it blank so they can create their own.",
    team_manager: "Requires an organization. The organizer must also assign this account to a team before it can manage that team's roster.",
    match_official: "Requires an organization. Membership grants access to that organization's assigned match and live-score workflows.",
    sports_media: "The invited account can submit broadcaster details after setup. It must still be approved and authorized before streaming.",
    public_visitor: "Creates a standard public account without elevated tournament permissions.",
  };

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">User management</h1>
        <p className="mt-1 text-sm text-muted-foreground">Invite staff, assign roles, and suspend or restore verified accounts.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="rounded border border-success/40 p-3 text-sm text-success">{message}</p>}
      <form onSubmit={createUser} className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Invite a user</h2>
        <label className="space-y-1 text-sm">
          <span>Full name</span>
          <input name="name" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Email address</span>
          <input name="email" type="email" required maxLength={254} className="w-full rounded border bg-background px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Role</span>
          <select
            value={role}
            onChange={(event) => {
              const nextRole = event.target.value;
              setRole(nextRole);
              if (!rolesWithOrganization.includes(nextRole)) setOrganizationId("");
            }}
            className="w-full rounded border bg-background px-3 py-2"
          >
            {Object.entries(roleLabels)
              .filter(([value]) => value !== "system_owner")
              .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {rolesWithOrganization.includes(role) && (
          <label className="space-y-1 text-sm">
            <span>Organization{organizationRequired ? " (required)" : " (optional)"}</span>
            <select
              value={organizationId}
              required={organizationRequired}
              onChange={(event) => setOrganizationId(event.target.value)}
              className="w-full rounded border bg-background px-3 py-2"
            >
              <option value="">Select an organization</option>
              {organizations.filter((organization) => organization.status === "active").map((organization) => (
                <option key={organization._id} value={organization._id}>{organization.name}</option>
              ))}
            </select>
          </label>
        )}
        <p className="text-xs text-muted-foreground sm:col-span-2">{roleDescription[role]}</p>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          We send a one-time email invitation. The user must choose their own password and verify their email before signing in. Broadcasters still require application approval and tournament authorization.
        </p>
        <button disabled={creating} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
          {creating ? "Sending invitation…" : "Create account and invite"}
        </button>
      </form>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-card text-muted-foreground">
            <tr>
              <th className="p-3">Account</th>
              <th className="p-3">Requested role</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const isOwner = user.role === "system_owner";
              return (
                <tr key={user._id} className="border-t">
                  <td className="p-3">
                    <div className="font-medium">{user.name}</div>
                    <div className="text-muted-foreground">{user.email}</div>
                  </td>
                  <td className="p-3">{roleLabels[user.requestedRole] || "—"}</td>
                  <td className="p-3">
                    <select
                      aria-label={`Role for ${user.email}`}
                      value={user.role}
                      disabled={isOwner || busyId === user._id}
                      onChange={(event) => updateUser(user._id, { role: event.target.value })}
                      className="rounded border bg-background px-2 py-1"
                    >
                      {Object.entries(roleLabels).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3">
                    <span>{String(user.accountStatus || "pending_verification").replaceAll("_", " ")}</span>
                    {!user.emailVerifiedAt && <span className="ml-1 text-xs text-warning">(unverified)</span>}
                  </td>
                  <td className="p-3">
                    {!user.emailVerifiedAt && user.accountStatus === "pending_verification" && user.registeredByAdmin && (
                      <button
                        disabled={busyId === user._id}
                        onClick={() => resendInvitation(user._id)}
                        className="mr-2 rounded border px-3 py-1 disabled:opacity-50"
                      >
                        Resend invite
                      </button>
                    )}
                    <button
                      disabled={isOwner || busyId === user._id || (!user.emailVerifiedAt && user.accountStatus !== "suspended")}
                      onClick={() =>
                        updateUser(user._id, {
                          accountStatus: user.accountStatus === "suspended" ? "active" : "suspended",
                        })
                      }
                      className="rounded border px-3 py-1 disabled:opacity-50"
                    >
                      {user.accountStatus === "suspended" ? "Restore" : "Suspend"}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!users.length && (
              <tr><td className="p-4 text-muted-foreground" colSpan={5}>No accounts found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OwnerPermissions() {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [error, setError] = useState("");
  const [busyRole, setBusyRole] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    requestJson("/api/owner/roles")
      .then((result) => {
        setRoles(result.roles);
        setPermissions(result.permissions);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  async function saveRole(role) {
    setBusyRole(role.key);
    setError("");
    setMessage("");
    try {
      const result = await requestJson("/api/owner/roles", {
        method: "PATCH",
        body: JSON.stringify({ key: role.key, permissions: role.permissions }),
      });
      setRoles((current) => current.map((item) => item.key === role.key ? result.role : item));
      setMessage(`${role.key} permissions saved.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyRole("");
    }
  }

  function togglePermission(roleKey, permission) {
    setRoles((current) => current.map((role) => {
      if (role.key !== roleKey) return role;
      const next = role.permissions.includes(permission)
        ? role.permissions.filter((item) => item !== permission)
        : [...role.permissions, permission];
      return { ...role, permissions: next };
    }));
  }

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Role permissions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Changes are enforced by the API, not only by dashboard navigation.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {roles.filter((role) => role.key !== "system_owner").map((role) => (
        <article key={role.key} className="space-y-4 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{role.label}</h2>
            <button disabled={busyRole === role.key} onClick={() => saveRole(role)} className="rounded bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
              {busyRole === role.key ? "Saving…" : "Save permissions"}
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {permissions.map((permission) => (
              <label key={permission} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={role.permissions.includes(permission)}
                  onChange={() => togglePermission(role.key, permission)}
                />
                {permission}
              </label>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}

export function OwnerSettings() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    requestJson("/api/owner/settings")
      .then((result) => setSettings(result.settings))
      .catch((requestError) => setError(requestError.message));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await requestJson("/api/owner/settings", {
        method: "PUT",
        body: JSON.stringify({ settings }),
      });
      setSettings(result.settings);
      setMessage("Platform settings saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!settings) return <p>{error || "Loading settings…"}</p>;
  return (
    <section className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Platform settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Set platform details, highlight pricing, and live stream defaults.</p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-lg border p-4">
        {Object.entries(settings).map(([key, value]) => (
          <label key={key} className="block space-y-1 text-sm">
            <span className="capitalize">
              {key === "defaultHighlightPriceKES"
                ? "Default highlight price (KES)"
                : key === "highlightPreviewSeconds"
                  ? "Free preview duration (seconds)"
                  : key === "highlightAccessDays"
                    ? "Paid highlight access duration in days (0 = lifetime while published)"
                          : key === "defaultLiveStreamPreviewMinutes"
                            ? "Default live stream preview (minutes: 2, 5 or 10)"
                            : key === "defaultLiveStreamPriceKES"
                              ? "Default live stream price (KES)"
                                          : key === "customPurchaseTypeLabels"
                                            ? "Additional paid services (CODE=Name|PriceKES, one per line)"
                  : key.replaceAll(/([A-Z])/g, " $1")}
            </span>
            {key === "customPurchaseTypeLabels" ? (
              <>
                            <textarea
                              value={value}
                              onChange={(event) => setSettings((current) => ({
                                ...current,
                                [key]: event.target.value,
                              }))}
                              maxLength={2000}
                              rows={4}
                              placeholder={"SERVICE_CODE=Additional service|1500"}
                              className="w-full rounded border bg-background px-3 py-2"
                            />
                            <p className="text-xs text-muted-foreground">
                              Customers can pay for configured services from the public Services page. Prices are snapshotted when payment starts.
                            </p>
              </>
            ) : key === "defaultLiveStreamPreviewMinutes" ? (
              <select
                value={value}
                onChange={(event) => setSettings((current) => ({
                  ...current,
                  [key]: Number(event.target.value),
                }))}
                className="w-full rounded border bg-background px-3 py-2"
              >
                {[2, 5, 10].map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes} minutes</option>
                ))}
              </select>
            ) : (
              <input
                type={typeof value === "number" ? "number" : "text"}
                min={["defaultHighlightPriceKES", "highlightPreviewSeconds", "highlightAccessDays", "defaultLiveStreamPriceKES"].includes(key) ? 0 : undefined}
                max={key === "defaultHighlightPriceKES" || key === "defaultLiveStreamPriceKES" ? 100000 : key === "highlightPreviewSeconds" ? 3600 : key === "highlightAccessDays" ? 3650 : undefined}
                step={typeof value === "number" ? 1 : undefined}
                value={value}
                onChange={(event) => setSettings((current) => ({
                  ...current,
                  [key]: typeof value === "number" ? Number(event.target.value) : event.target.value,
                }))}
                maxLength={200}
                disabled={key === "defaultLiveStreamAccessPolicy"}
                className="w-full rounded border bg-background px-3 py-2"
              />
            )}
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="text-sm text-success">{message}</p>}
        <button disabled={busy} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Saving…" : "Save settings"}
        </button>
      </form>
    </section>
  );
}

export function OwnerAudit() {
  const { items: logs, error } = useRemoteList("/api/owner/audit-logs?limit=100", "logs");

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Audit activity</h1>
        <p className="mt-1 text-sm text-muted-foreground">Recent account, permission, and platform changes.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-card text-muted-foreground">
            <tr><th className="p-3">Time</th><th className="p-3">Actor</th><th className="p-3">Action</th><th className="p-3">Resource</th></tr>
          </thead>
          <tbody>
            {logs.map((entry) => (
              <tr key={entry._id} className="border-t">
                <td className="p-3">{new Date(entry.createdAt).toLocaleString()}</td>
                <td className="p-3">{entry.actorId?.name || "System"}</td>
                <td className="p-3">{entry.action}</td>
                <td className="p-3">{entry.resourceType} {entry.resourceId || ""}</td>
              </tr>
            ))}
            {!logs.length && <tr><td className="p-3 text-muted-foreground" colSpan={4}>No audit events recorded.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
