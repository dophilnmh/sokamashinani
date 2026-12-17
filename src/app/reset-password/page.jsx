import { ResetPasswordForm } from "@/components/auth/AccountForms";
import { Suspense } from "react";

export default function ResetPasswordPage() {
  return <Suspense fallback={<p className="p-8">Loading password reset…</p>}><ResetPasswordForm /></Suspense>;
}
