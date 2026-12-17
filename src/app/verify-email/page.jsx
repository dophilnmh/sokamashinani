import { VerifyEmailForm } from "@/components/auth/AccountForms";
import { Suspense } from "react";

export default function VerifyEmailPage() {
  return <Suspense fallback={<p className="p-8">Loading verification…</p>}><VerifyEmailForm /></Suspense>;
}
