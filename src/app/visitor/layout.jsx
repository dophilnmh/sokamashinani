import DashboardShell from "@/components/dashboard/DashboardShell";
import { USER_ROLES } from "@/app/lib/roles";
import { requirePageRole } from "@/app/lib/page-auth";

export default async function VisitorLayout({ children }) {
  const user = await requirePageRole(USER_ROLES.PUBLIC_VISITOR);
  return (
    <DashboardShell role={user.role} name={user.name}>
      {children}
    </DashboardShell>
  );
}
