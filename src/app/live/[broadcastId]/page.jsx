import LiveBroadcastViewer from "@/components/live/LiveBroadcastViewer";

export default async function LiveBroadcastViewerPage({ params }) {
  const { broadcastId } = await params;
  return <LiveBroadcastViewer broadcastId={broadcastId} />;
}
