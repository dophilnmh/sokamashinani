import { PublicTournamentPage } from "@/components/public/PublicTournamentProfiles";

export default async function TournamentPage({ params }) {
  const { tournamentId } = await params;
  return <PublicTournamentPage tournamentId={tournamentId} />;
}
