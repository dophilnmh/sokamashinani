import Link from "next/link";

const cards = [
  ["User management", "/owner/users", "Review role requests and manage account access."],
  ["Permissions", "/owner/permissions", "Manage role-level API permissions."],
  ["Hosting packages", "/owner/packages", "Set tournament hosting prices, limits, and benefits."],
  ["Payments", "/owner/payments", "Inspect M-Pesa transactions and reconcile pending payments."],
  ["Tournament approvals", "/owner/tournaments", "Review hosting payments and approve or reject tournaments."],
  ["Broadcaster applications", "/owner/media-applications", "Review applications for sports media access."],
  ["Platform settings", "/owner/settings", "Configure basic platform details."],
  ["Audit activity", "/owner/audit", "Review recorded administrative actions."],
];

export default function OwnerDashboardPage() {
  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">System owner dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage accounts, permissions, platform settings, and audit activity.
        </p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([title, href, description]) => (
          <Link key={href} href={href} className="rounded-lg border p-5 transition-colors hover:bg-card">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
