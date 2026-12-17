import DashboardShell from "@/components/dashboard/DashboardShell";
import { USER_ROLES } from "@/app/lib/roles";
import { requirePageRole } from "@/app/lib/page-auth";

export default async function MatchOfficialLayout({ children }) {
  const user = await requirePageRole(USER_ROLES.MATCH_OFFICIAL);
  return (
    <DashboardShell role={user.role} name={user.name}>
      {children}
    </DashboardShell>
  );
}
