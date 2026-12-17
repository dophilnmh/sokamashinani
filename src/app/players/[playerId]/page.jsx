import { PublicPlayerPage } from "@/components/public/PublicTournamentProfiles";

export default async function PlayerPage({ params }) {
  const { playerId } = await params;
  return <PublicPlayerPage playerId={playerId} />;
}
