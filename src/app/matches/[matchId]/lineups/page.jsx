import DashboardShell from "@/components/dashboard/DashboardShell";
import { MatchLineupsDashboard } from "@/components/dashboard/MatchDashboards";
import { USER_ROLES } from "@/app/lib/roles";
import { requirePageRole } from "@/app/lib/page-auth";

export default async function MatchLineupsPage({ params }) {
  const user = await requirePageRole(
    USER_ROLES.SYSTEM_OWNER,
    USER_ROLES.TOURNAMENT_ORGANIZER,
    USER_ROLES.TEAM_MANAGER,
    USER_ROLES.MATCH_OFFICIAL
  );
  const { matchId } = await params;
  return (
    <DashboardShell role={user.role} name={user.name}>
      <MatchLineupsDashboard matchId={matchId} role={user.role} />
    </DashboardShell>
  );
}
