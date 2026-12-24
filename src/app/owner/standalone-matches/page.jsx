import StandaloneMatchManagement from "@/components/dashboard/StandaloneMatchManagement";

export default async function StandaloneMatchesPage({ searchParams }) {
  const params = await searchParams;
  return <StandaloneMatchManagement matchId={typeof params?.match === "string" ? params.match : ""} />;
}
