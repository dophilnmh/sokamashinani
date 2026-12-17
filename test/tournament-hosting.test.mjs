import test from "node:test";
import assert from "node:assert/strict";
import {
  canEditOwnerFeeExemptSubmission,
  getTournamentHostingBillingState,
} from "../src/app/lib/tournament-hosting.mjs";

test("system-owner-created tournaments are fee-exempt and go to owner review", () => {
  assert.deepEqual(getTournamentHostingBillingState("system_owner"), {
    hostingFeeExempt: true,
    paymentStatus: "successful",
    approvalStatus: "pending_approval",
  });
});

test("other tournament creators still need to pay before review", () => {
  for (const role of ["tournament_organizer", "team_manager", "public_visitor"]) {
    assert.deepEqual(getTournamentHostingBillingState(role), {
      hostingFeeExempt: false,
      paymentStatus: "unpaid",
      approvalStatus: "awaiting_payment",
    });
  }
});

test("only the system owner can edit a fee-exempt tournament awaiting owner review", () => {
  const pendingOwnerTournament = {
    hostingFeeExempt: true,
    approvalStatus: "pending_approval",
  };
  assert.equal(canEditOwnerFeeExemptSubmission("system_owner", pendingOwnerTournament), true);
  assert.equal(canEditOwnerFeeExemptSubmission("tournament_organizer", pendingOwnerTournament), false);
  assert.equal(
    canEditOwnerFeeExemptSubmission("system_owner", {
      ...pendingOwnerTournament,
      hostingFeeExempt: false,
    }),
    false
  );
  assert.equal(
    canEditOwnerFeeExemptSubmission("system_owner", {
      ...pendingOwnerTournament,
      approvalStatus: "approved",
    }),
    false
  );
});
