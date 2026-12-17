import HighlightWatch from "@/components/highlights/HighlightWatch";

export const metadata = {
  title: "Watch match highlight | Sokamashinani",
};

export default async function HighlightWatchPage({ params }) {
  const { highlightId } = await params;
  return <HighlightWatch highlightId={highlightId} />;
}
