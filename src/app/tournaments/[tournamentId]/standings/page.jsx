import { TournamentStandings } from "@/components/dashboard/MatchDashboards";

export default async function TournamentStandingsPage({ params }) {
  const { tournamentId } = await params;
  return (
    <main className="p-4 md:p-8">
      <TournamentStandings tournamentId={tournamentId} />
    </main>
  );
}
