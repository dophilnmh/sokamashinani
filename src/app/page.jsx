import PublicScoreboard from "@/components/public/PublicScoreboard";

export const metadata = {
  title: "Sokamashinani | Local football live scores and results",
  description: "Follow live matches, upcoming fixtures and previous results from local football tournaments.",
};

const MATCH_VIEWS = new Set(["today", "live", "fixtures", "previous"]);

export default async function HomePage({ searchParams }) {
  const params = await searchParams;
  const initialView = MATCH_VIEWS.has(params?.view) ? params.view : "today";
  return <PublicScoreboard initialView={initialView} />;
}
