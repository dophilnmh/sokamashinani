"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

const requestedRoles = [
  ["public_visitor", "Public Visitor"],
  ["tournament_organizer", "Tournament Organizer"],
  ["team_manager", "Team Manager"],
  ["match_official", "Match Official"],
  ["sports_media", "Sports Media/Broadcaster"],
];

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

function Feedback({ message, error }) {
  if (!message && !error) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`rounded-md border p-3 text-sm ${
        error
          ? "border-destructive/40 text-destructive"
          : "border-success/40 text-success"
      }`}
    >
      {error || message}
    </p>
  );
}

function PasswordInput({ id, name, autoComplete, minLength, maxLength, required }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        required={required}
        className="w-full rounded-md border bg-background px-3 py-2 pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function AccountForm({ title, children, footer }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <section className="card-premium w-full max-w-lg space-y-6 p-8">
        <div>
          <h1 className="mt-4 text-3xl font-bold">{title}</h1>
        </div>
        {children}
        {footer}
      </section>
    </main>
  );
}

function useRequest() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(path, payload) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await postJson(path, payload);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return { busy, message, error, submit };
}

export function RegisterForm() {
  const request = useRequest();

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/register", {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      requestedRole: form.get("requestedRole"),
    });
  }

  return (
    <AccountForm
      title="Create an account"
      footer={
        <p className="text-sm text-muted-foreground">
          Already registered? <Link href="/login" className="text-primary underline">Sign in</Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span>Full name</span>
          <input name="name" autoComplete="name" required maxLength={120} className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Email address</span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <div className="space-y-1 text-sm">
          <label htmlFor="register-password">Password (at least 8 characters)</label>
          <PasswordInput id="register-password" name="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        </div>
        <label className="block space-y-1 text-sm">
          <span>Account role to request</span>
          <select name="requestedRole" defaultValue="public_visitor" className="w-full rounded-md border bg-background px-3 py-2">
            {requestedRoles.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          Role requests are reviewed by the system owner. Your account starts with public visitor access.
        </p>
        <Feedback message={request.message} error={request.error} />
        <button disabled={request.busy} className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
          {request.busy ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AccountForm>
  );
}

export function VerifyEmailForm() {
  const request = useRequest();
  const token = useSearchParams().get("token") || "";

  return (
    <AccountForm
      title="Verify your email"
      footer={<Link href="/resend-verification" className="text-sm text-primary underline">Request a new verification link</Link>}
    >
      <p className="text-sm text-muted-foreground">Confirm your email address to activate your account.</p>
      <Feedback message={request.message} error={request.error || (!token ? "The verification link is missing its token." : "")} />
      <button
        disabled={request.busy || !token}
        onClick={() => request.submit("/api/account/verify-email", { token })}
        className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60"
      >
        {request.busy ? "Verifying…" : "Verify email"}
      </button>
    </AccountForm>
  );
}

export function AcceptInvitationForm() {
  const request = useRequest();
  const token = useSearchParams().get("token") || "";

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/accept-invitation", {
      token,
      password: form.get("password"),
    });
  }

  return (
    <AccountForm
      title="Accept your invitation"
      footer={
        <p className="text-sm text-muted-foreground">
          Already set up? <Link href="/login" className="text-primary underline">Sign in</Link>
        </p>
      }
    >
      <p className="text-sm text-muted-foreground">
        Choose a password of at least 8 characters. Accepting the invitation also verifies your email.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1 text-sm">
          <label htmlFor="invitation-password">New password</label>
          <PasswordInput
            id="invitation-password"
            name="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </div>
        {!token && <p role="alert" className="text-sm text-destructive">The invitation link is missing its token.</p>}
        <Feedback message={request.message} error={request.error} />
        <button
          disabled={request.busy || !token || Boolean(request.message)}
          className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60"
        >
          {request.busy ? "Accepting…" : request.message ? "Invitation accepted" : "Set password and accept"}
        </button>
      </form>
    </AccountForm>
  );
}

export function ResendVerificationForm() {
  const request = useRequest();

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/resend-verification", {
      email: form.get("email"),
    });
  }

  return (
    <AccountForm title="Resend verification">
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span>Email address</span>
          <input name="email" type="email" autoComplete="email" required className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <Feedback message={request.message} error={request.error} />
        <button disabled={request.busy} className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
          {request.busy ? "Sending…" : "Send verification link"}
        </button>
      </form>
    </AccountForm>
  );
}

export function ForgotPasswordForm() {
  const request = useRequest();

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/forgot-password", {
      email: form.get("email"),
    });
  }

  return (
    <AccountForm title="Reset your password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span>Email address</span>
          <input name="email" type="email" autoComplete="email" required className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <Feedback message={request.message} error={request.error} />
        <button disabled={request.busy} className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
          {request.busy ? "Sending…" : "Send reset link"}
        </button>
      </form>
    </AccountForm>
  );
}

export function ResetPasswordForm() {
  const request = useRequest();
  const token = useSearchParams().get("token") || "";

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/reset-password", {
      token,
      password: form.get("password"),
    });
  }

  return (
    <AccountForm title="Choose a new password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1 text-sm">
          <label htmlFor="reset-password">New password (at least 8 characters)</label>
          <PasswordInput id="reset-password" name="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        </div>
        {!token && <p role="alert" className="text-sm text-destructive">The reset link is missing its token.</p>}
        <Feedback message={request.message} error={request.error} />
        <button disabled={request.busy || !token} className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
          {request.busy ? "Updating…" : "Update password"}
        </button>
      </form>
    </AccountForm>
  );
}

export function BootstrapOwnerForm() {
  const request = useRequest();

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await request.submit("/api/account/bootstrap-owner", {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      secret: form.get("secret"),
    });
  }

  return (
    <AccountForm title="Set up the system owner">
      <p className="text-sm text-muted-foreground">
        This one-time setup requires the server-side ADMIN_CREATION_SECRET.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span>Full name</span>
          <input name="name" required maxLength={120} className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Email address</span>
          <input name="email" type="email" required className="w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <div className="space-y-1 text-sm">
          <label htmlFor="bootstrap-password">Password (at least 8 characters)</label>
          <PasswordInput id="bootstrap-password" name="password" minLength={8} maxLength={128} required />
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="bootstrap-secret">Bootstrap secret</label>
          <PasswordInput id="bootstrap-secret" name="secret" autoComplete="off" required />
        </div>
        <Feedback message={request.message} error={request.error} />
        <button disabled={request.busy} className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
          {request.busy ? "Creating…" : "Create system owner"}
        </button>
      </form>
    </AccountForm>
  );
}
