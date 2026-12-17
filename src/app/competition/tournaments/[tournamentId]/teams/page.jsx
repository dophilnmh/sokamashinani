import DashboardShell from "@/components/dashboard/DashboardShell";
import { TournamentTeamsDashboard } from "@/components/dashboard/CompetitionDashboards";
import { USER_ROLES } from "@/app/lib/roles";
import { requirePageRole } from "@/app/lib/page-auth";

export default async function TournamentTeamsPage({ params }) {
  const user = await requirePageRole(
    USER_ROLES.SYSTEM_OWNER,
    USER_ROLES.TOURNAMENT_ORGANIZER,
    USER_ROLES.TEAM_MANAGER,
    USER_ROLES.MATCH_OFFICIAL
  );
  const { tournamentId } = await params;
  return (
    <DashboardShell role={user.role} name={user.name}>
      <TournamentTeamsDashboard tournamentId={tournamentId} role={user.role} />
    </DashboardShell>
  );
}
