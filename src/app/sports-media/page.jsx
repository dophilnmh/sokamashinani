import LiveBroadcastDashboard from "@/components/live/LiveBroadcastDashboard";
import YouTubeBroadcastDashboard from "@/components/live/YouTubeBroadcastDashboard";

export default function SportsMediaPage() {
  return <div className="space-y-12"><YouTubeBroadcastDashboard /><LiveBroadcastDashboard /></div>;
}
