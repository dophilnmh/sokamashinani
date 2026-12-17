import { PublicTeamPage } from "@/components/public/PublicTournamentProfiles";

export default async function TeamPage({ params }) {
  const { teamId } = await params;
  return <PublicTeamPage teamId={teamId} />;
}
