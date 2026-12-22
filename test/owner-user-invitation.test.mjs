import test from "node:test";
import assert from "node:assert/strict";
import {
  getOwnerCreatableRoles,
  resolveOwnerUserInvitation,
} from "../src/app/lib/owner-user-invitation.mjs";

test("owner-created broadcasters start with the visitor role and request broadcaster review", () => {
  assert.deepEqual(resolveOwnerUserInvitation("sports_media"), {
    accountRole: "public_visitor",
    requestedRole: "sports_media",
    organizationRole: null,
    requiresOrganization: false,
  });
});

test("organization-bound staff receive the matching membership role", () => {
  assert.equal(
    resolveOwnerUserInvitation("tournament_organizer").organizationRole,
    "organization_manager"
  );
  assert.equal(
    resolveOwnerUserInvitation("match_official").requiresOrganization,
    true
  );
  assert.equal(
    resolveOwnerUserInvitation("team_manager").organizationRole,
    "team_manager"
  );
});

test("system owner can be created through the staff invitation flow", () => {
  assert.deepEqual(resolveOwnerUserInvitation("system_owner"), {
    accountRole: "system_owner",
    requestedRole: null,
    organizationRole: null,
    requiresOrganization: false,
  });
  assert.ok(getOwnerCreatableRoles().includes("system_owner"));
});
