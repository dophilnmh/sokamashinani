import { PublicMatchCentre } from "@/components/dashboard/MatchDashboards";

export default async function PublicMatchPage({ params }) {
  const { matchId } = await params;
  return (
    <main className="p-4 md:p-8">
      <PublicMatchCentre matchId={matchId} />
    </main>
  );
}
