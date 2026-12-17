import { USER_ROLES } from "./roles.js";

export function getTournamentHostingBillingState(role) {
  if (role === USER_ROLES.SYSTEM_OWNER) {
    return {
      hostingFeeExempt: true,
      paymentStatus: "successful",
      approvalStatus: "pending_approval",
    };
  }

  return {
    hostingFeeExempt: false,
    paymentStatus: "unpaid",
    approvalStatus: "awaiting_payment",
  };
}

export function canEditOwnerFeeExemptSubmission(role, tournament) {
  return (
    role === USER_ROLES.SYSTEM_OWNER &&
    tournament.hostingFeeExempt === true &&
    tournament.approvalStatus === "pending_approval"
  );
}
