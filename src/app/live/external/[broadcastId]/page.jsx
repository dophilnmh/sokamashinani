import ExternalStreamViewer from "@/components/live/ExternalStreamViewer";

export default async function ExternalStreamPage({ params }) {
  const { broadcastId } = await params;
  return <ExternalStreamViewer broadcastId={broadcastId} />;
}
