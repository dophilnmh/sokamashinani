import { AcceptInvitationForm } from "@/components/auth/AccountForms";
import { Suspense } from "react";

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={<p className="p-8">Loading invitation…</p>}>
      <AcceptInvitationForm />
    </Suspense>
  );
}
