import DashboardShell from "@/components/dashboard/DashboardShell";
import { USER_ROLES } from "@/app/lib/roles";
import { requirePageRole } from "@/app/lib/page-auth";

export default async function TeamManagerLayout({ children }) {
  const user = await requirePageRole(USER_ROLES.TEAM_MANAGER);
  return (
    <DashboardShell role={user.role} name={user.name}>
      {children}
    </DashboardShell>
  );
}
