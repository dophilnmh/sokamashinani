import StandaloneMatchCentre from "@/components/public/StandaloneMatchCentre";

export default async function StandaloneMatchPage({ params }) {
  const { matchId } = await params;
  return <main className="p-4 md:p-8"><StandaloneMatchCentre matchId={matchId} /></main>;
}
