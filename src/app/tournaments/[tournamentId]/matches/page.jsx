import { PublicTournamentFixtures } from "@/components/dashboard/MatchDashboards";

export default async function PublicTournamentMatchesPage({ params }) {
  const { tournamentId } = await params;
  return (
    <main className="p-4 md:p-8">
      <PublicTournamentFixtures tournamentId={tournamentId} />
    </main>
  );
}
