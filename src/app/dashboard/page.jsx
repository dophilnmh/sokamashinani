import { redirect } from "next/navigation";
import { DASHBOARD_PATHS } from "@/app/lib/roles";
import { requirePageUser } from "@/app/lib/page-auth";

export default async function DashboardPage() {
  const user = await requirePageUser();
  redirect(DASHBOARD_PATHS[user.role] || "/unauthorized");
}
